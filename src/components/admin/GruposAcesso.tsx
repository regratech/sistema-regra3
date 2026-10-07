// Grupos de acesso na visão do admin (aba de /admin).
//
// Aqui o administrador decide o que cada tipo de cliente enxerga: cria grupos
// ("Organização 2026" e quantas variações quiser) e marca as funcionalidades
// liberadas em cada um. "Todos" e "Nenhum" são de sistema — servem de extremos
// e não podem ser editados nem apagados.
import { Fragment, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import {
  FUNCIONALIDADES_VISIVEIS, listarGrupos, excluirGrupo, atualizarGrupo,
  getVinculosDosUsuarios, vinculoVigente, type GrupoAcesso, type FuncionalidadeKey,
} from '@/lib/permissoes';
import { Button } from '@/components/ui/button';
import ConfirmDialog from '@/components/ConfirmDialog';
import GrupoAcessoDialog from '@/components/admin/GrupoAcessoDialog';
import UsuariosDoGrupoDialog from '@/components/admin/UsuariosDoGrupoDialog';
import InfoDica from '@/components/InfoDica';
import ThOrd, { compararPor, type Ordem } from '@/components/ThOrd';
import OrdenarPorMenu from '@/components/OrdenarPorMenu';
import { useOrdemTabela } from '@/hooks/use-ordem-tabela';
import { ShieldCheck, Plus, Pencil, Trash2, Users, Lock, ChevronRight } from 'lucide-react';

/*
  A ORDEM DA TABELA fica guardada (06/10/2026, "admin.grupos"). De partida, a
  ordem de cadastro (sort_order), que é a que a tela sempre teve: os grupos
  fixos e depois os criados, um atrás do outro.

  A ordem de cadastro não tem coluna, então ela mora no menu "Ordenar" junto
  das outras: sem ele, o primeiro clique num cabeçalho a fazia sumir de vez.
  Tela só do admin: o clique grava o padrão e não existe "a minha" para
  apagar, por isso não há o "Voltar à ordem padrão".
*/
type ColunaGrupos = 'ordem' | 'nome' | 'funcionalidades' | 'usuarios';
const ORDEM_DOS_GRUPOS: Ordem<ColunaGrupos> = { campo: 'ordem', asc: true };
const COLUNAS_DOS_GRUPOS: Array<{ id: ColunaGrupos; label: string }> = [
  { id: 'nome', label: 'Grupo' },
  { id: 'funcionalidades', label: 'Funcionalidades' },
  { id: 'usuarios', label: 'Usuários' },
  { id: 'ordem', label: 'Ordem de cadastro' },
];
const DICAS_DOS_GRUPOS: Partial<Record<ColunaGrupos, [string, string]>> = {
  nome: ['A → Z', 'Z → A'],
  funcionalidades: ['Menos funcionalidades primeiro', 'Mais funcionalidades primeiro'],
  usuarios: ['Menos usuários primeiro', 'Mais usuários primeiro'],
};

export default function GruposAcesso() {
  const qc = useQueryClient();
  const { data: grupos = [], isLoading } = useQuery({ queryKey: ['access-groups'], queryFn: listarGrupos });
  const { data: vinculos = {} } = useQuery({ queryKey: ['user-access-groups'], queryFn: getVinculosDosUsuarios });
  const { ordem, ordenar } = useOrdemTabela<ColunaGrupos>(
    'admin.grupos', ORDEM_DOS_GRUPOS, { validas: COLUNAS_DOS_GRUPOS.map((c) => c.id) },
  );

  const [dialogAberto, setDialogAberto] = useState(false);
  const [emEdicao, setEmEdicao] = useState<GrupoAcesso | null>(null);
  const [excluir, setExcluir] = useState<GrupoAcesso | null>(null);
  /** O grupo com a lista de usuários aberta. */
  const [verUsuarios, setVerUsuarios] = useState<GrupoAcesso | null>(null);
  // Um grupo aberto por vez: com as etiquetas de funcionalidade abertas em
  // todos, a lista volta a ser o paredão que era antes da tabela.
  const [aberto, setAberto] = useState<string | null>(null);
  /** Id do grupo com uma chave sendo gravada — trava a lista dele enquanto vai. */
  const [salvando, setSalvando] = useState<string | null>(null);

  /**
   * Liga ou desliga uma funcionalidade e GRAVA na hora.
   *
   * Sem botão de salvar de propósito: é uma chave, e chave que não vale até
   * confirmar em outro lugar é chave que engana. O diálogo de editar continua
   * existindo para nome e descrição.
   */
  const alternarFuncionalidade = async (g: GrupoAcesso, f: { key: FuncionalidadeKey; label: string }) => {
    const ligada = g.features.includes(f.key);
    const novas = ligada ? g.features.filter((k) => k !== f.key) : [...g.features, f.key];
    setSalvando(g.id);
    try {
      await atualizarGrupo(g.id, { features: novas });
      await qc.invalidateQueries({ queryKey: ['access-groups'] });
      // O acesso de quem está logado agora vem deste grupo: sem invalidar, a
      // pessoa continuaria vendo (ou não vendo) a tela até recarregar.
      qc.invalidateQueries({ queryKey: ['acesso'] });
      toast.success(`${f.label} ${ligada ? 'desligada' : 'ligada'} em "${g.name}".`);
    } catch (e) {
      toast.error((e as Error).message || 'Erro ao salvar');
    } finally {
      setSalvando(null);
    }
  };

  // Quantos buffets estão em cada grupo. Um buffet pode estar em vários, então
  // a soma das contagens é maior que o número de buffets — e vínculo vencido
  // não conta, porque ele já não libera nada.
  const usoPorGrupo = useMemo(() => {
    const mapa: Record<string, number> = {};
    Object.values(vinculos).flat().filter(vinculoVigente).forEach((v) => {
      mapa[v.group_id] = (mapa[v.group_id] ?? 0) + 1;
    });
    return mapa;
  }, [vinculos]);

  // Viva: ligar uma chave ou ganhar um usuário reordena na hora quem está
  // ordenado por essas colunas.
  const gruposEmOrdem = useMemo(() => {
    const valor: Record<ColunaGrupos, (g: GrupoAcesso) => string | number> = {
      ordem: (g) => g.sort_order,
      nome: (g) => g.name,
      funcionalidades: (g) => FUNCIONALIDADES_VISIVEIS.filter((f) => g.features.includes(f.key)).length,
      usuarios: (g) => usoPorGrupo[g.id] ?? 0,
    };
    return [...grupos].sort(compararPor(valor[ordem.campo], ordem.asc));
  }, [grupos, usoPorGrupo, ordem]);
  const ordProps = { ordem, dicas: DICAS_DOS_GRUPOS, onOrdenar: ordenar };

  const abrirNovo = () => { setEmEdicao(null); setDialogAberto(true); };
  const abrirEdicao = (g: GrupoAcesso) => { setEmEdicao(g); setDialogAberto(true); };

  const confirmarExclusao = async () => {
    if (!excluir) return;
    try {
      await excluirGrupo(excluir.id);
      toast.success('Grupo excluído. Os usuários dele voltaram ao grupo padrão.');
      setExcluir(null);
      qc.invalidateQueries({ queryKey: ['access-groups'] });
      qc.invalidateQueries({ queryKey: ['user-access-groups'] });
      qc.invalidateQueries({ queryKey: ['acesso'] });
      // As ofertas perdem o grupo no banco (ON DELETE SET NULL), e a tabela de
      // Ofertas e o diálogo de grupo leem o catálogo do cache.
      qc.invalidateQueries({ queryKey: ['guru-ofertas-catalogo'] });
    } catch (e) {
      toast.error((e as Error).message || 'Erro ao excluir');
    }
  };

  if (isLoading) {
    return (
      <div className="flex min-h-[30vh] items-center justify-center">
        <div className="h-7 w-7 animate-spin rounded-full border-4 border-primary border-t-transparent" />
      </div>
    );
  }

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        {/* A explicação da tela virou o "i" colado no título (padrão do
            sistema) — a aba não tem título próprio dentro deste componente. */}
        <h2 className="flex items-center gap-1.5 text-base font-semibold text-foreground">
          <ShieldCheck className="h-5 w-5 shrink-0 text-primary" />
          Grupos de acesso
          <InfoDica rotulo="Sobre os grupos de acesso">
            Cada grupo define <strong>o que o cliente enxerga</strong> no sistema. O grupo é do buffet:
            os membros da equipe herdam o grupo do dono e, dentro dele, o papel de cada um
            (leitura, editor, admin da equipe) continua valendo. Quem ainda não foi classificado
            entra no grupo padrão.
          </InfoDica>
        </h2>
        <Button onClick={abrirNovo} title="Novo grupo de acesso" className="shrink-0">
          <Plus className="h-4 w-4" /> Novo
        </Button>
      </div>

      {/* Uma linha por grupo, curta. As etiquetas de funcionalidade e a
          descrição saíram da linha e foram para o expandir: eram elas que
          faziam cada grupo ocupar quatro linhas de altura e a tabela virar um
          paredão de etiquetas. Na linha fica o que se compara de relance —
          nome, quantas funcionalidades, quantos buffets. */}
      <div className="overflow-x-auto rounded-xl border border-border">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-border bg-muted/50 text-left text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              <ThOrd campo="nome" label="Grupo" {...ordProps} />
              <ThOrd campo="funcionalidades" label="Funcionalidades" cls="hidden sm:table-cell" {...ordProps} />
              <ThOrd campo="usuarios" label="Usuários" cls="hidden whitespace-nowrap text-center md:table-cell" {...ordProps} />
              <th className="px-4 py-2.5 text-right">
                {/* `-my-1.5`: o ícone do menu é maior que o rótulo e, sem
                    isso, engordava a linha do cabeçalho inteira. */}
                <span className="-my-1.5 inline-flex items-center justify-end gap-0.5">
                  <OrdenarPorMenu
                    colunas={COLUNAS_DOS_GRUPOS}
                    ordenacao={{ colunaId: ordem.campo, direcao: ordem.asc ? 'asc' : 'desc' }}
                    onOrdenar={(c) => ordenar(c as ColunaGrupos)}
                  />
                  Ações
                </span>
              </th>
            </tr>
          </thead>
          <tbody>
            {gruposEmOrdem.map((g) => {
              const liberadas = FUNCIONALIDADES_VISIVEIS.filter((f) => g.features.includes(f.key));
              const estaAberto = aberto === g.id;
              return (
                <Fragment key={g.id}>
                  <tr
                    onClick={() => setAberto((a) => (a === g.id ? null : g.id))}
                    className={`cursor-pointer border-b border-border/60 transition-colors last:border-0 hover:bg-primary/[0.03] ${
                      estaAberto ? 'bg-primary/[0.04]' : ''
                    }`}
                  >
                    <td className="px-4 py-2.5">
                      <div className="flex items-center gap-1.5">
                        {/* A linha inteira abre; a seta é só o sinal de que dá
                            para clicar. */}
                        <ChevronRight className={`h-3.5 w-3.5 shrink-0 text-muted-foreground transition-transform ${
                          estaAberto ? 'rotate-90' : ''
                        }`} />
                        {g.is_system
                          ? <Lock className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                          : <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-primary" />}
                        <span className="font-medium text-foreground">{g.name}</span>
                        {g.is_default && (
                          <span className="shrink-0 rounded-full bg-primary/15 px-2 py-0.5 text-[10.5px] font-semibold text-primary">
                            Padrão
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="hidden whitespace-nowrap px-4 py-2.5 text-muted-foreground sm:table-cell">
                      {liberadas.length === 0
                        ? <span className="italic">Nenhuma</span>
                        : `${liberadas.length} de ${FUNCIONALIDADES_VISIVEIS.length}`}
                    </td>
                    {/* O número abre a lista de quem tem o grupo (pedido do dono
                        em 15/09/2026). stopPropagation: senão abriria também o
                        expandir da linha. */}
                    <td className="hidden px-4 py-2.5 text-center md:table-cell" onClick={(e) => e.stopPropagation()}>
                      <button
                        type="button"
                        onClick={() => setVerUsuarios(g)}
                        className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-xs font-semibold text-muted-foreground transition-colors hover:bg-primary/10 hover:text-primary"
                        title={`Ver quem tem o grupo ${g.name}`}
                        aria-label={`Ver os usuários de ${g.name}`}
                      >
                        <Users className="h-3 w-3" /> {usoPorGrupo[g.id] ?? 0}
                      </button>
                    </td>
                    {/* stopPropagation: editar e excluir são cliques na linha
                        também, e sem isso abririam o expandir junto. */}
                    <td className="px-4 py-2.5" onClick={(e) => e.stopPropagation()}>
                      <div className="flex items-center justify-end gap-1">
                        {g.is_system ? (
                          <span className="text-[11px] text-muted-foreground">Grupo fixo</span>
                        ) : (
                          <>
                            <button type="button" onClick={() => abrirEdicao(g)} title="Editar grupo"
                              className="rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-primary/10 hover:text-primary">
                              <Pencil className="h-4 w-4" />
                            </button>
                            <button type="button" onClick={() => setExcluir(g)} title="Excluir grupo"
                              className="rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive">
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>

                  {estaAberto && (
                    <tr className="border-b border-border/60 bg-muted/30">
                      <td colSpan={4} className="px-4 pb-3 pt-2">
                        {g.description && (
                          <p className="mb-2 max-w-2xl text-xs text-muted-foreground">{g.description}</p>
                        )}
                        {/* No celular a coluna de usuários some: a lista abre daqui. */}
                        <button
                          type="button"
                          onClick={() => setVerUsuarios(g)}
                          className="mb-2 inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-[12.5px] font-medium text-primary transition-colors hover:bg-primary/10 md:hidden"
                        >
                          <Users className="h-3.5 w-3.5" />
                          {(usoPorGrupo[g.id] ?? 0) === 1 ? 'Ver o usuário' : `Ver os ${usoPorGrupo[g.id] ?? 0} usuários`}
                        </button>
                        {g.is_system && (
                          <p className="mb-2 text-xs italic text-muted-foreground">
                            Grupo fixo do sistema: serve de extremo (tudo e nada) e não muda.
                          </p>
                        )}
                        {/* A lista INTEIRA, ligada e desligada, com a chave em
                            cada uma. Só as ligadas não deixaria mexer no que
                            falta — que é justamente o que se vem fazer aqui. */}
                        {/* Uma por linha, e não em colunas: a lista é curta e
                            em três colunas o olho tinha de varrer em zigue-zague
                            para conferir o que está ligado. */}
                        <div className="flex flex-col gap-0.5">
                          {FUNCIONALIDADES_VISIVEIS.map((f) => (
                            <label
                              key={f.key}
                              className={`flex items-center gap-2.5 rounded-md p-1.5 ${
                                g.is_system || salvando === g.id
                                  ? 'cursor-not-allowed opacity-70'
                                  : 'cursor-pointer hover:bg-muted/60'
                              }`}
                            >
                              <input
                                type="checkbox"
                                className="h-4 w-4 shrink-0 accent-[hsl(var(--primary))]"
                                checked={g.features.includes(f.key)}
                                disabled={g.is_system || salvando === g.id}
                                onChange={() => alternarFuncionalidade(g, f)}
                              />
                              <span className="flex min-w-0 items-center gap-1 text-[13px] font-medium text-foreground">
                                {f.label}
                                <InfoDica compacto rotulo={`Sobre: ${f.label}`}>{f.descricao}</InfoDica>
                              </span>
                            </label>
                          ))}
                        </div>
                        {!g.is_system && liberadas.length === 0 && (
                          <p className="mt-2 text-xs italic text-muted-foreground">
                            Sem nenhuma marcada, quem está neste grupo entra no sistema e não
                            enxerga tela nenhuma.
                          </p>
                        )}
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>

      <p className="mt-3 text-xs text-muted-foreground">
        {grupos.length} grupo(s). Clique no número de usuários para ver quem tem cada grupo.
      </p>

      <UsuariosDoGrupoDialog grupo={verUsuarios} onOpenChange={(o) => { if (!o) setVerUsuarios(null); }} />

      <GrupoAcessoDialog
        open={dialogAberto}
        onOpenChange={setDialogAberto}
        grupo={emEdicao}
      />

      <ConfirmDialog
        open={!!excluir}
        onOpenChange={(o) => { if (!o) setExcluir(null); }}
        title="Excluir grupo de acesso"
        description={`Os usuários de "${excluir?.name ?? ''}" voltam para o grupo padrão. Deseja continuar?`}
        confirmLabel="Excluir"
        onConfirm={confirmarExclusao}
      />
    </div>
  );
}

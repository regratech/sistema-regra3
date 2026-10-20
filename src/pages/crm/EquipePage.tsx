// Equipe de evento do buffet: quem trabalha na festa, com ou sem login.
//
// O sistema já tinha a equipe COM login (Configurações, Minha equipe), mas o
// garçom e o bartender não acessam nada: eles precisam estar cadastrados para
// entrar na escala, ser chamados pelo WhatsApp e, mais à frente, entrar no
// custo de staff do evento. Daí uma lista própria, no CRM, ao lado de clientes
// e fornecedores.
import { useMemo, useState } from 'react';
import { Plus, Users2, MessageCircle, Pencil, Trash2, AlertTriangle, Briefcase, CircleDot } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import ConfirmDialog from '@/components/ConfirmDialog';
import { Vazio } from '@/components/crm/Campos';
import EquipeForm from '@/components/crm/EquipeForm';
import ThOrd, { BotaoOrdemPadrao, compararPor, type Ordem } from '@/components/ThOrd';
import OrdenarPorMenu from '@/components/OrdenarPorMenu';
import { cn } from '@/lib/utils';
import FiltroDropdown from '@/components/FiltroDropdown';
import { useEquipe } from '@/hooks/use-crm';
import { useEscopo } from '@/contexts/CrmEscopoContext';
import { useSetCrmFiltros } from '@/contexts/CrmFiltrosContext';
import { excluirPessoaEquipe } from '@/lib/crm-store';
import { invalidarPessoas } from '@/lib/cadastro-sync';
import { filtrarEquipe, formatBRL, linkWhatsapp, mascaraTelefone, nomeInteiro, type PessoaEquipe } from '@/lib/crm';
import CampoBusca from '@/components/CampoBusca';
import { useEstadoPersistente } from '@/hooks/use-estado-persistente';
import { useOrdemTabela } from '@/hooks/use-ordem-tabela';

type CampoOrdem = 'buffet' | 'nome' | 'funcoes' | 'contato' | 'diaria';

// A ordem mora no banco (crm.equipe): a do usuário, senão a que o admin
// escolheu para todos, senão esta, que era a da tela antes.
const ORDEM_DO_SISTEMA: Ordem<CampoOrdem> = { campo: 'nome', asc: true };
const COLUNAS: readonly CampoOrdem[] = ['buffet', 'nome', 'funcoes', 'diaria', 'contato'];
// Quem não vê a coluna "Buffet" não pode ficar preso à ordem do admin por ela.
const COLUNAS_SEM_BUFFET = COLUNAS.filter((c) => c !== 'buffet');
/** O "Ordenar" do celular oferece as mesmas colunas do cabeçalho. */
const COLUNAS_DO_MENU: { id: CampoOrdem; label: string }[] = [
  { id: 'buffet', label: 'Buffet' },
  { id: 'nome', label: 'Nome' },
  { id: 'funcoes', label: 'Função' },
  { id: 'diaria', label: 'Valor' },
  { id: 'contato', label: 'Contato' },
];

// O que o PRÓXIMO clique faz, para o tooltip da coluna.
const DICAS: Record<CampoOrdem, [string, string]> = {
  buffet:  ['A → Z', 'Z → A'],
  nome:    ['A → Z', 'Z → A'],
  funcoes: ['A → Z', 'Z → A'],
  contato: ['A → Z', 'Z → A'],
  diaria:  ['menor primeiro', 'maior primeiro'],
};

const SITUACOES = [
  { value: 'ativo',   label: 'Ativos' },
  { value: 'inativo', label: 'Inativos' },
];

/** A diária da pessoa numa função: a própria da função, senão a padrão. */
const diariaDaFuncaoDaPessoa = (p: PessoaEquipe, f: string): number | null =>
  p.diaria_por_funcao?.[f] ?? p.diaria ?? null;

const diariasDaPessoa = (p: PessoaEquipe): number[] => {
  const vs = (p.funcoes ?? []).map((f) => diariaDaFuncaoDaPessoa(p, f)).filter((v): v is number => v != null && v > 0);
  return vs.length ? vs : (p.diaria != null && p.diaria > 0 ? [p.diaria] : []);
};

const maiorDiaria = (p: PessoaEquipe): number | null => {
  const vs = diariasDaPessoa(p);
  return vs.length ? Math.max(...vs) : null;
};


export default function EquipePage() {
  const qc = useQueryClient();
  const { podeEditar, podeCriar, ehMeu, nomeDoBuffet } = useEscopo();
  const mostrarBuffet = !ehMeu;
  const { data: todos, isLoading } = useEquipe();

  const [busca, setBusca] = useEstadoPersistente('crm.equipe.busca', '');
  const [funcoes, setFuncoes] = useEstadoPersistente<string[]>('crm.equipe.funcoes', []);
  // Abre mostrando TODOS, ativos e inativos: decisão do dono em 23/09/2026.
  const [situacao, setSituacao] = useEstadoPersistente<string[]>('crm.equipe.situacao', []);
  const { ordem, ordenar, personalizada, voltarAoPadrao } = useOrdemTabela<CampoOrdem>(
    'crm.equipe', ORDEM_DO_SISTEMA, { validas: mostrarBuffet ? COLUNAS : COLUNAS_SEM_BUFFET },
  );
  const [form, setForm] = useState<{ aberto: boolean; item: PessoaEquipe | null }>({
    aberto: false, item: null,
  });
  const [excluir, setExcluir] = useState<PessoaEquipe | null>(null);

  const lista = useMemo(() => {
    // A regra do filtro mora em crm.ts: é ela que o teste cobre.
    const base = filtrarEquipe(todos ?? [], { busca, funcoes, situacao });

    const valor: Record<CampoOrdem, (p: PessoaEquipe) => string | number | null> = {
      buffet:  (p) => nomeDoBuffet(p.empresa_id),
      nome:    (p) => nomeInteiro(p),
      funcoes: (p) => (p.funcoes ?? []).join(", "),
      contato: (p) => p.telefone,
      // Ordena pela maior diária da pessoa (a de quem cobra diferente por função).
      diaria:  (p) => maiorDiaria(p),
    };
    return [...base].sort(compararPor(valor[ordem.campo], ordem.asc));
  }, [todos, busca, funcoes, situacao, ordem.campo, ordem.asc, nomeDoBuffet]);

  // O filtro oferece só as funções que EXISTEM nesta lista: o catálogo inteiro
  // num filtro só daria opções que não encontram ninguém.
  const opcoesFuncao = useMemo(() => {
    // Agrupa ignorando acento e caixa: "garcom" de um cadastro antigo não pode
    // virar uma segunda opção ao lado de "Garçom".
    const chave = (f: string) => f.trim().toLocaleLowerCase('pt-BR').normalize('NFD').replace(/\p{Diacritic}/gu, '');
    const usadas = new Map<string, string>();
    (todos ?? []).flatMap((p) => p.funcoes ?? []).forEach((f) => {
      if (!usadas.has(chave(f))) usadas.set(chave(f), f);
    });
    funcoes.forEach((f) => { if (!usadas.has(chave(f))) usadas.set(chave(f), f); });  // a marcada continua na lista
    return [...usadas.values()].sort((a, b) => a.localeCompare(b, 'pt-BR'))
      .map((f) => ({ value: f, label: f }));
  }, [todos, funcoes]);

  // Busca, filtros e ação moram no cabeçalho fixo do módulo. A busca fica
  // na MESMA linha dos filtros (pedido da dona, 15/10/2026): ela ocupa o que
  // sobra e os filtros ficam à direita dela.
  useSetCrmFiltros({
    compacto: true,
    filtros: (
      <div className="flex items-center gap-2">
        <CampoBusca
          value={busca}
          onChange={setBusca}
          placeholder="Buscar por nome, função, telefone ou e-mail"
          className="min-w-0 flex-1"
        />
        <FiltroDropdown
          multi
          compacto
          icone={Briefcase}
          opcoes={opcoesFuncao}
          valores={funcoes}
          onChange={setFuncoes}
          rotuloTodos="Todas as funções"
          rotuloTodosCurto="Funções"
          title="Filtrar por função"
          className="w-auto shrink-0 sm:w-[180px]"
        />
        <FiltroDropdown
          multi
          compacto
          icone={CircleDot}
          opcoes={SITUACOES}
          valores={situacao}
          onChange={setSituacao}
          // Toda pessoa é ativa ou inativa, então marcar as duas é o mesmo que
          // não filtrar. O filtro de função ao lado NÃO pode ter isto: quem
          // está sem função nenhuma não casa com opção alguma.
          tudoEhTodos
          rotuloTodos="Status"
          rotuloTodosCurto="Status"
          title="Filtrar por status (ativos ou inativos)"
          className="w-auto shrink-0 sm:w-[170px]"
        />
      </div>
    ),
    acao: podeCriar ? (
      <Button
        className="shrink-0 px-2.5 sm:px-4"
        title="Nova pessoa da equipe"
        onClick={() => setForm({ aberto: true, item: null })}
      >
        <Plus className="h-4 w-4" />
        <span className="hidden sm:inline">Novo</span>
      </Button>
    ) : null,
  }, [busca, funcoes, situacao, opcoesFuncao, podeCriar]);

  const ordProps = { ordem, dicas: DICAS, onOrdenar: ordenar };
  // O "Voltar à ordem padrão" mora na ponta direita do cabeçalho. No
  // computador, quem não edita só tem essa coluna enquanto houver o que
  // voltar. No celular ela sempre existe: ali ficam só Nome e Contato, e o
  // "Ordenar" da ponta é o jeito de ver e escolher a ordem por outra coluna.
  const colunaDaPonta = podeEditar || personalizada;
  const colunasDoMenu = mostrarBuffet ? COLUNAS_DO_MENU : COLUNAS_DO_MENU.filter((c) => c.id !== 'buffet');

  return (
    <div className="space-y-4">
      {isLoading ? (
        <div className="flex min-h-[30vh] items-center justify-center">
          <div className="h-6 w-6 animate-spin rounded-full border-4 border-primary border-t-transparent" />
        </div>
      ) : lista.length === 0 ? (
        // Lista cheia com filtro que não acha ninguém não é "equipe vazia":
        // dizer o contrário convida a cadastrar de novo quem já existe.
        <Vazio
          icone={Users2}
          titulo={todos?.length ? 'Nenhuma pessoa com esses filtros' : 'Nenhuma pessoa na equipe'}
          descricao={todos?.length
            ? 'Ajuste a busca, a função ou a situação lá em cima para ver o resto da equipe.'
            : 'Garçom, bartender, copeiro, maître: quem trabalha no evento e não precisa de login no sistema. É daqui que sai a escala e, depois, o custo de staff.'}
          acao={podeCriar && !todos?.length ? (
            <Button onClick={() => setForm({ aberto: true, item: null })}>
              <Plus className="mr-1.5 h-4 w-4" /> Cadastrar
            </Button>
          ) : null}
        />
      ) : (
        <div className="overflow-x-auto rounded-xl border border-border">
          {/* No celular ficam Nome e Contato; o resto sai da tabela. */}
          {/* Compacta (pedido da dona, 15/10/2026): letra de 13px, cabeçalho e
              linhas baixos. Função e valor em colunas próprias, linha a linha. */}
          <table className="w-full text-[13px] sm:min-w-[680px] [&_th]:px-3 [&_th]:py-1.5">
            <thead className="bg-muted/40 text-left text-[11px] uppercase tracking-wide text-muted-foreground">
              <tr>
                {mostrarBuffet && <ThOrd campo="buffet" label="Buffet" cls="hidden sm:table-cell" {...ordProps} />}
                <ThOrd campo="nome"    label="Nome" {...ordProps} />
                <ThOrd campo="funcoes" label="Função" cls="hidden sm:table-cell" {...ordProps} />
                <ThOrd campo="diaria"  label="Valor" cls="hidden sm:table-cell" {...ordProps} />
                <ThOrd campo="contato" label="Contato" cls="text-center" {...ordProps} />
                <th className={cn('px-1 sm:px-2', !colunaDaPonta && 'sm:hidden')}>
                  <div className="flex items-center justify-end gap-0.5">
                    <BotaoOrdemPadrao visivel={personalizada} onClick={voltarAoPadrao} className="-my-1.5" />
                    <div className="-my-1.5 sm:hidden">
                      <OrdenarPorMenu
                        colunas={colunasDoMenu}
                        ordenacao={{ colunaId: ordem.campo, direcao: ordem.asc ? 'asc' : 'desc' }}
                        onOrdenar={(id) => ordenar(id as CampoOrdem)}
                      />
                    </div>
                  </div>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {lista.map((p) => {
                const wa = linkWhatsapp(p.telefone);
                return (
                  // Linhas em cores alternadas (pedido da dona, 15/10/2026): ajuda a
                  // seguir a pessoa de uma coluna para a outra.
                  <tr key={p.id} className={cn('even:bg-muted/40', !p.ativo && 'opacity-50')}>
                    {mostrarBuffet && (
                      <td className="hidden whitespace-nowrap px-3 py-1.5 align-middle text-[12px] text-muted-foreground sm:table-cell">
                        {nomeDoBuffet(p.empresa_id)}
                      </td>
                    )}
                    <td className="px-2 py-1.5 align-middle sm:px-3">
                      <span className="block max-w-[130px] truncate font-medium leading-5 text-foreground sm:max-w-[220px]">
                        {nomeInteiro(p)}
                      </span>
                      {/* No celular as funções e o aviso de inativo entram aqui
                          embaixo do nome: a coluna própria delas sai da tela. */}
                      <div className="flex max-w-[130px] flex-wrap items-center gap-x-1.5 gap-y-1 text-[11.5px] text-muted-foreground sm:max-w-none">
                        <span className="truncate sm:hidden">{(p.funcoes ?? []).join(', ')}</span>
                        {!p.ativo && (
                          <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap text-warning">
                            <AlertTriangle className="h-3 w-3" /> inativo
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="hidden px-3 py-1.5 align-middle sm:table-cell">
                      {(p.funcoes ?? []).map((f) => (
                        <span key={f} className="block truncate leading-5 text-foreground">{f}</span>
                      ))}
                    </td>
                    <td className="hidden whitespace-nowrap px-3 py-1.5 align-middle tabular-nums text-muted-foreground sm:table-cell">
                      {/* Na mesma linha da função ao lado; sem função, a diária padrão. */}
                      {(p.funcoes ?? []).length > 0
                        ? (p.funcoes ?? []).map((f) => {
                          const v = diariaDaFuncaoDaPessoa(p, f);
                          return <span key={f} className="block leading-5">{v != null ? formatBRL(v) : ''}</span>;
                        })
                        : <span className="block leading-5">{p.diaria != null ? formatBRL(p.diaria) : ''}</span>}
                    </td>
                    {/* Telefone no centro da coluna e com algarismos de largura igual:
                        números de tamanhos diferentes ficam alinhados (15/10/2026). */}
                    <td className="whitespace-nowrap px-2 py-1.5 text-center align-middle leading-5 tabular-nums sm:px-3">
                      {p.telefone ? (
                        <span className="inline-flex items-center justify-center gap-1.5 whitespace-nowrap">
                          <span className="block max-w-[110px] truncate sm:max-w-none">{mascaraTelefone(p.telefone)}</span>
                          {wa && (
                            <a href={wa} target="_blank" rel="noreferrer" title="Abrir no WhatsApp"
                               className="text-success hover:text-success/80">
                              <MessageCircle className="h-3.5 w-3.5" />
                            </a>
                          )}
                        </span>
                      ) : <span className="text-muted-foreground">Sem telefone</span>}
                    </td>
                    <td className={cn('px-1 py-1 align-middle sm:px-2', !colunaDaPonta && 'sm:hidden')}>
                      {podeEditar && (
                        <div className="flex justify-end gap-0.5 sm:gap-1">
                          <Button variant="ghost" size="icon" className="h-7 w-7"
                            title="Editar" onClick={() => setForm({ aberto: true, item: p })}>
                            <Pencil className="h-4 w-4" />
                          </Button>
                          <Button variant="ghost" size="icon" className="h-7 w-7"
                            title="Excluir" onClick={() => setExcluir(p)}>
                            <Trash2 className="h-4 w-4 text-destructive" />
                          </Button>
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <EquipeForm
        aberto={form.aberto}
        pessoa={form.item}
        onFechar={() => setForm({ aberto: false, item: null })}
      />

      <ConfirmDialog
        open={!!excluir}
        title="Excluir pessoa da equipe"
        description={`Excluir "${excluir ? nomeInteiro(excluir) : ''}"? Se ela já trabalhou em eventos, prefira marcar como inativa: assim o histórico fica de pé.`}
        confirmLabel="Excluir"
        onOpenChange={(v) => !v && setExcluir(null)}
        onConfirm={async () => {
          if (!excluir) return;
          try {
            await excluirPessoaEquipe(excluir.id);
            // ['crm', 'equipe'] vem junto, com as outras telas de pessoas.
            invalidarPessoas(qc);
            toast.success('Cadastro excluído.');
          } catch (e) {
            // A mensagem do banco diz o motivo de verdade; o texto fixo dizia
            // 'já está ligada a outros registros' mesmo quando era outra coisa.
            toast.error('Não foi possível excluir', { description: (e as Error).message });
          } finally {
            setExcluir(null);
          }
        }}
      />
    </div>
  );
}

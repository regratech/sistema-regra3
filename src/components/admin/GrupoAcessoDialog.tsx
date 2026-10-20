// Diálogo de criar/editar grupo de acesso.
//
// Fica fora da tela de grupos porque dois lugares precisam dele: a aba "Grupos
// de acesso" e o seletor de grupo da lista de usuários (que oferece "criar novo"
// sem tirar o admin do meio da classificação).
import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import {
  FUNCIONALIDADES_VISIVEIS, criarGrupo, atualizarGrupo,
  type FuncionalidadeKey, type GrupoAcesso,
} from '@/lib/permissoes';
import {
  listarOfertasDoCatalogo, definirOfertasDoGrupo, processarVendasParadas, type OfertaDoCatalogo,
} from '@/lib/guru-admin';
import FiltroDropdown from '@/components/FiltroDropdown';
import InfoDica, { TituloComDica } from '@/components/InfoDica';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/utils';
import {
  Dialog, DialogContent, DialogFooter, DialogHeader,
} from '@/components/ui/dialog';

// Lista vazia FIXA enquanto o catálogo carrega. Com `= []` no destructuring
// nasce uma lista nova a cada render, e o efeito que marca as ofertas do grupo
// (dependente do catálogo) regravava o estado em laço até a consulta chegar.
const SEM_OFERTAS: OfertaDoCatalogo[] = [];

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Grupo em edição; null = criar um novo. */
  grupo: GrupoAcesso | null;
  /** Recebe o grupo salvo — usado para já aplicar o grupo recém-criado. */
  onSalvo?: (grupo: GrupoAcesso | null) => void;
}

export default function GrupoAcessoDialog({ open, onOpenChange, grupo, onSalvo }: Props) {
  const qc = useQueryClient();
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [features, setFeatures] = useState<Set<FuncionalidadeKey>>(new Set());
  const [ofertas, setOfertas] = useState<string[]>([]);
  const [salvando, setSalvando] = useState(false);
  /**
   * O nome foi preenchido pela oferta, não digitado.
   *
   * Na prática o grupo É a oferta ("quem comprou Receitas vê Receitas"), então
   * escolher a oferta já batiza o grupo. A marca existe para saber quando pode
   * reescrever: nome digitado à mão nunca é sobrescrito.
   */
  const [nomeVeioDaOferta, setNomeVeioDaOferta] = useState(false);

  // O catálogo de ofertas só é buscado com o diálogo aberto: são 349 e a tela
  // de grupos não precisa delas para nada.
  const { data: catalogo = SEM_OFERTAS } = useQuery({
    queryKey: ['guru-ofertas-catalogo'],
    queryFn: listarOfertasDoCatalogo,
    enabled: open,
    staleTime: 5 * 60 * 1000,
  });

  // Busca o catálogo de novo a cada abertura: a tabela de Ofertas também troca o
  // grupo das ofertas, e o Salvar daqui SUBSTITUI a lista do grupo. Com o
  // catálogo velho do cache (outra aba, outro admin), salvar só o nome desfazia
  // a troca feita lá. `refetchOnMount` não serve: o diálogo fica montado e só o
  // `open` muda.
  useEffect(() => {
    if (open) qc.invalidateQueries({ queryKey: ['guru-ofertas-catalogo'] });
  }, [open, qc]);

  // Decisão do dono de 16/09/2026: a liberação depende só do grupo e do
  // vencimento da oferta. O aviso de produto desligado e a caixa de ligar o
  // produto ao salvar saíram daqui junto com a aba Plataformas, e o diálogo
  // não lê nem grava mais nada de produto.

  // Recarrega os campos toda vez que o diálogo abre (grupo diferente ou novo).
  useEffect(() => {
    if (!open) return;
    setName(grupo?.name ?? '');
    setDescription(grupo?.description ?? '');
    /*
      Grupo NOVO já nasce com "Meus Dados" e "Minha Equipe" marcados: todo
      cliente precisa mexer na própria conta e montar a equipe — esquecer
      essas duas era o erro padrão ao criar um grupo. Dá para desmarcar,
      se algum grupo realmente não deve tê-las; ao EDITAR vale o que está
      gravado, sem forçar nada.
    */
    setFeatures(new Set(grupo?.features ?? ['meus_dados', 'equipe']));
  }, [open, grupo]);

  // As ofertas já mapeadas para este grupo entram marcadas. Depende do
  // catálogo, então é um efeito à parte — o de cima roda antes de ele chegar.
  useEffect(() => {
    if (!open) return;
    setNomeVeioDaOferta(false);
    const iniciais = grupo ? catalogo.filter((o) => o.group_id === grupo.id).map((o) => o.oferta_id) : [];
    setOfertas(iniciais);
  }, [open, grupo, catalogo]);

  /**
   * A oferta batiza o grupo.
   *
   * Só ao CRIAR, e só enquanto o nome não foi digitado: quem escolhe a oferta
   * "Receitas" quer um grupo "Receitas", e digitar de novo o mesmo nome é
   * trabalho à toa. Para um grupo que junta várias ofertas com nome próprio,
   * basta escrever por cima — a partir daí o campo não é mais tocado.
   */
  useEffect(() => {
    if (!open || grupo) return;
    if (!nomeVeioDaOferta && name.trim()) return;

    const primeira = catalogo.find((o) => ofertas.includes(o.oferta_id));
    if (!primeira) {
      // Tirou a última oferta: o nome que veio dela sai junto.
      if (nomeVeioDaOferta) { setName(''); setNomeVeioDaOferta(false); }
      return;
    }
    setName((primeira.nome ?? '').slice(0, 60));
    setNomeVeioDaOferta(true);
    // `name` fora das dependências de propósito: ele é o que este efeito
    // escreve, e entrar aqui faria o laço se reescrever a cada tecla.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, grupo, ofertas, catalogo]);

  const alternar = (key: FuncionalidadeKey) =>
    setFeatures((atual) => {
      const f = new Set(atual);
      if (f.has(key)) f.delete(key); else f.add(key);
      return f;
    });

  // Oferta que ENTRA neste grupo sem prazo: com grupo o prazo é obrigatório
  // (ver grupoSemPrazo). As que já davam este grupo ficam como estão: tirar
  // delas não é papel deste diálogo, e o vermelho da tabela de Ofertas avisa.
  // Grupo sem funcionalidade nenhuma (o "Nenhum") não libera tela, então não
  // há acesso para vencer e o prazo não é pedido.
  const entramSemPrazo = features.size === 0 ? [] : catalogo.filter(
    (o) => ofertas.includes(o.oferta_id) && o.duracao_dias == null && o.group_id !== grupo?.id,
  );

  // Pedido da dona, 16/10/2026: obrigatório com borda vermelha desde a
  // abertura e o Salvar só libera preenchido. A oferta sem prazo continua
  // avisando no Salvar: o prazo não se preenche aqui, e sim em Ofertas.
  const faltaNome = !name.trim();

  const salvar = async () => {
    if (!name.trim()) { toast.error('Dê um nome ao grupo'); return; }
    if (entramSemPrazo.length) {
      toast.error(entramSemPrazo.length === 1
        ? 'A oferta escolhida está sem prazo. Defina a validade dela em Ofertas antes de ligar ao grupo.'
        : `${entramSemPrazo.length} ofertas escolhidas estão sem prazo. Defina a validade delas em Ofertas antes de ligar ao grupo.`);
      return;
    }
    setSalvando(true);
    try {
      const payload = { name: name.trim(), description: description.trim(), features: [...features] };
      let salvo: GrupoAcesso | null = null;
      if (grupo) {
        await atualizarGrupo(grupo.id, payload);
        toast.success('Grupo atualizado');
      } else {
        salvo = await criarGrupo(payload);
        toast.success('Grupo criado');
      }

      // As ofertas vão DEPOIS, porque o grupo novo só tem id agora. É uma
      // substituição: o que saiu da lista perde o vínculo.
      const alvo = grupo?.id ?? salvo?.id;
      if (alvo) {
        const escolhidas = catalogo
          .filter((o) => ofertas.includes(o.oferta_id))
          .map((o) => ({ id: o.oferta_id, produto_id: o.produto_id, nome: o.nome }));
        await definirOfertasDoGrupo(alvo, escolhidas);
        qc.invalidateQueries({ queryKey: ['guru-ofertas-catalogo'] });

        // Oferta que ENTROU neste grupo (vinda de nenhum grupo, de outro grupo
        // ou num grupo recém-criado): o banco já devolveu para a fila as vendas
        // paradas por ela (migração 20260916120000), mas sem rotina periódica
        // elas só andam quando o processador roda. O empurrão não trava o
        // Salvar e a falha fica calada. A função do banco não diz quantas
        // vendas voltaram, então um aviso aqui assustaria à toa quando não
        // havia nenhuma. A próxima venda empurra a fila de qualquer jeito.
        const entrou = catalogo.some((o) => ofertas.includes(o.oferta_id) && o.group_id !== alvo);
        if (entrou) {
          void processarVendasParadas().then((p) => {
            if (!p.ok) return;
            // O lote cria contas e dá grupos: relê vínculos, clientes e a lista
            // de Configurações, Usuários (contas e equipes), que não relê sozinha.
            qc.invalidateQueries({ queryKey: ['user-access-groups'] });
            qc.invalidateQueries({ queryKey: ['guru-clientes-ofertas'] });
            qc.invalidateQueries({ queryKey: ['admin-owners'] });
            qc.invalidateQueries({ queryKey: ['admin-all-members'] });
          });
        }
      }

      await qc.invalidateQueries({ queryKey: ['access-groups'] });
      // Quem já está no grupo passa a ver o novo conjunto no próximo carregamento.
      qc.invalidateQueries({ queryKey: ['acesso'] });
      onOpenChange(false);
      onSalvo?.(salvo);
    } catch (e) {
      toast.error((e as Error).message || 'Erro ao salvar o grupo');
    } finally {
      setSalvando(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {/* Coluna com miolo rolável: o rodapé com "Salvar" fica sempre à vista,
          por mais que a lista de funcionalidades cresça. */}
      <DialogContent className="glass-strong flex flex-col sm:max-w-lg">
        <DialogHeader>
          <TituloComDica dica="Marque as funcionalidades que os buffets deste grupo poderão usar.">
            {grupo ? 'Editar grupo' : 'Novo grupo de acesso'}
          </TituloComDica>
        </DialogHeader>

        {/* `-mx-1 … p-1`: o miolo rola, e sem folga lateral o ANEL DE FOCO dos
            campos era decepado na borda do overflow. A margem negativa devolve
            o alinhamento e o padding dá o respiro por onde o anel aparece —
            mesmo remédio do formulário de operação. */}
        <div className="-mx-1 -my-1 min-h-0 flex-1 space-y-3 overflow-y-auto p-1">
          {/* Quem entra neste grupo. A oferta é o único lugar que dá grupo a
              quem compra (decisão do dono de 16/09/2026): grupo, prazo e chave
              de ligar do produto não contam mais, então marcar aqui é o que
              faz a venda liberar.

              Em ordem decrescente de última venda: a oferta que acabou de
              vender é a que se está mapeando; a de 2023, raramente. São 349,
              por isso o menu tem busca e é largo — o nome delas é comprido e
              começa igual. */}
          <div>
            <div className="mb-1.5 flex items-center justify-between gap-2">
              <p className="text-xs font-medium text-muted-foreground">
                Ofertas que dão este grupo{' '}
                <span className="text-muted-foreground/70">({ofertas.length})</span>
              </p>
              {ofertas.length > 0 && (
                <button type="button" onClick={() => setOfertas([])}
                  className="rounded-md px-2 py-1 text-[11.5px] font-medium text-muted-foreground transition-colors hover:bg-muted">
                  Limpar
                </button>
              )}
            </div>
            <FiltroDropdown
              multi
              opcoes={catalogo.map((o) => ({
                value: o.oferta_id,
                label: o.nome || o.produto_nome || o.oferta_id,
              }))}
              valores={ofertas}
              onChange={setOfertas}
              rotuloTodos="Nenhuma oferta"
              title="Escolher as ofertas que liberam este grupo"
              className="w-full"
              classeMenu="w-[min(520px,88vw)]"
              // Sem cortar em uma linha: as ofertas de um mesmo produto começam
              // todas iguais ("A Escalada - Treinamento de…") e, truncadas,
              // viravam nove linhas idênticas. O que distingue — [LOTE 1],
              // GOLD, 2 INSC — só aparece com o nome inteiro.
              envolverTexto
            />
            {/* Oferta que já aponta para OUTRO grupo: marcar aqui muda o dono
                dela, e isso precisa estar na cara antes de salvar. */}
            {(() => {
              const roubadas = catalogo.filter(
                (o) => ofertas.includes(o.oferta_id) && o.group_id && o.group_id !== grupo?.id,
              );
              if (!roubadas.length) return null;
              return (
                <p className="mt-1.5 text-[11.5px] text-amber-700 dark:text-amber-400">
                  {roubadas.length === 1
                    ? '1 oferta escolhida já libera outro grupo e passará a liberar este.'
                    : `${roubadas.length} ofertas escolhidas já liberam outro grupo e passarão a liberar este.`}
                </p>
              );
            })()}
            {entramSemPrazo.length > 0 && (
              <p className="mt-1.5 text-[11.5px] text-destructive [overflow-wrap:anywhere]">
                {entramSemPrazo.length === 1 ? 'Sem prazo: ' : `${entramSemPrazo.length} sem prazo: `}
                {entramSemPrazo.map((o) => o.nome || o.produto_nome || o.oferta_id).join('; ')}.
                {' '}Oferta com grupo precisa de prazo: defina a validade em Ofertas antes.
              </p>
            )}
          </div>

          {/* O nome vem DEPOIS da oferta de propósito: na prática o grupo É a
              oferta, então escolher a oferta já batiza o grupo e este campo só
              precisa de atenção quando o nome for outro. */}
          <div>
            <label className="mb-1 block text-xs font-medium text-muted-foreground">Nome *</label>
            <Input value={name}
              onChange={(e) => { setName(e.target.value); setNomeVeioDaOferta(false); }}
              aria-invalid={faltaNome || undefined}
              className={cn(faltaNome && 'border-destructive')}
              placeholder="Ex.: Organização 2026" maxLength={60} autoFocus />
            {nomeVeioDaOferta && (
              <p className="mt-1 text-[11.5px] text-muted-foreground">
                Nome veio da oferta escolhida. Escreva por cima se este grupo tiver nome próprio.
              </p>
            )}
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-muted-foreground">Descrição (opcional)</label>
            <Textarea value={description} onChange={(e) => setDescription(e.target.value)}
              placeholder="Para que serve este grupo" rows={2} maxLength={300} />
          </div>
          <div>
            <div className="mb-1.5 flex items-center justify-between gap-2">
              <p className="text-xs font-medium text-muted-foreground">
                Funcionalidades <span className="text-muted-foreground/70">({features.size}/{FUNCIONALIDADES_VISIVEIS.length})</span>
              </p>
              {/* Atalhos: com a lista crescendo, marcar uma a uma cansa. */}
              <div className="flex items-center gap-1">
                {/* Os atalhos mexem só no que está à vista: uma funcionalidade
                    desligada continua gravada como estava, para não se perder
                    quando ela voltar. */}
                <button type="button"
                  onClick={() => setFeatures((atual) => {
                    const nova = new Set(atual);
                    FUNCIONALIDADES_VISIVEIS.forEach((f) => nova.add(f.key));
                    return nova;
                  })}
                  className="rounded-md px-2 py-1 text-[11.5px] font-medium text-muted-foreground transition-colors hover:bg-primary/10 hover:text-primary">
                  Marcar todas
                </button>
                <button type="button"
                  onClick={() => setFeatures((atual) => {
                    const nova = new Set(atual);
                    FUNCIONALIDADES_VISIVEIS.forEach((f) => nova.delete(f.key));
                    return nova;
                  })}
                  className="rounded-md px-2 py-1 text-[11.5px] font-medium text-muted-foreground transition-colors hover:bg-muted">
                  Limpar
                </button>
              </div>
            </div>
            <div className="space-y-1.5 rounded-lg border border-border p-2.5">
              {/* A descrição vira o "i" (padrão do sistema): solta embaixo de
                  cada nome, a lista de sete ocupava a tela inteira do celular.
                  O texto continua a um toque de quem precisa dele. */}
              {FUNCIONALIDADES_VISIVEIS.map((f) => (
                <label key={f.key} className="flex cursor-pointer items-center gap-2.5 rounded-md p-1.5 hover:bg-muted/50">
                  <input
                    type="checkbox"
                    className="h-4 w-4 shrink-0 accent-[hsl(var(--primary))]"
                    checked={features.has(f.key)}
                    onChange={() => alternar(f.key)}
                  />
                  <span className="flex min-w-0 items-center gap-1 text-[13px] font-medium text-foreground">
                    {f.label}
                    <InfoDica compacto rotulo={`Sobre: ${f.label}`}>
                      {f.descricao}
                      {f.notaAdmin && <span className="mt-1 block text-muted-foreground">{f.notaAdmin}</span>}
                    </InfoDica>
                  </span>
                </label>
              ))}
            </div>
          </div>
        </div>

        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>Cancelar</Button>
          <Button
            onClick={salvar}
            disabled={salvando || faltaNome}
            title={!salvando && faltaNome ? 'Preencha os campos com borda vermelha' : undefined}
          >
            {salvando ? 'Salvando...' : 'Salvar'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

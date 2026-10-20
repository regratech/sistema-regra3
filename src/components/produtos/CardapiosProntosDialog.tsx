// "Cardápios prontos" do buffet (pedido da dona, 19/10/2026: "alguns buffets
// já deixam alguns cardápios padrões ... tipo cardápio premium, pro"). Aqui se
// renomeia e se exclui. Pedido da dona, 19/10/2026: "opção de criar cardápio
// aqui também". O cardápio também nasce aqui (Novo cardápio) e tem os pratos
// trocados (Editar pratos), sem precisar montar um orçamento antes. Os pratos
// saem da mesma janela de escolher do orçamento (EscolherPratos).
// Pedido da dona, 19/10/2026: "aqui também coloca pra ele escolher o modelo
// de layout que ele vai usar ou se vai usar o resumido". O editor ganhou o
// Layout da proposta (opcional) e a lista mostra o escolhido numa etiqueta.
import { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { BookOpen, Calculator, Check, ListChecks, Loader2, Pencil, Plus, Trash2, X } from 'lucide-react';
import { Dialog, DialogContent, DialogFooter, DialogHeader } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Campo, Texto } from '@/components/crm/Campos';
import InfoDica, { TituloComDica } from '@/components/InfoDica';
import ConfirmDialog from '@/components/ConfirmDialog';
import CampoNumero from '@/components/produtos/CampoNumero';
import Selecao from '@/components/Selecao';
import { OPCOES_DE_LAYOUT, rotuloDoLayout } from '@/components/produtos/layout-do-cardapio';
import EscolherPratos from '@/components/produtos/EscolherPratos';
import { useItensDasFichas, usePrecosDeReferencia, useReceitas } from '@/hooks/use-produtos';
import { usePrecificacaoEscopo } from '@/hooks/use-precificacao-escopo';
import { cn } from '@/lib/utils';
import { custoBaseDaReceita } from '@/lib/precificacao';
import { posicaoDaCategoria, type ItemDaFicha, type Receita } from '@/lib/produtos';
import {
  excluirCardapioPronto, listarCardapiosProntos, renomearCardapioPronto, salvarCardapioPronto,
  type CardapioPronto, type PratoDoCardapioPronto,
} from '@/lib/precificacao-store';
import {
  chaveDoCardapio, chaveDosCardapios, contarPratos, layoutDoCardapio, resumoDasCategorias, rotuloDoCardapio,
  type LayoutDoCardapio,
} from '@/lib/cardapio-pronto';

const TRAVA = 'Preencha os campos com borda vermelha';
const SEM_PRATOS = 'Escolha os pratos';
const NOME_REPETIDO = 'Já existe um cardápio pronto com esse nome.';
/** O limite da tabela (prec_cardapio_pronto_itens), o mesmo do Cardápio pronto do orçamento. */
const MAXIMO_DE_PRATOS = 400;
/** A janela de escolher pede os convidados; o cardápio pronto não tem evento, então vale 100 (o custo mostrado é por convidado do mesmo jeito). */
const CONVIDADOS_DE_REFERENCIA = 100;
const SEM_FICHA: ItemDaFicha[] = [];
const dataBr = (iso: string) => (iso ? iso.slice(0, 10).split('-').reverse().join('/') : '');

/** O cardápio aberto no editor: sem id é um novo. */
interface Rascunho { id: string | null; nome: string; itens: PratoDoCardapioPronto[]; layout: LayoutDoCardapio | null }

/** O prato como o cardápio guarda: o mesmo formato do que vem do orçamento. */
const pratoDaReceita = (r: Receita): PratoDoCardapioPronto => ({
  receita_id: r.id, nome: r.nome, categoria: r.categoria, medida: r.medida,
  porcao: r.porcao ?? 0, fator_correcao: r.fator_correcao || 1,
});

/**
 * As receitas que o buffet enxerga e o custo de hoje de cada uma (ficha técnica
 * x preço de referência), do mesmo jeito que a tela do orçamento faz. Só roda
 * com o editor aberto: a lista dos cardápios não precisa dessas leituras.
 */
function useReceitasComCusto(empresaId: string) {
  const escopo = usePrecificacaoEscopo();
  const receitas = useReceitas(escopo);
  const { data: itensDasFichas = SEM_FICHA } = useItensDasFichas(escopo);
  const { produtos, porProduto: precos } = usePrecosDeReferencia(escopo);
  const todas = receitas.data;
  const custoDeHoje = useMemo(() => {
    const porId = new Map(produtos.map((p) => [p.id, p]));
    const fichas = new Map<string, ItemDaFicha[]>();
    itensDasFichas.forEach((i) => {
      const l = fichas.get(i.receita_id);
      if (l) l.push(i); else fichas.set(i.receita_id, [i]);
    });
    const mapa = new Map<string, number | null>();
    (todas ?? []).forEach((r) => mapa.set(r.id, custoBaseDaReceita(r, fichas.get(r.id) ?? SEM_FICHA, porId, precos)));
    return mapa;
  }, [todas, itensDasFichas, produtos, precos]);
  // As da base e as do buffet, ativas (o mesmo filtro do orçamento).
  const disponiveis = useMemo(
    () => (todas ?? []).filter((r) => r.ativo && (r.empresa_id === null || r.empresa_id === empresaId)),
    [todas, empresaId],
  );
  return { disponiveis, custoDeHoje, carregando: !!receitas.isLoading };
}

/** O editor do cardápio (o segundo passo da janela): nome e pratos com a porção. */
function EditorDoCardapio({
  empresaId, inicial, outros, onVoltar,
}: {
  empresaId: string;
  inicial: Rascunho;
  /** Os outros cardápios do buffet, para avisar do nome repetido antes de gravar. */
  outros: CardapioPronto[];
  onVoltar: () => void;
}) {
  const qc = useQueryClient();
  const { disponiveis, custoDeHoje, carregando } = useReceitasComCusto(empresaId);
  const [nome, setNome] = useState(inicial.nome);
  const [itens, setItens] = useState<PratoDoCardapioPronto[]>(inicial.itens);
  const [layout, setLayout] = useState<LayoutDoCardapio | null>(inicial.layout);
  const [escolhendo, setEscolhendo] = useState(false);
  const [gravando, setGravando] = useState(false);
  // O nome repetido que o banco recusou (outra pessoa gravou no meio do caminho).
  const [recusado, setRecusado] = useState<string | null>(null);

  const receitaPorId = useMemo(() => new Map(disponiveis.map((r) => [r.id, r])), [disponiveis]);
  const jaNoCardapio = useMemo(
    () => new Set(itens.map((i) => i.receita_id).filter((x): x is string => !!x)),
    [itens],
  );
  // Os pratos agrupados pela parte do cardápio, na ordem do cardápio; dentro
  // da parte, na ordem em que entraram.
  const ordem = itens.map((_, i) => i).sort((a, b) =>
    posicaoDaCategoria(itens[a].categoria) - posicaoDaCategoria(itens[b].categoria) || a - b);

  const repetido = outros.some((c) => c.id !== inicial.id && chaveDoCardapio(c.nome) === chaveDoCardapio(nome))
    || (recusado != null && chaveDoCardapio(recusado) === chaveDoCardapio(nome));
  const faltaNome = !nome.trim() || repetido;
  const semPorcao = itens.some((i) => !(i.porcao > 0));
  const travado = faltaNome ? (repetido ? NOME_REPETIDO : TRAVA) : itens.length === 0 ? SEM_PRATOS : semPorcao ? TRAVA : null;

  const adicionar = (ids: string[]) => {
    const novos = ids.map((id) => receitaPorId.get(id)).filter((r): r is Receita => !!r).map(pratoDaReceita);
    setItens((l) => [...l, ...novos]);
    if (novos.some((n) => !(n.porcao > 0))) toast.info('Algum prato veio sem porção: preencha a porção por convidado.');
  };
  const mudarPorcao = (i: number, porcao: number) => setItens((l) => l.map((x, j) => (j === i ? { ...x, porcao } : x)));
  const tirar = (i: number) => setItens((l) => l.filter((_, j) => j !== i));

  async function gravar() {
    if (travado || gravando) return;
    if (itens.length > MAXIMO_DE_PRATOS) { toast.error(`Um cardápio pronto vai até ${MAXIMO_DE_PRATOS} pratos.`); return; }
    setGravando(true);
    try {
      const salvo = await salvarCardapioPronto(empresaId, { id: inicial.id, nome, itens, layout });
      await qc.invalidateQueries({ queryKey: chaveDosCardapios(empresaId) });
      toast.success(`${rotuloDoCardapio(salvo?.nome || nome)} salvo. Os próximos orçamentos já podem usar.`);
      onVoltar();
    } catch (e) {
      const msg = (e as Error).message;
      // O nome repetido vai para o campo, não para um aviso que some.
      if (msg === NOME_REPETIDO) setRecusado(nome);
      else toast.error('Não foi possível salvar o cardápio', { description: msg });
    } finally {
      setGravando(false);
    }
  }

  return (
    <>
      <DialogHeader>
        <TituloComDica dica={
          `Dê um nome e escolha os pratos, com a porção de cada um por convidado. O custo não fica guardado: o orçamento que usar o cardápio calcula pelo preço de hoje.${inicial.id ? ' Os orçamentos que já usaram este cardápio não mudam.' : ''}`
        }>
          {inicial.id ? 'Editar cardápio' : 'Novo cardápio'}
        </TituloComDica>
      </DialogHeader>

      <form
        className="flex min-h-0 flex-1 flex-col gap-3 text-[13px]"
        onSubmit={(e) => { e.preventDefault(); void gravar(); }}
      >
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1">
            <Campo label="Nome *" falta={faltaNome}>
              <Texto
                autoFocus={!inicial.id}
                aria-label="Nome do cardápio"
                value={nome}
                maxLength={80}
                placeholder="Ex.: Cardápio premium"
                onChange={(e) => setNome(e.target.value)}
              />
            </Campo>
            {repetido && <p className="text-[12px] text-destructive">{NOME_REPETIDO}</p>}
          </div>
          <Campo label="Layout da proposta" dica="Com que documento a proposta sai quando o orçamento usar este cardápio: um dos modelos ou o resumo do evento. Sem preferência, vale o que a proposta já tiver. Dá para trocar depois na aba Visual e PDF.">
            <Selecao
              value={layout ?? ''}
              onChange={(v) => setLayout(layoutDoCardapio(v))}
              options={OPCOES_DE_LAYOUT}
              vazio="Sem preferência"
              busca={false}
              title="Layout da proposta"
              className="h-8 py-1 text-[13px]"
            />
          </Campo>
        </div>

        {itens.length === 0 ? (
          <button type="button" onClick={() => setEscolhendo(true)} disabled={carregando}
            className="flex w-full flex-col items-center gap-1 rounded-lg border border-dashed border-border px-4 py-8 text-center transition-colors hover:border-primary/50 hover:bg-muted/30 disabled:opacity-60">
            {carregando ? <Loader2 className="h-7 w-7 animate-spin text-muted-foreground/50" /> : <Calculator className="h-7 w-7 text-muted-foreground/50" />}
            <span className="text-[14px] font-medium text-foreground">Escolher os pratos</span>
            <span className="text-[12.5px] text-muted-foreground">Marque vários de uma vez, por parte do cardápio</span>
          </button>
        ) : (
          <ul className="min-h-0 flex-1 divide-y divide-border/70 overflow-y-auto rounded-lg border border-border" aria-label="Pratos do cardápio">
            {ordem.map((i, pos) => {
              const item = itens[i];
              const abre = pos === 0 || itens[ordem[pos - 1]].categoria !== item.categoria;
              return (
                <li key={`${item.receita_id ?? item.nome}-${i}`}>
                  {abre && (
                    <p className="bg-muted/20 px-2.5 py-0.5 text-[10.5px] font-semibold uppercase tracking-wide text-muted-foreground">
                      {item.categoria || 'Sem parte'}
                    </p>
                  )}
                  <div className="flex items-center gap-2 px-2.5 py-1">
                    <span className="min-w-0 flex-1 truncate text-foreground" title={item.nome}>{item.nome}</span>
                    <div className="w-[110px] shrink-0">
                      <CampoNumero
                        valor={item.porcao}
                        onMudar={(v) => mudarPorcao(i, v ?? 0)}
                        sufixo={item.medida}
                        aria-label={`Porção de ${item.nome}`}
                        title="Porção por convidado"
                        className={cn(!(item.porcao > 0) && '!border-destructive')}
                      />
                    </div>
                    <button type="button" aria-label={`Tirar ${item.nome} do cardápio`} title="Tirar do cardápio"
                      onClick={() => tirar(i)}
                      className="shrink-0 rounded-md p-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground">
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}

        {itens.length > 0 && (
          <div className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 text-[12.5px] tabular-nums text-muted-foreground">
              {contarPratos(itens.length)}
              <InfoDica compacto rotulo="Sobre: porção">A porção é por convidado, na medida da receita.</InfoDica>
            </span>
            <Button type="button" variant="outline" size="sm" className="h-8" disabled={carregando} onClick={() => setEscolhendo(true)}>
              <Plus className="mr-1 h-4 w-4" />Escolher os pratos
            </Button>
          </div>
        )}

        <DialogFooter className="flex-row justify-end gap-2">
          <Button type="button" variant="outline" onClick={onVoltar}>Cancelar</Button>
          <span title={travado ?? undefined}>
            <Button type="submit" disabled={!!travado || gravando}>{gravando ? 'Salvando…' : 'Salvar'}</Button>
          </span>
        </DialogFooter>
      </form>

      <EscolherPratos
        aberto={escolhendo}
        onFechar={() => setEscolhendo(false)}
        receitas={disponiveis}
        custoDeHoje={custoDeHoje}
        convidados={CONVIDADOS_DE_REFERENCIA}
        jaNoCardapio={jaNoCardapio}
        onAdicionar={adicionar}
      />
    </>
  );
}

export default function CardapiosProntosDialog({
  aberto, onFechar, empresaId,
}: {
  aberto: boolean;
  onFechar: () => void;
  empresaId: string;
}) {
  const qc = useQueryClient();
  const lista = useQuery({
    queryKey: chaveDosCardapios(empresaId),
    enabled: aberto,
    queryFn: () => listarCardapiosProntos(empresaId),
  });
  const cardapios = lista.data ?? [];
  const [editando, setEditando] = useState<{ id: string; nome: string } | null>(null);
  const [gravando, setGravando] = useState(false);
  const [excluir, setExcluir] = useState<CardapioPronto | null>(null);
  // O editor de nome e pratos (19/10/2026): ocupa a janela no lugar da lista.
  const [rascunho, setRascunho] = useState<Rascunho | null>(null);

  const repetido = !!editando && cardapios.some(
    (c) => c.id !== editando.id && chaveDoCardapio(c.nome) === chaveDoCardapio(editando.nome),
  );
  const falta = !!editando && (!editando.nome.trim() || repetido);

  const novoCardapio = () => { setEditando(null); setRascunho({ id: null, nome: '', itens: [], layout: null }); };
  const botaoNovo = (
    <Button size="sm" className="h-8" onClick={novoCardapio}>
      <Plus className="mr-1 h-4 w-4" />Novo cardápio
    </Button>
  );

  async function renomear() {
    if (!editando || falta || gravando) return;
    setGravando(true);
    try {
      await renomearCardapioPronto(editando.id, editando.nome);
      await qc.invalidateQueries({ queryKey: chaveDosCardapios(empresaId) });
      toast.success('Nome do cardápio trocado.');
      setEditando(null);
    } catch (e) {
      toast.error('Não foi possível trocar o nome', { description: (e as Error).message });
    } finally {
      setGravando(false);
    }
  }

  return (
    <Dialog open={aberto} onOpenChange={(v) => !v && onFechar()}>
      <DialogContent
        // No editor, o Esc volta para a lista em vez de fechar a janela toda.
        onEscapeKeyDown={(e) => { if (rascunho) { e.preventDefault(); setRascunho(null); } }}
        className="flex max-h-[90dvh] flex-col gap-3 sm:max-w-xl [&_.glass-input]:!rounded [&_input.glass-input]:h-8 [&_input.glass-input]:py-1 [&_input.glass-input]:text-[13px]"
      >
        {rascunho ? (
          <EditorDoCardapio
            // Um editor novo para cada cardápio aberto: o estado não vaza de um para o outro.
            key={rascunho.id ?? 'novo'}
            empresaId={empresaId}
            inicial={rascunho}
            outros={cardapios}
            onVoltar={() => setRascunho(null)}
          />
        ) : (
          <>
            <DialogHeader className="flex-row items-center justify-between gap-2 space-y-0 pr-6">
              <TituloComDica dica="Os cardápios que o buffet já deixa montados, como premium ou pro. No orçamento, o Cardápio pronto traz os pratos com o custo de hoje e depois dá para mudar o que quiser. Os orçamentos que já usaram um cardápio não mudam.">
                Cardápios prontos
              </TituloComDica>
              {!lista.isLoading && botaoNovo}
            </DialogHeader>

            {lista.isLoading ? (
              <div className="flex justify-center py-10"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>
            ) : cardapios.length === 0 ? (
              <div className="flex flex-col items-center gap-3 rounded-lg border border-dashed border-border px-4 py-10 text-center">
                <BookOpen className="h-7 w-7 text-muted-foreground/50" />
                <p className="flex items-center gap-1.5 text-[14px] font-medium text-foreground">
                  Nenhum cardápio pronto ainda
                  <InfoDica rotulo="Como criar um cardápio pronto">
                    Use Novo cardápio para dar um nome e escolher os pratos. Também dá para montar os pratos dentro
                    de um orçamento e, no título do bloco Cardápio, abrir Cardápio pronto e usar Salvar este cardápio
                    como novo. Ele aparece aqui e nos próximos orçamentos.
                  </InfoDica>
                </p>
                {botaoNovo}
              </div>
            ) : (
              <ul className="min-h-0 flex-1 divide-y divide-border overflow-y-auto rounded-lg border border-border text-[13px]">
                {cardapios.map((c) => {
                  const emEdicao = editando?.id === c.id;
                  return (
                    <li key={c.id} className="flex items-center gap-2 px-3 py-1.5">
                      {emEdicao ? (
                        <div className="flex min-w-0 flex-1 items-center gap-1.5">
                          <Texto
                            autoFocus
                            aria-label="Nome do cardápio"
                            value={editando.nome}
                            maxLength={80}
                            placeholder="Ex.: Cardápio premium"
                            onChange={(e) => setEditando({ id: c.id, nome: e.target.value })}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') { e.preventDefault(); void renomear(); }
                              if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setEditando(null); }
                            }}
                            className={cn('min-w-0 flex-1', falta && '!border-destructive')}
                            title={repetido ? NOME_REPETIDO : undefined}
                          />
                          <span title={falta ? (repetido ? NOME_REPETIDO : TRAVA) : undefined}>
                            <Button size="icon" className="h-8 w-8" aria-label="Salvar o nome" disabled={falta || gravando} onClick={() => void renomear()}>
                              <Check className="h-4 w-4" />
                            </Button>
                          </span>
                          <Button size="icon" variant="ghost" className="h-8 w-8" aria-label="Cancelar" onClick={() => setEditando(null)}>
                            <X className="h-4 w-4" />
                          </Button>
                        </div>
                      ) : (
                        <>
                          <div className="min-w-0 flex-1">
                            <p className="flex min-w-0 items-center gap-1.5">
                              <span className="truncate font-medium text-foreground" title={c.nome}>{c.nome}</span>
                              {rotuloDoLayout(c.layout) && (
                                <span className="shrink-0 rounded border border-border bg-muted/40 px-1.5 text-[11px] leading-[18px] text-muted-foreground"
                                  title="Layout da proposta">
                                  {rotuloDoLayout(c.layout)}
                                </span>
                              )}
                            </p>
                            <p className="truncate text-[12px] text-muted-foreground">
                              {contarPratos(c.itens.length)}
                              {c.itens.length > 0 && ` · ${resumoDasCategorias(c.itens)}`}
                            </p>
                          </div>
                          <span className="hidden shrink-0 text-[12px] tabular-nums text-muted-foreground sm:inline" title="Atualizado em">
                            {dataBr(c.atualizado_em)}
                          </span>
                          <Button variant="ghost" size="icon" className="h-7 w-7" title="Editar pratos" aria-label={`Editar os pratos de ${c.nome}`}
                            onClick={() => { setEditando(null); setRascunho({ id: c.id, nome: c.nome, itens: c.itens, layout: c.layout ?? null }); }}>
                            <ListChecks className="h-3.5 w-3.5" />
                          </Button>
                          <Button variant="ghost" size="icon" className="h-7 w-7" title="Renomear" aria-label={`Renomear ${c.nome}`}
                            onClick={() => setEditando({ id: c.id, nome: c.nome })}>
                            <Pencil className="h-3.5 w-3.5" />
                          </Button>
                          <Button variant="ghost" size="icon" className="h-7 w-7" title="Excluir" aria-label={`Excluir ${c.nome}`}
                            onClick={() => setExcluir(c)}>
                            <Trash2 className="h-3.5 w-3.5 text-destructive" />
                          </Button>
                        </>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </>
        )}

        <ConfirmDialog
          open={!!excluir}
          onOpenChange={(v) => !v && setExcluir(null)}
          title={`Excluir o cardápio "${excluir?.nome ?? ''}"?`}
          description="Ele sai da lista dos próximos orçamentos. Os orçamentos que já usaram este cardápio não mudam."
          confirmLabel="Excluir"
          destrutiva
          onConfirm={async () => {
            const alvo = excluir;
            setExcluir(null);
            if (!alvo) return;
            try {
              await excluirCardapioPronto(alvo.id);
              await qc.invalidateQueries({ queryKey: chaveDosCardapios(empresaId) });
              toast.success('Cardápio excluído.');
            } catch (e) {
              toast.error('Não foi possível excluir', { description: (e as Error).message });
            }
          }}
        />
      </DialogContent>
    </Dialog>
  );
}

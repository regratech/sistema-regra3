import { chamarRepositorio } from '@/encomendas/dados/repositorio';
import { formatarDataCurta, NOME_DO_TIPO } from '@/encomendas/dominio/agenda';
import type { ComandaDaCozinha } from '@/encomendas/dominio/cozinha';
import { normalizarNome } from '@/encomendas/dominio/custos';
import { rotuloDaQuantidade, type Pedido } from '@/encomendas/dominio/pedidos';
import type { IngredienteParaComprar, ProdutoDaProducao } from '@/encomendas/dominio/producao';
import { emFrase } from '@/encomendas/dominio/titulo';
import { cn } from '@/lib/utils';

// As regras e os textos que a Ordem de produção (por pedido e por item) usa nas duas visões; as da origem estão em adm/producao.tsx.

/** O visual dos blocos da janela do pedido e da visão por item (o ESTILO de adm/janela-do-produto.tsx, sobre os tokens do Regra+). */
export const ESTILO = {
  janela: cn(
    'flex h-[calc(100dvh-1rem)] w-[calc(100%-1rem)] max-w-2xl flex-col gap-0 overflow-hidden border-border bg-muted p-0 sm:h-auto sm:p-0 sm:max-h-[92vh] sm:w-[calc(100%-2rem)]',
    '[&>button:last-child]:right-4 [&>button:last-child]:top-4 [&>button:last-child]:rounded-full [&>button:last-child]:border [&>button:last-child]:border-border [&>button:last-child]:bg-card [&>button:last-child]:p-1.5 [&>button:last-child]:text-foreground [&>button:last-child]:shadow-sm',
  ),
  conteudo: 'flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-4 sm:p-5',
  // sem as margens negativas do DialogFooter: a janela não tem espaço nas bordas (p-0) e cortaria o rodapé
  rodape: 'mx-0 mb-0 flex-row items-center justify-between gap-2 border-t border-border bg-muted px-4 py-3 sm:mx-0 sm:mb-0 sm:justify-between sm:px-5',
  bloco: 'rounded-xl border border-border bg-card p-4 sm:p-5',
  tituloDoBloco: 'mb-3 flex items-center gap-2.5 text-lg font-semibold',
  icone: 'grid h-9 w-9 shrink-0 place-items-center rounded-full bg-accent text-accent-foreground [&_svg]:h-[18px] [&_svg]:w-[18px]',
};

/** "2 unidades · 20 pessoas" (o que houver). */
export function rotuloDasQuantidades(l: Pick<ProdutoDaProducao, 'unidades' | 'pessoas'>): string {
  const partes = [];
  if (l.unidades) partes.push(rotuloDaQuantidade({ modo: 'unidades', quantidade: l.unidades }));
  if (l.pessoas) partes.push(rotuloDaQuantidade({ modo: 'pessoas', quantidade: l.pessoas }));
  return emFrase(partes.join(' · '));
}

/** "Retirada · Qui, 24/12 · 10:00" (o que houver). */
export const quandoSai = (p: Pedido) =>
  emFrase([p.entrega?.tipo && NOME_DO_TIPO[p.entrega.tipo], p.entrega?.data && formatarDataCurta(p.entrega.data), p.entrega?.horario].filter(Boolean).join(' · '));

/** Como o pedido está na cozinha: a comanda chega sozinha; aqui só se acompanha. */
export function naCozinha(c: ComandaDaCozinha | undefined): string {
  if (!c) return 'Na cozinha';
  if (c.pronta) return 'Pronto na cozinha';
  const etapas = c.itens.flatMap((i) => i.etapas).filter((e) => e.situacao !== 'Não Precisa');
  const prontas = etapas.filter((e) => e.situacao === 'Pronta' || e.situacao === 'Pronto no Estoque').length;
  if (!c.itens.some((i) => i.situacao !== 'A Fazer')) return 'Na cozinha: a fazer';
  return `Na cozinha: ${prontas} de ${etapas.length} ${etapas.length === 1 ? 'etapa pronta' : 'etapas prontas'}`;
}

/** Pôr na lista (com a origem do pedido) ou tirar a origem do pedido da lista, na ordem. */
export type Mudanca =
  | { tipo: 'marcar'; ingrediente: Pick<IngredienteParaComprar, 'nome' | 'unidade' | 'quantidade'>; origem: string }
  | { tipo: 'desmarcar'; nome: string; unidade: string; origem: string };

/** Grava uma mudança no servidor, pelos mesmos métodos da origem (`compras.adicionar` e `compras.removerOrigem`). */
export async function gravarMudanca(m: Mudanca): Promise<void> {
  if (m.tipo === 'marcar') await chamarRepositorio('compras', 'adicionar', m.ingrediente, m.origem);
  else await chamarRepositorio('compras', 'removerOrigem', normalizarNome(m.nome), m.origem, m.unidade);
}

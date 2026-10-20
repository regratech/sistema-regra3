// O "Layout da proposta" do cardápio pronto (pedido da dona, 19/10/2026, na
// janela "Cardápios prontos": "aqui também coloca pra ele escolher o modelo de
// layout que ele vai usar ou se vai usar o resumido"). As opções saem do
// registro de modelos, para um modelo novo aparecer aqui sem mexer nesta
// lista; o nome é o que a galeria mostra (o id "modelo-01" se chama Modelo 02).
import type { OpcaoSelecao } from '@/components/Selecao';
import { MODELOS, modeloPorId } from '@/proposta/nucleo';
import type { LayoutDoCardapio } from '@/lib/cardapio-pronto';

export const OPCOES_DE_LAYOUT: OpcaoSelecao[] = [
  ...MODELOS.map((m) => ({ value: m.manifesto.id, label: `${m.manifesto.nome} · ${m.manifesto.descricao}` })),
  { value: 'resumo', label: 'Resumo do evento' },
];

/** O nome curto do layout, para a etiqueta da lista e o aviso do orçamento ("Modelo 02", "Resumo"). */
export const rotuloDoLayout = (layout: LayoutDoCardapio | null | undefined): string | null =>
  (!layout ? null : layout === 'resumo' ? 'Resumo' : modeloPorId(layout)?.manifesto.nome ?? null);

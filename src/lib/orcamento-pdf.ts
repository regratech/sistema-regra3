// O PDF do resultado do orçamento, que vai anexado ao histórico do negócio
// (ou aos documentos do cliente) quando a pessoa salva (14/10/2026).
//
// É o registro INTERNO do buffet: mostra custo, margem e lucro. Não é a
// proposta que vai para o cliente. A jsPDF só carrega aqui, na hora de salvar,
// para não pesar a abertura da tela.
import { brl } from '@/lib/financeiro';
import type { FuncaoDaEquipe, ItemDoOrcamento, Orcamento, Resultado } from '@/lib/precificacao';

export interface DadosDoPdf {
  orcamento: Orcamento;
  itens: ItemDoOrcamento[];
  equipe: FuncaoDaEquipe[];
  resultado: Resultado;
  /** "Casamento · Ana" ou o nome do cliente. */
  paraQuem: string;
  /** Quem salvou, para o rodapé. */
  autor?: string | null;
}

const ROTULO_TIPO = { simulacao: 'Simulação de orçamento', proposta: 'Proposta de orçamento' } as const;

const dataBr = (iso: string | null) => (iso ? iso.slice(0, 10).split('-').reverse().join('/') : '');
const numero = (n: number, casas = 1) => n.toLocaleString('pt-BR', { maximumFractionDigits: casas });
const pct = (n: number) => `${numero(n)}%`;

/** O nome do arquivo: tipo, nome do orçamento e versão, sem caractere que o celular estranhe. */
export function nomeDoArquivo(o: Pick<Orcamento, 'nome' | 'versao'> & { tipo?: string; codigo?: number | null }): string {
  const limpo = o.nome.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-zA-Z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '').slice(0, 60) || 'orcamento';
  const tipo = o.tipo === 'proposta' ? 'proposta' : 'simulacao';
  return `${tipo}-${o.codigo ? `${o.codigo}-` : ''}${limpo}-v${o.versao}.pdf`;
}

export async function gerarPdfDoOrcamento(d: DadosDoPdf): Promise<Blob> {
  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const { orcamento: o, resultado: r } = d;
  const margem = 16;
  const largura = 210 - margem * 2;
  let y = 18;

  const novaPaginaSePrecisar = (altura: number) => {
    if (y + altura > 280) { doc.addPage(); y = 18; }
  };
  const titulo = (texto: string) => {
    novaPaginaSePrecisar(14);
    y += 4;
    doc.setFont('helvetica', 'bold').setFontSize(11).setTextColor(40);
    doc.text(texto, margem, y);
    y += 2;
    doc.setDrawColor(210).line(margem, y, margem + largura, y);
    y += 5;
  };
  const linha = (esq: string, dir: string, forte = false, recuo = 0) => {
    novaPaginaSePrecisar(6);
    doc.setFont('helvetica', forte ? 'bold' : 'normal').setFontSize(9.5).setTextColor(forte ? 20 : 70);
    const partes = doc.splitTextToSize(esq, largura - 48 - recuo) as string[];
    doc.text(partes, margem + recuo, y);
    doc.text(dir, margem + largura, y, { align: 'right' });
    y += 5 * partes.length;
  };

  // ── Cabeçalho ──
  const tipo = (o as Orcamento & { tipo?: 'simulacao' | 'proposta' }).tipo ?? 'simulacao';
  doc.setFont('helvetica', 'bold').setFontSize(16).setTextColor(20);
  doc.text(ROTULO_TIPO[tipo], margem, y);
  y += 7;
  doc.setFont('helvetica', 'normal').setFontSize(10).setTextColor(70);
  doc.text(`${o.codigo ? `#${o.codigo} · ` : ''}${o.nome} · versão ${o.versao}`, margem, y);
  y += 5;
  const sobre = [
    d.paraQuem && `Para: ${d.paraQuem}`,
    `${o.convidados} convidados`,
    o.data_evento && `Evento em ${dataBr(o.data_evento)}`,
  ].filter(Boolean).join('  ·  ');
  doc.text(sobre, margem, y);
  y += 9;

  // ── O preço ──
  doc.setFillColor(246, 244, 239).roundedRect(margem, y - 5, largura, 18, 2, 2, 'F');
  doc.setFont('helvetica', 'bold').setFontSize(15).setTextColor(20);
  doc.text(brl(r.cascata.preco), margem + 4, y + 3);
  doc.setFont('helvetica', 'normal').setFontSize(10).setTextColor(70);
  doc.text(`${brl(r.precoPorConvidado)} por convidado`, margem + 4, y + 9);
  doc.text(`Custo total ${brl(r.custoTotal)}  ·  markup ${numero(r.markup, 2)}`, margem + largura - 4, y + 3, { align: 'right' });
  doc.text(`Lucro ${brl(r.divisao.lucro)} (${pct(r.divisao.lucroPct)})`, margem + largura - 4, y + 9, { align: 'right' });
  y += 20;

  // ── Cardápio ──
  titulo('Cardápio');
  if (d.itens.length === 0) {
    linha('Nenhum prato no cardápio', '');
  } else {
    let categoria = '';
    r.itens.forEach((l) => {
      if (l.item.categoria !== categoria) {
        categoria = l.item.categoria;
        novaPaginaSePrecisar(7);
        doc.setFont('helvetica', 'bold').setFontSize(8.5).setTextColor(120);
        doc.text(categoria.toUpperCase(), margem, y);
        y += 4.5;
      }
      linha(`${l.item.nome} · ${numero(l.item.porcao)} ${l.item.medida} por convidado`, l.custo != null ? brl(l.custo) : 'sem custo', false, 2);
    });
    linha(`Comida · ${numero(r.gramasPorConvidado)} g por convidado${o.producao_pct > 0 ? ` · produção ${numero(o.producao_pct)}% a mais` : ''}`, brl(r.alimentos), true);
  }

  // ── Equipe ──
  titulo('Equipe');
  r.equipe.filter((l) => l.quantidade > 0).forEach((l) => {
    const diarias = l.funcao.diarias === 1 ? '1 diária' : `${numero(l.funcao.diarias)} diárias`;
    linha(`${l.funcao.funcao} · ${l.quantidade} x ${diarias} de ${brl(l.funcao.valor_diaria)}`, brl(l.total), false, 2);
  });
  linha(`Equipe · ${r.pessoasDaEquipe} pessoas`, brl(r.maoDeObra), true);

  // ── A conta ──
  titulo('Como o preço foi calculado');
  linha('Comida', brl(r.alimentos));
  if (r.alimentacaoEquipe > 0) linha('Alimentação da equipe', brl(r.alimentacaoEquipe));
  linha(`Bebida, gelo e descartáveis (${brl(o.verba_bebida + o.verba_gelo + o.verba_descartaveis)} por convidado)`, brl(r.verbas.total));
  linha('CMV', brl(r.cmv), true);
  linha('Equipe', brl(r.maoDeObra));
  linha(`Louças e frete (${numero(o.loucas_pct)} para cada ${numero(o.cmv_alvo_pct)} de CMV)`, brl(r.loucas));
  linha(`Verba extra (${numero(o.extra_pct)} para cada ${numero(o.cmv_alvo_pct)} de CMV)`, brl(r.extra));
  if (r.degustacao > 0) linha('Degustação', brl(r.degustacao));
  linha('Custo total', brl(r.custoTotal), true);
  linha(`Margem de contribuição (${pct(o.margem_pct)})`, brl(r.cascata.margem));
  linha(`Comissão (${pct(o.comissao_pct)})`, brl(r.cascata.comissao));
  if (o.outros_pct > 0) linha(`Outros (${pct(o.outros_pct)})`, brl(r.cascata.outros));
  linha(`Impostos (${pct(o.imposto_pct)})`, brl(r.cascata.imposto));
  linha('Preço do evento', brl(r.cascata.preco), true);

  titulo('Para onde vai a margem');
  linha(`Despesas fixas (${pct(o.despesas_fixas_pct)})`, brl(r.divisao.despesasFixas));
  linha(`Investimento (${pct(o.investimento_pct)})`, brl(r.divisao.investimento));
  linha(`Lucro (${pct(r.divisao.lucroPct)})`, brl(r.divisao.lucro), true);
  linha(`Sobre o valor sem imposto: CMV ${pct(r.cmvPct)} (alvo ${pct(o.cmv_alvo_pct)})  ·  Equipe ${pct(r.maoDeObraPct)} (alvo ${pct(o.equipe_alvo_pct)})`, '');

  if (o.observacoes?.trim()) {
    doc.setFont('helvetica', 'normal').setFontSize(9.5);
    const partes = doc.splitTextToSize(o.observacoes.trim(), largura) as string[];
    // O título não fica sozinho no pé da página, longe do texto.
    novaPaginaSePrecisar(16 + 5 * partes.length);
    titulo('Observações');
    doc.setFont('helvetica', 'normal').setFontSize(9.5).setTextColor(70);
    doc.text(partes, margem, y);
    y += 5 * partes.length;
  }

  // ── Rodapé em todas as páginas ──
  const agora = new Date();
  const quando = `${agora.toLocaleDateString('pt-BR')} às ${agora.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`;
  const paginas = doc.getNumberOfPages();
  for (let p = 1; p <= paginas; p += 1) {
    doc.setPage(p);
    doc.setFont('helvetica', 'normal').setFontSize(8).setTextColor(140);
    doc.text(`Uso interno do buffet · gerado em ${quando}${d.autor ? ` por ${d.autor}` : ''}`, margem, 290);
    doc.text(`${p}/${paginas}`, margem + largura, 290, { align: 'right' });
  }

  return doc.output('blob');
}

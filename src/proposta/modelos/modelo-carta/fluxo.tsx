import type { ReactNode } from 'react';
import type { DadosProposta, ItemDaProposta } from '@/proposta/nucleo/dados';
import type { BlocoDoFluxo } from '@/proposta/nucleo/fluxo';
import { mm } from '../comum/folha';
import { Foto, Logo } from '../comum/foto';
import { IconeDoSelo } from '../comum/icones';
import { linhasDoTexto, type FonteMedida } from '../comum/larguras';
import type { ApoioDoModelo, TipoPagina } from '../tipos';
import { LINHAS_DO_EVENTO, linhasComValor } from '../comum/evento';

/**
 * O fluxo da carta (páginas 2 em diante do Modelo 01): os blocos, com a altura que cada um ocupa (mm), na ordem
 * do Word. As medidas são as do Word: parágrafo de 12 pt com linha simples (5,17 mm) e 8 pt (2,83 mm) depois;
 * títulos de 14 pt (6,03 mm) e o "Cardápio" de 22 pt (9,48 mm); o corpo entre 61 mm e 282 mm do alto.
 */
export const LINHA = 5.17;
export const DEPOIS = 2.83;
export const LINHA_14 = 6.03;
export const LINHA_22 = 9.48;
/** Parágrafo vazio de 12 pt; o de 14 pt, antes dos títulos dos momentos. */
export const VAZIO = 8;
export const VAZIO_14 = 8.86;
export const VAZIO_PEQUENO = 4.4;
export const LARGURA = 172;
export const TOPO = 61;
export const FIM = 282;
/** O espaço depois do último parágrafo pode ficar fora da página, como no Word. */
export const CAPACIDADE = FIM - TOPO + DEPOIS;
/** A faixa das três fotos de O evento: 173,8 × 32,6 mm, com o espaço antes e depois. */
export const FAIXA = { antes: 5.1, altura: 32.6, depois: 10.1, largura: 173.8 };
const FOTOS_DO_EVENTO = ['evento1', 'evento2', 'evento3'];

/** Um bloco do fluxo, pronto para a página. */
export interface Peca {
  chave: string;
  /** Tipo de página do editor a que o bloco pertence (o da primeira peça dá o tipo da página). */
  tipo: TipoPagina;
  elemento: ReactNode;
}

interface Estilo {
  classe: string;
  fonte: FonteMedida;
  pt: number;
  linha: number;
}

const CORPO: Estilo = { classe: 'mc-p', fonte: 'Carlito 400', pt: 12, linha: LINHA };
const NEGRITO: Estilo = { classe: 'mc-p mc-negrito', fonte: 'Carlito 700', pt: 12, linha: LINHA };
const ITALICO: Estilo = { classe: 'mc-p mc-italico', fonte: 'Carlito 400 italico', pt: 12, linha: LINHA };
const CINZA_ITALICO: Estilo = { classe: 'mc-p mc-italico mc-cinza', fonte: 'Carlito 400 italico', pt: 12, linha: LINHA };
const CINZA_NEGRITO: Estilo = { classe: 'mc-p mc-negrito mc-cinza', fonte: 'Carlito 700', pt: 12, linha: LINHA };
const PARTE = CINZA_NEGRITO;
const MOMENTO: Estilo = { classe: 'mc-p mc-14 mc-momento', fonte: 'Carlito 400', pt: 14, linha: LINHA_14 };
const TITULO_CINZA: Estilo = { classe: 'mc-p mc-14 mc-negrito mc-cinza', fonte: 'Carlito 700', pt: 14, linha: LINHA_14 };
const TITULO: Estilo = { classe: 'mc-p mc-22 mc-titulo', fonte: 'Carlito 400', pt: 22, linha: LINHA_22 };

type Bloco = BlocoDoFluxo<Peca>;

/** Um parágrafo: a altura é o número de linhas (como o texto quebra em 172 mm) vezes a entrelinha, mais o espaço depois. */
function paragrafo(
  chave: string,
  tipo: TipoPagina,
  texto: string,
  estilo: Estilo,
  opcoes: { campo?: string; junto?: boolean; direita?: boolean; extra?: ReactNode; larguraExtra?: number } = {},
): Bloco {
  // `quebraNaPalavra`: o CSS do parágrafo tem overflow-wrap: anywhere (um e-mail comprido quebra no meio)
  const linhas = Math.max(1, linhasDoTexto(texto, estilo.fonte, estilo.pt, LARGURA, { pecaNoFim: opcoes.larguraExtra, quebraNaPalavra: true }));
  const classe = opcoes.direita ? `${estilo.classe} mc-direita` : estilo.classe;
  return {
    conteudo: {
      chave,
      tipo,
      elemento: (
        <p key={chave} className={classe} data-campo={opcoes.campo}>
          {texto}
          {opcoes.extra}
        </p>
      ),
    },
    altura: linhas * estilo.linha + DEPOIS,
    juntoComProximo: opcoes.junto,
  };
}

/** Um parágrafo vazio (`junto`: vai com o bloco seguinte, para um título antes dele não ficar sozinho no pé da página). */
const vazio = (chave: string, tipo: TipoPagina, altura = VAZIO, junto?: boolean): Bloco => ({
  conteudo: { chave, tipo, elemento: <div key={chave} className="mc-vazio" style={{ height: mm(altura) }} /> },
  altura,
  juntoComProximo: junto,
});

/** "R$ 150,00" como veio; "150,00" ganha o "R$ "; um texto escrito pela equipe ("Sob consulta") sai como está. */
function valorEmReais(texto: string): string {
  const limpo = texto.trim();
  return /^\d/.test(limpo) ? `R$ ${limpo}` : limpo;
}

/** Largura (mm) dos ícones dos selos depois do nome do item (0,8 em cada, 1 mm entre eles, 1,5 mm antes). */
const larguraDosSelos = (quantos: number, pt: number): number => (quantos === 0 ? 0 : 1.5 + quantos * 0.8 * pt * (25.4 / 72) + (quantos - 1));

function selos(item: ItemDaProposta): ReactNode {
  if (item.selos.length === 0) return null;
  return (
    <span className="mc-selos">
      {item.selos.map((selo) => (
        <IconeDoSelo key={selo} selo={selo} tamanho="0.8em" cor="var(--cor-parte)" />
      ))}
    </span>
  );
}

/** Os blocos do fluxo, na ordem do Word. */
export function blocosDoFluxo(dados: DadosProposta, apoio: ApoioDoModelo): Bloco[] {
  const texto = (chave: string) => dados.textos[chave] ?? '';
  const { evento, investimento } = dados;
  const blocos: Bloco[] = [];

  // Cabeçalho da carta. Só entra a linha que tem valor (pedido da dona,
  // 16/10/2026: "se estiver vazio, não tem por que aparecer"), com os rótulos
  // de todos os modelos (comum/evento.ts) e o horário junto da data.
  const contatos = linhasComValor(dados, [LINHAS_DO_EVENTO.telefone, LINHAS_DO_EVENTO.email]);
  const doEvento = linhasComValor(dados, [
    LINHAS_DO_EVENTO.tipoEvento, LINHAS_DO_EVENTO.dataComHorario, LINHAS_DO_EVENTO.convidados, LINHAS_DO_EVENTO.local,
  ]);
  if (evento.linhaData.trim() !== '') blocos.push(paragrafo('evento.linhaData', 'evento', evento.linhaData, CORPO, { campo: 'evento.linhaData' }));
  if (evento.cliente.trim() !== '') blocos.push(paragrafo('evento.cliente', 'evento', evento.cliente, NEGRITO, { campo: 'evento.cliente' }));
  contatos.forEach((l) => blocos.push(paragrafo(l.campo, 'evento', l.texto, CORPO, { campo: l.campo })));
  if (contatos.length > 0 && doEvento.length > 0) blocos.push(vazio('evento.vazio', 'evento', VAZIO_PEQUENO));
  doEvento.forEach((l) => blocos.push(paragrafo(l.campo, 'evento', l.texto, CORPO, { campo: l.campo })));

  // A faixa com as fotos de O evento (só as enviadas, dividindo a faixa por igual)
  const fotos = FOTOS_DO_EVENTO.filter((id) => dados.fotos[id]);
  if (fotos.length > 0) {
    const largura = FAIXA.largura / fotos.length;
    blocos.push({
      conteudo: {
        chave: 'evento.fotos',
        tipo: 'evento',
        elemento: (
          <div key="evento.fotos" className="mc-fotos" style={{ height: mm(FAIXA.altura), margin: `${mm(FAIXA.antes)} 0 ${mm(FAIXA.depois)}` }}>
            {fotos.map((id, posicao) => (
              <Foto
                key={id}
                arquivo={dados.fotos[id]}
                urlDaFoto={apoio.urlDaFoto}
                x={posicao * largura}
                y={0}
                largura={largura}
                altura={FAIXA.altura}
                forma={{ tipo: 'retangulo' }}
                campo={`foto.${id}`}
                rotulo={`Foto ${posicao + 1} de O evento`}
              />
            ))}
          </div>
        ),
      },
      altura: FAIXA.antes + FAIXA.altura + FAIXA.depois,
    });
  }

  // A saudação, entre aspas (página opcional)
  if (dados.saudacao !== null) blocos.push(paragrafo('saudacao', 'saudacao', `“${dados.saudacao}”`, CORPO, { campo: 'saudacao' }));

  // O cardápio
  blocos.push(paragrafo('cardapio.titulo', 'cardapio', 'Cardápio', TITULO, { junto: true }));
  for (const momento of dados.momentos) {
    const prefixo = `momento.${momento.id}`;
    const titulo = momento.horario.trim() === '' ? momento.titulo : `${momento.titulo} – ${momento.horario}`;
    blocos.push(vazio(`${prefixo}.vazio`, 'cardapio', VAZIO_14), paragrafo(`${prefixo}.titulo`, 'cardapio', titulo, MOMENTO, { campo: `${prefixo}.titulo`, junto: true }));
    if (momento.chamada.trim() !== '') blocos.push(paragrafo(`${prefixo}.chamada`, 'cardapio', momento.chamada, ITALICO, { campo: `${prefixo}.chamada`, junto: true }));
    if (momento.descricao.trim() !== '') blocos.push(paragrafo(`${prefixo}.descricao`, 'cardapio', momento.descricao, CINZA_ITALICO, { campo: `${prefixo}.descricao`, junto: true }));
    momento.partes.forEach((parte, i) => {
      // O vazio, o título da parte e o primeiro item grudam no que vem antes (o título do momento)
      blocos.push(
        vazio(`${prefixo}.${parte.id}.vazio`, 'cardapio', VAZIO, true),
        paragrafo(`${prefixo}.${parte.id}.titulo`, 'cardapio', parte.titulo, PARTE, { campo: `momento.${momento.id}`, junto: true }),
      );
      parte.itens.forEach((item, j) => {
        blocos.push(
          paragrafo(`item.${item.id}`, 'cardapio', item.nome, CORPO, {
            campo: `item.${item.id}`,
            extra: selos(item),
            larguraExtra: larguraDosSelos(item.selos.length, 12),
            // O último item do momento gruda na observação dele (a observação não fica sozinha); os outros quebram livremente
            junto: i === momento.partes.length - 1 && j === parte.itens.length - 1 && momento.observacao.trim() !== '' ? true : undefined,
          }),
        );
      });
    });
    if (momento.observacao.trim() !== '') blocos.push(paragrafo(`${prefixo}.observacao`, 'cardapio', momento.observacao, CINZA_ITALICO, { campo: `${prefixo}.observacao` }));
  }

  // Investimento
  const complemento = texto('investimento.complemento').trim();
  blocos.push(
    vazio('investimento.vazio', 'investimento', VAZIO_14),
    paragrafo('investimento.titulo', 'investimento', 'Investimento:', MOMENTO, { junto: true }),
    paragrafo(
      'investimento.valor',
      'investimento',
      `${valorEmReais(investimento.porPessoa)} por pessoa I ${valorEmReais(investimento.total)}${complemento === '' ? '' : ` ${complemento}`}`,
      CORPO,
      { campo: 'investimento.porPessoa', junto: investimento.convidados.trim() !== '' },
    ),
  );
  if (investimento.convidados.trim() !== '') {
    blocos.push(paragrafo('investimento.convidados', 'investimento', `(valor válido para ${investimento.convidados} convidados)`, CORPO, { campo: 'investimento.convidados' }));
  }

  // Adicionais (página opcional)
  if (dados.adicionais) {
    blocos.push(vazio('adicionais.vazio', 'adicionais', VAZIO_14), paragrafo('adicionais.titulo', 'adicionais', 'Adicionais:', TITULO_CINZA, { junto: true }));
    dados.adicionais.itens.forEach((adicional) => {
      blocos.push(paragrafo(`adicional.${adicional.id}`, 'adicionais', `${adicional.titulo} - ${adicional.porPessoa} por pessoa`, CORPO, { campo: `adicional.${adicional.id}.porPessoa` }));
    });
  }

  // Forma de pagamento
  blocos.push(
    vazio('pagamento.vazio', 'investimento'),
    paragrafo('pagamento.titulo', 'investimento', 'Forma de pagamento:', CINZA_NEGRITO, { junto: true }),
    paragrafo('pagamento.valor', 'investimento', investimento.formaPagamento, CINZA_NEGRITO, { campo: 'investimento.formaPagamento' }),
  );

  // Observações e informações: a abertura (texto do Word), as condições de Sobre nós e a validade
  const observacoes = [...dados.sobreNos.condicoes, investimento.validade.trim()].filter((linha) => linha !== '');
  blocos.push(vazio('observacoes.vazio', 'sobreNos', VAZIO_14), paragrafo('observacoes.titulo', 'sobreNos', 'Observações e informações:', TITULO_CINZA, { junto: true }));
  if (texto('observacoes.abertura').trim() !== '') blocos.push(paragrafo('observacoes.abertura', 'sobreNos', texto('observacoes.abertura'), CORPO, { campo: 'observacoes.abertura', junto: observacoes.length > 0 }));
  observacoes.forEach((linha, i) => {
    const validade = i === dados.sobreNos.condicoes.length;
    blocos.push(paragrafo(`observacoes.${i}`, 'sobreNos', linha, CORPO, { campo: validade ? 'investimento.validade' : 'sobreNos.condicoes' }));
  });

  // Fechamento, à direita
  blocos.push(vazio('fechamento.vazio', 'sobreNos', VAZIO * 3));
  if (texto('fechamento.texto').trim() !== '') blocos.push(paragrafo('fechamento.texto', 'sobreNos', texto('fechamento.texto'), CORPO, { campo: 'fechamento.texto', direita: true, junto: true }));
  blocos.push(vazio('fechamento.vazio2', 'sobreNos', VAZIO_PEQUENO), paragrafo('fechamento.nome', 'sobreNos', dados.buffet.nome, CORPO, { campo: 'buffet.nome', direita: true }));

  return blocos;
}

/** Uma página do fluxo: o logo no cabeçalho, os blocos, a frase do rodapé e, na página do "Cardápio", a foto de fundo. */
export function PaginaDoFluxo(props: { dados: DadosProposta; apoio: ApoioDoModelo; pecas: readonly Peca[]; marcaDagua: boolean }) {
  const { dados, apoio, pecas } = props;
  const rodape = dados.textos['rodape.frase'] ?? '';
  const fundo = dados.fotos.fundoCardapio;
  return (
    <>
      <Logo arquivo={dados.buffet.logo} urlDaFoto={apoio.urlDaFoto} x={80.5} y={12.9} largura={49} altura={42} />
      {props.marcaDagua && fundo && <img className="mc-marca-dagua" src={apoio.urlDaFoto(fundo)} alt="Foto de fundo do cardápio" data-campo="foto.fundoCardapio" />}
      <div className="mc-fluxo">{pecas.map((peca) => peca.elemento)}</div>
      {rodape.trim() !== '' && (
        <p className="mc-rodape" data-campo="rodape.frase">
          {rodape}
        </p>
      )}
    </>
  );
}

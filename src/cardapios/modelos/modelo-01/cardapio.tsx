import type { DadosProposta, ItemDaProposta, MomentoNaProposta } from '@/cardapios/nucleo/proposta/dados';
import type { VagaDeCardapio } from '@/cardapios/nucleo/proposta/paginacao';
import { descidaParaEquilibrar } from '@/cardapios/nucleo/proposta/paginacao';
import { caixa, campo } from '../comum/folha';
import { Foto } from '../comum/foto';
import { IconeDoSelo } from '../comum/icones';
import { linhasDoTexto } from '../comum/larguras';
import { alturaDaMaiuscula, Texto } from '../comum/texto';
import type { ApoioDoModelo, LeiauteDoModelo } from '../tipos';
import { MANCHA_CARDAPIO } from './formas';
import { Rodape, Textura, TracoVerde } from './pecas';

/**
 * Página de cardápio do Modelo 01: um momento por página. No alto, horário, título com o traço verde e a foto.
 * Embaixo, os dois arranjos das páginas "Corpo" do arquivo da Regra 3 (medidas em mm):
 * - sem frase de destaque: descrição no alto, ao lado da foto; a lista começa mais abaixo (Corpo 2 e 3);
 * - com frase de destaque: a frase, a lista e a descrição embaixo, perto do rodapé (Corpo 4, 5 e 6).
 * Com duas partes ou mais, cada parte tem título sublinhado e os itens são menores (Corpo 2 e 3); uma lista
 * só sai sem título, com itens maiores (Corpo 4 a 6). Duas partes ou mais sem frase nem descrição é a página "só
 * listas" (Corpo 1, Bebidas): títulos sem sublinhado e itens grandes, um pouco mais à direita.
 */
const X = 21;
const LARGURA = 164;
/** Topo de referência da capacidade (a primeira peça nunca começa acima dele). */
const TOPO = 76;
const TOPO_DA_DESCRICAO = 78;
const TOPO_DA_FRASE = 109.6;
const TOPO_DA_LISTA = 98;
/** Com descrição no alto, a lista começa no mínimo aqui. */
const LISTA_DEPOIS_DA_DESCRICAO = 131;
/** A descrição de baixo termina aqui quando sobra espaço. */
const FIM_DA_DESCRICAO_DE_BAIXO = 231.5;
/** Fundo da última linha (o logo do rodapé começa em 252,9 mm). */
const LIMITE = 252;
/** Estilos do estilo.css: tamanho (pt), entrelinha (mm) e largura da caixa (mm). */
const DESCRICAO = { pt: 13.8, passo: 6.83, caixa: 130, espacoDepois: 12 };
const DESCRICAO_DE_BAIXO = { pt: 13.8, passo: 6.83, caixa: 140, espacoAntes: 12 };
const FRASE = { pt: 20.5, passo: 8, espaco: 0.06, espacoDepois: 23 };
/** Título da parte (linhas de 7 mm, recuo de 1 mm), sublinhado e espaço até os itens (2,52); espaço entre partes. */
const PARTE = { pt: 18.1, passo: 7, recuo: 1, depois: 0.4 + 2.12, entre: 13.6 };
const ITEM_COM_TITULOS = { pt: 13.8, passo: 6.85, recuo: 10 };
const ITEM_LISTA_UNICA = { pt: 15.6, passo: 7.7, recuo: 10.5 };
/** Página "só listas" (Bebidas): itens grandes, 3,5 mm mais à direita, e mais espaço entre as partes. */
const SO_LISTAS = { pt: 18, passo: 8.76, recuo: 11.2, margem: 3.5, depois: 1.3, entre: 20 };
const DESCRICAO_DO_ITEM = { pt: 12, passo: 5.8 };
const MM_POR_PT = 25.4 / 72;

/** Como no modelo: uma lista só sai sem título; com duas partes ou mais, cada parte tem título sublinhado. */
const comTitulosDasPartes = (momento: MomentoNaProposta): boolean => momento.partes.length >= 2;
/** Como a página Bebidas do modelo: só títulos e listas, sem frase de destaque nem descrição. */
const soListas = (momento: MomentoNaProposta): boolean => comTitulosDasPartes(momento) && momento.chamada === '' && momento.descricao === '';
const estiloDoItem = (momento: MomentoNaProposta) => (soListas(momento) ? SO_LISTAS : comTitulosDasPartes(momento) ? ITEM_COM_TITULOS : ITEM_LISTA_UNICA);
/** Largura útil do conteúdo (a página "só listas" começa mais à direita). */
const larguraDoConteudo = (momento: MomentoNaProposta): number => LARGURA - (soListas(momento) ? SO_LISTAS.margem : 0);

/** Largura dos ícones dos selos depois do nome (0,8 em cada, 1 mm entre eles, 1,8 mm antes). */
const larguraDosSelos = (quantos: number, pt: number): number => (quantos === 0 ? 0 : 1.8 + quantos * 0.8 * pt * MM_POR_PT + (quantos - 1));

/** Quanto cada peça ocupa (mm, com os espaços mínimos), igual ao que a página desenha. */
export const LEIAUTE_CARDAPIO_01: LeiauteDoModelo = {
  id: 'pagina',
  vagas: 1,
  fotos: 1,
  legendas: false,
  capacidade: LIMITE - TOPO,
  propria: true,
  ocupa: {
    cabecalho: (momento) => {
      if (momento.chamada !== '') {
        const frase = linhasDoTexto(momento.chamada.toUpperCase(), 'Lato 400', FRASE.pt, LARGURA, { espaco: FRASE.espaco });
        const descricao = linhasDoTexto(momento.descricao, 'Montserrat 400', DESCRICAO_DE_BAIXO.pt, DESCRICAO_DE_BAIXO.caixa);
        return (
          TOPO_DA_FRASE - TOPO + frase * FRASE.passo + FRASE.espacoDepois + (descricao > 0 ? DESCRICAO_DE_BAIXO.espacoAntes + descricao * DESCRICAO_DE_BAIXO.passo : 0)
        );
      }
      const descricao = linhasDoTexto(momento.descricao, 'Montserrat 400', DESCRICAO.pt, DESCRICAO.caixa);
      if (descricao > 0)
        return TOPO_DA_DESCRICAO - TOPO + Math.max(descricao * DESCRICAO.passo, LISTA_DEPOIS_DA_DESCRICAO - TOPO_DA_DESCRICAO - DESCRICAO.espacoDepois) + DESCRICAO.espacoDepois;
      return TOPO_DA_LISTA - TOPO;
    },
    parte: (parte, momento, primeira) => {
      if (!comTitulosDasPartes(momento)) return 0;
      const titulo = linhasDoTexto(parte.titulo.toUpperCase(), 'Montserrat 700', PARTE.pt, larguraDoConteudo(momento) - PARTE.recuo);
      if (soListas(momento)) return titulo * PARTE.passo + SO_LISTAS.depois + (primeira ? 0 : SO_LISTAS.entre);
      return titulo * PARTE.passo + PARTE.depois + (primeira ? 0 : PARTE.entre);
    },
    item: (item, momento) => {
      const estilo = estiloDoItem(momento);
      const caixa = larguraDoConteudo(momento) - estilo.recuo;
      const nome = linhasDoTexto(item.nome, 'Montserrat 400', estilo.pt, caixa, { pecaNoFim: larguraDosSelos(item.selos.length, estilo.pt) });
      return nome * estilo.passo + linhasDoTexto(item.descricao, 'Montserrat 400', DESCRICAO_DO_ITEM.pt, caixa) * DESCRICAO_DO_ITEM.passo;
    },
    observacao: (momento) => {
      // A observação da página "só listas" usa o tamanho da lista única (estilo.css)
      const estilo = soListas(momento) ? ITEM_LISTA_UNICA : estiloDoItem(momento);
      return momento.observacao === '' ? 0 : 3 + linhasDoTexto(momento.observacao, 'Montserrat 400', estilo.pt, LARGURA) * estilo.passo;
    },
  },
};

/** Tamanho do título: 36 pt como no modelo; um título comprido usa 24,7 pt e diminui até caber antes da foto. */
function tamanhoDoTitulo(titulo: string): number {
  if (titulo.length <= 13) return 36;
  // Largura média de uma maiúscula da Lato: 0,66 do tamanho; cabem 127,5 mm antes da foto.
  return Math.max(14, Math.min(24.7, 127.5 / (titulo.length * 0.66 * (25.4 / 72))));
}

function Item(props: { item: ItemDaProposta }) {
  const { item } = props;
  return (
    <li className="m01-item" {...campo(`item.${item.id}`)}>
      <span className="m01-marcador" aria-hidden />
      <span>{item.nome}</span>
      {item.selos.length > 0 && (
        <span className="m01-selos">
          {item.selos.map((selo) => (
            <IconeDoSelo key={selo} selo={selo} tamanho="0.8em" cor="var(--cor-destaque)" />
          ))}
        </span>
      )}
      {item.descricao !== '' && <span className="m01-item-descricao">{item.descricao}</span>}
    </li>
  );
}

/** `comTitulos` vem do momento inteiro: a vaga pode ter só uma das partes dele. */
/** `descida`: quanto o conteúdo desce (mm) para ficar no meio do espaço livre (título com página própria). */
/** `soListas`: a página "só listas" (também do momento inteiro). */
function Momento(props: { momento: MomentoNaProposta; comTitulos: boolean; soListas: boolean; descida: number }) {
  const { momento } = props;
  const pt = tamanhoDoTitulo(momento.titulo);
  const baseDoTitulo = 43.8;
  const horarios = momento.horario === '' ? [] : momento.horario.split('\n');
  // A última linha do horário fica 4,7 mm acima do topo das maiúsculas do título (a mediana das páginas do modelo).
  const ultimaBaseDoHorario = baseDoTitulo - alturaDaMaiuscula('Lato', pt) - 4.7;
  const comFrase = momento.chamada !== '';
  const comDescricao = momento.descricao !== '';
  const topo = comFrase ? TOPO_DA_FRASE : comDescricao ? TOPO_DA_DESCRICAO : TOPO_DA_LISTA;
  const descricao = (
    <p className={comFrase ? 'm01-descricao-de-baixo' : 'm01-descricao'} {...campo(`momento.${momento.id}.descricao`)}>
      {momento.descricao}
    </p>
  );
  return (
    <>
      {horarios.map((linha, i) => (
        <Texto
          key={i}
          x={6.4}
          base={ultimaBaseDoHorario - (horarios.length - 1 - i) * 8.2}
          fonte="Lato"
          pt={i === 0 ? 15.9 : 14.1}
          maiusculas
          campo={`momento.${momento.id}.horario`}
        >
          {linha}
        </Texto>
      ))}
      <Texto x={5.5} base={baseDoTitulo} fonte="Lato" pt={pt} maiusculas campo={`momento.${momento.id}.titulo`}>
        {momento.titulo}
      </Texto>
      <TracoVerde />
      <div
        className={`m01-conteudo ${props.soListas ? 'm01-com-titulos m01-so-listas' : props.comTitulos ? 'm01-com-titulos' : 'm01-lista-unica'}`}
        // Com a frase e a descrição, a descrição já fica embaixo e a página não fica vazia: o conteúdo não desce
        style={
          comFrase && comDescricao
            ? { ...caixa(X, topo, LARGURA), minHeight: `${FIM_DA_DESCRICAO_DE_BAIXO - topo}mm` }
            : caixa(X, topo + props.descida, LARGURA)
        }
      >
        {!comFrase && comDescricao && descricao}
        {comFrase && (
          <p className="m01-chamada" {...campo(`momento.${momento.id}.chamada`)}>
            {momento.chamada}
          </p>
        )}
        {momento.partes.map((parte) => (
          <section key={parte.id} className="m01-parte">
            {props.comTitulos && (
              <>
                <h3 className="m01-titulo-da-parte">{parte.titulo}</h3>
                {!props.soListas && <div className="m01-sublinhado" aria-hidden />}
              </>
            )}
            <ul className="m01-itens">
              {parte.itens.map((item) => (
                <Item key={item.id} item={item} />
              ))}
            </ul>
          </section>
        ))}
        {momento.observacao !== '' && (
          <p className="m01-observacao" {...campo(`momento.${momento.id}.observacao`)}>
            {momento.observacao}
          </p>
        )}
        {comFrase && comDescricao && (
          <>
            <div className="m01-espaco" aria-hidden />
            {descricao}
          </>
        )}
      </div>
    </>
  );
}

export function PaginaDeCardapio(props: { vaga: VagaDeCardapio; dados: DadosProposta; apoio: ApoioDoModelo; padroes: Record<string, string> }) {
  const { momento } = props.vaga;
  const inteiro = props.dados.momentos.find((m) => m.id === momento.id) ?? momento;
  return (
    <>
      <Textura onde="baixoEsquerda" />
      {/* A foto do título volta na continuação dele (brief de 02/10/2026: a foto do próprio título pode repetir) */}
      <Foto
        arquivo={inteiro.fotos[0]?.arquivo}
        padrao={props.padroes[`momento.${momento.id}.foto.0`]}
        urlDaFoto={props.apoio.urlDaFoto}
        x={135.4}
        y={0}
        largura={74.6}
        altura={95.2}
        forma={{ tipo: 'caminho', d: MANCHA_CARDAPIO, naPagina: true }}
        campo={`momento.${momento.id}.foto.0`}
        rotulo={`Foto de ${momento.titulo}`}
      />
      <Momento momento={momento} comTitulos={comTitulosDasPartes(inteiro)} soListas={soListas(inteiro)} descida={descidaParaEquilibrar(LEIAUTE_CARDAPIO_01, props.vaga, inteiro)} />
      <Rodape dados={props.dados} apoio={props.apoio} logo="grande" />
    </>
  );
}

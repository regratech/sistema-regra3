import type { DadosProposta, ItemDaProposta, MomentoNaProposta } from '@/cardapios/nucleo/proposta/dados';
import type { VagaDeCardapio } from '@/cardapios/nucleo/proposta/paginacao';
import { caixa, campo } from '../comum/folha';
import { Foto } from '../comum/foto';
import { IconeDoSelo, NOMES_DOS_SELOS } from '../comum/icones';
import { larguraDoTexto, linhasDoTexto } from '../comum/larguras';
import { Texto, topoPelaBase } from '../comum/texto';
import type { ApoioDoModelo, LeiauteDoModelo } from '../tipos';
import { Anel, Brilho, CENTRO, COBRE, Fio, LARGURA_UTIL, MARGEM, Ornamento, Rodape } from './pecas';
import type { Selo } from '@/cardapios/nucleo/modelo';

/**
 * Página de cardápio do Modelo Bar, como uma carta de bar: tudo centrado — a foto redonda com o anel de cobre no alto,
 * o nome do título em Playfair, os textos do título, um fio curto e a lista das partes, cada parte com o nome entre
 * dois fios e as bebidas embaixo. Um título por página; o que não cabe segue para a página seguinte, com a foto e o
 * título de novo.
 */

/** A foto redonda do título, centrada no alto. */
const FOTO = { lado: 44, y: 16 };
/** Título: Playfair 34 pt centrado; um título comprido diminui até caber em 150 mm. */
const TITULO = { base: 78, pt: 34, cabe: 150, minimo: 20 };
/** Textos do título, centrados, abaixo do nome. */
const TEXTOS = { base: 88, largura: 140, horario: { pt: 11, passo: 5.5 }, descricao: { pt: 11, passo: 5.5 }, chamada: { pt: 14, passo: 7 } };
/** A lista começa a 104 mm e vai até 268 mm (o rodapé fica em 280). */
const LISTA = { topo: 104, limite: 268, largura: LARGURA_UTIL, pt: 12, passo: 6.5 };
const PARTE = { pt: 10, passo: 7, depois: 2.5, entre: 7 };
const DESCRICAO_DO_ITEM = { pt: 9.5, passo: 4.8 };
const OBSERVACAO = { pt: 10, passo: 5.2, antes: 5 };
/** Os textos do título cabem até 100 mm sem empurrar a lista. */
const FIM_DOS_TEXTOS = 100;

const textosDoMomento = (momento: MomentoNaProposta) => ({ horario: momento.horario.trim(), descricao: momento.descricao.trim(), chamada: momento.chamada.trim() });

/** Quanto os textos do título ocupam (mm). */
function alturaDosTextos(momento: MomentoNaProposta): number {
  const { horario, descricao, chamada } = textosDoMomento(momento);
  return (
    linhasDoTexto(horario, 'Jost 400', TEXTOS.horario.pt, TEXTOS.largura) * TEXTOS.horario.passo +
    linhasDoTexto(descricao, 'Jost 360', TEXTOS.descricao.pt, TEXTOS.largura) * TEXTOS.descricao.passo +
    linhasDoTexto(chamada, 'Playfair Display 480', TEXTOS.chamada.pt, TEXTOS.largura) * TEXTOS.chamada.passo
  );
}

/** O espaço reservado para os textos do título (da base dos textos ao fim deles). */
const ESPACO_DOS_TEXTOS = FIM_DOS_TEXTOS - topoPelaBase(TEXTOS.base, 'Jost', TEXTOS.horario.pt, TEXTOS.horario.passo);

/** Largura dos selos depois do nome do item (a peça no fim da última linha). */
const larguraDosSelos = (quantos: number, pt: number): number => (quantos === 0 ? 0 : 1.8 + quantos * (pt * 0.9 * 0.3528 + 1));

/** O que cada peça ocupa na coluna (mm, com os espaços do modelo), igual ao que a página desenha. */
export const LEIAUTE_BAR: LeiauteDoModelo = {
  id: 'bar',
  vagas: 1,
  fotos: 1,
  legendas: false,
  propria: true,
  capacidade: LISTA.limite - LISTA.topo,
  ocupa: {
    // Na continuação só a foto e o título voltam; os textos do título ficam na 1ª página
    cabecalho: (momento, continuacao) => (continuacao ? 0 : Math.max(0, alturaDosTextos(momento) - ESPACO_DOS_TEXTOS)),
    parte: (parte, _momento, primeira) => linhasDoTexto(parte.titulo.toUpperCase(), 'Jost 700', PARTE.pt, LISTA.largura - 60, { espaco: 0.2 }) * PARTE.passo + PARTE.depois + (primeira ? 0 : PARTE.entre),
    item: (item) =>
      linhasDoTexto(item.nome, 'Jost 400', LISTA.pt, LISTA.largura, { pecaNoFim: larguraDosSelos(item.selos.length, LISTA.pt) }) * LISTA.passo +
      linhasDoTexto(item.descricao, 'Jost 360', DESCRICAO_DO_ITEM.pt, LISTA.largura) * DESCRICAO_DO_ITEM.passo,
    observacao: (momento) => (momento.observacao.trim() === '' ? 0 : OBSERVACAO.antes + linhasDoTexto(momento.observacao, 'Jost 360', OBSERVACAO.pt, LISTA.largura) * OBSERVACAO.passo),
  },
};

function tamanhoDoTitulo(titulo: string): number {
  const largura = larguraDoTexto(titulo, 'Playfair Display 480', TITULO.pt);
  return largura <= TITULO.cabe ? TITULO.pt : Math.max(TITULO.minimo, (TITULO.pt * TITULO.cabe) / largura);
}

function Selos(props: { selos: Selo[] }) {
  if (props.selos.length === 0) return null;
  return (
    <span className="mbar-selos">
      {props.selos.map((selo) => (
        <span key={selo} title={NOMES_DOS_SELOS[selo]}>
          <IconeDoSelo selo={selo} tamanho="3.6mm" />
        </span>
      ))}
    </span>
  );
}

function Item(props: { item: ItemDaProposta }) {
  const { item } = props;
  return (
    <li className="mbar-item" {...campo(`item.${item.id}`)}>
      {item.nome}
      <Selos selos={item.selos} />
      {item.descricao !== '' && <span className="mbar-item-descricao">{item.descricao}</span>}
    </li>
  );
}

export function PaginaDeBar(props: { vaga: VagaDeCardapio; dados: DadosProposta; apoio: ApoioDoModelo; padroes: Record<string, string> }) {
  const { vaga } = props;
  const { momento } = vaga;
  const inteiro = props.dados.momentos.find((m) => m.id === momento.id) ?? momento;
  const { horario, descricao, chamada } = vaga.continuacao ? { horario: '', descricao: '', chamada: '' } : textosDoMomento(momento);
  const textos = vaga.continuacao ? 0 : alturaDosTextos(momento);
  // Os textos compridos empurram o fio e a lista para baixo (a paginação já contou esse espaço)
  const descida = Math.max(0, textos - ESPACO_DOS_TEXTOS);
  const topoDaLista = LISTA.topo + descida;
  const fotoX = CENTRO - FOTO.lado / 2;
  return (
    <>
      <Brilho />
      {/* A foto do título volta nas páginas em que ele continua (regras de todo modelo) */}
      <Anel x={fotoX} y={FOTO.y} lado={FOTO.lado} />
      <Foto
        arquivo={inteiro.fotos[0]?.arquivo}
        padrao={props.padroes[`momento.${momento.id}.foto.0`]}
        urlDaFoto={props.apoio.urlDaFoto}
        x={fotoX}
        y={FOTO.y}
        largura={FOTO.lado}
        altura={FOTO.lado}
        forma={{ tipo: 'circulo' }}
        campo={`momento.${momento.id}.foto.0`}
        rotulo={`Foto de ${momento.titulo}`}
      />
      <Texto x={CENTRO} base={TITULO.base} fonte="Playfair Display" pt={tamanhoDoTitulo(momento.titulo)} alinhar="centro" cor={COBRE} campo={`momento.${momento.id}.titulo`}>
        {momento.titulo}
      </Texto>
      {vaga.continuacao && <Ornamento texto="continuação" base={TITULO.base + 9} pt={8} />}
      <div className="mbar-textos" style={caixa(CENTRO - TEXTOS.largura / 2, topoPelaBase(TEXTOS.base, 'Jost', TEXTOS.horario.pt, TEXTOS.horario.passo), TEXTOS.largura)}>
        {horario !== '' && (
          <p className="mbar-horario" {...campo(`momento.${momento.id}.horario`)}>
            {horario}
          </p>
        )}
        {descricao !== '' && (
          <p className="mbar-descricao" {...campo(`momento.${momento.id}.descricao`)}>
            {descricao}
          </p>
        )}
        {chamada !== '' && (
          <p className="mbar-chamada" {...campo(`momento.${momento.id}.chamada`)}>
            {chamada}
          </p>
        )}
      </div>
      <Fio x={CENTRO - 16} y={topoDaLista - 3} largura={32} />
      <div className="mbar-lista" style={caixa(MARGEM, topoDaLista, LISTA.largura)}>
        {momento.partes.map((parte) => (
          <section key={parte.id} className="mbar-parte">
            <h3 className="mbar-titulo-da-parte">
              <span>{parte.titulo}</span>
            </h3>
            <ul>
              {parte.itens.map((item) => (
                <Item key={item.id} item={item} />
              ))}
            </ul>
          </section>
        ))}
        {momento.observacao.trim() !== '' && (
          <p className="mbar-observacao" {...campo(`momento.${momento.id}.observacao`)}>
            {momento.observacao}
          </p>
        )}
      </div>
      <Rodape dados={props.dados} />
    </>
  );
}

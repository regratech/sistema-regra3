import type { DadosProposta } from '@/cardapios/nucleo/proposta/dados';
import { caixa, campo, mm } from '../comum/folha';
import { Foto, Logo } from '../comum/foto';
import { IconeDaCondicao } from '../comum/icones';
import { larguraDoTexto } from '../comum/larguras';
import { Texto, topoPelaBase } from '../comum/texto';
import type { ApoioDoModelo } from '../tipos';
import { DIVISA, LARGURA } from './formas';
import { ContatosDoRodape, Faixa, MetadePreta, OndaDoEvento, OndasTriplas, PRETO, Raios, Rodape, SOBRE_O_PRETO } from './pecas';

/** Páginas do Modelo 03 (medidas em mm, do arquivo da Regra 3; ver docs/superpowers/specs/modelos/modelo-03.md). */
interface PaginaProps {
  dados: DadosProposta;
  apoio: ApoioDoModelo;
  /** Fotos do próprio modelo, pelo campo do editor (aparecem sem a foto enviada). */
  padroes: Record<string, string>;
}

/**
 * Encaixes da capa (o original não tem lugar para eles; só aparecem preenchidos), no estilo do texto de 23 pt, em
 * preto como os textos da capa:
 * - frase: embaixo de "EXPERIMENTE", na largura do fio (24,14 → 128,17); a 1ª linha de base fica uma entrelinha
 *   (11,11 mm) abaixo da de "EXPERIMENTE", o que repete o vão entre o fio e "EXPERIMENTE";
 * - nome do buffet: à esquerda do logo, na linha do pé do logo (264,51), a 7,16 mm dele (o vão entre o título e os
 *   chevrons); diminui se não couber antes da foto redonda (46,6 mm).
 */
const FRASE_DA_CAPA = { x: 24.14, base: 122.14 + 11.11, largura: 128.17 - 24.14, pt: 23, passo: 11.11 };
const NOME_NA_CAPA = { fim: 449.84 - 7.16, base: 264.51, pt: 23, cabe: 46.6 };

function tamanhoDoNome(nome: string): number {
  const largura = larguraDoTexto(nome, 'Yanone Kaffeesatz 400', NOME_NA_CAPA.pt);
  return largura <= NOME_NA_CAPA.cabe ? NOME_NA_CAPA.pt : (NOME_NA_CAPA.pt * NOME_NA_CAPA.cabe) / largura;
}

/** Capa: "PROPOSTA" e "EXPERIMENTE" (textos fixos do modelo), foto redonda com raios, logo embaixo à direita. */
export function Capa({ dados, apoio, padroes }: PaginaProps) {
  const frase = dados.capa.frase.trim();
  const nome = dados.buffet.nome.trim();
  return (
    <>
      <Faixa />
      <Raios />
      <Foto
        arquivo={dados.capa.foto}
        padrao={padroes['foto.capa']}
        urlDaFoto={apoio.urlDaFoto}
        x={172.73}
        y={3.58}
        largura={279.46}
        altura={279.46}
        forma={{ tipo: 'circulo' }}
        campo="foto.capa"
        rotulo="Foto da capa"
      />
      <Logo arquivo={dados.buffet.logo} urlDaFoto={apoio.urlDaFoto} x={449.84} y={230.11} largura={34.92} altura={34.4} alinhamento="right bottom" />
      <Texto x={23.14} base={102.84} fonte="Yanone Kaffeesatz" pt={120.35} cor={PRETO}>
        PROPOSTA
      </Texto>
      <div style={{ ...caixa(24.14, 105.79 - 0.265 / 2, 128.17 - 24.14, 0.265), background: PRETO }} />
      <Texto x={22.83} base={122.14} fonte="Raleway" pt={43} peso={200} cor={PRETO}>
        EXPERIMENTE
      </Texto>
      {frase !== '' && (
        <Texto
          x={FRASE_DA_CAPA.x}
          base={FRASE_DA_CAPA.base}
          fonte="Yanone Kaffeesatz"
          pt={FRASE_DA_CAPA.pt}
          passo={FRASE_DA_CAPA.passo}
          largura={FRASE_DA_CAPA.largura}
          cor={PRETO}
          campo="capa.frase"
        >
          {frase}
        </Texto>
      )}
      {nome !== '' && (
        <Texto x={NOME_NA_CAPA.fim} base={NOME_NA_CAPA.base} fonte="Yanone Kaffeesatz" pt={tamanhoDoNome(nome)} alinhar="direita" cor={PRETO} campo="buffet.nome">
          {nome}
        </Texto>
      )}
      <ContatosDoRodape dados={dados} faixa />
    </>
  );
}

/**
 * Rótulos de O evento: cinco à esquerda e quatro à direita, cada um seguido do valor, no mesmo estilo. Encaixe:
 * "Evento:" (o rótulo do Modelo 01) com o tipo de evento, em 5º lugar à direita (cinco e cinco), só quando
 * preenchido (`soComValor`).
 */
const COLUNAS_DO_EVENTO: {
  x: number;
  campos: [rotulo: string, valor: (dados: DadosProposta) => string, campo: string, soComValor?: boolean][];
}[] = [
  {
    x: 26.56,
    campos: [
      ['Cliente:', (d) => d.evento.cliente, 'evento.cliente'],
      ['Local:', (d) => d.evento.local, 'evento.local'],
      ['Data:', (d) => d.evento.data, 'evento.data'],
      ['Tipo de recepção:', (d) => d.evento.tipoRecepcao, 'evento.tipoRecepcao'],
      ['Número de convidados:', (d) => d.evento.convidados, 'evento.convidados'],
    ],
  },
  {
    x: 148.27,
    campos: [
      ['Horário:', (d) => d.evento.horario, 'evento.horario'],
      ['Celular:', (d) => d.evento.telefone, 'evento.telefone'],
      ['E-mail:', (d) => d.evento.email, 'evento.email'],
      ['Cerimonial:', (d) => d.evento.cerimonial, 'evento.cerimonial'],
      ['Evento:', (d) => d.evento.tipoEvento, 'evento.tipoEvento', true],
    ],
  },
];
/** 1ª linha de base dos rótulos e largura de cada coluna (a da direita vai até a foto, que começa em 270,48). */
const BASE_DO_EVENTO = 164.02;
const LARGURA_DA_COLUNA_DO_EVENTO = 116;
/**
 * Encaixe: a linha de data (cidade e data), no estilo dos rótulos, no início deles (x 26,56, o de "O EVENTO") e
 * duas linhas da grade acima dela (15,82 mm entre as linhas); só quando preenchida.
 */
const BASE_DA_LINHA_DE_DATA = BASE_DO_EVENTO - 2 * 15.82;

export function Evento({ dados, apoio, padroes }: PaginaProps) {
  const linhaData = dados.evento.linhaData.trim();
  return (
    <>
      <Foto
        arquivo={dados.fotos.evento}
        padrao={padroes['foto.evento']}
        urlDaFoto={apoio.urlDaFoto}
        x={270.48}
        y={0}
        largura={LARGURA - 270.48}
        altura={285.75}
        forma={{ tipo: 'retangulo' }}
        campo="foto.evento"
        rotulo="Foto de O evento"
      />
      <div style={{ ...caixa(0, 31.01, 136.13, 80.11), background: PRETO }} />
      <Texto x={26.56} base={77.85} fonte="Yanone Kaffeesatz" pt={92} cor={SOBRE_O_PRETO}>
        O EVENTO
      </Texto>
      <OndaDoEvento />
      {linhaData !== '' && (
        <Texto x={26.56} base={BASE_DA_LINHA_DE_DATA} fonte="Yanone Kaffeesatz" pt={23} campo="evento.linhaData">
          {linhaData}
        </Texto>
      )}
      {COLUNAS_DO_EVENTO.map((coluna) => (
        <div
          key={coluna.x}
          className="m03-evento"
          style={caixa(coluna.x, topoPelaBase(BASE_DO_EVENTO, 'Yanone Kaffeesatz', 23, 11.11), LARGURA_DA_COLUNA_DO_EVENTO)}
        >
          {coluna.campos
            .filter(([, valor, , soComValor]) => !soComValor || valor(dados).trim() !== '')
            .map(([rotulo, valor, nome]) => (
              <p key={nome} {...campo(nome)}>
                {`${rotulo} ${valor(dados)}`.trimEnd()}
              </p>
            ))}
        </div>
      ))}
      <Rodape dados={dados} faixa />
    </>
  );
}

/** Valores do Investimento (30 pt, no preto, sobre o lado branco). */
const VALORES = { x: 43.88, pt: 30, passo: 14.82 };
/** Largura do valor da forma de pagamento: a metade branca com a mesma margem dos dois lados. */
const LARGURA_DOS_VALORES = DIVISA - 2 * VALORES.x;

export function Investimento({ dados }: PaginaProps) {
  const { investimento } = dados;
  const encargos = investimento.encargosPct > 0 ? ` + ${investimento.encargosPct.toLocaleString('pt-BR')}% de encargos fiscais` : '';
  const valor = { x: VALORES.x, fonte: 'Yanone Kaffeesatz', pt: VALORES.pt, cor: PRETO } as const;
  return (
    <>
      <MetadePreta />
      <OndasTriplas />
      <Texto x={(DIVISA + LARGURA) / 2} base={141.22} fonte="Yanone Kaffeesatz" pt={72} largura={LARGURA - DIVISA} alinhar="centro" cor={SOBRE_O_PRETO}>
        INVESTIMENTO
      </Texto>
      {/* Como o valor se compõe, com adicionais marcados (pedido de 05/10/2026) */}
      {investimento.composicao && (
        <Texto x={VALORES.x} base={30} fonte="Yanone Kaffeesatz" pt={13} passo={6.2} largura={LARGURA_DOS_VALORES} cor={PRETO}>
          {investimento.composicao}
        </Texto>
      )}
      <Texto {...valor} base={65.09} campo="investimento.porPessoa">
        {`${investimento.porPessoa} por pessoa`}
      </Texto>
      <Texto {...valor} base={94.72} campo="investimento.total">
        {`${investimento.total}${encargos}`}
      </Texto>
      <Texto {...valor} base={124.35} campo="investimento.convidados">
        {`(valor válido para ${investimento.convidados} convidados)`}
      </Texto>
      <Texto {...valor} base={176.92}>
        Forma de pagamento:
      </Texto>
      <Texto {...valor} base={191.74} passo={VALORES.passo} largura={LARGURA_DOS_VALORES} campo="investimento.formaPagamento">
        {investimento.formaPagamento}
      </Texto>
      <Texto x={484.8} base={272.21} fonte="Yanone Kaffeesatz" pt={23} largura={200} alinhar="direita" cor={SOBRE_O_PRETO} campo="investimento.validade">
        {investimento.validade}
      </Texto>
      <Rodape dados={dados} faixa={false} />
    </>
  );
}

/**
 * Condições de Sobre nós: as três primeiras no lado branco (texto e ícone no preto) e as outras no lado preto
 * (na cor sobre o preto), cada uma com o seu ícone, centrado na altura do texto. Os centros seguem o
 * passo do modelo (45,6 mm à esquerda, 45,4 mm à direita); com mais de cinco à direita, elas se aproximam.
 */
const CONDICOES = {
  esquerda: { quantas: 3, primeiro: 135.01, passo: 45.64, texto: 58.57, largura: 160, icone: 38.6, tamanho: 18.5 },
  direita: { primeiro: 48.33, ultimo: 229.81, passo: 45.37, texto: 325.87, largura: 158.93, icone: 304.8, tamanho: 16.5 },
};
/** O centro medido é o das maiúsculas; a caixa das linhas (23 pt, entrelinha de 11,11 mm) fica 0,68 mm abaixo. */
const DO_CENTRO_DAS_MAIUSCULAS_AO_DA_CAIXA = 0.68;

function Condicao(props: { texto: string; lado: 'esquerda' | 'direita'; centro: number; textos: Record<string, string> }) {
  const lado = CONDICOES[props.lado];
  const cor = props.lado === 'esquerda' ? PRETO : SOBRE_O_PRETO;
  const meio = props.centro + DO_CENTRO_DAS_MAIUSCULAS_AO_DA_CAIXA;
  return (
    <div {...campo('sobreNos.condicoes')}>
      <div style={{ ...caixa(lado.icone - lado.tamanho / 2, meio - lado.tamanho / 2, lado.tamanho, lado.tamanho), color: cor }}>
        <IconeDaCondicao condicao={props.texto} tamanho={mm(lado.tamanho)} espessura={1.2} textos={props.textos} />
      </div>
      <div className="m03-condicao" style={{ ...caixa(lado.texto, meio, lado.largura), transform: 'translateY(-50%)', color: cor }}>
        {props.texto}
      </div>
    </div>
  );
}

export function SobreNos({ dados }: PaginaProps) {
  const { condicoes } = dados.sobreNos;
  const esquerda = condicoes.slice(0, CONDICOES.esquerda.quantas);
  const direita = condicoes.slice(CONDICOES.esquerda.quantas);
  const { primeiro, ultimo, passo } = CONDICOES.direita;
  const passoDaDireita = direita.length <= 5 ? passo : (ultimo - primeiro) / (direita.length - 1);
  return (
    <>
      <MetadePreta />
      <OndasTriplas />
      <div className="m03-abertura" style={caixa(-9.63, 33.34, 250.82 + 9.63)} {...campo('sobreNos.texto')}>
        {dados.sobreNos.texto}
      </div>
      {esquerda.map((texto, i) => (
        <Condicao key={i} texto={texto} textos={dados.textos} lado="esquerda" centro={CONDICOES.esquerda.primeiro + i * CONDICOES.esquerda.passo} />
      ))}
      {direita.map((texto, i) => (
        <Condicao
          key={CONDICOES.esquerda.quantas + i}
          texto={texto}
          textos={dados.textos}
          lado="direita"
          centro={primeiro + i * passoDaDireita}
        />
      ))}
      <Rodape dados={dados} faixa={false} />
    </>
  );
}

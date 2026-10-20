import type { AdicionalNaProposta, DadosProposta, EventoNaProposta } from '@/proposta/nucleo/dados';
import type { VagaDeCardapio } from '@/proposta/nucleo/paginacao';
import { caixa, campo, mm } from '../comum/folha';
import { Foto, Logo } from '../comum/foto';
import { IconeDaCondicao } from '../comum/icones';
import { larguraDoTexto, linhasDoTexto } from '../comum/larguras';
import { PT, Texto, topoPelaBase } from '../comum/texto';
import type { ApoioDoModelo } from '../tipos';
import { MomentoDoEvento } from './cardapio';
import { FOTOS_DO_MODELO_02 } from './fotos';
import { ARCO_DA_CAPA, ARCO_DO_EVENTO_ALTO, ARCO_DO_EVENTO_BAIXO, FLOREIO, FOTO_DO_EVENTO, GOTA_DO_FLOREIO, MOLDURA_DA_CAPA, PONTA_DO_FLOREIO } from './formas';
import { Arcos, entrelinha, espacoNoFim, FotoDoPainel, FundoDosPaineis, LINHAS_DOS_PAINEIS, Painel, Rodape, TEXTO_DO_PAINEL } from './pecas';
import { LINHAS_DO_EVENTO, linhasComValor } from '../comum/evento';

/** Páginas do Modelo 02 (medidas em mm, do arquivo da Regra 3; ver docs/superpowers/specs/modelos/modelo-02.md). */
interface PaginaProps {
  dados: DadosProposta;
  apoio: ApoioDoModelo;
  /** Fotos do próprio modelo, pelo campo do editor (aparecem sem a foto enviada). */
  padroes: Record<string, string>;
}

/** Tamanho que cabe: o maior da lista em que o texto não passa da largura (numa linha) ou da altura (em várias). */
function maiorQueCabe(opcoes: readonly number[], cabe: (pt: number) => boolean): number {
  return opcoes.find(cabe) ?? opcoes[opcoes.length - 1];
}

/**
 * Capa: foto na moldura escalonada, "proposta" à mão na vertical com o floreio, logo no alto, nome do buffet e a
 * data do evento embaixo, à direita (sem data, a linha fica vazia). O modelo não tem a frase da capa.
 */
export function Capa({ dados, apoio, padroes }: PaginaProps) {
  const nome = { pt: 15.6, espaco: 0.14 };
  const data = { pt: 12, espaco: 0.105 };
  // Borda direita do nome e da data; o CSS põe o espaço entre letras também depois da última letra.
  const direita = 189.6;
  return (
    <>
      <Arcos caminhos={[ARCO_DA_CAPA]} />
      <Foto
        arquivo={dados.capa.foto}
        padrao={padroes['foto.capa']}
        urlDaFoto={apoio.urlDaFoto}
        x={31.93}
        y={41.73}
        largura={146.14}
        altura={213.57}
        forma={{ tipo: 'caminho', d: MOLDURA_DA_CAPA, naPagina: true }}
        campo="foto.capa"
        rotulo="Foto da capa"
      />
      <Logo arquivo={dados.buffet.logo} urlDaFoto={apoio.urlDaFoto} x={89.85} y={25.69} largura={33.56} altura={31.93} />
      <svg viewBox="0 0 210 297" width={mm(210)} height={mm(297)} style={caixa(0, 0)} aria-hidden>
        {/* Texto do modelo, girado: lê-se de cima para baixo, com a linha de base na vertical x = 37,3 mm. */}
        <text transform="translate(37.3 18.9) rotate(90)" fontFamily="'Ms Madi'" fontSize={121 * PT} fill="var(--cor-tituloCapa)">
          proposta
        </text>
        <path d={FLOREIO} fill="var(--cor-tituloCapa)" />
        <circle {...PONTA_DO_FLOREIO} fill="var(--cor-tituloCapa)" />
        <circle {...GOTA_DO_FLOREIO} fill="var(--cor-tituloCapa)" />
      </svg>
      <Texto
        x={direita + espacoNoFim(nome.pt, nome.espaco)}
        base={274.75}
        fonte="Jost"
        pt={nome.pt}
        peso={330}
        italico
        espaco={nome.espaco}
        alinhar="direita"
        cor="var(--cor-titulo)"
        campo="buffet.nome"
      >
        {dados.buffet.nome}
      </Texto>
      <Texto
        x={direita + espacoNoFim(data.pt, data.espaco)}
        base={280.69}
        fonte="Jost"
        pt={data.pt}
        peso={330}
        italico
        espaco={data.espaco}
        alinhar="direita"
        cor="var(--cor-titulo)"
        campo="evento.data"
      >
        {dados.evento.data}
      </Texto>
    </>
  );
}

/**
 * Rótulos do modelo, um por linha; o valor entra na mesma linha, depois dos
 * dois-pontos. Os rótulos são os de todos os modelos (comum/evento.ts) e só a
 * linha com valor entra (pedido da dona, 16/10/2026); o horário vai em faixa.
 */
const ROTULOS_DO_EVENTO = [
  LINHAS_DO_EVENTO.cliente, LINHAS_DO_EVENTO.local, LINHAS_DO_EVENTO.data, LINHAS_DO_EVENTO.tipoRecepcao,
  LINHAS_DO_EVENTO.convidados, LINHAS_DO_EVENTO.horario, LINHAS_DO_EVENTO.telefone, LINHAS_DO_EVENTO.email,
  LINHAS_DO_EVENTO.cerimonial,
];

/**
 * Rótulos de O evento (T7): 13,8 pt com entrelinha 7,96 mm, numa coluna de 81 mm com a 1ª linha de base em 55,25 mm.
 * Com o 1º momento na página, eles terminam antes da foto redonda dele (que começa em 131,73 mm).
 */
const ROTULOS = { x: 120, base: 55.25, pt: 13.8, passo: 7.96, largura: 81, espaco: 0.015, fimComMomento: 131 };

/** Tamanho dos rótulos: 13,8 pt; com o 1º momento na página, valores compridos diminuem as letras até caberem. */
export function tamanhoDosRotulos(textos: readonly string[], comMomento: boolean): number {
  if (!comMomento) return ROTULOS.pt;
  return maiorQueCabe([13.8, 12, 10.5], (pt) => {
    const passo = (ROTULOS.passo * pt) / ROTULOS.pt;
    const opcoes = { espaco: ROTULOS.espaco, quebraNaPalavra: true };
    const linhas = textos.reduce((soma, texto) => soma + linhasDoTexto(texto, 'Jost 360', pt, ROTULOS.largura, opcoes), 0);
    return topoPelaBase(ROTULOS.base, 'Jost', pt, passo) + linhas * passo <= ROTULOS.fimComMomento;
  });
}

/**
 * O evento: foto no alto, título e dados do evento à direita; embaixo, o 1º momento (`vaga`), que não existe
 * quando a proposta não tem momentos.
 */
export function Evento({ dados, apoio, padroes, vaga }: PaginaProps & { vaga: VagaDeCardapio | undefined }) {
  const linhas = linhasComValor(dados, ROTULOS_DO_EVENTO);
  const textos = linhas.map((l) => l.texto);
  const pt = tamanhoDosRotulos(textos, vaga !== undefined);
  const passo = (ROTULOS.passo * pt) / ROTULOS.pt;
  const tamanho = pt === ROTULOS.pt ? {} : { fontSize: `${pt}pt`, lineHeight: mm(passo) };
  return (
    <>
      <Arcos caminhos={[ARCO_DO_EVENTO_ALTO, ARCO_DO_EVENTO_BAIXO]} />
      <Foto
        arquivo={dados.fotos.evento}
        padrao={padroes['foto.evento']}
        urlDaFoto={apoio.urlDaFoto}
        x={0}
        y={21.09}
        largura={105}
        altura={109.9}
        forma={{ tipo: 'caminho', d: FOTO_DO_EVENTO, naPagina: true }}
        campo="foto.evento"
        rotulo="Foto de O evento"
      />
      <Texto x={120.45} base={34.75} fonte="Ms Madi" pt={52} cor="var(--cor-titulo)">
        O evento
      </Texto>
      {/* Um valor comprido quebra a linha e desce os rótulos seguintes (um e-mail comprido quebra em qualquer letra). */}
      <div className="m02-rotulos" style={{ ...caixa(ROTULOS.x, topoPelaBase(ROTULOS.base, 'Jost', pt, passo), ROTULOS.largura), ...tamanho }}>
        {linhas.map((l) => (
          <p key={l.campo} {...campo(l.campo)}>
            {l.texto}
          </p>
        ))}
      </div>
      {vaga && <MomentoDoEvento vaga={vaga} dados={dados} apoio={apoio} padroes={padroes} />}
      <Logo arquivo={dados.buffet.logo} urlDaFoto={apoio.urlDaFoto} x={147.62} y={254.7} largura={19.16} altura={18.12} alinhamento="center bottom" />
      <Rodape dados={dados} />
    </>
  );
}

/** Valores do investimento (T9, 15,6 pt, um por linha): um valor comprido diminui as três linhas até caberem no painel. */
const VALORES = { pt: 15.6, base: 46.57, passo: 15.37, largura: 92 };

/**
 * Forma de pagamento (decisão da dona; o modelo não tem): no espaço livre do painel, na linha seguinte do ritmo dos
 * valores, com o rótulo dos Modelos 01 e 03 e o valor embaixo, no estilo dos valores. Se o valor não couber até o
 * fim do texto do painel, os dois diminuem para os estilos menores do modelo: T7 (13,8 pt), T10 (12 pt) e T11
 * (9,6 pt, o da validade).
 */
const BASE_DA_FORMA_DE_PAGAMENTO = VALORES.base + 3 * VALORES.passo;
const MENORES_DA_FORMA_DE_PAGAMENTO = [
  { pt: 13.8, passo: 6.9, espaco: 0.015 },
  { pt: 12, passo: 5.79, espaco: 0.01 },
  { pt: 9.6, passo: entrelinha(9.6), espaco: 0.07 },
];

/** Estilo da forma de pagamento: o dos valores (`pt`) ou o maior dos menores em que o texto cabe no painel. */
export function estiloDaFormaDePagamento(texto: string, pt: number): { pt: number; passo: number; espaco: number } {
  const opcoes = [{ pt, passo: entrelinha(pt), espaco: 0 }, ...MENORES_DA_FORMA_DE_PAGAMENTO.filter((menor) => menor.pt < pt)];
  const cabe = (estilo: { pt: number; passo: number; espaco: number }) =>
    topoPelaBase(BASE_DA_FORMA_DE_PAGAMENTO + estilo.passo, 'Jost', estilo.pt, estilo.passo) +
      linhasDoTexto(texto, 'Jost 360', estilo.pt, VALORES.largura, { espaco: estilo.espaco }) * estilo.passo <=
    TEXTO_DO_PAINEL.fim;
  return opcoes.find(cabe) ?? opcoes[opcoes.length - 1];
}

function ValoresDoInvestimento({ dados, y }: { dados: DadosProposta; y: number }) {
  const { investimento } = dados;
  const encargos = investimento.encargosPct > 0 ? ` + ${investimento.encargosPct.toLocaleString('pt-BR')}% de encargos fiscais` : '';
  const valores: [string, string][] = [
    [`${investimento.porPessoa} por pessoa`, 'investimento.porPessoa'],
    [`${investimento.total}${encargos}`, 'investimento.total'],
    [`(valor válido para ${investimento.convidados} convidados)`, 'investimento.convidados'],
  ];
  const maior = Math.max(...valores.map(([texto]) => larguraDoTexto(texto, 'Jost 360', VALORES.pt)));
  const pt = maior <= VALORES.largura ? VALORES.pt : Math.floor(((VALORES.pt * VALORES.largura) / maior) * 10) / 10;
  const pagamento = investimento.formaPagamento;
  const estilo = estiloDaFormaDePagamento(pagamento, pt);
  const doPagamento = { x: TEXTO_DO_PAINEL.x, fonte: 'Jost', pt: estilo.pt, peso: 360, espaco: estilo.espaco } as const;
  return (
    <>
      {/* Como o valor se compõe, com adicionais marcados (pedido de 05/10/2026): entre o título e os valores */}
      {investimento.composicao && (
        <Texto x={TEXTO_DO_PAINEL.x} base={y + 27.5} fonte="Jost" pt={8.4} peso={360} passo={4.2} largura={VALORES.largura}>
          {investimento.composicao}
        </Texto>
      )}
      {valores.map(([texto, nome], i) => (
        <Texto key={nome} x={TEXTO_DO_PAINEL.x} base={y + VALORES.base + i * VALORES.passo} fonte="Jost" pt={pt} peso={360} campo={nome}>
          {texto}
        </Texto>
      ))}
      {pagamento !== '' && (
        <>
          <Texto {...doPagamento} base={y + BASE_DA_FORMA_DE_PAGAMENTO}>
            Forma de pagamento:
          </Texto>
          <Texto
            {...doPagamento}
            base={y + BASE_DA_FORMA_DE_PAGAMENTO + estilo.passo}
            passo={estilo.passo}
            largura={VALORES.largura}
            campo="investimento.formaPagamento"
          >
            {pagamento}
          </Texto>
        </>
      )}
    </>
  );
}

/**
 * Adicional no painel de baixo: nome em maiúsculas, descrição justificada e o preço por pessoa na altura do
 * modelo (uma descrição comprida empurra o preço para baixo).
 */
const ADICIONAL = { baseDoNome: 40.25, baseDoPreco: 92.09, passo: 6.9 };

/** O adicional no painel de baixo da página Investimento. */
function AdicionalNoPainel({ adicional, y }: { adicional: AdicionalNaProposta; y: number }) {
  const campoDe = (nome: string) => `adicional.${adicional.id}.${nome}`;
  const topo = topoPelaBase(ADICIONAL.baseDoNome, 'Jost', 13.8, ADICIONAL.passo);
  const fim = topoPelaBase(ADICIONAL.baseDoPreco, 'Jost', 13.8, ADICIONAL.passo) + ADICIONAL.passo;
  return (
    <div className="m02-adicional" style={caixa(TEXTO_DO_PAINEL.x, y + topo, TEXTO_DO_PAINEL.largura, fim - topo)}>
      <h3 className="m02-adicional-titulo">
        {adicional.titulo}
      </h3>
      {adicional.descricao !== '' && (
        <p className="m02-adicional-descricao" {...campo(campoDe('descricao'))}>
          {adicional.descricao}
        </p>
      )}
      <div className="m02-espaco-do-preco" aria-hidden />
      <p {...campo(campoDe('porPessoa'))}>{`${adicional.porPessoa} por pessoa`}</p>
    </div>
  );
}

/**
 * Investimento e adicionais na mesma página, em painéis; a forma de pagamento no espaço livre do painel do
 * investimento. Cabe 1 adicional (o editor avisa sobre os outros). Sem adicional na proposta, a página fica só com
 * o investimento (decisão da dona de 06/10/2026).
 */
export function Investimento({ dados, apoio, padroes }: PaginaProps) {
  const [alto, baixo] = LINHAS_DOS_PAINEIS;
  const adicional = dados.adicionais?.itens[0];
  return (
    <>
      <FundoDosPaineis />
      <FotoDoPainel y={alto} arquivo={dados.fotos.investimento} padrao={padroes['foto.investimento']} apoio={apoio} campo="foto.investimento" rotulo="Foto do investimento" />
      <Painel y={alto} titulo="Investimento" />
      <ValoresDoInvestimento dados={dados} y={alto} />
      {adicional && (
        <>
          <FotoDoPainel
            y={baixo}
            arquivo={adicional.foto}
            padrao={padroes[`adicional.${adicional.id}.foto`]}
            apoio={apoio}
            campo={`adicional.${adicional.id}.foto`}
            rotulo={`Foto de ${adicional.titulo}`}
          />
          <Painel y={baixo} titulo="Adicionais" />
          <AdicionalNoPainel adicional={adicional} y={baixo} />
        </>
      )}
      <Rodape dados={dados} />
    </>
  );
}

/** Texto de abertura (T7, passo 6,36 mm) até a foto redonda; um texto comprido diminui. */
const ABERTURA = { x: 14.85, base: 45.89, passo: 6.36, largura: 72.5, fim: 99.5 };
/**
 * Condições na metade dourada: ícone (10 mm, centrado em x 117) e texto (T7, passo 6,36, de 129,36 a 202 mm);
 * 18,3 mm de uma linha de base à seguinte entre as condições, como no modelo; com mais texto, elas se aproximam.
 */
const CONDICOES = { x: 112, primeiraBase: 28.51, passo: 6.36, texto: 72.6, icone: 10, entre: 18.3 - 6.36, minimo: 2, fim: 277.5 };

/**
 * Sobre nós: metade escura com o título, o texto, a foto redonda, o logo e a validade da proposta; metade dourada
 * com as condições e os ícones; rodapé na cor do fundo.
 */
export function SobreNos({ dados, apoio, padroes }: PaginaProps) {
  const { texto, condicoes } = dados.sobreNos;
  const topoDaAbertura = topoPelaBase(ABERTURA.base, 'Jost', 13.8, ABERTURA.passo);
  const ptDaAbertura = maiorQueCabe([13.8, 12, 10.5], (pt) => {
    const passo = (pt * ABERTURA.passo) / 13.8;
    return linhasDoTexto(texto, 'Jost 360', pt, ABERTURA.largura, { espaco: 0.015 }) * passo <= ABERTURA.fim - topoDaAbertura;
  });
  const validade = dados.investimento.validade;
  const ptDaValidade = maiorQueCabe([9.6, 8.8, 8, 7.2], (pt) => larguraDoTexto(validade, 'Jost 360', pt, 0.07) <= 92);
  const topoDasCondicoes = topoPelaBase(CONDICOES.primeiraBase, 'Jost', 13.8, CONDICOES.passo);
  const alturas = condicoes.map((condicao) =>
    Math.max(CONDICOES.icone, linhasDoTexto(condicao, 'Jost 360', 13.8, CONDICOES.texto, { espaco: 0.015 }) * CONDICOES.passo),
  );
  const livre = CONDICOES.fim - topoDasCondicoes - alturas.reduce((soma, altura) => soma + altura, 0);
  const entre = condicoes.length < 2 ? 0 : Math.max(CONDICOES.minimo, Math.min(CONDICOES.entre, livre / (condicoes.length - 1)));
  return (
    <>
      <div style={{ ...caixa(101.6, 0, 108.4, 297), background: 'var(--cor-destaque)' }} />
      <div style={{ ...caixa(6.28, 34.75, 101.6 - 6.28, 0.79), background: 'var(--cor-destaque)' }} />
      <Texto
        x={51.6 + espacoNoFim(19.6, 0.135) / 2}
        base={26.73}
        fonte="Playfair Display"
        pt={19.6}
        peso={480}
        espaco={0.135}
        maiusculas
        alinhar="centro"
      >
        Sobre nós
      </Texto>
      <Texto
        x={ABERTURA.x}
        base={ABERTURA.base}
        fonte="Jost"
        pt={ptDaAbertura}
        peso={360}
        espaco={0.015}
        passo={(ptDaAbertura * ABERTURA.passo) / 13.8}
        largura={ABERTURA.largura}
        campo="sobreNos.texto"
      >
        {texto}
      </Texto>
      <Foto
        arquivo={dados.fotos.sobreNos}
        padrao={padroes['foto.sobreNos']}
        urlDaFoto={apoio.urlDaFoto}
        x={2.08}
        y={102.47}
        largura={107.08}
        altura={107.08}
        forma={{ tipo: 'circulo' }}
        campo="foto.sobreNos"
        rotulo="Foto de Sobre nós"
      />
      <Logo arquivo={dados.buffet.logo} urlDaFoto={apoio.urlDaFoto} x={31.34} y={240.3} largura={40.69} altura={38.61} />
      <Texto x={6.68} base={288.56} fonte="Jost" pt={ptDaValidade} peso={360} espaco={0.07} campo="investimento.validade">
        {validade}
      </Texto>
      <div className="m02-condicoes" style={{ ...caixa(CONDICOES.x, topoDasCondicoes), gap: mm(entre) }}>
        {condicoes.map((condicao, i) => (
          <div key={i} className="m02-condicao" {...campo('sobreNos.condicoes')}>
            <span className="m02-icone-da-condicao">
              <IconeDaCondicao condicao={condicao} tamanho={mm(CONDICOES.icone)} espessura={1.75} textos={dados.textos} />
            </span>
            <p style={{ width: mm(CONDICOES.texto) }}>{condicao}</p>
          </div>
        ))}
      </div>
      <Rodape dados={dados} invertido />
    </>
  );
}

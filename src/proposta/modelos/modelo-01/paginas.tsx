import { BUFFET_PADRAO } from '@/proposta/nucleo/padroes';
import type { AdicionalNaProposta, DadosProposta } from '@/proposta/nucleo/dados';
import { caixa, campo } from '../comum/folha';
import { Foto, Logo } from '../comum/foto';
import { IconeDaCondicao } from '../comum/icones';
import { Texto, tamanhoQueCabe, topoPelaBase } from '../comum/texto';
import type { ApoioDoModelo } from '../tipos';
import { MANCHA_CARDAPIO, MANCHA_EVENTO, MANCHA_HISTORIA, SOMBRA_CIRCULO, SOMBRA_MANCHA } from './formas';
import { LogoNoAlto, Rodape, Textura, TituloComTraco } from './pecas';
import { LINHAS_DO_EVENTO, linhasComValor } from '../comum/evento';

/** Páginas do Modelo 01 (medidas em mm, do arquivo da Regra 3; ver docs/superpowers/specs/modelos/modelo-01.md). */
interface PaginaProps {
  dados: DadosProposta;
  apoio: ApoioDoModelo;
  /** Fotos do próprio modelo, pelo campo do editor (aparecem sem a foto enviada). */
  padroes: Record<string, string>;
}

/** Vermelho das instruções e dos exemplos do arquivo da Regra 3: o que a pessoa precisa trocar pelo dela. */
const COR_DA_INSTRUCAO = '#ff3131';

/** Instrução da página História do arquivo da Regra 3: aparece enquanto a história do buffet não foi escrita. */
const INSTRUCAO_DA_HISTORIA = [
  'Tempo de experiência',
  'História com a gastronomia',
  'Tipos de serviços já realizados',
  'Empresas/pessoas que já atendeu',
  '',
  'Demonstrar proximidade, conhecimento e experiência.',
].join('\n');

export function Capa({ dados, apoio, padroes }: PaginaProps) {
  const frase = dados.capa.frase;
  const pt = tamanhoQueCabe(frase, [
    { pt: 30.8, ate: 60 },
    { pt: 24, ate: 95 },
    { pt: 19, ate: 999 },
  ]);
  return (
    <>
      <div style={{ ...caixa(0, 0, 210, 297), background: 'var(--cor-destaque)' }} />
      <Foto
        arquivo={dados.capa.foto}
        padrao={padroes['foto.capa']}
        urlDaFoto={apoio.urlDaFoto}
        x={11.7}
        y={17.5}
        largura={194.9}
        altura={264.2}
        forma={{ tipo: 'retangulo', raio: 17.8 }}
        vazio="color-mix(in srgb, var(--cor-destaque) 70%, #ffffff)"
        campo="foto.capa"
        rotulo="Foto da capa"
      />
      <div
        style={{
          ...caixa(67, 217.7, 143, 79.3),
          background: '#ffffff',
          border: '0.55mm solid var(--cor-destaque)',
          borderRadius: '3mm',
        }}
      />
      {frase !== '' && (
        <Texto x={77.7} base={241.6} fonte="Roboto" pt={pt} passo={pt * 0.3857} largura={121} campo="capa.frase">
          {`“${frase}”`}
        </Texto>
      )}
      <Texto x={78.6} base={279.3} fonte="Lato" pt={19.1} peso={900} espaco={0.03} campo="buffet.nome">
        {dados.buffet.nome}
      </Texto>
      <Logo arquivo={dados.buffet.logo} urlDaFoto={apoio.urlDaFoto} x={185.6} y={269.7} largura={14.6} altura={15.6} />
    </>
  );
}

export function Historia({ dados, apoio, padroes }: PaginaProps) {
  const texto = dados.historia ?? '';
  const pt = tamanhoQueCabe(texto, [
    { pt: 21.7, ate: 280 },
    { pt: 17, ate: 480 },
    { pt: 14, ate: 760 },
    { pt: 12, ate: 99999 },
  ]);
  return (
    <>
      <Foto
        arquivo={dados.fotos.historia}
        padrao={padroes['foto.historia']}
        urlDaFoto={apoio.urlDaFoto}
        x={0}
        y={0}
        largura={120.7}
        altura={171.1}
        forma={{ tipo: 'caminho', d: MANCHA_HISTORIA }}
        sombra={SOMBRA_MANCHA}
        campo="foto.historia"
        rotulo="Foto da história"
      />
      <LogoNoAlto dados={dados} apoio={apoio} />
      <Texto x={125.8} base={134.3} fonte="Roboto" pt={89.4} alinhar="centro">
        História
      </Texto>
      {texto.trim() === '' ? (
        // Sem a história escrita, a instrução do arquivo da Regra 3, em vermelho: a pessoa vê que precisa editar
        <>
          <Texto x={125} base={161.2} fonte="Lato" pt={36} peso={700} italico maiusculas passo={13.4} largura={150} alinhar="centro" cor={COR_DA_INSTRUCAO} campo="historia">
            Descrever pontos como:
          </Texto>
          <Texto x={125} base={195.7} fonte="Lato" pt={21.7} passo={21.7 * 0.4995} largura={150} alinhar="centro" cor={COR_DA_INSTRUCAO} campo="historia">
            {INSTRUCAO_DA_HISTORIA}
          </Texto>
        </>
      ) : (
        <Texto x={125} base={161.6} fonte="Lato" pt={pt} passo={pt * 0.4995} largura={150} alinhar="centro" campo="historia">
          {texto}
        </Texto>
      )}
    </>
  );
}

export function Saudacao({ dados, apoio, padroes }: PaginaProps) {
  const texto = dados.saudacao ?? '';
  const pt = tamanhoQueCabe(texto, [
    { pt: 21.9, ate: 330 },
    { pt: 18, ate: 520 },
    { pt: 15, ate: 99999 },
  ]);
  const circulos = [
    { cx: 41.8, espaco: 'saudacao1' },
    { cx: 120.1, espaco: 'saudacao2' },
    { cx: 179.3, espaco: 'saudacao3' },
  ];
  return (
    <>
      <Textura onde="altoEsquerda" />
      <LogoNoAlto dados={dados} apoio={apoio} />
      <Texto x={33.7} base={42.8} fonte="Roboto" pt={pt} passo={pt * 0.495} largura={166} campo="saudacao">
        {texto}
      </Texto>
      {circulos.map(({ cx, espaco }, i) => (
        <Foto
          key={espaco}
          arquivo={dados.fotos[espaco]}
          padrao={padroes[`foto.${espaco}`]}
          urlDaFoto={apoio.urlDaFoto}
          x={cx - 68.8}
          y={192.9}
          largura={137.6}
          altura={137.6}
          forma={{ tipo: 'circulo' }}
          sombra={SOMBRA_CIRCULO}
          campo={`foto.${espaco}`}
          rotulo={`Foto ${i + 1} da saudação`}
        />
      ))}
    </>
  );
}

// Os rótulos de todos os modelos (comum/evento.ts), com o horário junto da data;
// só a linha com valor entra (pedido da dona, 16/10/2026).
const ROTULOS_DO_EVENTO = [
  LINHAS_DO_EVENTO.telefone, LINHAS_DO_EVENTO.email, LINHAS_DO_EVENTO.tipoEvento,
  LINHAS_DO_EVENTO.dataComHorario, LINHAS_DO_EVENTO.convidados, LINHAS_DO_EVENTO.local,
];

export function Evento({ dados, apoio, padroes }: PaginaProps) {
  return (
    <>
      <Textura onde="altoDireita" />
      <Textura onde="baixoEsquerda" />
      <Foto
        arquivo={dados.fotos.evento}
        padrao={padroes['foto.evento']}
        urlDaFoto={apoio.urlDaFoto}
        x={0}
        y={0}
        largura={97.1}
        altura={154.8}
        forma={{ tipo: 'caminho', d: MANCHA_EVENTO }}
        sombra={SOMBRA_MANCHA}
        campo="foto.evento"
        rotulo="Foto de O evento"
      />
      <Texto x={188.6} base={68.3} fonte="Montserrat" pt={16} alinhar="direita" campo="evento.linhaData">
        {dados.evento.linhaData}
      </Texto>
      <Texto x={33.3} base={131.0} fonte="Montserrat" pt={16} peso={700} campo="evento.cliente">
        {dados.evento.cliente}
      </Texto>
      {/* Um rótulo a cada duas linhas, como no modelo: um valor comprido quebra na linha vazia. */}
      {linhasComValor(dados, ROTULOS_DO_EVENTO).map(({ texto, campo: nome }, i) => (
        <Texto key={nome} x={33} base={146.3 + i * 15.35} fonte="Montserrat" pt={16} passo={7.67} largura={160} campo={nome}>
          {texto}
        </Texto>
      ))}
      <Rodape dados={dados} apoio={apoio} logo="pequeno" />
    </>
  );
}

export function Investimento({ dados, apoio, padroes }: PaginaProps) {
  const { investimento } = dados;
  const encargos = investimento.encargosPct > 0 ? ` + ${investimento.encargosPct.toLocaleString('pt-BR')}% de encargos fiscais` : '';
  return (
    <>
      <Textura onde="altoDireita" />
      <Textura onde="baixoEsquerda" />
      <Foto
        arquivo={dados.fotos.investimento}
        padrao={padroes['foto.investimento']}
        urlDaFoto={apoio.urlDaFoto}
        x={0}
        y={0}
        largura={97.1}
        altura={154.8}
        forma={{ tipo: 'caminho', d: MANCHA_EVENTO }}
        sombra={SOMBRA_MANCHA}
        campo="foto.investimento"
        rotulo="Foto do investimento"
      />
      <Texto x={40.8} base={111.8} fonte="Lato" pt={35.8}>
        INVESTIMENTO:
      </Texto>
      {/* Como o valor se compõe, com adicionais marcados (pedido de 05/10/2026) */}
      {investimento.composicao && (
        <Texto x={38.9} base={124.5} fonte="Montserrat" pt={9} passo={4.6} largura={125}>
          {investimento.composicao}
        </Texto>
      )}
      <Texto x={38.9} base={157.9} fonte="Montserrat" pt={13.8} campo="investimento.porPessoa">
        {`${investimento.porPessoa} por pessoa`}
      </Texto>
      <Texto x={38.9} base={171.7} fonte="Montserrat" pt={13.8} campo="investimento.total">
        {`${investimento.total}${encargos}`}
      </Texto>
      {/* Vazio não aparece (pedido da dona, 16/10/2026). */}
      {investimento.convidados.trim() !== '' && (
        <Texto x={38.9} base={185.5} fonte="Montserrat" pt={13.8} campo="investimento.convidados">
          {`(valor válido para ${investimento.convidados} convidados)`}
        </Texto>
      )}
      {investimento.formaPagamento.trim() !== '' && (
        <>
          <Texto x={38.6} base={212.8} fonte="Montserrat" pt={16}>
            Forma de pagamento:
          </Texto>
          <Texto x={38.6} base={220.5} fonte="Montserrat" pt={16} passo={7.72} largura={125} campo="investimento.formaPagamento">
            {investimento.formaPagamento}
          </Texto>
        </>
      )}
      <Rodape dados={dados} apoio={apoio} logo="pequeno" />
    </>
  );
}

/**
 * Um adicional na posição do modelo: o 1º com o texto à esquerda e a foto à direita; o 2º, ao contrário (texto
 * justificado). Nome, sublinhado, descrição e preço correm um embaixo do outro a partir da base do nome.
 */
function Adicional({
  adicional,
  posicao,
  apoio,
  padrao,
}: {
  adicional: AdicionalNaProposta;
  posicao: 0 | 1;
  apoio: ApoioDoModelo;
  padrao?: string;
}) {
  // Onde o clique na prévia leva: os campos do adicional no passo 6
  const campoDe = (nome: string) => `adicional.${adicional.id}.${nome}`;
  const esquerda = posicao === 0;
  const baseDoNome = esquerda ? 113.3 : 200.3;
  return (
    <>
      <Foto
        arquivo={adicional.foto}
        padrao={padrao}
        urlDaFoto={apoio.urlDaFoto}
        x={(esquerda ? 178.1 : 33.6) - 44.4}
        y={(esquerda ? 118.7 : 205.7) - 44.4}
        largura={88.8}
        altura={88.8}
        forma={{ tipo: 'circulo' }}
        campo={`adicional.${adicional.id}.foto`}
        rotulo={`Foto de ${adicional.titulo}`}
      />
      <div
        className={esquerda ? 'm01-adicional' : 'm01-adicional m01-adicional-direita'}
        style={caixa(esquerda ? 21 : 94, topoPelaBase(baseDoNome, 'Montserrat', 18.1, 7), esquerda ? 109 : 96)}
      >
        <h3 className="m01-titulo-da-parte">
          {adicional.titulo}
        </h3>
        <div className="m01-sublinhado" aria-hidden />
        {adicional.descricao !== '' && (
          <p className="m01-adicional-descricao" {...campo(campoDe('descricao'))}>
            {adicional.descricao}
          </p>
        )}
        <p className="m01-adicional-preco" {...campo(campoDe('porPessoa'))}>
          {`${adicional.porPessoa} por pessoa`}
        </p>
      </div>
    </>
  );
}

/** Até dois adicionais por página (em zigue-zague); a abertura só na primeira. */
export function Adicionais({ dados, apoio, padroes, itens, primeira }: PaginaProps & { itens: AdicionalNaProposta[]; primeira: boolean }) {
  const abertura = dados.adicionais?.abertura ?? dados.textos['adicionais.abertura'] ?? BUFFET_PADRAO.textoAdicionais;
  return (
    <>
      <TituloComTraco texto="Adicionais" />
      {primeira && (
        <Texto x={22.3} base={68.2} fonte="Montserrat" pt={13.8} passo={6.88} largura={128} campo="adicionais.abertura">
          {abertura}
        </Texto>
      )}
      {itens.map((adicional, i) => (
        <Adicional
          key={adicional.id}
          adicional={adicional}
          posicao={i === 0 ? 0 : 1}
          apoio={apoio}
          padrao={padroes[`adicional.${adicional.id}.foto`]}
        />
      ))}
      <Rodape dados={dados} apoio={apoio} logo="pequeno" />
    </>
  );
}

export function SobreNos({ dados, apoio, padroes }: PaginaProps) {
  // Grade de 2 colunas: 4 linhas como no modelo (centros de 123,6 a 213,8 mm); com mais condições, as linhas se aproximam.
  const condicoes = dados.sobreNos.condicoes;
  const porColuna = Math.max(4, Math.ceil(condicoes.length / 2));
  const centro = (linha: number) => 123.6 + (linha * (213.8 - 123.6)) / (porColuna - 1);
  return (
    <>
      <Textura onde="baixoEsquerda" />
      <Foto
        arquivo={dados.fotos.sobreNos}
        padrao={padroes['foto.sobreNos']}
        urlDaFoto={apoio.urlDaFoto}
        x={135.4}
        y={0}
        largura={74.6}
        altura={95.2}
        forma={{ tipo: 'caminho', d: MANCHA_CARDAPIO, naPagina: true }}
        campo="foto.sobreNos"
        rotulo="Foto de Sobre nós"
      />
      <TituloComTraco texto="Sobre nós" />
      <Texto x={12.8} base={70.7} fonte="Montserrat" pt={13.2} passo={6.53} espaco={0.075} largura={108} campo="sobreNos.texto">
        {dados.sobreNos.texto}
      </Texto>
      {condicoes.map((condicao, i) => {
        const coluna = i < porColuna ? 0 : 1;
        const linha = coluna === 0 ? i : i - porColuna;
        const meio = centro(linha);
        return (
          <div key={i} {...campo('sobreNos.condicoes')}>
            <div style={{ ...caixa(coluna === 0 ? 12.1 : 107.4, meio - 5, 10, 10), color: 'var(--cor-icones)' }}>
              <IconeDaCondicao condicao={condicao} tamanho="10mm" espessura={1.4} textos={dados.textos} />
            </div>
            <div
              className="m01-condicao"
              style={{ ...caixa(coluna === 0 ? 26.3 : 122.2, meio, coluna === 0 ? 76 : 80.5), transform: 'translateY(-50%)' }}
            >
              {condicao}
            </div>
          </div>
        );
      })}
      <Texto x={31.5} base={267.9} fonte="Montserrat" pt={10.8} campo="investimento.validade">
        {dados.investimento.validade}
      </Texto>
      <Rodape dados={dados} apoio={apoio} logo="grande" />
    </>
  );
}

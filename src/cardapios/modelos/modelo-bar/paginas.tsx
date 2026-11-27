import type { DadosProposta } from '@/cardapios/nucleo/proposta/dados';
import { caixa, campo, mm } from '../comum/folha';
import { Foto, Logo } from '../comum/foto';
import { IconeDaCondicao } from '../comum/icones';
import { linhasDoTexto } from '../comum/larguras';
import { Texto, topoPelaBase } from '../comum/texto';
import type { ApoioDoModelo } from '../tipos';
import { ALTURA, Anel, APAGADA, Brilho, CENTRO, CLARO, COBRE, Fio, LARGURA, LARGURA_UTIL, MARGEM, Moldura, Ornamento, Rodape, TituloDaPagina } from './pecas';

/** Páginas do Modelo Bar (medidas em mm; A4 vertical, 210 × 297). */
interface PaginaProps {
  dados: DadosProposta;
  apoio: ApoioDoModelo;
  /** Fotos do próprio modelo, pelo campo do editor (aparecem sem a foto enviada). */
  padroes: Record<string, string>;
}

/**
 * Capa: a moldura dupla, "BAR" entre dois fios no alto, o nome do buffet, a foto redonda com o anel de cobre no
 * centro, a frase da capa em itálico, o nome do cliente e a data (só quando preenchidos) e o logo embaixo.
 */
export function Capa({ dados, apoio, padroes }: PaginaProps) {
  const frase = dados.capa.frase.trim();
  const nome = dados.buffet.nome.trim();
  const cliente = dados.evento.cliente.trim();
  const tipo = dados.evento.tipoEvento.trim();
  const data = dados.evento.data.trim();
  const diametro = 100;
  const fotoY = 76;
  return (
    <>
      <Brilho />
      <Moldura />
      <Ornamento texto="Bar" base={38} />
      {nome !== '' && (
        <Texto x={CENTRO} base={58} fonte="Playfair Display" pt={30} largura={160} alinhar="centro" cor={CLARO} campo="buffet.nome">
          {nome}
        </Texto>
      )}
      <Anel x={CENTRO - diametro / 2} y={fotoY} lado={diametro} />
      <Foto
        arquivo={dados.capa.foto}
        padrao={padroes['foto.capa']}
        urlDaFoto={apoio.urlDaFoto}
        x={CENTRO - diametro / 2}
        y={fotoY}
        largura={diametro}
        altura={diametro}
        forma={{ tipo: 'circulo' }}
        campo="foto.capa"
        rotulo="Foto da capa"
      />
      <Fio x={CENTRO - 16} y={194} largura={32} />
      {frase !== '' && (
        <Texto x={CENTRO} base={210} fonte="Playfair Display" pt={16} passo={8.5} largura={150} alinhar="centro" italico cor={CLARO} campo="capa.frase">
          {frase}
        </Texto>
      )}
      {(cliente !== '' || tipo !== '') && (
        <Texto x={CENTRO} base={238} fonte="Jost" pt={13} largura={160} alinhar="centro" cor={CLARO} campo="evento.cliente">
          {[tipo, cliente].filter((parte) => parte !== '').join(' · ')}
        </Texto>
      )}
      {data !== '' && (
        <Texto x={CENTRO} base={247} fonte="Jost" pt={10.5} alinhar="centro" espaco={0.08} cor={APAGADA} campo="evento.data">
          {data}
        </Texto>
      )}
      <Logo arquivo={dados.buffet.logo} urlDaFoto={apoio.urlDaFoto} x={CENTRO - 20} y={258} largura={40} altura={22} alinhamento="center bottom" />
    </>
  );
}

/** Os dados do evento, em pares rótulo/valor; só os preenchidos aparecem. */
const CAMPOS_DO_EVENTO: readonly [rotulo: string, valor: (dados: DadosProposta) => string, campo: string][] = [
  ['Cliente', (d) => d.evento.cliente, 'evento.cliente'],
  ['Tipo de evento', (d) => d.evento.tipoEvento, 'evento.tipoEvento'],
  ['Data', (d) => d.evento.data, 'evento.data'],
  ['Horário', (d) => [d.evento.horario, d.evento.horarioFim].filter((parte) => parte.trim() !== '').join(' às '), 'evento.horario'],
  ['Local', (d) => d.evento.local, 'evento.local'],
  ['Cidade', (d) => d.evento.cidade, 'evento.cidade'],
  ['Convidados', (d) => d.evento.convidados, 'evento.convidados'],
  ['Tipo de recepção', (d) => d.evento.tipoRecepcao, 'evento.tipoRecepcao'],
  ['Cerimonial', (d) => d.evento.cerimonial, 'evento.cerimonial'],
];

const FOTO_DO_EVENTO = { x: 116, y: 70, largura: LARGURA - MARGEM - 116, altura: 112 };

export function Evento({ dados, apoio, padroes }: PaginaProps) {
  const linhaData = dados.evento.linhaData.trim();
  const campos = CAMPOS_DO_EVENTO.filter(([, valor]) => valor(dados).trim() !== '');
  return (
    <>
      <Brilho />
      <TituloDaPagina texto="O evento" />
      <div style={{ ...caixa(FOTO_DO_EVENTO.x - 2, FOTO_DO_EVENTO.y - 2, FOTO_DO_EVENTO.largura + 4, FOTO_DO_EVENTO.altura + 4), border: `0.3mm solid ${COBRE}`, borderRadius: '3mm', boxSizing: 'border-box' }} aria-hidden />
      <Foto
        arquivo={dados.fotos.evento}
        padrao={padroes['foto.evento']}
        urlDaFoto={apoio.urlDaFoto}
        {...FOTO_DO_EVENTO}
        forma={{ tipo: 'retangulo', raio: 2 }}
        campo="foto.evento"
        rotulo="Foto de O evento"
      />
      {linhaData !== '' && (
        <Texto x={CENTRO} base={62} fonte="Jost" pt={10} alinhar="centro" cor={APAGADA} campo="evento.linhaData">
          {linhaData}
        </Texto>
      )}
      <div className="mbar-evento" style={caixa(MARGEM, 72, 88)}>
        {campos.map(([rotulo, valor, nome]) => (
          <p key={nome} {...campo(nome)}>
            <span className="mbar-rotulo">{rotulo}</span>
            {valor(dados)}
          </p>
        ))}
      </div>
      <Rodape dados={dados} />
    </>
  );
}

export function Investimento({ dados }: PaginaProps) {
  const { investimento } = dados;
  const encargos = investimento.encargosPct > 0 ? ` + ${investimento.encargosPct.toLocaleString('pt-BR')}% de encargos fiscais` : '';
  return (
    <>
      <Brilho />
      <TituloDaPagina texto="Investimento" />
      <Texto x={CENTRO} base={100} fonte="Playfair Display" pt={32} alinhar="centro" cor={CLARO} campo="investimento.porPessoa">
        {`${investimento.porPessoa} por pessoa`}
      </Texto>
      <Texto x={CENTRO} base={113} fonte="Jost" pt={14} largura={LARGURA_UTIL} alinhar="centro" cor={CLARO} campo="investimento.total">
        {`${investimento.total}${encargos}`}
      </Texto>
      <Texto x={CENTRO} base={123} fonte="Jost" pt={11} alinhar="centro" cor={APAGADA} campo="investimento.convidados">
        {`Valor válido para ${investimento.convidados} convidados`}
      </Texto>
      {/* Como o valor se compõe, com adicionais marcados (pedido de 05/10/2026) */}
      {investimento.composicao && (
        <Texto x={CENTRO} base={133} fonte="Jost" pt={10} passo={5} largura={LARGURA_UTIL} alinhar="centro" cor={APAGADA}>
          {investimento.composicao}
        </Texto>
      )}
      <Ornamento texto="Forma de pagamento" base={160} pt={9} />
      <div className="mbar-pagamento" style={caixa(MARGEM, topoPelaBase(172, 'Jost', 12, 6.5), LARGURA_UTIL)} {...campo('investimento.formaPagamento')}>
        {investimento.formaPagamento}
      </div>
      {investimento.validade.trim() !== '' && (
        <Texto x={CENTRO} base={268} fonte="Jost" pt={10} largura={LARGURA_UTIL} alinhar="centro" cor={APAGADA} campo="investimento.validade">
          {investimento.validade}
        </Texto>
      )}
      <Rodape dados={dados} />
    </>
  );
}

/** As condições de Sobre nós em duas colunas, cada uma com o seu ícone em cobre; cada fileira tem a altura do texto mais alto. */
const CONDICOES = { topo: 150, colunas: [MARGEM, MARGEM + LARGURA_UTIL / 2 + 4], largura: LARGURA_UTIL / 2 - 12, icone: 8, pt: 11, passo: 5.5, entre: 7 };

/** O alto de cada condição (o ícone ou as linhas do texto). */
const alturaDaCondicao = (texto: string): number => Math.max(CONDICOES.icone, linhasDoTexto(texto, 'Jost 400', CONDICOES.pt, CONDICOES.largura) * CONDICOES.passo);

export function SobreNos({ dados }: PaginaProps) {
  const { condicoes } = dados.sobreNos;
  // As fileiras (duas condições por fileira), uma embaixo da outra, cada uma com a altura do texto mais comprido dela
  const topos: number[] = [];
  let y = CONDICOES.topo;
  for (let i = 0; i < condicoes.length; i += 2) {
    const altura = Math.max(...condicoes.slice(i, i + 2).map(alturaDaCondicao));
    topos.push(y, y);
    y += altura + CONDICOES.entre;
  }
  return (
    <>
      <Brilho />
      <TituloDaPagina texto="Sobre nós" />
      <div className="mbar-abertura" style={caixa(MARGEM + 8, topoPelaBase(70, 'Jost', 12, 6.5), LARGURA_UTIL - 16, 70)} {...campo('sobreNos.texto')}>
        {dados.sobreNos.texto}
      </div>
      {condicoes.length > 0 && <Fio x={CENTRO - 16} y={CONDICOES.topo - 8} largura={32} />}
      {condicoes.map((texto, i) => {
        const x = CONDICOES.colunas[i % 2];
        const y = topos[i];
        return (
          <div key={i} {...campo('sobreNos.condicoes')}>
            <div style={{ ...caixa(x, y, CONDICOES.icone, CONDICOES.icone), color: COBRE }}>
              <IconeDaCondicao condicao={texto} tamanho={mm(CONDICOES.icone)} espessura={1.3} textos={dados.textos} />
            </div>
            <div className="mbar-condicao" style={{ ...caixa(x + CONDICOES.icone + 4, y - 0.5, CONDICOES.largura), color: CLARO }}>
              {texto}
            </div>
          </div>
        );
      })}
      <Rodape dados={dados} />
    </>
  );
}

export { ALTURA };

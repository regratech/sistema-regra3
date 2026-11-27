import type { DadosProposta } from '@/cardapios/nucleo/proposta/dados';
import { Foto } from '../comum/foto';
import { linhasDoTexto } from '../comum/larguras';
import { Texto } from '../comum/texto';
import type { ApoioDoModelo } from '../tipos';

/** Centro do painel da capa (mm) e a largura da caixa dos textos dentro dele. */
const CENTRO = 139.5;
const LARGURA = 92;
/** A parte em itálico da frase (Playfair Display 26 pt, entrelinha 15 mm) e a parte em maiúsculas (Jost 27,5 pt, 15,4 mm). */
const ITALICO = { pt: 26, passo: 15 };
const MAIUSCULAS = { pt: 27.5, passo: 15.4, espaco: 0.2 };
const COR = 'var(--cor-textoCapa)';

/** A frase da capa em duas partes: até a primeira vírgula (em itálico) e o resto (em maiúsculas espaçadas). */
export function partesDaFrase(frase: string): { italico: string; maiusculas: string } {
  const virgula = frase.indexOf(',');
  if (virgula < 0) return { italico: frase.trim(), maiusculas: '' };
  return { italico: frase.slice(0, virgula).trim(), maiusculas: frase.slice(virgula + 1).trim() };
}

/**
 * Capa: a foto em página inteira, o painel rosado com a borda branca e, dentro dele, o logo (esmaecido), as aspas,
 * a frase e o nome do buffet. As medidas vêm da capa do Word (uma imagem do Canva).
 */
export function Capa({ dados, apoio }: { dados: DadosProposta; apoio: ApoioDoModelo }) {
  const { italico, maiusculas } = partesDaFrase(dados.capa.frase);
  const linhasItalico = Math.max(1, linhasDoTexto(italico, 'Playfair Display 480', ITALICO.pt, LARGURA));
  const linhasMaiusculas = linhasDoTexto(maiusculas.toUpperCase(), 'Jost 400', MAIUSCULAS.pt, LARGURA + 4, { espaco: MAIUSCULAS.espaco });
  const baseDoItalico = 140.6;
  const baseDasMaiusculas = baseDoItalico + (linhasItalico - 1) * ITALICO.passo + 19;
  const fimDasFrases = maiusculas === '' ? baseDoItalico + (linhasItalico - 1) * ITALICO.passo : baseDasMaiusculas + (linhasMaiusculas - 1) * MAIUSCULAS.passo;
  return (
    <>
      <Foto
        arquivo={dados.capa.foto}
        urlDaFoto={apoio.urlDaFoto}
        x={0}
        y={0}
        largura={210}
        altura={297}
        forma={{ tipo: 'retangulo' }}
        vazio="#5b5b5b"
        campo="foto.capa"
        rotulo="Foto da capa"
      />
      <div className="mc-capa-painel">
        <div className="mc-capa-borda" />
      </div>
      {dados.buffet.logo && <img className="mc-capa-logo" src={apoio.urlDaFoto(dados.buffet.logo)} alt="Logo" data-campo="foto.logo" />}
      <Texto x={CENTRO} base={128} fonte="Playfair Display" pt={72} alinhar="centro" cor={COR} aria-hidden>
        “
      </Texto>
      <Texto x={CENTRO} base={baseDoItalico} fonte="Playfair Display" pt={ITALICO.pt} passo={ITALICO.passo} largura={LARGURA} alinhar="centro" italico cor={COR} campo="capa.frase">
        {italico}
      </Texto>
      {maiusculas !== '' && (
        <Texto
          x={CENTRO}
          base={baseDasMaiusculas}
          fonte="Jost"
          pt={MAIUSCULAS.pt}
          peso={500}
          passo={MAIUSCULAS.passo}
          espaco={MAIUSCULAS.espaco}
          largura={LARGURA + 4}
          alinhar="centro"
          maiusculas
          cor={COR}
          campo="capa.frase"
        >
          {maiusculas}
        </Texto>
      )}
      {/* Uma frase comprida não empurra as aspas de fechar para fora da folha nem por cima do nome do buffet */}
      <Texto x={CENTRO} base={Math.min(fimDasFrases + 34, 252)} fonte="Playfair Display" pt={72} alinhar="centro" cor={COR} aria-hidden>
        ”
      </Texto>
      <Texto x={CENTRO} base={271.4} fonte="Playfair Display" pt={20} italico alinhar="centro" cor={COR} campo="buffet.nome">
        {dados.buffet.nome}
      </Texto>
    </>
  );
}

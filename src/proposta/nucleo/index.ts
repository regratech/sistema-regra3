/**
 * Porta de entrada do módulo da proposta (os 4 modelos do gerador de cardápios, trazidos em 16/10/2026).
 *
 * O módulo não sabe de onde vêm os dados: a tela monta um `DadosProposta` (textos e valores já prontos para mostrar)
 * e pede as páginas ao modelo:
 *
 *   const modelo = modeloPorId('modelo-carta');
 *   const paginas = modelo.paginas(dados, { urlDaFoto: (arquivo) => arquivo });
 *   <EscalaDaFolha manifesto={modelo.manifesto} largura={240}>
 *     <FolhaDaPagina modelo={modelo} dados={dados} pagina={paginas[0]} />
 *   </EscalaDaFolha>
 *
 * Para o PDF: `ImpressaoDaProposta` (src/proposta/ImpressaoDaProposta.tsx), uma página do modelo por folha.
 */

// Modelos
export { MODELOS, modeloPorId } from '../modelos/registro';
export type {
  ApoioDoModelo,
  EspacoDeFoto,
  LeiauteDoModelo,
  ManifestoModelo,
  ModeloDeProposta,
  PaginaDaProposta,
  PaginaOpcional,
  PapelDeCor,
  ServicoDoModelo,
  TextoDoModelo,
  TipoPagina,
} from '../modelos/tipos';
export { PALETAS, corMaisClara, corMaisEscura, type Paleta } from '../modelos/comum/paletas';
export { fotosDoModeloNaProposta, type FotoDeSecao, type FotosDoModelo } from '../modelos/comum/fotos-do-modelo';
export { paginaDesligada, semAsDesligadas } from '../modelos/comum/paginas-do-modelo';
export {
  BIBLIOTECA_DE_ICONES,
  CHAVE_DOS_ICONES,
  IconeDaCondicao,
  IconeDoSelo,
  NOMES_DOS_SELOS,
  SELOS,
  iconeDaCondicao,
  iconePadrao,
  iconesEmTexto,
  iconesEscolhidos,
  type IconeDaBiblioteca,
} from '../modelos/comum/icones';

// Prévia (miniatura e página inteira) e impressão
export { EscalaDaFolha, FolhaDaPagina, PX_POR_MM, paginasDoModelo, useLargura } from '../modelos/comum/previa';
export { Folha, variaveisDeCor } from '../modelos/comum/folha';
export { ImpressaoDaProposta } from '../ImpressaoDaProposta';
export { esperarFontesEFotos } from '../esperar-fontes-e-fotos';

// Dados que o modelo recebe
export {
  dataPorExtenso,
  type AdicionalNaProposta,
  type DadosProposta,
  type EventoNaProposta,
  type FotoDaProposta,
  type ItemDaProposta,
  type MomentoNaProposta,
  type ParteDaProposta,
} from './dados';
export { seloSchema, type Selo } from './selos';
export { BUFFET_PADRAO, CONDICOES_PADRAO, SOBRE_NOS_PADRAO, type TextosPadraoDoBuffet } from './padroes';
export { TEXTOS_DOS_MODELOS, descricaoDoModelo } from './textos-dos-modelos';
export { paginarCardapio, titulosNaPagina, type LeiauteDeCardapio, type PaginaDeCardapio, type TituloNaPagina, type VagaDeCardapio } from './paginacao';

// Números
export { arredondarExcel, formatarDinheiro, formatarNumero, lerNumeroBR, somar } from './numeros';

// Adicionais
export {
  ADICIONAIS_DAS_PLANILHAS,
  GRUPOS_DE_ADICIONAIS,
  contaDoAdicional,
  normalizarAdicional,
  rotuloDoGrupo,
  servicoAdicionalSchema,
  temConta,
  valorPorConvidado,
  type ContaDoAdicional,
  type ItemDoAdicional,
  type ServicoAdicional,
} from './adicionais';

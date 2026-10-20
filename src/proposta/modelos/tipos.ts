import type { ReactNode } from 'react';
import type { TituloNaPagina } from '@/proposta/nucleo/paginacao';
import type { DadosProposta } from '@/proposta/nucleo/dados';
import type { LeiauteDeCardapio } from '@/proposta/nucleo/paginacao';
import type { Paleta } from './comum/paletas';

/** Tipos de página de uma proposta (seção 9 do design). */
export type TipoPagina = 'capa' | 'historia' | 'saudacao' | 'evento' | 'cardapio' | 'investimento' | 'adicionais' | 'sobreNos' | 'contracapa';

/** Páginas que a equipe pode desativar, quando o modelo tem (as do cardápio seguem a Estrutura). */
export type PaginaOpcional = 'capa' | 'historia' | 'saudacao' | 'evento' | 'investimento' | 'adicionais' | 'sobreNos';

/** Papel de cor do modelo (a equipe troca a cor; o papel e o lugar ficam). */
export interface PapelDeCor {
  id: string;
  rotulo: string;
  padrao: string;
}

/**
 * Leiaute de página de cardápio de um modelo: o da paginação e as fotos que um momento mostra nele (na primeira
 * vaga do momento; a continuação não repete as fotos). O editor mostra os campos de foto de cada momento conforme
 * o leiaute em que ele cai.
 */
export interface LeiauteDoModelo extends LeiauteDeCardapio {
  fotos: number;
  /** true = cada foto tem legenda (a 1ª página de cardápio do Modelo 03). */
  legendas: boolean;
}

/** Espaço de foto do próprio modelo (os espaços de foto dos momentos ficam no momento). */
export interface EspacoDeFoto {
  id: string;
  rotulo: string;
  /** Página onde a foto aparece: o editor mostra o campo na seção dessa página. */
  pagina: TipoPagina;
}

/** Texto próprio do modelo (chave de `proposta.textos`): o passo 6 mostra o campo na seção da página indicada. */
export interface TextoDoModelo {
  chave: string;
  rotulo: string;
  /** Seção do passo 6 que mostra o campo (só estas três têm o lugar). */
  pagina: 'investimento' | 'sobreNos' | 'contracapa';
  /** Mais de 1: campo de várias linhas. */
  linhas?: number;
}

/** Serviço (seção do cardápio) que o modelo traz, como no arquivo da Regra 3: "Coquetel volante", "Jantar"… */
export interface ServicoDoModelo {
  id: string;
  nome: string;
  /**
   * Família de formato do serviço (pedido de 01/10/2026): o id do serviço da base ('almoco-jantar', 'coffee-break',
   * 'sobremesas'…) cujos formatos servem a ele. null = ainda sem família (sem formatos para escolher).
   */
  familia: string | null;
}

export interface ManifestoModelo {
  id: string;
  nome: string;
  /**
   * Os serviços do modelo, na ordem do arquivo (fluxo de 30/09/2026): a equipe escolhe quais deles cada cardápio usa.
   * O que não é usado continua no modelo.
   */
  servicos: ServicoDoModelo[];
  /** Formato e cores, para a galeria ("A4, branco e verde"). */
  descricao: string;
  /** Tamanho da página em mm. */
  formato: { largura: number; altura: number };
  opcionais: PaginaOpcional[];
  cores: PapelDeCor[];
  fotos: EspacoDeFoto[];
  /** A capa tem a frase (o editor só mostra o campo "Frase" quando tem). */
  fraseNaCapa: boolean;
  /** Quantos adicionais cabem (null = todos). O editor avisa sobre os que ficam de fora. */
  adicionaisQueCabem: number | null;
  /** Sequência de leiautes das páginas de cardápio (a última se repete); vazia quando o cardápio corre num fluxo. */
  cardapio: LeiauteDoModelo[];
  /**
   * true = o título que continua em outra página mostra fotos nela também (as seguintes do título, na contagem do
   * leiaute de cada página). Sem isso, só a 1ª página do título tem fotos.
   */
  fotosNaContinuacao?: boolean;
  /** Textos próprios do modelo, editados no passo 6 (os valores iniciais ficam em `TEXTOS_DOS_MODELOS`). */
  textos?: TextoDoModelo[];
  /**
   * O que o modelo não mostra, entre o que a equipe preenche no passo 6: 'contatos' (Instagram e telefone),
   * 'adicional.descricao', 'adicional.foto' e campos de O evento ('evento.horario'…). O passo 6 avisa nesses campos.
   */
  naoMostra?: string[];
}

/** Uma página pronta para a prévia, a galeria ou a impressão. */
export interface PaginaDaProposta {
  /** Única na proposta. */
  chave: string;
  tipo: TipoPagina;
  /** Nome da página no editor ("Capa", "Cardápio 2"…). */
  titulo: string;
  /** Todos os tipos de página que aparecem nesta folha (um modelo de fluxo, como a carta, põe vários). */
  tipos?: TipoPagina[];
  /**
   * Os títulos do cardápio que estão nesta página, com as partes e os itens que ela mostra: com a prévia nela, o passo 6
   * mostra só isso (pedido de 02/10/2026). Sem o campo, o passo 6 mostra o cardápio inteiro.
   */
  titulos?: TituloNaPagina[];
  conteudo: ReactNode;
}

export interface ApoioDoModelo {
  /** Endereço de uma foto enviada. */
  urlDaFoto: (arquivo: string) => string;
}

/**
 * Um modelo de cardápio. Todo modelo (de hoje e os que entrarem) segue docs/superpowers/specs/modelos/regras-de-todo-modelo.md:
 * cada página mostra só o que é dela, a foto do modelo só entra no título com o nome dela, a foto do próprio título
 * volta nas páginas em que ele continua, e o espaço sem foto fica vazio com a câmera. O teste
 * src/test/proposta/regras-de-todo-modelo.test.tsx confere isso em todos os modelos registrados (no gerador de
 * cardápios, de onde os modelos vieram em 16/10/2026, era src/templates/regras-de-todo-modelo.test.tsx).
 */
export interface ModeloDeProposta {
  manifesto: ManifestoModelo;
  /** Páginas da proposta, em ordem, com o cardápio já paginado. */
  paginas: (dados: DadosProposta, apoio: ApoioDoModelo) => PaginaDaProposta[];
  /** Avisos do passo 6 próprios do modelo (ex.: o que não cabe num espaço do leiaute). */
  avisos?: (dados: DadosProposta) => string[];
  /**
   * Fotos do próprio modelo nesta proposta, pelo campo do editor ("foto.capa", "momento.<id>.foto.0",
   * "adicional.<id>.foto"): aparecem enquanto a pessoa não envia a dela (ver comum/fotos-do-modelo.ts).
   */
  fotosDoModelo?: (dados: DadosProposta) => Record<string, string>;
  /** Como uma paleta (fundo, texto e destaque) vira todas as cores do modelo (papel → cor). */
  coresDaPaleta: (paleta: Paleta) => Record<string, string>;
}

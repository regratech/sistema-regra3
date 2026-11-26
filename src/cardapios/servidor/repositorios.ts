/**
 * Repositórios da API local (seção 10): arquivos em dados/ agora; tabelas do Supabase na integração.
 *
 * MUDANÇA NO REGRA+: `server/repositorios.ts` do gerador foi separado em dois. Aqui fica só o que roda no navegador
 * (os tipos dos repositórios, `ArquivoInvalido` de `server/arquivos.ts`, as conferências de nome e o tipo da imagem),
 * copiado igual. As implementações em arquivos (com node:fs) ficam em `repositorios-arquivo.ts`, só para os testes.
 */
import type { BibliotecaDeFormatos } from '@/cardapios/nucleo/formatos';
import type { BibliotecaDeItens } from '@/cardapios/nucleo/itens-proprios';
import type { Cardapio } from '@/cardapios/nucleo/modelo';
import type { PerfilDoBuffet } from '@/cardapios/nucleo/meu-buffet';
import type { BibliotecaDeServicos } from '@/cardapios/nucleo/servicos-proprios';
import type { BibliotecaDeAdicionais } from '@/cardapios/nucleo/adicionais';
import type { BibliotecaDePaletas } from '@/cardapios/nucleo/paletas-salvas';
import type { BibliotecaDePastas } from '@/cardapios/nucleo/pastas';

// ---------------------------------------------------------------- Arquivo inválido (de server/arquivos.ts)

/** Arquivo de dados que não pôde ser lido (JSON quebrado ou fora do esquema); a mensagem vai para a tela. */
export class ArquivoInvalido extends Error {
  constructor(mensagem: string) {
    super(mensagem);
    this.name = 'ArquivoInvalido';
  }
}

// ---------------------------------------------------------------- Cardápios

export interface ListaDeCardapios {
  cardapios: Cardapio[];
  /** Arquivos que não puderam ser lidos (a lista continua com os demais). */
  problemas: string[];
}

/** Cardápio apagado, guardado na Lixeira (a pasta .arquivados). */
export interface CardapioNaLixeira {
  /** Nome do arquivo guardado, sem ".json": é por ele que a Lixeira restaura e apaga de vez. */
  chave: string;
  /** Quando foi apagado (null quando o nome do arquivo não diz). */
  apagadoEm: string | null;
  cardapio: Cardapio;
}

export interface CardapioRepo {
  listar(): Promise<ListaDeCardapios>;
  obter(id: string): Promise<Cardapio | null>;
  gravar(cardapio: Cardapio): Promise<void>;
  /** Move o arquivo para a pasta .arquivados; false quando o cardápio não existe. */
  arquivar(id: string): Promise<boolean>;
  /** Os cardápios da Lixeira que dá para ler. */
  listarLixeira(): Promise<CardapioNaLixeira[]>;
  /** Devolve o cardápio à lista; não restaura por cima de um cardápio que existe. */
  restaurar(chave: string): Promise<'ok' | 'naoExiste' | 'jaExiste'>;
  /** Apaga o arquivo da Lixeira, sem volta; false quando ele não existe. */
  apagarDeVez(chave: string): Promise<boolean>;
}

const ID_VALIDO = /^[A-Za-z0-9_-]{1,80}$/;
export const idValido = (id: string): boolean => ID_VALIDO.test(id);

// MUDANÇA NO REGRA+: `export` nestas duas (no gerador ficam no mesmo arquivo de quem as usa).
export const CHAVE_DA_LIXEIRA = /^[A-Za-z0-9_-]{1,120}$/;
/** A hora em que o cardápio foi apagado, como o arquivar põe no fim do nome do arquivo. */
export const HORA_NO_NOME = /-(\d{4}-\d{2}-\d{2})T(\d{2})-(\d{2})-(\d{2})-(\d{3})Z$/;

// ---------------------------------------------------------------- Bibliotecas da equipe (formatos próprios, itens e pastas)

export interface FormatosRepo {
  /** Os formatos da equipe e os nomes trocados; sem arquivo, a biblioteca vazia. */
  obter(): Promise<BibliotecaDeFormatos>;
  gravar(biblioteca: BibliotecaDeFormatos): Promise<void>;
}

export interface ItensRepo {
  /** Os itens cadastrados pela equipe no Banco de itens; sem arquivo, a biblioteca vazia. */
  obter(): Promise<BibliotecaDeItens>;
  gravar(biblioteca: BibliotecaDeItens): Promise<void>;
}

export interface PastasRepo {
  /** As pastas de Meus cardápios; sem arquivo, nenhuma pasta. */
  obter(): Promise<BibliotecaDePastas>;
  gravar(biblioteca: BibliotecaDePastas): Promise<void>;
}

export interface PaletasRepo {
  /** Os conjuntos de cores salvos pela equipe; sem arquivo, nenhum. */
  obter(): Promise<BibliotecaDePaletas>;
  gravar(biblioteca: BibliotecaDePaletas): Promise<void>;
}

export interface BuffetRepo {
  /** O nome, os contatos e os logos do buffet (Meu buffet); sem arquivo, tudo em branco. */
  obter(): Promise<PerfilDoBuffet>;
  gravar(perfil: PerfilDoBuffet): Promise<void>;
}

export interface ServicosRepo {
  /** Os serviços criados pelo dono do buffet, para todos os cardápios (pedido de 02/10/2026); sem arquivo, nenhum. */
  obter(): Promise<BibliotecaDeServicos>;
  gravar(biblioteca: BibliotecaDeServicos): Promise<void>;
}

export interface AdicionaisRepo {
  /** O banco de adicionais da proposta (pedido de 02/10/2026); sem arquivo, os três das planilhas da Regra 3. */
  obter(): Promise<BibliotecaDeAdicionais>;
  gravar(biblioteca: BibliotecaDeAdicionais): Promise<void>;
}

// ---------------------------------------------------------------- Imagens (logo e fotos)

export const TAMANHO_MAXIMO_IMAGEM = 5 * 1024 * 1024;
// MUDANÇA NO REGRA+: `export` (no gerador fica no mesmo arquivo de quem a usa).
export const TIPOS_DE_IMAGEM = { png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp' } as const;
export type ExtensaoImagem = keyof typeof TIPOS_DE_IMAGEM;

/** Tipo da imagem pelo conteúdo (assinatura do arquivo), não pelo nome: só PNG, JPG ou WEBP (seção 11). */
export function extensaoDaImagem(bytes: Uint8Array): ExtensaoImagem | null {
  const comeca = (assinatura: number[], deslocamento = 0) => assinatura.every((byte, i) => bytes[deslocamento + i] === byte);
  if (comeca([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return 'png';
  if (comeca([0xff, 0xd8, 0xff])) return 'jpg';
  if (comeca([0x52, 0x49, 0x46, 0x46]) && comeca([0x57, 0x45, 0x42, 0x50], 8)) return 'webp';
  return null;
}

export interface ImagemRepo {
  /** Grava e devolve o nome do arquivo. */
  salvar(bytes: Uint8Array, extensao: ExtensaoImagem): Promise<string>;
  obter(nome: string): Promise<{ bytes: Uint8Array; tipo: string } | null>;
}

// MUDANÇA NO REGRA+: `export` (no gerador fica no mesmo arquivo de quem a usa).
export const NOME_DE_IMAGEM = /^[0-9a-f-]{36}\.(png|jpg|webp)$/;

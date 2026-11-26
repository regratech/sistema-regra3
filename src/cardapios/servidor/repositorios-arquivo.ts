/**
 * Repositórios da API local (seção 10): arquivos em dados/ agora; tabelas do Supabase na integração.
 *
 * MUDANÇA NO REGRA+: a parte de `server/repositorios.ts` do gerador que usa node:fs, mais `server/arquivos.ts`
 * (`codigoDoErro`, `lerJson`, `gravarJson`). **Só para os testes**: nenhum código de tela importa este arquivo. Os
 * tipos, `ArquivoInvalido` e as conferências de nome vêm de `./repositorios`.
 */
import { randomUUID } from 'node:crypto';
import { access, mkdir, readdir, readFile, rename, rm, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { z } from 'zod';
import { BIBLIOTECA_VAZIA, bibliotecaDeFormatosSchema } from '@/cardapios/nucleo/formatos';
import { BIBLIOTECA_DE_ITENS_VAZIA, bibliotecaDeItensSchema } from '@/cardapios/nucleo/itens-proprios';
import { cardapioSchema, type Cardapio, type Catalogo } from '@/cardapios/nucleo/modelo';
import { PERFIL_DO_BUFFET_VAZIO, perfilDoBuffetSchema } from '@/cardapios/nucleo/meu-buffet';
import { BIBLIOTECA_DE_SERVICOS_VAZIA, bibliotecaDeServicosSchema } from '@/cardapios/nucleo/servicos-proprios';
import { BIBLIOTECA_DE_ADICIONAIS_INICIAL, bibliotecaDeAdicionaisSchema } from '@/cardapios/nucleo/adicionais';
import { BIBLIOTECA_DE_PALETAS_VAZIA, bibliotecaDePaletasSchema } from '@/cardapios/nucleo/paletas-salvas';
import { BIBLIOTECA_DE_PASTAS_VAZIA, bibliotecaDePastasSchema } from '@/cardapios/nucleo/pastas';
import { validar } from '@/cardapios/nucleo/validacao';
import { PARTES_DO_CATALOGO, validarCatalogo } from '@/cardapios/nucleo/validar-catalogo';
import {
  ArquivoInvalido,
  CHAVE_DA_LIXEIRA,
  HORA_NO_NOME,
  idValido,
  NOME_DE_IMAGEM,
  TIPOS_DE_IMAGEM,
  type AdicionaisRepo,
  type BuffetRepo,
  type CardapioNaLixeira,
  type CardapioRepo,
  type ExtensaoImagem,
  type FormatosRepo,
  type ImagemRepo,
  type ItensRepo,
  type PaletasRepo,
  type PastasRepo,
  type ServicosRepo,
} from './repositorios';

// ---------------------------------------------------------------- Arquivos JSON (de server/arquivos.ts)

export const codigoDoErro = (erro: unknown): string | undefined => (erro as NodeJS.ErrnoException | undefined)?.code;

/** Conteúdo JSON do arquivo, ou null quando ele não existe. */
export async function lerJson(caminho: string): Promise<unknown> {
  let texto: string;
  try {
    texto = await readFile(caminho, 'utf8');
  } catch (erro) {
    if (codigoDoErro(erro) === 'ENOENT') return null;
    throw erro;
  }
  try {
    return JSON.parse(texto);
  } catch {
    throw new ArquivoInvalido(`O arquivo ${path.basename(caminho)} não é um JSON válido`);
  }
}

/** Grava de forma atômica (seção 10): escreve num arquivo temporário da mesma pasta e depois renomeia. */
export async function gravarJson(caminho: string, dados: unknown): Promise<void> {
  await mkdir(path.dirname(caminho), { recursive: true });
  const temporario = `${caminho}.${randomUUID()}.tmp`;
  try {
    await writeFile(temporario, `${JSON.stringify(dados, null, 2)}\n`, 'utf8');
    await rename(temporario, caminho);
  } catch (erro) {
    await rm(temporario, { force: true });
    throw erro;
  }
}

// ---------------------------------------------------------------- Catálogo

/** Lê dados/catalogo/*.json (gerados por `npm run importar`) e valida tudo. */
export async function carregarCatalogo(pasta: string): Promise<Catalogo> {
  const dados: Record<string, unknown> = {};
  for (const parte of PARTES_DO_CATALOGO) {
    const conteudo = await lerJson(path.join(pasta, `${parte}.json`));
    if (conteudo === null) throw new Error(`Catálogo incompleto: falta ${parte}.json em ${pasta} (rode npm run importar)`);
    dados[parte] = conteudo;
  }
  return validarCatalogo(dados);
}

// ---------------------------------------------------------------- Cardápios

export function cardapiosEmArquivos(pasta: string, agora: () => string = () => new Date().toISOString()): CardapioRepo {
  const caminho = (id: string) => path.join(pasta, `${id}.json`);
  const lixeira = path.join(pasta, '.arquivados');
  const naLixeira = (chave: string) => path.join(lixeira, `${chave}.json`);
  const ler = async (nome: string, onde = pasta): Promise<Cardapio | null> => {
    const dados = await lerJson(path.join(onde, nome));
    if (dados === null) return null;
    const validado = validar(cardapioSchema, dados);
    if (!validado.ok) throw new ArquivoInvalido(`O cardápio ${nome} está inválido: ${validado.erro}`);
    return validado.dados;
  };
  return {
    async listar() {
      let nomes: string[] = [];
      try {
        nomes = await readdir(pasta);
      } catch (erro) {
        if (codigoDoErro(erro) !== 'ENOENT') throw erro;
      }
      const cardapios: Cardapio[] = [];
      const problemas: string[] = [];
      for (const nome of nomes.filter((n) => n.endsWith('.json')).sort()) {
        try {
          const cardapio = await ler(nome);
          if (cardapio) cardapios.push(cardapio);
        } catch (erro) {
          if (!(erro instanceof ArquivoInvalido)) throw erro;
          problemas.push(erro.message);
        }
      }
      return { cardapios, problemas };
    },
    async obter(id) {
      return idValido(id) ? ler(`${id}.json`) : null;
    },
    async gravar(cardapio) {
      if (!idValido(cardapio.id)) throw new Error(`id de cardápio inválido: ${cardapio.id}`);
      await gravarJson(caminho(cardapio.id), cardapio);
    },
    async arquivar(id) {
      if (!idValido(id)) return false;
      const destino = lixeira;
      await mkdir(destino, { recursive: true });
      try {
        await rename(caminho(id), path.join(destino, `${id}-${agora().replace(/[:.]/g, '-')}.json`));
        return true;
      } catch (erro) {
        if (codigoDoErro(erro) === 'ENOENT') return false;
        throw erro;
      }
    },
    async listarLixeira() {
      let nomes: string[] = [];
      try {
        nomes = await readdir(lixeira);
      } catch (erro) {
        if (codigoDoErro(erro) !== 'ENOENT') throw erro;
      }
      const guardados: CardapioNaLixeira[] = [];
      for (const nome of nomes.filter((n) => n.endsWith('.json')).sort()) {
        const chave = nome.slice(0, -'.json'.length);
        if (!CHAVE_DA_LIXEIRA.test(chave)) continue;
        try {
          const cardapio = await ler(nome, lixeira);
          if (!cardapio) continue;
          const hora = HORA_NO_NOME.exec(chave);
          guardados.push({ chave, apagadoEm: hora ? `${hora[1]}T${hora[2]}:${hora[3]}:${hora[4]}.${hora[5]}Z` : null, cardapio });
        } catch (erro) {
          if (!(erro instanceof ArquivoInvalido)) throw erro;
        }
      }
      return guardados;
    },
    async restaurar(chave) {
      if (!CHAVE_DA_LIXEIRA.test(chave)) return 'naoExiste';
      let cardapio: Cardapio | null;
      try {
        cardapio = await ler(`${chave}.json`, lixeira);
      } catch (erro) {
        if (erro instanceof ArquivoInvalido) return 'naoExiste';
        throw erro;
      }
      if (!cardapio || !idValido(cardapio.id)) return 'naoExiste';
      try {
        await access(caminho(cardapio.id));
        return 'jaExiste';
      } catch (erro) {
        if (codigoDoErro(erro) !== 'ENOENT') throw erro;
      }
      await rename(naLixeira(chave), caminho(cardapio.id));
      return 'ok';
    },
    async apagarDeVez(chave) {
      if (!CHAVE_DA_LIXEIRA.test(chave)) return false;
      try {
        await unlink(naLixeira(chave));
        return true;
      } catch (erro) {
        if (codigoDoErro(erro) === 'ENOENT') return false;
        throw erro;
      }
    },
  };
}

// ---------------------------------------------------------------- Bibliotecas da equipe (formatos próprios, itens e pastas)

/** Biblioteca guardada num arquivo JSON: sem arquivo, a vazia; arquivo quebrado ou fora do esquema aponta o motivo. */
function bibliotecaEmArquivo<T extends z.ZodTypeAny>(arquivo: string, esquema: T, vazia: z.output<T>) {
  const invalido = (motivo: string) => new ArquivoInvalido(`O arquivo ${path.basename(arquivo)} está inválido: ${motivo}`);
  return {
    async obter(): Promise<z.output<T>> {
      let dados: unknown;
      try {
        dados = await lerJson(arquivo);
      } catch (erro) {
        if (erro instanceof ArquivoInvalido) throw erro;
        throw invalido((erro as Error).message);
      }
      if (dados === null) return structuredClone(vazia);
      const validado = validar(esquema, dados);
      if (!validado.ok) throw invalido(validado.erro);
      return validado.dados;
    },
    async gravar(biblioteca: z.output<T>) {
      await gravarJson(arquivo, biblioteca);
    },
  };
}

export const formatosEmArquivo = (arquivo: string): FormatosRepo => bibliotecaEmArquivo(arquivo, bibliotecaDeFormatosSchema, BIBLIOTECA_VAZIA);

export const itensEmArquivo = (arquivo: string): ItensRepo => bibliotecaEmArquivo(arquivo, bibliotecaDeItensSchema, BIBLIOTECA_DE_ITENS_VAZIA);

export const pastasEmArquivo = (arquivo: string): PastasRepo => bibliotecaEmArquivo(arquivo, bibliotecaDePastasSchema, BIBLIOTECA_DE_PASTAS_VAZIA);

export const paletasEmArquivo = (arquivo: string): PaletasRepo => bibliotecaEmArquivo(arquivo, bibliotecaDePaletasSchema, BIBLIOTECA_DE_PALETAS_VAZIA);

export const buffetEmArquivo = (arquivo: string): BuffetRepo => bibliotecaEmArquivo(arquivo, perfilDoBuffetSchema, PERFIL_DO_BUFFET_VAZIO);

export const servicosEmArquivo = (arquivo: string): ServicosRepo => bibliotecaEmArquivo(arquivo, bibliotecaDeServicosSchema, BIBLIOTECA_DE_SERVICOS_VAZIA);

export const adicionaisEmArquivo = (arquivo: string): AdicionaisRepo => bibliotecaEmArquivo(arquivo, bibliotecaDeAdicionaisSchema, BIBLIOTECA_DE_ADICIONAIS_INICIAL);

// ---------------------------------------------------------------- Imagens (logo e fotos)

export function imagensEmArquivos(pasta: string, novoId: () => string = randomUUID): ImagemRepo {
  return {
    async salvar(bytes, extensao) {
      await mkdir(pasta, { recursive: true });
      const nome = `${novoId()}.${extensao}`;
      await writeFile(path.join(pasta, nome), bytes);
      return nome;
    },
    async obter(nome) {
      const partes = NOME_DE_IMAGEM.exec(nome);
      if (!partes) return null;
      try {
        return { bytes: new Uint8Array(await readFile(path.join(pasta, nome))), tipo: TIPOS_DE_IMAGEM[partes[1] as ExtensaoImagem] };
      } catch (erro) {
        if (codigoDoErro(erro) === 'ENOENT') return null;
        throw erro;
      }
    },
  };
}

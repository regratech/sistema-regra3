/**
 * Formatos próprios da equipe (design dos formatos próprios, 21/09/2026): a biblioteca guardada em
 * dados/formatos.json, o formato como tipo do Módulo 4 e os nomes trocados dos formatos da Regra 3.
 */
import { z } from 'zod';
import type { IndiceCatalogo } from './catalogo';
import { formatoProprioSchema, type Cardapio, type FormatoProprio, type ParteDoFormato, type TipoCardapio } from './modelo';

/** Biblioteca de formatos: os formatos próprios e os nomes trocados dos formatos da Regra 3 (id do tipo → nome). */
export const bibliotecaDeFormatosSchema = z.object({
  formatos: z.array(formatoProprioSchema),
  nomes: z.record(z.string(), z.string().min(1)),
});
export type BibliotecaDeFormatos = z.infer<typeof bibliotecaDeFormatosSchema>;

/** Biblioteca de quem ainda não criou nem renomeou nenhum formato. */
export const BIBLIOTECA_VAZIA: BibliotecaDeFormatos = { formatos: [], nomes: {} };

/** A parte como aparece no cartão, igual aos tipos: "2 entradas"; sem número, só o nome. */
export const rotuloDaParte = (parte: Pick<ParteDoFormato, 'nome' | 'quantidade'>): string =>
  parte.quantidade === null ? parte.nome : `${parte.quantidade} ${parte.nome.toLocaleLowerCase('pt-BR')}`;

/** A parte é um título principal (só o nome): as categorias dela entram na Estrutura. */
export const parteEhTitulo = (parte: Pick<ParteDoFormato, 'blocosIds'>): boolean => parte.blocosIds.length === 0;

/** Os títulos principais do formato, na ordem dele. */
export const titulosDoFormato = (formato: FormatoProprio | null): ParteDoFormato[] => (formato?.partes ?? []).filter(parteEhTitulo);

/**
 * O formato próprio como um tipo do Módulo 4: cada parte com categorias vira um grupo (o nome da parte é o título na
 * Estrutura). Os títulos principais não são grupos: viram os títulos da Estrutura.
 */
export function formatoComoTipo(formato: FormatoProprio): TipoCardapio {
  return {
    id: formato.id,
    servicoId: formato.servicoId,
    nome: formato.nome,
    grupos: formato.partes.filter((parte) => !parteEhTitulo(parte)).map((parte) => ({
      id: parte.id,
      rotulo: parte.nome,
      quantidade: parte.quantidade,
      fontes: parte.blocosIds.map((blocoId) => ({ tipo: 'bloco' as const, blocoId })),
      faltantes: [],
    })),
    origem: { arquivo: 'formatos.json', nota: 'formato próprio da equipe' },
  };
}

/**
 * Tipo do cardápio: a cópia do formato próprio, quando há; senão, o tipo da Regra 3 pelo id. No fluxo de 30/09/2026,
 * cada serviço do modelo tem o formato dele: as partes de todos entram como grupos do mesmo tipo.
 */
export function tipoDoCardapio(cardapio: Cardapio, indice: IndiceCatalogo): TipoCardapio | null {
  const unico = cardapio.formatoProprio ? formatoComoTipo(cardapio.formatoProprio) : cardapio.tipoId ? (indice.tipos.get(cardapio.tipoId) ?? null) : null;
  const dosServicos = cardapio.servicos.flatMap((servico) => servico.grupos);
  if (dosServicos.length === 0) return unico;
  return {
    id: unico?.id ?? 'servicos',
    servicoId: unico?.servicoId ?? 'servicos',
    nome: unico?.nome ?? 'Formatos dos serviços',
    grupos: [...(unico?.grupos ?? []), ...dosServicos] as TipoCardapio['grupos'],
    origem: unico?.origem ?? { arquivo: 'cardapio', nota: 'formatos dos serviços do modelo' },
  };
}

/**
 * Os títulos principais que ficam na Estrutura mesmo sem partes, na ordem: os serviços do modelo usados no cardápio
 * e os títulos do formato da equipe (o formato só de títulos, de 28/09/2026).
 */
export function titulosFixos(cardapio: Cardapio): { id: string; nome: string }[] {
  return [...cardapio.servicos.map((servico) => ({ id: servico.id, nome: servico.nome })), ...titulosDoFormato(cardapio.formatoProprio)];
}

/** Índice com os nomes trocados dos formatos da Regra 3 (cartões, lista e avisos mostram o nome novo). */
export function indiceComNomes(indice: IndiceCatalogo, nomes: Readonly<Record<string, string>>): IndiceCatalogo {
  const trocados = Object.entries(nomes).filter(([id]) => indice.tipos.has(id));
  if (trocados.length === 0) return indice;
  const tipos = new Map(indice.tipos);
  for (const [id, nome] of trocados) {
    const tipo = tipos.get(id);
    if (tipo) tipos.set(id, { ...tipo, nome });
  }
  return { ...indice, tipos };
}

/**
 * Problemas de um formato contra a base: o serviço existe; os blocos existem; partes sem repetição. A família pode
 * ainda não ter produtos na base (pedido de 02/10/2026): as partes do formato seu escolhem categorias de toda a base.
 */
export function conferirFormato(formato: FormatoProprio, indice: IndiceCatalogo): string[] {
  const problemas: string[] = [];
  if (!indice.servicos.has(formato.servicoId)) problemas.push(`${formato.nome}: serviço não encontrado`);
  const vistas = new Set<string>();
  for (const parte of formato.partes) {
    if (vistas.has(parte.id)) problemas.push(`${formato.nome}: parte ${parte.id} repetida`);
    vistas.add(parte.id);
    for (const blocoId of parte.blocosIds) {
      if (!indice.blocos.has(blocoId)) problemas.push(`${formato.nome}: bloco ${blocoId} não encontrado na base`);
    }
  }
  return problemas;
}

/** Problemas da biblioteca inteira: cada formato, ids de formato sem repetição e nomes trocados só de formatos da base. */
export function conferirBiblioteca(biblioteca: BibliotecaDeFormatos, indice: IndiceCatalogo): string[] {
  const problemas: string[] = [];
  const vistos = new Set<string>();
  for (const formato of biblioteca.formatos) {
    if (vistos.has(formato.id)) {
      problemas.push(`formato ${formato.id} repetido`);
      continue;
    }
    vistos.add(formato.id);
    problemas.push(...conferirFormato(formato, indice));
  }
  for (const id of Object.keys(biblioteca.nomes)) {
    if (!indice.tipos.has(id)) problemas.push(`nome trocado de um formato que não existe na base: ${id}`);
  }
  return problemas;
}

/** Duas versões do mesmo formato com as mesmas partes (o nome não conta: ele vem sempre da biblioteca). */
export const mesmasPartes = (a: FormatoProprio, b: FormatoProprio): boolean => JSON.stringify(a.partes) === JSON.stringify(b.partes);

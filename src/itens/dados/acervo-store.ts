// Acesso ao banco do acervo de materiais (tabela cad_acervo) e às fotos (bucket privado acervo-fotos).
//
// O RLS faz o recorte: o buffet lê a biblioteca da Regra 3 e os próprios materiais;
// só o admin escreve na biblioteca. `empresaId` null = biblioteca.
import { db, supabase } from '@/integrations/supabase/client';
import type { DadosDoAcervo, ItemDeAcervo } from '@/itens/dominio/acervo';

/* eslint-disable @typescript-eslint/no-explicit-any */
// As tabelas cad_* não estão nos tipos gerados; o cast fica contido neste arquivo.
const t = (nome: string) => db().from(nome) as any;

export const BUCKET_ACERVO = 'acervo-fotos';

/** Validade dos links assinados das fotos: 2 horas. */
const VALIDADE_DO_LINK = 60 * 60 * 2;

const numeroOuNulo = (v: unknown): number | null => (v == null ? null : Number(v));

/** Linha do banco para o material do app: numeric chega como texto, null continua null. */
export function acervoDoBanco(linha: Record<string, unknown>): ItemDeAcervo {
  return {
    ...(linha as unknown as ItemDeAcervo),
    preco_compra: numeroOuNulo(linha.preco_compra),
    fator_locacao_pct: Number(linha.fator_locacao_pct),
    diametro_cm: numeroOuNulo(linha.diametro_cm),
    volume_l: numeroOuNulo(linha.volume_l),
  };
}

/** Os materiais de UM dono: o buffet (`empresaId`) ou a biblioteca (`null`). */
export async function listarAcervo(empresaId: string | null): Promise<ItemDeAcervo[]> {
  const PAGINA = 1000;
  const todos: ItemDeAcervo[] = [];
  for (let de = 0; ; de += PAGINA) {
    const base = t('cad_acervo').select('*');
    const q = empresaId ? base.eq('empresa_id', empresaId) : base.is('empresa_id', null);
    // O desempate por id mantém a ordem estável entre as páginas.
    const { data, error } = await q.order('nome').order('id').range(de, de + PAGINA - 1);
    if (error) throw error;
    const linhas = (data ?? []) as Record<string, unknown>[];
    linhas.forEach((l) => todos.push(acervoDoBanco(l)));
    if (linhas.length < PAGINA) return todos;
  }
}

/** Grava o material. Versão, origem e datas são do banco: nunca seguem daqui. */
export async function salvarAcervo(d: DadosDoAcervo): Promise<ItemDeAcervo> {
  const { id, ...campos } = d;
  const q = id
    ? t('cad_acervo').update(campos).eq('id', id)
    : t('cad_acervo').insert(campos);
  const { data, error } = await q.select().single();
  if (error) {
    // Update sem linha (id inexistente ou recusado pela RLS): o .single() devolve PGRST116.
    if ((error as { code?: string }).code === 'PGRST116') throw new Error('Material não encontrado ou sem permissão.'); // TEXTO NOVO
    throw error;
  }
  return acervoDoBanco(data);
}

/** Pasta do dono no bucket: o id do buffet, ou `regra3` para a biblioteca. */
export function pastaDoDono(empresaId: string | null): string {
  return empresaId ?? 'regra3';
}

/** A foto está na pasta do dono do material? Só essa o dono pode apagar (a cópia da biblioteca aponta para `regra3/`). */
export function fotoEhDoDono(empresaId: string | null, caminho: string): boolean {
  return caminho.startsWith(`${pastaDoDono(empresaId)}/`);
}

const EXTENSAO_POR_TIPO: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };

/** Envia a foto para a pasta do dono e devolve o caminho `<pasta>/<uuid>.<ext>`. O tamanho é conferido na tela. */
export async function enviarFoto(empresaId: string | null, arquivo: File): Promise<string> {
  const ext = EXTENSAO_POR_TIPO[arquivo.type];
  if (!ext) throw new Error('Envie uma foto em JPG, PNG ou WEBP.'); // TEXTO NOVO
  const caminho = `${pastaDoDono(empresaId)}/${crypto.randomUUID()}.${ext}`;
  const { error } = await supabase.storage.from(BUCKET_ACERVO).upload(caminho, arquivo, { contentType: arquivo.type, upsert: false });
  if (error) throw error;
  return caminho;
}

export async function removerFoto(caminho: string): Promise<void> {
  const { error } = await supabase.storage.from(BUCKET_ACERVO).remove([caminho]);
  if (error) throw error;
}

/** Links assinados (o bucket é privado), por caminho. */
export async function urlsDasFotos(caminhos: string[]): Promise<Map<string, string>> {
  const mapa = new Map<string, string>();
  const unicos = [...new Set(caminhos.filter(Boolean))];
  if (unicos.length === 0) return mapa;
  const { data, error } = await supabase.storage.from(BUCKET_ACERVO).createSignedUrls(unicos, VALIDADE_DO_LINK);
  if (error) throw error;
  (data ?? []).forEach((d) => { if (d.path && d.signedUrl) mapa.set(d.path, d.signedUrl); });
  return mapa;
}

/**
 * Apaga o material e, depois, a foto dele. O RLS não dá erro quando não deixa apagar: só não apaga nada. Por isso
 * pede a linha de volta e, sem ela, lança (e a foto fica). Só apaga foto da pasta do dono: a cópia de um material
 * da biblioteca pode apontar para `regra3/`, que não é dele. Se a foto não sair depois de a linha ter saído, a
 * exclusão vale (a linha já foi); o arquivo órfão só é avisado no console.
 */
export async function excluirAcervo(item: Pick<ItemDeAcervo, 'id' | 'foto_caminho' | 'empresa_id'>): Promise<void> {
  const { data, error } = await t('cad_acervo').delete().eq('id', item.id).select('id');
  if (error) throw error;
  if (!Array.isArray(data) || data.length === 0) throw new Error('Material não encontrado ou sem permissão.'); // TEXTO NOVO
  if (item.foto_caminho && fotoEhDoDono(item.empresa_id, item.foto_caminho)) {
    try {
      await removerFoto(item.foto_caminho);
    } catch (e) {
      console.warn(`O material foi excluído, mas a foto não saiu do armazenamento (${item.foto_caminho}):`, e); // TEXTO NOVO
    }
  }
}

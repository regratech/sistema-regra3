// Copiar da biblioteca da Regra 3, trazer a mudança e manter o meu (RPCs cad_*) + cópia das fotos no Storage.
//
// O banco faz o trabalho dos dados; o navegador só copia o ARQUIVO da foto (Storage não é transacional) e
// depois grava o caminho novo. Foto que não copia nunca desfaz o que o banco já gravou: vira aviso.
import { db, supabase } from '@/integrations/supabase/client';
import { nomeDaFotoCopiada, type TipoDaBiblioteca } from '@/itens/dominio/biblioteca';
import { BUCKET_ACERVO, fotoEhDoDono, removerFoto } from './acervo-store';

export interface SelecaoDaBiblioteca { itens: string[]; fichas: string[]; acervo: string[] }
export interface ResultadoDaCopia { copiados: number; ja_tinha: number; junto: number; fotosQueFalharam: number }

interface FotoParaCopiar { id: string; foto_da_biblioteca: string | null }

/** Erro do Supabase não é `Error`: leva a mensagem do banco para um `Error` de verdade. */
function comoErro(e: { message?: string }): Error {
  return new Error(e.message ?? 'Não foi possível concluir.'); // TEXTO NOVO
}

async function chamar<T>(nome: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await db().rpc(nome, args);
  if (error) throw comoErro(error as { message?: string });
  return data as T;
}

/** O destino da cópia já existe (copiou duas vezes)? Conta como sucesso. */
function jaExiste(e: { message?: string; statusCode?: string | number }): boolean {
  return String(e.statusCode) === '409' || /already exists|duplicate/i.test(e.message ?? '');
}

/**
 * Copia o arquivo da foto da biblioteca para a pasta do buffet e grava o caminho no material.
 * Devolve o caminho novo, ou null se qualquer passo falhar (nunca lança).
 */
async function copiarFoto(empresaId: string, materialId: string, fotoDaBiblioteca: string): Promise<string | null> {
  const destino = nomeDaFotoCopiada(fotoDaBiblioteca, empresaId);
  try {
    const { error } = await supabase.storage.from(BUCKET_ACERVO).copy(fotoDaBiblioteca, destino);
    if (error && !jaExiste(error as { message?: string; statusCode?: string })) throw error;
    await chamar('cad_usar_foto_copiada', { p_id: materialId, p_caminho: destino });
    return destino;
  } catch (e) {
    console.warn(`A foto não foi copiada para o material ${materialId}:`, e); // TEXTO NOVO
    return null;
  }
}

/** Copia o que o buffet escolheu e, depois, as fotos dos materiais copiados. */
export async function copiarDaBiblioteca(empresaId: string, sel: SelecaoDaBiblioteca): Promise<ResultadoDaCopia> {
  const r = await chamar<{ copiados: number; ja_tinha: number; junto: number; acervo?: FotoParaCopiar[] }>(
    'cad_copiar_da_biblioteca',
    { p_itens: sel.itens, p_fichas: sel.fichas, p_acervo: sel.acervo },
  );
  let fotosQueFalharam = 0;
  for (const m of r.acervo ?? []) {
    if (!m.foto_da_biblioteca) continue;
    if (!(await copiarFoto(empresaId, m.id, m.foto_da_biblioteca))) fotosQueFalharam++;
  }
  return { copiados: r.copiados, ja_tinha: r.ja_tinha, junto: r.junto, fotosQueFalharam };
}

/**
 * Traz a mudança da Regra 3 para a cópia do buffet. No acervo, a foto nova é copiada depois de o banco
 * gravar a versão; se ela não vier, `fotoFalhou` avisa a tela (a mudança já valeu). A foto antiga só sai
 * depois de a nova estar gravada, e só se for da pasta do buffet.
 */
export async function trazerMudanca(
  empresaId: string, tipo: TipoDaBiblioteca, id: string, usarCusto = false,
): Promise<{ fotoFalhou: boolean }> {
  const r = await chamar<{ foto_da_biblioteca?: string | null; foto_antiga?: string | null } | null>(
    'cad_trazer_mudanca',
    { p_tipo: tipo, p_id: id, p_usar_custo: usarCusto },
  );
  const nova = r?.foto_da_biblioteca ?? null;
  const antiga = r?.foto_antiga ?? null;

  if (nova) {
    const destino = await copiarFoto(empresaId, id, nova);
    if (!destino) return { fotoFalhou: true };
    if (antiga && antiga !== destino) await removerFotoAntiga(empresaId, antiga);
  } else if (antiga) {
    // A Regra 3 tirou a foto: o banco já limpou o caminho; só falta o arquivo.
    await removerFotoAntiga(empresaId, antiga);
  }
  return { fotoFalhou: false };
}

async function removerFotoAntiga(empresaId: string, caminho: string): Promise<void> {
  if (!fotoEhDoDono(empresaId, caminho)) return;
  try {
    await removerFoto(caminho);
  } catch (e) {
    console.warn(`A foto antiga não saiu do armazenamento (${caminho}):`, e); // TEXTO NOVO
  }
}

/** "Manter o meu": para de avisar daquela versão. Devolve quantos registros mudaram. */
export async function manterOMeu(tipo: TipoDaBiblioteca, ids: string[]): Promise<number> {
  return Number(await chamar<number>('cad_manter_o_meu', { p_tipo: tipo, p_ids: ids }));
}

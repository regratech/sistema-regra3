import type { TipoDeImportacao } from '@/encomendas/dominio/importacao';
import type { LeituraDaPlanilha } from '@/encomendas/lib/planilha-de-importacao';

// As regras pequenas da janela "Importar planilha": as constantes e os dois ajudantes de arquivo de adm/importar-planilha.tsx.

export const NOME_DO_TIPO: Record<TipoDeImportacao, string> = { insumos: 'Insumos', estoque: 'Estoque', receitas: 'Receitas', produtos: 'Produtos' };

/** Quantas linhas cada grupo da prévia mostra de cada vez (a planilha de insumos tem quase duas mil). */
export const LINHAS_POR_VEZ = 50;

/** Lê os bytes do arquivo escolhido. */
export function lerBytes(arquivo: Blob): Promise<Uint8Array> {
  return new Promise((resolver, recusar) => {
    const leitor = new FileReader();
    leitor.onload = () => resolver(new Uint8Array(leitor.result as ArrayBuffer));
    leitor.onerror = () => recusar(new Error('Não foi possível ler o arquivo.'));
    leitor.readAsArrayBuffer(arquivo);
  });
}

/** Entrega um arquivo para a pessoa salvar. */
export function baixar(conteudo: BlobPart, nome: string, tipo: string) {
  const url = URL.createObjectURL(new Blob([conteudo], { type: tipo }));
  const link = document.createElement('a');
  link.href = url;
  link.download = nome;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** O que a leitura de um arquivo devolve: o nome, o código do arquivo (a chave das linhas do estoque) e as abas. */
export interface Leitura {
  nome: string;
  codigo: string;
  abas: LeituraDaPlanilha;
}

import { ErroDasEncomendas } from '@/encomendas/dados/api';
import { MENSAGEM_ENVIO_FALHOU } from '@/encomendas/dados/repositorio';
import { mensagemDaRegra } from '../producao/regras-da-producao';

// As regras e os textos das telas de Embalagens que não são componentes (os de adm/embalagens.tsx e
// adm/formulario-embalagem.tsx da origem).

/** Mensagem em português para quando o salvamento da embalagem falha: a do envio da imagem, a da regra recusada ou o aviso geral. */
export function mensagemDoErro(erro: unknown): string {
  // a subida da imagem que falhou (rede fora, 5xx): o texto do envio, não o aviso geral
  if (erro instanceof ErroDasEncomendas && erro.message === MENSAGEM_ENVIO_FALHOU) return MENSAGEM_ENVIO_FALHOU;
  return mensagemDaRegra(erro, 'Não foi possível salvar a embalagem.');
}

/** "12" ou "12,50" viram número; vazio, texto ou negativo viram `null`. */
export function lerCusto(texto: string): number | null {
  const t = texto.trim().replace(',', '.');
  if (!/^\d+(\.\d+)?$/.test(t)) return null;
  return Number(t);
}

/** O nome sem acento e em minúsculas, para a busca. */
export function semAcento(texto: string): string {
  return texto.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

/** O começo do id de uma embalagem nova: o nome sem acento, em minúsculas, com hífens. */
export function slug(nome: string): string {
  return semAcento(nome)
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/** Lê um arquivo escolhido pelo usuário como dataURL. */
export function lerComoDataUrl(arquivo: Blob): Promise<string> {
  return new Promise((resolver, recusar) => {
    const leitor = new FileReader();
    leitor.onload = () => resolver(String(leitor.result));
    leitor.onerror = () => recusar(new Error('Não foi possível ler o arquivo.'));
    leitor.readAsDataURL(arquivo);
  });
}

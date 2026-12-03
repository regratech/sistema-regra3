import { usePapelNasEncomendas } from '@/encomendas/dados/repositorio';

/** O id da parte na página ("Endereço de retirada" → "parte-endereco-de-retirada"). */
export const ancoraDaSecao = (titulo: string) =>
  'parte-' +
  titulo
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

/**
 * Esta conta grava na loja? Só o ADM; a leitura e o papel ainda carregando, não. Para o que precisa sumir (Novo, Editar,
 * Excluir): os campos a `SecaoDeConfiguracao` já trava e o Salvar a `RodapeDaSecao` já esconde.
 */
export const usePodeGravar = (): boolean => usePapelNasEncomendas() === 'adm';

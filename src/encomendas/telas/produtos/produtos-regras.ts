import { apareceNaLoja, type Produto } from '@/encomendas/dominio/produtos';

// As regras e os textos da lista de Produtos que não são componentes (adm/produtos.tsx e adm/produtos-festasalva.tsx
// da origem).

export { semAcento } from '../embalagens/embalagens-regras';

/** O id da loja Regra 3 (o buffet protegido do servidor). Na origem, `useEhORegra3` olhava o endereço da aba; no Regra+ a loja é a da entrada. */
export const ID_DA_LOJA_REGRA_3 = '00000000-0000-4000-8000-000000000001';

/** A loja da entrada é a do Regra 3? (Ali todos os produtos são "meus" e não há a aba "Produtos Festa salva".) */
export const ehLojaRegra3 = (lojaId: string | undefined): boolean => lojaId === ID_DA_LOJA_REGRA_3;

/** Os endereços do sistema de sempre, para as telas que ainda não vieram para o Regra+. */
export const ENDERECO_DOS_NOSSOS_MODELOS = 'https://menu.festasalva.com.br/adm/nossos-modelos';
export const ENDERECO_DA_IMPORTACAO_DE_PRODUTOS = 'https://menu.festasalva.com.br/adm/produtos';

export type AbaDosProdutos = 'na-vitrine' | 'meus-produtos' | 'do-regra3';

/** Os títulos das abas (os ícones ficam na tela). */
export const TITULOS_DAS_ABAS: Record<AbaDosProdutos, string> = {
  'na-vitrine': 'Na vitrine',
  'meus-produtos': 'Meus produtos',
  'do-regra3': 'Produtos Festa salva',
};

/** O produto está na aba? "Produtos Festa salva" são os copiados do Regra 3 (`origemNoRegra3`); no próprio Regra 3, todos são dele. */
export function estaNaAba(p: Produto, aba: AbaDosProdutos, ehRegra3: boolean): boolean {
  if (aba === 'na-vitrine') return apareceNaLoja(p);
  const doRegra3 = !ehRegra3 && !!p.origemNoRegra3;
  return aba === 'do-regra3' ? doRegra3 : !doRegra3;
}

/** A receita de um produto, na tela do sistema de sempre (Receitas ainda não veio para o Regra+): abre em outra aba. */
export const enderecoDaReceita = (receitaId: string): string => `https://menu.festasalva.com.br/adm/receitas/${encodeURIComponent(receitaId)}`;

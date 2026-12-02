import type { PreparoComCusto } from '@/encomendas/dominio/estoque';

/** De onde vem o custo em uso do preparo (os rótulos da origem, adm/preparos.tsx). */
export const ROTULO_DO_CUSTO: Record<NonNullable<PreparoComCusto['origemDoCusto']>, string> = {
  producao: 'Custo real (produções)',
  receita: 'Custo calculado',
  registrado: 'Custo registrado',
};

/** As janelas da tela: novo, editar, excluir e "ver tudo" (o preparo inteiro). */
export type JanelaAberta = { janela: 'novo' } | { janela: 'editar' | 'excluir' | 'ver'; id: string } | null;

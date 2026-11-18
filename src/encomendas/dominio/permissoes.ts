/**
 * O ponto único que diz quais áreas do sistema cada perfil acessa. O administrador abre todo o ADM; as contas da equipe
 * (etapa 2, cadastradas em Configurações › Acessos Da Equipe) têm o perfil `entregador` (só a tela própria de entregas, fora do ADM) ou `cozinha`
 * (só a tela própria da cozinha, `/cozinha`, também fora do ADM). Um perfil novo é um nome a mais em `PERFIS` e a sua lista em `AREAS_DO_PERFIL`. O menu lateral
 * e as rotas devem perguntar a `podeAcessar`.
 */
export const PERFIS = ['adm', 'entregador', 'cozinha'] as const;
export type Perfil = (typeof PERFIS)[number];

/** As áreas do ADM, com o começo do caminho de cada uma. */
export const AREAS = {
  pedidos: '/adm/pedidos',
  entregas: '/adm/entregas',
  /** Pedidos › Avaliações (12/11/2026): as avaliações dos clientes; responder e esconder. Só o administrador. */
  avaliacoes: '/adm/avaliacoes',
  producao: '/adm/producao',
  compras: '/adm/compras',
  /** Produção › Cozinha no ADM: as comandas da cozinha e a equipe. Só o administrador (a cozinha tem a tela própria). */
  cozinha: '/adm/cozinha',
  produtos: '/adm/produtos',
  receitas: '/adm/receitas',
  embalagens: '/adm/embalagens',
  insumos: '/adm/insumos',
  preparos: '/adm/preparos',
  /** Nossos modelos (09/11/2026): o catálogo do Regra 3 para copiar; só o administrador (no Regra 3 também). */
  'nossos-modelos': '/adm/nossos-modelos',
  relatorio: '/adm/relatorio',
  /**
   * Acessos Da Equipe: as contas de acesso dos departamentos (Cozinha e Entrega). Fica DENTRO de Configurações e só o
   * administrador abre. Vem antes de `configuracoes` para o caminho mais comprido ser reconhecido primeiro.
   */
  usuarios: '/adm/configuracoes/acessos',
  configuracoes: '/adm/configuracoes',
  /** A tela do entregador: fora do ADM, com acesso próprio; mostra só as entregas atribuídas a quem entrou. */
  'entregas-do-entregador': '/entregador',
  /** A tela da cozinha (14/10/2026): fora do ADM, com acesso próprio, como a do entregador; mostra as comandas. */
  'comandas-da-cozinha': '/cozinha',
} as const;
export type Area = keyof typeof AREAS;
const TODAS = Object.keys(AREAS) as Area[];
/** As áreas com estes nomes que já existem em `AREAS` (um nome ainda não cadastrado não abre nada). */
const areas = (...nomes: string[]) => TODAS.filter((a) => nomes.includes(a));

export const AREAS_DO_PERFIL: Record<Perfil, readonly Area[]> = {
  // o administrador abre todo o ADM; as telas próprias do entregador e da cozinha são das contas da equipe (o
  // administrador vê as mesmas comandas em Produção › Cozinha)
  adm: TODAS.filter((a) => a !== 'entregas-do-entregador' && a !== 'comandas-da-cozinha'),
  entregador: areas('entregas-do-entregador'),
  // a conta da cozinha só abre a tela própria dela, fora do ADM (sem cliente além do primeiro nome, preço nem custo)
  cozinha: areas('comandas-da-cozinha'),
};

export const ehPerfil = (p: unknown): p is Perfil => typeof p === 'string' && (PERFIS as readonly string[]).includes(p);

/** O perfil pode abrir a área? Perfil desconhecido não abre nada. */
export function podeAcessar(perfil: string, area: Area): boolean {
  return ehPerfil(perfil) && AREAS_DO_PERFIL[perfil].includes(area);
}

/** A área de um caminho do ADM ("/adm/insumos/importar" → 'insumos'); `null` quando o caminho não é de área nenhuma. */
export function areaDoCaminho(caminho: string): Area | null {
  const limpo = caminho.replace(/[?#].*$/, '').replace(/\/+$/, '');
  return TODAS.find((a) => limpo === AREAS[a] || limpo.startsWith(`${AREAS[a]}/`)) ?? null;
}

/** O perfil pode abrir este caminho? Caminho fora das áreas (ex.: redirecionamentos antigos) fica a cargo da rota. */
export function podeAbrirCaminho(perfil: string, caminho: string): boolean {
  const area = areaDoCaminho(caminho);
  return area !== null && podeAcessar(perfil, area);
}

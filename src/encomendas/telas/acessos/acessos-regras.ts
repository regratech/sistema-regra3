// Os endereços e os textos dos Acessos da equipe que não são componentes.

/** Onde ficam os acessos da equipe: dentro das Configurações da loja. */
export const CAMINHO_DOS_ACESSOS = '/encomendas/configuracoes/acessos';

/** A âncora da Entrega na página dos acessos: é onde fica o cadastro dos entregadores. */
export const ANCORA_DOS_ENTREGADORES = 'entregadores';

export const contagemDeAcessos = (n: number) => (n === 0 ? 'Nenhum acesso' : n === 1 ? '1 acesso' : `${n} acessos`);

import { NOME_DOS_MODELOS } from '@/encomendas/dominio/nome-dos-modelos';

// Título da tela a partir da rota. Serve às duas barras fixas do app: o TopBar
// (desktop) e a barra da marca (mobile) — assim o título aparece uma vez só,
// no cabeçalho, e nenhuma tela precisa repetir um <h1> no corpo.
// `nomeDoCardapio`: o nome do cardápio aberto, quando a tela o conhece (vale em /cardapios/:id e em /cardapios/propostas/:id).
export function getPageTitle(path: string, nomeDoCardapio?: string): string {
  return (
    path.startsWith('/eventos/novo') ? 'Novo evento' :
    path.startsWith('/eventos/') && path.endsWith('/editar') ? 'Editar evento' :
    path.startsWith('/eventos/') ? 'Evento' :
    path === '/eventos' ? 'Calendário' :
    path.startsWith('/proximas-acoes') ? 'Próximas ações' :
    path.startsWith('/operacoes-acoes') ? 'Próximas ações' :
    path.startsWith('/operacoes/') ? 'Operação' :
    path.startsWith('/operacoes') ? 'Operações' :
    path.startsWith('/editar-acoes-eventos') ? 'Editar ações de eventos' :
    // Comercial e Cadastros (o antigo CRM): o menu diz qual grupo, o título
    // diz QUAL tela está aberta.
    path.startsWith('/comercial/funil') ? 'Funil' :
    path.startsWith('/comercial/agenda') ? 'Agenda' :
    path.startsWith('/comercial/conversas') ? 'Conversas' :
    path.startsWith('/comercial') ? 'Comercial' :
    path.startsWith('/cadastros/clientes/') ? 'Cliente' :
    path.startsWith('/cadastros/clientes') ? 'Clientes' :
    path.startsWith('/cadastros/fornecedores') ? 'Fornecedores' :
    path.startsWith('/cadastros/parceiros') ? 'Parceiros' :
    path.startsWith('/cadastros/equipe') ? 'Equipe' :
    path.startsWith('/cadastros') ? 'Cadastros' :
    // Cadastro novo dos itens comprados (24/11/2026), ainda fora do menu.
    path === '/itens' ? 'Itens do buffet' : // TEXTO NOVO
    path.startsWith('/itens/alimentos') ? 'Alimentos' :
    path.startsWith('/itens/bebidas') ? 'Bebidas' :
    path.startsWith('/itens/suprimentos') ? 'Suprimentos' :
    // Uma ficha aberta: o nome dela vem no corpo, como título de segundo nível.
    /^\/itens\/fichas\/[^/]+/.test(path) ? 'Ficha técnica' :
    path.startsWith('/itens/fichas') ? 'Fichas técnicas' :
    path.startsWith('/itens/preparos') ? 'Preparos' :
    path.startsWith('/itens/acervo') ? 'Acervo de materiais' :
    path.startsWith('/itens/biblioteca') ? 'Biblioteca da Regra 3' :
    path.startsWith('/produtos/lista') ? 'Produtos' :
    path.startsWith('/produtos/receitas') ? 'Receitas' :
    path === '/produtos/precificacao/novo' ? 'Novo orçamento' :
    /^\/produtos\/precificacao\/[^/]+\/proposta/.test(path) ? 'Proposta para o cliente' :
    path.startsWith('/produtos/precificacao/') ? 'Orçamento' :
    path.startsWith('/produtos/precificacao') ? 'Precificação' :
    path.startsWith('/produtos') ? 'Produtos e preços' :
    /^\/encomendas\/pedidos\/[^/]+\/comanda\/?$/.test(path) ? 'Comanda' :
    /^\/encomendas\/pedidos\/[^/]+/.test(path) ? 'Pedido' :
    path.startsWith('/encomendas/pedidos') ? 'Pedidos' :
    path.startsWith('/encomendas/entregas') ? 'Entregas' :
    path.startsWith('/encomendas/avaliacoes') ? 'Avaliações' :
    path.startsWith('/encomendas/producao') ? 'Ordem de produção' :
    path.startsWith('/encomendas/compras') ? 'Lista de compras' :
    path.startsWith('/encomendas/cozinha') ? 'Cozinha' :
    path.startsWith('/encomendas/modelos') ? NOME_DOS_MODELOS :
    path.startsWith('/encomendas/caixa-de-entrada') ? 'Caixa de entrada' :
    path.startsWith('/encomendas/produtos') ? 'Produtos' :
    path.startsWith('/encomendas/embalagens') ? 'Embalagens' :
    path === '/encomendas/receitas/nova' ? 'Nova receita' :
    /^\/encomendas\/receitas\/[^/]+\/editar/.test(path) ? 'Editar receita' :
    path.startsWith('/encomendas/receitas') ? 'Receitas' :
    path.startsWith('/encomendas/insumos') ? 'Insumos' :
    path.startsWith('/encomendas/preparos') ? 'Preparos prontos' :
    path.startsWith('/encomendas/relatorio') ? 'Relatório' :
    path.startsWith('/encomendas/configuracoes/acessos') ? 'Acessos da equipe' :
    path.startsWith('/encomendas/configuracoes') ? 'Configurações da loja' : // TEXTO NOVO
    path.startsWith('/encomendas') ? 'Encomendas' :
    // Cardápios (parte 2): fora do menu por enquanto. O nome do cardápio aberto, se a tela o der, vale como título.
    path.startsWith('/cardapios/banco-de-itens') ? 'Banco de itens' :
    path.startsWith('/cardapios/meu-buffet') ? 'Meu buffet' :
    /^\/cardapios\/propostas\/[^/]+\/resumo\/?$/.test(path) ? 'Proposta' :
    path.startsWith('/cardapios/propostas/') ? (nomeDoCardapio || 'Proposta') :
    /^\/cardapios\/[^/]+\/imprimir\/?$/.test(path) ? 'Cardápio' :
    /^\/cardapios\/[^/]+/.test(path) ? (nomeDoCardapio || 'Cardápio') :
    path.startsWith('/cardapios') ? 'Cardápios' :
    // Módulo Financeiro: as três telas têm nome próprio no cabeçalho, como as
    // do CRM — o menu diz qual módulo, o título diz qual tela.
    path.startsWith('/financeiro/custos') ? 'Custos fixos' :
    path.startsWith('/financeiro/faturamento') ? 'Faturamento' :
    path.startsWith('/financeiro/painel') ? 'Painel financeiro' :
    path.startsWith('/financeiro') ? 'Financeiro' :
    path.startsWith('/nossas-solucoes') ? 'Nossas soluções' :
    path.startsWith('/meus-dados') ? 'Meus dados' :
    path.startsWith('/gerenciar-eventos') ? 'Editar ações de vendas' :
    path.startsWith('/configuracoes') ? 'Configurações' :
    // Mesma ideia do CRM: com as abas no menu, o título diz QUAL tela de
    // Configurações está aberta.
    path.startsWith('/admin/usuarios') ? 'Usuários' :
    path.startsWith('/admin/grupos') ? 'Grupos de acesso' :
    path.startsWith('/admin/clientes') ? 'Clientes' :
    // E-mails tem três subabas (Modelos, Comunicados e Enviados): o título é o
    // da tela, e a faixa de subabas diz qual delas está aberta.
    path.startsWith('/admin/emails') ? 'E-mails' :
    path.startsWith('/admin/encomendas') ? 'Encomendas' :
    path.startsWith('/admin/menu') ? 'Abas do menu' : // TEXTO NOVO
    // As telas de /admin/guru/* saíram com a aba Plataformas (decisão do dono
    // de 16/09/2026). O endereço antigo leva para Clientes antes de chegar
    // aqui, então não precisa de título próprio.
    path.startsWith('/admin') ? 'Configurações' :
    ''
  );
}

// Título da tela a partir da rota. Serve às duas barras fixas do app: o TopBar
// (desktop) e a barra da marca (mobile) — assim o título aparece uma vez só,
// no cabeçalho, e nenhuma tela precisa repetir um <h1> no corpo.
export function getPageTitle(path: string): string {
  return (
    path.startsWith('/eventos/novo') ? 'Novo Evento' :
    path.startsWith('/eventos/') && path.endsWith('/editar') ? 'Editar Evento' :
    path.startsWith('/eventos/') ? 'Evento' :
    path === '/eventos' ? 'Calendário' :
    path.startsWith('/proximas-acoes') ? 'Próximas Ações' :
    path.startsWith('/operacoes-acoes') ? 'Próximas Ações' :
    path.startsWith('/operacoes/') ? 'Operação' :
    path.startsWith('/operacoes') ? 'Operações' :
    path.startsWith('/editar-acoes-eventos') ? 'Editar ações de eventos' :
    // Com as abas do CRM no menu, o título passa a dizer QUAL tela do CRM está
    // aberta — antes a faixa de abas fazia esse papel dentro da página.
    path.startsWith('/crm/clientes/') ? 'Cliente' :
    path.startsWith('/crm/funil') ? 'Funil' :
    path.startsWith('/crm/clientes') ? 'Clientes' :
    path.startsWith('/crm/fornecedores') ? 'Fornecedores' :
    path.startsWith('/crm/parceiros') ? 'Parceiros' :
    path.startsWith('/crm') ? 'CRM' :
    // Módulo Financeiro: as três telas têm nome próprio no cabeçalho, como as
    // do CRM — o menu diz qual módulo, o título diz qual tela.
    path.startsWith('/financeiro/custos') ? 'Custos Fixos' :
    path.startsWith('/financeiro/faturamento') ? 'Faturamento' :
    path.startsWith('/financeiro/painel') ? 'Painel Financeiro' :
    path.startsWith('/financeiro') ? 'Financeiro' :
    path.startsWith('/nossas-solucoes') ? 'Nossas Soluções' :
    path.startsWith('/meus-dados') ? 'Meus Dados' :
    path.startsWith('/gerenciar-eventos') ? 'Editar ações de vendas' :
    path.startsWith('/configuracoes') ? 'Configurações' :
    path.startsWith('/admin') ? 'Configurações' :
    ''
  );
}

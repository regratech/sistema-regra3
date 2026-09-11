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
    // Mesma ideia do CRM: com as abas no menu, o título diz QUAL tela de
    // Configurações está aberta.
    path.startsWith('/admin/usuarios') ? 'Usuários' :
    path.startsWith('/admin/grupos') ? 'Grupos de acesso' :
    path.startsWith('/admin/clientes') ? 'Clientes' :
    path.startsWith('/admin/emails') ? 'Modelos de e-mail' :
    // "do Guru" no nome porque Clientes, Vendas e Produtos existem em mais de
    // um módulo — sem isso o cabeçalho não diz de qual lista se trata.
    path.startsWith('/admin/guru/produtos') ? 'Produtos do Guru' :
    path.startsWith('/admin/guru/clientes') ? 'Clientes do Guru' :
    path.startsWith('/admin/guru/vendas') ? 'Vendas do Guru' :
    path.startsWith('/admin/guru/eventos') ? 'Eventos do Guru' :
    path.startsWith('/admin/guru/pendencias') ? 'Pendências do Guru' :
    path.startsWith('/admin/guru') ? 'Guru' :
    path.startsWith('/admin') ? 'Configurações' :
    ''
  );
}

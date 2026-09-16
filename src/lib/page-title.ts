// Título da tela a partir da rota. Serve às duas barras fixas do app: o TopBar
// (desktop) e a barra da marca (mobile) — assim o título aparece uma vez só,
// no cabeçalho, e nenhuma tela precisa repetir um <h1> no corpo.
export function getPageTitle(path: string): string {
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
    // Estas telas mostram as DUAS plataformas de venda (Guru e Kirvano), então
    // o nome de nenhuma delas cabe no título: dizer "do Guru" numa lista que
    // traz venda do Kirvano é o cabeçalho mentindo. O complemento continua
    // existindo porque Clientes, Vendas e Produtos existem em mais de um
    // módulo, e sem ele o cabeçalho não diz de qual lista se trata.
    // A rota segue /admin/guru/... de propósito: mexer nela quebraria link
    // salvo e não muda nada para quem usa.
    path.startsWith('/admin/guru/produtos') ? 'Produtos das plataformas' :
    path.startsWith('/admin/guru/clientes') ? 'Clientes das plataformas' :
    path.startsWith('/admin/guru/vendas') ? 'Vendas das plataformas' :
    path.startsWith('/admin/guru/eventos') ? 'Eventos das plataformas' :
    path.startsWith('/admin/guru/pendencias') ? 'Pendências das plataformas' :
    path.startsWith('/admin/guru') ? 'Plataformas' :
    path.startsWith('/admin') ? 'Configurações' :
    ''
  );
}

// Endereços do antigo menu "CRM", que em 27/09/2026 virou dois grupos:
//
//   Comercial  · o processo de venda (Funil; depois Agenda, Cardápios e
//                orçamentos, Conversas e Números)
//   Cadastros  · quem aparece no sistema inteiro (Clientes, Fornecedores,
//                Parceiros e Equipe)
//
// As telas e a funcionalidade `crm` dos grupos de acesso continuam as mesmas;
// muda só o endereço. Favorito e link antigo (/crm/...) chegam aqui e seguem
// para o endereço novo.

/** O endereço novo de um endereço /crm/... (sem a busca, que segue à parte). */
export function enderecoNovoDoCrm(caminho: string): string {
  const resto = caminho.replace(/^\/crm\/?/, '').replace(/\/+$/, '');
  if (resto === '' || resto === 'funil' || resto.startsWith('funil/')) return '/comercial/funil';
  return `/cadastros/${resto}`;
}


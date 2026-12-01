// Documentos para imprimir: a aba mostra só o documento, sem o menu e o topo do app, que sairiam no PDF
// (a proposta do cliente, 16/10/2026, a comanda do pedido das Encomendas e, nos Cardápios, o cardápio em PDF e o resumo da proposta).
export const ROTA_DE_IMPRESSAO =
  /^(\/produtos\/precificacao\/[^/]+\/proposta\/imprimir|\/encomendas\/pedidos\/[^/]+\/comanda|\/cardapios\/[^/]+\/imprimir|\/cardapios\/propostas\/[^/]+\/resumo)\/?$/;

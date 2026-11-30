// Os endereços dos Cardápios no Regra+. MUDANÇA NO REGRA+: o gerador rodava na raiz (`/`, `/itens`, `/buffet`,
// `/propostas/:id`); aqui tudo mora sob `/cardapios`. Todo link copiado do gerador usa estes caminhos.
export const caminhos = {
  inicio: '/cardapios',
  cardapio: (id: string) => `/cardapios/${encodeURIComponent(id)}`,
  bancoDeItens: '/cardapios/banco-de-itens',
  meuBuffet: '/cardapios/meu-buffet',
  proposta: (id: string) => `/cardapios/propostas/${encodeURIComponent(id)}`,
  impressao: (id: string) => `/cardapios/${encodeURIComponent(id)}/imprimir`,
  resumo: (id: string) => `/cardapios/propostas/${encodeURIComponent(id)}/resumo`,
} as const;

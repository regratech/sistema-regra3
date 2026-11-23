/**
 * A biblioteca dos modelos (Modelos festa salva, 12/11/2026; desenho `biblioteca-modelos-analise.md`, decisões da dona):
 * o que a tela e o servidor dividem. A biblioteca é uma "loja escondida" só da plataforma; a Administração geral ›
 * Modelos festa salva mexe nela com as telas de sempre (Produtos, Receitas, Insumos, Embalagens) em "modo biblioteca".
 */

/**
 * Os únicos métodos dos repositórios que a rota da biblioteca aceita (o resto: 403). Nada de pedidos, clientes, equipe,
 * estoque, inventário, "Não uso", vitrine pública nem configuração gravada: só o catálogo dos modelos.
 */
export const METODOS_DA_BIBLIOTECA: readonly string[] = [
  'produtos.listar',
  'produtos.salvar',
  'produtos.criar',
  'produtos.midia',
  'receitas.listar',
  'receitas.salvar',
  'receitas.criar',
  'receitas.excluir',
  'insumos.listar',
  'insumos.salvar',
  'insumos.usos',
  'insumos.excluir',
  'insumos.definirAtivo',
  'embalagens.listar',
  'embalagens.salvar',
  'fornecedores.listar',
  'fornecedores.garantir',
  'preparos.listar',
  'preparos.salvar',
  'preparos.excluir',
  'preparos.definirAtivo',
  'precos.obter',
  'precos.definir',
  'categorias.listar',
  'categorias.criar',
  'categorias.renomear',
  'categorias.excluir',
  'categorias.mover',
  'categorias.icones',
  'categorias.definirIcone',
  'importacao.aplicarInsumos',
  'importacao.aplicarReceitas',
  'importacao.aplicarProdutos',
  // só para ler (as telas de Produtos e Receitas pedem a configuração; nada é gravado nela)
  'configuracao.obter',
];

/** O caminho da Administração geral › Modelos festa salva e de cada página dela. */
export const CAMINHO_DOS_MODELOS = '/adm/geral/modelos';
export type TipoDaBiblioteca = 'insumos' | 'produtos' | 'receitas' | 'embalagens' | 'eventos';
export const caminhoDaBiblioteca = (tipo: TipoDaBiblioteca) => `${CAMINHO_DOS_MODELOS}/${tipo}`;

/** TEXTOS PARA A DONA APROVAR (12/11/2026): as cinco linhas da lista de Modelos festa salva (13/11/2026: lista, não cartões; a frase do alto saiu a pedido da dona). */
export const CARTOES_DOS_MODELOS: readonly { tipo: TipoDaBiblioteca; nome: string; descricao: string; um: string; varios: string }[] = [
  { tipo: 'insumos', nome: 'Insumos', descricao: 'Ingredientes com a unidade, o preço e a quantidade da compra.', um: 'insumo', varios: 'insumos' },
  { tipo: 'produtos', nome: 'Produtos', descricao: 'O que as lojas podem copiar, publicado ou em rascunho.', um: 'produto', varios: 'produtos' },
  { tipo: 'receitas', nome: 'Receitas', descricao: 'As receitas dos produtos e as oferecidas às lojas.', um: 'receita', varios: 'receitas' },
  { tipo: 'embalagens', nome: 'Embalagens', descricao: 'Medidas, imagem, preço de referência e o link do fornecedor.', um: 'embalagem', varios: 'embalagens' },
  { tipo: 'eventos', nome: 'Eventos', descricao: 'Datas especiais com os produtos de cada uma.', um: 'evento', varios: 'eventos' },
];
// padrão-dos-textos: manter (o nome da página, como no menu)
export const VOLTAR_AOS_MODELOS = 'Voltar a Modelos festa salva';
/** A marca de cada produto da biblioteca (decisão 6.1 da dona): o campo de sempre (`disponibilidade`) com outro nome. */
export const PUBLICADO = 'Publicado para as lojas';
export const RASCUNHO = 'Rascunho';
export const SEM_RECEITA_NAO_APARECE = 'Sem receita: não aparece para as lojas.';
export const AVISO_DE_EXCLUIR_DA_BIBLIOTECA = 'Excluir da biblioteca? As lojas que já copiaram ficam com a cópia delas. Esta ação não pode ser desfeita.';

// ---------------------------------------------------------------------------------------------------------------------
// O link do fornecedor da embalagem (decisão 6.8 da dona): opcional, só http:// ou https://, aberto numa aba nova.

export const MENSAGEM_LINK_DO_FORNECEDOR = 'Use um link que comece com http:// ou https://.';

/** O link conferido (sem os espaços das pontas); vazio: `''`; qualquer outro tipo de endereço: `undefined` (recusa). */
export function linkDoFornecedorConferido(valor: unknown): string | undefined {
  if (valor === undefined || valor === null) return '';
  if (typeof valor !== 'string') return undefined;
  const texto = valor.trim();
  if (!texto) return '';
  if (texto.length > 2000 || /\s/.test(texto)) return undefined;
  try {
    const url = new URL(texto);
    return url.protocol === 'https:' || url.protocol === 'http:' ? texto : undefined;
  } catch {
    return undefined;
  }
}

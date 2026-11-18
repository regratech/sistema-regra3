/**
 * O título da aba do navegador (10/11/2026): o do buffet da tela (`AbaDoNavegador`) e, por cima, o aviso de pedido novo
 * ("(1) Novo pedido", `usar-aviso-de-pedido.ts`). Ao tirar o aviso, volta o título do buffet de agora (não o que a aba
 * tinha ao abrir); o título do buffet que muda durante o aviso só aparece quando o aviso sai.
 */
let tituloDoBuffet = typeof document !== 'undefined' ? document.title : '';
let aviso: string | null = null;

/** O título do buffet (o nome, ou o da plataforma). */
export function definirTituloDaAba(titulo: string) {
  tituloDoBuffet = titulo;
  if (aviso === null && document.title !== titulo) document.title = titulo;
}

/** Um aviso no lugar do título, até `tirarAvisoDoTitulo`. */
export function avisarNoTitulo(texto: string) {
  aviso = texto;
  document.title = texto;
}

/** Volta o título do buffet. */
export function tirarAvisoDoTitulo() {
  aviso = null;
  document.title = tituloDoBuffet;
}

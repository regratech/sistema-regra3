/**
 * Erro de regra com mensagem pronta para a tela (ex.: "E-mail ou senha incorretos.", "Saldo insuficiente."). O servidor
 * devolve a mensagem como está e o repositório remoto a recria com o mesmo tipo.
 */
export class ErroDeAcesso extends Error {}

/** Entrou certo, mas o acesso não tem cadastro no sistema: a página de entrar oferece criar a conta de cliente. */
export class ErroSemConta extends ErroDeAcesso {}

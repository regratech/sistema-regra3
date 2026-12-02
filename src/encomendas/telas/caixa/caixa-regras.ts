// As regras e os textos da Caixa de entrada que não são componentes (adm/caixa-de-entrada.tsx da origem, só a loja).

export const CAMINHO_DA_CAIXA = '/encomendas/caixa-de-entrada';

export type AbaDaCaixa = 'festa-salva' | 'meu-buffet';

export const NENHUMA_NOVIDADE = 'Nenhuma mensagem no momento.';
/** Na loja Regra 3, para quem é da plataforma (texto aprovado pela dona em 11/11/2026). */
export const AVISOS_NA_ADMINISTRACAO_GERAL = 'Os avisos para as lojas ficam na Administração geral.';
/** Os Avisos da Administração geral ainda são a tela do sistema de sempre (a parte 8 traz). */
export const ENDERECO_DOS_AVISOS = 'https://menu.festasalva.com.br/adm/geral/avisos';
/** O tipo do aviso "modelo atualizado" (o "Avisar as lojas" de Modelos festa salva). */
export const TIPO_DO_AVISO_DE_MODELO = 'modelo-atualizado';

/** Quantos anexos o aviso tem (na linha do aviso fechado). */
export const comAnexos = (n: number) => (n === 1 ? '1 anexo' : `${n} anexos`);
export const quando = (iso: string) => new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
export const naoLidasDe = (lista: readonly { lida: boolean }[]) => lista.filter((x) => !x.lida).length;

/** O visual das linhas das duas abas. */
export const ESTILO_DA_LINHA = {
  cartao: 'rounded-lg border border-border bg-card',
  linha: 'flex w-full items-start gap-3 rounded-lg px-4 py-3 text-left transition-colors hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
  ponto: 'mt-1.5 h-2 w-2 shrink-0 rounded-full',
  /** O que fica embaixo do título do aviso aberto. */
  aberto: 'px-4 pb-4 pl-9',
};

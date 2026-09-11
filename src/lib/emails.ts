// Os modelos de e-mail que o admin edita na tela.
//
// O HTML DE FÁBRICA são os arquivos em `supabase/emails/*.html`, versionados no
// git e carregados junto do bundle (`?raw`). O banco guarda só o que foi
// EDITADO: `html` vazio quer dizer "vale o de fábrica". Duas consequências que
// valem o desenho: o modelo original nunca se perde (dá para restaurar sempre),
// e não existem duas verdades sobre qual é o padrão.
//
// As variáveis usam a grafia do Supabase Auth (`{{ .ConfirmationURL }}`) porque
// o mesmo HTML precisa poder ser colado no painel do Supabase — é de lá que
// saem, hoje, os e-mails que o Auth manda.
import { cal } from '@/integrations/supabase/client';
import conviteDeFabrica from '../../supabase/emails/convite-boas-vindas.html?raw';
import recuperarDeFabrica from '../../supabase/emails/recuperar-senha.html?raw';

export interface ModeloDeEmail {
  chave: string;
  nome: string;
  descricao: string;
  assunto: string;
  /** Vazio = ainda não foi editado; vale o de fábrica. */
  html: string;
  atualizado_em: string;
}

/**
 * O HTML de fábrica de cada modelo.
 *
 * "ampliado" não tem arquivo próprio ainda: nasce do convite, que já tem a
 * marca e a estrutura certas, para o admin editar em cima em vez de começar de
 * uma tela em branco.
 */
export const HTML_DE_FABRICA: Record<string, string> = {
  convite: conviteDeFabrica,
  recuperar: recuperarDeFabrica,
  ampliado: conviteDeFabrica,
};

/** As variáveis que o modelo pode usar, e um exemplo para a pré-visualização. */
export const VARIAVEIS: Array<{ token: string; descricao: string; exemplo: string }> = [
  {
    token: '{{ .ConfirmationURL }}',
    descricao: 'O link seguro. Credencial de uso único — nunca mande para ferramenta de marketing.',
    exemplo: 'https://regramais.regra3.com.br/redefinir-senha#exemplo-de-link',
  },
  { token: '{{ .Nome }}', descricao: 'Nome de quem recebe.', exemplo: 'Maria Silva' },
  { token: '{{ .Email }}', descricao: 'E-mail de quem recebe.', exemplo: 'maria@buffetexemplo.com.br' },
];

/** Troca as variáveis pelos exemplos, para a pré-visualização. */
export function comExemplos(html: string): string {
  return VARIAVEIS.reduce(
    (texto, v) => texto.split(v.token).join(v.exemplo),
    html,
  );
}

export async function listarModelos(): Promise<ModeloDeEmail[]> {
  const { data, error } = await cal()
    .from('email_modelos' as never)
    .select('chave, nome, descricao, assunto, html, atualizado_em')
    .order('chave', { ascending: true });
  if (error) throw error;
  return (data ?? []) as unknown as ModeloDeEmail[];
}

export async function salvarModelo(
  chave: string, patch: { assunto?: string; html?: string },
): Promise<void> {
  const { error } = await cal()
    .from('email_modelos' as never)
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    .update({ ...patch, atualizado_em: new Date().toISOString() } as any)
    .eq('chave', chave);
  if (error) throw error;
}

/** O HTML que vale hoje: o gravado, ou o de fábrica enquanto ninguém salvou. */
export const htmlVigente = (m: ModeloDeEmail): string =>
  m.html?.trim() ? m.html : (HTML_DE_FABRICA[m.chave] ?? '');

/**
 * Ainda não foi salvo nenhuma vez.
 *
 * Enquanto isso for verdade, a TELA mostra o de fábrica mas o ENVIO não tem o
 * que mandar — quem envia é uma Edge Function, que lê o banco e não enxerga
 * arquivo do repositório. Por isso o botão Salvar continua ativo mesmo sem
 * edição: o primeiro salvamento é o que publica o modelo.
 */
export const nuncaSalvo = (m: ModeloDeEmail): boolean => !m.html?.trim();

/** Foi salvo E é diferente do de fábrica — ou seja, alguém mexeu de verdade. */
export const foiEditado = (m: ModeloDeEmail): boolean =>
  !!m.html?.trim() && m.html !== (HTML_DE_FABRICA[m.chave] ?? '');

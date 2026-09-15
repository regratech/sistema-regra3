// Os modelos de e-mail que o admin edita na tela.
//
// O HTML DE FÁBRICA são os arquivos em `supabase/emails/*.html`, versionados no
// git e carregados junto do bundle (`?raw`). O banco guarda só o que foi
// EDITADO: `html` vazio quer dizer "vale o de fábrica". Duas consequências que
// valem o desenho: o modelo original nunca se perde (dá para restaurar sempre),
// e não existem duas verdades sobre qual é o padrão.
//
// QUEM ENVIA TAMBÉM ENTENDE O VAZIO. As Edge Functions não enxergam `src/` nem
// `supabase/emails/`, então leem uma cópia gerada dos mesmos arquivos
// (supabase/functions/_shared/modelos-de-fabrica.ts, que o teste
// email-envio.test.ts confere contra os arquivos). Modelo que nunca foi salvo
// sai com o HTML de fábrica: salvar deixou de ser condição para enviar.
//
// DECISÃO DO DONO (14/09/2026): todo e-mail do sistema sai daqui, inclusive os
// que o Supabase Auth mandava pelo painel (convite, "Esqueci minha senha",
// envelope, troca de e-mail). O caminho é o gancho de envio do Auth, que chama a
// Edge Function `email-auth-hook`. Enquanto o dono não liga o gancho no painel,
// o convite e a recuperação pedidos pelo site ainda saem dos modelos do painel
// do Supabase.
//
// As variáveis usam a grafia do Supabase Auth (`{{ .ConfirmationURL }}`): é a
// que já existe nos modelos do painel, e um HTML trazido de lá funciona aqui
// sem reescrever.
import { cal } from '@/integrations/supabase/client';
import { preencher } from '@/lib/email-envio';
import conviteDeFabrica from '../../supabase/emails/convite-boas-vindas.html?raw';
import recuperarDeFabrica from '../../supabase/emails/recuperar-senha.html?raw';
import ampliadoDeFabrica from '../../supabase/emails/acesso-ampliado.html?raw';
import trocaDeEmailDeFabrica from '../../supabase/emails/troca-de-email.html?raw';
import linkDeAcessoDeFabrica from '../../supabase/emails/link-de-acesso.html?raw';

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
 * Quebra de linha sempre LF, como o git guarda.
 *
 * O `?raw` entrega o arquivo como está no disco. No build da Vercel ele vem do
 * git (LF), mas numa cópia de trabalho no Windows o checkout põe CRLF, e aí a
 * comparação byte a byte com o banco (`foiEditado`) marcava os três modelos
 * como "editado" só por causa do fim de linha. Normalizando aqui, o local e o
 * que está no ar comparam a mesma coisa, e "Restaurar" nunca grava CRLF.
 */
const comLF = (texto: string): string => texto.replace(/\r\n/g, '\n');

/**
 * O HTML de fábrica de cada modelo.
 *
 * "ampliado" ganhou arquivo próprio em 14/09/2026. Até ali ele era cópia do
 * convite ("Criar minha senha"), e isso mentia para quem já tem senha: o
 * aviãozinho da lista de clientes passou a mandar este modelo justamente para
 * essas pessoas, com o botão levando ao login. A migração
 * 20260914180000_aviaozinho_acesso_por_compras grava o mesmo HTML no banco
 * enquanto a linha salva ainda for a cópia do convite, para a comparação de
 * `foiEditado` continuar batendo.
 */
export const HTML_DE_FABRICA: Record<string, string> = {
  convite: comLF(conviteDeFabrica),
  recuperar: comLF(recuperarDeFabrica),
  ampliado: comLF(ampliadoDeFabrica),
  // Os dois nasceram com o gancho de envio do Auth (migração 20260914190000).
  troca_email: comLF(trocaDeEmailDeFabrica),
  link_de_acesso: comLF(linkDeAcessoDeFabrica),
};

/**
 * Uma variável que o modelo pode usar.
 *
 * `modelos` diz em quais modelos ela é preenchida; sem a lista, vale em todos.
 * A restrição não é enfeite: o aviãozinho (enviar-email) não tem código de uso
 * único nem e-mail novo, e um `{{ .Token }}` posto no convite sairia cru para o
 * cliente quando o envio viesse de lá. A tela só oferece o que funciona no
 * modelo aberto.
 */
export interface VariavelDeEmail {
  token: string;
  descricao: string;
  exemplo: string;
  modelos?: string[];
}

/** As variáveis que o modelo pode usar, e um exemplo para a pré-visualização. */
export const VARIAVEIS: VariavelDeEmail[] = [
  {
    token: '{{ .ConfirmationURL }}',
    descricao: 'O link seguro. Credencial de uso único. Nunca mande para ferramenta de marketing.',
    exemplo: 'https://regramais.regra3.com.br/redefinir-senha#exemplo-de-link',
  },
  { token: '{{ .Nome }}', descricao: 'Nome de quem recebe.', exemplo: 'Maria Silva' },
  {
    token: '{{ .Email }}',
    descricao: 'E-mail de quem recebe. Na troca de e-mail, é o endereço atual da conta.',
    exemplo: 'maria@buffetexemplo.com.br',
  },
  {
    token: '{{ .NewEmail }}',
    descricao: 'O e-mail novo, só na troca de e-mail.',
    exemplo: 'maria.nova@buffetexemplo.com.br',
    modelos: ['troca_email'],
  },
  {
    token: '{{ .Token }}',
    descricao: 'Código de uso único. Credencial: nunca mande para ferramenta de marketing.',
    exemplo: '305805',
    modelos: ['link_de_acesso', 'troca_email'],
  },
  { token: '{{ .SiteURL }}', descricao: 'Endereço do site.', exemplo: 'https://regramais.regra3.com.br' },
];

/** As variáveis que valem num modelo. */
export const variaveisDoModelo = (chave: string): VariavelDeEmail[] =>
  VARIAVEIS.filter((v) => !v.modelos || v.modelos.includes(chave));

/** `{{ .Nome }}` vira `Nome`, a chave que o `preencher` usa. */
const nomeDaVariavel = (token: string): string => token.replace(/^\{\{\s*\.|\s*\}\}$/g, '');

/**
 * Troca as variáveis pelos exemplos, para a pré-visualização.
 *
 * Usa o MESMO `preencher` do envio (src/lib/email-envio.ts, espelhado nas Edge
 * Functions): assim um `{{.Nome}}` sem espaço, que o envio aceita, também
 * aparece preenchido aqui, e a prévia não mente sobre o que sai.
 */
export function comExemplos(html: string): string {
  return preencher(html, Object.fromEntries(VARIAVEIS.map((v) => [nomeDaVariavel(v.token), v.exemplo])));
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
 * Ainda não foi salvo nenhuma vez (o banco guarda `html` vazio).
 *
 * Não trava mais nada: quem envia (enviar-email e o gancho do Auth) usa a cópia
 * de fábrica quando o banco está vazio. Serve só para a tela saber que o que
 * aparece no editor é o padrão, e não uma versão gravada.
 */
export const nuncaSalvo = (m: ModeloDeEmail): boolean => !m.html?.trim();

/** Foi salvo E é diferente do de fábrica — ou seja, alguém mexeu de verdade. */
export const foiEditado = (m: ModeloDeEmail): boolean =>
  !!m.html?.trim() && m.html !== (HTML_DE_FABRICA[m.chave] ?? '');

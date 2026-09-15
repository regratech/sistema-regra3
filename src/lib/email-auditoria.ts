// A auditoria dos e-mails do sistema: a subaba Enviados de Configurações,
// E-mails.
//
// Quem grava é só o servidor (o gancho de envio do Supabase Auth e o
// aviãozinho, em `calendario.email_envios`). A tela só lê, e só pelas duas RPCs
// da migração 20260914190000: `email_listar_envios` (a lista, sem o corpo) e
// `email_ver_envio` (uma linha, com o corpo). As duas recusam quem não é admin.
//
// O CORPO GUARDADO NUNCA TEM O LINK DE ACESSO nem o código de uso único: no
// lugar deles vem um marcador visível (MARCADOR_LINK, MARCADOR_CODIGO em
// src/lib/email-envio.ts). Quem abre a auditoria vê o e-mail como saiu, mas não
// consegue entrar na conta de ninguém com o que está gravado.
//
// A LISTA DE BLOQUEIO (migração 20260915100000) também mora aqui: endereço que
// voltou, que marcou a mensagem como spam ou que o Resend já suprimia não recebe
// mais nada até um admin liberar. A tela lê por `email_listar_bloqueios` e libera
// por `email_liberar_endereco`; as duas recusam quem não é admin.
import { cal } from '@/integrations/supabase/client';
import {
  MENSAGEM_DO_MOTIVO, ORIGENS_DE_EMAIL, ROTULO_DA_ORIGEM,
  type LinkTipo, type MotivoDeBloqueio, type OrigemDeEmail, type SituacaoDeEnvio,
} from '@/lib/email-envio';

/**
 * A chave do React Query de tudo o que é da auditoria (lista e detalhe).
 *
 * Exportada porque quem ENVIA também precisa dela: o aviãozinho e o Novo
 * usuário invalidam esta chave depois do clique, para a subaba Enviados não
 * mostrar a foto de antes do envio.
 */
export const CHAVE_EMAIL_ENVIOS = ['email-envios'] as const;

/** Uma linha da lista, como `email_listar_envios` devolve (sem o corpo). */
export interface EnvioDeEmail {
  id: string;
  criado_em: string;
  para: string;
  para_nome: string | null;
  user_id: string | null;
  modelo: string | null;
  modelo_nome: string | null;
  assunto: string | null;
  origem: OrigemDeEmail | string;
  tipo_auth: string | null;
  disparado_por: string | null;
  disparado_por_nome: string | null;
  situacao: SituacaoDeEnvio | string;
  erro: string | null;
  provedor: string | null;
  provedor_id: string | null;
  link_tipo: LinkTipo | string;
  tem_html: boolean;
  /**
   * Migração 20260915100000. Opcionais porque a RPC antiga não manda: a tela
   * continua abrindo enquanto a atualização do banco não foi aplicada.
   *
   * `motivo_codigo` é o código estável do bloqueio ou da devolução; a frase
   * para gente continua em `erro`.
   */
  motivo_codigo?: MotivoDeBloqueio | string | null;
  /** Quando o Resend contou que entregou (evento email.delivered). */
  entregue_em?: string | null;
  /** Quando o Resend contou que voltou, virou spam ou foi suprimido. */
  devolvido_em?: string | null;
  /** O endereço está AGORA na lista de bloqueio (não só quando saiu). */
  endereco_bloqueado?: boolean;
}

/** O bloqueio ativo de um endereço, como `email_ver_envio` devolve em `bloqueio`. */
export interface BloqueioAtivo {
  id: string;
  motivo: MotivoDaLista | string;
  detalhe: string | null;
  criado_em: string;
  atualizado_em: string;
  ocorrencias: number;
}

/** A mesma linha com o corpo, como `email_ver_envio` devolve. */
export interface EnvioDeEmailComCorpo extends EnvioDeEmail {
  html: string | null;
  /** O bloqueio ativo do endereço, para o detalhe oferecer o Liberar. */
  bloqueio?: BloqueioAtivo | null;
}

/**
 * Datas do calendário em aaaa-mm-dd, vazio = sem filtro. É o mesmo formato do
 * `Periodo` do FiltroPeriodo, repetido aqui para a biblioteca não depender de
 * componente de tela.
 */
export interface Periodo {
  de: string;
  ate: string;
}

export interface FiltroDeEnvios {
  periodo: Periodo;
  origem: '' | OrigemDeEmail;
  situacao: '' | SituacaoDeEnvio;
  busca: string;
}

export const FILTRO_DE_ENVIOS_VAZIO: FiltroDeEnvios = {
  periodo: { de: '', ate: '' },
  origem: '',
  situacao: '',
  busca: '',
};

/** Quantas linhas por página. A RPC aceita de 1 a 200. */
export const ENVIOS_POR_PAGINA = 50;

/**
 * O período do filtro (datas do calendário) como instantes para a RPC.
 *
 * O calendário devolve dias sem fuso (aaaa-mm-dd) e `criado_em` é timestamptz.
 * O dia escolhido é o dia de BRASÍLIA, que é o que a tela mostra: do primeiro
 * instante do primeiro dia ao último instante do último. O deslocamento é fixo
 * em -03:00 porque o Brasil não tem horário de verão desde 2019; se voltar a
 * ter, o erro é de uma hora na borda do período, nunca um dia inteiro.
 * Sem o fim do dia, "hoje a hoje" pegaria só o que saiu à meia-noite.
 */
export function limitesDoPeriodo(p: Periodo): { de: string | null; ate: string | null } {
  if (!p.de) return { de: null, ate: null };
  return {
    de: `${p.de}T00:00:00-03:00`,
    ate: `${p.ate || p.de}T23:59:59.999-03:00`,
  };
}

const FORMATO_DE_BRASILIA = new Intl.DateTimeFormat('pt-BR', {
  timeZone: 'America/Sao_Paulo',
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

/**
 * dd/MM/yyyy HH:mm no horário de Brasília, qualquer que seja o fuso de quem abre.
 *
 * Montado pelas partes, e não pelo texto pronto do `Intl`: o pt-BR põe vírgula
 * entre a data e a hora, e a forma exata varia de navegador para navegador.
 */
export function dataHoraDeBrasilia(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const p = Object.fromEntries(FORMATO_DE_BRASILIA.formatToParts(d).map((x) => [x.type, x.value]));
  return `${p.day}/${p.month}/${p.year} ${p.hour}:${p.minute}`;
}

/** O nome da origem na tela. Valor desconhecido aparece como veio. */
export const rotuloDaOrigem = (origem: string | null | undefined): string =>
  (origem && ROTULO_DA_ORIGEM[origem as OrigemDeEmail]) || origem || '';

/** As origens para o filtro, na ordem de `ORIGENS_DE_EMAIL`. */
export const OPCOES_DE_ORIGEM = ORIGENS_DE_EMAIL.map((o) => ({ value: o, label: ROTULO_DA_ORIGEM[o] }));

export const ROTULO_DA_SITUACAO: Record<SituacaoDeEnvio, string> = {
  enviado: 'Enviado',
  falhou: 'Falhou',
  ignorado: 'Ignorado',
  // Migração 20260915100000: recusado antes do provedor, e aceito que voltou.
  bloqueado: 'Bloqueado',
  devolvido: 'Devolvido',
};

export const OPCOES_DE_SITUACAO = (Object.keys(ROTULO_DA_SITUACAO) as SituacaoDeEnvio[])
  .map((s) => ({ value: s, label: ROTULO_DA_SITUACAO[s] }));

/**
 * O porquê de um envio que não chegou, em linguagem simples.
 *
 * A frase gravada em `erro` vale primeiro: é a que o servidor escreveu na hora,
 * com o detalhe do caso (ex.: "O domínio .local é de uso interno"). Sem ela, a
 * frase padrão do código; código desconhecido não vira texto técnico na tela.
 */
export function motivoDoEnvio(e: Pick<EnvioDeEmail, 'erro' | 'motivo_codigo'>): string {
  const gravado = (e.erro ?? '').trim();
  if (gravado) return gravado;
  const codigo = e.motivo_codigo ?? '';
  return (codigo && MENSAGEM_DO_MOTIVO[codigo as MotivoDeBloqueio]) || '';
}

/** O que o botão do e-mail fazia, para o detalhe do envio. */
export const ROTULO_DO_LINK: Record<LinkTipo, string> = {
  convite: 'Criar a senha (convite)',
  recuperacao: 'Redefinir a senha',
  login: 'Entrar no sistema',
  confirmacao: 'Confirmar o cadastro',
  troca_email: 'Confirmar a troca de e-mail',
  codigo: 'Código de verificação',
  nenhum: 'Sem link',
};

export const rotuloDoLink = (link: string | null | undefined): string =>
  (link && ROTULO_DO_LINK[link as LinkTipo]) || link || '';

/**
 * O recado para quem está na tela quando a leitura falha.
 *
 * O caso esperado hoje é a RPC não existir no banco (a migração ainda não foi
 * aplicada): o PostgREST responde PGRST202 com "Could not find the function",
 * que em inglês e com o nome da função não diz nada para o admin.
 */
export function mensagemDeErroDaAuditoria(e: unknown): string {
  const erro = (e ?? {}) as { code?: string; message?: string };
  const msg = erro.message ?? '';
  if (erro.code === 'PGRST202' || erro.code === '42883' || /could not find the function|does not exist/i.test(msg)) {
    return 'A lista de e-mails enviados ainda não está disponível: falta instalar a atualização do banco.';
  }
  if (erro.code === '42501') return 'Apenas administradores podem ver os e-mails enviados.';
  return 'Não foi possível carregar os e-mails enviados. Tente de novo em instantes.';
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const rpc = () => cal() as any;

export async function listarEnvios(
  filtro: FiltroDeEnvios, pagina: number, porPagina = ENVIOS_POR_PAGINA,
): Promise<{ total: number; linhas: EnvioDeEmail[] }> {
  const { de, ate } = limitesDoPeriodo(filtro.periodo);
  const { data, error } = await rpc().rpc('email_listar_envios', {
    p_de: de,
    p_ate: ate,
    p_origem: filtro.origem || null,
    p_situacao: filtro.situacao || null,
    p_busca: filtro.busca.trim() || null,
    p_limite: porPagina,
    p_offset: Math.max(0, pagina) * porPagina,
  });
  if (error) throw error;
  const r = (data ?? {}) as { total?: number; linhas?: EnvioDeEmail[] };
  return { total: Number(r.total ?? 0), linhas: r.linhas ?? [] };
}

/** Uma linha com o corpo. `null` quando o id não existe mais. */
export async function verEnvio(id: string): Promise<EnvioDeEmailComCorpo | null> {
  const { data, error } = await rpc().rpc('email_ver_envio', { p_id: id });
  if (error) throw error;
  return (data ?? null) as EnvioDeEmailComCorpo | null;
}

// ─── Lista de bloqueio ───────────────────────────────────────────────────────

/** A chave do React Query da lista de bloqueio. Liberar invalida esta e a dos envios. */
export const CHAVE_EMAIL_BLOQUEIOS = ['email-bloqueios'] as const;

/** Por que o endereço entrou na lista (CHECK `email_bloqueios_motivo_valido`). */
export type MotivoDaLista = 'devolucao' | 'reclamacao' | 'supressao' | 'manual';

export const ROTULO_DO_MOTIVO_DA_LISTA: Record<MotivoDaLista, string> = {
  devolucao: 'Voltou (devolução definitiva)',
  reclamacao: 'Marcado como spam',
  supressao: 'Suprimido pelo Resend',
  manual: 'Bloqueado por um administrador',
};

export const rotuloDoMotivoDaLista = (m: string | null | undefined): string =>
  (m && ROTULO_DO_MOTIVO_DA_LISTA[m as MotivoDaLista]) || m || '';

/** O que a tela mostra: só os ativos (padrão), só os liberados ou todos. */
export type MostrarBloqueios = 'ativos' | 'liberados' | 'todos';

/** Uma linha de `email_listar_bloqueios`. */
export interface EnderecoBloqueado {
  id: string;
  email: string;
  motivo: MotivoDaLista | string;
  detalhe: string | null;
  /** resend (webhook) ou admin (tela). */
  origem: string;
  ocorrencias: number;
  criado_em: string;
  atualizado_em: string;
  criado_por_nome: string | null;
  liberado_em: string | null;
  liberado_por_nome: string | null;
}

export const BLOQUEIOS_POR_PAGINA = 50;

export async function listarBloqueios(
  mostrar: MostrarBloqueios, busca: string, pagina: number, porPagina = BLOQUEIOS_POR_PAGINA,
): Promise<{ total: number; linhas: EnderecoBloqueado[] }> {
  const { data, error } = await rpc().rpc('email_listar_bloqueios', {
    p_mostrar: mostrar,
    p_busca: busca.trim() || null,
    p_limite: porPagina,
    p_offset: Math.max(0, pagina) * porPagina,
  });
  if (error) throw error;
  const r = (data ?? {}) as { total?: number; linhas?: EnderecoBloqueado[] };
  return {
    total: Number(r.total ?? 0),
    linhas: (r.linhas ?? []).map((l) => ({ ...l, ocorrencias: Number(l.ocorrencias ?? 1) })),
  };
}

/**
 * Os motivos que também estão na lista de supressão do próprio Resend, que vale
 * para o time inteiro e não expira: liberar só no sistema não faz a mensagem sair.
 */
export const MOTIVOS_DO_RESEND: readonly string[] = ['devolucao', 'reclamacao', 'supressao'];

/**
 * O texto da confirmação de liberar. O primeiro parágrafo é a consequência, o
 * resto é a ressalva (é assim que o ConfirmDialog separa os dois).
 *
 * A ressalva existe porque liberar um endereço que continua errado faz a próxima
 * mensagem voltar, contar contra a reputação do envio e o endereço entrar na
 * lista de novo.
 */
export function textoDaLiberacao(email: string, motivo: string | null | undefined): string {
  const doResend = !!motivo && MOTIVOS_DO_RESEND.includes(motivo);
  return [
    `${email} volta a receber mensagens do sistema.`,
    'Libere só se o endereço foi corrigido ou se a pessoa confirmou que ele recebe. Se a próxima mensagem voltar, ela conta contra a reputação do envio e o endereço entra na lista de novo.'
      + (doResend ? ' O Resend guarda este endereço na lista de supressão dele: remova também na página Suppressions do painel do Resend.' : ''),
  ].join('\n\n');
}

export interface ResultadoDaLiberacao {
  email: string;
  liberado: boolean;
  /**
   * O recado do banco. Quando o endereço voltou, virou spam ou foi suprimido,
   * ele lembra que o Resend guarda a PRÓPRIA lista de supressão: liberar só
   * aqui não faz a mensagem sair. Tem de ser mostrado ao admin.
   */
  recado: string;
}

export async function liberarEndereco(email: string): Promise<ResultadoDaLiberacao> {
  const { data, error } = await rpc().rpc('email_liberar_endereco', { p_email: email });
  if (error) throw error;
  const r = (data ?? {}) as Partial<ResultadoDaLiberacao>;
  return { email: r.email ?? email, liberado: !!r.liberado, recado: r.recado ?? '' };
}

/** O recado de quando a lista ou o Liberar falha, no mesmo espírito da auditoria. */
export function mensagemDeErroDoBloqueio(e: unknown): string {
  const erro = (e ?? {}) as { code?: string; message?: string };
  const msg = erro.message ?? '';
  if (erro.code === 'PGRST202' || erro.code === '42883' || /could not find the function|does not exist/i.test(msg)) {
    return 'A lista de bloqueio ainda não está disponível: falta instalar a atualização do banco.';
  }
  if (erro.code === '42501') return 'Apenas administradores podem mexer na lista de bloqueio.';
  return 'Não foi possível falar com a lista de bloqueio. Tente de novo em instantes.';
}

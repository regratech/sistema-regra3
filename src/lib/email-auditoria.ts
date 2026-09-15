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
import { cal } from '@/integrations/supabase/client';
import {
  ORIGENS_DE_EMAIL, ROTULO_DA_ORIGEM,
  type LinkTipo, type OrigemDeEmail, type SituacaoDeEnvio,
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
}

/** A mesma linha com o corpo, como `email_ver_envio` devolve. */
export interface EnvioDeEmailComCorpo extends EnvioDeEmail {
  html: string | null;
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
};

export const OPCOES_DE_SITUACAO = (Object.keys(ROTULO_DA_SITUACAO) as SituacaoDeEnvio[])
  .map((s) => ({ value: s, label: ROTULO_DA_SITUACAO[s] }));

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

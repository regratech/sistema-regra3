// Robô do buffet: o perfil (quem o buffet é) e o que ele sabe (perguntas e
// respostas), por buffet. Primeira peça do robô de atendimento do WhatsApp
// (14/10/2026).
//
// Cada buffet tem o seu: o banco amarra tudo ao buffet de quem está logado
// (RLS com private.empresa_conversas, o mesmo das conversas), então nenhuma
// consulta aqui filtra por empresa e o que um buffet ensina nunca aparece em
// outro. O navegador só lê as tabelas; gravar é pelas RPCs robo_*, que
// conferem o nível (mudar e aprovar: quem administra as conversas).
//
// Aprender: a equipe sugere (da conversa, ou corrigindo o robô) e quem
// administra aprova. Só o aprovado vale para o robô.
import { db } from '@/integrations/supabase/client';
import { centralIndisponivel } from '@/lib/conversas';

// ── Tipos ───────────────────────────────────────────────────────────────────

export interface PerfilDoRobo {
  nome_do_assistente: string | null;
  nome_do_buffet: string | null;
  historia: string | null;
  jeito_de_falar: string | null;
  usa_emoji: boolean;
  endereco: string | null;
  regiao_atendida: string | null;
  tipos_de_evento: string | null;
  capacidade: string | null;
  horario_atendimento: string | null;
  diferenciais: string | null;
  nao_fazemos: string | null;
  atualizado_em: string | null;
}

export type CampoDeTexto = Exclude<keyof PerfilDoRobo, 'usa_emoji' | 'atualizado_em'>;

export type SituacaoDoConhecimento = 'sugerido' | 'aprovado' | 'recusado';
export type OrigemDoConhecimento = 'manual' | 'equipe' | 'correcao';

export interface Conhecimento {
  id: string;
  pergunta: string;
  resposta: string;
  situacao: SituacaoDoConhecimento;
  origem: OrigemDoConhecimento;
  conversa_id: string | null;
  criado_em: string;
  decidido_em: string | null;
}

/** Igual ao private.robo_limite_conhecimento() do banco. */
export const LIMITE_DE_RESPOSTAS = 300;

export const ROTULO_ORIGEM: Record<OrigemDoConhecimento, string> = {
  manual: 'Escrita aqui',
  equipe: 'Resposta da equipe numa conversa',
  correcao: 'Correção do que o robô ia dizer',
};

// ── Os campos do perfil ─────────────────────────────────────────────────────
// A ordem é a da tela. Os limites são os do banco (robo_perfil_tamanhos).

export interface CampoDoPerfil {
  chave: CampoDeTexto;
  rotulo: string;
  dica: string;
  exemplo: string;
  limite: number;
  /** Linhas da caixa de texto; 1 vira campo de uma linha. */
  linhas: number;
}

export const GRUPOS_DO_PERFIL: { titulo: string; dica: string; campos: CampoDoPerfil[] }[] = [
  {
    titulo: 'Quem é o buffet',
    dica: 'O robô se apresenta com estes dados. Ele só fala deste buffet: o que outro buffet escreve aqui nunca chega até ele.',
    campos: [
      {
        chave: 'nome_do_buffet', rotulo: 'Nome do buffet na conversa', limite: 80, linhas: 1,
        dica: 'Como o robô chama o buffet ao falar com o cliente.',
        exemplo: 'Buffet Alegria',
      },
      {
        chave: 'nome_do_assistente', rotulo: 'Nome do assistente', limite: 40, linhas: 1,
        dica: 'Opcional. O robô sempre avisa que é um assistente virtual do buffet; com nome, ele se apresenta assim.',
        exemplo: 'Bia',
      },
      {
        chave: 'historia', rotulo: 'Um pouco da história', limite: 1500, linhas: 4,
        dica: 'Quando começou, quem está à frente, o que o buffet tem de especial. O robô usa quando o cliente quer conhecer a casa.',
        exemplo: 'Começamos em 1998 na cozinha da dona Maria e hoje fazemos mais de 200 festas por ano.',
      },
      {
        chave: 'diferenciais', rotulo: 'Diferenciais', limite: 1000, linhas: 3,
        dica: 'Por que escolher este buffet. O robô usa para responder dúvidas e comparações.',
        exemplo: 'Cozinha própria, chef presente em toda festa, degustação individual.',
      },
    ],
  },
  {
    titulo: 'Jeito de falar',
    dica: 'Como o robô escreve as mensagens.',
    campos: [
      {
        chave: 'jeito_de_falar', rotulo: 'Tom das mensagens', limite: 500, linhas: 2,
        dica: 'Descreva como a equipe costuma falar com o cliente.',
        exemplo: 'Acolhedor e próximo, chama o cliente pelo nome, frases curtas.',
      },
    ],
  },
  {
    titulo: 'O que o buffet faz',
    dica: 'O robô confere estes dados antes de seguir com o cliente. Datas livres e preços ele consulta no sistema, não aqui.',
    campos: [
      {
        chave: 'tipos_de_evento', rotulo: 'Tipos de evento', limite: 500, linhas: 2,
        dica: 'Os eventos que o buffet atende.',
        exemplo: 'Casamento, 15 anos, aniversário infantil e corporativo.',
      },
      {
        chave: 'capacidade', rotulo: 'Capacidade', limite: 300, linhas: 1,
        dica: 'Quantos convidados o buffet atende, no salão e fora dele.',
        exemplo: 'De 50 a 300 convidados no salão; até 500 em outro local.',
      },
      {
        chave: 'regiao_atendida', rotulo: 'Cidades e região', limite: 500, linhas: 2,
        dica: 'Onde o buffet atende. Fora daqui, o robô passa para a equipe.',
        exemplo: 'Campinas, Valinhos e Vinhedo.',
      },
      {
        chave: 'endereco', rotulo: 'Endereço', limite: 300, linhas: 1,
        dica: 'Do salão ou do atendimento.',
        exemplo: 'Rua das Flores, 120, Cambuí, Campinas.',
      },
      {
        chave: 'horario_atendimento', rotulo: 'Horário de atendimento', limite: 300, linhas: 1,
        dica: 'Quando a equipe responde. Fora dele o robô avisa quando a equipe volta.',
        exemplo: 'Segunda a sexta das 9h às 18h; sábado das 9h às 13h.',
      },
      {
        chave: 'nao_fazemos', rotulo: 'O que o buffet não faz', limite: 500, linhas: 2,
        dica: 'O robô nunca promete o que está aqui.',
        exemplo: 'Não fazemos festa em casa nem servimos comida sem glúten.',
      },
    ],
  },
];

export const CAMPOS_DO_PERFIL: CampoDoPerfil[] = GRUPOS_DO_PERFIL.flatMap((g) => g.campos);

export function perfilVazio(): PerfilDoRobo {
  return {
    nome_do_assistente: null, nome_do_buffet: null, historia: null, jeito_de_falar: null,
    usa_emoji: true, endereco: null, regiao_atendida: null, tipos_de_evento: null,
    capacidade: null, horario_atendimento: null, diferenciais: null, nao_fazemos: null,
    atualizado_em: null,
  };
}

/** O texto como o banco grava: pontas sem espaço e vazio vira nulo. */
export function textoGravado(v: string | null | undefined): string | null {
  const t = (v ?? '').trim();
  return t ? t : null;
}

/** O que a pessoa mudou em relação ao que está gravado. */
export function perfilMudou(gravado: PerfilDoRobo, tela: PerfilDoRobo): boolean {
  if (gravado.usa_emoji !== tela.usa_emoji) return true;
  return CAMPOS_DO_PERFIL.some((c) => textoGravado(gravado[c.chave]) !== textoGravado(tela[c.chave]));
}

/** O primeiro campo acima do limite, para a tela avisar antes de o banco recusar. */
export function campoAcimaDoLimite(tela: PerfilDoRobo): CampoDoPerfil | null {
  return CAMPOS_DO_PERFIL.find((c) => (textoGravado(tela[c.chave]) ?? '').length > c.limite) ?? null;
}

/** Quantos campos de texto estão preenchidos, para o resumo do perfil. */
export function camposPreenchidos(p: PerfilDoRobo): number {
  return CAMPOS_DO_PERFIL.filter((c) => !!textoGravado(p[c.chave])).length;
}

// ── Pergunta e resposta ─────────────────────────────────────────────────────

export const LIMITE_PERGUNTA = 300;
export const LIMITE_RESPOSTA = 1000;

/** O que falta na pergunta e resposta, ou null quando dá para gravar. */
export function problemaNaResposta(pergunta: string, resposta: string): string | null {
  const p = pergunta.trim();
  const r = resposta.trim();
  if (p.length < 3) return 'Escreva a pergunta do cliente.';
  if (!r) return 'Escreva a resposta.';
  if (p.length > LIMITE_PERGUNTA) return `A pergunta passa de ${LIMITE_PERGUNTA} letras.`;
  if (r.length > LIMITE_RESPOSTA) return `A resposta passa de ${LIMITE_RESPOSTA} letras.`;
  return null;
}

/** Busca sem acento e sem diferença de maiúscula, na pergunta e na resposta. */
export function semAcento(t: string): string {
  return t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

export function filtrarConhecimento(lista: Conhecimento[], busca: string): Conhecimento[] {
  const b = semAcento(busca.trim());
  if (!b) return lista;
  return lista.filter((k) => semAcento(`${k.pergunta} ${k.resposta}`).includes(b));
}

export function separarConhecimento(lista: Conhecimento[]) {
  return {
    sugeridos: lista.filter((k) => k.situacao === 'sugerido'),
    aprovados: lista.filter((k) => k.situacao === 'aprovado'),
  };
}

// ── Erros ───────────────────────────────────────────────────────────────────

/** Os códigos das RPCs robo_*: o texto delas já é de tela, em português. */
const ERROS_COM_TEXTO_NOSSO = new Set(['42501', 'P0002', '22023', '23514']);

export function mensagemDoErroRobo(erro: unknown, padrao = 'Não foi possível gravar. Tente de novo.'): string {
  if (centralIndisponivel(erro)) return 'O robô ainda não está disponível neste ambiente.';
  const e = (erro && typeof erro === 'object' ? erro : {}) as { code?: unknown; message?: unknown };
  const codigo = String(e.code ?? '');
  const texto = String(e.message ?? '').trim();
  if (!ERROS_COM_TEXTO_NOSSO.has(codigo) || !texto) return padrao;
  // O Postgres usa os mesmos códigos com texto em inglês (tabela sem
  // permissão, linha que fere uma regra da tabela).
  if (/^permission denied/i.test(texto)) return 'Sem acesso ao robô do buffet.';
  if (/^new row|violates check constraint/i.test(texto)) return 'Um dos textos passou do tamanho permitido.';
  return texto;
}

// ── Leitura e escrita ───────────────────────────────────────────────────────

export const chavesRobo = {
  perfil: (empresa: string | null | undefined) => ['robo', empresa ?? null, 'perfil'] as const,
  conhecimento: (empresa: string | null | undefined) => ['robo', empresa ?? null, 'conhecimento'] as const,
};

const COLUNAS_PERFIL =
  'nome_do_assistente, nome_do_buffet, historia, jeito_de_falar, usa_emoji, endereco, regiao_atendida, '
  + 'tipos_de_evento, capacidade, horario_atendimento, diferenciais, nao_fazemos, atualizado_em';

/** O perfil do buffet; sem linha ainda, o perfil vazio. */
export async function buscarPerfilDoRobo(): Promise<PerfilDoRobo> {
  const { data, error } = await db().from('robo_perfil').select(COLUNAS_PERFIL).maybeSingle();
  if (error) throw error;
  return data ? { ...perfilVazio(), ...(data as Partial<PerfilDoRobo>) } : perfilVazio();
}

export async function salvarPerfilDoRobo(p: PerfilDoRobo): Promise<void> {
  const corpo: Record<string, string | boolean | null> = { usa_emoji: p.usa_emoji };
  CAMPOS_DO_PERFIL.forEach((c) => { corpo[c.chave] = textoGravado(p[c.chave]); });
  const { error } = await db().rpc('robo_salvar_perfil', { p_perfil: corpo });
  if (error) throw error;
}

/** Sugeridas e aprovadas; as recusadas ficam no banco e não voltam à tela. */
export async function listarConhecimento(): Promise<Conhecimento[]> {
  const { data, error } = await db()
    .from('robo_conhecimento')
    .select('id, pergunta, resposta, situacao, origem, conversa_id, criado_em, decidido_em')
    .in('situacao', ['sugerido', 'aprovado'])
    .order('criado_em', { ascending: false })
    .limit(LIMITE_DE_RESPOSTAS * 2);
  if (error) throw error;
  return (data ?? []) as Conhecimento[];
}

export async function salvarConhecimento(id: string | null, pergunta: string, resposta: string): Promise<string> {
  const { data, error } = await db().rpc('robo_salvar_conhecimento', {
    p_id: id, p_pergunta: pergunta.trim(), p_resposta: resposta.trim(),
  });
  if (error) throw error;
  return data as string;
}

export async function sugerirConhecimento(args: {
  pergunta: string; resposta: string; conversaId?: string | null; origem?: 'equipe' | 'correcao';
}): Promise<string> {
  const { data, error } = await db().rpc('robo_sugerir_conhecimento', {
    p_pergunta: args.pergunta.trim(),
    p_resposta: args.resposta.trim(),
    p_conversa: args.conversaId ?? null,
    p_origem: args.origem ?? 'equipe',
  });
  if (error) throw error;
  return data as string;
}

export async function decidirConhecimento(id: string, aprovar: boolean): Promise<void> {
  const { error } = await db().rpc('robo_decidir_conhecimento', { p_id: id, p_aprovar: aprovar });
  if (error) throw error;
}

export async function apagarConhecimento(id: string): Promise<void> {
  const { error } = await db().rpc('robo_apagar_conhecimento', { p_id: id });
  if (error) throw error;
}

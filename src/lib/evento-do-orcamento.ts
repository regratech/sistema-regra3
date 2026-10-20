// O evento do orçamento, costurado com o que o sistema já sabe (pedido da dona,
// 16/10/2026: "como esse sistema foi feito separado do nosso, o que a gente já
// tem de informação vamos costurar e trazer"). A aba Evento do orçamento
// mostra e edita UM evento só, venha de onde vier:
//   * com NEGÓCIO, o evento É o do negócio: tipo de evento e local no
//     fato_lead; horários, endereço, serviço, restrições e bebidas na ficha
//     (lead_ficha). O Salvar do orçamento devolve para lá o que mudou, e o
//     negócio e a operação passam a ver o mesmo dado (ninguém digita duas vezes);
//   * sem negócio, o evento mora no visual da proposta (prec_proposta.evento,
//     jsonb), nos mesmos campos.
// A operação do evento (calendario.operacoes, pelo negócio ou pelo cliente na
// mesma data) só é lida: aparece num quadro e completa o local vazio.
// O cerimonial é só da proposta: fica no visual nos dois casos.
import { db } from '@/integrations/supabase/client';
import { getCliente, getFicha, listarTiposEvento, salvarFicha, salvarLead } from '@/lib/crm-store';
import { getOperacoesDoCliente, getOperacaoDoNegocio, ehOperacaoDeDegustacao, type Operacao } from '@/lib/operacoes-store';
import { horaCompleta, horaCurta } from '@/lib/hora';
import { semAcento } from '@/lib/robo';
import type { Cliente, Lead, LeadFicha, TipoEvento } from '@/lib/crm';
import type { EventoDaProposta, PropostaVisual } from '@/lib/proposta-store';

/** O evento na aba Evento: tudo texto (campo vazio é ''), as listas como no negócio. */
export interface EventoDoOrcamento {
  /** dim_tipo_evento.id ('' = sem tipo). */
  tipoEventoId: string;
  /** O texto de quando o tipo escolhido é "Outro". */
  tipoEventoOutro: string;
  /** O tipo escrito à mão, de proposta antiga ou do orçamento sem lista de tipos (Regra 3). */
  tipoEventoLivre: string;
  horaInicio: string;
  horaFim: string;
  /** O nome do espaço ("Chácara do tio"). */
  espaco: string;
  cep: string;
  logradouro: string;
  numero: string;
  complemento: string;
  bairro: string;
  cidade: string;
  uf: string;
  tipoServico: string[];
  tipoServicoObs: string;
  restricoes: string[];
  restricoesObs: string;
  bebidas: string[];
  bebidasObs: string;
  /** Só da proposta (o negócio não tem). */
  cerimonial: string;
}

export const eventoVazio = (): EventoDoOrcamento => ({
  tipoEventoId: '', tipoEventoOutro: '', tipoEventoLivre: '', horaInicio: '', horaFim: '', espaco: '',
  cep: '', logradouro: '', numero: '', complemento: '', bairro: '', cidade: '', uf: '',
  tipoServico: [], tipoServicoObs: '', restricoes: [], restricoesObs: '', bebidas: [], bebidasObs: '', cerimonial: '',
});

const ehOutro = (v: string | null | undefined) => (v ?? '').trim().toLocaleLowerCase('pt-BR') === 'outro';
const txt = (v: string | null | undefined) => (v ?? '').trim();
const lista = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);

/** O endereço numa linha, como o negócio monta o local (montarEndereco do LocalInput). */
export function enderecoDoEvento(e: Pick<EventoDoOrcamento, 'cep' | 'logradouro' | 'numero' | 'complemento' | 'bairro' | 'cidade' | 'uf'>): string {
  const rua = [txt(e.logradouro), txt(e.numero)].filter(Boolean).join(', ');
  const comRua = [rua, txt(e.complemento)].filter(Boolean).join(', ');
  const cidade = [txt(e.cidade), txt(e.uf)].filter(Boolean).join('/');
  return [comRua, txt(e.bairro), cidade, txt(e.cep)].filter(Boolean).join(', ');
}

/** O local_evento do negócio: o nome do espaço e o endereço (a mesma conta do LeadForm). */
export const localDoNegocio = (e: EventoDoOrcamento): string =>
  [txt(e.espaco), enderecoDoEvento(e)].filter(Boolean).join(', ');

/** O nome do espaço dentro do local gravado no negócio: o que sobra tirando o endereço do fim. */
function espacoDoLocal(local: string, endereco: string): string {
  const texto = local.trim();
  if (!endereco || !texto.endsWith(endereco)) return texto;
  return texto.slice(0, texto.length - endereco.length).replace(/,\s*$/, '').trim();
}

/** O evento do negócio: o fato_lead e a ficha dele. */
export function eventoDoNegocio(lead: Pick<Lead, 'tipo_evento_id' | 'tipo_evento_outro' | 'local_evento'>, ficha: LeadFicha | null, cerimonial = ''): EventoDoOrcamento {
  const e: EventoDoOrcamento = {
    ...eventoVazio(),
    tipoEventoId: lead.tipo_evento_id ?? '',
    tipoEventoOutro: txt(lead.tipo_evento_outro),
    horaInicio: horaCurta(ficha?.hora_inicio),
    horaFim: horaCurta(ficha?.hora_fim),
    cep: txt(ficha?.cep), logradouro: txt(ficha?.logradouro), numero: txt(ficha?.numero),
    complemento: txt(ficha?.complemento), bairro: txt(ficha?.bairro), cidade: txt(ficha?.cidade), uf: txt(ficha?.uf),
    tipoServico: lista(ficha?.tipo_servico), tipoServicoObs: txt(ficha?.tipo_servico_obs),
    restricoes: lista(ficha?.restricoes), restricoesObs: txt(ficha?.restricoes_obs),
    bebidas: lista(ficha?.bebidas), bebidasObs: txt(ficha?.bebidas_obs),
    cerimonial,
  };
  e.espaco = espacoDoLocal(lead.local_evento ?? '', enderecoDoEvento(e));
  return e;
}

/** O evento guardado na proposta (sem negócio). A proposta antiga só tinha o texto do tipo e o local. */
export function eventoDaProposta(ev: EventoDaProposta, tipos: TipoEvento[]): EventoDoOrcamento {
  const e: EventoDoOrcamento = {
    ...eventoVazio(),
    tipoEventoId: ev.tipoEventoId ?? '',
    tipoEventoOutro: txt(ev.tipoEventoOutro),
    horaInicio: txt(ev.horario), horaFim: txt(ev.horarioFim),
    espaco: txt(ev.espaco ?? ev.local),
    cep: txt(ev.cep), logradouro: txt(ev.logradouro), numero: txt(ev.numero), complemento: txt(ev.complemento),
    bairro: txt(ev.bairro), cidade: txt(ev.cidade), uf: txt(ev.uf),
    tipoServico: lista(ev.tipoServico), tipoServicoObs: txt(ev.tipoServicoObs),
    restricoes: lista(ev.restricoes), restricoesObs: txt(ev.restricoesObs),
    bebidas: lista(ev.bebidas), bebidasObs: txt(ev.bebidasObs),
    cerimonial: txt(ev.cerimonial),
  };
  // O tipo escrito à mão: acha o da lista pelo nome; sem ele, fica o texto.
  if (!e.tipoEventoId && txt(ev.tipoEvento)) {
    const achado = tipos.find((t) => semAcento(t.nome) === semAcento(txt(ev.tipoEvento)));
    if (achado) e.tipoEventoId = achado.id;
    else e.tipoEventoLivre = txt(ev.tipoEvento);
  }
  // O tipo de serviço antigo era o "tipo de recepção", em texto.
  if (e.tipoServico.length === 0 && !ev.tipoServico && txt(ev.tipoRecepcao)) e.tipoServico = [txt(ev.tipoRecepcao)];
  return e;
}

/** O nome do tipo de evento que a proposta mostra ("Outro" mostra o que foi escrito). */
export function nomeDoTipo(e: EventoDoOrcamento, tipos: TipoEvento[]): string {
  if (!e.tipoEventoId) return txt(e.tipoEventoLivre);
  const nome = tipos.find((t) => t.id === e.tipoEventoId)?.nome ?? '';
  return ehOutro(nome) ? txt(e.tipoEventoOutro) || nome : nome;
}

/** "Glúten, Lactose. Prima com alergia a camarão": a linha das restrições. */
export const linhaDasRestricoes = (itens: string[] | undefined, obs: string | undefined): string =>
  [(itens ?? []).join(', '), txt(obs)].filter(Boolean).join('. ');

/**
 * O evento como a proposta guarda: os campos do evento (para reabrir a aba) e
 * os prontos para mostrar (tipo, horários, local, cidade, recepção), que são
 * os que os modelos e a impressão leem.
 */
export function comoEventoDaProposta(e: EventoDoOrcamento, tipos: TipoEvento[]): EventoDaProposta {
  const local = [txt(e.espaco), [txt(e.logradouro), txt(e.numero)].filter(Boolean).join(', '), txt(e.complemento), txt(e.bairro)]
    .filter(Boolean).join(', ');
  const recepcao = e.tipoServico.length > 0 ? e.tipoServico.join(', ') : txt(e.tipoServicoObs);
  const bruto: EventoDaProposta = {
    tipoEventoId: e.tipoEventoId, tipoEventoOutro: e.tipoEventoOutro, tipoEvento: nomeDoTipo(e, tipos),
    horario: e.horaInicio, horarioFim: e.horaFim,
    espaco: e.espaco, cep: e.cep, logradouro: e.logradouro, numero: e.numero, complemento: e.complemento,
    bairro: e.bairro, cidade: e.cidade, uf: e.uf, local,
    tipoServico: e.tipoServico, tipoServicoObs: e.tipoServicoObs, tipoRecepcao: recepcao,
    restricoes: e.restricoes, restricoesObs: e.restricoesObs,
    bebidas: e.bebidas, bebidasObs: e.bebidasObs,
    cerimonial: e.cerimonial,
  };
  // O vazio fica de fora (o jsonb não guarda campo vazio, como o definirEvento).
  const limpo: Record<string, unknown> = {};
  Object.entries(bruto).forEach(([k, v]) => {
    if (Array.isArray(v) ? v.length > 0 : txt(v as string) !== '') limpo[k] = Array.isArray(v) ? v : (v as string).trim();
  });
  return limpo as EventoDaProposta;
}

/** O visual com o evento da aba dentro (o que a tela mostra e o Salvar grava). */
export const visualComEvento = (v: PropostaVisual, e: EventoDoOrcamento, tipos: TipoEvento[]): PropostaVisual =>
  ({ ...v, evento: comoEventoDaProposta(e, tipos) });

/**
 * O negócio escolhido depois de já ter escrito o evento: vale o do negócio, e
 * o que estava escrito só completa o que o negócio não tem.
 */
export function mesclarEventos(doNegocio: EventoDoOrcamento, escrito: EventoDoOrcamento): EventoDoOrcamento {
  const r = { ...doNegocio };
  (Object.keys(r) as (keyof EventoDoOrcamento)[]).forEach((k) => {
    const v = r[k];
    const vazio = Array.isArray(v) ? v.length === 0 : txt(v) === '';
    if (vazio) (r as Record<string, unknown>)[k] = escrito[k];
  });
  // O endereço vai inteiro: um pedaço de cada lado faria um endereço que não existe.
  const temEndereco = (e: EventoDoOrcamento) => !!(e.cep || e.logradouro || e.cidade || e.bairro || e.numero);
  if (temEndereco(doNegocio)) {
    (['cep', 'logradouro', 'numero', 'complemento', 'bairro', 'cidade', 'uf'] as const).forEach((k) => { r[k] = doNegocio[k]; });
  }
  return r;
}

/** Os horários que a proposta exige (pedido de 06/10/2026, no gerador). */
export const faltaNoEvento = (e: EventoDoOrcamento | null) => ({
  inicio: !!e && !horaCompleta(e.horaInicio),
  fim: !!e && !horaCompleta(e.horaFim),
});

/** A operação completa o local que o evento ainda não tem. */
export function completarComOperacao(e: EventoDoOrcamento, op: Pick<Operacao, 'local_evento'>): EventoDoOrcamento {
  const semLocal = !txt(e.espaco) && !enderecoDoEvento(e);
  return semLocal && txt(op.local_evento) ? { ...e, espaco: txt(op.local_evento) } : e;
}

// ── Leituras ────────────────────────────────────────────────────────────────

export interface NegocioDoEvento {
  lead: Lead;
  ficha: LeadFicha | null;
}

/** O negócio e a ficha dele. */
export async function carregarNegocio(leadId: string): Promise<NegocioDoEvento | null> {
  const [{ data, error }, ficha] = await Promise.all([
    db().from('fato_lead').select('*').eq('id', leadId).maybeSingle(),
    getFicha(leadId),
  ]);
  if (error) throw error;
  if (!data) return null;
  return { lead: data as unknown as Lead, ficha };
}

/** As restrições e as preferências do cadastro do cliente (as do evento ficam no negócio). */
export interface ClienteDoEvento {
  id: string;
  nome: string;
  telefone: string;
  email: string;
  restricoes: string[];
  restricoesObs: string;
  preferencias: string;
}

export async function carregarClienteDoEvento(clienteId: string): Promise<ClienteDoEvento | null> {
  const c: Cliente | null = await getCliente(clienteId);
  if (!c) return null;
  return {
    id: c.id, nome: c.nome ?? '', telefone: c.telefone ?? '', email: c.email ?? '',
    restricoes: lista(c.restricoes), restricoesObs: txt(c.restricoes_obs), preferencias: txt(c.preferencias),
  };
}

export const tiposDeEvento = (empresaId: string): Promise<TipoEvento[]> => listarTiposEvento(empresaId);

/**
 * A operação deste evento: a do negócio ou, sem negócio, a do cliente na mesma
 * data. Quem não enxerga as operações (o RLS devolve vazio ou recusa) fica sem.
 */
export async function operacaoDoEvento(alvo: { leadId: string | null; clienteId: string | null; data: string | null }): Promise<Operacao | null> {
  try {
    if (alvo.leadId) return await getOperacaoDoNegocio(alvo.leadId);
    if (alvo.clienteId && alvo.data) {
      const dia = alvo.data.slice(0, 10);
      const ops = await getOperacoesDoCliente(alvo.clienteId);
      return ops.find((o) => !ehOperacaoDeDegustacao(o) && (o.event_date ?? '').slice(0, 10) === dia) ?? null;
    }
  } catch {
    return null;
  }
  return null;
}

// ── Gravação no negócio ─────────────────────────────────────────────────────

const CAMPOS_DA_FICHA = [
  'horaInicio', 'horaFim', 'cep', 'logradouro', 'numero', 'complemento', 'bairro', 'cidade', 'uf',
  'tipoServico', 'tipoServicoObs', 'restricoes', 'restricoesObs', 'bebidas', 'bebidasObs',
] as const;

const igual = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const ouNulo = (v: string) => (txt(v) === '' ? null : txt(v));

/**
 * Devolve ao negócio o que mudou no evento (só o que mudou: a ficha é gravada
 * campo a campo, o upsert não toca no resto). A etapa não vai: a trava do
 * "Novo lead" (lead_exige_coleta) só olha quando a etapa muda, e aqui ela não
 * muda. Devolve true quando gravou alguma coisa.
 */
export async function gravarNoNegocio(args: {
  lead: Pick<Lead, 'id' | 'empresa_id' | 'cliente_id'>;
  antes: EventoDoOrcamento;
  depois: EventoDoOrcamento;
  tipos: TipoEvento[];
}): Promise<boolean> {
  const { lead, antes, depois, tipos } = args;
  const ficha: Partial<LeadFicha> = {};
  const mudou = (k: (typeof CAMPOS_DA_FICHA)[number]) => !igual(antes[k], depois[k]);
  if (mudou('horaInicio')) ficha.hora_inicio = horaCompleta(depois.horaInicio) ? depois.horaInicio : null;
  if (mudou('horaFim')) ficha.hora_fim = horaCompleta(depois.horaFim) ? depois.horaFim : null;
  (['cep', 'logradouro', 'numero', 'complemento', 'bairro', 'cidade', 'uf'] as const).forEach((k) => {
    if (mudou(k)) ficha[k] = ouNulo(depois[k]);
  });
  if (mudou('tipoServico')) ficha.tipo_servico = depois.tipoServico;
  if (mudou('tipoServicoObs')) ficha.tipo_servico_obs = ouNulo(depois.tipoServicoObs);
  if (mudou('restricoes')) ficha.restricoes = depois.restricoes;
  if (mudou('restricoesObs')) ficha.restricoes_obs = ouNulo(depois.restricoesObs);
  if (mudou('bebidas')) ficha.bebidas = depois.bebidas;
  if (mudou('bebidasObs')) ficha.bebidas_obs = ouNulo(depois.bebidasObs);

  const local = localDoNegocio(depois);
  const nomeDoEscolhido = tipos.find((t) => t.id === depois.tipoEventoId)?.nome ?? '';
  const mudouNoLead = antes.tipoEventoId !== depois.tipoEventoId || antes.tipoEventoOutro !== depois.tipoEventoOutro
    || localDoNegocio(antes) !== local;

  let gravou = false;
  // A ficha primeiro, como no LeadForm.
  if (Object.keys(ficha).length > 0) {
    await salvarFicha({ ...ficha, lead_id: lead.id, empresa_id: lead.empresa_id });
    gravou = true;
  }
  if (mudouNoLead) {
    await salvarLead({
      id: lead.id,
      empresa_id: lead.empresa_id,
      cliente_id: lead.cliente_id,
      tipo_evento_id: depois.tipoEventoId || null,
      // Só grava o texto livre quando o tipo é "Outro" (a regra do negócio).
      tipo_evento_outro: ehOutro(nomeDoEscolhido) ? ouNulo(depois.tipoEventoOutro) : null,
      local_evento: ouNulo(local),
    });
    gravou = true;
  }
  return gravou;
}

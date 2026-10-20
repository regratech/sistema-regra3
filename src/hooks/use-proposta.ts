// A proposta para o cliente de um orçamento (16/10/2026): tudo o que a tela da
// proposta e a impressão precisam, lido de uma vez pelo id do orçamento. O
// orçamento (pratos, convidados, data e preço), o visual gravado (ou um vazio),
// o cliente (nome, telefone e e-mail), o nome do buffet no cadastro e o perfil
// do buffet nas propostas. O perfil fica numa consulta só dele: a janela
// "Perfil do buffet nas propostas" salva e a tela já mostra o novo.
//
// As fotos ficam num bucket privado: os endereços são links assinados, pedidos
// só para os caminhos que ainda não têm (as fotos enviadas durante a edição
// entram sem a prévia piscar com links novos para as antigas).
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { db } from '@/integrations/supabase/client';
import { calcularOrcamento, type FuncaoDaEquipe, type ItemDoOrcamento, type Orcamento, type Resultado } from '@/lib/precificacao';
import { buscarOrcamento } from '@/lib/precificacao-store';
import { formatarTelefone } from '@/lib/telefone';
import { montarDadosDaProposta } from '@/proposta/montar';
import { carregarNegocio, eventoDaProposta, eventoDoNegocio, visualComEvento } from '@/lib/evento-do-orcamento';
import {
  buscarPerfilDoBuffet, buscarPropostaVisual, enderecosDasFotos, propostaVazia,
  type PerfilDoBuffet, type PropostaVisual,
} from '@/lib/proposta-store';

/* eslint-disable @typescript-eslint/no-explicit-any */

export interface ClienteDaProposta {
  nome: string;
  telefone: string;
  email: string;
}

export interface PropostaCarregada {
  orcamento: Orcamento;
  itens: ItemDoOrcamento[];
  equipe: FuncaoDaEquipe[];
  resultado: Resultado;
  /** O preço do orçamento (sem os adicionais da proposta). */
  preco: number;
  /** O visual gravado; um vazio quando a proposta ainda não foi salva. */
  visual: PropostaVisual;
  /** true = já existe proposta gravada para este orçamento. */
  gravada: boolean;
  cliente: ClienteDaProposta;
  /** O nome do buffet no cadastro (o perfil da proposta pode ter outro). */
  nomeDoBuffet: string;
}

const SEM_CLIENTE: ClienteDaProposta = { nome: '', telefone: '', email: '' };

/** O cliente do orçamento: o dele ou, só com o negócio, o do negócio. */
async function clienteDoOrcamento(o: Orcamento): Promise<ClienteDaProposta> {
  let clienteId = o.cliente_id;
  if (!clienteId && o.lead_id) {
    const { data } = await db().from('fato_lead').select('*').eq('id', o.lead_id).maybeSingle();
    clienteId = (data as any)?.cliente_id ?? null;
  }
  if (!clienteId) return SEM_CLIENTE;
  // * e não a lista: o e-mail pode não existir em todo cadastro antigo.
  const { data, error } = await db().from('dim_cliente').select('*').eq('id', clienteId).maybeSingle();
  if (error || !data) return SEM_CLIENTE;
  const c = data as any;
  return { nome: c.nome ?? '', telefone: c.telefone ?? '', email: c.email ?? '' };
}

/** O nome do buffet no cadastro (public.empresa); a Regra 3 não tem. */
export async function nomeDoBuffet(empresaId: string | null): Promise<string> {
  if (!empresaId) return 'Regra 3';
  const { data } = await db().from('empresa').select('*').eq('id', empresaId).maybeSingle();
  return ((data as any)?.nome as string | undefined) ?? '';
}

/**
 * Com negócio, o evento da proposta é o do negócio de agora (pedido da dona,
 * 16/10/2026: o que mudou no negócio depois do Salvar também sai no PDF). Sem
 * conseguir ler o negócio, vale a cópia gravada na proposta.
 */
async function comEventoDoNegocio(o: Orcamento, visual: PropostaVisual): Promise<PropostaVisual> {
  if (!o.lead_id) return visual;
  try {
    const negocio = await carregarNegocio(o.lead_id);
    if (!negocio) return visual;
    const tipoId = negocio.lead.tipo_evento_id;
    const { data } = tipoId
      ? await db().from('dim_tipo_evento').select('*').eq('id', tipoId).maybeSingle()
      : { data: null };
    const tipos = data ? [{ id: (data as any).id as string, nome: ((data as any).nome as string) ?? '' }] : [];
    const cerimonial = eventoDaProposta(visual.evento, tipos).cerimonial;
    return visualComEvento(visual, eventoDoNegocio(negocio.lead, negocio.ficha, cerimonial), tipos);
  } catch {
    return visual;
  }
}

export async function carregarProposta(orcamentoId: string): Promise<PropostaCarregada | null> {
  const completo = await buscarOrcamento(orcamentoId);
  if (!completo) return null;
  const { orcamento, itens, equipe } = completo;
  const [visual, cliente, nome] = await Promise.all([
    buscarPropostaVisual(orcamentoId),
    clienteDoOrcamento(orcamento),
    nomeDoBuffet(orcamento.empresa_id),
  ]);
  const resultado = calcularOrcamento(orcamento, itens, equipe);
  return {
    orcamento, itens, equipe, resultado,
    preco: resultado.cascata.preco,
    visual: await comEventoDoNegocio(orcamento, visual ?? propostaVazia(orcamentoId)),
    gravada: !!visual,
    cliente,
    nomeDoBuffet: nome,
  };
}

/**
 * Lê a proposta do orçamento. `habilitado`: a tela espera o escopo da
 * Precificação ficar pronto (o admin escolhendo o buffet); a impressão não.
 */
export function useProposta(orcamentoId: string | undefined, habilitado = true) {
  const carregada = useQuery({
    queryKey: ['prec', 'proposta', orcamentoId],
    enabled: habilitado && !!orcamentoId,
    // A tela guarda o que está sendo editado: não relê sozinha por baixo.
    staleTime: Infinity,
    queryFn: () => carregarProposta(orcamentoId!),
  });
  const empresaId = carregada.data?.orcamento.empresa_id ?? null;
  const perfil = usePerfilDoBuffet(empresaId, !!carregada.data);
  return { carregada, perfil };
}

/** O perfil do buffet nas propostas (nulo = ainda não cadastrado, ou a Regra 3). */
export function usePerfilDoBuffet(empresaId: string | null, habilitado = true) {
  return useQuery({
    queryKey: ['prec', 'perfil-buffet', empresaId],
    enabled: habilitado && !!empresaId,
    queryFn: () => buscarPerfilDoBuffet(empresaId!),
  });
}

/** Todos os caminhos de foto do visual e do perfil (logo), sem repetir. */
export function caminhosDasFotos(visual: PropostaVisual | null, perfil: PerfilDoBuffet | null | undefined): string[] {
  const caminhos = new Set<string>();
  const por = (c: string | null | undefined) => { if (c) caminhos.add(c); };
  if (visual) {
    Object.values(visual.fotos).forEach(por);
    visual.momentos.forEach((m) => m.fotos.forEach(por));
    Object.values(visual.adicionais).forEach((a) => por(a.foto));
  }
  por(perfil?.logo);
  return [...caminhos].sort();
}

/**
 * Os endereços assinados das fotos. Pede só os caminhos que faltam e guarda os
 * que já tem; `urlDaFoto` é o que os modelos recebem (`ApoioDoModelo`): sem o
 * endereço ainda, devolve o próprio caminho (a foto do modelo já é endereço).
 */
export function useEnderecosDasFotos(caminhos: string[]) {
  const [mapa, setMapa] = useState<Record<string, string>>({});
  // Os caminhos que já tiveram resposta (com link ou sem): a impressão espera todos.
  const [respondidos, setRespondidos] = useState<Record<string, true>>({});
  const pedidos = useRef(new Set<string>());
  const chave = caminhos.join('|');
  useEffect(() => {
    const faltam = caminhos.filter((c) => !pedidos.current.has(c));
    if (faltam.length === 0) return;
    faltam.forEach((c) => pedidos.current.add(c));
    const responder = () => setRespondidos((r) => ({ ...r, ...Object.fromEntries(faltam.map((c) => [c, true as const])) }));
    // Sem cancelar na troca: o link pedido serve para a lista seguinte também.
    enderecosDasFotos(faltam)
      .then((novos) => { setMapa((m) => ({ ...m, ...novos })); responder(); })
      // Sem o link, o caminho volta para a fila: a próxima mudança tenta de novo.
      .catch(() => { faltam.forEach((c) => pedidos.current.delete(c)); responder(); });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chave]);
  const urlDaFoto = useCallback((arquivo: string) => mapa[arquivo] ?? arquivo, [mapa]);
  const prontas = caminhos.every((c) => respondidos[c]);
  return useMemo(() => ({ mapa, urlDaFoto, prontas }), [mapa, urlDaFoto, prontas]);
}

/** Data de hoje no relógio do computador, "AAAA-MM-DD" (a linha de data da carta). */
export function hojeNoComputador(agora = new Date()): string {
  const dois = (n: number) => String(n).padStart(2, '0');
  return `${agora.getFullYear()}-${dois(agora.getMonth() + 1)}-${dois(agora.getDate())}`;
}

/** Nome do PDF que o navegador sugere: "Proposta - Ana - Casamento". */
export function nomeDoPdf(doc: 'proposta' | 'resumo', cliente: string, orcamento: string): string {
  return [doc === 'resumo' ? 'Resumo' : 'Proposta', cliente.trim(), orcamento.trim()].filter(Boolean).join(' - ');
}

/** O que a proposta precisa do orçamento: o carregado ou, na aba do orçamento, o que está na tela. */
export type BaseDaProposta = Pick<PropostaCarregada, 'orcamento' | 'itens' | 'preco' | 'cliente' | 'nomeDoBuffet'>;

/** A proposta montada para a tela e para a impressão (o perfil e o cliente com o telefone já formatado). */
export function dadosDaProposta(c: BaseDaProposta, visual: PropostaVisual, perfil: PerfilDoBuffet | null, hoje: string) {
  return montarDadosDaProposta({
    orcamento: c.orcamento,
    itens: c.itens,
    preco: c.preco,
    visual,
    perfil: perfil ? { ...perfil, telefone: formatarTelefone(perfil.telefone) || perfil.telefone } : null,
    nomeDoBuffet: c.nomeDoBuffet,
    cliente: { ...c.cliente, telefone: formatarTelefone(c.cliente.telefone) || c.cliente.telefone },
    hoje,
  });
}

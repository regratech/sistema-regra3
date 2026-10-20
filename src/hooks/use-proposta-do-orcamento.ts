// A proposta dentro do orçamento (pedido da dona, 16/10/2026: "coloca as abas
// de montar proposta já aqui no orçamento porque aí ele já escolhe tudo"). As
// abas Evento, Adicionais, Resumo e Visual e PDF da tela do orçamento usam
// este estado: o visual da proposta (prec_proposta) e o evento costurado com o
// negócio, o cliente e a operação (src/lib/evento-do-orcamento.ts).
//
// O orçamento (pratos, convidados, data, preço) não mora aqui: a tela passa o
// que está nela, ao vivo, e o que muda na aba Orçamento já aparece no Resumo e
// no Visual. O Salvar do orçamento chama `gravar` depois de gravar o orçamento
// (também no orçamento novo, assim que ele ganha o id).
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  buscarPropostaVisual, propostaVazia, salvarPropostaVisual, type PropostaVisual,
} from '@/lib/proposta-store';
import {
  carregarClienteDoEvento, carregarNegocio, completarComOperacao, eventoDaProposta, eventoDoNegocio, gravarNoNegocio,
  mesclarEventos, operacaoDoEvento, tiposDeEvento, visualComEvento, type EventoDoOrcamento,
} from '@/lib/evento-do-orcamento';
import { nomeDoBuffet, usePerfilDoBuffet } from '@/hooks/use-proposta';
import type { TipoEvento } from '@/lib/crm';

const SEM_TIPOS: TipoEvento[] = [];

export interface EntradaDaPropostaDoOrcamento {
  /** null = orçamento novo, ainda sem id. */
  orcamentoId: string | null;
  empresaId: string | null;
  leadId: string | null;
  clienteId: string | null;
  dataEvento: string | null;
  /** O escopo da Precificação está pronto (o admin já escolheu o buffet). */
  pronto: boolean;
}

export function usePropostaDoOrcamento({ orcamentoId, empresaId, leadId, clienteId, dataEvento, pronto }: EntradaDaPropostaDoOrcamento) {
  const qc = useQueryClient();

  // ── O que se lê ──
  const visualQ = useQuery({
    queryKey: ['prec', 'proposta-visual', orcamentoId ?? 'novo'],
    enabled: pronto,
    // A tela guarda o que está sendo editado: não relê sozinha por baixo.
    staleTime: Infinity,
    queryFn: () => (orcamentoId ? buscarPropostaVisual(orcamentoId) : Promise.resolve(null)),
  });
  const perfilQ = usePerfilDoBuffet(empresaId, pronto);
  const nomeQ = useQuery({ queryKey: ['prec', 'nome-do-buffet', empresaId], enabled: pronto, queryFn: () => nomeDoBuffet(empresaId) });
  // As listas do sistema (os mesmos tipos de evento do negócio).
  const tiposQ = useQuery({
    queryKey: ['prec', 'tipos-evento', empresaId], enabled: pronto && !!empresaId, staleTime: 10 * 60_000,
    queryFn: () => tiposDeEvento(empresaId!),
  });
  const tipos = tiposQ.data ?? SEM_TIPOS;
  const negocioQ = useQuery({
    queryKey: ['prec', 'negocio-do-evento', leadId], enabled: pronto && !!leadId, queryFn: () => carregarNegocio(leadId!),
  });
  const clienteDoEvento = clienteId ?? negocioQ.data?.lead.cliente_id ?? null;
  const clienteQ = useQuery({
    queryKey: ['prec', 'cliente-do-evento', clienteDoEvento], enabled: pronto && !!clienteDoEvento,
    queryFn: () => carregarClienteDoEvento(clienteDoEvento!),
  });
  const dia = dataEvento ? dataEvento.slice(0, 10) : null;
  const operacaoQ = useQuery({
    queryKey: ['prec', 'operacao-do-evento', leadId, leadId ? null : clienteDoEvento, leadId ? null : dia],
    enabled: pronto && !!empresaId && (!!leadId || (!!clienteDoEvento && !!dia)),
    queryFn: () => operacaoDoEvento({ leadId, clienteId: clienteDoEvento, data: dia }),
  });

  // ── O que se edita ──
  const [visual, setVisual] = useState<PropostaVisual | null>(null);
  const [gravadoVisual, setGravadoVisual] = useState('');
  const [gravada, setGravada] = useState(false);
  const [evento, setEvento] = useState<EventoDoOrcamento | null>(null);
  const [gravadoEvento, setGravadoEvento] = useState('');
  // O negócio de onde o evento veio, e o evento como estava nele (o Salvar só
  // devolve ao negócio o que mudou).
  const eventoDe = useRef<string | null>(null);
  const doNegocio = useRef<EventoDoOrcamento | null>(null);
  const operacaoUsada = useRef<string | null>(null);

  // O admin trocou de buffet com o orçamento novo aberto: recomeça.
  const empresaAntes = useRef(empresaId);
  useEffect(() => {
    if (empresaAntes.current === empresaId) return;
    empresaAntes.current = empresaId;
    if (!orcamentoId) { setVisual(null); setEvento(null); eventoDe.current = null; doNegocio.current = null; operacaoUsada.current = null; }
  }, [empresaId, orcamentoId]);

  // Começa quando o visual, os tipos e (com negócio) o negócio chegaram.
  const tiposProntos = !empresaId || tiposQ.isSuccess || tiposQ.isError;
  const negocioPronto = !leadId || negocioQ.isSuccess || negocioQ.isError;
  useEffect(() => {
    if (visual || !visualQ.isSuccess || !tiposProntos || !negocioPronto) return;
    const v = visualQ.data ?? propostaVazia(orcamentoId ?? '');
    const daProposta = eventoDaProposta(v.evento, tipos);
    const neg = leadId && negocioQ.data ? eventoDoNegocio(negocioQ.data.lead, negocioQ.data.ficha, daProposta.cerimonial) : null;
    const ev = neg ?? daProposta;
    setVisual(v);
    setGravadoVisual(JSON.stringify(v));
    setGravada(!!visualQ.data);
    setEvento(ev);
    setGravadoEvento(JSON.stringify(ev));
    eventoDe.current = neg ? leadId : null;
    doNegocio.current = neg;
  }, [visual, visualQ.isSuccess, visualQ.data, tiposProntos, negocioPronto, tipos, leadId, negocioQ.data, orcamentoId]);

  // Trocou o negócio na aba Orçamento: o evento passa a ser o do negócio novo,
  // e o que já estava escrito completa o que ele não tem.
  useEffect(() => {
    if (!visual || !evento || leadId === eventoDe.current) return;
    if (!leadId) { eventoDe.current = null; doNegocio.current = null; return; }
    if (!negocioQ.isSuccess || !negocioQ.data || negocioQ.data.lead.id !== leadId) return;
    const neg = eventoDoNegocio(negocioQ.data.lead, negocioQ.data.ficha, evento.cerimonial);
    eventoDe.current = leadId;
    doNegocio.current = neg;
    setEvento(mesclarEventos(neg, evento));
  }, [visual, evento, leadId, negocioQ.isSuccess, negocioQ.data]);

  // A operação completa o local vazio (uma vez por operação).
  const operacao = operacaoQ.data ?? null;
  useEffect(() => {
    if (!evento || !operacao || operacaoUsada.current === operacao.id) return;
    // Com negócio, espera o evento ser o do negócio.
    if (leadId && eventoDe.current !== leadId) return;
    operacaoUsada.current = operacao.id;
    const completo = completarComOperacao(evento, operacao);
    if (completo !== evento) setEvento(completo);
  }, [evento, operacao, leadId]);

  /** O visual com o evento da aba: o que a prévia, o resumo e o Salvar usam. */
  const visualEfetivo = useMemo(
    () => (visual && evento ? visualComEvento(visual, evento, tipos) : null),
    [visual, evento, tipos],
  );
  const mudouVisual = !!visual && JSON.stringify(visual) !== gravadoVisual;
  const mudouEvento = !!evento && JSON.stringify(evento) !== gravadoEvento;
  const mudou = mudouVisual || mudouEvento;

  /**
   * Grava a proposta do orçamento `idDoOrcamento` (o de agora, ou o novo da
   * nova versão) e devolve ao negócio o que mudou no evento. Os erros voltam
   * em texto: o orçamento já foi gravado, e quem chama avisa.
   */
  const gravar = useCallback(async (idDoOrcamento: string): Promise<string[]> => {
    if (!visual || !evento) return [];
    const erros: string[] = [];
    const negocio = negocioQ.data;
    if (leadId && negocio && doNegocio.current && eventoDe.current === leadId) {
      try {
        const gravou = await gravarNoNegocio({ lead: negocio.lead, antes: doNegocio.current, depois: evento, tipos });
        doNegocio.current = evento;
        if (gravou) {
          // O negócio, o quadro do funil, a ficha e a lista do orçamento ficam sabendo.
          void qc.invalidateQueries({ queryKey: ['crm', 'leads'] });
          void qc.invalidateQueries({ queryKey: ['crm', 'ficha', leadId] });
          void qc.invalidateQueries({ queryKey: ['crm', 'fichas-coleta'] });
          void qc.invalidateQueries({ queryKey: ['prec', 'negocios'] });
          void qc.invalidateQueries({ queryKey: ['prec', 'negocio-do-evento', leadId] });
        }
      } catch (e) {
        erros.push(`O evento não foi para o negócio: ${(e as Error).message}`);
      }
    }
    // A proposta só é gravada quando existe ou mudou (o orçamento que é só
    // uma conta não ganha proposta vazia).
    if (gravada || mudouVisual || mudouEvento) {
      const salvo: PropostaVisual = { ...visualComEvento(visual, evento, tipos), orcamento_id: idDoOrcamento };
      try {
        await salvarPropostaVisual(salvo);
        setVisual(salvo);
        setGravadoVisual(JSON.stringify(salvo));
        setGravada(true);
        // A memória da tela fica com o salvo: o orçamento novo, ao ganhar o id, não relê.
        qc.setQueryData(['prec', 'proposta-visual', idDoOrcamento], salvo);
        void qc.invalidateQueries({ queryKey: ['prec', 'proposta', idDoOrcamento] });
      } catch (e) {
        erros.push(`A proposta não foi salva: ${(e as Error).message}`);
      }
    }
    setGravadoEvento(JSON.stringify(evento));
    return erros;
  }, [visual, evento, negocioQ.data, leadId, tipos, qc, gravada, mudouVisual, mudouEvento]);

  const carregando = !visual || !evento;
  const erro = (visualQ.error as Error | null) ?? null;

  return {
    visual, setVisual, evento, setEvento, visualEfetivo,
    mudou, gravada, gravar, carregando, erro,
    tipos, tiposCarregados: tiposQ.isSuccess,
    perfil: perfilQ.data ?? null,
    nomeDoBuffet: nomeQ.data ?? '',
    cliente: clienteQ.data ?? null,
    negocio: negocioQ.data ?? null,
    operacao,
  };
}

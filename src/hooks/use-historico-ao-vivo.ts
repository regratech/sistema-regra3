// O histórico do negócio ao vivo (pedido do dono, 29/09/2026: "Quero que
// apareça quando ele troca de status e quem trocou").
//
// A troca de etapa já ia para public.lead_evento com autor e cargo. O que
// faltava era a aba aberta ficar sabendo: quem mudou foi outra pessoa, o
// agente de IA, um gatilho do servidor ou o mesmo usuário em outra aba. A
// tela só via a mudança depois de fechar e abrir.
//
// Aqui a aba assina os avisos do Supabase Realtime de lead_evento, só deste
// negócio. O aviso não traz a tela pronta: ele só diz "mudou o histórico".
// Quem busca de novo é o React Query, com a RLS de sempre. O Realtime também
// aplica a RLS de select antes de entregar o aviso, então ninguém passa a
// enxergar o negócio de outro buffet. O molde é o use-acoes-ao-vivo.
//
// Diferente das ações, aqui não se espera a pessoa parar de digitar: o
// histórico não é copiado para nenhum campo editável (o rascunho do registro
// vive à parte), então buscar de novo não apaga o que está sendo escrito.
import { useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { esperaDaRajada } from '@/lib/acoes-ao-vivo';

/**
 * Espera curta para juntar a rajada numa busca só: salvar o negócio grava a
 * etapa e os campos na mesma transação. Cada linha é um aviso.
 */
export const ESPERA_DO_HISTORICO_MS = 300;

/**
 * O supabase-js devolve o canal que já existe com o mesmo nome. Duas abas do
 * histórico abertas (ou o diálogo que fecha e abre de novo antes da limpeza)
 * dividiriam o canal: a limpeza de uma derrubaria o da outra. Cada instância
 * leva o seu número.
 */
let sequencia = 0;

type Canal = ReturnType<typeof supabase.channel>;

/** Solta o canal sem deixar erro nenhum escapar: ele pode já ter caído. */
function soltar(canal: Canal) {
  try {
    void Promise.resolve(supabase.removeChannel(canal)).catch(() => {});
  } catch {
    /* o canal já caiu: não há o que limpar */
  }
}

export function useHistoricoAoVivo(leadId: string | undefined) {
  const qc = useQueryClient();

  useEffect(() => {
    if (!leadId) return;

    let timer: ReturnType<typeof setTimeout> | undefined;
    let inicioDaRajada = 0;
    let jaConectou = false;
    // Um aviso que chegue no meio da limpeza não agenda busca para a aba fechada.
    let ativo = true;

    function atualizar() {
      timer = undefined;
      inicioDaRajada = 0;
      // Só a chave do histórico, nunca ['crm', 'leads'] inteira: o diálogo do
      // negócio aberto seria recarregado por baixo de quem está editando.
      void qc.invalidateQueries({ queryKey: ['crm', 'leads', 'historico', leadId] });
    }

    function agendar() {
      if (!ativo) return;
      if (!inicioDaRajada) inicioDaRajada = Date.now();
      clearTimeout(timer);
      // O teto das ações vale aqui também: um fluxo sem fim de avisos não
      // empurra a busca para sempre.
      timer = setTimeout(atualizar, Math.min(ESPERA_DO_HISTORICO_MS, esperaDaRajada(Date.now() - inicioDaRajada)));
    }

    let canal: Canal | undefined;
    try {
      sequencia += 1;
      canal = supabase.channel(`historico-ao-vivo:${leadId}:${sequencia}`);
      canal
        .on(
          'postgres_changes' as never,
          // O '*' cobre o insert (o registro novo) e o update (a interação
          // apagada do cadastro). A tabela não tem delete.
          { event: '*', schema: 'public', table: 'lead_evento', filter: `lead_id=eq.${leadId}` } as never,
          agendar as never,
        )
        .subscribe((status) => {
          if (status !== 'SUBSCRIBED') return;
          // RECONEXÃO: o que mudou com o socket fora do ar (celular bloqueado,
          // wi-fi trocado) não fica guardado, então ao voltar busca de novo.
          // Na PRIMEIRA conexão não: a aba acabou de buscar.
          if (jaConectou) agendar();
          jaConectou = true;
        });
    } catch (e) {
      // Sem o Realtime a aba segue como antes: busca ao abrir, sem ao vivo.
      console.warn('Histórico sem atualização ao vivo', e);
      if (canal) soltar(canal);
      canal = undefined;
    }

    return () => {
      ativo = false;
      clearTimeout(timer);
      if (canal) soltar(canal);
    };
  }, [leadId, qc]);
}

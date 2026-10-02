// As conversas ao vivo: a mensagem que o cliente manda, e a que a equipe
// responde pelo celular, aparecem na tela sem ninguém recarregar.
//
// Molde do use-acoes-ao-vivo e do use-historico-ao-vivo: o aviso do Supabase
// Realtime não traz a tela pronta, ele só diz "mexeram na conversa X". Quem
// busca de novo é o React Query, com a RLS de sempre. O Realtime aplica a
// mesma policy de select antes de entregar o aviso, e o filtro por buffet
// abaixo só economiza avisos: quem garante que um buffet não vê o outro é a
// RLS, nas duas pontas.
//
// Montado SÓ na tela de Conversas, não no App inteiro: fora dela ninguém
// precisa dos avisos, e um sincronismo de centenas de mensagens não pode
// custar buscas em quem está no Financeiro.
//
// Diferente das ações, aqui não se espera a pessoa parar de digitar: nada da
// central vai para campo editável (a busca da lista não é gravada).
//
// A troca de número chega como UPDATE em whatsapp_numero com outro telefone:
// além do número, busca de novo a lista (o "número atual" virou outro) e os
// números do buffet (o anterior entra no filtro).
import { useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { esperaDaRajada } from '@/lib/acoes-ao-vivo';
import { chavesConversas, type NumeroWhatsApp } from '@/lib/conversas';

/** O que o Realtime manda; só olhamos o necessário. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Aviso = { eventType?: string; new?: any };

type Canal = ReturnType<typeof supabase.channel>;

/**
 * O supabase-js devolve o canal que já existe com o mesmo nome: a tela que
 * desmonta e monta de novo antes da limpeza dividiria o canal, e a limpeza de
 * uma derrubaria o da outra. Cada instância leva o seu número.
 */
let sequencia = 0;

/** Solta o canal sem deixar erro nenhum escapar: ele pode já ter caído. */
function soltar(canal: Canal) {
  try {
    void Promise.resolve(supabase.removeChannel(canal)).catch(() => {});
  } catch {
    /* o canal já caiu: não há o que limpar */
  }
}

// As tabelas só crescem (INSERT e UPDATE): a central não apaga mensagem. O
// único delete é "Apagar conexão", em cascata: quem apagou invalida tudo pelo
// diálogo, e as outras telas abertas percebem pela ConversasPage, que lê o
// número de novo a cada minuto (o aviso de DELETE não passa pelo filtro do
// buffet e traria os ids de todos).
const EVENTOS = ['INSERT', 'UPDATE'] as const;

export function useConversasAoVivo(empresaId: string | null | undefined, ligado: boolean) {
  const qc = useQueryClient();

  useEffect(() => {
    if (!ligado || !empresaId) return;
    const empresa = empresaId;

    let timer: ReturnType<typeof setTimeout> | undefined;
    let inicioDaRajada = 0;
    let jaConectou = false;
    let ativo = true;
    // O que chegou desde a última busca. Juntar em conjuntos faz a rajada de
    // uma sincronização (centenas de mensagens da mesma conversa) virar UMA
    // busca por conversa, e não uma por mensagem.
    let tudo = false;
    let listas = false;
    let numero = false;
    let numeros = false;
    const conversas = new Set<string>();
    const mensagens = new Set<string>();

    function atualizar() {
      timer = undefined;
      inicioDaRajada = 0;
      if (tudo) {
        // Tudo do buffet, menos o acesso (que mora fora desta chave).
        void qc.invalidateQueries({ queryKey: chavesConversas.doBuffet(empresa) });
      } else {
        if (listas) void qc.invalidateQueries({ queryKey: chavesConversas.listas(empresa) });
        if (numero) void qc.invalidateQueries({ queryKey: chavesConversas.numero(empresa) });
        if (numeros) void qc.invalidateQueries({ queryKey: chavesConversas.numeros(empresa) });
        conversas.forEach((id) => void qc.invalidateQueries({ queryKey: chavesConversas.conversa(empresa, id) }));
        mensagens.forEach((id) => void qc.invalidateQueries({ queryKey: chavesConversas.mensagens(empresa, id) }));
      }
      tudo = listas = numero = numeros = false;
      conversas.clear();
      mensagens.clear();
    }

    function agendar() {
      if (!ativo) return;
      if (!inicioDaRajada) inicioDaRajada = Date.now();
      clearTimeout(timer);
      // O teto das ações vale aqui: um fluxo sem fim de avisos não empurra a
      // busca para sempre.
      timer = setTimeout(atualizar, esperaDaRajada(Date.now() - inicioDaRajada));
    }

    const receberConversa = (aviso: Aviso) => {
      // A conversa muda quando chega mensagem (o gatilho atualiza a prévia e a
      // hora): a lista reordena e a conversa aberta atualiza o cabeçalho.
      listas = true;
      if (aviso?.new?.id) conversas.add(String(aviso.new.id));
      agendar();
    };
    const receberMensagem = (aviso: Aviso) => {
      const conversa = aviso?.new?.conversa_id;
      if (conversa) mensagens.add(String(conversa));
      else tudo = true; // aviso sem a linha: melhor buscar tudo que perder a mensagem
      agendar();
    };
    const receberNumero = (aviso: Aviso) => {
      numero = true;
      // Troca de número: o celular conectado agora é outro. A lista do
      // "número atual" passa a ser a do novo e o filtro ganha o anterior. Só
      // o status mudando (conectando, QR, caiu) não mexe na lista. Sem o
      // telefone no aviso ou sem o número na tela, busca as duas por garantia.
      const novo = aviso?.new?.telefone;
      const antes = qc.getQueryData<NumeroWhatsApp | null>(chavesConversas.numero(empresa))?.telefone;
      if (novo === undefined || antes === undefined || novo !== antes) {
        listas = true;
        numeros = true;
      }
      agendar();
    };

    // Voltar para a aba: o celular bloqueado ou a aba esquecida podem ter
    // perdido avisos sem o socket perceber. Busca tudo de novo.
    const aoVoltar = () => {
      if (document.visibilityState !== 'visible') return;
      tudo = true;
      agendar();
    };
    document.addEventListener('visibilitychange', aoVoltar);

    let canal: Canal | undefined;
    try {
      sequencia += 1;
      canal = supabase.channel(`conversas-ao-vivo:${empresa}:${sequencia}`);
      const filtro = `empresa_id=eq.${empresa}`;
      const tabelas: Array<[string, (aviso: Aviso) => void]> = [
        ['whatsapp_conversa', receberConversa],
        ['whatsapp_mensagem', receberMensagem],
        ['whatsapp_numero', receberNumero],
      ];
      for (const [tabela, receber] of tabelas) {
        for (const evento of EVENTOS) {
          canal.on(
            'postgres_changes' as never,
            { event: evento, schema: 'public', table: tabela, filter: filtro } as never,
            receber as never,
          );
        }
      }
      canal.subscribe((status) => {
        if (status !== 'SUBSCRIBED') return;
        // RECONEXÃO: o que chegou com o socket fora do ar (wi-fi trocado,
        // celular bloqueado) não fica guardado. Na PRIMEIRA conexão não: a
        // tela acabou de buscar.
        if (jaConectou) {
          tudo = true;
          agendar();
        }
        jaConectou = true;
      });
    } catch (e) {
      // Sem o Realtime a tela segue: busca ao abrir e ao voltar para a aba.
      console.warn('Conversas sem atualização ao vivo', e);
      if (canal) soltar(canal);
      canal = undefined;
    }

    return () => {
      ativo = false;
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', aoVoltar);
      if (canal) soltar(canal);
    };
  }, [empresaId, ligado, qc]);
}

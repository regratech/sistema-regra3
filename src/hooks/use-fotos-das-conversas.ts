// As fotos dos contatos da lista.
//
// Quem procura a foto é o servidor (a ação `fotos` da whatsapp-instancia, que
// pergunta ao WhatsApp pelo número conectado e grava na conversa). A tela só
// diz quais conversas mostrou: ao chegar uma página da lista, junta as que
// estão sem foto que valha e sem busca nas últimas 24 horas (até 30) e pede
// UMA vez. Quando o pedido volta, a lista é buscada de novo e as fotos
// aparecem (o tempo real também avisa, conversa por conversa).
//
// Cada conversa é pedida no máximo uma vez enquanto a tela está aberta: se o
// servidor falhar ou não gravar a busca, a lista que volta continuaria
// "precisando de foto" e o pedido viraria um laço. Pelo mesmo motivo a foto
// que não carrega (o endereço morreu antes da hora) pede de novo uma vez só,
// com o aviso de que não abriu (sem ele o servidor pularia a conversa, porque
// a foto ainda está no prazo).
//
// As fotos que não carregam são juntadas num pedido só (as que falharem
// dentro de um segundo, até 30): numa rede que bloqueia as fotos do WhatsApp,
// a página inteira falha de uma vez, e um pedido por foto viraria dezenas de
// chamadas em paralelo, uma rajada de buscas pelo número do buffet. O
// próximo lote só sai depois que o anterior volta.
//
// Só com o número conectado: é por ele que o servidor pergunta ao WhatsApp.
// Desconectado, nada é marcado como pedido, e ao reconectar as conversas da
// tela entram no próximo pedido.
import { useCallback, useEffect, useRef } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  LIMITE_FOTOS, buscarFotos, chavesConversas, precisaDeFoto, type Conversa,
} from '@/lib/conversas';

/** Quanto se espera por outras fotos que não abriram antes de pedir o lote. */
export const ESPERA_DAS_FOTOS_QUE_FALHARAM_MS = 1_000;

export function useFotosDasConversas(
  empresa: string | null | undefined,
  ligado: boolean,
  conversas: Conversa[],
) {
  const qc = useQueryClient();
  const pedidas = useRef(new Set<string>());
  const refeitas = useRef(new Set<string>());
  // As fotos que não abriram e ainda não foram pedidas, e o lote em andamento.
  const falhas = useRef<string[]>([]);
  const lote = useRef<{ timer: ReturnType<typeof setTimeout> | null; noAr: boolean }>({ timer: null, noAr: false });

  // Outra conta na mesma aba (outro buffet): começa do zero.
  useEffect(() => {
    pedidas.current = new Set();
    refeitas.current = new Set();
    falhas.current = [];
    return () => {
      if (lote.current.timer) clearTimeout(lote.current.timer);
      lote.current = { timer: null, noAr: false };
    };
  }, [empresa]);

  const pedir = useCallback((ids: string[], naoAbriu = false) =>
    buscarFotos(ids, { naoAbriu })
      .then(() => {
        void qc.invalidateQueries({ queryKey: chavesConversas.listas(empresa) });
        ids.forEach((id) => void qc.invalidateQueries({ queryKey: chavesConversas.conversa(empresa, id) }));
      })
      // Sem foto não é erro de tela: fica o círculo com as iniciais.
      .catch(() => {}), [qc, empresa]);

  useEffect(() => {
    if (!ligado || !empresa) return;
    const agora = Date.now();
    const ids = conversas
      .filter((c) => !pedidas.current.has(c.id) && precisaDeFoto(c, agora))
      .slice(0, LIMITE_FOTOS)
      .map((c) => c.id);
    if (!ids.length) return;
    ids.forEach((id) => pedidas.current.add(id));
    void pedir(ids);
  }, [conversas, ligado, empresa, pedir]);

  /** Agenda o próximo lote das que não abriram (um de cada vez). */
  const agendarLote = useCallback(() => {
    const l = lote.current;
    if (l.timer || l.noAr || !falhas.current.length) return;
    l.timer = setTimeout(() => {
      l.timer = null;
      const ids = falhas.current.slice(0, LIMITE_FOTOS);
      falhas.current = falhas.current.slice(LIMITE_FOTOS);
      l.noAr = true;
      void pedir(ids, true).finally(() => {
        // Trocou de buffet no meio: o lote velho não agenda nada.
        if (lote.current !== l) return;
        l.noAr = false;
        agendarLote();
      });
    }, ESPERA_DAS_FOTOS_QUE_FALHARAM_MS);
  }, [pedir]);

  /**
   * A foto desta conversa não carregou: pede ao servidor uma nova, uma vez. O
   * aviso naoAbriu é o que faz o servidor buscar: a foto que a tela tentou
   * mostrar ainda está no prazo, e pela regra de sempre ele pularia a conversa.
   */
  const fotoFalhou = useCallback((id: string) => {
    if (!ligado || !empresa || refeitas.current.has(id)) return;
    refeitas.current.add(id);
    falhas.current.push(id);
    agendarLote();
  }, [ligado, empresa, agendarLote]);

  return { fotoFalhou };
}

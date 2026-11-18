import { useEffect, useRef, useState } from 'react';
import { numeroDoPedido, type Pedido } from '@/encomendas/dominio/pedidos';
import { avisarNoTitulo, tirarAvisoDoTitulo } from './titulo-da-aba';

/** Apita e avisa quando aparece, na lista, um pedido que ainda não tinha sido visto. */
export function useAvisoDePedidoNovo(pedidos: Pedido[] | undefined) {
  const conhecidos = useRef<Set<string> | null>(null); // null = ainda não carregou a primeira vez
  const audio = useRef<AudioContext | null>(null);
  const [permissao, setPermissao] = useState<NotificationPermission | 'indisponivel'>(
    typeof Notification === 'undefined' ? 'indisponivel' : Notification.permission,
  );

  function apitar() {
    try {
      const ctx = audio.current;
      if (!ctx) return;
      const osc = ctx.createOscillator();
      const ganho = ctx.createGain();
      osc.connect(ganho).connect(ctx.destination);
      osc.frequency.value = 880;
      ganho.gain.setValueAtTime(0.2, ctx.currentTime);
      ganho.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.6);
      osc.start();
      osc.stop(ctx.currentTime + 0.6);
    } catch {
      /* sem som, segue só com o aviso visual */
    }
  }

  function avisar(novos: Pedido[]) {
    apitar();
    avisarNoTitulo(`(${novos.length}) Novo pedido`); // padrão-dos-textos: manter (o título da aba começa a frase depois do número)
    if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
      const n = new Notification('Novo pedido', {
        body:
          novos.length === 1
            ? `${numeroDoPedido(novos[0].numero)} · ${novos[0].dados.nomeCompleto}`
            : `${novos.length} novos pedidos chegaram.`,
      });
      n.onclick = () => window.focus();
    }
  }

  useEffect(() => {
    if (!pedidos) return;
    // a primeira carga só marca o que já existe; inclui os da lixeira, para restaurar não avisar
    if (conhecidos.current === null) {
      conhecidos.current = new Set(pedidos.map((p) => p.id));
      return;
    }
    const vistos = conhecidos.current;
    const novos = pedidos.filter((p) => !p.excluidoEm && !p.cancelamento && !vistos.has(p.id));
    pedidos.forEach((p) => vistos.add(p.id));
    if (novos.length) avisar(novos);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pedidos]);

  // ao voltar para a aba, volta o título do buffet (o de agora: o nome pode ter mudado)
  useEffect(() => {
    const limpar = () => tirarAvisoDoTitulo();
    window.addEventListener('focus', limpar);
    return () => window.removeEventListener('focus', limpar);
  }, []);

  /** Chame num clique: o navegador só libera som e notificação depois de uma ação da pessoa. */
  async function ativar() {
    if (typeof AudioContext !== 'undefined') {
      audio.current ??= new AudioContext();
      await audio.current.resume();
      apitar(); // toca uma vez para testar
    }
    if (typeof Notification !== 'undefined') setPermissao(await Notification.requestPermission());
  }

  return { ativar, permissao };
}
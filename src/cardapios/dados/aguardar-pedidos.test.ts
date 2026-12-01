// @vitest-environment node
// TEXTO NOVO: a troca de dono espera os pedidos em andamento, mas só até um limite (o fetch do supabase-js não tem prazo:
// um pedido pendurado deixaria o admin no Spinner para sempre).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { aguardarPedidos, api, ligarServidor, ligarUrls, prepararImagens, reiniciarApiParaTestes } from './api';

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  reiniciarApiParaTestes();
});

const resposta = (corpo: unknown) => Response.json(corpo);

describe('aguardarPedidos', () => {
  it('um pedido que nunca termina não segura a troca além do limite, avisa no console e continua no app de antes', async () => {
    const aviso = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const pedidosA: string[] = [];
    const pedidosB: string[] = [];
    ligarServidor({ request: (caminho) => { pedidosA.push(String(caminho)); return new Promise<Response>(() => {}); } });
    void api.cardapios().catch(() => undefined); // pendurado no app A

    let liberou = false;
    void aguardarPedidos().then(() => { liberou = true; });
    await vi.advanceTimersByTimeAsync(9_000);
    expect(liberou).toBe(false);
    await vi.advanceTimersByTimeAsync(1_500);
    expect(liberou).toBe(true);
    expect(aviso).toHaveBeenCalledTimes(1);

    // Religa no app B: o pedido novo vai para o B; o pendurado continua sendo do A
    ligarServidor({ request: async (caminho) => { pedidosB.push(String(caminho)); return resposta({ cardapios: [], problemas: [] }); } });
    await api.cardapios();
    expect(pedidosB).toEqual(['/api/cardapios']);
    expect(pedidosA).toEqual(['/api/cardapios']);
  });

  it('sem pedido pendurado, libera na hora e sem aviso', async () => {
    const aviso = vi.spyOn(console, 'warn').mockImplementation(() => {});
    ligarServidor({ request: async () => resposta({ cardapios: [], problemas: [] }) });
    await api.cardapios();
    const espera = aguardarPedidos();
    await vi.advanceTimersByTimeAsync(50);
    await espera;
    expect(aviso).not.toHaveBeenCalled();
  });

  it('a preparação das urls das fotos conta como pedido em andamento', async () => {
    let terminar!: (urls: Map<string, string>) => void;
    ligarUrls(() => new Promise((ok) => { terminar = ok; }));
    const preparando = prepararImagens(['a.png']);
    let liberou = false;
    void aguardarPedidos().then(() => { liberou = true; });
    await vi.advanceTimersByTimeAsync(2_000);
    expect(liberou).toBe(false);
    terminar(new Map([['a.png', 'x']]));
    await preparando;
    await vi.advanceTimersByTimeAsync(50);
    expect(liberou).toBe(true);
  });
});

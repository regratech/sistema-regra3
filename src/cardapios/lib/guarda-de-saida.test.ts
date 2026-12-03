// TEXTO NOVO: a ponte entre o aviso de saída do cardápio aberto e quem leva para fora dele sem passar por um link (a troca
// de buffet do admin e o Sair da conta).
import { afterEach, describe, expect, it, vi } from 'vitest';
import { pedirParaSair, registrarGuarda } from './guarda-de-saida';

let desfazer: (() => void) | null = null;
afterEach(() => {
  desfazer?.();
  desfazer = null;
});

describe('guarda de saída', () => {
  it('sem guarda, deixa sair na hora', async () => {
    await expect(pedirParaSair()).resolves.toBe(true);
  });

  it('com a guarda inativa, deixa sair na hora, sem perguntar', async () => {
    const perguntar = vi.fn(async () => false);
    desfazer = registrarGuarda({ ativo: () => false, perguntar });
    await expect(pedirParaSair()).resolves.toBe(true);
    expect(perguntar).not.toHaveBeenCalled();
  });

  it('com a guarda ativa, a resposta é a de `perguntar`', async () => {
    const perguntar = vi.fn<() => Promise<boolean>>().mockResolvedValueOnce(false).mockResolvedValueOnce(true);
    desfazer = registrarGuarda({ ativo: () => true, perguntar });
    await expect(pedirParaSair()).resolves.toBe(false);
    await expect(pedirParaSair()).resolves.toBe(true);
    expect(perguntar).toHaveBeenCalledTimes(2);
  });

  it('o retorno de `registrarGuarda` desfaz o registro (e não apaga uma guarda registrada depois)', async () => {
    const primeira = registrarGuarda({ ativo: () => true, perguntar: async () => false });
    primeira();
    await expect(pedirParaSair()).resolves.toBe(true);

    const velha = registrarGuarda({ ativo: () => true, perguntar: async () => false });
    desfazer = registrarGuarda({ ativo: () => true, perguntar: async () => false });
    velha(); // a tela que saiu depois de a nova entrar não leva a guarda da nova
    await expect(pedirParaSair()).resolves.toBe(false);
  });
});

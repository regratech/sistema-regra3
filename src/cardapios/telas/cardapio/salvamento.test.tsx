import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { cardapioDeTeste, indiceGravado } from '@/cardapios/testes/catalogo-gravado';
import type { Cardapio } from '@/cardapios/nucleo/modelo';
import { api, type CardapioNaLixeira } from '@/cardapios/dados/api';
import { useLojaCardapio } from './loja';
import { marcarComoNovo, useSalvamento } from './salvamento';

vi.mock('@/cardapios/dados/api', async (importarOriginal) => {
  const original = await importarOriginal<typeof import('@/cardapios/dados/api')>();
  return {
    ...original,
    api: { ...original.api, salvarCardapio: vi.fn(), arquivarCardapio: vi.fn(), lixeira: vi.fn(), apagarDeVez: vi.fn() },
  };
});

interface Envio {
  cardapio: Cardapio;
  /** Versão do servidor que a tela mandou. */
  base: string | undefined;
  /** Conclui como o servidor: a gravação volta com a hora dela. */
  concluir: (gravadoEm?: string) => void;
  falhar: (erro: Error) => void;
}

/** Cada envio fica pendente até o teste concluir ou falhar. */
function enviosControlados(): Envio[] {
  const envios: Envio[] = [];
  vi.mocked(api.salvarCardapio).mockReset();
  vi.mocked(api.salvarCardapio).mockImplementation(
    (cardapio, base) =>
      new Promise((resolver, rejeitar) => {
        envios.push({ cardapio, base, concluir: (gravadoEm = cardapio.atualizadoEm) => resolver({ ...cardapio, atualizadoEm: gravadoEm }), falhar: rejeitar });
      }),
  );
  return envios;
}

function Provedor({ children }: { children: ReactNode }) {
  return <QueryClientProvider client={new QueryClient()}>{children}</QueryClientProvider>;
}

const versao = (nome: string): Cardapio => ({ ...cardapioDeTeste([]), nome });
const esperar = (ms: number) => new Promise((resolver) => setTimeout(resolver, ms));

/** Abre o salvamento com o cardápio carregado na loja, como a tela faz. */
function abrir(carregado: Cardapio = versao('carregado'), espera = 10) {
  useLojaCardapio.getState().carregar(carregado);
  return renderHook(() => useSalvamento(useLojaCardapio((estado) => estado.cardapio), espera), { wrapper: Provedor });
}

/** Uma mudança feita na tela. */
const mudar = (cardapio: Cardapio) => act(() => useLojaCardapio.setState({ cardapio }));

const limparLoja = () => useLojaCardapio.setState({ cardapio: null, passado: [], futuro: [], grupoAtual: null, mensagem: null });

describe('salvamento automático', () => {
  beforeEach(limparLoja);

  it('manda a versão em que a tela está e passa a usar a da última gravação', async () => {
    const envios = enviosControlados();
    const { result } = abrir({ ...versao('carregado'), atualizadoEm: '2026-09-21T10:00:00.000Z' });

    mudar(versao('v1'));
    await waitFor(() => expect(envios).toHaveLength(1));
    expect(envios[0].base).toBe('2026-09-21T10:00:00.000Z');
    await act(async () => envios[0].concluir('2026-09-21T10:05:00.000Z'));
    await waitFor(() => expect(result.current.estado).toBe('salvo'));

    mudar(versao('v2'));
    await waitFor(() => expect(envios).toHaveLength(2));
    expect(envios[1].base).toBe('2026-09-21T10:05:00.000Z');
    expect(envios[1].cardapio.nome).toBe('v2');
  });

  it('envia sozinho depois da pausa, um envio por vez e sempre com a versão mais nova', async () => {
    const envios = enviosControlados();
    const { result } = abrir();
    expect(result.current).toMatchObject({ estado: 'salvo', erro: null });
    expect(result.current.temMudancas()).toBe(false);

    mudar(versao('v1'));
    expect(result.current.estado).toBe('salvando');
    expect(result.current.temMudancas()).toBe(true);
    await waitFor(() => expect(envios).toHaveLength(1));
    expect(envios[0].cardapio.nome).toBe('v1');

    mudar(versao('v2'));
    mudar(versao('v3'));
    await esperar(40);
    expect(envios).toHaveLength(1);

    await act(async () => envios[0].concluir('2026-09-21T10:05:00.000Z'));
    await waitFor(() => expect(envios).toHaveLength(2));
    expect(envios[1].cardapio.nome).toBe('v3');
    expect(envios[1].base).toBe('2026-09-21T10:05:00.000Z');
    expect(result.current.estado).toBe('salvando');

    await act(async () => envios[1].concluir());
    await waitFor(() => expect(result.current.estado).toBe('salvo'));
    expect(result.current.temMudancas()).toBe(false);
    await esperar(40);
    expect(envios).toHaveLength(2);
  });

  it('não reenvia o cardápio carregado e, ao sair da tela, envia o que faltava', async () => {
    const envios = enviosControlados();
    const { unmount } = abrir(versao('carregado'), 5_000);
    await esperar(30);
    expect(envios).toHaveLength(0);

    mudar(versao('v1'));
    unmount();
    expect(envios.map((envio) => envio.cardapio.nome)).toEqual(['v1']);
  });

  it('sem mudanças, sair da tela não envia nada', async () => {
    const envios = enviosControlados();
    const { unmount } = abrir();
    unmount();
    await esperar(30);
    expect(envios).toHaveLength(0);
  });

  it('sem mudanças, salvar dá certo sem enviar', async () => {
    const envios = enviosControlados();
    const { result } = abrir();
    let deuCerto = false;
    await act(async () => {
      deuCerto = await result.current.salvar();
    });
    expect(deuCerto).toBe(true);
    expect(envios).toHaveLength(0);
    expect(result.current.estado).toBe('salvo');
  });

  it('"salvar" envia na hora, sem esperar a pausa, e não envia de novo quando a pausa termina', async () => {
    const envios = enviosControlados();
    const { result } = abrir(versao('carregado'), 100);

    mudar(versao('v1'));
    let pedido!: Promise<boolean>;
    act(() => {
      pedido = result.current.salvar();
    });
    expect(envios.map((envio) => envio.cardapio.nome)).toEqual(['v1']);
    expect(result.current.estado).toBe('salvando');

    await act(async () => envios[0].concluir());
    expect(await pedido).toBe(true);
    await waitFor(() => expect(result.current.estado).toBe('salvo'));
    expect(result.current.temMudancas()).toBe(false);

    await act(async () => esperar(200));
    expect(envios).toHaveLength(1);
    expect(result.current.estado).toBe('salvo');
  });

  it('um envio por vez: o segundo pedido espera o primeiro e leva o que está na tela', async () => {
    const envios = enviosControlados();
    const { result } = abrir(versao('carregado'), 5_000);

    mudar(versao('v1'));
    let primeiro!: Promise<boolean>;
    let segundo!: Promise<boolean>;
    act(() => {
      primeiro = result.current.salvar();
    });
    mudar(versao('v2'));
    act(() => {
      segundo = result.current.salvar();
    });
    await esperar(30);
    expect(envios.map((envio) => envio.cardapio.nome)).toEqual(['v1']);

    await act(async () => envios[0].concluir('2026-09-21T10:05:00.000Z'));
    await waitFor(() => expect(envios).toHaveLength(2));
    expect(envios[1].cardapio.nome).toBe('v2');
    expect(envios[1].base).toBe('2026-09-21T10:05:00.000Z');

    await act(async () => envios[1].concluir());
    expect(await primeiro).toBe(true);
    expect(await segundo).toBe(true);
    await waitFor(() => expect(result.current.estado).toBe('salvo'));
    expect(envios).toHaveLength(2);
  });

  it('mudar só o passo aberto também é enviado', async () => {
    const envios = enviosControlados();
    const { result } = abrir();

    act(() => {
      useLojaCardapio.getState().executar({ tipo: 'irParaEtapa', etapa: 3 }, indiceGravado(), { semHistorico: true });
    });
    expect(useLojaCardapio.getState().cardapio?.etapa).toBe(3);
    expect(result.current.estado).toBe('salvando');
    expect(result.current.temMudancas()).toBe(true);

    await waitFor(() => expect(envios).toHaveLength(1));
    expect(envios[0].cardapio.etapa).toBe(3);
    await act(async () => envios[0].concluir());
    await waitFor(() => expect(result.current.estado).toBe('salvo'));
  });

  it('mostra o erro e tenta de novo', async () => {
    const envios = enviosControlados();
    const { result } = abrir();
    mudar(versao('v1'));
    await waitFor(() => expect(envios).toHaveLength(1));

    await act(async () => envios[0].falhar(new Error('Sem conexão com o servidor local. Ele está rodando (npm start)?')));
    await waitFor(() =>
      expect(result.current).toMatchObject({ estado: 'erro', erro: 'Sem conexão com o servidor local. Ele está rodando (npm start)?' }),
    );
    expect(result.current.temMudancas()).toBe(true);

    let pedido!: Promise<boolean>;
    act(() => {
      pedido = result.current.salvar();
    });
    expect(envios.map((envio) => envio.cardapio.nome)).toEqual(['v1', 'v1']);
    await act(async () => envios[1].concluir());
    expect(await pedido).toBe(true);
    await waitFor(() => expect(result.current).toMatchObject({ estado: 'salvo', erro: null }));
  });

  it('"salvar" devolve false quando o envio falha', async () => {
    const envios = enviosControlados();
    const { result } = abrir(versao('carregado'), 5_000);
    mudar(versao('v1'));

    let pedido!: Promise<boolean>;
    act(() => {
      pedido = result.current.salvar();
    });
    await act(async () => envios[0].falhar(new Error('Sem conexão')));
    expect(await pedido).toBe(false);
    await waitFor(() => expect(result.current).toMatchObject({ estado: 'erro', erro: 'Sem conexão' }));
  });
});

describe('cardápio recém-criado', () => {
  beforeEach(() => {
    limparLoja();
    vi.mocked(api.arquivarCardapio).mockReset().mockResolvedValue(undefined);
    vi.mocked(api.lixeira).mockReset().mockResolvedValue({ itens: [] });
    vi.mocked(api.apagarDeVez).mockReset().mockResolvedValue(undefined);
  });

  const novo = (id: string, nome = 'carregado'): Cardapio => ({ ...versao(nome), id });
  // MUDANÇA NO REGRA+ (parte 3, revisão final): com a versão, que é conferida antes de apagar de vez
  const daLixeira = (id: string, chave: string, atualizadoEm = novo(id).atualizadoEm) => ({ chave, apagadoEm: null, resumo: { id, atualizadoEm } }) as unknown as CardapioNaLixeira;

  it('sem a marca de novo, o cardápio não é para descartar', () => {
    enviosControlados();
    const { result } = abrir(novo('sem-marca'));
    expect(result.current.porDescartar()).toBe(false);
  });

  // Pedido de 01/10/2026: o cardápio novo só fica se for concluído; mexer nele não basta
  it('marcado como novo, é para descartar enquanto não for concluído: sem mudanças e também com mudanças por salvar', async () => {
    const envios = enviosControlados();
    marcarComoNovo('novo-1');
    const { result } = abrir(novo('novo-1'), 5_000);
    expect(result.current.porDescartar()).toBe(true);
    expect(result.current.estado).toBe('salvo');
    await esperar(30);
    expect(envios).toHaveLength(0);

    mudar(novo('novo-1', 'v1'));
    expect(result.current.temMudancas()).toBe(true);
    expect(result.current.porDescartar()).toBe(true);
  });

  it('a gravação de um rascunho não tira a marca de novo; a gravação concluída (status "pronto") tira', async () => {
    const envios = enviosControlados();
    marcarComoNovo('novo-2');
    const { result } = abrir(novo('novo-2'));
    expect(result.current.porDescartar()).toBe(true);

    // O salvamento automático grava o rascunho, e ele continua por descartar
    mudar(novo('novo-2', 'v1'));
    await waitFor(() => expect(envios).toHaveLength(1));
    await act(async () => envios[0].concluir());
    await waitFor(() => expect(result.current.estado).toBe('salvo'));
    expect(result.current.temMudancas()).toBe(false);
    expect(result.current.porDescartar()).toBe(true);

    // Concluído na tela, já não é para descartar; gravado, a marca sai de vez
    mudar({ ...novo('novo-2', 'v1'), status: 'pronto' });
    expect(result.current.porDescartar()).toBe(false);
    await waitFor(() => expect(envios).toHaveLength(2));
    expect(envios[1].cardapio.status).toBe('pronto');
    await act(async () => envios[1].concluir());
    await waitFor(() => expect(result.current.estado).toBe('salvo'));
    expect(result.current.porDescartar()).toBe(false);
  });

  it('o cardápio que já chegou concluído não é para descartar, mesmo marcado como novo', () => {
    enviosControlados();
    marcarComoNovo('novo-pronto');
    const { result } = abrir({ ...novo('novo-pronto'), status: 'pronto' });
    expect(result.current.porDescartar()).toBe(false);
  });

  it('salvar sem mudanças não envia nada nem tira a marca de novo', async () => {
    const envios = enviosControlados();
    marcarComoNovo('novo-3');
    const { result } = abrir(novo('novo-3'));
    await act(async () => {
      expect(await result.current.salvar()).toBe(true);
    });
    expect(envios).toHaveLength(0);
    expect(result.current.porDescartar()).toBe(true);
  });

  it('descartar tira o cardápio da lista e da Lixeira, e ele deixa de ser novo', async () => {
    enviosControlados();
    vi.mocked(api.lixeira).mockResolvedValue({ itens: [daLixeira('outro', 'chave-do-outro'), daLixeira('novo-4', 'chave-do-novo')] });
    marcarComoNovo('novo-4');
    const { result } = abrir(novo('novo-4'));

    await act(async () => {
      await result.current.descartar();
    });
    expect(vi.mocked(api.arquivarCardapio).mock.calls).toEqual([['novo-4']]);
    expect(api.lixeira).toHaveBeenCalledTimes(1);
    expect(vi.mocked(api.apagarDeVez).mock.calls).toEqual([['chave-do-novo']]);
    expect(result.current.porDescartar()).toBe(false);
  });

  // MUDANÇA NO REGRA+ (parte 3, revisão final)
  it('descartar para na Lixeira quando a versão de lá não é a que esta janela conhece', async () => {
    enviosControlados();
    vi.mocked(api.lixeira).mockResolvedValue({ itens: [daLixeira('novo-6', 'chave-do-novo', '2030-01-01T00:00:00.000Z')] });
    marcarComoNovo('novo-6');
    const { result } = abrir(novo('novo-6'));

    await act(async () => {
      await result.current.descartar();
    });
    expect(vi.mocked(api.arquivarCardapio).mock.calls).toEqual([['novo-6']]);
    expect(api.apagarDeVez).not.toHaveBeenCalled();
  });

  it('descartar não apaga nada da Lixeira quando o cardápio não está lá', async () => {
    enviosControlados();
    vi.mocked(api.lixeira).mockResolvedValue({ itens: [daLixeira('outro', 'chave-do-outro')] });
    marcarComoNovo('novo-5');
    const { result } = abrir(novo('novo-5'));

    await act(async () => {
      await result.current.descartar();
    });
    expect(vi.mocked(api.arquivarCardapio).mock.calls).toEqual([['novo-5']]);
    expect(api.apagarDeVez).not.toHaveBeenCalled();
  });
});

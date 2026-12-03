// As peças comuns das telas de Produtos e Embalagens (campo de preço, seleção em lote, abas, ícone, foto, gravar o
// produto, gravar a configuração, rascunho e aviso de sair): os mesmos casos das peças de origem, com um servidor de
// mentira (POST /api/repositorio) no lugar do repositório local.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Utensils } from 'lucide-react';
import type { ReactNode } from 'react';
import { PRODUTOS_DA_PLANILHA } from '@/test/fixtures-encomendas/semente';
import type { Produto } from '@/encomendas/dominio/produtos';
import type { ProdutoComCusto } from '@/encomendas/dados/consultas-da-producao';
import { chavesDasEncomendas } from '@/encomendas/dados/repositorio';
import { CAMPOS_DE_PRECO, lerCampoDePreco } from '@/encomendas/telas/produtos/campo-de-preco-regras';
import { CampoDePreco, SeletorDeEmbalagem } from '@/encomendas/telas/produtos/campo-de-preco';
import { BOTAO_DA_BARRA, textoDosSelecionados } from '@/encomendas/telas/produtos/selecao-em-lote-regras';
import { BarraDaSelecao, PilulasDeCategoria } from '@/encomendas/telas/produtos/selecao-em-lote';
import { AbasDasSecoes } from '@/encomendas/telas/produtos/abas-das-secoes';
import { EscolhaDoIcone } from '@/encomendas/telas/produtos/escolha-do-icone';
import { QuadroEnviarFoto } from '@/encomendas/telas/produtos/quadro-enviar-foto';
import { mensagemDoErroAoSalvarProduto, useSalvarProduto } from '@/encomendas/telas/produtos/usar-salvar-produto';
import { useSalvarConfiguracao } from '@/encomendas/telas/produtos/usar-salvar-configuracao';
import { cadastroDe, lerCadastro } from '@/encomendas/telas/produtos/cadastro-regras';
import { useAvisoDeSair, useRascunhoDoProduto } from '@/encomendas/telas/produtos/rascunho-do-produto';

vi.mock('@/integrations/supabase/client', () => ({
  supabase: { auth: { getSession: async () => ({ data: { session: { access_token: 't', user: { id: 'u1' } } } }) } },
}));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u1' } }) }));

// ---------- o servidor de mentira ----------

const servidor = {
  produtos: [] as Produto[],
  configuracao: {} as Record<string, unknown>,
  chamadas: [] as { grupo: string; metodo: string; args: unknown[] }[],
  falha: undefined as { status: number; mensagem: string } | undefined,
};
const fetchFalso = vi.fn();

beforeEach(() => {
  servidor.produtos = PRODUTOS_DA_PLANILHA.map((p) => ({ ...p }));
  servidor.configuracao = { chavePix: 'pix', whatsapp: '119', destaquesNaCategoria: ['a'] };
  servidor.chamadas = [];
  servidor.falha = undefined;
  fetchFalso.mockReset();
  fetchFalso.mockImplementation(async (_url: string, init: { body: string }) => {
    const { grupo, metodo, args } = JSON.parse(init.body) as { grupo: string; metodo: string; args: unknown[] };
    servidor.chamadas.push({ grupo, metodo, args });
    if (servidor.falha && metodo === 'salvar') return new Response(JSON.stringify({ erro: servidor.falha.mensagem }), { status: servidor.falha.status });
    let resultado: unknown;
    if (grupo === 'produtos' && metodo === 'listar') resultado = servidor.produtos;
    if (grupo === 'produtos' && metodo === 'salvar') {
      const p = args[0] as Produto;
      servidor.produtos = servidor.produtos.map((x) => (x.id === p.id ? p : x));
    }
    if (grupo === 'configuracao' && metodo === 'obter') resultado = servidor.configuracao;
    if (grupo === 'configuracao' && metodo === 'salvar') servidor.configuracao = args[0] as Record<string, unknown>;
    return new Response(JSON.stringify(resultado === undefined ? { vazio: true } : { resultado }), { status: 200 });
  });
  vi.stubGlobal('fetch', fetchFalso);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function cliente() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={qc}>
      <MemoryRouter>{children}</MemoryRouter>
    </QueryClientProvider>
  );
  return { qc, wrapper };
}

const doServidor = (grupo: string, metodo: string) => servidor.chamadas.filter((c) => c.grupo === grupo && c.metodo === metodo);

// ---------- o campo de preço ----------

describe('lerCampoDePreco', () => {
  it('lê "12,50" e recusa texto', () => {
    expect(lerCampoDePreco('porPax', '12,50')).toEqual({ valor: 12.5 });
    expect(lerCampoDePreco('porPax', 'abc')).toEqual({ erro: CAMPOS_DE_PRECO.porPax.mensagem });
    expect(lerCampoDePreco('porPax', '')).toEqual({ erro: 'Use um valor maior que zero.' });
  });

  it('cada campo tem a regra dele', () => {
    expect(lerCampoDePreco('pesoUnitario', '0').erro).toBe('Use um valor maior que zero.');
    expect(lerCampoDePreco('percentualVenda', '0')).toEqual({ valor: 0 });
    expect(lerCampoDePreco('percentualVenda', '99,9')).toEqual({ valor: 99.9 });
    expect(lerCampoDePreco('percentualVenda', '100').erro).toBe('Use um valor de 0 a 99,9.');
  });
});

describe('CampoDePreco', () => {
  it('mostra o erro só depois de sair do campo (ou com mostrarErro) e avisa a mudança', () => {
    const aoMudar = vi.fn();
    const { rerender } = render(<CampoDePreco campo="porPax" texto="0" aoMudar={aoMudar} erro="Use um valor maior que zero." id="x" />);
    expect(screen.queryByText('Use um valor maior que zero.')).toBeNull();
    const campo = document.getElementById('x') as HTMLInputElement;
    fireEvent.change(campo, { target: { value: '3' } });
    expect(aoMudar).toHaveBeenCalledWith('3');
    fireEvent.blur(campo);
    expect(screen.getByText('Use um valor maior que zero.')).toBeTruthy();
    expect(campo.getAttribute('aria-invalid')).toBe('true');
    rerender(<CampoDePreco campo="percentualVenda" texto="1" aoMudar={aoMudar} />);
    expect(screen.getByText('%')).toBeTruthy();
  });
});

describe('SeletorDeEmbalagem', () => {
  it('lista "Nome · R$ x" e "Sem embalagem"; escolher devolve o id', async () => {
    const aoMudar = vi.fn();
    render(
      <>
    <label htmlFor="embalagem-do-produto">Valor embalagem</label>
    <SeletorDeEmbalagem id="embalagem-do-produto" embalagens={[{ id: 'e1', nome: 'caixa grande', custo: 2.5 } as never]} valor="" aoMudar={aoMudar} />
      </>,
    );
    const botao = screen.getByLabelText('Valor embalagem');
    fireEvent.pointerDown(botao, { button: 0, ctrlKey: false });
    fireEvent.keyDown(botao, { key: 'Enter' });
    const opcao = await screen.findByText(/Caixa grande · R\$/);
    fireEvent.click(opcao);
    expect(aoMudar).toHaveBeenCalledWith('e1');
  });
});

// ---------- a seleção em lote ----------

describe('BarraDaSelecao', () => {
  it('mostra a contagem e "Limpar seleção"; as ações só com algum selecionado', () => {
    const aoLimpar = vi.fn();
    const aoMarcarTodos = vi.fn();
    const { rerender } = render(
      <BarraDaSelecao visiveis={5} selecionados={2} aoMarcarTodos={aoMarcarTodos} aoLimpar={aoLimpar}>
        <button className={BOTAO_DA_BARRA}>Esgotar</button>
      </BarraDaSelecao>,
    );
    expect(screen.getByRole('status').textContent).toBe('2 selecionados');
    expect(screen.getByRole('button', { name: 'Esgotar' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Limpar seleção' }));
    expect(aoLimpar).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('checkbox', { name: 'Selecionar todos os visíveis' }));
    expect(aoMarcarTodos).toHaveBeenCalledWith(true);

    rerender(
      <BarraDaSelecao visiveis={5} selecionados={0} aoMarcarTodos={aoMarcarTodos} aoLimpar={aoLimpar}>
        <button>Esgotar</button>
      </BarraDaSelecao>,
    );
    expect(screen.getByRole('status').textContent).toBe('Nenhum selecionado');
    expect(screen.queryByRole('button', { name: 'Limpar seleção' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Esgotar' })).toBeNull();
  });

  it('com todos marcados, desmarcar devolve false; o texto da contagem', () => {
    const aoMarcarTodos = vi.fn();
    render(<BarraDaSelecao visiveis={2} selecionados={2} aoMarcarTodos={aoMarcarTodos} aoLimpar={() => {}}>{null}</BarraDaSelecao>);
    fireEvent.click(screen.getByRole('checkbox', { name: 'Selecionar todos os visíveis' }));
    expect(aoMarcarTodos).toHaveBeenCalledWith(false);
    expect([0, 1, 3].map(textoDosSelecionados)).toEqual(['Nenhum selecionado', '1 selecionado', '3 selecionados']);
  });
});

describe('PilulasDeCategoria', () => {
  it('"Todas" e uma pílula por categoria; a ativa fica marcada', () => {
    const aoEscolher = vi.fn();
    render(<PilulasDeCategoria categorias={['Tortas', 'Doces']} ativa="Doces" aoEscolher={aoEscolher} />);
    expect(screen.getByRole('button', { name: 'Doces' }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByRole('button', { name: 'Todas' }).getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(screen.getByRole('button', { name: 'Tortas' }));
    expect(aoEscolher).toHaveBeenCalledWith('Tortas');
    fireEvent.click(screen.getByRole('button', { name: 'Todas' }));
    expect(aoEscolher).toHaveBeenLastCalledWith(null);
  });
});

// ---------- abas, ícone e foto ----------

describe('AbasDasSecoes', () => {
  it('escolhe pelo clique e pelas setas, Home e End', () => {
    const aoEscolher = vi.fn();
    const partes = [
      { id: 'a', titulo: 'Primeira', icone: Utensils },
      { id: 'b', titulo: 'Segunda', icone: Utensils },
      { id: 'c', titulo: 'Terceira', icone: Utensils },
    ];
    render(<AbasDasSecoes partes={partes} ativa="a" aoEscolher={aoEscolher} />);
    expect(screen.getByRole('tab', { name: 'Primeira' }).getAttribute('aria-selected')).toBe('true');
    fireEvent.click(screen.getByRole('tab', { name: 'Segunda' }));
    expect(aoEscolher).toHaveBeenLastCalledWith('b');
    fireEvent.keyDown(screen.getByRole('tab', { name: 'Primeira' }), { key: 'End' });
    expect(aoEscolher).toHaveBeenLastCalledWith('c');
    fireEvent.keyDown(screen.getByRole('tab', { name: 'Primeira' }), { key: 'ArrowLeft' });
    expect(aoEscolher).toHaveBeenLastCalledWith('c');
  });
});

describe('EscolhaDoIcone', () => {
  it('os 16 ícones e "Sem ícone"; o escolhido fica marcado', () => {
    const aoEscolher = vi.fn();
    render(<EscolhaDoIcone nome="Tortas" icone="bolo" ocupado={false} aoEscolher={aoEscolher} />);
    const grupo = screen.getByRole('group', { name: 'Ícone da categoria Tortas' });
    expect(grupo.querySelectorAll('button[aria-pressed]').length).toBe(16);
    expect(screen.getByRole('button', { name: 'Bolo' }).getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: 'Pizza' }));
    expect(aoEscolher).toHaveBeenCalledWith('pizza');
    fireEvent.click(screen.getByRole('button', { name: 'Sem ícone' }));
    expect(aoEscolher).toHaveBeenLastCalledWith(null);
  });
});

describe('QuadroEnviarFoto', () => {
  it('é o rótulo "Enviar foto" do campo de arquivo', () => {
    render(
      <>
        <input id="arquivo" type="file" />
        <QuadroEnviarFoto htmlFor="arquivo" />
      </>,
    );
    const rotulo = screen.getByText('Enviar foto').closest('label');
    expect(rotulo?.getAttribute('for')).toBe('arquivo');
  });
});

// ---------- gravar o produto ----------

describe('useSalvarProduto', () => {
  it('relê o produto guardado, aplica só a mudança, grava e devolve o que ficou', async () => {
    const { wrapper } = cliente();
    const alvo = servidor.produtos[0];
    const { result } = renderHook(() => useSalvarProduto(alvo.id), { wrapper });
    let devolvido: Produto | undefined;
    await act(async () => {
      devolvido = await result.current.salvar.mutateAsync({ nome: 'Outro nome' });
    });
    const gravadas = doServidor('produtos', 'salvar');
    expect(gravadas).toHaveLength(1);
    expect(gravadas[0].args[0]).toEqual({ ...alvo, nome: 'Outro nome' });
    expect(devolvido?.nome).toBe('Outro nome');
    await waitFor(() => expect(result.current.salvo).toBe(true));
  });

  it('com disponibilidade, grava pelo comDisponibilidade; produto que sumiu não grava', async () => {
    const { wrapper } = cliente();
    const alvo = servidor.produtos[0];
    const { result } = renderHook(() => useSalvarProduto(alvo.id), { wrapper });
    await act(async () => {
      await result.current.salvar.mutateAsync({ disponibilidade: 'esgotado' });
    });
    const gravado = doServidor('produtos', 'salvar')[0].args[0] as Produto;
    expect(gravado.disponibilidade).toBe('esgotado');

    const { result: outro } = renderHook(() => useSalvarProduto('nao-existe'), { wrapper });
    let devolvido: Produto | undefined = alvo;
    await act(async () => {
      devolvido = await outro.current.salvar.mutateAsync({ nome: 'x' });
    });
    expect(devolvido).toBeUndefined();
    expect(doServidor('produtos', 'salvar')).toHaveLength(1);
  });

  it('a recusa do servidor vira a mensagem dela; outra falha, a geral', async () => {
    const { wrapper } = cliente();
    servidor.falha = { status: 400, mensagem: 'um produto pode ter 5 fotos.' };
    const { result } = renderHook(() => useSalvarProduto(servidor.produtos[0].id), { wrapper });
    await act(async () => {
      await result.current.salvar.mutateAsync({ nome: 'x' }).catch(() => undefined);
    });
    await waitFor(() => expect(result.current.salvar.isError).toBe(true));
    expect(mensagemDoErroAoSalvarProduto(result.current.salvar.error)).toBe('Um produto pode ter 5 fotos.');
    expect(mensagemDoErroAoSalvarProduto(new Error('rede'))).toBe('Não foi possível salvar.');
  });
});

// ---------- gravar a configuração ----------

describe('useSalvarConfiguracao', () => {
  it('relê a configuração antes de gravar e passa a guardada para a função', async () => {
    const { qc, wrapper } = cliente();
    const invalidar = vi.spyOn(qc, 'invalidateQueries');
    const aoSalvar = vi.fn();
    const { result } = renderHook(() => useSalvarConfiguracao(aoSalvar), { wrapper });
    const recebida = vi.fn();
    await act(async () => {
      await result.current.mutateAsync((guardada) => {
        recebida(guardada);
        return { destaquesNaCategoria: [...(guardada.destaquesNaCategoria ?? []), 'b'] };
      });
    });
    expect(recebida).toHaveBeenCalledWith({ chavePix: 'pix', whatsapp: '119', destaquesNaCategoria: ['a'] });
    expect(servidor.chamadas.map((c) => `${c.grupo}.${c.metodo}`)).toEqual(['configuracao.obter', 'configuracao.salvar']);
    expect(doServidor('configuracao', 'salvar')[0].args[0]).toEqual({ chavePix: 'pix', whatsapp: '119', destaquesNaCategoria: ['a', 'b'] });
    expect(aoSalvar).toHaveBeenCalledTimes(1);
    expect(invalidar).toHaveBeenCalledWith({ queryKey: chavesDasEncomendas.configuracao });
  });

  it('uma parte pronta também vale; o resto continua como está guardado', async () => {
    const { wrapper } = cliente();
    const { result } = renderHook(() => useSalvarConfiguracao(() => {}), { wrapper });
    await act(async () => {
      await result.current.mutateAsync({ whatsapp: '555' });
    });
    expect(doServidor('configuracao', 'salvar')[0].args[0]).toEqual({ chavePix: 'pix', whatsapp: '555', destaquesNaCategoria: ['a'] });
  });
});

// ---------- o rascunho e o aviso de sair ----------

const comCusto = (p: Produto): ProdutoComCusto => ({ ...p, origemDoCusto: 'planilha' });

describe('useRascunhoDoProduto', () => {
  it('começa sem mudança; digitar muda; texto inválido bloqueia o Salvar mas conta como mudança', async () => {
    const { wrapper } = cliente();
    const alvo = comCusto(servidor.produtos[0]);
    const { result } = renderHook(() => useRascunhoDoProduto(alvo), { wrapper });
    expect(result.current.mudou).toBe(false);
    act(() => result.current.mudar('porPax')('2'));
    expect(result.current.mudou).toBe(true);
    expect(result.current.produto.porPax).toBe(2);
    act(() => result.current.mudar('porPax')('abc'));
    expect(result.current.erros.porPax).toBe('Use um valor maior que zero.');
    expect(result.current.mudou).toBe(true);
    act(() => result.current.salvar());
    expect(result.current.mostrarErros).toBe(true);
    expect(doServidor('produtos', 'salvar')).toHaveLength(0);
  });

  it('Salvar grava só o campo mudado e volta a não ter mudança', async () => {
    const { wrapper } = cliente();
    const alvo = comCusto(servidor.produtos[0]);
    const { result } = renderHook(() => useRascunhoDoProduto(alvo), { wrapper });
    act(() => result.current.mudar('pesoUnitario')('99,5'));
    act(() => result.current.salvar());
    await waitFor(() => expect(result.current.salvo).toBe(true));
    expect((doServidor('produtos', 'salvar')[0].args[0] as Produto).pesoUnitario).toBe(99.5);
    expect(result.current.mudou).toBe(false);
  });

  it('o cadastro lido do produto não muda por si só', () => {
    const p = servidor.produtos[0];
    const { dados, erros } = lerCadastro(cadastroDe(p), !!p.criadoNoAdm);
    expect(dados.nome).toBe(p.nome);
    // o produto da planilha de fixture não tem erro nenhum
    expect(erros).toEqual({});
  });
});

describe('useAvisoDeSair', () => {
  function Aviso({ mudou, aoSair }: { mudou: boolean; aoSair(): void }) {
    const { pedirParaSair, aviso } = useAvisoDeSair(mudou);
    return (
      <>
        <button onClick={() => pedirParaSair(aoSair)}>Voltar</button>
        {aviso}
      </>
    );
  }
  const montar = (mudou: boolean, aoSair: () => void) =>
    render(
      <MemoryRouter>
        <Aviso mudou={mudou} aoSair={aoSair} />
      </MemoryRouter>,
    );

  it('com rascunho sujo, avisa; Continuar editando fecha e Sair sem salvar executa', () => {
    const aoSair = vi.fn();
    montar(true, aoSair);
    fireEvent.click(screen.getByRole('button', { name: 'Voltar' }));
    expect(aoSair).not.toHaveBeenCalled();
    expect(screen.getByText('Deseja sair sem salvar?')).toBeTruthy();
    expect(screen.getByText('As mudanças que não foram salvas serão perdidas.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Continuar editando' }));
    expect(aoSair).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Voltar' }));
    fireEvent.click(screen.getByRole('button', { name: 'Sair sem salvar' }));
    expect(aoSair).toHaveBeenCalledTimes(1);
  });

  it('com rascunho limpo, não avisa e executa na hora', () => {
    const aoSair = vi.fn();
    montar(false, aoSair);
    fireEvent.click(screen.getByRole('button', { name: 'Voltar' }));
    expect(aoSair).toHaveBeenCalledTimes(1);
    expect(screen.queryByText('Deseja sair sem salvar?')).toBeNull();
  });

  it('segura o recarregar do navegador só com rascunho sujo', () => {
    const sujo = montar(true, () => {});
    const evento = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(evento);
    expect(evento.defaultPrevented).toBe(true);
    sujo.unmount();
    montar(false, () => {});
    const outro = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(outro);
    expect(outro.defaultPrevented).toBe(false);
  });

  it('segura o clique num link interno com rascunho sujo', () => {
    function Local() {
      return <p data-testid="local">{useLocation().pathname}</p>;
    }
    render(
      <MemoryRouter initialEntries={['/encomendas/produtos/x']}>
        <Aviso mudou aoSair={() => {}} />
        <a href="/encomendas/embalagens">Embalagens</a>
        <Local />
      </MemoryRouter>,
    );
    fireEvent.click(screen.getByText('Embalagens'));
    expect(screen.getByText('Deseja sair sem salvar?')).toBeTruthy();
    expect(screen.getByTestId('local').textContent).toBe('/encomendas/produtos/x');
    fireEvent.click(screen.getByRole('button', { name: 'Sair sem salvar' }));
    expect(screen.getByTestId('local').textContent).toBe('/encomendas/embalagens');
  });
});

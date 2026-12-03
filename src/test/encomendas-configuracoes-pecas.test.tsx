// Os dados e as peças das Configurações da loja: as consultas e o nome da loja (as rotas e as respostas do servidor), a
// gravação de uma parte da configuração (nada se perde entre dois cartões), o cartão travado para quem só vê, o campo do
// endereço com o CEP e os endereços do logo e do banner. O servidor e o ViaCEP são de mentira.
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, renderHook, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Store } from 'lucide-react';
import type { ReactNode } from 'react';
import FiltroDropdown from '@/components/FiltroDropdown';
import { Switch } from '@/components/ui/switch';
import { buscarEntrada } from '@/encomendas/dados/api';
import { linkDoNome, salvarNomeDaLoja, useContatoDoBuffet, useCupons, useFrete, useIdentidadeVisual, useUsuarios } from '@/encomendas/dados/consultas-das-configuracoes';
import { chavesDasEncomendas } from '@/encomendas/dados/repositorio';
import { bannerNaTela, errosDoBanner, ID_DA_CAPA, MENSAGEM_ESTATICO_COM_UMA } from '@/encomendas/dominio/banner-da-vitrine';
import { ENDERECO_VAZIO, type Endereco } from '@/encomendas/dominio/contas';
import { enderecoDaCapa, enderecoDoLogo } from '@/encomendas/dominio/identidade-visual';
import { Campo } from '@/encomendas/telas/configuracoes/campo';
import { CamposDoEndereco } from '@/encomendas/telas/configuracoes/campos-do-endereco';
import { CorpoDaSecao, GrupoDaSecao, RodapeDaSecao, SecaoDeConfiguracao } from '@/encomendas/telas/configuracoes/secao';
import { ancoraDaSecao } from '@/encomendas/telas/configuracoes/secao-regras';
import { useConfiguracao } from '@/encomendas/telas/pedido/dados';
import { useSalvarConfiguracao } from '@/encomendas/telas/produtos/usar-salvar-configuracao';

vi.setConfig({ testTimeout: 20_000 });

const estado = vi.hoisted(() => ({ sessao: 'u1' }));
vi.mock('@/integrations/supabase/client', () => ({
  supabase: { auth: { getSession: async () => ({ data: { session: { access_token: 't', user: { id: estado.sessao } } } }) } },
}));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u1' } }) }));

const API = 'https://menu.festasalva.com.br';
const json = (corpo: unknown, status = 200) => new Response(JSON.stringify(corpo), { status });

const servidor = {
  papel: 'adm' as 'adm' | 'leitura',
  entrada: undefined as Promise<void> | undefined,
  configuracao: {} as Record<string, unknown>,
  leituras: {} as Record<string, unknown>,
  /** O ViaCEP: a resposta de cada CEP (só números); sem ela, `{ erro: true }`. */
  ceps: {} as Record<string, () => Promise<Response>>,
  chamadas: [] as string[],
  falhaAoSalvar: 0,
  /** Segura as chamadas da configuração (o servidor demorando): `obter` ou `salvar`. */
  segurar: undefined as { metodo: string; ate: Promise<void> } | undefined,
};

beforeEach(() => {
  estado.sessao = 'u1';
  servidor.segurar = undefined;
  servidor.papel = 'adm';
  servidor.entrada = undefined;
  // `campoNovo`: o que o servidor guarda e esta versão das telas não conhece
  servidor.configuracao = { chavePix: 'pix', whatsapp: '119', contatoPublico: { email: 'a@b.co' }, campoNovo: { x: 1 } };
  servidor.leituras = {};
  servidor.ceps = {};
  servidor.chamadas = [];
  servidor.falhaAoSalvar = 0;
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init: { method?: string; body?: string } = {}) => {
      const cep = /^https:\/\/viacep\.com\.br\/ws\/(\d{8})\/json\/$/.exec(url)?.[1];
      if (cep) {
        servidor.chamadas.push(`cep ${cep}`);
        return servidor.ceps[cep]?.() ?? json({ erro: true });
      }
      const caminho = url.replace(API, '');
      if (caminho === '/api/regramais/entrada') {
        await servidor.entrada;
        return json({ loja: { id: 'l1', nome: 'Loja', endereco: `${API}/loja-um` }, papel: servidor.papel, plataforma: false });
      }
      if (caminho === '/api/repositorio') {
        const { grupo, metodo, args } = JSON.parse(init.body!) as { grupo: string; metodo: string; args: unknown[] };
        servidor.chamadas.push(`${grupo}.${metodo}`);
        if (servidor.segurar?.metodo === metodo) await servidor.segurar.ate;
        if (grupo === 'configuracao' && metodo === 'obter') {
          const lida = servidor.configuracao;
          await new Promise((r) => setTimeout(r, 10));
          return json({ resultado: lida, vazio: false });
        }
        if (grupo === 'configuracao' && metodo === 'salvar') {
          await new Promise((r) => setTimeout(r, 10));
          if (servidor.falhaAoSalvar-- > 0) return json({ erro: 'Não deu.', acesso: true }, 400);
          servidor.configuracao = args[0] as Record<string, unknown>;
          return json({ vazio: true });
        }
        return json({ resultado: servidor.leituras[`${grupo}.${metodo}`] ?? null, vazio: false });
      }
      servidor.chamadas.push(`${init.method ?? 'GET'} ${caminho} ${init.body ?? ''}`.trim());
      if (caminho.startsWith('/api/buffet/link')) return caminho.endsWith('nome=Admin') ? json({ muda: false, erro: 'Este nome não pode ser usado.' }) : json({ muda: true, endereco: `${API}/festa-boa` });
      if (caminho === '/api/buffet/nome') return JSON.parse(init.body!).nome ? json({}) : json({ erro: 'Informe o nome da loja.', acesso: true }, 400);
      return json({ erro: 'não esperado' }, 500);
    }),
  );
});
afterEach(() => vi.unstubAllGlobals());

function cliente() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
  return { qc, wrapper };
}
const esperarOPapel = (qc: QueryClient) => waitFor(() => expect(qc.getQueryState(['encomendas', 'entrada', 'u1'])?.status).toBe('success'));

// ---------- os dados ----------

describe('as consultas das configurações', () => {
  it.each([
    ['frete.obter', useFrete, 'frete', { calcular: true }],
    ['cupons.listar', useCupons, 'cupons', [{ id: 'c1', codigo: 'NATAL' }]],
    ['contatoDoBuffet.obter', useContatoDoBuffet, 'contato-do-buffet', { nome: 'Ana', telefones: ['(11) 91234-5678'] }],
    ['usuarios.listar', useUsuarios, 'usuarios', [{ id: 'u', nome: 'Bia' }]],
    ['identidade.obter', useIdentidadeVisual, 'identidade', { conjunto: 'vinho' }],
  ] as const)('%s', async (chamada, usar, chave, resposta) => {
    servidor.leituras[chamada] = resposta;
    const { qc, wrapper } = cliente();
    const { result } = renderHook<{ data?: unknown }, unknown>(() => usar(), { wrapper });
    await waitFor(() => expect(result.current.data).toEqual(resposta));
    expect(servidor.chamadas).toEqual([chamada]);
    expect(qc.getQueryData(['encomendas', chave])).toEqual(resposta);
  });

  it('sem o contato configurado: null, e não uma consulta com erro', async () => {
    const { wrapper } = cliente();
    const { result } = renderHook(() => useContatoDoBuffet(), { wrapper });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toBeNull();
  });

  it('o link de um nome e a gravação do nome, com a recusa no texto do servidor', async () => {
    expect(await linkDoNome('Festa & Boa')).toEqual({ muda: true, endereco: `${API}/festa-boa` });
    expect(await linkDoNome('Admin')).toEqual({ muda: false, erro: 'Este nome não pode ser usado.' });
    expect(await salvarNomeDaLoja('Festa Boa')).toBeUndefined();
    expect(servidor.chamadas).toEqual(['GET /api/buffet/link?nome=Festa%20%26%20Boa', 'GET /api/buffet/link?nome=Admin', 'POST /api/buffet/nome {"nome":"Festa Boa"}']);
    await expect(salvarNomeDaLoja('')).rejects.toThrow('Informe o nome da loja.');
  });
});

describe('gravar uma parte da configuração', () => {
  it('dois cartões salvos quase juntos: as duas partes ficam, e o que a tela não conhece também', async () => {
    const { wrapper } = cliente();
    const salvos: string[] = [];
    const { result } = renderHook(() => ({ a: useSalvarConfiguracao(() => salvos.push('a')), b: useSalvarConfiguracao(() => salvos.push('b')) }), { wrapper });
    act(() => {
      result.current.a.mutate({ chavePix: 'nova' });
      result.current.b.mutate({ vitrineAberta: { ligada: false, automatico: false, dias: [] } });
    });
    await waitFor(() => expect(salvos).toEqual(['a', 'b']));
    expect(servidor.configuracao).toEqual({
      chavePix: 'nova',
      whatsapp: '119',
      contatoPublico: { email: 'a@b.co' },
      campoNovo: { x: 1 },
      vitrineAberta: { ligada: false, automatico: false, dias: [] },
    });
  });

  it('a primeira recusada não trava a segunda', async () => {
    servidor.falhaAoSalvar = 1;
    const { wrapper } = cliente();
    const { result } = renderHook(() => ({ a: useSalvarConfiguracao(() => undefined), b: useSalvarConfiguracao(() => undefined) }), { wrapper });
    act(() => {
      result.current.a.mutate({ chavePix: 'nova' });
      result.current.b.mutate({ whatsapp: '555' });
    });
    await waitFor(() => expect(result.current.b.isSuccess).toBe(true));
    expect(result.current.a.isError).toBe(true);
    expect(servidor.configuracao).toMatchObject({ chavePix: 'pix', whatsapp: '555' });
  });

  it.each(['obter', 'salvar'])('a conta troca enquanto o %s do primeiro não volta: nada mais é gravado com a sessão nova', async (metodo) => {
    let soltar = () => undefined as void;
    servidor.segurar = { metodo, ate: new Promise((r) => (soltar = r)) };
    const { wrapper } = cliente();
    const { result } = renderHook(() => ({ a: useSalvarConfiguracao(() => undefined), b: useSalvarConfiguracao(() => undefined) }), { wrapper });
    act(() => {
      result.current.a.mutate({ chavePix: 'da conta u1' });
      result.current.b.mutate({ whatsapp: 'da conta u1' });
    });
    await waitFor(() => expect(servidor.chamadas.at(-1)).toBe(`configuracao.${metodo}`));
    const antes = [...servidor.chamadas];
    estado.sessao = 'u2';
    await act(async () => soltar());
    await waitFor(() => expect(result.current.b.isError).toBe(true));
    expect(servidor.chamadas).toEqual(antes); // nem lida nem gravada com a conta nova
    expect(result.current.a.isError).toBe(metodo === 'obter');
    expect(servidor.configuracao.whatsapp).toBe('119');
  });

  it('salvar um cartão relê a configuração sem apagar o que está sendo digitado em outro', async () => {
    const { wrapper: Envolver } = cliente();
    function Pix() {
      const atual = useConfiguracao();
      const salvar = useSalvarConfiguracao(() => undefined);
      return (
        <>
          <output>{atual.data?.chavePix}</output>
          <button type="button" onClick={() => salvar.mutate({ chavePix: 'outra' })}>
            Salvar PIX
          </button>
        </>
      );
    }
    function Outro() {
      const [texto, setTexto] = useState('');
      return <Campo rotulo="WhatsApp" value={texto} onChange={(e) => setTexto(e.target.value)} />;
    }
    render(
      <Envolver>
        <Pix />
        <Outro />
      </Envolver>,
    );
    await screen.findByText('pix');
    fireEvent.change(screen.getByLabelText('WhatsApp'), { target: { value: '1234' } });
    fireEvent.click(screen.getByRole('button', { name: 'Salvar PIX' }));
    await screen.findByText('outra');
    expect(screen.getByLabelText('WhatsApp')).toHaveValue('1234');
  });
});

// ---------- o cartão ----------

const mexeu = vi.fn();
beforeEach(() => mexeu.mockReset());

function Cartao({ livre }: { livre?: boolean }) {
  const [nome, setNome] = useState('Festa');
  return (
    <SecaoDeConfiguracao titulo="Endereço de retirada" icone={Store} livre={livre}>
      {(id) => (
        <form aria-labelledby={id} onSubmit={(e) => { e.preventDefault(); mexeu('enviar'); }}>
          <CorpoDaSecao className="sm:grid-cols-2">
            <Campo rotulo="Nome" value={nome} onChange={(e) => setNome(e.target.value)} />
            <Switch aria-label="Ligar" onCheckedChange={() => mexeu('ligar')} />
            <FiltroDropdown ariaLabel="Escolher" rotuloTodos="Todos" opcoes={[{ value: 'a', label: 'Opção A' }]} valores={[]} onChange={() => mexeu('escolher')} />
            <button type="button" onClick={() => mexeu('copiar')}>
              Copiar
            </button>
            <a href="#frete" onClick={() => mexeu('link')}>
              Ir para o frete
            </a>
            <div data-testid="soltar" onDrop={() => mexeu('soltar')} />
          </CorpoDaSecao>
          <RodapeDaSecao rotulo="Salvar endereço" salvo textoSalvo="Endereço salvo" />
        </form>
      )}
    </SecaoDeConfiguracao>
  );
}
async function abrir(filho: ReactNode) {
  const { qc, wrapper } = cliente();
  render(filho, { wrapper });
  await esperarOPapel(qc);
}

describe('SecaoDeConfiguracao', () => {
  it('o adm: a parte com o título e a âncora, os campos livres e o Salvar com o aviso', async () => {
    await abrir(<Cartao />);
    const parte = screen.getByRole('region', { name: 'Endereço de retirada' });
    expect(parte).toHaveAttribute('id', 'parte-endereco-de-retirada');
    expect(ancoraDaSecao('Rodapé da loja')).toBe('parte-rodape-da-loja');
    expect(within(parte).getByRole('heading', { level: 2 })).toHaveTextContent('Endereço de retirada');
    expect(await within(parte).findByRole('button', { name: 'Salvar endereço' })).toBeEnabled();
    expect(within(parte).getByRole('status')).toHaveTextContent('Endereço salvo');
    expect(screen.getByLabelText('Nome')).toBeEnabled();
    const u = userEvent.setup();
    await u.click(screen.getByRole('switch', { name: 'Ligar' }));
    await u.click(screen.getByRole('button', { name: 'Escolher' }));
    await u.click(await screen.findByRole('menuitemcheckbox', { name: 'Opção A' }));
    await u.click(screen.getByRole('button', { name: 'Salvar endereço' }));
    expect(mexeu.mock.calls.flat()).toEqual(['ligar', 'escolher', 'enviar']);
  });

  it('a leitura: tudo travado e sem o Salvar; nada abre, liga nem recebe arquivo; o link continua', async () => {
    servidor.papel = 'leitura';
    await abrir(<Cartao />);
    expect(screen.getByLabelText('Nome')).toBeDisabled();
    expect(screen.getByLabelText('Nome')).toHaveValue('Festa');
    expect(screen.getByRole('group', { name: 'Endereço de retirada' })).toBeDisabled();
    expect(screen.queryByRole('button', { name: 'Salvar endereço' })).toBeNull();
    expect(screen.queryByRole('status')).toBeNull();
    fireEvent.click(screen.getByRole('switch', { name: 'Ligar' }));
    fireEvent.click(screen.getByRole('button', { name: 'Copiar' }));
    // o menu do Radix abre no pointerdown, que o navegador ainda manda para o botão travado
    fireEvent.pointerDown(screen.getByRole('button', { name: 'Escolher' }), { button: 0, ctrlKey: false });
    expect(screen.queryByRole('menuitemcheckbox', { name: 'Opção A' })).toBeNull();
    fireEvent.drop(screen.getByTestId('soltar'));
    expect(mexeu).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('link', { name: 'Ir para o frete' }));
    expect(mexeu).toHaveBeenCalledWith('link');
  });

  it('`livre`: continua clicável para a leitura', async () => {
    servidor.papel = 'leitura';
    await abrir(<Cartao livre />);
    fireEvent.click(screen.getByRole('button', { name: 'Copiar' }));
    expect(mexeu).toHaveBeenCalledWith('copiar');
    expect(screen.queryByRole('button', { name: 'Salvar endereço' })).toBeNull();
  });

  it('enquanto o papel carrega, travado; o papel chega e nada é montado de novo', async () => {
    let chegar = () => undefined as void;
    servidor.entrada = new Promise((r) => (chegar = r));
    const { wrapper } = cliente();
    render(<Cartao />, { wrapper });
    const campo = screen.getByLabelText('Nome');
    expect(campo).toBeDisabled();
    expect(screen.queryByRole('button', { name: 'Salvar endereço' })).toBeNull();
    await act(async () => chegar());
    expect(await screen.findByRole('button', { name: 'Salvar endereço' })).toBeInTheDocument();
    expect(screen.getByLabelText('Nome')).toBe(campo);
    expect(campo).toBeEnabled();
  });

  it('o Salvar com `aoClicar` não envia o formulário; desabilitado, não clica', async () => {
    await abrir(<RodapeDaSecao rotulo="Salvar" salvo={false} aoClicar={() => mexeu('clicou')} />);
    const botao = await screen.findByRole('button', { name: 'Salvar' });
    expect(botao).toHaveAttribute('type', 'button');
    fireEvent.click(botao);
    expect(mexeu).toHaveBeenCalledWith('clicou');
  });

  it('um grupo: o título pequeno; a explicação vira o "i" e, para a leitura (o "i" ficaria travado), a frase à vista', async () => {
    const grupo = (
      <SecaoDeConfiguracao titulo="Identidade visual" icone={Store}>
        {() => (
          <GrupoDaSecao titulo="Logos" descricao="Uma frase.">
            <p>miolo</p>
          </GrupoDaSecao>
        )}
      </SecaoDeConfiguracao>
    );
    await abrir(grupo);
    expect(screen.getByRole('heading', { level: 3, name: 'Logos' })).toBeInTheDocument();
    fireEvent.click(await screen.findByRole('button', { name: 'Sobre: Logos' }));
    expect(await screen.findByText('Uma frase.')).toBeInTheDocument();
  });

  it('o grupo para a leitura', async () => {
    servidor.papel = 'leitura';
    await abrir(
      <GrupoDaSecao titulo="Logos" descricao="Uma frase.">
        <p>miolo</p>
      </GrupoDaSecao>,
    );
    expect(screen.getByText('Uma frase.')).toBeInTheDocument();
    expect(screen.queryByRole('button')).toBeNull();
  });
});

describe('Campo', () => {
  it('liga o rótulo e a mensagem de erro ao campo', () => {
    render(<Campo rotulo="CEP" erro="CEP com 8 números." defaultValue="01" />);
    const campo = screen.getByLabelText('CEP');
    expect(campo).toHaveAttribute('aria-invalid', 'true');
    expect(campo).toHaveAccessibleDescription('CEP com 8 números.');
  });
});

// ---------- o endereço ----------

describe('CamposDoEndereco', () => {
  let ultimo: Endereco;
  function Endereco({ inicial = {}, ...resto }: { inicial?: Partial<Endereco>; manterDigitado?: boolean; erros?: Partial<Record<keyof Endereco, string>> }) {
    const [valor, setValor] = useState<Endereco>({ ...ENDERECO_VAZIO, ...inicial });
    ultimo = valor;
    return <CamposDoEndereco valor={valor} aoMudar={setValor} erros={{}} {...resto} />;
  }
  const digitar = (rotulo: string, valor: string) => fireEvent.change(screen.getByLabelText(rotulo), { target: { value: valor } });
  const SE = { logradouro: 'Praça da Sé', bairro: 'Sé', localidade: 'São Paulo', uf: 'SP' };

  it('o CEP completo completa o que está vazio; o que a pessoa digitou fica', async () => {
    servidor.ceps['01001000'] = async () => json(SE);
    render(<Endereco />);
    digitar('Bairro', 'Centro');
    digitar('CEP', '01001000');
    await waitFor(() => expect(ultimo).toMatchObject({ cep: '01001-000', logradouro: 'Praça da Sé', bairro: 'Centro', cidade: 'São Paulo', uf: 'SP' }));
    expect(screen.getByLabelText('Estado')).toHaveTextContent('SP');
  });

  it('com `manterDigitado`, o que já estava guardado também fica; sem ele, o CEP novo troca', async () => {
    servidor.ceps['01001000'] = async () => json(SE);
    const { unmount } = render(<Endereco inicial={{ logradouro: 'Rua Guardada' }} manterDigitado />);
    digitar('CEP', '01001000');
    await waitFor(() => expect(ultimo.cidade).toBe('São Paulo'));
    expect(ultimo.logradouro).toBe('Rua Guardada');
    unmount();
    render(<Endereco inicial={{ logradouro: 'Rua Guardada' }} />);
    digitar('CEP', '01001000');
    await waitFor(() => expect(ultimo.logradouro).toBe('Praça da Sé'));
  });

  it('o que é digitado enquanto a busca não volta não se perde', async () => {
    let chegar = (_: Response) => undefined as void;
    servidor.ceps['01001000'] = () => new Promise((r) => (chegar = r));
    render(<Endereco />);
    digitar('CEP', '01001000');
    digitar('Endereço', 'Rua Minha');
    digitar('Número', '10');
    await act(async () => chegar(json(SE)));
    await waitFor(() => expect(ultimo.cidade).toBe('São Paulo'));
    expect(ultimo).toMatchObject({ logradouro: 'Rua Minha', numero: '10' });
  });

  it('CEP que não existe ou sem rede: avisa e os campos continuam livres; incompleto não busca', async () => {
    servidor.ceps['01001000'] = () => Promise.reject(new TypeError('rede'));
    render(<Endereco />);
    digitar('CEP', '0100');
    expect(servidor.chamadas).toEqual([]);
    digitar('CEP', '99999999');
    expect(await screen.findByText('CEP não encontrado.')).toHaveAttribute('role', 'status');
    digitar('CEP', '0100');
    expect(screen.queryByText('CEP não encontrado.')).toBeNull();
    digitar('CEP', '01001000');
    expect(await screen.findByText('CEP não encontrado.')).toBeInTheDocument();
    digitar('Cidade', 'Santos');
    expect(ultimo.cidade).toBe('Santos');
  });

  it('o estado é o FiltroDropdown, com todos os estados e o vazio, e mostra o erro', async () => {
    render(<Endereco erros={{ uf: 'Escolha o estado.' }} />);
    const estado = screen.getByLabelText('Estado');
    expect(document.querySelector('select')).toBeNull();
    expect(estado).toHaveTextContent('UF');
    expect(estado).toHaveAccessibleDescription('Escolha o estado.');
    const u = userEvent.setup();
    await u.click(estado);
    await u.click(await screen.findByRole('menuitemcheckbox', { name: 'RJ' }));
    expect(ultimo.uf).toBe('RJ');
    await u.click(estado);
    await u.click(await screen.findByRole('menuitemcheckbox', { name: 'UF' }));
    expect(ultimo.uf).toBe('');
  });
});

// ---------- o logo e o banner ----------

describe('de onde vêm o logo, a capa e o banner', () => {
  it('do endereço da loja da entrada, com a versão', async () => {
    await buscarEntrada();
    const arquivo = { tipo: 'image/png', versao: 'v 1' };
    expect(enderecoDoLogo(arquivo)).toBe(`${API}/loja-um/api/logo-do-buffet?v=v%201`);
    expect(enderecoDoLogo(arquivo, 'escuro')).toBe(`${API}/loja-um/api/logo-escuro-do-buffet?v=v%201`);
    expect(enderecoDaCapa(arquivo)).toBe(`${API}/loja-um/api/capa-do-buffet?v=v%201`);
    expect(enderecoDaCapa(undefined)).toBeUndefined();
    expect(bannerNaTela({ capa: arquivo }).midias).toEqual([{ id: ID_DA_CAPA, src: `${API}/loja-um/api/capa-do-buffet?v=v%201`, video: false }]);
    expect(bannerNaTela({ banner: { modo: 'carrossel', passagem: 'manual', midias: [{ id: 'm1', tipo: 'video/mp4' }] } })).toEqual({
      modo: 'carrossel',
      passagem: 'manual',
      midias: [{ id: 'm1', src: `${API}/loja-um/api/midia/m1`, video: true }],
    });
  });

  it('o banner estático com duas mídias é recusado', () => {
    expect(errosDoBanner({ modo: 'estatico', passagem: 'automatica', midias: [{ id: 'a' }, { id: 'b' }] }, ['a', 'b'])).toEqual([MENSAGEM_ESTATICO_COM_UMA]);
  });
});

it('as chaves novas começam por "encomendas" (o vigia da versão invalida por aí)', () => {
  const { frete, cupons, contatoDoBuffet, usuarios, identidade } = chavesDasEncomendas;
  for (const chave of [frete, cupons, contatoDoBuffet, usuarios, identidade]) expect(chave[0]).toBe('encomendas');
});

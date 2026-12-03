// Configurações da loja › Informações da loja: os sete cartões, com os casos da origem (adm/cartao-da-vitrine,
// vitrine-aberta, avaliacoes, configuracoes, contatos-da-loja e o contato de usuarios-e-atribuicao) e os do Regra+: o nome
// novo muda o endereço sem recarregar a página, as marcas de lido não se perdem e a leitura só vê. O servidor é de mentira.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query';
import { Image } from 'lucide-react';
import { ENDERECO_DAS_ENCOMENDAS, useEntradaNasEncomendas } from '@/encomendas/dados/api';
import { esquecerALojaLigada, useCaixaDeEntrada, useMarcasDeLido } from '@/encomendas/dados/caixa-de-entrada';
import { enderecoDaMidia } from '@/encomendas/dados/midias';
import { chamarRepositorio } from '@/encomendas/dados/repositorio';
import { InformacoesDaLoja } from '@/encomendas/telas/configuracoes/informacoes-da-loja';
import { SecaoDeConfiguracao } from '@/encomendas/telas/configuracoes/secao';

vi.setConfig({ testTimeout: 20_000 });

vi.mock('@/integrations/supabase/client', () => ({
  supabase: { auth: { getSession: async () => ({ data: { session: { access_token: 't', user: { id: 'u1' } } } }) } },
}));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u1' } }) }));

const API = ENDERECO_DAS_ENCOMENDAS;
const SEM_PROTOCOLO = API.replace(/^https?:\/\//, '');
const LOJA_REGRA_3 = '00000000-0000-4000-8000-000000000001';
const json = (corpo: unknown, status = 200) => new Response(JSON.stringify(corpo), { status });
const recusa = (erro: string, status = 400) => json({ erro, acesso: true }, status);

const inicio = () => ({
  papel: 'adm' as 'adm' | 'leitura',
  loja: { id: 'l1', nome: 'Buffet A', endereco: `${API}/buffet-a` },
  /** Quantas leituras da entrada falham a partir de agora. */
  entradaFalha: 0,
  configuracao: { chavePix: '', whatsapp: '', nomeDoBuffet: 'Nome do PIX', enderecoRetirada: '', campoNovo: 1 } as Record<string, unknown>,
  contato: null as unknown,
  contatoFalha: false,
  configuracaoFalha: false,
  salvarFalha: 0,
  link: { muda: true, endereco: `${API}/casa-da-ana` } as { muda: boolean; endereco?: string; erro?: string },
  /** Outra resposta de `POST /api/buffet/nome`. */
  aoRenomear: undefined as (() => Response | Promise<Response>) | undefined,
  /** As gravações só respondem quando esta promessa termina. */
  salvarPreso: undefined as Promise<void> | undefined,
  chamadas: [] as string[],
});
let servidor = inicio();

async function rota(url: string, init: RequestInit = {}): Promise<Response> {
  expect(url.startsWith(API)).toBe(true);
  const caminho = url.slice(API.length);
  const corpo = init.body ? JSON.parse(String(init.body)) : undefined;
  if (caminho === '/api/regramais/entrada') {
    servidor.chamadas.push('entrada');
    if (servidor.entradaFalha > 0) {
      servidor.entradaFalha--;
      return json({ erro: 'Não foi possível concluir.' }, 500);
    }
    return json({ loja: { ...servidor.loja }, papel: servidor.papel, plataforma: false });
  }
  if (caminho === '/api/repositorio') {
    const { grupo, metodo, args } = corpo as { grupo: string; metodo: string; args: unknown[] };
    const quem = `${grupo}.${metodo}`;
    servidor.chamadas.push(quem);
    if (metodo === 'salvar' && servidor.papel !== 'adm') return recusa('Você não tem permissão para isso.', 403);
    if (metodo === 'salvar') await servidor.salvarPreso;
    if (metodo === 'salvar' && servidor.salvarFalha > 0) {
      servidor.salvarFalha--;
      return json({ erro: 'Não foi possível concluir.' }, 500);
    }
    if (quem === 'configuracao.obter' && servidor.configuracaoFalha) return json({ erro: 'Não foi possível concluir.' }, 500);
    if (quem === 'configuracao.obter') return json({ resultado: { ...servidor.configuracao, nomeOficial: servidor.loja.nome }, versao: 1 });
    if (quem === 'configuracao.salvar') {
      const guardar = { ...(args[0] as Record<string, unknown>) };
      delete guardar.nomeOficial; // o do cadastro nunca é gravado por aqui
      servidor.configuracao = guardar;
      return json({ vazio: true, versao: 2 });
    }
    if (quem === 'contatoDoBuffet.obter') return servidor.contatoFalha ? json({ erro: 'Não foi possível concluir.' }, 500) : json({ resultado: servidor.contato, versao: 1 });
    if (quem === 'contatoDoBuffet.salvar') {
      const c = args[0] as { nome: string; telefones: string[] };
      servidor.contato = !c.nome && !c.telefones.length ? null : c;
      return json({ vazio: true, versao: 2 });
    }
    if (quem === 'produtos.listar') return json({ resultado: [{ id: 'p', miniatura: '/api/midia/mini' }], versao: 1 });
    return recusa(`Método desconhecido: ${quem}`, 404);
  }
  servidor.chamadas.push(`${init.method ?? 'GET'} ${caminho}${corpo ? ` ${JSON.stringify(corpo)}` : ''}`);
  if (caminho.startsWith('/api/buffet/link')) return json(servidor.link);
  if (caminho === '/api/buffet/nome') {
    if (servidor.aoRenomear) return servidor.aoRenomear();
    if (!corpo.nome) return recusa('Informe o nome da loja.');
    servidor.loja = { ...servidor.loja, nome: corpo.nome, endereco: servidor.link.endereco ?? servidor.loja.endereco };
    return json({});
  }
  if (caminho === '/api/caixa-de-entrada')
    return json({ festaSalva: [{ id: 'a1', tipo: 'aviso', titulo: 'A', texto: 'B', em: '2026-11-08T12:00:00.000Z', lida: false }], meuBuffet: [], naoLidas: 1 });
  if (caminho === '/api/caixa-de-entrada/lidas') return json({ ok: true });
  return json({ erro: 'Endereço não encontrado' }, 404);
}
vi.stubGlobal('fetch', rota);

/** O que está em volta na página de verdade: um cartão com fotos (a Identidade visual) e o sino da caixa de entrada. */
function EmVolta() {
  const entrada = useEntradaNasEncomendas();
  const produtos = useQuery({ queryKey: ['encomendas', 'produtos'], queryFn: () => chamarRepositorio<{ miniatura: string }[]>('produtos', 'listar') });
  const caixa = useCaixaDeEntrada(!!entrada.data);
  const { marcarNaTela } = useMarcasDeLido();
  return (
    <>
      <SecaoDeConfiguracao titulo="Fotos" icone={Image}>
        {() => (
          <>
            <img alt="logo" src={enderecoDaMidia('/api/midia/logo')} />
            <img alt="miniatura" src={produtos.data?.[0].miniatura} />
          </>
        )}
      </SecaoDeConfiguracao>
      <output data-testid="nao-lidas">{caixa.data?.naoLidas}</output>
      <button type="button" onClick={() => marcarNaTela('a1')}>
        Ler o aviso
      </button>
    </>
  );
}

async function abrir({ emVolta = false } = {}) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 60_000 } } });
  const tela = render(
    <QueryClientProvider client={qc}>
      <InformacoesDaLoja />
      {emVolta && <EmVolta />}
    </QueryClientProvider>,
  );
  for (const chave of [
    ['encomendas', 'entrada', 'u1'],
    ['encomendas', 'configuracao'],
    ['encomendas', 'contato-do-buffet'],
  ])
    await waitFor(() => expect(qc.getQueryState(chave)?.status).toMatch(/success|error/));
  await act(() => new Promise<void>((r) => setTimeout(r, 10)));
  return { ...tela, qc };
}

const parte = (titulo: string) => within(screen.getByRole('region', { name: titulo }));
type Parte = ReturnType<typeof parte>;
const escrever = (p: Parte, rotulo: string, valor: string) => fireEvent.change(p.getByLabelText(rotulo), { target: { value: valor } });
const clicar = (p: Parte, nome: string) => fireEvent.click(p.getByRole('button', { name: nome }));
const gravacoes = () => servidor.chamadas.filter((c) => c.endsWith('.salvar') || c.startsWith('POST /api/buffet'));
function areaDeTransferencia() {
  const escreverNela = vi.fn(async () => undefined);
  Object.defineProperty(navigator, 'clipboard', { value: { writeText: escreverNela }, configurable: true });
  return escreverNela;
}
const abrirAVitrine = () => parte('Sua vitrine').getByRole('link', { name: 'Abrir a vitrine em outra aba' });

beforeEach(() => {
  servidor = inicio();
  // a fila das marcas de lido é do módulo: começa vazia em cada teste
  esquecerALojaLigada(new QueryClient());
});
afterEach(cleanup);

describe('Informações da loja', () => {
  it('os sete cartões na ordem de hoje, sem <h1> nem <select>', async () => {
    await abrir();
    expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual([
      'Sua vitrine',
      'Vitrine aberta',
      'Avaliações',
      'Mudar nome da loja',
      'Pagamento',
      'Rodapé da loja',
      'Contato do responsável pela loja',
    ]);
    expect(screen.queryByRole('heading', { level: 1 })).toBeNull();
    expect(document.querySelector('select')).toBeNull();
  });

  it('salvar um cartão não grava nem apaga o que está sendo digitado nos outros', async () => {
    await abrir();
    escrever(parte('Rodapé da loja'), 'Instagram', '@nova');
    escrever(parte('Contato do responsável pela loja'), 'Nome do responsável', 'Regina');
    escrever(parte('Mudar nome da loja'), 'Nome da loja', 'Outro nome');
    escrever(parte('Pagamento'), 'Chave PIX', 'pix@buffet.com');
    clicar(parte('Pagamento'), 'Salvar pagamento');
    await parte('Pagamento').findByText('Salvo');
    // a leitura da tela, a de antes de gravar e a releitura
    await waitFor(() => expect(servidor.chamadas.filter((c) => c === 'configuracao.obter')).toHaveLength(3));
    await act(() => new Promise<void>((r) => setTimeout(r, 20)));
    expect(servidor.configuracao).toEqual({ chavePix: 'pix@buffet.com', whatsapp: '', nomeDoBuffet: 'Nome do PIX', enderecoRetirada: '', campoNovo: 1 });
    expect(screen.getByLabelText('Instagram')).toHaveValue('@nova');
    expect(screen.getByLabelText('Nome do responsável')).toHaveValue('Regina');
    expect(screen.getByLabelText('Nome da loja')).toHaveValue('Outro nome');
  });

  it('a configuração que não carregou: nada grava por cima da guardada; lida depois, os campos vêm e o Salvar volta', async () => {
    servidor.configuracao.chavePix = 'pix@guardado.com';
    servidor.configuracaoFalha = true;
    const { qc } = await abrir();
    const botoes = ['Vitrine Ligada', 'Salvar vitrine', 'Avaliações Desligadas', 'Salvar nome', 'Salvar pagamento', 'Adicionar link', 'Salvar rodapé'];
    for (const nome of botoes) expect(screen.getByRole('button', { name: nome }), nome).toBeDisabled();
    servidor.configuracaoFalha = false;
    await act(() => qc.invalidateQueries({ queryKey: ['encomendas', 'configuracao'] }));
    await waitFor(() => expect(screen.getByLabelText('Chave PIX')).toHaveValue('pix@guardado.com'));
    for (const nome of botoes) expect(screen.getByRole('button', { name: nome }), nome).toBeEnabled();
    expect(gravacoes()).toEqual([]);
  });

  it('a leitura: vê tudo travado, sem Salvar, Adicionar nem Remover; abrir e copiar o endereço continuam', async () => {
    servidor.papel = 'leitura';
    servidor.configuracao = { ...servidor.configuracao, chavePix: 'pix@a.com', contatoPublico: { instagram: 'a', links: [{ nome: 'Blog', endereco: 'https://blog.com.br' }] } };
    servidor.contato = { nome: 'Regina', telefones: ['(11) 95555-4444', '(11) 93333-2222'] };
    await abrir();
    expect(screen.getByLabelText('Chave PIX')).toHaveValue('pix@a.com');
    expect(screen.getByLabelText('Nome do link')).toHaveValue('Blog');
    expect(screen.getByLabelText('Telefone reserva 1')).toHaveValue('(11) 93333-2222');
    for (const campo of screen.getAllByRole('textbox')) expect(campo).toBeDisabled();
    expect(screen.queryByRole('button', { name: /^(Salvar|Adicionar|Remover)/ })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Vitrine Ligada' }));
    fireEvent.click(screen.getByRole('button', { name: 'Avaliações Desligadas' }));
    expect(screen.getByRole('button', { name: 'Vitrine Ligada' })).toBeDisabled();
    expect(gravacoes()).toEqual([]);

    const copiar = areaDeTransferencia();
    expect(abrirAVitrine()).toHaveAttribute('href', `${API}/buffet-a`);
    clicar(parte('Sua vitrine'), 'Copiar');
    expect(await parte('Sua vitrine').findByRole('button', { name: 'Copiado' })).toBeInTheDocument();
    expect(copiar).toHaveBeenCalledWith(`${API}/buffet-a`);
  });
});

describe('Sua vitrine', () => {
  it('o endereço sem o protocolo, como link para o completo em outra aba; Copiar leva o completo', async () => {
    const copiar = areaDeTransferencia();
    await abrir();
    const p = parte('Sua vitrine');
    expect(p.getByRole('link', { name: `${SEM_PROTOCOLO}/buffet-a` })).toHaveAttribute('href', `${API}/buffet-a`);
    expect(abrirAVitrine()).toHaveAttribute('target', '_blank');
    expect(abrirAVitrine()).toHaveAttribute('rel', 'noreferrer');
    clicar(p, 'Copiar');
    expect(copiar).toHaveBeenCalledWith(`${API}/buffet-a`);
    expect(await p.findByRole('button', { name: 'Copiado' })).toBeInTheDocument();
  });

  it('sem o endereço, o cartão não aparece', async () => {
    servidor.entradaFalha = 1;
    await abrir();
    expect(screen.queryByText('Sua vitrine')).toBeNull();
  });
});

describe('Vitrine aberta', () => {
  it('de fábrica: ligada e sem o horário automático', async () => {
    await abrir();
    const p = parte('Vitrine aberta');
    expect(p.getByRole('button', { name: 'Vitrine Ligada' })).toHaveAttribute('aria-pressed', 'true');
    expect(p.getByRole('checkbox', { name: 'Abrir e fechar sozinha pelo horário' })).not.toBeChecked();
    expect(p.queryByRole('list', { name: 'Horário da vitrine' })).toBeNull();
  });

  it('o horário automático: a semana começa na segunda; só confere o formato (a madrugada vale)', async () => {
    await abrir();
    const p = parte('Vitrine aberta');
    fireEvent.click(p.getByRole('checkbox', { name: 'Abrir e fechar sozinha pelo horário' }));
    const dias = within(p.getByRole('list', { name: 'Horário da vitrine' })).getAllByRole('listitem');
    expect(dias.map((d) => d.getAttribute('aria-label'))).toEqual(['Segunda-Feira', 'Terça-Feira', 'Quarta-Feira', 'Quinta-Feira', 'Sexta-Feira', 'Sábado', 'Domingo']);
    fireEvent.click(p.getByRole('checkbox', { name: 'Segunda-Feira' }));
    escrever(p, 'Segunda-Feira: início', '18');
    escrever(p, 'Segunda-Feira: fim', '0200');
    clicar(p, 'Salvar vitrine');
    expect(await p.findByText('Segunda-Feira: informe o início e o fim no formato 09:00.')).toBeInTheDocument();
    expect(gravacoes()).toEqual([]);
    escrever(p, 'Segunda-Feira: início', '1800');
    clicar(p, 'Salvar vitrine');
    await p.findByText('Salvo');
    const guardada = servidor.configuracao.vitrineAberta as { ligada: boolean; automatico: boolean; dias: { aberto: boolean }[] };
    expect(guardada).toMatchObject({ ligada: true, automatico: true });
    expect(guardada.dias[1]).toEqual({ aberto: true, inicio: '18:00', fim: '02:00' });
    expect(guardada.dias.filter((d) => d.aberto)).toHaveLength(1);
  });

  it('o botão liga e desliga na hora: grava só a chave, sem o horário ainda não salvo', async () => {
    await abrir();
    const p = parte('Vitrine aberta');
    fireEvent.click(p.getByRole('checkbox', { name: 'Abrir e fechar sozinha pelo horário' }));
    clicar(p, 'Vitrine Ligada');
    await waitFor(() => expect(servidor.configuracao.vitrineAberta).toMatchObject({ ligada: false, automatico: false }));
    const desligado = p.getByRole('button', { name: 'Vitrine Desligada' });
    expect(desligado).toHaveAttribute('aria-pressed', 'false');
    expect(p.getByRole('checkbox', { name: 'Abrir e fechar sozinha pelo horário' })).toBeChecked();
    await waitFor(() => expect(desligado).toBeEnabled());
    fireEvent.click(desligado);
    await waitFor(() => expect(servidor.configuracao.vitrineAberta).toMatchObject({ ligada: true }));
    expect(p.getByRole('button', { name: 'Vitrine Ligada' })).toBeInTheDocument();
  });

  it('se não gravar, o botão volta e aparece o aviso', async () => {
    servidor.salvarFalha = 1;
    await abrir();
    const p = parte('Vitrine aberta');
    clicar(p, 'Vitrine Ligada');
    expect(await p.findByText('Não foi possível salvar.')).toBeInTheDocument();
    expect(p.getByRole('button', { name: 'Vitrine Ligada' })).toHaveAttribute('aria-pressed', 'true');
    expect(servidor.configuracao.vitrineAberta).toBeUndefined();
  });
});

describe('Vitrine aberta: o botão e o Salvar esperam um pelo outro', () => {
  it.each([
    ['Vitrine Ligada', 'Salvar vitrine'],
    ['Salvar vitrine', /^Vitrine (Ligada|Desligada)$/],
  ])('%s gravando: o outro fica parado', async (primeiro, outro) => {
    let soltar!: () => void;
    servidor.salvarPreso = new Promise<void>((ok) => (soltar = ok));
    await abrir();
    const p = parte('Vitrine aberta');
    clicar(p, primeiro);
    await waitFor(() => expect(servidor.chamadas).toContain('configuracao.salvar'));
    expect(p.getByRole('button', { name: outro })).toBeDisabled();
    soltar();
    await waitFor(() => expect(p.getByRole('button', { name: outro })).toBeEnabled());
  });
});

describe('Avaliações', () => {
  it('desligadas sem nunca ligar; o botão liga e desliga na hora; se não gravar, volta', async () => {
    await abrir();
    const p = parte('Avaliações');
    clicar(p, 'Avaliações Desligadas');
    await waitFor(() => expect(servidor.configuracao.avaliacoesLigadas).toBe(true));
    const ligadas = p.getByRole('button', { name: 'Avaliações Ligadas' });
    expect(ligadas).toHaveAttribute('aria-pressed', 'true');
    await waitFor(() => expect(ligadas).toBeEnabled());
    servidor.salvarFalha = 1;
    fireEvent.click(ligadas);
    expect(await p.findByText('Não foi possível salvar.')).toBeInTheDocument();
    expect(p.getByRole('button', { name: 'Avaliações Ligadas' })).toBeEnabled();
    clicar(p, 'Avaliações Ligadas');
    await waitFor(() => expect(servidor.configuracao.avaliacoesLigadas).toBe(false));
  });
});

describe('Pagamento', () => {
  it('grava o titular, a chave PIX e o WhatsApp; nunca muda o nome oficial nem o link', async () => {
    await abrir();
    const p = parte('Pagamento');
    expect(p.getByLabelText('Titular do PIX')).toHaveValue('Nome do PIX');
    escrever(p, 'Titular do PIX', '  Ana   Souza ');
    escrever(p, 'Chave PIX', ' pix@buffet.com ');
    escrever(p, 'WhatsApp para contato', '11912345678');
    expect(p.getByLabelText('WhatsApp para contato')).toHaveValue('(11) 91234-5678');
    clicar(p, 'Salvar pagamento');
    expect(await p.findByText('Salvo')).toBeInTheDocument();
    expect(servidor.configuracao).toMatchObject({ nomeDoBuffet: 'Ana Souza', chavePix: 'pix@buffet.com', whatsapp: '(11) 91234-5678', campoNovo: 1 });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(servidor.chamadas.filter((c) => c.includes('/api/buffet/'))).toEqual([]);
    expect(servidor.loja.nome).toBe('Buffet A');
  });

  it('WhatsApp incompleto não salva; a falha ao gravar avisa', async () => {
    await abrir();
    const p = parte('Pagamento');
    escrever(p, 'WhatsApp para contato', '1191');
    clicar(p, 'Salvar pagamento');
    expect(await p.findByText('WhatsApp com DDD.')).toBeInTheDocument();
    expect(gravacoes()).toEqual([]);
    escrever(p, 'WhatsApp para contato', '');
    servidor.salvarFalha = 1;
    clicar(p, 'Salvar pagamento');
    expect(await p.findByText('Não foi possível salvar.')).toBeInTheDocument();
    expect(p.queryByText('Salvo')).toBeNull();
  });
});

describe('Mudar nome da loja', () => {
  const TITULO = 'Mudar nome da loja';
  async function mudarONome() {
    const p = parte(TITULO);
    await waitFor(() => expect(p.getByLabelText('Nome da loja')).toHaveValue('Buffet A'));
    escrever(p, 'Nome da loja', ' Casa  da Ana ');
    clicar(p, 'Salvar nome');
    return p;
  }
  const janela = async () => within(await screen.findByRole('dialog', { name: 'Nome da loja' }));

  it('o link muda: a confirmação mostra o link novo; cancelar não salva nada', async () => {
    await abrir();
    await mudarONome();
    const j = await janela();
    expect(j.getByText(`O link da vitrine vai mudar para ${SEM_PROTOCOLO}/casa-da-ana. O link antigo para de abrir na hora.`)).toBeInTheDocument();
    expect(servidor.chamadas).toContain('GET /api/buffet/link?nome=Casa%20da%20Ana');
    fireEvent.click(j.getByRole('button', { name: 'Cancelar' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(gravacoes()).toEqual([]);
  });

  it('confirmado: o endereço novo em "Sua vitrine" e nas fotos, sem perder o que está sendo digitado nem as marcas de lido', async () => {
    const { qc } = await abrir({ emVolta: true });
    await waitFor(() => expect(screen.getByAltText('miniatura')).toHaveAttribute('src', `${API}/buffet-a/api/midia/mini`));
    expect(screen.getByAltText('logo')).toHaveAttribute('src', `${API}/buffet-a/api/midia/logo`);
    await waitFor(() => expect(screen.getByTestId('nao-lidas')).toHaveTextContent('1'));
    // uma tela já fechada, com uma foto no endereço que vai deixar de existir
    qc.setQueryData(['encomendas', 'receitas'], [{ foto: `${API}/buffet-a/api/midia/x` }]);
    qc.setQueryData(['outra-parte-do-regramais'], 1);
    const digitado = parte('Pagamento').getByLabelText('Chave PIX');
    escrever(parte('Pagamento'), 'Chave PIX', 'ainda digitando');

    const p = await mudarONome();
    const j = await janela();
    // a marca ainda espera a gravação quando o nome muda
    fireEvent.click(screen.getByText('Ler o aviso'));
    fireEvent.click(j.getByRole('button', { name: 'Salvar' }));
    expect(await p.findByText('Salvo')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(gravacoes()).toEqual(['POST /api/buffet/nome {"nome":"Casa da Ana"}']);
    expect(p.getByLabelText('Nome da loja')).toHaveValue('Casa da Ana'); // sem os espaços a mais, como foi guardado
    expect(abrirAVitrine()).toHaveAttribute('href', `${API}/casa-da-ana`);
    expect(screen.getByAltText('logo')).toHaveAttribute('src', `${API}/casa-da-ana/api/midia/logo`);
    await waitFor(() => expect(screen.getByAltText('miniatura')).toHaveAttribute('src', `${API}/casa-da-ana/api/midia/mini`));
    expect(qc.getQueryData(['encomendas', 'receitas'])).toBeUndefined();
    expect(qc.getQueryData(['outra-parte-do-regramais'])).toBe(1);
    // o mesmo campo, com o que estava nele; o nome do PIX não muda
    expect(parte('Pagamento').getByLabelText('Chave PIX')).toBe(digitado);
    expect(digitado).toHaveValue('ainda digitando');
    expect(servidor.configuracao.nomeDoBuffet).toBe('Nome do PIX');
    expect(screen.getByTestId('nao-lidas')).toHaveTextContent('0');
    await waitFor(() => expect(servidor.chamadas).toContain('POST /api/caixa-de-entrada/lidas {"ids":["a1"]}'), { timeout: 3000 });
  });

  it('salvo, mas a entrada não foi relida: "Sua vitrine" já mostra o endereço confirmado', async () => {
    await abrir();
    const p = await mudarONome();
    const j = await janela();
    servidor.aoRenomear = () => {
      servidor.loja = { ...servidor.loja, nome: 'Casa da Ana', endereco: `${API}/casa-da-ana` };
      servidor.entradaFalha = 1;
      return json({});
    };
    fireEvent.click(j.getByRole('button', { name: 'Salvar' }));
    expect(await p.findByText('Salvo')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(servidor.entradaFalha).toBe(0);
    expect(abrirAVitrine()).toHaveAttribute('href', `${API}/casa-da-ana`);
    // o link antigo já não abre: as fotos não ficam com ele
    expect(enderecoDaMidia('/api/midia/logo')).not.toContain('buffet-a');
  });

  it('o link não muda: salva sem perguntar, e o nome novo vale nas outras telas', async () => {
    servidor.link = { muda: false };
    const { qc } = await abrir();
    const p = await mudarONome();
    expect(await p.findByText('Salvo')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(gravacoes()).toEqual(['POST /api/buffet/nome {"nome":"Casa da Ana"}']);
    expect(qc.getQueryData(['encomendas', 'entrada', 'u1'])).toMatchObject({ loja: { nome: 'Casa da Ana', endereco: `${API}/buffet-a` } });
  });

  it('o link de outro buffet: o erro no campo e nada é salvo', async () => {
    servidor.link = { muda: false, erro: 'Este endereço já está em uso.' };
    await abrir();
    const p = await mudarONome();
    expect(await p.findByText('Este endereço já está em uso.')).toBeInTheDocument();
    expect(gravacoes()).toEqual([]);
  });

  it('o servidor recusa ao salvar: a janela fecha, o erro no campo e o endereço continua', async () => {
    servidor.aoRenomear = () => recusa('Este endereço já está em uso.');
    await abrir();
    const p = await mudarONome();
    fireEvent.click((await janela()).getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(await p.findByText('Este endereço já está em uso.')).toBeInTheDocument();
    expect(p.queryByText('Salvo')).toBeNull();
    expect(abrirAVitrine()).toHaveAttribute('href', `${API}/buffet-a`);
  });

  it('sem conexão ao salvar: "Não foi possível salvar.", e não o texto de carregar', async () => {
    servidor.link = { muda: false };
    servidor.aoRenomear = () => {
      throw new TypeError('Failed to fetch');
    };
    await abrir();
    const p = await mudarONome();
    expect(await p.findByText('Não foi possível salvar.')).toBeInTheDocument();
  });

  it.each([
    ['a resposta se perdeu', () => { throw new TypeError('Failed to fetch'); }],
    ['o servidor mudou o link e falhou depois', () => json({ erro: 'Não foi possível concluir.' }, 500)],
  ])('gravado com erro (%s): mostra o erro, e o endereço e as fotos são os que valem no servidor', async (_caso, responder) => {
    servidor.aoRenomear = () => {
      servidor.loja = { ...servidor.loja, endereco: `${API}/casa-da-ana` };
      return responder();
    };
    const { qc } = await abrir({ emVolta: true });
    const p = await mudarONome();
    fireEvent.click((await janela()).getByRole('button', { name: 'Salvar' }));
    expect(await p.findByText('Não foi possível salvar.')).toBeInTheDocument();
    expect(abrirAVitrine()).toHaveAttribute('href', `${API}/casa-da-ana`);
    expect(screen.getByAltText('logo')).toHaveAttribute('src', `${API}/casa-da-ana/api/midia/logo`);
    await waitFor(() => expect(screen.getByAltText('miniatura')).toHaveAttribute('src', `${API}/casa-da-ana/api/midia/mini`));
    // o nome que o servidor não confirmou não entra
    expect(qc.getQueryData(['encomendas', 'entrada', 'u1'])).toMatchObject({ loja: { nome: 'Buffet A' } });
    expect(p.queryByText('Salvo')).toBeNull();
  });

  it('erro ao salvar e a entrada também não responde: nada sem confirmação entra na tela', async () => {
    servidor.aoRenomear = () => {
      servidor.entradaFalha = 1;
      throw new TypeError('Failed to fetch');
    };
    const { qc } = await abrir();
    const p = await mudarONome();
    fireEvent.click((await janela()).getByRole('button', { name: 'Salvar' }));
    expect(await p.findByText('Não foi possível salvar.')).toBeInTheDocument();
    expect(servidor.entradaFalha).toBe(0);
    expect(qc.getQueryData(['encomendas', 'entrada', 'u1'])).toMatchObject({ loja: { nome: 'Buffet A', endereco: `${API}/buffet-a` } });
  });

  it('a conta passou a outra loja com a janela aberta: não muda o nome da outra', async () => {
    await abrir();
    const p = await mudarONome();
    const j = await janela();
    servidor.loja = { id: 'l2', nome: 'Buffet B', endereco: `${API}/buffet-b` };
    fireEvent.click(j.getByRole('button', { name: 'Salvar' }));
    expect(await p.findByText('Não foi possível salvar.')).toBeInTheDocument();
    expect(gravacoes()).toEqual([]);
    expect(servidor.loja.nome).toBe('Buffet B');
  });

  it('enquanto salva, os botões da janela ficam parados: dois cliques gravam uma vez só', async () => {
    let soltar!: () => void;
    const preso = new Promise<void>((ok) => (soltar = ok));
    servidor.aoRenomear = async () => {
      await preso;
      return json({});
    };
    await abrir();
    const p = await mudarONome();
    const j = await janela();
    const botao = j.getByRole('button', { name: 'Salvar' });
    fireEvent.click(botao);
    fireEvent.click(botao);
    expect(botao).toBeDisabled();
    expect(j.getByRole('button', { name: 'Cancelar' })).toBeDisabled();
    await waitFor(() => expect(gravacoes()).toHaveLength(1));
    soltar();
    expect(await p.findByText('Salvo')).toBeInTheDocument();
    expect(gravacoes()).toHaveLength(1);
  });

  it('sem nome: a recusa do servidor no campo', async () => {
    servidor.link = { muda: false };
    await abrir();
    const p = parte(TITULO);
    escrever(p, 'Nome da loja', '   ');
    clicar(p, 'Salvar nome');
    expect(await p.findByText('Informe o nome da loja.')).toBeInTheDocument();
    expect(servidor.loja.nome).toBe('Buffet A');
  });

  it('na loja Regra 3 o cartão não aparece', async () => {
    servidor.loja.id = LOJA_REGRA_3;
    await abrir();
    expect(screen.getByRole('region', { name: 'Pagamento' })).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: TITULO })).toBeNull();
  });
});

describe('Rodapé da loja', () => {
  const abrirRodape = async () => {
    await abrir();
    return parte('Rodapé da loja');
  };

  it('só Telefone, E-mail, Endereço e Instagram, e o botão dos links', async () => {
    const p = await abrirRodape();
    for (const rotulo of ['Telefone público', 'E-mail público', 'Endereço público', 'Instagram']) expect(p.getByLabelText(rotulo)).toBeInTheDocument();
    for (const rotulo of ['Facebook', 'TikTok', 'Site']) expect(p.queryByLabelText(rotulo)).toBeNull();
    expect(p.getByRole('button', { name: 'Adicionar link' })).toBeInTheDocument();
    expect(p.getByText('Até 3 links.')).toBeInTheDocument();
  });

  it('o link do perfil fica guardado só com o nome; o erro de cada campo não grava', async () => {
    const p = await abrirRodape();
    escrever(p, 'Telefone público', '119');
    escrever(p, 'E-mail público', 'sem-arroba');
    escrever(p, 'Instagram', 'instagram.com/meu.buffet');
    clicar(p, 'Salvar rodapé');
    expect(await p.findByText('Telefone com DDD.')).toBeInTheDocument();
    expect(p.getByText('E-mail inválido.')).toBeInTheDocument();
    expect(gravacoes()).toEqual([]);
    escrever(p, 'Telefone público', '1131112222');
    escrever(p, 'E-mail público', '');
    clicar(p, 'Salvar rodapé');
    await p.findByText('Salvo');
    expect(servidor.configuracao.contatoPublico).toEqual({ telefone: '(11) 3111-2222', instagram: 'meu.buffet' });
    expect(p.getByLabelText('Instagram')).toHaveValue('@meu.buffet');
  });

  it('o Instagram digitado com @; um link já guardado, editado e salvo de novo', async () => {
    servidor.configuracao.contatoPublico = { links: [{ nome: 'Blog', endereco: 'https://blog.com.br' }] };
    const p = await abrirRodape();
    escrever(p, 'Instagram', '@meu.buffet');
    escrever(p, 'Nome do link', 'Nosso blog');
    clicar(p, 'Salvar rodapé');
    await p.findByText('Salvo');
    expect(servidor.configuracao.contatoPublico).toEqual({ instagram: 'meu.buffet', links: [{ nome: 'Nosso blog', endereco: 'https://blog.com.br' }] });
    escrever(p, 'Endereço do link', 'blog.com.br/novo');
    clicar(p, 'Salvar rodapé');
    await p.findByText('Salvo');
    expect(servidor.configuracao.contatoPublico).toMatchObject({ links: [{ nome: 'Nosso blog', endereco: 'https://blog.com.br/novo' }] });
  });

  it('os links próprios: até 3, o erro de cada linha, o https:// entra sozinho, e remover', async () => {
    const p = await abrirRodape();
    const linha = (n: number) => within(p.getByRole('listitem', { name: `Link ${n}` }));
    clicar(p, 'Adicionar link');
    escrever(linha(1), 'Nome do link', 'Cardápio de Natal');
    clicar(p, 'Salvar rodapé');
    expect(await linha(1).findByText('Use o endereço do site (ex.: minhaloja.com.br).')).toBeInTheDocument();
    escrever(linha(1), 'Endereço do link', 'minhaloja.com.br/natal');
    clicar(p, 'Adicionar link');
    escrever(linha(2), 'Endereço do link', 'blog.com.br');
    clicar(p, 'Salvar rodapé');
    expect(await linha(2).findByText('Escreva o nome do link.')).toBeInTheDocument();
    escrever(linha(2), 'Nome do link', 'Blog');
    clicar(p, 'Adicionar link');
    expect(p.queryByRole('button', { name: 'Adicionar link' })).toBeNull();
    clicar(p, 'Remover o link 3');
    expect(p.getByRole('button', { name: 'Adicionar link' })).toBeInTheDocument();
    clicar(p, 'Salvar rodapé');
    await p.findByText('Salvo');
    expect(servidor.configuracao.contatoPublico).toEqual({
      links: [
        { nome: 'Cardápio de Natal', endereco: 'https://minhaloja.com.br/natal' },
        { nome: 'Blog', endereco: 'https://blog.com.br' },
      ],
    });
    expect(linha(1).getByLabelText('Endereço do link')).toHaveValue('https://minhaloja.com.br/natal');
    expect(linha(2).getByLabelText('Nome do link')).toHaveAttribute('maxLength', '40');
  });
});

describe('Contato do responsável pela loja', () => {
  const TITULO = 'Contato do responsável pela loja';

  it('começa vazio; pede nome e telefone com DDD; salva à parte; dá para apagar', async () => {
    await abrir();
    const p = parte(TITULO);
    expect(p.queryByRole('button', { name: /^Remover/ })).toBeNull();
    escrever(p, 'Telefone principal', '1195555');
    clicar(p, 'Salvar contato');
    expect(p.getByText('Informe o nome.')).toBeInTheDocument();
    expect(p.getByText('Telefone com DDD.')).toBeInTheDocument();
    expect(gravacoes()).toEqual([]);
    escrever(p, 'Nome do responsável', 'Regina ');
    escrever(p, 'Telefone principal', '11955554444');
    clicar(p, 'Salvar contato');
    expect(await p.findByText('Contato salvo')).toBeInTheDocument();
    expect(servidor.contato).toEqual({ nome: 'Regina', telefones: ['(11) 95555-4444'] });
    expect(gravacoes()).toEqual(['contatoDoBuffet.salvar']);
    escrever(p, 'Nome do responsável', '');
    escrever(p, 'Telefone principal', '');
    clicar(p, 'Salvar contato');
    await waitFor(() => expect(servidor.contato).toBeNull());
  });

  it('o principal e os de reserva: a ordem, remover, o reserva em branco não conta e até 5', async () => {
    servidor.contato = { nome: 'Regina', telefones: ['(11) 95555-4444'] };
    await abrir();
    const p = parte(TITULO);
    clicar(p, 'Adicionar telefone');
    escrever(p, 'Telefone reserva 1', '1193');
    clicar(p, 'Adicionar telefone');
    escrever(p, 'Telefone reserva 2', '1131112222');
    clicar(p, 'Salvar contato');
    expect(p.getByText('Telefone com DDD.')).toBeInTheDocument();
    expect(gravacoes()).toEqual([]);
    clicar(p, 'Remover o Telefone reserva 1');
    expect(p.getByLabelText('Telefone reserva 1')).toHaveValue('(11) 3111-2222');
    clicar(p, 'Adicionar telefone');
    clicar(p, 'Salvar contato');
    await p.findByText('Contato salvo');
    expect(servidor.contato).toEqual({ nome: 'Regina', telefones: ['(11) 95555-4444', '(11) 3111-2222'] });
    for (let i = 0; i < 3; i++) clicar(p, 'Adicionar telefone');
    expect(p.queryByRole('button', { name: 'Adicionar telefone' })).toBeNull();
  });

  it('uma releitura não escreve por cima do que está sendo digitado', async () => {
    servidor.contato = { nome: 'Regina', telefones: ['(11) 95555-4444'] };
    const { qc } = await abrir();
    const p = parte(TITULO);
    escrever(p, 'Nome do responsável', 'Regina Souza');
    servidor.contato = { nome: 'Outra pessoa', telefones: ['(11) 90000-0000'] };
    await act(() => qc.invalidateQueries({ queryKey: ['encomendas', 'contato-do-buffet'] }));
    expect(p.getByLabelText('Nome do responsável')).toHaveValue('Regina Souza');
  });

  it('o contato que não carrega avisa e não deixa gravar por cima do guardado', async () => {
    servidor.contatoFalha = true;
    await abrir();
    const p = parte(TITULO);
    expect(await p.findByText('Não foi possível carregar o contato.')).toBeInTheDocument();
    expect(p.getByRole('button', { name: 'Salvar contato' })).toBeDisabled();
  });
});

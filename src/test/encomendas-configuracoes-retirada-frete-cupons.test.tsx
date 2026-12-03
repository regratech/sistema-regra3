// Retirada, Frete e Cupons de desconto das Configurações da loja no Regra+: os casos das telas de origem
// (adm/configuracoes.test.tsx, adm/cupons.test.tsx e, de cliente/retirada.test.tsx e cliente/frete.test.tsx, os das
// Configurações), com um servidor de mentira que confere e guarda como o de verdade (dados/repositorios.ts). O ViaCEP
// também é de mentira. Casos novos: o papel `leitura` em cada cartão, nada gravado antes de ler o que está guardado, dois
// cartões da Retirada salvos em seguida e a recusa do servidor.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { ENDERECO_VAZIO, formatarEndereco, type Endereco } from '@/encomendas/dominio/contas';
import { cupomParaGuardar, MENSAGEM_CODIGO_REPETIDO, type Cupom } from '@/encomendas/dominio/cupons';
import { configuracaoDoFreteLida, configuracaoDoFreteParaGuardar, errosDaConfiguracaoDoFrete, type ConfiguracaoDoFrete, type ConfiguracaoDoFreteGuardada } from '@/encomendas/dominio/frete';
import { errosDoHorarioDeFuncionamento, HORARIO_VAZIO, type HorarioDeFuncionamento } from '@/encomendas/dominio/retirada';
import { SecaoCuponsDeDesconto } from '@/encomendas/telas/configuracoes/cupons';
import { SecaoFrete } from '@/encomendas/telas/configuracoes/frete';
import { lerValor } from '@/encomendas/telas/configuracoes/ler-valor';
import { Retirada } from '@/encomendas/telas/configuracoes/retirada';

vi.setConfig({ testTimeout: 20_000 });

vi.mock('@/integrations/supabase/client', () => ({
  supabase: { auth: { getSession: async () => ({ data: { session: { access_token: 't', user: { id: 'u1' } } } }) } },
}));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u1' } }) }));

const BUFFET: Endereco = { cep: '01001-000', logradouro: 'Rua do Buffet', numero: '100', complemento: 'Fundos', bairro: 'Centro', cidade: 'São Paulo', uf: 'SP' };
const COZINHA: Endereco = { ...BUFFET, logradouro: 'Rua da Cozinha', numero: '5' };

// ---------- o servidor de mentira ----------

interface Guardada {
  chavePix: string;
  retirada: Endereco;
  enderecoRetirada?: string;
  horarioDeRetirada?: HorarioDeFuncionamento;
  [outro: string]: unknown;
}
const servidor = {
  papel: 'adm' as 'adm' | 'leitura',
  configuracao: {} as Guardada,
  frete: null as ConfiguracaoDoFreteGuardada | null,
  cupons: [] as Cupom[],
  /** A resposta do ViaCEP; sem ela, sem rede. */
  cep: undefined as unknown,
  gravadas: [] as string[],
  /** O método que falha (5xx). */
  falha: '',
  /** A leitura que espera. */
  espera: {} as Record<string, Promise<void>>,
};
const json = (corpo: unknown, status = 200) => new Response(JSON.stringify(corpo), { status });
const recusa = (erro: string) => json({ erro, acesso: true }, 400);

async function repositorio(chamada: string, [dado]: unknown[]): Promise<Response> {
  if (chamada.endsWith('.salvar')) servidor.gravadas.push(chamada);
  await servidor.espera[chamada];
  if (servidor.falha === chamada) return json({ erro: 'Erro interno.' }, 500);
  switch (chamada) {
    case 'configuracao.obter':
      return json({ resultado: servidor.configuracao, versao: 1 });
    case 'configuracao.salvar': {
      const nova = dado as Guardada;
      const [erro] = nova.horarioDeRetirada === undefined ? [] : errosDoHorarioDeFuncionamento(nova.horarioDeRetirada);
      if (erro) return recusa(erro);
      servidor.configuracao = { ...nova, enderecoRetirada: formatarEndereco(nova.retirada) };
      return json({ vazio: true, versao: 2 });
    }
    case 'frete.obter':
      return json({ resultado: configuracaoDoFreteLida(servidor.frete), versao: 1 });
    case 'frete.salvar': {
      const c = dado as ConfiguracaoDoFrete;
      const [erro] = errosDaConfiguracaoDoFrete(c);
      if (erro) return recusa(erro);
      const saida = c.saida && Object.values(c.saida).some((v) => typeof v === 'string' && v.trim()) ? { ...ENDERECO_VAZIO, ...c.saida } : undefined;
      servidor.frete = configuracaoDoFreteParaGuardar(c, saida, servidor.frete);
      return json({ resultado: configuracaoDoFreteLida(servidor.frete), versao: 2 });
    }
    case 'cupons.listar':
      return json({ resultado: servidor.cupons, versao: 1 });
    case 'cupons.salvar': {
      const pronto = cupomParaGuardar(dado as Cupom, servidor.cupons);
      if ('erro' in pronto) return recusa(pronto.erro);
      const { cupom } = pronto;
      servidor.cupons = servidor.cupons.some((c) => c.id === cupom.id) ? servidor.cupons.map((c) => (c.id === cupom.id ? cupom : c)) : [...servidor.cupons, cupom];
      return json({ resultado: cupom, versao: 2 });
    }
    default:
      return json({ erro: `Método desconhecido: ${chamada}` }, 404);
  }
}

const fetchFalso = vi.fn(async (url: string, init?: { body?: string }) => {
  if (url.startsWith('https://viacep.com.br/')) {
    if (servidor.cep === undefined) throw new TypeError('rede');
    return json(servidor.cep);
  }
  if (new URL(url).pathname === '/api/regramais/entrada') return json({ loja: { id: 'l1', nome: 'Loja', endereco: 'https://menu.festasalva.com.br/loja' }, papel: servidor.papel, plataforma: false });
  const { grupo, metodo, args } = JSON.parse(init!.body!) as { grupo: string; metodo: string; args: unknown[] };
  return repositorio(`${grupo}.${metodo}`, args);
});

beforeEach(() => {
  Object.assign(servidor, {
    papel: 'adm',
    // `campoNovo`: o que o servidor guarda e esta versão das telas não conhece
    configuracao: { chavePix: 'k', whatsapp: '', retirada: ENDERECO_VAZIO, enderecoRetirada: '', campoNovo: { x: 1 } },
    frete: null,
    cupons: [],
    cep: undefined,
    gravadas: [],
    falha: '',
    espera: {},
  });
  vi.stubGlobal('fetch', fetchFalso);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

// ---------- montagem e atalhos ----------

const Local = () => {
  const { pathname, search } = useLocation();
  return <p data-testid="local">{pathname + search}</p>;
};

async function abrir(tela: ReactNode) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={['/encomendas/configuracoes?aba=frete']}>
        <Local />
        {tela}
      </MemoryRouter>
    </QueryClientProvider>,
  );
  await waitFor(() => expect(qc.getQueryState(['encomendas', 'entrada', 'u1'])?.status).toBe('success'));
  return userEvent.setup();
}
/** Espera as leituras em curso chegarem aos campos. */
const lido = async () => act(async () => void (await new Promise((r) => setTimeout(r, 30))));
type Onde = Pick<typeof screen, 'getByLabelText'>;
const parte = (titulo: string) => within(screen.getByRole('region', { name: titulo }));
const botao = (nome: string) => screen.getByRole('button', { name: nome });
const campo = (rotulo: string, dentro: Onde = screen) => dentro.getByLabelText(rotulo);
const digitar = (rotulo: string, texto: string, dentro?: Onde) => fireEvent.change(campo(rotulo, dentro), { target: { value: texto } });
const comSegundaAberta = (): HorarioDeFuncionamento => ({ ...HORARIO_VAZIO, dias: HORARIO_VAZIO.dias.map((d, i) => (i === 1 ? { aberto: true, inicio: '09:00', fim: '12:00' } : d)) });

// ---------- os números digitados ----------

it.each([
  ['1.000', 1000],
  ['2.500,50', 2500.5],
  ['12.500', 12500],
  ['1.000.000', 1000000],
  [' 1.000,00 ', 1000],
  // como antes
  ['12.50', 12.5],
  ['12,5', 12.5],
  ['1000', 1000],
  ['0.500', 0.5],
  ['1.00,5', null],
  ['', null],
])('lerValor(%j) = %j', (texto, valor) => expect(lerValor(texto)).toBe(valor));

// ---------- Retirada ----------

describe('Retirada › Endereço de retirada', () => {
  const TITULO = 'Endereço de retirada';
  async function abrirRetirada() {
    const u = await abrir(<Retirada />);
    await waitFor(() => expect(botao('Salvar endereço')).toBeEnabled());
    return u;
  }

  it('salvar grava o endereço em campos, com o ponto de referência, e não mexe no resto da configuração', async () => {
    const u = await abrirRetirada();
    digitar('CEP', '01001000');
    for (const [rotulo, texto] of [['Endereço', 'Rua do Buffet'], ['Número', '100'], ['Complemento', 'Fundos'], ['Bairro', 'Centro'], ['Cidade', 'São Paulo']]) digitar(rotulo, texto);
    await u.click(campo('Estado'));
    await u.click(await screen.findByRole('menuitemcheckbox', { name: 'SP' }));
    digitar('Ponto de referência', '  Portão azul ');
    expect(campo('CEP')).toHaveValue('01001-000');
    // o CEP sem resposta avisa e não trava nada
    expect(await screen.findByText('CEP não encontrado.')).toBeInTheDocument();
    await u.click(botao('Salvar endereço'));
    expect(await parte(TITULO).findByText('Salvo')).toBeInTheDocument();
    expect(servidor.configuracao).toMatchObject({ chavePix: 'k', campoNovo: { x: 1 }, retirada: { ...BUFFET, referencia: 'Portão azul' } });
    // mexer de novo tira o "Salvo"
    digitar('Número', '101');
    expect(parte(TITULO).queryByText('Salvo')).toBeNull();
  });

  it('ao reabrir, o endereço gravado volta em cada campo e pode ser editado; apagar tudo desliga a retirada', async () => {
    servidor.configuracao.retirada = BUFFET;
    const u = await abrirRetirada();
    for (const [rotulo, texto] of [['CEP', '01001-000'], ['Endereço', 'Rua do Buffet'], ['Número', '100'], ['Complemento', 'Fundos'], ['Bairro', 'Centro'], ['Cidade', 'São Paulo']]) expect(campo(rotulo)).toHaveValue(texto);
    expect(campo('Estado')).toHaveTextContent('SP');
    digitar('Número', '200');
    digitar('Complemento', '');
    await u.click(botao('Salvar endereço'));
    await waitFor(() => expect(servidor.configuracao.enderecoRetirada).toBe('Rua do Buffet, 200\nCentro · São Paulo/SP · CEP 01001-000'));
    await screen.findByText('Salvo');
    for (const rotulo of ['CEP', 'Endereço', 'Número', 'Bairro', 'Cidade']) digitar(rotulo, '');
    await u.click(campo('Estado'));
    await u.click(await screen.findByRole('menuitemcheckbox', { name: 'UF' }));
    await u.click(botao('Salvar endereço'));
    await waitFor(() => expect(servidor.configuracao.enderecoRetirada).toBe(''));
    expect(servidor.configuracao.retirada).toEqual(ENDERECO_VAZIO);
  });

  it('o CEP preenche o que está vazio e não troca o que já está digitado', async () => {
    servidor.cep = { logradouro: 'Praça da Sé', bairro: 'Sé', localidade: 'São Paulo', uf: 'SP' };
    await abrirRetirada();
    digitar('Endereço', 'Rua do Buffet');
    digitar('CEP', '01001000');
    await waitFor(() => expect(campo('Bairro')).toHaveValue('Sé'));
    expect(campo('Endereço')).toHaveValue('Rua do Buffet');
    expect(campo('Cidade')).toHaveValue('São Paulo');
  });

  it('CEP incompleto não salva; sem CEP, salva', async () => {
    const u = await abrirRetirada();
    digitar('Endereço', 'Rua do Buffet');
    digitar('CEP', '0100');
    await u.click(botao('Salvar endereço'));
    expect(screen.getByText('CEP com 8 números.')).toBeInTheDocument();
    expect(servidor.gravadas).toEqual([]);
    digitar('CEP', '');
    expect(screen.queryByText('CEP com 8 números.')).toBeNull();
    await u.click(botao('Salvar endereço'));
    await waitFor(() => expect(servidor.configuracao.enderecoRetirada).toBe('Rua do Buffet'));
  });

  it('antes de ler o que está guardado não dá para salvar nenhum dos dois cartões (o vazio apagaria o guardado)', async () => {
    servidor.configuracao.retirada = BUFFET;
    let chegar = () => undefined as void;
    servidor.espera['configuracao.obter'] = new Promise((r) => (chegar = r));
    await abrir(<Retirada />);
    expect(await screen.findByRole('button', { name: 'Salvar endereço' })).toBeDisabled();
    expect(botao('Salvar horário')).toBeDisabled();
    chegar();
    await waitFor(() => expect(botao('Salvar endereço')).toBeEnabled());
    expect(botao('Salvar horário')).toBeEnabled();
    expect(campo('Endereço')).toHaveValue('Rua do Buffet');
  });

  it('sem conseguir ler o que está guardado, também não', async () => {
    servidor.falha = 'configuracao.obter';
    await abrir(<Retirada />);
    await lido();
    expect(botao('Salvar endereço')).toBeDisabled();
    expect(botao('Salvar horário')).toBeDisabled();
  });

  it('a falha ao salvar avisa no cartão e mantém o digitado', async () => {
    const u = await abrirRetirada();
    digitar('Endereço', 'Rua Nova');
    servidor.falha = 'configuracao.salvar';
    await u.click(botao('Salvar endereço'));
    expect(await parte(TITULO).findByRole('alert')).toHaveTextContent('Não foi possível salvar.');
    expect(campo('Endereço')).toHaveValue('Rua Nova');
  });
});

describe('Retirada › Horário de funcionamento para retirada', () => {
  const TITULO = 'Horário de funcionamento para retirada';

  it('sem nada configurado, avisa que fica a combinar; marcar o dia, informar as horas e salvar passa a valer', async () => {
    const u = await abrir(<Retirada />);
    await waitFor(() => expect(botao('Salvar horário')).toBeEnabled());
    const secao = parte(TITULO);
    expect(secao.getByRole('note', { name: 'Sem horário configurado' })).toHaveTextContent('Combinar o horário com a loja');
    expect(secao.getAllByRole('checkbox')).toHaveLength(7);
    for (const caixa of secao.getAllByRole('checkbox')) expect(caixa).not.toBeChecked();
    expect(secao.getAllByText('Fechado')).toHaveLength(7);

    await u.click(secao.getByRole('checkbox', { name: 'Segunda-Feira' }));
    await u.click(botao('Salvar horário'));
    expect(await secao.findByText('Segunda-Feira: informe o início e o fim no formato 09:00.')).toBeInTheDocument();
    digitar('Segunda-Feira: início', '1300', secao);
    digitar('Segunda-Feira: fim', '1200', secao);
    await u.click(botao('Salvar horário'));
    expect(await secao.findByText('Segunda-Feira: o fim precisa ser depois do início.')).toBeInTheDocument();
    expect(servidor.gravadas).toEqual([]);
    digitar('Segunda-Feira: início', '0900', secao);
    await u.click(botao('Salvar horário'));
    expect(await secao.findByText('Salvo')).toBeInTheDocument();
    expect(servidor.configuracao.horarioDeRetirada).toEqual(comSegundaAberta());
    await waitFor(() => expect(secao.queryByRole('note')).toBeNull());
  });

  it('o horário guardado volta; o dia fechado não guarda horas e o intervalo guardado continua', async () => {
    const guardado = comSegundaAberta();
    guardado.dias[2] = { aberto: true, inicio: '10:00', fim: '12:00' };
    servidor.configuracao.horarioDeRetirada = { ...guardado, intervaloMinutos: 60 };
    const u = await abrir(<Retirada />);
    const secao = parte(TITULO);
    await waitFor(() => expect(secao.getByRole('checkbox', { name: 'Segunda-Feira' })).toBeChecked());
    expect(campo('Terça-Feira: início', secao)).toHaveValue('10:00');
    await u.click(secao.getByRole('checkbox', { name: 'Segunda-Feira' }));
    await u.click(botao('Salvar horário'));
    await secao.findByText('Salvo');
    const { dias, intervaloMinutos } = servidor.configuracao.horarioDeRetirada!;
    expect(intervaloMinutos).toBe(60);
    expect(dias[1]).toEqual({ aberto: false, inicio: '', fim: '' });
    expect(dias[2]).toEqual({ aberto: true, inicio: '10:00', fim: '12:00' });
  });

  it('salvar um cartão não apaga o que se digita no outro; os dois salvos juntos ficam', async () => {
    const u = await abrir(<Retirada />);
    await waitFor(() => expect(botao('Salvar horário')).toBeEnabled());
    digitar('Endereço', 'Rua Nova');
    const secao = parte(TITULO);
    await u.click(secao.getByRole('checkbox', { name: 'Domingo' }));
    digitar('Domingo: início', '0900', secao);
    digitar('Domingo: fim', '1000', secao);
    await u.click(botao('Salvar horário'));
    await secao.findByText('Salvo');
    await lido();
    expect(servidor.configuracao.retirada).toEqual(ENDERECO_VAZIO);
    expect(campo('Endereço')).toHaveValue('Rua Nova');
    digitar('Domingo: fim', '1100', secao);
    fireEvent.click(botao('Salvar endereço'));
    fireEvent.click(botao('Salvar horário'));
    await waitFor(() => expect(servidor.gravadas).toHaveLength(3));
    await lido();
    expect(servidor.configuracao.enderecoRetirada).toBe('Rua Nova');
    expect(servidor.configuracao.horarioDeRetirada?.dias[0]).toEqual({ aberto: true, inicio: '09:00', fim: '11:00' });
  });

  it('a leitura: vê o endereço e o horário, tudo travado e sem Salvar', async () => {
    servidor.papel = 'leitura';
    servidor.configuracao.retirada = BUFFET;
    servidor.configuracao.horarioDeRetirada = comSegundaAberta();
    await abrir(<Retirada />);
    await waitFor(() => expect(campo('Endereço')).toHaveValue('Rua do Buffet'));
    expect(campo('Endereço')).toBeDisabled();
    expect(campo('Estado')).toBeDisabled();
    expect(campo('Segunda-Feira: início')).toHaveValue('09:00');
    expect(campo('Segunda-Feira: início')).toBeDisabled();
    const segunda = screen.getByRole('checkbox', { name: 'Segunda-Feira' });
    fireEvent.click(segunda);
    fireEvent.click(screen.getByText('Segunda-Feira'));
    expect(segunda).toBeChecked();
    expect(screen.queryByRole('button', { name: /Salvar/ })).toBeNull();
  });
});

// ---------- Frete ----------

describe('Frete', () => {
  const SISTEMA = 'Frete do sistema (pela distância)';
  const PROPRIO = 'Frete próprio (valor fixo)';
  const SEM_SAIDA = 'Sem endereço de saída, o frete fica a combinar';
  async function abrirFrete() {
    const u = await abrir(<SecaoFrete />);
    await waitFor(() => expect(botao('Salvar frete')).toBeEnabled());
    return u;
  }

  it('modo sistema: a tabela do sistema só para leitura, mesmo com valores antigos gravados', async () => {
    servidor.frete = { taxaDeSaida: 50, veiculo: 'moto' };
    await abrirFrete();
    expect(screen.getByRole('radio', { name: SISTEMA })).toBeChecked();
    expect(screen.getByText('A tabela do sistema é a mesma para todas as lojas e não pode ser alterada.')).toBeInTheDocument();
    for (const [rotulo, valor] of [
      ['Taxa de saída (R$)', '12'],
      ['Km incluídos na taxa de saída', '4'],
      ['Valor por km adicional (R$)', '2'],
      ['Valor mínimo (R$)', '12'],
      ['Limite de distância (km)', '30'],
      ['Arredondar para cima a cada (R$)', '0,5'],
      ['Veículo das entregas', 'Carro'],
      ['Multiplicador do carro', '1,3'],
    ]) {
      expect(campo(rotulo)).toHaveValue(valor);
      expect(campo(rotulo)).toHaveAttribute('readonly');
    }
    expect(screen.queryByLabelText('Valor do frete')).toBeNull();
  });

  it('desmarcar "Calcular frete por distância" e salvar desliga; a explicação está no "i"', async () => {
    const u = await abrirFrete();
    const caixa = screen.getByRole('checkbox', { name: 'Calcular frete por distância' });
    expect(caixa).toBeChecked();
    await u.click(botao('Sobre: Calcular frete por distância'));
    expect(await screen.findByText(/Desligado: o cliente vê "Frete a combinar"/)).toBeInTheDocument();
    await u.keyboard('{Escape}');
    await u.click(caixa);
    await u.click(botao('Salvar frete'));
    expect(await screen.findByText('Salvo')).toBeInTheDocument();
    expect(servidor.frete).toEqual({ modo: 'sistema', desligadoPeloBuffet: true });
  });

  it('frete próprio: valor inválido é recusado; o valor fixo é gravado, a saída some e o valor fica guardado ao voltar ao sistema', async () => {
    const u = await abrirFrete();
    await u.click(screen.getByRole('radio', { name: PROPRIO }));
    expect(screen.queryByText('Endereço de saída das entregas')).toBeNull();
    expect(screen.queryByLabelText('Taxa de saída (R$)')).toBeNull();
    digitar('Valor do frete', '0');
    await u.click(botao('Salvar frete'));
    expect(screen.getByText('Use um valor maior que zero.')).toBeInTheDocument();
    expect(servidor.gravadas).toEqual([]);
    digitar('Valor do frete', 'R$ 20,50');
    expect(campo('Valor do frete')).toHaveValue('20,50');
    await u.click(botao('Salvar frete'));
    await waitFor(() => expect(servidor.frete).toEqual({ modo: 'proprio', valorProprio: 20.5 }));
    await u.click(screen.getByRole('radio', { name: SISTEMA }));
    await waitFor(() => expect(botao('Salvar frete')).toBeEnabled());
    await u.click(botao('Salvar frete'));
    await waitFor(() => expect(servidor.frete).toEqual({ modo: 'sistema', valorProprio: 20.5 }));
  });

  it.each([
    ['1.000,00', 1000],
    ['12.500', 12500],
    ['12.50', 12.5],
  ])('frete próprio: "%s" cabe no campo e grava %d', async (texto, valor) => {
    const u = await abrirFrete();
    await u.click(screen.getByRole('radio', { name: PROPRIO }));
    await u.type(campo('Valor do frete'), texto);
    expect(campo('Valor do frete')).toHaveValue(texto);
    await u.click(botao('Salvar frete'));
    await waitFor(() => expect(servidor.frete).toEqual({ modo: 'proprio', valorProprio: valor }));
  });

  it('a saída das entregas: o endereço de retirada em uma linha, com o link para a aba Retirada', async () => {
    servidor.configuracao.retirada = BUFFET;
    const u = await abrirFrete();
    expect(await screen.findByText(/Rua do Buffet, 100, Fundos · Centro · São Paulo\/SP · CEP 01001-000/)).toBeInTheDocument();
    expect(screen.queryByText(SEM_SAIDA)).toBeNull();
    await u.click(screen.getByRole('link', { name: 'Editar em Retirada' }));
    expect(screen.getByTestId('local')).toHaveTextContent('/encomendas/configuracoes?aba=retirada');
  });

  it('a saída das entregas: outro endereço é gravado sem espaços nas pontas; desmarcar volta ao da retirada', async () => {
    servidor.configuracao.retirada = BUFFET;
    const u = await abrirFrete();
    const caixa = screen.getByRole('checkbox', { name: 'As entregas saem de outro endereço' });
    await u.click(caixa);
    expect(screen.queryByText(/Rua do Buffet/)).toBeNull();
    digitar('Endereço', ' Rua da Cozinha ');
    await u.click(botao('Salvar frete'));
    await waitFor(() => expect(servidor.frete?.saida).toEqual({ ...ENDERECO_VAZIO, logradouro: 'Rua da Cozinha' }));
    await u.click(caixa);
    await waitFor(() => expect(botao('Salvar frete')).toBeEnabled());
    await u.click(botao('Salvar frete'));
    await waitFor(() => expect(servidor.frete).toEqual({ modo: 'sistema' }));
  });

  it('a saída das entregas: o outro endereço guardado volta e o da retirada não aparece', async () => {
    servidor.configuracao.retirada = BUFFET;
    servidor.frete = { saida: COZINHA };
    await abrirFrete();
    expect(screen.getByRole('checkbox', { name: 'As entregas saem de outro endereço' })).toBeChecked();
    expect(campo('Endereço')).toHaveValue('Rua da Cozinha');
    expect(screen.queryByText(/Rua do Buffet/)).toBeNull();
    expect(screen.queryByRole('link', { name: 'Editar em Retirada' })).toBeNull();
    expect(screen.queryByText(SEM_SAIDA)).toBeNull();
  });

  it('a saída das entregas: sem endereço nenhum, avisa; enquanto carrega o aviso não pisca nem dá para salvar', async () => {
    let chegar = () => undefined as void;
    servidor.espera['frete.obter'] = new Promise((r) => (chegar = r));
    await abrir(<SecaoFrete />);
    await lido();
    expect(screen.queryByText(SEM_SAIDA)).toBeNull();
    // nem os valores de fábrica, como se fossem os da loja
    expect(screen.getByLabelText('Carregando')).toBeInTheDocument();
    expect(screen.queryByRole('radio')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Salvar frete' })).toBeNull();
    chegar();
    expect(await screen.findByText(SEM_SAIDA)).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Editar em Retirada' })).toBeNull();
  });

  it.each(['adm', 'leitura'] as const)('sem conseguir ler o frete guardado (%s): avisa, sem os valores de fábrica e sem Salvar', async (papel) => {
    servidor.papel = papel;
    servidor.falha = 'frete.obter';
    await abrir(<SecaoFrete />);
    expect(await parte('Frete').findByRole('alert')).toHaveTextContent('Não foi possível carregar.');
    expect(screen.queryByRole('radio')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Salvar frete' })).toBeNull();
  });

  it('a falha ao salvar avisa', async () => {
    const u = await abrirFrete();
    servidor.falha = 'frete.salvar';
    await u.click(botao('Salvar frete'));
    expect(await screen.findByRole('alert')).toHaveTextContent('Não foi possível salvar.');
  });

  it('a leitura: vê tudo travado, com as explicações à vista; o link para a Retirada continua', async () => {
    servidor.papel = 'leitura';
    servidor.configuracao.retirada = BUFFET;
    await abrir(<SecaoFrete />);
    const link = await screen.findByRole('link', { name: 'Editar em Retirada' });
    expect(screen.queryByRole('button', { name: 'Salvar frete' })).toBeNull();
    expect(screen.queryByRole('button', { name: /^Sobre/ })).toBeNull();
    expect(screen.getByText(/Desligado: o cliente vê "Frete a combinar"/)).toBeInTheDocument();
    expect(screen.getByText('Desmarcado: as entregas saem do endereço de retirada.')).toBeInTheDocument();
    for (const radio of screen.getAllByRole('radio')) expect(radio).toBeDisabled();
    const caixa = screen.getByRole('checkbox', { name: 'As entregas saem de outro endereço' });
    fireEvent.click(caixa);
    expect(caixa).not.toBeChecked();
    // o userEvent não clica em nada dentro de um fieldset travado; o navegador clica nos links
    fireEvent.click(link);
    expect(screen.getByTestId('local')).toHaveTextContent('?aba=retirada');
  });
});

// ---------- Cupons ----------

describe('Cupons de desconto', () => {
  const NATAL: Cupom = { id: 'c1', codigo: 'NATAL10', tipo: 'porcentagem', desconto: 10, ativo: true, usos: 0 };
  const FIXO: Cupom = { id: 'c2', codigo: 'FIXO20', tipo: 'valor', desconto: 20, ativo: true, usos: 2 };
  const tabela = () => within(screen.getByRole('table', { name: 'Cupons de desconto' }));
  const celulas = (codigo: RegExp) =>
    within(tabela().getByRole('row', { name: codigo }))
      .getAllByRole('cell')
      .map((c) => c.textContent?.replace(/\s/g, ' '));
  async function abrirCupons() {
    const u = await abrir(<SecaoCuponsDeDesconto />);
    await waitFor(() => expect(botao('Novo cupom')).toBeEnabled());
    return u;
  }
  async function novoCupom(u: ReturnType<typeof userEvent.setup>) {
    await u.click(botao('Novo cupom'));
    return within(await screen.findByRole('dialog', { name: 'Novo cupom' }));
  }

  it('"Novo cupom" grava o cupom; a lista mostra o desconto, as regras e os usos', async () => {
    const u = await abrirCupons();
    expect(screen.queryByRole('table')).toBeNull();
    const janela = await novoCupom(u);
    const salvar = janela.getByRole('button', { name: 'Salvar' });
    // o Salvar só liga com o código preenchido
    expect(salvar).toBeDisabled();
    digitar('Código', 'natal 10', janela);
    // a porcentagem fica em no máximo 100
    digitar('Desconto', '150', janela);
    expect(campo('Desconto', janela)).toHaveValue('100');
    digitar('Desconto', '10', janela);
    digitar('Válido até', '2026-12-24', janela);
    digitar('Pedido mínimo', '150,50', janela);
    digitar('Limite de usos', '1,5', janela);
    await u.click(salvar);
    expect(janela.getByText('Use um número inteiro maior que zero.')).toBeInTheDocument();
    expect(servidor.gravadas).toEqual([]);
    digitar('Limite de usos', '50', janela);
    await u.click(salvar);
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

    expect(servidor.cupons).toEqual([
      { id: expect.any(String), codigo: 'NATAL10', tipo: 'porcentagem', desconto: 10, validoAte: '2026-12-24', pedidoMinimo: 150.5, limiteDeUsos: 50, ativo: true, usos: 0 },
    ]);
    await screen.findByRole('table', { name: 'Cupons de desconto' });
    expect(tabela().getAllByRole('columnheader').map((c) => c.textContent)).toEqual(['Código', 'Desconto', 'Válido até', 'Pedido mínimo', 'Limite de usos', 'Usos', 'Ativo', 'Editar']);
    expect(celulas(/NATAL10/)).toEqual(['NATAL10', '10%', '24/12/2026', 'R$ 150,50', '50', '0', '', '']);
  });

  it('trocar o valor fixo acima de 100 para porcentagem fica em 100', async () => {
    const u = await abrirCupons();
    const janela = await novoCupom(u);
    const tipo = campo('Tipo de desconto', janela);
    expect(tipo).toHaveTextContent('Porcentagem');
    await u.click(tipo);
    await u.click(await screen.findByRole('menuitemcheckbox', { name: 'Valor fixo' }));
    digitar('Desconto', '150', janela);
    expect(campo('Desconto', janela)).toHaveValue('150');
    await u.click(tipo);
    await u.click(await screen.findByRole('menuitemcheckbox', { name: 'Porcentagem' }));
    expect(campo('Desconto', janela)).toHaveValue('100');
  });

  it('editar troca as regras sem mexer nos usos; a caixa "Ativo" liga e desliga na própria lista', async () => {
    servidor.cupons = [FIXO];
    const u = await abrirCupons();
    expect(celulas(/FIXO20/)).toEqual(['FIXO20', 'R$ 20,00', '', '', '', '2', '', '']);
    await u.click(tabela().getByRole('button', { name: 'Editar FIXO20' }));
    const janela = within(await screen.findByRole('dialog', { name: 'FIXO20' }));
    expect(campo('Tipo de desconto', janela)).toHaveTextContent('Valor fixo');
    digitar('Desconto', '25', janela);
    await u.click(janela.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(servidor.cupons).toEqual([{ ...FIXO, desconto: 25 }]);

    await waitFor(() => expect(celulas(/FIXO20/)[1]).toBe('R$ 25,00'));
    await u.click(tabela().getByRole('checkbox', { name: 'Ativo: FIXO20' }));
    await waitFor(() => expect(servidor.cupons).toEqual([{ ...FIXO, desconto: 25, ativo: false }]));
    await waitFor(() => expect(tabela().getByRole('checkbox', { name: 'Ativo: FIXO20' })).not.toBeChecked());
  });

  it('editar um cupom com valores de mil ou mais e salvar sem mexer não muda nada ("1.000" seria lido como 1)', async () => {
    const grande: Cupom = { ...FIXO, desconto: 1000, pedidoMinimo: 2500.5 };
    servidor.cupons = [grande];
    const u = await abrirCupons();
    await u.click(tabela().getByRole('button', { name: 'Editar FIXO20' }));
    const janela = within(await screen.findByRole('dialog', { name: 'FIXO20' }));
    await u.click(janela.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(servidor.gravadas).toHaveLength(1));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(servidor.cupons).toEqual([grande]);
  });

  it('os milhares digitados com ponto valem: desconto, pedido mínimo e limite de usos', async () => {
    servidor.cupons = [FIXO];
    const u = await abrirCupons();
    await u.click(tabela().getByRole('button', { name: 'Editar FIXO20' }));
    const janela = within(await screen.findByRole('dialog', { name: 'FIXO20' }));
    digitar('Desconto', '1.000', janela);
    digitar('Pedido mínimo', '2.500,50', janela);
    digitar('Limite de usos', '12.500', janela);
    await u.click(janela.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(servidor.cupons).toEqual([{ ...FIXO, desconto: 1000, pedidoMinimo: 2500.5, limiteDeUsos: 12500 }]);
  });

  it('apagar a data, o pedido mínimo e o limite tira as três regras do cupom', async () => {
    servidor.cupons = [{ ...FIXO, validoAte: '2026-12-24', pedidoMinimo: 150, limiteDeUsos: 50 }];
    const u = await abrirCupons();
    await u.click(tabela().getByRole('button', { name: 'Editar FIXO20' }));
    const janela = within(await screen.findByRole('dialog', { name: 'FIXO20' }));
    for (const [rotulo, guardado] of [['Válido até', '2026-12-24'], ['Pedido mínimo', '150'], ['Limite de usos', '50']]) {
      expect(campo(rotulo, janela)).toHaveValue(guardado);
      digitar(rotulo, '', janela);
    }
    await u.click(janela.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(servidor.cupons).toEqual([FIXO]);
    await waitFor(() => expect(celulas(/FIXO20/)).toEqual(['FIXO20', 'R$ 20,00', '', '', '', '2', '', '']));
  });

  it('um código que já é de outro cupom (sem diferença de maiúsculas nem espaços) avisa e não grava', async () => {
    servidor.cupons = [NATAL];
    const u = await abrirCupons();
    const janela = await novoCupom(u);
    digitar('Código', 'natal 10', janela);
    digitar('Desconto', '5', janela);
    await u.click(janela.getByRole('button', { name: 'Salvar' }));
    expect(janela.getByText(MENSAGEM_CODIGO_REPETIDO)).toBeInTheDocument();
    expect(servidor.gravadas).toEqual([]);
  });

  it('o código criado por outra pessoa nesse meio tempo: a recusa do servidor aparece e a janela fica aberta', async () => {
    const u = await abrirCupons();
    const janela = await novoCupom(u);
    servidor.cupons = [NATAL];
    digitar('Código', 'NATAL10', janela);
    digitar('Desconto', '5', janela);
    await u.click(janela.getByRole('button', { name: 'Salvar' }));
    expect(await janela.findByRole('alert')).toHaveTextContent(MENSAGEM_CODIGO_REPETIDO);
    expect(campo('Código', janela)).toHaveValue('NATAL10');
    servidor.falha = 'cupons.salvar';
    await u.click(janela.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(janela.getByRole('alert')).toHaveTextContent('Não foi possível salvar.'));
  });

  it('a falha ao ligar ou desligar avisa na lista', async () => {
    servidor.cupons = [NATAL];
    const u = await abrirCupons();
    servidor.falha = 'cupons.salvar';
    await u.click(tabela().getByRole('checkbox', { name: 'Ativo: NATAL10' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Não foi possível salvar.');
    expect(tabela().getByRole('checkbox', { name: 'Ativo: NATAL10' })).toBeChecked();
  });

  it('sem conseguir ler os cupons guardados, não cria', async () => {
    servidor.falha = 'cupons.listar';
    await abrir(<SecaoCuponsDeDesconto />);
    expect(await parte('Cupons de desconto').findByRole('alert')).toHaveTextContent('Não foi possível carregar.');
    await lido();
    expect(botao('Novo cupom')).toBeDisabled();
  });

  it('a leitura: vê a lista, sem criar, editar, ligar nem desligar', async () => {
    servidor.papel = 'leitura';
    servidor.cupons = [NATAL, FIXO];
    await abrir(<SecaoCuponsDeDesconto />);
    await screen.findByRole('table', { name: 'Cupons de desconto' });
    expect(celulas(/NATAL10/)).toEqual(['NATAL10', '10%', '', '', '', '0', '']);
    expect(screen.queryByRole('button', { name: /Novo cupom|Editar/ })).toBeNull();
    expect(tabela().queryByRole('columnheader', { name: 'Editar' })).toBeNull();
    const caixa = tabela().getByRole('checkbox', { name: 'Ativo: NATAL10' });
    expect(caixa).toBeDisabled();
    fireEvent.click(caixa);
    expect(servidor.gravadas).toEqual([]);
  });
});

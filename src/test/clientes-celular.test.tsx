// Configurações, Clientes no celular (pedido do dono em 16/09/2026): só nome,
// Regra+ e Enviar na linha, e o resto abre embaixo dela. No computador o clique
// na linha continua abrindo o pop-up com os dados completos.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, within, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ClienteOferta } from '@/lib/guru-admin';

vi.mock('@/integrations/supabase/client', () => ({ supabase: {}, cal: () => ({}) }));

let celular = true;
vi.mock('@/hooks/use-mobile', () => ({ useIsMobile: () => celular }));

const base: ClienteOferta = {
  transacao_id: 't1', comprador_id: 'c1', cadastro_guru: '2026-09-14T12:00:00Z', nome: 'Maria Exemplo',
  email: 'maria.exemplo@exemplo.com.br', telefone: '11987654321',
  produto_nome: 'Workshop Quantificação para buffet [replay]',
  oferta_nome: 'Workshop Quantificação para buffet - replay', tem_conta: false,
  comprada_em: '2026-09-15T12:00:00Z', valor: 187.86, email_enviado_em: null, origem: 'guru',
};
const linhas: ClienteOferta[] = [
  base,
  { ...base, transacao_id: 't2', comprador_id: 'c2', nome: 'João Exemplo', email: 'joao.exemplo@exemplo.com.br',
    produto_nome: 'Escola de buffet PRO Semestral', oferta_nome: null, telefone: null, tem_conta: true },
];

const previaDeAcesso = vi.fn(async () => { throw Object.assign(new Error('x'), { code: 'PGRST202' }); });
vi.mock('@/lib/guru-admin', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/guru-admin')>()),
  listarClientesOfertas: vi.fn(async () => ({ linhas, total: linhas.length })),
  previaDeAcesso: () => previaDeAcesso(),
  enviarEmailPara: vi.fn(),
}));

const { default: ClientesOfertas } = await import('@/components/admin/ClientesOfertas');
const ESPERA = { timeout: 8000 };

function abrir() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={qc}><ClientesOfertas /></QueryClientProvider>);
}

// Em teste o CSS não roda: visível é a célula sem a classe `hidden` na base.
const visiveis = (celulas: NodeListOf<Element> | Element[]) =>
  [...celulas].filter((c) => !/(^|\s)hidden(\s|$)/.test(c.className)).length;

const linhaDe = async (nome: string) => (await screen.findByText(nome, {}, ESPERA)).closest('tr') as HTMLElement;

describe('clientes no celular', { timeout: 20_000 }, () => {
  beforeEach(() => { celular = true; previaDeAcesso.mockClear(); });

  it('a linha abre embaixo dela com as outras informações, uma por vez, sem pop-up', async () => {
    abrir();
    const maria = await linhaDe('Maria Exemplo');
    expect(maria).toHaveAttribute('aria-expanded', 'false');
    // As colunas escondidas pelo CSS continuam no DOM do teste: o que prova que
    // nada abriu é a linha seguinte ser a do próximo cliente.
    expect(maria.nextElementSibling?.textContent).toContain('João Exemplo');

    fireEvent.click(maria);
    expect(maria).toHaveAttribute('aria-expanded', 'true');
    const aberta = maria.nextElementSibling as HTMLElement;
    // O colSpan tem de ser o número de colunas visíveis no celular, no
    // cabeçalho e na linha (ver o componente).
    const colunas = visiveis(document.querySelectorAll('thead th'));
    expect(colunas).toBe(3);
    expect(visiveis(maria.querySelectorAll('td'))).toBe(colunas);
    expect(aberta.querySelector('td')).toHaveAttribute('colspan', String(colunas));
    // Aberta, o nome deixa de ser cortado: no celular não há onde mais vê-lo inteiro.
    expect(within(maria).getByText('Maria Exemplo').className).not.toContain('truncate');
    const dados = within(aberta);
    expect(dados.getByText('(11) 98765-4321')).toBeInTheDocument();
    expect(dados.getByText('Workshop Quantificação para buffet [replay]')).toBeInTheDocument();
    expect(dados.getByText('Workshop Quantificação para buffet - replay')).toBeInTheDocument();
    expect(dados.getByText('maria.exemplo@exemplo.com.br')).toBeInTheDocument();
    expect(dados.getByText('Nunca enviado')).toBeInTheDocument();
    // A conta no Regra+ já está na coluna do lado. O valor saiu a pedido do dono.
    expect(dados.queryByText('Conta no Regra+')).not.toBeInTheDocument();
    expect(dados.queryByText('Valor')).not.toBeInTheDocument();
    expect(dados.queryByText('R$ 187,86')).not.toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    // Abrir outra fecha a primeira.
    const joao = await linhaDe('João Exemplo');
    fireEvent.click(joao);
    expect(maria).toHaveAttribute('aria-expanded', 'false');
    expect(joao).toHaveAttribute('aria-expanded', 'true');
    // Sem telefone e sem oferta.
    expect(within(joao.nextElementSibling as HTMLElement).getAllByText('Sem informação')).toHaveLength(2);

    // Tocar de novo fecha.
    fireEvent.click(joao);
    expect(joao).toHaveAttribute('aria-expanded', 'false');
    expect(joao.nextElementSibling).toBeNull();
  });

  it('pelo teclado também abre', async () => {
    abrir();
    const maria = await linhaDe('Maria Exemplo');
    fireEvent.keyDown(maria, { key: 'Enter' });
    expect(maria).toHaveAttribute('aria-expanded', 'true');
  });

  it('o produto não é coluna no celular e o aviãozinho não abre a linha', async () => {
    abrir();
    const maria = await linhaDe('Maria Exemplo');
    const produto = screen.getByRole('button', { name: /Produto/ }).closest('th');
    expect(produto?.className).toMatch(/(^|\s)hidden(\s|$)/);
    expect(produto?.className).toContain('md:table-cell');

    const aviaozinho = within(maria).getByTitle(/Clique para ver o que seria enviado/);
    // Enter no botão não pode subir para a linha e abri-la.
    fireEvent.keyDown(aviaozinho, { key: 'Enter' });
    expect(maria).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(aviaozinho);
    expect(await screen.findByText('Enviar acesso por e-mail', {}, ESPERA)).toBeInTheDocument();
    expect(maria).toHaveAttribute('aria-expanded', 'false');
  });
});

describe('clientes no computador', { timeout: 20_000 }, () => {
  beforeEach(() => { celular = false; });

  it('o clique na linha abre o pop-up e não abre nada embaixo', async () => {
    abrir();
    const maria = await linhaDe('Maria Exemplo');
    expect(maria).not.toHaveAttribute('aria-expanded');
    fireEvent.click(maria);
    const dialogo = await screen.findByRole('dialog', {}, ESPERA);
    expect(within(dialogo).getByText('Conta no Regra+')).toBeInTheDocument();
    expect(within(dialogo).getByText('(11) 98765-4321')).toBeInTheDocument();
    expect(within(dialogo).queryByText('Valor')).not.toBeInTheDocument();
    // O foco vai para a caixa: sem isso o Tab escapava para a linha de trás.
    await waitFor(() => expect(document.activeElement).toBe(dialogo));
    await waitFor(() => expect(maria.nextElementSibling?.textContent).toContain('João Exemplo'));
  });

  it('do md para cima nada é cortado: largura pelo conteúdo e texto que quebra linha', async () => {
    abrir();
    const maria = await linhaDe('Maria Exemplo');
    expect(maria.closest('table')?.className).toContain('md:table-auto');
    // Pedido do dono em 16/09/2026: produto, oferta, nome e e-mail inteiros.
    for (const texto of ['Workshop Quantificação para buffet [replay]', 'Workshop Quantificação para buffet - replay']) {
      for (const el of within(maria).getAllByText(texto)) {
        expect(el.className).not.toMatch(/line-clamp|truncate/);
      }
    }
    const nome = within(maria).getByText('Maria Exemplo');
    expect(nome.className).toContain('md:whitespace-normal');
    // E-mail e telefone na mesma coluna, com o ponto de quebra antes do @.
    expect(screen.getByText('Contato')).toBeInTheDocument();
    const contato = within(maria).getAllByText('maria.exemplo@exemplo.com.br');
    expect(contato.some((el) => el.querySelector('wbr'))).toBe(true);
  });
});

describe('filtro de origem', { timeout: 20_000 }, () => {
  it('a opção que limpa se chama Todos e o botão mostra a plataforma escolhida', async () => {
    celular = false;
    abrir();
    await linhaDe('Maria Exemplo');
    const botao = screen.getByTitle('Filtrar pela plataforma onde a pessoa comprou');
    expect(botao).toHaveTextContent(/^Origem$/);
    fireEvent.keyDown(botao, { key: 'Enter' });
    expect(await screen.findByRole('menuitemcheckbox', { name: 'Todos' }, ESPERA)).toBeInTheDocument();
    expect(screen.queryByRole('menuitemcheckbox', { name: 'Origem' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('menuitemcheckbox', { name: 'Kirvano' }));
    await waitFor(() => expect(botao).toHaveTextContent(/^Kirvano$/), ESPERA);
  });
});

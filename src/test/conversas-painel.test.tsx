// O painel do contato, o cartão do contato e as três colunas da caixa de
// entrada (desenho do Chatwoot, 14/10/2026).
//
// O que este teste guarda:
//   1. o painel mostra quem é (nome, telefone com copiar, selos) e, em seções
//      que abrem e fecham, o que o Regra+ já sabe: o cadastro do CRM e os
//      negócios (só para quem abre o CRM, e só se a conversa está ligada a um
//      cliente: nada de consulta à toa) e os dados da conversa;
//   2. o cartão abre na foto, é um diálogo, fecha com Esc, com clique fora e
//      com outro clique na foto, e o foco volta para a foto;
//   3. a página: tela larga com o painel ao lado, aberto por padrão, fechado
//      pelo botão do cabeçalho e lembrado; abaixo de 1280px o painel só abre
//      quando a pessoa toca no contato, e o Esc fecha; a caixa de entrada pede
//      a largura toda;
//   4. nada de responder, assumir ou zerar memória: o Regra+ ainda só lê.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type { ReactNode } from 'react';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

vi.mock('@/integrations/supabase/client', () => ({ supabase: {}, db: () => ({}), cal: () => ({}) }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u-1' } }) }));
vi.mock('@/hooks/use-acesso', () => ({ useAcesso: () => ({ pode: () => true }) }));
vi.mock('@/hooks/use-conversas-ao-vivo', () => ({ useConversasAoVivo: () => {} }));
vi.mock('sonner', () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }) }));

const em = (dia: number, hora: number, min = 0) => new Date(2026, 8, dia, hora, min).toISOString();
const AGORA = new Date(2026, 8, 30, 16, 0);

const banco = vi.hoisted(() => ({
  conversa: null as unknown,
  roboLigado: false,
  getCliente: vi.fn(),
  listarLeadsDoCliente: vi.fn(),
}));

vi.mock('@/lib/crm-store', () => ({
  getCliente: banco.getCliente,
  listarLeadsDoCliente: banco.listarLeadsDoCliente,
}));

vi.mock('@/lib/conversas', async (importOriginal) => {
  const real = await importOriginal<typeof import('@/lib/conversas')>();
  return {
    ...real,
    meuAcessoConversas: vi.fn(async () => ({ nivel: 've', empresa_id: 'emp-1', perfil: 'membro', eh_dono: false })),
    buscarNumero: vi.fn(async () => ({
      id: 'num-1', empresa_id: 'emp-1', telefone: '551133334444', nome_perfil: 'Buffet Alegria',
      status: 'conectado', status_em: '2026-10-01T08:00:00Z', status_motivo: null, robo_ligado: banco.roboLigado,
      checklist_aceito_em: '2026-10-01T07:00:00Z', criado_em: '2026-10-01T07:00:00Z', atualizado_em: '2026-10-01T08:00:00Z',
    })),
    numerosDoBuffet: vi.fn(async () => []),
    paginaDeConversas: vi.fn(async () => [{ ...(banco.conversa as object), lida_ate: null }]),
    buscarFotos: vi.fn(async () => ({ atualizadas: 0, sem_foto: 0 })),
    buscarConversa: vi.fn(async () => banco.conversa),
    listarMensagens: vi.fn(async () => [
      { id: 'm-2', conversa_id: 'c-1', wa_id: 'W2', de_mim: true, autor: 'equipe_celular', autor_usuario_id: null,
        tipo: 'texto', texto: 'Temos sim', midia: null, midia_status: null, responde_a: null, reacoes: {},
        editada_em: null, apagada_em: null, status_envio: 'entregue', enviada_em: em(30, 10, 5) },
      { id: 'm-1', conversa_id: 'c-1', wa_id: 'W1', de_mim: false, autor: 'cliente', autor_usuario_id: null,
        tipo: 'texto', texto: 'Tem data em dezembro?', midia: null, midia_status: null, responde_a: null, reacoes: {},
        editada_em: null, apagada_em: null, status_envio: null, enviada_em: em(30, 10, 0) },
    ]),
    marcarLida: vi.fn(async () => undefined),
    nomesDaEquipe: vi.fn(async () => ({ 'u-pat': 'Patrícia Nogueira' })),
  };
});

import PainelDoContato from '@/components/conversas/PainelDoContato';
import ConversasPage from '@/pages/comercial/ConversasPage';
import { HeaderActionsProvider, useTelaLarga } from '@/contexts/HeaderActionsContext';
import type { Conversa } from '@/lib/conversas';

const CONVERSA: Conversa = {
  id: 'c-1', empresa_id: 'emp-1', numero_id: 'num-1', jid: '5511987650001@s.whatsapp.net',
  telefone: '5511987650001', lid: null, nome_contato: 'Ana Souza', cliente_id: null, lead_id: null,
  estado: 'equipe', assumida_por: null, assumida_em: null, ultima_mensagem_em: em(30, 10, 5),
  ultima_mensagem_previa: 'Temos sim', ultima_do_cliente_em: em(30, 10), ultima_da_equipe_em: em(30, 10, 5),
  existia_antes: true, ignorada: false, criado_em: em(1, 10),
  telefone_do_buffet: '551133334444', foto_url: null, foto_expira_em: null,
  foto_buscada_em: new Date(Date.now() - 60 * 60 * 1000).toISOString(),
};

const CLIENTE = {
  id: 'cli-ana', empresa_id: 'emp-1', nome: 'Ana Paula Souza', status: 'ativo', email: 'ana@exemplo.com',
  cidade: 'Campinas', uf: 'SP', origem: 'instagram', origem_outro: null, criado_em: '2026-03-02T12:00:00Z',
};

const NEGOCIOS = [
  { id: 'lead-1', cliente_id: 'cli-ana', etapa_funil: 'negociacao', titulo: 'Casamento Ana e Leo',
    data_desejada: '2026-12-12', pax_estimado: 150, tipo_evento: { id: 't', nome: 'Casamento' } },
  { id: 'lead-0', cliente_id: 'cli-ana', etapa_funil: 'fechado', titulo: null,
    data_desejada: '2025-05-10', pax_estimado: null, tipo_evento: { id: 't2', nome: 'Aniversário' } },
];

function comCache(children: ReactNode) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return <QueryClientProvider client={qc}><MemoryRouter>{children}</MemoryRouter></QueryClientProvider>;
}

const abrirPainel = (extra: Partial<Parameters<typeof PainelDoContato>[0]> = {}) => {
  const onFechar = vi.fn();
  const r = render(comCache(
    <PainelDoContato empresa="emp-1" conversaId="c-1" podeVerCliente onFechar={onFechar} agora={AGORA} {...extra} />,
  ));
  return { ...r, onFechar };
};

beforeEach(() => {
  banco.conversa = CONVERSA;
  banco.roboLigado = false;
  banco.getCliente.mockReset();
  banco.getCliente.mockResolvedValue(CLIENTE);
  banco.listarLeadsDoCliente.mockReset();
  banco.listarLeadsDoCliente.mockResolvedValue(NEGOCIOS);
  sessionStorage.clear();
});

describe('PainelDoContato', () => {
  it('quem é: nome, telefone com copiar e a foto que abre o cartão', async () => {
    const escrever = vi.fn(async () => undefined);
    Object.assign(navigator, { clipboard: { writeText: escrever } });
    abrirPainel();
    expect(await screen.findByText('Ana Souza')).toBeInTheDocument();
    expect(screen.getByText('(11) 98765-0001')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Copiar telefone' }));
    await waitFor(() => expect(escrever).toHaveBeenCalledWith('(11) 98765-0001'));
    expect(await screen.findByRole('button', { name: 'Copiado' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Cartão de Ana Souza' })).toHaveAttribute('aria-haspopup', 'dialog');
  });

  it('sem cliente ligado: diz e não busca cadastro nenhum', async () => {
    abrirPainel();
    expect(await screen.findByText('Ainda não está ligado a um cliente do buffet.')).toBeInTheDocument();
    expect(banco.getCliente).not.toHaveBeenCalled();
    expect(banco.listarLeadsDoCliente).not.toHaveBeenCalled();
    expect(screen.queryByText('Cliente')).toBeNull();
  });

  it('com cliente: o cadastro, os negócios (o desta conversa marcado) e o atalho para o CRM', async () => {
    banco.conversa = { ...CONVERSA, cliente_id: 'cli-ana', lead_id: 'lead-1' };
    abrirPainel();
    expect(await screen.findByText('Ana Paula Souza')).toBeInTheDocument();
    expect(banco.getCliente).toHaveBeenCalledWith('cli-ana');
    expect(screen.getByText('Cliente ativo')).toBeInTheDocument();
    expect(screen.getByText('ana@exemplo.com')).toBeInTheDocument();
    expect(screen.getByText('Campinas / SP')).toBeInTheDocument();
    expect(screen.getByText('Instagram')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Abrir cadastro' })).toHaveAttribute('href', '/cadastros/clientes/cli-ana');
    // O selo de cliente no topo.
    expect(screen.getByText('Cliente')).toBeInTheDocument();

    const casamento = (await screen.findByText('Casamento Ana e Leo')).closest('li') as HTMLElement;
    expect(within(casamento).getByText('Desta conversa')).toBeInTheDocument();
    expect(within(casamento).getByText('Negociação')).toBeInTheDocument();
    expect(within(casamento).getByText(/12\/12\/2026 · 150 convidados/)).toBeInTheDocument();
    // Sem título, o tipo do evento.
    const aniversario = screen.getByText('Aniversário').closest('li') as HTMLElement;
    expect(within(aniversario).queryByText('Desta conversa')).toBeNull();
    expect(within(aniversario).getByText('Fechado')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Negócios/ })).toHaveTextContent('2');
  });

  it('cliente, mas sem acesso ao CRM: só o aviso, sem buscar o cadastro', async () => {
    banco.conversa = { ...CONVERSA, cliente_id: 'cli-ana' };
    abrirPainel({ podeVerCliente: false });
    expect(await screen.findByText('Já é cliente do buffet.')).toBeInTheDocument();
    expect(banco.getCliente).not.toHaveBeenCalled();
    expect(screen.queryByRole('link', { name: 'Abrir cadastro' })).toBeNull();
    expect(screen.queryByRole('button', { name: /^Negócios/ })).toBeNull();
  });

  it('o cadastro que não carrega não quebra o painel', async () => {
    banco.conversa = { ...CONVERSA, cliente_id: 'cli-ana' };
    banco.getCliente.mockRejectedValue(new Error('permission denied'));
    abrirPainel();
    expect(await screen.findByText('Não foi possível carregar o cadastro agora.')).toBeInTheDocument();
    expect(screen.queryByText(/permission denied/)).toBeNull();
  });

  it('a seção da conversa: mensagens carregadas, quando cada lado escreveu, o número e o histórico', async () => {
    abrirPainel();
    const secao = (await screen.findByRole('button', { name: 'Conversa' })).closest('section') as HTMLElement;
    await waitFor(() => expect(within(secao).getByText('2')).toBeInTheDocument());
    expect(within(secao).getByText('Hoje, 10:00')).toBeInTheDocument();
    expect(within(secao).getByText('Hoje, 10:05')).toBeInTheDocument();
    expect(within(secao).getByText('(11) 3333-4444')).toBeInTheDocument();
    expect(within(secao).getByText('Já existia no celular')).toBeInTheDocument();
    // Sem o robô ligado, nada de "com quem está".
    expect(within(secao).queryByText('Com quem')).toBeNull();
  });

  it('as seções abrem e fecham', async () => {
    abrirPainel();
    const botao = await screen.findByRole('button', { name: 'Conversa' });
    expect(botao).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText('Cliente escreveu')).toBeInTheDocument();
    fireEvent.click(botao);
    expect(botao).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByText('Cliente escreveu')).toBeNull();
  });

  it('com o robô ligado: com quem está a conversa e quem assumiu', async () => {
    banco.conversa = { ...CONVERSA, estado: 'equipe', assumida_por: 'u-pat', assumida_em: em(30, 9, 30) };
    abrirPainel({ roboLigado: true });
    expect(await screen.findByText('Com quem')).toBeInTheDocument();
    expect(screen.getAllByText('Com a equipe').length).toBeGreaterThanOrEqual(2); // selo e seção
    expect(await screen.findByText('Patrícia Nogueira · Hoje, 09:30')).toBeInTheDocument();
  });

  it('a conversa do número anterior ganha o selo', async () => {
    abrirPainel({ telefoneAtual: '552122223333' });
    expect(await screen.findByText('Número anterior')).toBeInTheDocument();
  });

  it('voltar (celular) e fechar (tablet) avisam a página', async () => {
    const { onFechar } = abrirPainel();
    await screen.findByText('Ana Souza');
    fireEvent.click(screen.getByRole('button', { name: 'Voltar para a conversa' }));
    fireEvent.click(screen.getByRole('button', { name: 'Fechar dados do contato' }));
    expect(onFechar).toHaveBeenCalledTimes(2);
  });

  it('só lê: nada de responder, assumir ou zerar memória', async () => {
    abrirPainel();
    await screen.findByText('Ana Souza');
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(screen.queryByRole('button', { name: /Assumir|Devolver|Zerar/ })).toBeNull();
  });
});

describe('CartaoDoContato', () => {
  it('abre na foto, é um diálogo com o telefone e o atalho do CRM, e o Esc fecha devolvendo o foco', async () => {
    banco.conversa = { ...CONVERSA, cliente_id: 'cli-ana', lead_id: 'lead-1' };
    abrirPainel();
    const foto = await screen.findByRole('button', { name: 'Cartão de Ana Souza' });
    fireEvent.click(foto);
    const cartao = screen.getByRole('dialog', { name: 'Cartão de Ana Souza' });
    expect(foto).toHaveAttribute('aria-expanded', 'true');
    expect(cartao).toHaveFocus();
    expect(within(cartao).getByText('(11) 98765-0001')).toBeInTheDocument();
    expect(within(cartao).getByRole('button', { name: 'Copiar telefone' })).toBeInTheDocument();
    expect(await within(cartao).findByText('No CRM: Ana Paula Souza')).toBeInTheDocument();
    expect(within(cartao).getByText('Negociação · 12/12/2026')).toBeInTheDocument();
    expect(within(cartao).getByRole('link', { name: 'Abrir cadastro' })).toHaveAttribute('href', '/cadastros/clientes/cli-ana');

    fireEvent.keyDown(document.activeElement as Element, { key: 'Escape' });
    expect(screen.queryByRole('dialog', { name: 'Cartão de Ana Souza' })).toBeNull();
    expect(foto).toHaveFocus();
  });

  it('clique fora fecha; clicar de novo na foto também', async () => {
    abrirPainel();
    const foto = await screen.findByRole('button', { name: 'Cartão de Ana Souza' });
    fireEvent.click(foto);
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    fireEvent.pointerDown(document.body);
    expect(screen.queryByRole('dialog')).toBeNull();

    fireEvent.click(foto);
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    fireEvent.click(foto);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('o botão de fechar do cartão fecha', async () => {
    abrirPainel();
    fireEvent.click(await screen.findByRole('button', { name: 'Cartão de Ana Souza' }));
    fireEvent.click(screen.getByRole('button', { name: 'Fechar cartão' }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('sem acesso ao CRM: nem o cadastro nem o atalho', async () => {
    banco.conversa = { ...CONVERSA, cliente_id: 'cli-ana' };
    abrirPainel({ podeVerCliente: false });
    fireEvent.click(await screen.findByRole('button', { name: 'Cartão de Ana Souza' }));
    const cartao = screen.getByRole('dialog');
    expect(within(cartao).getByText('Cliente')).toBeInTheDocument();
    expect(within(cartao).queryByRole('link', { name: 'Abrir cadastro' })).toBeNull();
    expect(banco.getCliente).not.toHaveBeenCalled();
  });
});

describe('ConversasPage: as três colunas', () => {
  const telaLarga = (larga: boolean) => {
    window.matchMedia = ((consulta: string) => ({
      matches: larga && consulta === '(min-width: 1280px)', media: consulta, onchange: null,
      addListener: () => {}, removeListener: () => {}, addEventListener: () => {}, removeEventListener: () => {},
      dispatchEvent: () => false,
    })) as unknown as typeof window.matchMedia;
  };
  const original = window.matchMedia;
  afterEach(() => { window.matchMedia = original; });

  const visto = { larga: false };
  function EspiaLargura() {
    visto.larga = useTelaLarga();
    return null;
  }

  const abrir = (caminho = '/comercial/conversas/c-1') => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    return render(
      <QueryClientProvider client={qc}>
        <HeaderActionsProvider>
          <EspiaLargura />
          <MemoryRouter initialEntries={[caminho]}>
            <Routes>
              <Route path="/comercial/conversas" element={<ConversasPage />} />
              <Route path="/comercial/conversas/:conversaId" element={<ConversasPage />} />
            </Routes>
          </MemoryRouter>
        </HeaderActionsProvider>
      </QueryClientProvider>,
    );
  };

  it('tela larga: o painel abre ao lado; o botão do cabeçalho fecha e a escolha fica lembrada', async () => {
    telaLarga(true);
    const { unmount } = abrir();
    const painel = await screen.findByRole('complementary', { name: 'Dados do contato' });
    expect(within(painel).getByRole('button', { name: 'Cartão de Ana Souza' })).toBeInTheDocument();
    const botao = screen.getByRole('button', { name: 'Dados do contato' });
    expect(botao).toHaveAttribute('aria-expanded', 'true');
    expect(botao).toHaveAttribute('aria-controls', painel.id);
    fireEvent.click(botao);
    expect(screen.queryByRole('complementary', { name: 'Dados do contato' })).toBeNull();
    expect(botao).toHaveAttribute('aria-expanded', 'false');
    expect(sessionStorage.getItem('conversas.painel')).toBe('false');
    unmount();

    abrir();
    await screen.findByRole('button', { name: 'Dados do contato' });
    expect(screen.queryByRole('complementary', { name: 'Dados do contato' })).toBeNull();
  });

  it('abaixo de 1280px: o painel só abre ao tocar no contato, recebe o foco e o Esc fecha', async () => {
    telaLarga(false);
    abrir();
    const contato = await screen.findByRole('button', { name: /Ana Souza/, description: undefined });
    expect(screen.queryByRole('complementary', { name: 'Dados do contato' })).toBeNull();
    fireEvent.click(screen.getByTitle('Dados do contato'));
    const painel = await screen.findByRole('complementary', { name: 'Dados do contato' });
    expect(painel).toHaveFocus();
    act(() => { fireEvent.keyDown(document, { key: 'Escape' }); });
    expect(screen.queryByRole('complementary', { name: 'Dados do contato' })).toBeNull();
    expect(contato).toBeInTheDocument();
  });

  it('a caixa de entrada pede a largura toda; sem conversa aberta, o convite para escolher uma', async () => {
    telaLarga(true);
    abrir('/comercial/conversas');
    expect(await screen.findByText('Escolha uma conversa para ler')).toBeInTheDocument();
    await waitFor(() => expect(visto.larga).toBe(true));
    expect(screen.queryByRole('complementary', { name: 'Dados do contato' })).toBeNull();
  });
});

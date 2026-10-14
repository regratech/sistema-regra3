// A lista da central de conversas (marco 1, o espelho do WhatsApp).
//
// O que este teste guarda:
//   1. a linha mostra o nome que o WhatsApp mandou (ou o telefone formatado),
//      a prévia, a hora curta, o ponto de não lida só quando o cliente escreveu
//      depois da leitura da pessoa e o selo "Cliente" quando o contato já é
//      cliente do buffet; a prévia de áudio ganha o ícone do microfone;
//   2. o filtro: "Não lidas" compara na tela (o banco só pré-filtra), e as
//      opções do robô só existem com o robô ligado no número;
//   3. o chip de status do número e os estados vazios;
//   4. as contas puras (hora curta, não lida, busca limpa para o PostgREST);
//   5. o ao vivo: um canal por buffet, só INSERT e UPDATE das três tabelas,
//      cada aviso invalida só a chave certa, e a reconexão e a volta para a
//      aba buscam tudo de novo; a troca de número busca a lista e os números;
//   6. rodada 2: a foto do contato (com foto, sem foto, foto que não carrega)
//      e o filtro de número, que só aparece para quem já usou mais de um.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createElement, type ReactNode } from 'react';
import { fireEvent, render, renderHook, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation, useNavigationType } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

/** O canal de mentira: guarda o que a tela assinou e deixa o teste mandar aviso e status. */
interface Ouvinte { filtro: Record<string, unknown>; cb: (aviso: unknown) => void }
interface CanalFalso {
  nome: string;
  ouvintes: Ouvinte[];
  aoStatus: (status: string) => void;
  on: (tipo: string, filtro: Record<string, unknown>, cb: (aviso: unknown) => void) => CanalFalso;
  subscribe: (cb: (status: string) => void) => CanalFalso;
}

const rt = vi.hoisted(() => {
  const canais: CanalFalso[] = [];
  const channel = vi.fn((nome: string) => {
    const canal: CanalFalso = {
      nome,
      ouvintes: [],
      aoStatus: () => {},
      on: (_tipo, filtro, cb) => { canal.ouvintes.push({ filtro, cb }); return canal; },
      subscribe: (cb) => { canal.aoStatus = cb; return canal; },
    };
    canais.push(canal);
    return canal;
  });
  return { canais, channel, removeChannel: vi.fn(async (_c: unknown) => 'ok') };
});
vi.mock('@/integrations/supabase/client', () => ({
  supabase: { channel: rt.channel, removeChannel: rt.removeChannel },
  db: () => ({}),
  cal: () => ({}),
}));

import ListaDeConversas from '@/components/conversas/ListaDeConversas';
import { useConversasAoVivo } from '@/hooks/use-conversas-ao-vivo';
import {
  chavesConversas, horaCurta, mensagemDoErro, naoLida, nomeDaConversa, opcoesDoFiltro, proximaPaginaDeConversas,
  proximaPaginaDeMensagens, rotuloDoStatus, termoDaBusca, tipoDaPrevia,
  type ConversaComLeitura, type FiltroConversas, type Mensagem, type NumeroWhatsApp,
} from '@/lib/conversas';
import StatusDoNumero from '@/components/conversas/StatusDoNumero';
import AvatarDoContato from '@/components/conversas/AvatarDoContato';
import {
  doNumeroAnterior, filtroDeNumero, fotoValida, iniciaisDoContato, precisaDeFoto, statusNaTela, telefoneDaLista,
  type NumeroDoBuffet,
} from '@/lib/conversas';
import { ESPERA_RAJADA_MS } from '@/lib/acoes-ao-vivo';

const AGORA = new Date(2026, 8, 30, 16, 0);
const em = (dia: number, hora: number, min = 0) => new Date(2026, 8, dia, hora, min).toISOString();

function conversa(p: Partial<ConversaComLeitura> & { id: string }): ConversaComLeitura {
  return {
    empresa_id: 'emp-1', numero_id: 'num-1', jid: `${p.telefone ?? '5511900000000'}@s.whatsapp.net`,
    telefone: null, lid: null, nome_contato: null, cliente_id: null, lead_id: null, estado: 'equipe',
    assumida_por: null, assumida_em: null, ultima_mensagem_em: null, ultima_mensagem_previa: null,
    ultima_do_cliente_em: null, ultima_da_equipe_em: null, existia_antes: false, ignorada: false,
    criado_em: em(1, 10), lida_ate: null,
    ...p,
  };
}

const CONVERSAS: ConversaComLeitura[] = [
  // O cliente escreveu às 14:32 e a pessoa leu às 14:00: não lida.
  conversa({
    id: 'ana', nome_contato: 'Ana Souza', telefone: '5511987650001', cliente_id: 'cli-ana',
    ultima_mensagem_em: em(30, 14, 32), ultima_mensagem_previa: 'Oi, ainda tem data em dezembro?',
    ultima_do_cliente_em: em(30, 14, 32), lida_ate: em(30, 14, 0),
  }),
  // Sem nome (só o telefone) e com um áudio, já lido.
  conversa({
    id: 'audio', telefone: '5511987654321',
    ultima_mensagem_em: em(29, 20, 5), ultima_mensagem_previa: 'Áudio',
    ultima_do_cliente_em: em(29, 20, 5), lida_ate: em(29, 21, 0),
  }),
  // A última foi da equipe pelo celular: nada a ler.
  conversa({
    id: 'bruno', nome_contato: 'Bruno', telefone: '5521999990000',
    ultima_mensagem_em: em(26, 9, 15), ultima_mensagem_previa: 'Combinado, até sábado',
    ultima_do_cliente_em: em(26, 9, 0), ultima_da_equipe_em: em(26, 9, 15), lida_ate: em(26, 9, 10),
  }),
];

const NUMERO: NumeroWhatsApp = {
  id: 'num-1', empresa_id: 'emp-1', telefone: '551133334444', nome_perfil: 'Buffet Alegria',
  status: 'conectado', status_em: em(30, 8), status_motivo: null, robo_ligado: false,
  checklist_aceito_em: em(30, 7), criado_em: em(30, 7), atualizado_em: em(30, 8),
};

function montar(extra: Partial<Parameters<typeof ListaDeConversas>[0]> = {}) {
  const onFiltro = vi.fn();
  const onBusca = vi.fn();
  const onCarregarMais = vi.fn();
  const r = render(
    <MemoryRouter>
      <ListaDeConversas
        conversas={CONVERSAS}
        numero={NUMERO}
        filtro="todas"
        onFiltro={onFiltro}
        busca=""
        onBusca={onBusca}
        onCarregarMais={onCarregarMais}
        agora={AGORA}
        {...extra}
      />
    </MemoryRouter>,
  );
  return { ...r, onFiltro, onBusca, onCarregarMais };
}

const linha = (nome: string | RegExp) => screen.getByText(nome).closest('a') as HTMLAnchorElement;

describe('ListaDeConversas: a linha', () => {
  it('mostra nome, prévia e hora curta, com o link da conversa', () => {
    montar();
    const ana = linha('Ana Souza');
    expect(ana).toHaveAttribute('href', '/comercial/conversas/ana');
    expect(within(ana).getByText('Oi, ainda tem data em dezembro?')).toBeInTheDocument();
    expect(within(ana).getByText('14:32')).toBeInTheDocument();
    expect(within(linha('Bruno')).getByText('Sáb')).toBeInTheDocument(); // 26/09/2026, quatro dias antes
  });

  it('sem nome, a linha leva o telefone formatado', () => {
    montar();
    const semNome = linha('(11) 98765-4321');
    expect(semNome).toHaveAttribute('href', '/comercial/conversas/audio');
    expect(within(semNome).getByText('Ontem')).toBeInTheDocument();
  });

  it('prévia de áudio ganha o microfone', () => {
    montar();
    const semNome = linha('(11) 98765-4321');
    expect(within(semNome).getByText('Áudio')).toBeInTheDocument();
    expect(semNome.querySelector('.lucide-mic')).not.toBeNull();
    // A prévia de texto não ganha ícone.
    expect(linha('Ana Souza').querySelector('.lucide-mic')).toBeNull();
  });

  it('o ponto de não lida só aparece quando o cliente escreveu depois da leitura', () => {
    montar();
    expect(within(linha('Ana Souza')).getByRole('img', { name: 'Não lida' })).toBeInTheDocument();
    expect(within(linha('(11) 98765-4321')).queryByRole('img', { name: 'Não lida' })).toBeNull();
    expect(within(linha('Bruno')).queryByRole('img', { name: 'Não lida' })).toBeNull();
    expect(screen.getAllByRole('img', { name: 'Não lida' })).toHaveLength(1);
  });

  it('o selo "Cliente" só no contato que já é cliente do buffet', () => {
    montar();
    expect(within(linha('Ana Souza')).getByText('Cliente')).toBeInTheDocument();
    expect(within(linha('Bruno')).queryByText('Cliente')).toBeNull();
    expect(screen.getAllByText('Cliente')).toHaveLength(1);
  });

  it('a conversa aberta fica marcada', () => {
    montar({ selecionada: 'bruno' });
    expect(linha('Bruno')).toHaveAttribute('aria-current', 'page');
    expect(linha('Ana Souza')).not.toHaveAttribute('aria-current');
  });

  it('"Carregar mais" no fim quando há mais páginas', () => {
    const { onCarregarMais } = montar({ temMais: true });
    fireEvent.click(screen.getByRole('button', { name: 'Carregar mais' }));
    expect(onCarregarMais).toHaveBeenCalledTimes(1);
  });

  it('sem mais páginas, sem o botão', () => {
    montar();
    expect(screen.queryByRole('button', { name: 'Carregar mais' })).toBeNull();
  });
});

// Desde 14/10/2026 o filtro são abas, como no Chatwoot: as mesmas opções de
// opcoesDoFiltro (o rótulo completo vai no title de cada aba).
describe('ListaDeConversas: as abas do filtro', () => {
  const abas = () => screen.getByRole('group', { name: 'Filtrar as conversas' });
  const aba = (titulo: string) => within(abas()).queryByTitle(titulo);

  it('"Não lidas" deixa só a conversa com mensagem nova do cliente', () => {
    montar({ filtro: 'nao_lidas' });
    expect(screen.getByText('Ana Souza')).toBeInTheDocument();
    expect(screen.queryByText('Bruno')).toBeNull();
    expect(screen.queryByText('(11) 98765-4321')).toBeNull();
    expect(aba('Não lidas')).toHaveAttribute('aria-pressed', 'true');
  });

  it('escolher "Não lidas" avisa a página; "Todas" volta ao começo', () => {
    const { onFiltro, unmount } = montar();
    expect(aba('Todas as conversas')).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(aba('Não lidas')!);
    expect(onFiltro).toHaveBeenLastCalledWith('nao_lidas');
    unmount();

    const outro = montar({ filtro: 'nao_lidas' });
    fireEvent.click(aba('Todas as conversas')!);
    expect(outro.onFiltro).toHaveBeenLastCalledWith('todas');
  });

  it('sem o robô, nada de "Com o robô" nem "Aguardando a equipe"', () => {
    montar();
    expect(aba('Não lidas')).not.toBeNull();
    expect(aba('Com o robô')).toBeNull();
    expect(aba('Aguardando a equipe')).toBeNull();
    expect(within(abas()).getAllByRole('button')).toHaveLength(2);
  });

  it('com o robô ligado, as abas do estado aparecem, com o rótulo curto', () => {
    const { onFiltro } = montar({ numero: { ...NUMERO, robo_ligado: true } });
    expect(aba('Aguardando a equipe')).toHaveTextContent(/^Aguardando/);
    expect(aba('Com o robô')).toHaveTextContent(/^Robô/);
    expect(aba('Com a equipe')).toHaveTextContent(/^Equipe/);
    fireEvent.click(aba('Com o robô')!);
    expect(onFiltro).toHaveBeenLastCalledWith('robo');
  });

  it('cada aba conta o que já está carregado: "Todas" 3 e "Não lidas" 1', () => {
    montar();
    expect(aba('Todas as conversas')).toHaveTextContent('Todas3');
    expect(aba('Não lidas')).toHaveTextContent('Não lidas1');
  });

  it('com mais páginas no banco o número vira "pelo menos" (3+), e zero pela metade fica sem número', () => {
    const lidas = CONVERSAS.map((c) => ({ ...c, lida_ate: em(30, 23) }));
    montar({ conversas: lidas, temMais: true });
    expect(aba('Todas as conversas')).toHaveTextContent('Todas3+');
    expect(aba('Não lidas')).toHaveTextContent(/^Não lidas$/);
  });

  it('o número que a página manda (de outras listas no cache) vale mais que a conta da própria lista', () => {
    montar({ contagem: { todas: '12', nao_lidas: '4' } });
    expect(aba('Todas as conversas')).toHaveTextContent('Todas12');
    expect(aba('Não lidas')).toHaveTextContent('Não lidas4');
  });

  it('a busca vai para a página a cada tecla', () => {
    const { onBusca } = montar();
    fireEvent.change(screen.getByPlaceholderText('Buscar nome ou telefone'), { target: { value: 'ana' } });
    expect(onBusca).toHaveBeenCalledWith('ana');
  });
});

describe('ListaDeConversas: o topo e os estados vazios', () => {
  it('o chip diz conectado e o número do buffet', () => {
    montar();
    expect(screen.getByRole('status')).toHaveTextContent('Conectado · (11) 3333-4444');
  });

  it('quem administra abre o número pelo chip e pelo botão do celular', () => {
    const onAbrirNumero = vi.fn();
    montar({ onAbrirNumero });
    fireEvent.click(screen.getByRole('button', { name: 'WhatsApp do buffet' }));
    fireEvent.click(screen.getByTitle(/Abrir o WhatsApp do buffet/));
    expect(onAbrirNumero).toHaveBeenCalledTimes(2);
  });

  it('quem não administra não tem botão do número', () => {
    montar();
    expect(screen.queryByRole('button', { name: 'WhatsApp do buffet' })).toBeNull();
  });

  it('sem conversa nenhuma, o convite; com busca, "nenhuma com esses filtros"', () => {
    const { unmount } = montar({ conversas: [] });
    expect(screen.getByText('Nenhuma conversa ainda')).toBeInTheDocument();
    unmount();
    montar({ conversas: [], busca: 'zé' });
    expect(screen.getByText('Nenhuma conversa com esses filtros')).toBeInTheDocument();
  });

  it('erro de leitura vira aviso, sem quebrar a coluna', () => {
    montar({ conversas: [], erro: 'A central de conversas ainda não está disponível.' });
    expect(screen.getByText('A central de conversas ainda não está disponível.')).toBeInTheDocument();
    expect(screen.getByPlaceholderText('Buscar nome ou telefone')).toBeInTheDocument();
  });

  it('a busca de novo que falha não some com as linhas já carregadas: só um aviso pequeno', () => {
    montar({ erro: 'Sem conexão com a internet. Tente de novo.' });
    expect(screen.getByText('Ana Souza')).toBeInTheDocument();
    expect(screen.getByText(/A lista mostra o que já estava carregado/)).toBeInTheDocument();
  });

  it('"Não lidas" sem nenhuma na página carregada, mas com mais páginas: diz e oferece carregar mais', () => {
    const lidas = CONVERSAS.map((c) => ({ ...c, lida_ate: em(30, 23) }));
    montar({ conversas: lidas, filtro: 'nao_lidas', temMais: true });
    expect(screen.getByText('Nenhuma não lida entre as mais recentes')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Carregar mais' })).toBeInTheDocument();
  });

  it('o chip explica o motivo sem ponto dobrado e mostra "Reconectando" no número que religa', () => {
    const { unmount } = render(
      <StatusDoNumero
        numero={{ status: 'desconectado', telefone: '5511999990000', status_motivo: 'O celular saiu dos aparelhos conectados.' }}
        onClick={() => {}}
      />,
    );
    const titulo = screen.getByRole('button').getAttribute('title') ?? '';
    expect(titulo).toContain('Desconectado: O celular saiu dos aparelhos conectados. Abrir o WhatsApp do buffet');
    expect(titulo).not.toContain('..');
    unmount();
    render(<StatusDoNumero numero={{ status: 'conectado', telefone: '5511999990000', status_motivo: 'Reconectando' }} />);
    expect(screen.getByRole('status')).toHaveTextContent('Reconectando');
    expect(screen.getByRole('status').className).toContain('text-warning');
  });

  it('o checklist pendente aparece só no chip de quem administra (o que abre o diálogo)', () => {
    const pendente = { status: 'conectado' as const, telefone: '551133334444', status_motivo: null, checklist_aceito_em: null };
    const onClick = vi.fn();
    const { unmount } = render(<StatusDoNumero numero={pendente} onClick={onClick} />);
    const chip = screen.getByRole('button');
    expect(chip).toHaveTextContent('Conectado · checklist pendente');
    expect(chip.className).toContain('text-warning');
    expect(chip.getAttribute('title')).toBe('Conectado · (11) 3333-4444, checklist pendente. Abrir o WhatsApp do buffet');
    fireEvent.click(chip);
    expect(onClick).toHaveBeenCalledTimes(1);
    unmount();
    // Para quem só vê as conversas, o número está conectado e pronto.
    render(<StatusDoNumero numero={pendente} />);
    expect(screen.getByRole('status')).toHaveTextContent('Conectado · (11) 3333-4444');
    expect(screen.getByRole('status')).not.toHaveTextContent('pendente');
    expect(screen.getByRole('status').className).toContain('text-success');
  });

  it('a linha marca que veio da lista; com uma conversa aberta, trocar não empilha', () => {
    const visto: { tipo?: string; caminho?: string; estado?: unknown } = {};
    function Espia() {
      const l = useLocation();
      const tipo = useNavigationType();
      Object.assign(visto, { tipo, caminho: l.pathname, estado: l.state });
      return null;
    }
    const lista = (selecionada: string | null) => (
      <ListaDeConversas conversas={CONVERSAS} numero={NUMERO} filtro="todas" onFiltro={() => {}}
        busca="" onBusca={() => {}} selecionada={selecionada} agora={AGORA} />
    );
    render(
      <MemoryRouter initialEntries={['/comercial/conversas']}>
        <Espia />
        <Routes>
          <Route path="/comercial/conversas" element={lista(null)} />
          <Route path="/comercial/conversas/:id" element={lista('bruno')} />
        </Routes>
      </MemoryRouter>,
    );
    fireEvent.click(linha('Bruno'));
    expect(visto).toEqual({ tipo: 'PUSH', caminho: '/comercial/conversas/bruno', estado: { daLista: true } });
    // Com a conversa aberta ao lado (desktop), a outra linha troca a entrada e guarda a marca.
    fireEvent.click(linha('Ana Souza'));
    expect(visto).toEqual({ tipo: 'REPLACE', caminho: '/comercial/conversas/ana', estado: { daLista: true } });
  });
});

describe('as contas da lista', () => {
  it('hora curta: hoje, ontem, dia da semana e data', () => {
    expect(horaCurta(em(30, 9, 5), AGORA)).toBe('09:05');
    expect(horaCurta(em(29, 23, 59), AGORA)).toBe('Ontem');
    expect(horaCurta(em(25, 12), AGORA)).toBe('Sex');
    expect(horaCurta(em(12, 12), AGORA)).toBe('12/09');
    expect(horaCurta(new Date(2025, 11, 20).toISOString(), AGORA)).toBe('20/12/25');
    expect(horaCurta(null, AGORA)).toBe('');
  });

  it('não lida: só com mensagem do cliente depois da leitura', () => {
    expect(naoLida({ ultima_do_cliente_em: em(30, 10), lida_ate: null })).toBe(true);
    expect(naoLida({ ultima_do_cliente_em: em(30, 10), lida_ate: em(30, 9) })).toBe(true);
    expect(naoLida({ ultima_do_cliente_em: em(30, 10), lida_ate: em(30, 10) })).toBe(false);
    expect(naoLida({ ultima_do_cliente_em: null, lida_ate: null })).toBe(false);
    // Formatos diferentes do mesmo instante (o Postgres manda +00:00).
    expect(naoLida({ ultima_do_cliente_em: '2026-09-30T13:00:00.000Z', lida_ate: '2026-09-30T13:00:00+00:00' })).toBe(false);
  });

  it('não lida compara a CHEGADA ao Regra+ com a leitura (a mensagem atrasada ainda acende o ponto)', () => {
    // O cliente mandou às 10:10, a VPS caiu, a mensagem chegou às 11:00; a pessoa abriu às 10:30.
    expect(naoLida({ ultima_do_cliente_em: em(30, 10, 10), ultima_do_cliente_recebida_em: em(30, 11), lida_ate: em(30, 10, 30) })).toBe(true);
    expect(naoLida({ ultima_do_cliente_em: em(30, 10, 10), ultima_do_cliente_recebida_em: em(30, 11), lida_ate: em(30, 11, 5) })).toBe(false);
  });

  it('o erro que vai para a tela: o texto das nossas RPCs passa; o cru do banco e da rede não', () => {
    expect(mensagemDoErro({ code: '', message: 'TypeError: Load failed' })).toBe('Sem conexão com a internet. Tente de novo.');
    expect(mensagemDoErro({ code: '', message: 'FetchError: Failed to fetch' })).toBe('Sem conexão com a internet. Tente de novo.');
    expect(mensagemDoErro({ code: '22P02', message: 'invalid input syntax for type uuid: "abc"' })).toBe('Conversa não encontrada.');
    expect(mensagemDoErro({ code: '42501', message: 'permission denied for table whatsapp_numero' })).toBe('Sem acesso às conversas do buffet.');
    expect(mensagemDoErro({ code: '42501', message: 'Sem acesso às conversas do buffet' })).toBe('Sem acesso às conversas do buffet');
    expect(mensagemDoErro({ code: 'P0002', message: 'Conversa não encontrada' })).toBe('Conversa não encontrada');
    expect(mensagemDoErro({ code: 'PGRST301', message: 'JWT expired' }, 'Padrão.')).toBe('Padrão.');
    expect(mensagemDoErro({ code: 'PGRST205', message: 'x' })).toBe('A central de conversas ainda não está disponível.');
    expect(mensagemDoErro(null, 'Padrão.')).toBe('Padrão.');
  });

  it('o cursor das páginas leva o desempate: nenhuma do mesmo instante cai no vão', () => {
    const cheia = Array.from({ length: 40 }, (_, i) => conversa({ id: `c${i}`, ultima_mensagem_em: em(30, 10) }));
    expect(proximaPaginaDeConversas(cheia)).toEqual({ em: em(30, 10), id: 'c39' });
    expect(proximaPaginaDeConversas(cheia.slice(0, 10))).toBeUndefined();
    const m = (i: number) => ({ id: `m${i}`, enviada_em: em(30, 10), recebida_em: em(30, 10, i % 60) }) as Mensagem;
    const pagina = Array.from({ length: 50 }, (_, i) => m(i));
    expect(proximaPaginaDeMensagens(pagina)).toEqual({ em: em(30, 10), recebida: em(30, 10, 49), id: 'm49' });
  });

  it('a busca perde o que o filtro "or" do PostgREST leria como sintaxe', () => {
    expect(termoDaBusca('ana (tia), buffet')).toBe('ana tia buffet');
    expect(termoDaBusca('  100%*  ')).toBe('100');
    expect(termoDaBusca('"x":y')).toBe('x y');
  });

  it('nome da conversa: o do WhatsApp, o telefone ou um rótulo neutro', () => {
    expect(nomeDaConversa({ nome_contato: ' Ana ', telefone: '5511987650001' })).toBe('Ana');
    expect(nomeDaConversa({ nome_contato: null, telefone: '5511987650001' })).toBe('(11) 98765-0001');
    expect(nomeDaConversa({ nome_contato: null, telefone: null })).toBe('Contato sem número');
  });

  it('prévia que é só o tipo vira ícone; texto comum não', () => {
    expect(tipoDaPrevia('Áudio')).toBe('audio');
    expect(tipoDaPrevia('Foto')).toBe('imagem');
    expect(tipoDaPrevia('Mensagem')).toBeNull();
    expect(tipoDaPrevia('Áudio do cliente')).toBeNull();
  });

  it('status do número em texto de tela', () => {
    expect(rotuloDoStatus({ status: 'conectado', telefone: '5511987650001' })).toBe('Conectado · (11) 98765-0001');
    expect(rotuloDoStatus({ status: 'aguardando_qr', telefone: null })).toBe('Aguardando QR');
    // A trava de número saiu (01/10/2026): a linha antiga é só um número desconectado.
    expect(rotuloDoStatus({ status: 'numero_diferente', telefone: '5511987650001' })).toBe('Desconectado');
    expect(rotuloDoStatus({ status: 'conectado', telefone: '5511987650001', status_motivo: 'Reconectando' })).toBe('Reconectando');
    expect(rotuloDoStatus(null)).toBe('Não conectado');
  });

  it('as opções do robô dependem do robô ligado', () => {
    const valores = (ligado: boolean) => opcoesDoFiltro(ligado).map((o) => o.value as FiltroConversas);
    expect(valores(false)).toEqual(['nao_lidas']);
    expect(valores(true)).toEqual(['nao_lidas', 'aguardando_equipe', 'robo', 'equipe']);
  });
});

describe('a lista ao vivo (useConversasAoVivo)', () => {
  function cliente() {
    const qc = new QueryClient();
    const invalidar = vi.spyOn(qc, 'invalidateQueries');
    const wrapper = ({ children }: { children: ReactNode }) => createElement(QueryClientProvider, { client: qc }, children);
    return { qc, invalidar, wrapper };
  }
  const chaves = (invalidar: ReturnType<typeof vi.spyOn>) =>
    invalidar.mock.calls.map((c) => (c[0] as { queryKey: unknown[] }).queryKey);
  const avisar = (canal: CanalFalso, tabela: string, evento: string, linha: Record<string, unknown>) =>
    canal.ouvintes
      .filter((o) => o.filtro.table === tabela && o.filtro.event === evento)
      .forEach((o) => o.cb({ eventType: evento, new: linha }));

  beforeEach(() => {
    vi.useFakeTimers();
    rt.canais.length = 0;
    rt.channel.mockClear();
    rt.removeChannel.mockClear();
  });
  afterEach(() => { vi.useRealTimers(); });

  it('um canal por buffet: INSERT e UPDATE das três tabelas, filtrados pelo buffet', () => {
    const { wrapper } = cliente();
    renderHook(() => useConversasAoVivo('emp-1', true), { wrapper });
    expect(rt.canais).toHaveLength(1);
    const canal = rt.canais[0];
    expect(canal.nome).toMatch(/^conversas-ao-vivo:emp-1:\d+$/);
    const assinados = canal.ouvintes.map((o) => `${o.filtro.table}:${o.filtro.event}`).sort();
    expect(assinados).toEqual([
      'whatsapp_conversa:INSERT', 'whatsapp_conversa:UPDATE',
      'whatsapp_mensagem:INSERT', 'whatsapp_mensagem:UPDATE',
      'whatsapp_numero:INSERT', 'whatsapp_numero:UPDATE',
    ]);
    canal.ouvintes.forEach((o) => {
      expect(o.filtro.schema).toBe('public');
      expect(o.filtro.filter).toBe('empresa_id=eq.emp-1');
    });
  });

  it('desligado, ou sem buffet, não assina nada', () => {
    const { wrapper } = cliente();
    renderHook(() => useConversasAoVivo('emp-1', false), { wrapper });
    renderHook(() => useConversasAoVivo(null, true), { wrapper });
    expect(rt.channel).not.toHaveBeenCalled();
  });

  it('mensagem nova busca só as mensagens daquela conversa, depois da rajada', () => {
    const { wrapper, invalidar } = cliente();
    renderHook(() => useConversasAoVivo('emp-1', true), { wrapper });
    const canal = rt.canais[0];
    avisar(canal, 'whatsapp_mensagem', 'INSERT', { conversa_id: 'c-1' });
    avisar(canal, 'whatsapp_mensagem', 'INSERT', { conversa_id: 'c-1' });
    expect(invalidar).not.toHaveBeenCalled();
    vi.advanceTimersByTime(ESPERA_RAJADA_MS + 10);
    // Duas mensagens da mesma conversa: uma busca só.
    expect(chaves(invalidar)).toEqual([chavesConversas.mensagens('emp-1', 'c-1')]);
  });

  it('conversa mudada busca as listas e a própria conversa; número mudado, o número', () => {
    const { qc, wrapper, invalidar } = cliente();
    qc.setQueryData(chavesConversas.numero('emp-1'), NUMERO);
    renderHook(() => useConversasAoVivo('emp-1', true), { wrapper });
    const canal = rt.canais[0];
    avisar(canal, 'whatsapp_conversa', 'UPDATE', { id: 'c-2' });
    // Só o status mudou (o mesmo telefone): a lista não precisa do número de novo.
    avisar(canal, 'whatsapp_numero', 'UPDATE', { id: 'num-1', telefone: NUMERO.telefone, status: 'conectado' });
    vi.advanceTimersByTime(ESPERA_RAJADA_MS + 10);
    expect(chaves(invalidar)).toEqual(expect.arrayContaining([
      chavesConversas.listas('emp-1'),
      chavesConversas.numero('emp-1'),
      chavesConversas.conversa('emp-1', 'c-2'),
    ]));
    expect(chaves(invalidar)).toHaveLength(3);
  });

  it('troca de número (outro telefone no aviso): busca o número, a lista e os números do buffet', () => {
    const { qc, wrapper, invalidar } = cliente();
    qc.setQueryData(chavesConversas.numero('emp-1'), NUMERO);
    renderHook(() => useConversasAoVivo('emp-1', true), { wrapper });
    avisar(rt.canais[0], 'whatsapp_numero', 'UPDATE', { id: 'num-1', telefone: '5521988887777', status: 'conectado' });
    vi.advanceTimersByTime(ESPERA_RAJADA_MS + 10);
    expect(chaves(invalidar)).toEqual(expect.arrayContaining([
      chavesConversas.numero('emp-1'),
      chavesConversas.listas('emp-1'),
      chavesConversas.numeros('emp-1'),
    ]));
    expect(chaves(invalidar)).toHaveLength(3);
  });

  it('a reconexão busca tudo do buffet; a primeira conexão não', () => {
    const { wrapper, invalidar } = cliente();
    renderHook(() => useConversasAoVivo('emp-1', true), { wrapper });
    const canal = rt.canais[0];
    canal.aoStatus('SUBSCRIBED');
    vi.advanceTimersByTime(ESPERA_RAJADA_MS + 10);
    expect(invalidar).not.toHaveBeenCalled();
    canal.aoStatus('CHANNEL_ERROR');
    canal.aoStatus('SUBSCRIBED');
    vi.advanceTimersByTime(ESPERA_RAJADA_MS + 10);
    expect(chaves(invalidar)).toEqual([chavesConversas.doBuffet('emp-1')]);
  });

  it('voltar para a aba busca tudo do buffet', () => {
    const { wrapper, invalidar } = cliente();
    renderHook(() => useConversasAoVivo('emp-1', true), { wrapper });
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' });
    document.dispatchEvent(new Event('visibilitychange'));
    vi.advanceTimersByTime(ESPERA_RAJADA_MS + 10);
    expect(chaves(invalidar)).toEqual([chavesConversas.doBuffet('emp-1')]);
  });

  it('sair da tela solta o canal e esquece o aviso pendente', () => {
    const { wrapper, invalidar } = cliente();
    const { unmount } = renderHook(() => useConversasAoVivo('emp-1', true), { wrapper });
    avisar(rt.canais[0], 'whatsapp_mensagem', 'INSERT', { conversa_id: 'c-1' });
    unmount();
    vi.advanceTimersByTime(ESPERA_RAJADA_MS + 10);
    expect(rt.removeChannel).toHaveBeenCalledTimes(1);
    expect(invalidar).not.toHaveBeenCalled();
  });
});

describe('a foto do contato (AvatarDoContato)', () => {
  const FOTO = 'https://pps.whatsapp.net/v/t61/foto.jpg?oh=x&oe=6A000000';
  const amanha = new Date(Date.now() + 86_400_000).toISOString();
  const ontem = new Date(Date.now() - 86_400_000).toISOString();

  it('com foto: o endereço do WhatsApp, sem referrer e só quando a linha aparece', () => {
    const { container } = render(
      <AvatarDoContato conversa={{ nome_contato: 'Ana Souza', telefone: '5511987650001', foto_url: FOTO, foto_expira_em: amanha }} />,
    );
    const img = container.querySelector('img') as HTMLImageElement;
    expect(img).toHaveAttribute('src', FOTO);
    expect(img).toHaveAttribute('referrerpolicy', 'no-referrer');
    expect(img).toHaveAttribute('loading', 'lazy');
    expect(screen.queryByText('AS')).toBeNull();
  });

  it('sem foto: as iniciais do nome; sem nome, os dois últimos dígitos', () => {
    const { container, unmount } = render(
      <AvatarDoContato conversa={{ nome_contato: 'Ana Souza', telefone: '5511987650001', foto_url: null, foto_expira_em: null }} />,
    );
    expect(container.querySelector('img')).toBeNull();
    expect(screen.getByText('AS')).toBeInTheDocument();
    unmount();
    render(<AvatarDoContato conversa={{ nome_contato: null, telefone: '5511987650001', foto_url: null, foto_expira_em: null }} />);
    expect(screen.getByText('01')).toBeInTheDocument();
  });

  it('foto vencida nem é pedida ao navegador: fica o círculo', () => {
    const { container } = render(
      <AvatarDoContato conversa={{ nome_contato: 'Bruno', telefone: null, foto_url: FOTO, foto_expira_em: ontem }} />,
    );
    expect(container.querySelector('img')).toBeNull();
    expect(screen.getByText('B')).toBeInTheDocument();
  });

  it('a foto que não carrega volta para as iniciais e avisa uma vez', () => {
    const onFotoFalhou = vi.fn();
    const { container } = render(
      <AvatarDoContato
        conversa={{ nome_contato: 'Ana Souza', telefone: null, foto_url: FOTO, foto_expira_em: amanha }}
        onFotoFalhou={onFotoFalhou}
      />,
    );
    fireEvent.error(container.querySelector('img') as HTMLImageElement);
    expect(container.querySelector('img')).toBeNull();
    expect(screen.getByText('AS')).toBeInTheDocument();
    expect(onFotoFalhou).toHaveBeenCalledTimes(1);
  });

  it('na lista: a linha leva a foto, e a que falha avisa a página com o id da conversa', () => {
    const onFotoFalhou = vi.fn();
    const comFoto = CONVERSAS.map((c) => (c.id === 'ana'
      ? { ...c, foto_url: FOTO, foto_expira_em: amanha, foto_buscada_em: em(30, 9) }
      : c));
    montar({ conversas: comFoto, onFotoFalhou });
    const img = linha('Ana Souza').querySelector('img') as HTMLImageElement;
    expect(img).toHaveAttribute('src', FOTO);
    // As outras ficam com as iniciais (Bruno) ou os dígitos (sem nome).
    expect(within(linha('Bruno')).getByText('B')).toBeInTheDocument();
    expect(within(linha('(11) 98765-4321')).getByText('21')).toBeInTheDocument();
    fireEvent.error(img);
    expect(onFotoFalhou).toHaveBeenCalledWith('ana');
  });
});

describe('ListaDeConversas: o filtro de número', () => {
  const NUMEROS: NumeroDoBuffet[] = [
    { telefone: '551133334444', atual: true, conversas: 3, ultima_mensagem_em: em(30, 14) },
    { telefone: '552122223333', atual: false, conversas: 80, ultima_mensagem_em: em(29, 10) },
  ];
  const abrir = () => fireEvent.keyDown(screen.getByTitle('Escolher o número do buffet'), { key: 'Enter' });

  it('com um número só, não há filtro de número', () => {
    montar({ filtroDeNumero: filtroDeNumero(NUMEROS.slice(0, 1), NUMERO.telefone) });
    expect(screen.queryByTitle('Escolher o número do buffet')).toBeNull();
    expect(screen.queryByText(/Número atual/)).toBeNull();
  });

  it('com mais de um, o padrão é o número atual e os anteriores ficam no menu', () => {
    const onNumero = vi.fn();
    montar({ filtroDeNumero: filtroDeNumero(NUMEROS, NUMERO.telefone), onNumero });
    expect(screen.getByTitle('Escolher o número do buffet')).toHaveTextContent('Número atual · (11) 3333-4444');
    abrir();
    fireEvent.click(screen.getByRole('menuitemcheckbox', { name: '(21) 2222-3333 · anterior' }));
    expect(onNumero).toHaveBeenLastCalledWith('552122223333');
  });

  it('o anterior escolhido aparece no botão e "Número atual" volta para o padrão', () => {
    const onNumero = vi.fn();
    montar({ filtroDeNumero: filtroDeNumero(NUMEROS, NUMERO.telefone), telefoneEscolhido: '552122223333', onNumero });
    expect(screen.getByTitle('Escolher o número do buffet')).toHaveTextContent('(21) 2222-3333 · anterior');
    abrir();
    fireEvent.click(screen.getByRole('menuitemcheckbox', { name: 'Número atual · (11) 3333-4444' }));
    expect(onNumero).toHaveBeenLastCalledWith(null);
  });
});

describe('as contas da rodada 2', () => {
  const agora = Date.parse('2026-10-01T12:00:00Z');

  it('iniciais: primeira e última palavra com letra, ou os dois últimos dígitos', () => {
    expect(iniciaisDoContato('Ana Souza', '5511987650001')).toBe('AS');
    expect(iniciaisDoContato('ana maria de souza', null)).toBe('AS');
    expect(iniciaisDoContato('Bruno', null)).toBe('B');
    expect(iniciaisDoContato('🎉 Festa da Júlia', null)).toBe('FJ');
    expect(iniciaisDoContato('  ', '5511987650001')).toBe('01');
    expect(iniciaisDoContato('123', '5511987650042')).toBe('42');
    expect(iniciaisDoContato(null, null)).toBeNull();
  });

  it('foto válida: tem endereço e não venceu', () => {
    expect(fotoValida({ foto_url: 'x', foto_expira_em: '2026-10-02T00:00:00Z' }, agora)).toBe(true);
    expect(fotoValida({ foto_url: 'x', foto_expira_em: '2026-09-30T00:00:00Z' }, agora)).toBe(false);
    expect(fotoValida({ foto_url: 'x', foto_expira_em: null }, agora)).toBe(true);
    expect(fotoValida({ foto_url: null, foto_expira_em: '2026-10-02T00:00:00Z' }, agora)).toBe(false);
  });

  it('precisa de foto: sem foto que valha e sem busca nas últimas 24 horas; sem a coluna, nunca', () => {
    const base = { foto_url: null, foto_expira_em: null };
    expect(precisaDeFoto({ ...base, foto_buscada_em: null }, agora)).toBe(true);
    expect(precisaDeFoto({ ...base, foto_buscada_em: '2026-10-01T02:00:00Z' }, agora)).toBe(false);
    expect(precisaDeFoto({ ...base, foto_buscada_em: '2026-09-30T10:00:00Z' }, agora)).toBe(true);
    // Foto vencida e buscada há dois dias: busca de novo.
    expect(precisaDeFoto({ foto_url: 'x', foto_expira_em: '2026-09-30T00:00:00Z', foto_buscada_em: '2026-09-29T00:00:00Z' }, agora)).toBe(true);
    expect(precisaDeFoto({ foto_url: 'x', foto_expira_em: '2026-10-05T00:00:00Z', foto_buscada_em: null }, agora)).toBe(false);
    // Banco antes da migração: a coluna não veio.
    expect(precisaDeFoto({ foto_url: undefined, foto_expira_em: undefined, foto_buscada_em: undefined }, agora)).toBe(false);
  });

  it('o filtro de número só existe com um anterior; a lista fica no atual se o escolhido sumir', () => {
    const atual: NumeroDoBuffet = { telefone: '551133334444', atual: true, conversas: 1, ultima_mensagem_em: null };
    const antigo: NumeroDoBuffet = { telefone: '552122223333', atual: false, conversas: 5, ultima_mensagem_em: null };
    expect(filtroDeNumero([atual], '551133334444')).toBeNull();
    expect(filtroDeNumero([], '551133334444')).toBeNull();
    expect(filtroDeNumero(null, '551133334444')).toBeNull();
    const f = filtroDeNumero([atual, antigo], '551133334444');
    expect(f).toEqual({
      atual: '551133334444',
      rotuloAtual: 'Número atual · (11) 3333-4444',
      anteriores: [{ value: '552122223333', label: '(21) 2222-3333 · anterior' }],
    });
    expect(telefoneDaLista(f, '552122223333', '551133334444')).toBe('552122223333');
    expect(telefoneDaLista(f, null, '551133334444')).toBe('551133334444');
    expect(telefoneDaLista(f, '559999999999', '551133334444')).toBe('551133334444');
    // Logo depois da troca a lista dos números ainda é a velha (o anterior
    // marcado como atual): quem manda é o número conectado agora.
    const velha = filtroDeNumero([{ ...antigo, atual: true }], '551133334444');
    expect(velha?.atual).toBe('551133334444');
    expect(velha?.anteriores.map((o) => o.value)).toEqual(['552122223333']);
    // Um número só: a lista é a do atual.
    expect(telefoneDaLista(null, '552122223333', '551133334444')).toBe('551133334444');
    expect(telefoneDaLista(null, null, null)).toBeNull();
  });

  it('conversa do número anterior: tem o número do buffet e ele não é o atual', () => {
    expect(doNumeroAnterior({ telefone_do_buffet: '552122223333' }, '551133334444')).toBe(true);
    expect(doNumeroAnterior({ telefone_do_buffet: '551133334444' }, '551133334444')).toBe(false);
    expect(doNumeroAnterior({ telefone_do_buffet: undefined }, '551133334444')).toBe(false);
    expect(doNumeroAnterior({ telefone_do_buffet: '552122223333' }, null)).toBe(false);
  });

  it('o status antigo da trava aparece como desconectado', () => {
    expect(statusNaTela('numero_diferente')).toBe('desconectado');
    expect(statusNaTela('conectado')).toBe('conectado');
    expect(statusNaTela(undefined)).toBe('nao_conectado');
  });
});

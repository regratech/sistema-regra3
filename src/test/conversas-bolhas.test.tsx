// As bolhas da conversa aberta (marco 1 da central, o espelho do WhatsApp).
//
// O que este teste guarda:
//   1. o lado e o rótulo de cada autor: cliente à esquerda sem rótulo; à
//      direita "Pelo celular", o nome de quem respondeu pelo Regra+ (ou
//      "Equipe"), "Robô"; o aviso do sistema no meio;
//   2. mensagem apagada (o texto fica riscado embaixo), editada, reações,
//      citação e os tiques de envio;
//   3. arquivo: grande demais e vídeo pedem o celular; áudio toca pela URL
//      assinada; documento abre no toque;
//   4. a conversa aberta: separador de dia, "Carregar mensagens anteriores",
//      a faixa "Responda pelo celular por enquanto", "Ver cliente" e a marca
//      de lida ao abrir;
//   5. rodada 2: a edição que chegou sem o texto novo ("Editada no celular"),
//      a foto do contato no cabeçalho e o aviso da conversa do número
//      anterior.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { ReactNode } from 'react';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation, useNavigationType } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const nuvem = vi.hoisted(() => ({
  createSignedUrl: vi.fn(async (caminho: string, _s: number) => ({ data: { signedUrl: `https://assinada/${caminho}` }, error: null })),
}));
vi.mock('@/integrations/supabase/client', () => ({
  supabase: { storage: { from: () => ({ createSignedUrl: nuvem.createSignedUrl }) } },
  db: () => ({}),
  cal: () => ({}),
}));
const aba = vi.hoisted(() => ({ abrirEmNovaAba: vi.fn(async (_obter: () => Promise<string>) => undefined) }));
vi.mock('@/lib/abrir-arquivo', () => ({ AbaBloqueada: class extends Error {}, abrirEmNovaAba: aba.abrirEmNovaAba }));

// A conversa aberta lê do banco pelo módulo: aqui ele devolve o que o teste manda.
const banco = vi.hoisted(() => ({
  conversa: null as unknown,
  paginas: [] as unknown[][],
  marcarLida: vi.fn(async (_id: string) => undefined),
  listarMensagens: vi.fn(),
}));
vi.mock('@/lib/conversas', async (importOriginal) => {
  const real = await importOriginal<typeof import('@/lib/conversas')>();
  return {
    ...real,
    buscarConversa: vi.fn(async () => banco.conversa),
    listarMensagens: banco.listarMensagens,
    marcarLida: banco.marcarLida,
    nomesDaEquipe: vi.fn(async () => ({ 'u-patricia': 'Patrícia Nogueira' })),
  };
});

import Bolha from '@/components/conversas/Bolha';
import ConversaAberta from '@/components/conversas/ConversaAberta';
import { LIMITE_MENSAGENS, buscarConversa, rotuloDoDia, type Conversa, type Mensagem } from '@/lib/conversas';

const em = (dia: number, hora: number, min = 0) => new Date(2026, 8, dia, hora, min).toISOString();

let seq = 0;
function msg(p: Partial<Mensagem> = {}): Mensagem {
  seq += 1;
  return {
    id: `m-${seq}`, conversa_id: 'c-1', wa_id: `WA${seq}`, de_mim: false, autor: 'cliente',
    autor_usuario_id: null, tipo: 'texto', texto: `Mensagem ${seq}`, midia: null, midia_status: null,
    responde_a: null, reacoes: {}, editada_em: null, apagada_em: null, status_envio: null,
    enviada_em: em(30, 10, 0),
    ...p,
  };
}

function comCache(children: ReactNode) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return <QueryClientProvider client={qc}><MemoryRouter>{children}</MemoryRouter></QueryClientProvider>;
}

const bolha = (m: Mensagem, extra: Partial<Parameters<typeof Bolha>[0]> = {}) => {
  const r = render(comCache(<Bolha mensagem={m} {...extra} />));
  return r.container.querySelector('[data-autor]') as HTMLElement;
};

describe('Bolha: quem escreveu', () => {
  it('cliente à esquerda, sem rótulo', () => {
    const el = bolha(msg({ texto: 'Oi, tudo bem?' }));
    expect(el).toHaveAttribute('data-autor', 'cliente');
    expect(el.className).toContain('justify-start');
    expect(screen.getByText('Oi, tudo bem?')).toBeInTheDocument();
    expect(screen.queryByText('Pelo celular')).toBeNull();
  });

  it('equipe pelo celular à direita, com "Pelo celular"', () => {
    const el = bolha(msg({ autor: 'equipe_celular', de_mim: true, texto: 'Temos sim!' }));
    expect(el.className).toContain('justify-end');
    expect(within(el).getByText('Pelo celular')).toBeInTheDocument();
  });

  it('equipe pelo Regra+ com o nome de quem respondeu; sem o nome, "Equipe"', () => {
    const m = msg({ autor: 'equipe_painel', de_mim: true, autor_usuario_id: 'u-1' });
    const el = bolha(m, { nomeDe: (id) => (id === 'u-1' ? 'Patrícia Nogueira' : null) });
    expect(el.className).toContain('justify-end');
    expect(within(el).getByText('Patrícia Nogueira')).toBeInTheDocument();

    const semNome = bolha(msg({ autor: 'equipe_painel', de_mim: true, autor_usuario_id: 'u-2' }), { nomeDe: () => null });
    expect(within(semNome).getByText('Equipe')).toBeInTheDocument();
  });

  it('robô à direita, com "Robô"', () => {
    const el = bolha(msg({ autor: 'robo', de_mim: true }));
    expect(el.className).toContain('justify-end');
    expect(within(el).getByText('Robô')).toBeInTheDocument();
  });

  it('aviso do sistema fica no meio, sem bolha', () => {
    const el = bolha(msg({ autor: 'sistema', texto: 'WhatsApp conectado' }));
    expect(el).toHaveAttribute('data-autor', 'sistema');
    expect(el.className).toContain('justify-center');
    expect(screen.getByText('WhatsApp conectado')).toBeInTheDocument();
  });
});

describe('Bolha: o que aconteceu com a mensagem', () => {
  it('apagada: "Mensagem apagada" e o texto riscado embaixo', () => {
    const el = bolha(msg({ texto: 'Quero cancelar', apagada_em: em(30, 11) }));
    expect(within(el).getByText('Mensagem apagada')).toBeInTheDocument();
    const riscado = within(el).getByText('Quero cancelar');
    expect(riscado.className).toContain('line-through');
  });

  it('editada: "Editada" ao lado da hora, com o texto de antes guardado', () => {
    const el = bolha(msg({
      texto: 'Para 120 pessoas', texto_original: 'Para 100 pessoas', editada_em: em(30, 10, 5), enviada_em: em(30, 10, 2),
    }));
    expect(within(el).getByText('Editada ·')).toHaveAttribute('title', 'Antes da edição: Para 100 pessoas');
    expect(within(el).getByText('10:02')).toBeInTheDocument();
  });

  it('reações pequenas embaixo, do cliente e da equipe', () => {
    const el = bolha(msg({ autor: 'equipe_celular', de_mim: true, reacoes: { cliente: '👍', equipe: '❤️' } }));
    const reacoes = within(el).getByLabelText('Reações');
    expect(within(reacoes).getByTitle('Reação do cliente')).toHaveTextContent('👍');
    expect(within(reacoes).getByTitle('Reação da equipe')).toHaveTextContent('❤️');
  });

  it('sem reação, nada embaixo (emoji vazio é reação removida)', () => {
    const el = bolha(msg({ reacoes: { cliente: '' } }));
    expect(within(el).queryByLabelText('Reações')).toBeNull();
  });

  it('a citação mostra o trecho da mensagem respondida', () => {
    const citada = msg({ texto: 'Qual o valor por pessoa?' });
    bolha(msg({ autor: 'equipe_celular', de_mim: true, texto: 'R$ 150', responde_a: citada.wa_id }), { citada });
    expect(screen.getByText('Qual o valor por pessoa?')).toBeInTheDocument();
  });

  it('tiques só nas que saíram do número', () => {
    const lida = bolha(msg({ autor: 'equipe_celular', de_mim: true, status_envio: 'lida' }));
    expect(within(lida).getByLabelText('Lida').className).toContain('text-petrol');
    const erro = bolha(msg({ autor: 'equipe_celular', de_mim: true, status_envio: 'erro' }));
    expect(within(erro).getByLabelText('Não enviada').className).toContain('text-destructive');
    const doCliente = bolha(msg({ status_envio: 'lida' }));
    expect(within(doCliente).queryByLabelText('Lida')).toBeNull();
  });
});

describe('Bolha: arquivos', () => {
  beforeEach(() => { nuvem.createSignedUrl.mockClear(); aba.abrirEmNovaAba.mockClear(); });

  it('arquivo grande: "Arquivo grande, veja no celular", sem pedir URL', () => {
    const el = bolha(msg({
      tipo: 'documento', texto: null, midia_status: 'grande_demais',
      midia: { mimetype: 'application/pdf', nome_arquivo: 'contrato.pdf', tamanho: 9_000_000 },
    }));
    expect(within(el).getByText('Arquivo grande, veja no celular')).toBeInTheDocument();
    expect(nuvem.createSignedUrl).not.toHaveBeenCalled();
  });

  it('vídeo não desce: veja no celular', () => {
    const el = bolha(msg({ tipo: 'video', texto: null, midia_status: 'nao_baixa', midia: { mimetype: 'video/mp4' } }));
    expect(within(el).getByText('Vídeo: veja no celular')).toBeInTheDocument();
  });

  it('download que falhou avisa em vez de mostrar um player quebrado', () => {
    const el = bolha(msg({ tipo: 'audio', texto: null, midia_status: 'falhou', midia: { mimetype: 'audio/ogg' } }));
    expect(within(el).getByText('Não foi possível baixar o arquivo. Veja no celular')).toBeInTheDocument();
  });

  it('áudio baixado toca pela URL assinada', async () => {
    const el = bolha(msg({
      tipo: 'audio', texto: null, midia_status: 'baixada',
      midia: { mimetype: 'audio/ogg', segundos: 12, caminho: 'emp-1/c-1/WA1.ogg' },
    }));
    await waitFor(() => expect(el.querySelector('audio')).not.toBeNull());
    expect(el.querySelector('audio')).toHaveAttribute('src', 'https://assinada/emp-1/c-1/WA1.ogg');
    expect(nuvem.createSignedUrl).toHaveBeenCalledWith('emp-1/c-1/WA1.ogg', 300);
  });

  it('documento baixado abre no toque, com o nome e o tamanho', () => {
    const el = bolha(msg({
      tipo: 'documento', texto: 'Segue o cardápio', midia_status: 'baixada',
      midia: { mimetype: 'application/pdf', nome_arquivo: 'cardapio.pdf', tamanho: 250_000, caminho: 'emp-1/c-1/WA2.pdf' },
    }));
    expect(within(el).getByText('Segue o cardápio')).toBeInTheDocument();
    expect(within(el).getByText('244 KB')).toBeInTheDocument();
    fireEvent.click(within(el).getByRole('button', { name: /cardapio\.pdf/ }));
    expect(aba.abrirEmNovaAba).toHaveBeenCalledTimes(1);
  });
});

describe('ConversaAberta', () => {
  const CONVERSA: Conversa = {
    id: 'c-1', empresa_id: 'emp-1', numero_id: 'num-1', jid: '5511987650001@s.whatsapp.net',
    telefone: '5511987650001', lid: null, nome_contato: 'Ana Souza', cliente_id: 'cli-ana', lead_id: null,
    estado: 'equipe', assumida_por: null, assumida_em: null, ultima_mensagem_em: em(30, 10),
    ultima_mensagem_previa: 'Oi', ultima_do_cliente_em: em(30, 10), ultima_da_equipe_em: null,
    existia_antes: false, ignorada: false, criado_em: em(1, 10),
  };

  beforeEach(() => {
    banco.conversa = CONVERSA;
    banco.marcarLida.mockClear();
    banco.listarMensagens.mockReset();
    banco.listarMensagens.mockImplementation(async () => [
      // Do banco vem da mais nova para a mais antiga.
      msg({ autor: 'equipe_celular', de_mim: true, texto: 'Temos sim', enviada_em: em(30, 10, 5) }),
      msg({ texto: 'Tem data em dezembro?', enviada_em: em(30, 10, 0) }),
      msg({ texto: 'Olá', enviada_em: em(28, 18, 0) }),
    ]);
  });

  const abrir = (podeVerCliente = true) =>
    render(comCache(<ConversaAberta empresa="emp-1" conversaId="c-1" podeVerCliente={podeVerCliente} />));

  it('cabeçalho com nome, telefone e "Ver cliente"; bolhas na ordem de leitura', async () => {
    abrir();
    expect(await screen.findByText('Ana Souza')).toBeInTheDocument();
    expect(screen.getByText('(11) 98765-0001')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Ver cliente' })).toHaveAttribute('href', '/cadastros/clientes/cli-ana');
    const textos = (await screen.findAllByText(/Olá|Tem data em dezembro\?|Temos sim/)).map((e) => e.textContent);
    expect(textos).toEqual(['Olá', 'Tem data em dezembro?', 'Temos sim']);
  });

  it('sem a funcionalidade do cadastro, sem "Ver cliente"', async () => {
    abrir(false);
    await screen.findByText('Ana Souza');
    expect(screen.queryByRole('link', { name: 'Ver cliente' })).toBeNull();
  });

  it('um separador por dia', async () => {
    abrir();
    await screen.findByText('Olá');
    expect(screen.getByText(rotuloDoDia(em(28, 18)))).toBeInTheDocument();
    expect(screen.getByText(rotuloDoDia(em(30, 10)))).toBeInTheDocument();
  });

  it('abrir marca como lida', async () => {
    abrir();
    await screen.findByText('Olá');
    await waitFor(() => expect(banco.marcarLida).toHaveBeenCalledWith('c-1'));
  });

  it('no lugar do campo de resposta, a faixa do celular', async () => {
    abrir();
    await screen.findByText('Olá');
    expect(screen.getByText('Responda pelo celular por enquanto')).toBeInTheDocument();
    expect(screen.queryByRole('textbox')).toBeNull();
  });

  it('"Carregar mensagens anteriores" busca a página de antes da mais antiga', async () => {
    const cheia = Array.from({ length: LIMITE_MENSAGENS }, (_, i) =>
      msg({ texto: `Antiga ${i}`, enviada_em: new Date(2026, 8, 30, 9, 59 - i).toISOString(), recebida_em: new Date(2026, 8, 30, 10, 0, i).toISOString() }));
    banco.listarMensagens.mockImplementation(async (_id: string, { antesDe }: { antesDe?: string | null }) =>
      (antesDe ? [msg({ texto: 'A primeira de todas', enviada_em: em(20, 8) })] : cheia));
    abrir();
    fireEvent.click(await screen.findByRole('button', { name: 'Carregar mensagens anteriores' }));
    expect(await screen.findByText('A primeira de todas')).toBeInTheDocument();
    // O cursor é a última da página: a hora, a chegada e o id (as do mesmo segundo não caem no vão).
    const ultima = cheia[cheia.length - 1];
    expect(banco.listarMensagens).toHaveBeenLastCalledWith('c-1', {
      antesDe: { em: ultima.enviada_em, recebida: ultima.recebida_em, id: ultima.id },
    });
  });

  it('conversa que não existe (ou é de outro buffet): aviso e volta para a lista', async () => {
    banco.conversa = null;
    abrir();
    expect(await screen.findByText('Conversa não encontrada')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Voltar para a lista' })).toHaveAttribute('href', '/comercial/conversas');
  });

  it('link cortado (id que não é uuid): "Conversa não encontrada", sem texto técnico', async () => {
    vi.mocked(buscarConversa).mockRejectedValueOnce({ code: '22P02', message: 'invalid input syntax for type uuid: "abc"' });
    banco.listarMensagens.mockRejectedValue({ code: '22P02', message: 'invalid input syntax for type uuid: "abc"' });
    abrir();
    expect(await screen.findByText('Conversa não encontrada')).toBeInTheDocument();
    expect(screen.queryByText(/invalid input/)).toBeNull();
  });

  it('a busca de novo que falha mantém as mensagens na tela, com um aviso pequeno', async () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter><ConversaAberta empresa="emp-1" conversaId="c-1" podeVerCliente /></MemoryRouter>
      </QueryClientProvider>,
    );
    await screen.findByText('Olá');
    // O postgrest-js monta o erro de rede assim, sem código.
    banco.listarMensagens.mockRejectedValue({ code: '', message: 'TypeError: Load failed' });
    await act(async () => { await qc.refetchQueries(); });
    expect(await screen.findByText(/Sem conexão com a internet\. Tente de novo\./)).toBeInTheDocument();
    expect(screen.getByText('Olá')).toBeInTheDocument();
    expect(screen.queryByText(/TypeError/)).toBeNull();
  });

  describe('a seta de voltar não empilha outra lista', () => {
    const montarComRotas = (entradas: Array<string | { pathname: string; state: unknown }>) => {
      const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
      const visto: { tipo?: string } = {};
      function Espia() {
        visto.tipo = useNavigationType();
        return null;
      }
      render(
        <QueryClientProvider client={qc}>
          <MemoryRouter initialEntries={entradas} initialIndex={entradas.length - 1}>
            <Espia />
            <Routes>
              <Route path="/comercial/conversas" element={<p>A lista</p>} />
              <Route path="/comercial/conversas/:id" element={<ConversaAberta empresa="emp-1" conversaId="c-1" podeVerCliente />} />
            </Routes>
          </MemoryRouter>
        </QueryClientProvider>,
      );
      return visto;
    };

    it('veio da lista: volta pelo histórico', async () => {
      const visto = montarComRotas(['/comercial/conversas', { pathname: '/comercial/conversas/c-1', state: { daLista: true } }]);
      await screen.findByText('Olá');
      fireEvent.click(screen.getByRole('link', { name: 'Voltar para a lista' }));
      await screen.findByText('A lista');
      expect(visto.tipo).toBe('POP');
    });

    it('abriu pelo link direto: troca a conversa pela lista', async () => {
      const visto = montarComRotas(['/comercial/conversas/c-1']);
      await screen.findByText('Olá');
      fireEvent.click(screen.getByRole('link', { name: 'Voltar para a lista' }));
      await screen.findByText('A lista');
      expect(visto.tipo).toBe('REPLACE');
    });
  });
});

describe('rodada 2: edição sem texto, foto e número anterior', () => {
  it('editada sem o texto novo: fica o texto que havia, com o selo "Editada no celular" e a dica', async () => {
    const el = bolha(msg({ texto: 'Para 100 pessoas', editada_em: em(30, 10, 5), editada_sem_texto: true }));
    expect(within(el).getByText('Para 100 pessoas')).toBeInTheDocument();
    expect(within(el).getByText('Editada no celular')).toBeInTheDocument();
    // O "Editada" de hoje é para a edição que chegou com o texto.
    expect(within(el).queryByText('Editada ·')).toBeNull();
    fireEvent.click(within(el).getByRole('button', { name: 'Sobre esta edição' }));
    expect(await screen.findByText(/O WhatsApp não mandou o texto novo desta edição. Veja no celular/)).toBeInTheDocument();
  });

  it('edição que chegou com o texto continua com o "Editada" de sempre', () => {
    const el = bolha(msg({ texto: 'Para 120 pessoas', texto_original: 'Para 100 pessoas', editada_em: em(30, 10, 5), editada_sem_texto: false }));
    expect(within(el).getByText('Editada ·')).toBeInTheDocument();
    expect(within(el).queryByText('Editada no celular')).toBeNull();
  });

  it('apagada depois: só "Mensagem apagada", sem o selo da edição', () => {
    const el = bolha(msg({ texto: 'Oi', editada_em: em(30, 10, 5), editada_sem_texto: true, apagada_em: em(30, 10, 6) }));
    expect(within(el).getByText('Mensagem apagada')).toBeInTheDocument();
    expect(within(el).queryByText('Editada no celular')).toBeNull();
  });

  const CONVERSA_V2: Conversa = {
    id: 'c-1', empresa_id: 'emp-1', numero_id: 'num-1', jid: '5511987650001@s.whatsapp.net',
    telefone: '5511987650001', lid: null, nome_contato: 'Ana Souza', cliente_id: null, lead_id: null,
    estado: 'equipe', assumida_por: null, assumida_em: null, ultima_mensagem_em: em(30, 10),
    ultima_mensagem_previa: 'Oi', ultima_do_cliente_em: em(30, 10), ultima_da_equipe_em: null,
    existia_antes: false, ignorada: false, criado_em: em(1, 10),
    telefone_do_buffet: '552122223333', foto_url: null, foto_expira_em: null, foto_buscada_em: null,
  };

  beforeEach(() => {
    banco.listarMensagens.mockReset();
    banco.listarMensagens.mockImplementation(async () => [msg({ texto: 'Olá', enviada_em: em(30, 10) })]);
  });

  const abrirV2 = (extra: Partial<Parameters<typeof ConversaAberta>[0]> = {}) =>
    render(comCache(<ConversaAberta empresa="emp-1" conversaId="c-1" podeVerCliente {...extra} />));

  it('conversa de um número que o buffet já trocou: aviso pequeno no cabeçalho', async () => {
    banco.conversa = CONVERSA_V2;
    abrirV2({ telefoneAtual: '551133334444' });
    expect(await screen.findByText('Conversa do número anterior · (21) 2222-3333')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Sobre o número anterior' })).toBeInTheDocument();
  });

  it('conversa do número atual (ou banco antes da migração): sem o aviso', async () => {
    banco.conversa = { ...CONVERSA_V2, telefone_do_buffet: '551133334444' };
    const { unmount } = abrirV2({ telefoneAtual: '551133334444' });
    await screen.findByText('Olá');
    expect(screen.queryByText(/Conversa do número anterior/)).toBeNull();
    unmount();
    const { telefone_do_buffet: _t, ...semColuna } = CONVERSA_V2;
    banco.conversa = semColuna;
    abrirV2({ telefoneAtual: '551133334444' });
    await screen.findByText('Olá');
    expect(screen.queryByText(/Conversa do número anterior/)).toBeNull();
  });

  it('o cabeçalho tem a foto do contato; a que não carrega pede outra à página', async () => {
    const foto = 'https://pps.whatsapp.net/v/t61/ana.jpg';
    banco.conversa = { ...CONVERSA_V2, foto_url: foto, foto_expira_em: new Date(Date.now() + 86_400_000).toISOString() };
    const onFotoFalhou = vi.fn();
    const { container } = abrirV2({ telefoneAtual: '552122223333', onFotoFalhou });
    await screen.findByText('Olá');
    const img = container.querySelector('header img') as HTMLImageElement;
    expect(img).toHaveAttribute('src', foto);
    expect(img).toHaveAttribute('referrerpolicy', 'no-referrer');
    fireEvent.error(img);
    expect(onFotoFalhou).toHaveBeenCalledWith('c-1');
    expect(within(container.querySelector('header') as HTMLElement).getByText('AS')).toBeInTheDocument();
  });

  it('sem foto, as iniciais no cabeçalho', async () => {
    banco.conversa = CONVERSA_V2;
    const { container } = abrirV2();
    await screen.findByText('Olá');
    expect(container.querySelector('header img')).toBeNull();
    expect(within(container.querySelector('header') as HTMLElement).getByText('AS')).toBeInTheDocument();
  });
});

describe('rotuloDoDia', () => {
  const agora = new Date(2026, 8, 30, 16, 0);
  it('hoje, ontem, dia da semana e data por extenso', () => {
    expect(rotuloDoDia(em(30, 8), agora)).toBe('Hoje');
    expect(rotuloDoDia(em(29, 8), agora)).toBe('Ontem');
    expect(rotuloDoDia(em(26, 8), agora)).toBe('Sábado');
    expect(rotuloDoDia(em(25, 8), agora)).toBe('Sexta-feira');
    expect(rotuloDoDia(em(12, 8), agora)).toBe('12 de setembro');
    expect(rotuloDoDia(new Date(2025, 11, 20).toISOString(), agora)).toBe('20 de dezembro de 2025');
  });
});

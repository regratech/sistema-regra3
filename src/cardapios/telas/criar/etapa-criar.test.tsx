import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { screen, waitFor, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { describe, expect, it } from 'vitest';
import { ALMOCO_TIPO_2, cardapioDeTeste } from '@/cardapios/testes/catalogo-gravado';
import { abrirEditor } from '../testes-apoio/editor-apoio';
import { prepararApi } from '../testes-apoio/telas-apoio';
import { prepararImagens } from '@/cardapios/dados/api'; // MUDANÇA NO REGRA+
import { useLojaCardapio } from '../cardapio/loja';
import { EtapaCriar } from './etapa-criar';

function comApi(telas: ReactNode) {
  const cliente = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return <QueryClientProvider client={cliente}>{telas}</QueryClientProvider>;
}

describe('passo 1 — como começar', () => {
  it('"Criar do zero" é o cartão com o "+" grande, diferente dos cartões dos serviços', async () => {
    prepararApi();
    const { usuario, cardapioAtual } = abrirEditor(cardapioDeTeste([]), comApi(<EtapaCriar />));

    const doZero = screen.getByRole('button', { name: 'Criar do zero' });
    expect(doZero).toHaveAttribute('data-mais', 'true');
    expect(doZero.querySelector('svg')).not.toBeNull();
    expect(doZero.closest('[data-cartao]')).toHaveAttribute('data-cartao', 'mais');
    expect(screen.getByRole('button', { name: 'Almoço/Jantar' }).closest('[data-cartao]')).toHaveAttribute('data-cartao', 'escolha');
    expect(doZero.parentElement).toHaveTextContent('Você escolhe as partes');

    await usuario.click(doZero);
    expect(doZero).toHaveAttribute('aria-pressed', 'true');
    expect(cardapioAtual()?.servicoId).toBeNull();
  });
});

/*
 * A tela de escolher o serviço da base (Criar) deixou de ser um passo no fluxo de 30/09/2026 (o modelo vem primeiro);
 * o componente continua, e a troca de serviço com itens continua a pedir confirmação.
 */
describe('passo Criar (fora do fluxo de 30/09/2026) — trocar de serviço', () => {
  it('trocar de serviço com itens pede confirmação e avisa o que saiu', async () => {
    prepararApi();
    const { usuario, cardapioAtual } = abrirEditor(cardapioDeTeste([...ALMOCO_TIPO_2, { tipo: 'adicionarItem', secaoId: 'id-1', produtoId: 'aj-141' }]), comApi(<EtapaCriar />));

    await usuario.click(screen.getByRole('button', { name: 'Coffee break / Welcome coffee' }));
    const dialogo = screen.getByRole('dialog', { name: 'Trocar para Coffee break / Welcome coffee?' });
    expect(dialogo).toHaveTextContent('As partes montadas (1 item) saem do cardápio. Se mudar de ideia, desfaça com Ctrl+Z.');
    expect(dialogo).not.toHaveTextContent('use Desfazer');
    await usuario.click(within(dialogo).getByRole('button', { name: 'Cancelar' }));
    expect(screen.getByRole('button', { name: 'Almoço/Jantar' })).toHaveAttribute('aria-pressed', 'true');
    expect(cardapioAtual()?.secoes).toHaveLength(6);

    await usuario.click(screen.getByRole('button', { name: 'Coffee break / Welcome coffee' }));
    await usuario.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Trocar' }));
    expect(screen.getByRole('button', { name: 'Coffee break / Welcome coffee' })).toHaveAttribute('aria-pressed', 'true');
    expect(cardapioAtual()).toMatchObject({ servicoId: 'coffee-break', tipoId: null, secoes: [] });
    // O aviso vai para a mensagem do editor (a moldura dos passos mostra)
    expect(useLojaCardapio.getState().mensagem).toEqual({ tipo: 'aviso', texto: 'As partes do cardápio anterior foram retiradas' });
  });
});

describe('passo 1 — informações básicas', () => {
  it('o cardápio pronto não pede o número de convidados; a proposta de um cliente pede', async () => {
    prepararApi();
    const base = cardapioDeTeste([]);
    expect(base.uso).toBe('base');
    const pronto = abrirEditor(base, comApi(<EtapaCriar />));
    // MUDANÇA NO REGRA+: o texto de apoio virou uma InfoDica no lugar do parágrafo (convenção do Regra+); abre-se o "i"
    await pronto.usuario.click(screen.getByRole('button', { name: 'Sobre Criar cardápio' }));
    expect(await screen.findByText('Dê um nome e escolha como começar.')).toBeInTheDocument();
    await pronto.usuario.keyboard('{Escape}');
    expect(screen.getByRole('textbox', { name: 'Nome do cardápio' })).toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: 'Convidados' })).not.toBeInTheDocument();
    expect(screen.queryByText(/^Convidados/)).not.toBeInTheDocument();
    pronto.unmount();

    abrirEditor({ ...base, uso: 'cliente', baseId: 'festa', baseNome: 'Festa de 15 anos' }, comApi(<EtapaCriar />));
    expect(screen.getByRole('textbox', { name: 'Convidados' })).toBeInTheDocument();
    // Na proposta o número é obrigatório: o rótulo diz isso com o asterisco
    expect(screen.getByRole('textbox', { name: 'Convidados' }).closest('label')).toHaveTextContent(/^Número de convidados \*$/);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.queryByText('Convidados (para simular)')).not.toBeInTheDocument();
  });
});

describe('passo 1 — Buffet deste cardápio', () => {
  it('o telefone só aceita números e ganha o formato sozinho', async () => {
    prepararApi();
    const { usuario, cardapioAtual } = abrirEditor(cardapioDeTeste([]), comApi(<EtapaCriar />));
    const telefone = within(screen.getByRole('region', { name: 'Buffet deste cardápio' })).getByRole('textbox', { name: 'Telefone' });
    expect(telefone).toHaveAttribute('placeholder', '(11) 99999-9999');
    expect(telefone).toHaveAttribute('inputmode', 'tel');

    await usuario.type(telefone, '11abc987654321999');
    expect(telefone).toHaveValue('(11) 98765-4321');
    await usuario.tab();
    expect(cardapioAtual()?.proposta.textos['buffet.telefone']).toBe('(11) 98765-4321');

    // Só letras: nada fica no campo
    await usuario.clear(telefone);
    await usuario.type(telefone, 'abc');
    expect(telefone).toHaveValue('');
  });


  it('começa em branco e grava nome e contatos só neste cardápio', async () => {
    prepararApi();
    const { usuario, cardapioAtual } = abrirEditor(cardapioDeTeste([]), comApi(<EtapaCriar />));

    const grupo = screen.getByRole('region', { name: 'Buffet deste cardápio' });
    const nome = within(grupo).getByRole('textbox', { name: 'Nome do buffet ou chef' });
    expect(nome).toHaveValue('');
    expect(nome).toHaveAttribute('placeholder', 'Nome do buffet/chef');
    expect(within(grupo).getByLabelText('Enviar logo: Logo')).toBeInTheDocument();
    // A cidade da data da carta é a do evento: fica no passo 6, com os dados do evento (decisão da dona, 21/09/2026)
    expect(within(grupo).queryByRole('textbox', { name: 'Cidade' })).not.toBeInTheDocument();

    await usuario.type(nome, 'Buffet da Ana{Enter}');
    await usuario.type(within(grupo).getByRole('textbox', { name: 'Instagram' }), '@buffetdaana{Enter}');
    await usuario.type(within(grupo).getByRole('textbox', { name: 'Telefone' }), '(19) 3333-4444{Enter}');

    expect(cardapioAtual()?.proposta.textos).toEqual({
      'buffet.nome': 'Buffet da Ana',
      'buffet.instagram': '@buffetdaana',
      'buffet.telefone': '(19) 3333-4444',
    });
  });

  it('a logo enviada no passo 1 fica neste cardápio', async () => {
    const api = prepararApi();
    // O envio de arquivo não passa pela API em memória dos testes: aqui o servidor só responde o nome guardado.
    // MUDANÇA NO REGRA+: o servidor em memória (`interceptar`) no lugar do `fetch` trocado; e, como no Regra+ a url da foto
    // vem de `prepararImagens`, a resposta já a deixa pronta.
    const guardada = '00000000-0000-4000-8000-000000000009.png';
    api.interceptar(async (caminho, opcoes) => {
      if (caminho !== '/api/uploads' || opcoes.method !== 'POST') return undefined;
      await prepararImagens([guardada]);
      return Response.json({ arquivo: guardada, url: `/api/uploads/${guardada}` }, { status: 201 });
    });
    const { usuario, cardapioAtual } = abrirEditor(cardapioDeTeste([]), comApi(<EtapaCriar />));

    const grupo = screen.getByRole('region', { name: 'Buffet deste cardápio' });
    await usuario.upload(within(grupo).getByLabelText('Enviar logo: Logo'), new File(['png'], 'logo.png', { type: 'image/png' }));
    await waitFor(() => expect(cardapioAtual()?.proposta.fotos.logo).toBe(guardada));
    expect(within(grupo).getByRole('img', { name: 'Logo' })).toHaveAttribute('src', `/api/uploads/${guardada}`);
  });

  it('mostra a logo deste cardápio e deixa remover', async () => {
    prepararApi();
    const logo = '00000000-0000-4000-8000-000000000001.png';
    await prepararImagens([logo]); // MUDANÇA NO REGRA+: a url da foto vem de `prepararImagens`
    const { usuario, cardapioAtual } = abrirEditor(
      cardapioDeTeste([{ tipo: 'definirFotoProposta', espaco: 'logo', arquivo: logo }]),
      comApi(<EtapaCriar />),
    );

    const grupo = screen.getByRole('region', { name: 'Buffet deste cardápio' });
    expect(within(grupo).getByRole('img', { name: 'Logo' })).toHaveAttribute('src', expect.stringContaining(logo));
    await usuario.click(within(grupo).getByRole('button', { name: 'Remover logo' }));
    expect(cardapioAtual()?.proposta.fotos.logo).toBeUndefined();
    expect(within(grupo).getByLabelText('Enviar logo: Logo')).toBeInTheDocument();
  });
});

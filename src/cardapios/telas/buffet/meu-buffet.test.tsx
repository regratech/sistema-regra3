import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ALMOCO_TIPO_2, cardapioDeTeste } from '@/cardapios/testes/catalogo-gravado';
import { ligarUrls } from '@/cardapios/dados/api'; // MUDANÇA NO REGRA+
import { abrirApp, passoAberto, prepararApi, type ApiDeTeste } from '../testes-apoio/telas-apoio';
import { caminhos } from '../caminhos'; // MUDANÇA NO REGRA+
import { BUFFET_PADRAO } from '@/cardapios/nucleo/buffet';
import { PERFIL_DO_BUFFET_VAZIO, type PerfilDoBuffet } from '@/cardapios/nucleo/meu-buffet';

const gravacoes = (pedidos: string[]) => pedidos.filter((pedido) => pedido === 'PUT /api/buffet').length;

/** Abre a tela "Meu buffet" com o perfil guardado pedido. */
function abrir(perfil: Partial<PerfilDoBuffet> = {}) {
  const api = prepararApi([], undefined, undefined, undefined, undefined, { ...PERFIL_DO_BUFFET_VAZIO, ...perfil });
  return { api, ...abrirApp(caminhos.meuBuffet) };
}

/**
 * O envio de arquivo não passa pela API em memória dos testes: aqui o servidor só responde o nome guardado.
 * Devolve o nome com que o arquivo ficou guardado.
 * MUDANÇA NO REGRA+: o servidor em memória (`interceptar`) no lugar do `fetch` trocado; a url da foto vem de `prepararImagens`
 * (feito pelo envio, em `useEnviarImagem`), não do servidor.
 */
function servidorDeUploads(api: ApiDeTeste): string {
  const guardada = '00000000-0000-4000-8000-000000000009.png';
  api.interceptar((caminho, opcoes) =>
    caminho === '/api/uploads' && opcoes.method === 'POST'
      ? Response.json({ arquivo: guardada, url: `/api/uploads/${guardada}` }, { status: 201 })
      : undefined,
  );
  return guardada;
}

/**
 * No jsdom o `File` é o do jsdom, e o servidor (`instanceof File`) só aceita o do Node: o envio de verdade só roda no teste do
 * servidor (app.test.ts). Aqui o envio responde como o servidor responderia (nome novo, 201) e guarda os bytes no mesmo
 * lugar do servidor em memória (`imagens`), de onde `urlsEmMemoria` tira a url, como no repositório de imagens dele.
 */
function receberEnvioNoServidorEmMemoria(api: ApiDeTeste) {
  api.interceptar(async (caminho, opcoes) => {
    if (caminho !== '/api/uploads' || opcoes.method !== 'POST') return undefined;
    const arquivo = (opcoes.body as FormData).get('arquivo') as File;
    const bytes = await new Promise<ArrayBuffer>((resolver, rejeitar) => {
      const leitor = new FileReader();
      leitor.onload = () => resolver(leitor.result as ArrayBuffer);
      leitor.onerror = () => rejeitar(leitor.error);
      leitor.readAsArrayBuffer(arquivo);
    });
    const nome = `00000000-0000-4000-8000-${String(api.imagens.size + 1).padStart(12, '0')}.png`;
    api.imagens.set(nome, new Uint8Array(bytes));
    return Response.json({ arquivo: nome, url: `/api/uploads/${nome}` }, { status: 201 });
  });
}

describe('tela "Meu buffet" (pedido de 01/10/2026)', () => {
  it('mostra o que está guardado e grava cada campo ao sair dele; sair sem mudar não grava', async () => {
    const { api, usuario } = abrir({ nome: 'Regra 3', instagram: '@regra3', telefone: '(19) 99999-0000', logoClaro: 'logo.png' });

    // MUDANÇA NO REGRA+: o título e o texto da tela vão para a InfoDica do cabeçalho (o texto abre ao clicar no "i")
    await usuario.click(await screen.findByRole('button', { name: 'Sobre Meu buffet' }));
    expect(await screen.findByText('O nome, os contatos e o logo que aparecem em todos os cardápios e propostas. O que muda de um para outro é só o cliente.')).toBeInTheDocument();
    const nome = screen.getByRole('textbox', { name: 'Nome do buffet ou chef' });
    expect(nome).toHaveValue('Regra 3');
    expect(screen.getByRole('textbox', { name: 'Instagram' })).toHaveValue('@regra3');
    expect(screen.getByRole('textbox', { name: 'Telefone' })).toHaveValue('(19) 99999-0000');
    // É um logo só (decisão da dona de 06/10/2026): o já enviado aparece e pode ser trocado
    expect(screen.getByRole('heading', { name: 'Logo' })).toBeInTheDocument();
    expect(screen.getByText('O logo entra em todas as páginas dos cardápios e das propostas.')).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'Logo' })).toHaveAttribute('src', '/api/uploads/logo.png');
    expect(screen.getByLabelText('Trocar logo: Logo')).toBeInTheDocument();
    expect(screen.getAllByLabelText(/^(Enviar|Trocar) logo: /)).toHaveLength(1);
    expect(screen.queryByText(/Logo para fundo/)).not.toBeInTheDocument();

    // Passar pelos campos sem mudar nada não grava
    await usuario.click(nome);
    await usuario.tab();
    await usuario.tab();
    expect(gravacoes(api.pedidos)).toBe(0);

    await usuario.clear(nome);
    await usuario.type(nome, 'Buffet Sabor');
    expect(gravacoes(api.pedidos)).toBe(0);
    await usuario.tab();
    await waitFor(() => expect(api.buffet().nome).toBe('Buffet Sabor'));
    expect(gravacoes(api.pedidos)).toBe(1);
    // O resto do perfil vai junto, como estava
    expect(api.buffet()).toEqual({ nome: 'Buffet Sabor', instagram: '@regra3', telefone: '(19) 99999-0000', logoClaro: 'logo.png' });

    const instagram = screen.getByRole('textbox', { name: 'Instagram' });
    await usuario.clear(instagram);
    await usuario.type(instagram, '@buffetsabor');
    await usuario.tab();
    await waitFor(() => expect(api.buffet().instagram).toBe('@buffetsabor'));
    expect(gravacoes(api.pedidos)).toBe(2);
  });

  it('o telefone ganha a máscara enquanto se digita e é gravado com ela', async () => {
    const { api, usuario } = abrir();
    const telefone = await screen.findByRole('textbox', { name: 'Telefone' });
    expect(telefone).toHaveValue('');
    expect(telefone).toHaveAttribute('inputmode', 'tel');

    await usuario.type(telefone, '11987654321');
    expect(telefone).toHaveValue('(11) 98765-4321');
    await usuario.tab();
    await waitFor(() => expect(api.buffet().telefone).toBe('(11) 98765-4321'));
  });

  it('enviar um logo grava na hora; remover também', async () => {
    const { api, usuario } = abrir({ nome: 'Regra 3' });
    expect(await screen.findByRole('button', { name: 'Sobre Meu buffet' })).toBeInTheDocument(); // MUDANÇA NO REGRA+: o título virou a InfoDica
    const guardada = servidorDeUploads(api);

    expect(screen.queryByRole('img', { name: 'Logo' })).not.toBeInTheDocument();
    await usuario.upload(screen.getByLabelText('Enviar logo: Logo'), new File(['png'], 'logo.png', { type: 'image/png' }));
    await waitFor(() => expect(api.buffet().logoClaro).toBe(guardada));
    expect(api.buffet()).toEqual({ ...PERFIL_DO_BUFFET_VAZIO, nome: 'Regra 3', logoClaro: guardada });
    expect(screen.getByRole('img', { name: 'Logo' })).toHaveAttribute('src', `/api/uploads/${guardada}`);
    expect(screen.getByLabelText('Trocar logo: Logo')).toBeInTheDocument();

    await usuario.click(screen.getByRole('button', { name: 'Remover logo' }));
    await waitFor(() => expect(api.buffet().logoClaro).toBeNull());
    expect(screen.queryByRole('img', { name: 'Logo' })).not.toBeInTheDocument();
    expect(screen.getByLabelText('Enviar logo: Logo')).toBeInTheDocument();
  });

  // TEXTO NOVO: a pendência da parte 1. O gerador servia /api/uploads/<arquivo>; no Regra+ o bucket é privado e a url
  // assinada vem de `prepararImagens`. Aqui o servidor em memória guarda os bytes de verdade e `urlsEmMemoria` os devolve.
  it('enviar um logo PNG prepara a url com o nome devolvido e o <img> recebe a url resolvida, sem recarregar', async () => {
    const { api, usuario } = abrir({ nome: 'Regra 3' });
    receberEnvioNoServidorEmMemoria(api);
    const pedidosDeUrl: string[][] = [];
    ligarUrls(async (arquivos) => {
      pedidosDeUrl.push(arquivos);
      return api.urlsEmMemoria(arquivos);
    });
    await screen.findByRole('textbox', { name: 'Nome do buffet ou chef' });
    expect(pedidosDeUrl).toEqual([]); // sem logo guardado, nada a preparar ao abrir

    const png = new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4])], 'logo.png', { type: 'image/png' });
    await usuario.upload(screen.getByLabelText('Enviar logo: Logo'), png);

    await waitFor(() => expect(api.buffet().logoClaro ?? '').toMatch(/\.png$/));
    const nome = api.buffet().logoClaro as string;
    expect([...api.imagens.keys()]).toEqual([nome]);
    expect(pedidosDeUrl).toEqual([[nome]]);
    const url = (await api.urlsEmMemoria([nome])).get(nome);
    expect(url).toMatch(/^data:image\/png;base64,/);
    expect(await screen.findByRole('img', { name: 'Logo' })).toHaveAttribute('src', url);
  });

  it('ao abrir, prepara a url do logo guardado antes de desenhar', async () => {
    const logo = '00000000-0000-4000-8000-000000000001.png';
    const api = prepararApi([], undefined, undefined, undefined, undefined, { ...PERFIL_DO_BUFFET_VAZIO, nome: 'Regra 3', logoClaro: logo });
    api.imagens.set(logo, new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1]));
    ligarUrls(api.urlsEmMemoria);
    abrirApp(caminhos.meuBuffet);

    const url = (await api.urlsEmMemoria([logo])).get(logo);
    expect(await screen.findByRole('img', { name: 'Logo' })).toHaveAttribute('src', url);
  });

  // Volta na parte 3 (Finalizar): o passo 6 ainda é um aviso, então o corpo original do gerador fica aqui, sem rodar.
  it.skip('o nome e o logo do Meu buffet entram na prévia da proposta de um cardápio, no lugar dos do cardápio', async () => {
    const cardapio = cardapioDeTeste(
      [
        ...ALMOCO_TIPO_2,
        { tipo: 'adicionarItem', secaoId: 'id-1', produtoId: 'aj-141' },
        { tipo: 'escolherTemplate', templateId: 'modelo-01', buffet: BUFFET_PADRAO },
        { tipo: 'definirTextoProposta', chave: 'buffet.nome', valor: 'Buffet do cardápio' },
        { tipo: 'definirFotoProposta', espaco: 'logo', arquivo: 'do-cardapio.png' },
        { tipo: 'irParaEtapa', etapa: 6 },
      ],
      { id: 'cardapio-1' },
    );
    prepararApi([cardapio], undefined, undefined, undefined, undefined, { ...PERFIL_DO_BUFFET_VAZIO, nome: 'Regra 3', logoClaro: 'unico.png' });
    abrirApp('/cardapios/cardapio-1');

    expect(await screen.findByRole('heading', { name: 'Finalizar proposta' })).toBeInTheDocument();
    const previa = screen.getByRole('region', { name: 'Prévia da proposta' });
    // A capa do Modelo 02 (id modelo-01) é verde: o logo único entra nela também (não há mais logo para fundo escuro)
    await waitFor(() => expect(previa.querySelector('[data-campo="buffet.nome"]')).toHaveTextContent('Regra 3'));
    expect(within(previa).getByAltText('Logo')).toHaveAttribute('src', '/api/uploads/unico.png');
    expect(previa).not.toHaveTextContent('Buffet do cardápio');
  });

  // TEXTO NOVO: o mesmo na galeria do passo Modelo (passo 1), que já existe e monta a proposta com o mesmo Meu buffet.
  it('o nome e o logo do Meu buffet aparecem na galeria do passo Modelo, no lugar dos do cardápio', async () => {
    const cardapio = cardapioDeTeste(
      [
        ...ALMOCO_TIPO_2,
        { tipo: 'adicionarItem', secaoId: 'id-1', produtoId: 'aj-141' },
        { tipo: 'escolherTemplate', templateId: 'modelo-01', buffet: BUFFET_PADRAO },
        { tipo: 'definirTextoProposta', chave: 'buffet.nome', valor: 'Buffet do cardápio' },
        { tipo: 'definirFotoProposta', espaco: 'logo', arquivo: 'do-cardapio.png' },
        { tipo: 'irParaEtapa', etapa: 1 },
      ],
      { id: 'cardapio-1' },
    );
    prepararApi([cardapio], undefined, undefined, undefined, undefined, { ...PERFIL_DO_BUFFET_VAZIO, nome: 'Regra 3', logoClaro: 'unico.png' });
    abrirApp('/cardapios/cardapio-1');

    await passoAberto('1. Modelo');
    await waitFor(() => expect(document.querySelector('[data-campo="buffet.nome"]')).toHaveTextContent('Regra 3'));
    expect(screen.getAllByAltText('Logo')[0]).toHaveAttribute('src', '/api/uploads/unico.png');
    expect(document.body).not.toHaveTextContent('Buffet do cardápio');
  });
});

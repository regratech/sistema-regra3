import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ALMOCO_TIPO_2, cardapioDeTeste } from '@/cardapios/testes/catalogo-gravado';
import { abrirApp, prepararApi } from '../testes-apoio/telas-apoio';
import { caminhos } from '../caminhos'; // MUDANÇA NO REGRA+
import { BUFFET_PADRAO } from '@/cardapios/nucleo/buffet';
import { copiarParaCliente } from '@/cardapios/nucleo/copia-para-cliente';
import type { Cardapio } from '@/cardapios/nucleo/modelo';

function salvoEm(cardapio: Cardapio, atualizadoEm: string, porConvidado?: number): Cardapio {
  const ultimoCalculo =
    porConvidado === undefined
      ? undefined
      : { convidados: 100, subtotal: 0, total: porConvidado * 100, porConvidado, calculadoEm: atualizadoEm };
  return { ...cardapio, atualizadoEm, ultimoCalculo };
}

describe('Meus cardápios', () => {
  it('lista os cardápios salvos, do mais recente para o mais antigo, sem o preço por convidado no cartão', async () => {
    prepararApi([
      salvoEm({ ...cardapioDeTeste(ALMOCO_TIPO_2, { id: 'antigo', nome: 'Almoço da diretoria' }), status: 'pronto' }, '2026-09-10T15:00:00.000Z', 60.3333),
      salvoEm(cardapioDeTeste([], { id: 'novo', nome: 'Coffee da equipe', convidados: null }), '2026-09-17T15:00:00.000Z'),
    ]);
    abrirApp(caminhos.inicio);

    const lista = screen.getByRole('list', { name: 'Cardápios salvos' });
    const linhas = await within(lista).findAllByRole('listitem');
    expect(linhas.map((linha) => within(linha).getByRole('heading').textContent)).toEqual(['Coffee da equipe', 'Almoço da diretoria']);
    // O cartão do cardápio pronto diz só quando foi atualizado (pedido da dona de 05/10/2026): sem os serviços, o
    // formato ("Do zero", "Almoço/Jantar · Tipo 2") nem o número de convidados
    expect(within(linhas[0]).getByText(/^atualizado em /)).toHaveTextContent(/^atualizado em 17\/09\/2026, \d{2}:\d{2}$/);
    expect(linhas[0]).not.toHaveTextContent('Do zero');
    expect(linhas[0]).not.toHaveTextContent('·');
    expect(linhas[0]).not.toHaveTextContent('convidados a informar');
    // O cartão não mostra mais o preço por convidado (mudança de 01/10/2026): ele fica na Planilha
    expect(linhas[0]).not.toHaveTextContent('por convidado');
    expect(within(linhas[1]).getByText(/^atualizado em /)).toHaveTextContent(/^atualizado em 10\/09\/2026, \d{2}:\d{2}$/);
    expect(linhas[1]).not.toHaveTextContent('Almoço/Jantar');
    expect(linhas[1]).not.toHaveTextContent('Tipo 2');
    expect(linhas[1]).not.toHaveTextContent('100 convidados');
    expect(linhas[1]).not.toHaveTextContent('R$ 60,33');
    expect(linhas[1]).not.toHaveTextContent('por convidado');
    expect(within(linhas[1]).getByRole('link', { name: 'Abrir Almoço da diretoria' })).toHaveAttribute('href', '/cardapios/antigo');
    // Proposta concluída no passo 6
    expect(within(linhas[1]).getByText('Proposta concluída')).toBeInTheDocument();
    expect(within(linhas[0]).queryByText('Proposta concluída')).not.toBeInTheDocument();
  });

  it('o cartão não mostra o serviço nem o formato (nem o trocado, nem o do formato próprio, nem o da cópia): só quando foi atualizado', async () => {
    const executivo = {
      id: 'proprio-1',
      servicoId: 'almoco-jantar',
      nome: 'Almoço executivo',
      partes: [{ id: 'parte-1', nome: 'Entradas', quantidade: 2, blocosIds: ['aj-saladas-verdes'] }],
    };
    const excluido = { ...executivo, id: 'proprio-velho', nome: 'Formato antigo' };
    prepararApi(
      [
        salvoEm(cardapioDeTeste(ALMOCO_TIPO_2, { id: 'a', nome: 'Com tipo' }), '2026-09-10T15:00:00.000Z'),
        salvoEm(cardapioDeTeste([ALMOCO_TIPO_2[0], { tipo: 'escolherFormatoProprio', formato: executivo }], { id: 'b', nome: 'Com formato' }), '2026-09-11T15:00:00.000Z'),
        salvoEm(cardapioDeTeste([ALMOCO_TIPO_2[0], { tipo: 'escolherFormatoProprio', formato: excluido }], { id: 'c', nome: 'Com excluído' }), '2026-09-12T15:00:00.000Z'),
      ],
      { formatos: [{ ...executivo, nome: 'Executivo' }], nomes: { 'almoco-jantar-tipo-2': 'Almoço completo' } },
    );
    abrirApp(caminhos.inicio);

    const linhas = await within(screen.getByRole('list', { name: 'Cardápios salvos' })).findAllByRole('listitem');
    // Pedido da dona de 05/10/2026: o cartão diz só quando foi atualizado
    await waitFor(() => expect(within(linhas[2]).getByText(/^atualizado em /)).toHaveTextContent(/^atualizado em 10\/09\/2026, \d{2}:\d{2}$/));
    expect(within(linhas[1]).getByText(/^atualizado em /)).toHaveTextContent(/^atualizado em 11\/09\/2026, \d{2}:\d{2}$/);
    expect(within(linhas[0]).getByText(/^atualizado em /)).toHaveTextContent(/^atualizado em 12\/09\/2026, \d{2}:\d{2}$/);
    for (const linha of linhas) {
      expect(linha).not.toHaveTextContent('Almoço/Jantar');
      expect(linha).not.toHaveTextContent('·');
    }
    expect(linhas[2]).not.toHaveTextContent('Almoço completo');
    expect(linhas[1]).not.toHaveTextContent('Executivo');
    expect(linhas[0]).not.toHaveTextContent('Formato antigo');
  });

  it('o cardápio do fluxo de 30/09/2026 (o modelo primeiro) também mostra só quando foi atualizado: sem os serviços do modelo nem "Do zero"', async () => {
    const ORDEM = ['servico-coquetel-volante', 'servico-jantar', 'servico-sobremesa'];
    const usar = (servicoId: string, nome: string) => ({ tipo: 'usarServico', servicoId, nome, usar: true, ordem: ORDEM }) as const;
    prepararApi([
      salvoEm(cardapioDeTeste([usar('servico-sobremesa', 'Sobremesa'), usar('servico-jantar', 'Jantar')], { id: 'novo', nome: 'Casamento' }), '2026-10-01T15:00:00.000Z'),
      salvoEm(cardapioDeTeste([{ tipo: 'escolherTemplate', templateId: 'modelo-01', buffet: BUFFET_PADRAO }], { id: 'so-modelo', nome: 'Só o modelo' }), '2026-09-30T15:00:00.000Z'),
    ]);
    abrirApp(caminhos.inicio);

    const linhas = await within(screen.getByRole('list', { name: 'Cardápios salvos' })).findAllByRole('listitem');
    // Pedido da dona de 05/10/2026: sem os serviços no cartão
    expect(within(linhas[0]).getByText(/^atualizado em /)).toHaveTextContent(/^atualizado em 01\/10\/2026, \d{2}:\d{2}$/);
    expect(linhas[0]).not.toHaveTextContent('Jantar');
    expect(linhas[0]).not.toHaveTextContent('Sobremesa');
    expect(linhas[0]).not.toHaveTextContent('Do zero');
    expect(within(linhas[1]).getByText(/^atualizado em /)).toHaveTextContent(/^atualizado em 30\/09\/2026, \d{2}:\d{2}$/);
    expect(linhas[1]).not.toHaveTextContent('Do zero');
  });

  it('cria um cardápio novo e vai para o endereço dele', async () => {
    const api = prepararApi();
    const { usuario, endereco } = abrirApp(caminhos.inicio);

    expect(await screen.findByText('Nenhum cardápio ainda. Use "Criar novo cardápio" para começar.')).toBeInTheDocument();
    await usuario.click(screen.getByRole('button', { name: 'Criar novo cardápio' }));
    await waitFor(() => expect(endereco()).toBe('/cardapios/cardapio-novo-1'));
    expect(api.cardapios.get('cardapio-novo-1')).toMatchObject({ nome: 'Novo cardápio', convidados: null, etapa: 1 });
  });

  it('mostra o erro quando o servidor local não responde', async () => {
    // MUDANÇA NO REGRA+: o servidor é o app em memória (não há `fetch` para derrubar) e a mensagem é a da api do Regra+
    const api = prepararApi();
    api.interceptar(() => {
      throw new TypeError('fetch failed');
    });
    abrirApp(caminhos.inicio);
    expect(await screen.findByRole('alert')).toHaveTextContent('Não foi possível falar com o servidor.');
  });

  it('renomeia o cardápio pela lista; vazio não muda nada', async () => {
    const api = prepararApi([cardapioDeTeste([], { id: 'c1', nome: 'Almoço da diretoria' })]);
    const { usuario } = abrirApp(caminhos.inicio);
    const gravacoes = () => api.pedidos.filter((pedido) => pedido === 'PUT /api/cardapios/c1').length;

    await usuario.click(await screen.findByRole('button', { name: 'Renomear Almoço da diretoria' }));
    const campo = screen.getByRole('textbox', { name: 'Novo nome de Almoço da diretoria' });
    await usuario.clear(campo);
    await usuario.tab();
    expect(screen.getByRole('heading', { name: 'Almoço da diretoria' })).toBeInTheDocument();
    expect(gravacoes()).toBe(0);

    await usuario.click(screen.getByRole('button', { name: 'Renomear Almoço da diretoria' }));
    const deNovo = screen.getByRole('textbox', { name: 'Novo nome de Almoço da diretoria' });
    await usuario.clear(deNovo);
    await usuario.type(deNovo, 'Casamento Ana e Léo{Enter}');
    expect(await screen.findByRole('heading', { name: 'Casamento Ana e Léo' })).toBeInTheDocument();
    await waitFor(() => expect(api.cardapios.get('c1')?.nome).toBe('Casamento Ana e Léo'));
    expect(gravacoes()).toBe(1);
  });

  it('apaga um cardápio depois de confirmar o aviso', async () => {
    const api = prepararApi([cardapioDeTeste([], { id: 'c1', nome: 'Almoço da diretoria' })]);
    const { usuario } = abrirApp(caminhos.inicio);

    await usuario.click(await screen.findByRole('button', { name: 'Apagar Almoço da diretoria' }));
    const dialogo = screen.getByRole('dialog', { name: 'Apagar este cardápio?' });
    await usuario.click(within(dialogo).getByRole('button', { name: 'Apagar' }));

    await waitFor(() => expect(screen.queryByRole('heading', { name: 'Almoço da diretoria' })).not.toBeInTheDocument());
    expect(api.cardapios.has('c1')).toBe(false);
    expect(screen.getByText('Nenhum cardápio ainda. Use "Criar novo cardápio" para começar.')).toBeInTheDocument();
  });

  it('o cardápio apagado vai para a aba Lixeira, de onde é restaurado ou apagado de vez, com aviso', async () => {
    const api = prepararApi([cardapioDeTeste([], { id: 'c1', nome: 'Almoço da diretoria' })]);
    const { usuario } = abrirApp(caminhos.inicio);
    const apagar = async () => {
      await usuario.click(await screen.findByRole('button', { name: 'Apagar Almoço da diretoria' }));
      await usuario.click(within(screen.getByRole('dialog', { name: 'Apagar este cardápio?' })).getByRole('button', { name: 'Apagar' }));
    };

    await apagar();
    await usuario.click(await screen.findByRole('tab', { name: 'Lixeira (1)' }));
    const lista = await screen.findByRole('list', { name: 'Cardápios na Lixeira' });
    expect(within(lista).getByRole('heading', { name: 'Almoço da diretoria' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Criar novo cardápio' })).not.toBeInTheDocument();

    await usuario.click(within(lista).getByRole('button', { name: 'Restaurar Almoço da diretoria' }));
    expect(await screen.findByText('A Lixeira está vazia.')).toBeInTheDocument();
    expect(api.cardapios.has('c1')).toBe(true);

    await usuario.click(screen.getByRole('tab', { name: 'Cardápios prontos (1)' }));
    await apagar();
    await usuario.click(await screen.findByRole('tab', { name: 'Lixeira (1)' }));
    await usuario.click(await screen.findByRole('button', { name: 'Apagar de vez Almoço da diretoria' }));
    const aviso = screen.getByRole('dialog', { name: 'Apagar de vez?' });
    expect(aviso).toHaveTextContent('Não dá para desfazer nem restaurar depois.');
    await usuario.click(within(aviso).getByRole('button', { name: 'Cancelar' }));
    expect(api.lixeira.size).toBe(1);

    await usuario.click(screen.getByRole('button', { name: 'Apagar de vez Almoço da diretoria' }));
    await usuario.click(within(screen.getByRole('dialog', { name: 'Apagar de vez?' })).getByRole('button', { name: 'Apagar de vez' }));
    expect(await screen.findByText('A Lixeira está vazia.')).toBeInTheDocument();
    expect(api.lixeira.size).toBe(0);
    expect(api.cardapios.has('c1')).toBe(false);
  });
});

/** Arrasta um elemento e solta em outro, como o navegador faz (o jsdom não tem DataTransfer). */
function arrastar(de: Element, para: Element) {
  const dados = new Map<string, string>();
  const dataTransfer = {
    setData: (tipo: string, valor: string) => dados.set(tipo, valor),
    getData: (tipo: string) => dados.get(tipo) ?? '',
    get types() {
      return [...dados.keys()];
    },
    effectAllowed: 'all',
    dropEffect: 'none',
  };
  fireEvent.dragStart(de, { dataTransfer });
  // Como no navegador: só há drop se o dragover foi cancelado (preventDefault); o fireEvent devolve false nesse caso.
  const aceito = !fireEvent.dragOver(para, { dataTransfer });
  if (aceito) fireEvent.drop(para, { dataTransfer });
  fireEvent.dragEnd(de, { dataTransfer });
  return aceito;
}

describe('Meus cardápios — cardápios prontos e propostas de clientes', () => {
  const PRONTO = () => salvoEm(cardapioDeTeste(ALMOCO_TIPO_2, { id: 'festa', nome: 'Festa de 15 anos' }), '2026-09-10T15:00:00.000Z', 60);
  const PROPOSTA = () =>
    salvoEm(
      { ...copiarParaCliente(PRONTO(), { id: 'p1', agora: '2026-09-20T15:00:00.000Z' }), nome: 'Festa de 15 anos — Ana Souza', evento: { cliente: 'Ana Souza' }, convidados: 100 },
      '2026-09-20T15:00:00.000Z',
      61,
    );
  const nomes = () => within(screen.getByRole('list', { name: 'Cardápios salvos' })).getAllByRole('heading').map((titulo) => titulo.textContent);

  it('tem duas abas; cada uma mostra os seus cardápios, e a proposta diz o cliente e de que pronto veio', async () => {
    prepararApi([PRONTO(), PROPOSTA()]);
    const { usuario } = abrirApp(caminhos.inicio);
    const abas = await screen.findByRole('tablist', { name: 'Tipo de cardápio' });
    const prontos = await within(abas).findByRole('tab', { name: 'Cardápios prontos (1)' });
    const propostas = within(abas).getByRole('tab', { name: 'Propostas de clientes (1)' });
    expect(prontos).toHaveAttribute('aria-selected', 'true');
    expect(nomes()).toEqual(['Festa de 15 anos']);
    expect(screen.getByRole('button', { name: 'Usar Festa de 15 anos para um cliente' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Criar novo cardápio' })).toBeInTheDocument();
    // "Alterar dados do cliente" é só das propostas
    expect(screen.queryByRole('link', { name: /^Alterar dados do cliente/ })).not.toBeInTheDocument();

    await usuario.click(propostas);
    expect(propostas).toHaveAttribute('aria-selected', 'true');
    expect(nomes()).toEqual(['Festa de 15 anos — Ana Souza']);
    const linha = screen.getByRole('heading', { name: 'Festa de 15 anos — Ana Souza' }).closest('li') as HTMLElement;
    expect(linha).toHaveTextContent('Ana Souza · feita de Festa de 15 anos · 100 convidados · atualizado em 20/09/2026');
    expect(linha).not.toHaveTextContent('por convidado');
    expect(within(linha).getByRole('link', { name: 'Abrir Festa de 15 anos — Ana Souza' })).toHaveAttribute('href', caminhos.proposta('p1'));
    expect(within(linha).getByRole('link', { name: 'Alterar dados do cliente de Festa de 15 anos — Ana Souza' })).toHaveAttribute(
      'href',
      `${caminhos.proposta('p1')}?dados=cliente`,
    );
    expect(screen.queryByRole('button', { name: /para um cliente$/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Criar novo cardápio' })).not.toBeInTheDocument();
  });

  it('a aba escolhida fica no endereço: /cardapios?aba=propostas abre nas propostas', async () => {
    prepararApi([PRONTO(), PROPOSTA()]);
    abrirApp(`${caminhos.inicio}?aba=propostas`);
    expect(await screen.findByRole('tab', { name: 'Propostas de clientes (1)' })).toHaveAttribute('aria-selected', 'true');
    expect(nomes()).toEqual(['Festa de 15 anos — Ana Souza']);
  });

  it('"Usar para um cliente" cria a proposta (cópia do pronto) e abre a tela curta dela', async () => {
    const api = prepararApi([PRONTO()]);
    const { usuario, endereco } = abrirApp(caminhos.inicio);
    await usuario.click(await screen.findByRole('button', { name: 'Usar Festa de 15 anos para um cliente' }));
    await waitFor(() => expect(endereco()).toBe(caminhos.proposta('cardapio-novo-1')));
    expect(api.cardapios.get('cardapio-novo-1')).toMatchObject({ uso: 'cliente', baseId: 'festa', baseNome: 'Festa de 15 anos', nome: 'Festa de 15 anos — novo cliente', evento: {}, convidados: null });
    expect(api.cardapios.get('festa')).toMatchObject({ uso: 'base', nome: 'Festa de 15 anos' });
  });

  it('sem propostas, a aba diz como fazer a primeira; uma proposta sem cliente diz "cliente a informar"', async () => {
    prepararApi([PRONTO()]);
    const { usuario } = abrirApp(caminhos.inicio);
    await usuario.click(await screen.findByRole('tab', { name: 'Propostas de clientes (0)' }));
    expect(screen.getByText('Nenhuma proposta ainda. Em Cardápios prontos, use "Usar para um cliente".')).toBeInTheDocument();
  });

  it('as pastas valem nas duas abas: em cada uma, a pasta mostra e conta só os cardápios daquela aba', async () => {
    prepararApi([PRONTO(), PROPOSTA()], undefined, undefined, { pastas: [{ id: 'pasta-1', nome: 'Quinze anos', cardapiosIds: ['festa', 'p1'] }] });
    const { usuario } = abrirApp(caminhos.inicio);
    const pasta = await screen.findByRole('region', { name: 'Pasta Quinze anos' });
    await usuario.click(await within(pasta).findByRole('button', { name: 'Quinze anos (1 cardápio)' }));
    expect(within(pasta).getAllByRole('heading').map((titulo) => titulo.textContent)).toEqual(['Festa de 15 anos']);
    await usuario.click(screen.getByRole('tab', { name: 'Propostas de clientes (1)' }));
    expect(within(screen.getByRole('region', { name: 'Pasta Quinze anos' })).getAllByRole('heading').map((titulo) => titulo.textContent)).toEqual([
      'Festa de 15 anos — Ana Souza',
    ]);
  });
});

describe('Meus cardápios — pastas', () => {
  const ALMOCO = () => salvoEm(cardapioDeTeste(ALMOCO_TIPO_2, { id: 'almoco', nome: 'Almoço da diretoria' }), '2026-09-10T15:00:00.000Z');
  const COFFEE = () => salvoEm(cardapioDeTeste([], { id: 'coffee', nome: 'Coffee da equipe' }), '2026-09-17T15:00:00.000Z');
  const CASAMENTOS = { id: 'pasta-1', nome: 'Casamentos', cardapiosIds: [] as string[] };
  /** Nomes dos cardápios de uma lista, na ordem da tela. */
  const nomesEm = (lista: HTMLElement) => within(lista).getAllByRole('heading').map((titulo) => titulo.textContent);

  it('cria uma pasta (o nome é obrigatório): ela aparece em cima, fechada, e os outros cardápios ficam em "Sem pasta"', async () => {
    const api = prepararApi([ALMOCO(), COFFEE()]);
    const { usuario } = abrirApp(caminhos.inicio);
    expect(await screen.findByRole('list', { name: 'Cardápios salvos' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /para…$/ })).not.toBeInTheDocument();

    await usuario.click(screen.getByRole('button', { name: 'Nova pasta' }));
    const janela = screen.getByRole('dialog', { name: 'Nova pasta' });
    await usuario.click(within(janela).getByRole('button', { name: 'Criar' }));
    expect(within(janela).getByRole('textbox', { name: 'Nome da pasta' })).toHaveAccessibleDescription('Dê um nome à pasta');
    await usuario.type(within(janela).getByRole('textbox', { name: 'Nome da pasta' }), 'Casamentos{Enter}');

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(api.pastas().pastas).toEqual([{ id: expect.stringMatching(/^pasta-/), nome: 'Casamentos', cardapiosIds: [] }]);
    const pasta = screen.getByRole('region', { name: 'Pasta Casamentos' });
    expect(within(pasta).getByRole('button', { name: 'Casamentos (0 cardápios)' })).toHaveAttribute('aria-expanded', 'false');
    expect(nomesEm(screen.getByRole('list', { name: 'Cardápios sem pasta' }))).toEqual(['Coffee da equipe', 'Almoço da diretoria']);
  });

  it('move um cardápio pelo "Mover para…" e de volta para fora das pastas, sem mudar o cardápio', async () => {
    const api = prepararApi([ALMOCO(), COFFEE()], undefined, undefined, { pastas: [CASAMENTOS] });
    const { usuario } = abrirApp(caminhos.inicio);
    const antes = structuredClone(api.cardapios.get('almoco'));

    await usuario.click(await screen.findByRole('button', { name: 'Mover Almoço da diretoria para…' }));
    const janela = screen.getByRole('dialog', { name: 'Mover "Almoço da diretoria" para…' });
    expect(within(janela).getByRole('button', { name: 'Sem pasta (está aqui)' })).toBeDisabled();
    await usuario.click(within(janela).getByRole('button', { name: 'Casamentos' }));

    await waitFor(() => expect(api.pastas().pastas[0].cardapiosIds).toEqual(['almoco']));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    // A pasta de destino abre, para mostrar onde o cardápio foi parar
    const pasta = screen.getByRole('region', { name: 'Pasta Casamentos' });
    expect(within(pasta).getByRole('button', { name: 'Casamentos (1 cardápio)' })).toHaveAttribute('aria-expanded', 'true');
    expect(nomesEm(within(pasta).getByRole('list', { name: 'Cardápios da pasta Casamentos' }))).toEqual(['Almoço da diretoria']);
    expect(nomesEm(screen.getByRole('list', { name: 'Cardápios sem pasta' }))).toEqual(['Coffee da equipe']);
    expect(api.cardapios.get('almoco')).toEqual(antes);

    await usuario.click(screen.getByRole('button', { name: 'Mover Almoço da diretoria para…' }));
    await usuario.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Sem pasta' }));
    await waitFor(() => expect(api.pastas().pastas[0].cardapiosIds).toEqual([]));
    expect(nomesEm(screen.getByRole('list', { name: 'Cardápios sem pasta' }))).toEqual(['Coffee da equipe', 'Almoço da diretoria']);
  });

  it('abre e fecha a pasta; vazia, ela diz como pôr cardápios nela', async () => {
    prepararApi([ALMOCO()], undefined, undefined, { pastas: [{ ...CASAMENTOS, cardapiosIds: ['almoco'] }, { id: 'pasta-2', nome: 'Empresas', cardapiosIds: [] }] });
    const { usuario } = abrirApp(caminhos.inicio);

    const casamentos = await screen.findByRole('button', { name: 'Casamentos (1 cardápio)' });
    expect(screen.queryByRole('list', { name: 'Cardápios da pasta Casamentos' })).not.toBeInTheDocument();
    await usuario.click(casamentos);
    expect(casamentos).toHaveAttribute('aria-expanded', 'true');
    expect(nomesEm(screen.getByRole('list', { name: 'Cardápios da pasta Casamentos' }))).toEqual(['Almoço da diretoria']);
    await usuario.click(casamentos);
    expect(screen.queryByRole('list', { name: 'Cardápios da pasta Casamentos' })).not.toBeInTheDocument();

    await usuario.click(screen.getByRole('button', { name: 'Empresas (0 cardápios)' }));
    expect(screen.getByText('Nenhum cardápio nesta pasta. Arraste um cardápio para cá ou use "Mover para…".')).toBeInTheDocument();
    expect(screen.getByText('Todos os cardápios estão em pastas.')).toBeInTheDocument();
  });

  it('renomeia a pasta e a exclui depois de confirmar: os cardápios dela voltam para fora das pastas', async () => {
    const api = prepararApi([ALMOCO(), COFFEE()], undefined, undefined, { pastas: [{ ...CASAMENTOS, cardapiosIds: ['almoco'] }] });
    const { usuario } = abrirApp(caminhos.inicio);

    await usuario.click(await screen.findByRole('button', { name: 'Renomear a pasta Casamentos' }));
    const campo = screen.getByRole('textbox', { name: 'Novo nome de Casamentos' });
    await usuario.clear(campo);
    await usuario.type(campo, 'Casamentos 2026{Enter}');
    await waitFor(() => expect(api.pastas().pastas[0].nome).toBe('Casamentos 2026'));
    expect(await screen.findByRole('button', { name: 'Casamentos 2026 (1 cardápio)' })).toBeInTheDocument();

    await usuario.click(screen.getByRole('button', { name: 'Excluir a pasta Casamentos 2026' }));
    const janela = screen.getByRole('dialog', { name: 'Excluir a pasta Casamentos 2026?' });
    expect(janela).toHaveTextContent('Os cardápios dela voltam para fora da pasta.');
    await usuario.click(within(janela).getByRole('button', { name: 'Excluir' }));
    await waitFor(() => expect(api.pastas().pastas).toEqual([]));
    expect(nomesEm(screen.getByRole('list', { name: 'Cardápios salvos' }))).toEqual(['Coffee da equipe', 'Almoço da diretoria']);
    expect(api.cardapios.has('almoco')).toBe(true);
  });

  it('arrastar o cartão para uma pasta, ou para "Sem pasta", move o cardápio', async () => {
    const api = prepararApi([ALMOCO(), COFFEE()], undefined, undefined, { pastas: [CASAMENTOS] });
    abrirApp(caminhos.inicio);
    const pasta = await screen.findByRole('region', { name: 'Pasta Casamentos' });
    const cartao = (nome: string) => screen.getByRole('heading', { name: nome }).closest('li') as HTMLElement;
    expect(cartao('Coffee da equipe')).toHaveAttribute('draggable', 'true');
    // Fechada, a pasta não aponta para um trecho que não existe
    expect(within(pasta).getByRole('button', { name: 'Casamentos (0 cardápios)' })).not.toHaveAttribute('aria-controls');

    expect(arrastar(cartao('Coffee da equipe'), pasta)).toBe(true);
    await waitFor(() => expect(api.pastas().pastas[0].cardapiosIds).toEqual(['coffee']));
    expect(nomesEm(within(pasta).getByRole('list', { name: 'Cardápios da pasta Casamentos' }))).toEqual(['Coffee da equipe']);
    const botaoDaPasta = within(pasta).getByRole('button', { name: 'Casamentos (1 cardápio)' });
    expect(botaoDaPasta).toHaveAttribute('aria-controls', 'pasta-pasta-1');
    expect(within(pasta).getByRole('list', { name: 'Cardápios da pasta Casamentos' }).closest('#pasta-pasta-1')).not.toBeNull();

    expect(arrastar(cartao('Coffee da equipe'), screen.getByRole('region', { name: 'Sem pasta' }))).toBe(true);
    await waitFor(() => expect(api.pastas().pastas[0].cardapiosIds).toEqual([]));
    expect(nomesEm(screen.getByRole('list', { name: 'Cardápios sem pasta' }))).toEqual(['Coffee da equipe', 'Almoço da diretoria']);

    // Soltar no mesmo lugar não grava nada
    const gravacoes = api.pedidos.filter((pedido) => pedido === 'PUT /api/pastas').length;
    arrastar(cartao('Coffee da equipe'), screen.getByRole('region', { name: 'Sem pasta' }));
    expect(api.pedidos.filter((pedido) => pedido === 'PUT /api/pastas')).toHaveLength(gravacoes);

    // Texto, arquivo ou link arrastado de fora não é aceito pela pasta, e nada é gravado
    const texto = { types: ['text/plain'], getData: () => 'Coffee', setData: () => {}, effectAllowed: 'all', dropEffect: 'none' };
    expect(fireEvent.dragOver(pasta, { dataTransfer: texto })).toBe(true);
    fireEvent.drop(pasta, { dataTransfer: texto });
    expect(api.pedidos.filter((pedido) => pedido === 'PUT /api/pastas')).toHaveLength(gravacoes);
  });

  it('enquanto o cardápio é renomeado, o cartão não arrasta (para selecionar o texto com o mouse)', async () => {
    prepararApi([ALMOCO(), COFFEE()], undefined, undefined, { pastas: [CASAMENTOS] });
    const { usuario } = abrirApp(caminhos.inicio);
    const cartao = (await screen.findByRole('heading', { name: 'Coffee da equipe' })).closest('li') as HTMLElement;
    expect(cartao).toHaveAttribute('draggable', 'true');
    await usuario.click(screen.getByRole('button', { name: 'Renomear Coffee da equipe' }));
    expect(cartao).toHaveAttribute('draggable', 'false');
    await usuario.keyboard('{Escape}');
    expect(cartao).toHaveAttribute('draggable', 'true');
  });

  it('se a lista dos cardápios falhar, as pastas não se dizem vazias', async () => {
    // MUDANÇA NO REGRA+: a falha da lista vem do `interceptar` do servidor em memória, não de um `fetch` trocado
    const api = prepararApi([ALMOCO(), COFFEE()], undefined, undefined, { pastas: [CASAMENTOS] });
    api.interceptar((caminho) => {
      if (new URL(caminho, 'http://localhost').pathname === '/api/cardapios') throw new TypeError('fetch failed');
      return undefined;
    });
    const { usuario } = abrirApp(caminhos.inicio);
    const pasta = await screen.findByRole('region', { name: 'Pasta Casamentos' });
    expect(await screen.findByRole('alert')).toHaveTextContent('Não foi possível falar com o servidor.');
    const botao = within(pasta).getByRole('button', { name: 'Casamentos' });
    expect(botao).not.toHaveTextContent('cardápio');
    await usuario.click(botao);
    expect(within(pasta).queryByText(/Nenhum cardápio nesta pasta/)).toBeNull();
  });

  it('um cardápio arquivado some da pasta', async () => {
    prepararApi([ALMOCO(), COFFEE()], undefined, undefined, { pastas: [{ ...CASAMENTOS, cardapiosIds: ['almoco'] }] });
    const { usuario } = abrirApp(caminhos.inicio);

    await usuario.click(await screen.findByRole('button', { name: 'Casamentos (1 cardápio)' }));
    await usuario.click(screen.getByRole('button', { name: 'Apagar Almoço da diretoria' }));
    await usuario.click(within(screen.getByRole('dialog', { name: 'Apagar este cardápio?' })).getByRole('button', { name: 'Apagar' }));
    expect(await screen.findByRole('button', { name: 'Casamentos (0 cardápios)' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Almoço da diretoria' })).not.toBeInTheDocument();
  });

  it('o cartão mostra a capa do modelo escolhido no lugar do ícone; sem modelo, fica o ícone', async () => {
    prepararApi([
      cardapioDeTeste([{ tipo: 'escolherTemplate', templateId: 'modelo-01', buffet: BUFFET_PADRAO }], { id: 'com-modelo', nome: 'Com modelo' }),
      cardapioDeTeste([], { id: 'sem-modelo', nome: 'Sem modelo' }),
    ]);
    abrirApp(caminhos.inicio);
    const comModelo = (await screen.findByText('Com modelo')).closest('li') as HTMLElement;
    await waitFor(() => expect(comModelo.querySelector('[data-capa="modelo-01"]')).not.toBeNull());
    expect(comModelo.querySelector('[data-capa] [aria-label="Foto da capa"]')).not.toBeNull();
    const semModelo = screen.getByText('Sem modelo').closest('li') as HTMLElement;
    expect(semModelo.querySelector('[data-capa]')).toBeNull();
    expect(semModelo.querySelector('svg.lucide-utensils-crossed')).not.toBeNull();
  });

  it('na Lixeira, o cartão mostra a capa do cardápio apagado, desenhada do cardápio que vem na lista, sem pedir o cardápio de novo; sem modelo, o ícone (06/10/2026)', async () => {
    const api = prepararApi([]);
    // Os dois já apagados (o cardápio inteiro fica guardado na Lixeira e vai junto na lista)
    api.lixeira.set('com-modelo-apagado', cardapioDeTeste([{ tipo: 'escolherTemplate', templateId: 'modelo-01', buffet: BUFFET_PADRAO }], { id: 'com-modelo', nome: 'Com modelo' }));
    api.lixeira.set('sem-modelo-apagado', cardapioDeTeste([], { id: 'sem-modelo', nome: 'Sem modelo' }));
    const { usuario } = abrirApp(caminhos.inicio);
    await usuario.click(await screen.findByRole('tab', { name: 'Lixeira (2)' }));
    const lista = await screen.findByRole('list', { name: 'Cardápios na Lixeira' });
    const comModelo = within(lista).getByRole('heading', { name: 'Com modelo' }).closest('li') as HTMLElement;
    await waitFor(() => expect(comModelo.querySelector('[data-capa="modelo-01"]')).not.toBeNull());
    expect(comModelo.querySelector('[data-capa] [aria-label="Foto da capa"]')).not.toBeNull();
    const semModelo = within(lista).getByRole('heading', { name: 'Sem modelo' }).closest('li') as HTMLElement;
    expect(semModelo.querySelector('[data-capa]')).toBeNull();
    expect(semModelo.querySelector('svg.lucide-utensils-crossed')).not.toBeNull();
    // A capa veio do cardápio da lista: nenhum pedido do cardápio apagado (que, aliás, já não está em /api/cardapios)
    expect(api.pedidos.filter((pedido) => pedido.startsWith('GET /api/cardapios/'))).toEqual([]);
    expect(api.pedidos).toContain('GET /api/lixeira');
  });
});

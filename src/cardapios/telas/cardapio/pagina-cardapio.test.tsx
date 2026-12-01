import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ALMOCO_TIPO_2, cardapioDeTeste } from '@/cardapios/testes/catalogo-gravado';
import { abrirApp, passoAberto, prepararApi } from '../testes-apoio/telas-apoio';
import { BUFFET_PADRAO } from '@/cardapios/nucleo/buffet';
import type { Etapa } from '@/cardapios/nucleo/comandos/tipos';
import { FALTA_O_NOME_DO_CLIENTE } from '../proposta/proposta';
import { caminhos } from '../caminhos'; // MUDANÇA NO REGRA+

/** O estado do salvamento, no topo do editor (o primeiro "status" da tela; os avisos de informação vêm depois). */
const estado = () => screen.getAllByRole('status')[0];
const pedidosDeGravacao = (pedidos: string[]) => pedidos.filter((pedido) => pedido.startsWith('PUT /api/cardapios/'));

/** Os botões do rodapé dos passos, na ordem. */
const botoesDoRodape = () =>
  within(screen.getByRole('contentinfo'))
    .getAllByRole('button')
    .map((botao) => botao.textContent?.trim());

/** Os 6 passos do fluxo de 02/10/2026 (sem a Estrutura), na ordem da trilha. */
const PASSOS = ['1. Modelo', '2. Serviços', '3. Formato', '4. Itens', '5. Planilha', '6. Finalizar'];

/**
 * Almoço Tipo 2 com uma salada (o cardápio montado antes do fluxo de 30/09/2026: o serviço da base e um formato só),
 * aberto no passo pedido; com o Modelo 02 escolhido, a não ser que se peça sem.
 */
const almocoNoPasso = (etapa: Etapa, comModelo = true, id = 'cardapio-1') =>
  cardapioDeTeste(
    [
      ...ALMOCO_TIPO_2,
      { tipo: 'adicionarItem', secaoId: 'id-1', produtoId: 'aj-141' },
      ...(comModelo ? [{ tipo: 'escolherTemplate', templateId: 'modelo-01', buffet: BUFFET_PADRAO } as const] : []),
      { tipo: 'irParaEtapa', etapa },
    ],
    { id, nome: 'Festa de 15 anos' },
  );

/** Troca o nome do cardápio no passo Serviços (Dados e serviços). */
async function trocarNome(usuario: ReturnType<typeof abrirApp>['usuario'], novoNome: string) {
  const nome = await screen.findByRole('textbox', { name: 'Nome do cardápio' });
  await usuario.clear(nome);
  await usuario.type(nome, novoNome);
  await usuario.tab();
}

describe('página do cardápio', () => {
  it('"Novo cardápio" abre o passo Modelo; o cardápio é montado até os Itens (modelo, serviço, formato da Regra 3, item) e salvo sozinho', async () => {
    const api = prepararApi();
    const { usuario, endereco } = abrirApp(caminhos.inicio);

    await usuario.click(await screen.findByRole('button', { name: 'Criar novo cardápio' }));
    await passoAberto('1. Modelo', 'Escolher o modelo'); // MUDANÇA NO REGRA+: o título saiu do corpo (vai no cabeçalho do app); o passo aberto é o da trilha
    expect(endereco()).toBe('/cardapios/cardapio-novo-1');
    expect(screen.getByRole('navigation', { name: 'Etapas do cardápio' })).toBeInTheDocument();
    expect(within(screen.getByRole('navigation', { name: 'Etapas do cardápio' })).getAllByRole('button').map((botao) => botao.textContent)).toEqual(PASSOS);
    expect(screen.getByRole('button', { name: '1. Modelo' })).toHaveAttribute('aria-current', 'step');
    expect(screen.getByRole('contentinfo')).not.toHaveTextContent(/convidado/);
    // Sem modelo, a tela diz o que fazer; escolhido, o rodapé só aparece quando o cardápio já tem serviços
    expect(screen.getByText('Escolha um modelo para seguir.')).toBeInTheDocument();
    await usuario.click(screen.getByRole('button', { name: 'Modelo 02' }));
    expect(screen.getByRole('button', { name: 'Modelo 02' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.queryByText(/O que o Modelo/)).not.toBeInTheDocument();
    expect(screen.queryByRole('list', { name: 'Serviços deste cardápio' })).not.toBeInTheDocument();

    await usuario.click(screen.getByRole('button', { name: 'Continuar' }));
    await passoAberto('2. Serviços', 'Dados e serviços'); // MUDANÇA NO REGRA+: o título saiu do corpo (vai no cabeçalho do app); o passo aberto é o da trilha
    const nome = screen.getByRole('textbox', { name: 'Nome do cardápio' });
    await usuario.clear(nome);
    await usuario.type(nome, 'Almoço da diretoria');
    await usuario.tab();
    expect(screen.getByText('Almoço da diretoria', { selector: 'p' })).toBeInTheDocument();
    // O número de convidados não faz parte da criação do cardápio base
    expect(screen.queryByRole('textbox', { name: 'Convidados' })).not.toBeInTheDocument();
    // O buffet é o mesmo em todos os cardápios: fica em "Meu buffet", não aqui (pedido de 01/10/2026)
    expect(screen.queryByRole('region', { name: 'Buffet deste cardápio' })).not.toBeInTheDocument();
    // O "Jantar" do modelo entra na lista como o Almoço/Jantar da base (pedido de 02/10/2026)
    await usuario.click(screen.getByRole('checkbox', { name: 'Almoço/Jantar' }));
    expect(screen.getByRole('checkbox', { name: 'Almoço/Jantar' })).toBeChecked();
    expect(screen.getByRole('checkbox', { name: 'Almoço/Jantar' }).closest('li')).toHaveTextContent('Ainda sem formato');

    await usuario.click(screen.getByRole('button', { name: 'Continuar' }));
    await passoAberto('3. Formato', 'Formato de cada serviço'); // MUDANÇA NO REGRA+: o título saiu do corpo (vai no cabeçalho do app); o passo aberto é o da trilha
    const servicos = screen.getByRole('navigation', { name: 'Serviços do cardápio' });
    expect(within(servicos).getAllByRole('button').map((botao) => botao.textContent)).toEqual(['Almoço/Jantara escolher']);
    // Só os formatos de Almoço/Jantar (pedido de 01/10/2026): um "Tipo 2" só, o de Almoço/Jantar; o serviço é a própria família, e o título não a repete
    expect(screen.getByRole('heading', { name: 'Formato de Almoço/Jantar' })).toBeInTheDocument();
    expect(screen.queryByText(/· família/)).not.toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /^Tipo \d$/ }).map((botao) => botao.textContent)).toEqual(['Tipo 1', 'Tipo 2', 'Tipo 3', 'Tipo 4']);
    expect(screen.queryByText(/Coffee break/)).not.toBeInTheDocument();
    const tipo2 = screen.getByRole('button', { name: 'Tipo 2' });
    expect(tipo2.closest('[data-cartao]')).toHaveTextContent('2 entradas');
    await usuario.click(tipo2);
    expect(tipo2).toHaveAttribute('aria-pressed', 'true');
    expect(within(servicos).getAllByRole('button').map((botao) => botao.textContent)).toEqual(['Almoço/JantarTipo 2']);
    await usuario.click(screen.getByRole('button', { name: 'Continuar' }));

    await passoAberto('4. Itens', 'Itens do cardápio'); // MUDANÇA NO REGRA+: o título saiu do corpo (vai no cabeçalho do app); o passo aberto é o da trilha
    const jantar = screen.getByRole('region', { name: 'Título: Almoço/Jantar' });
    const entradas = within(jantar).getByRole('region', { name: 'Entradas' });
    // Nos Itens, os convidados servem para simular as quantidades e os custos
    expect(screen.getByText('Convidados (para simular)')).toBeInTheDocument();
    await usuario.type(screen.getByRole('textbox', { name: 'Convidados' }), '100');
    await usuario.tab();
    await usuario.click(within(entradas).getByRole('button', { name: 'Adicionar item' }));
    await usuario.click(within(entradas).getByRole('button', { name: 'Adicionar: Salada Caprese' }));
    expect(screen.queryByRole('button', { name: 'Salvar' })).not.toBeInTheDocument();

    await waitFor(() => expect(api.cardapios.get('cardapio-novo-1')?.secoes[0]?.itens).toHaveLength(1), { timeout: 3_000 });
    expect(api.cardapios.get('cardapio-novo-1')).toMatchObject({
      nome: 'Almoço da diretoria',
      convidados: 100,
      fluxo: 3,
      servicoId: null,
      tipoId: null,
      servicos: [expect.objectContaining({ id: 'almoco-jantar', nome: 'Almoço/Jantar', familia: 'almoco-jantar', formatoId: 'almoco-jantar-tipo-2', formatoNome: 'Tipo 2' })],
      proposta: expect.objectContaining({ templateId: 'modelo-01' }),
      etapa: 4,
    });
    expect(api.cardapios.get('cardapio-novo-1')?.ultimoCalculo?.porConvidado).toBeCloseTo(63.391833, 5);
    await waitFor(() => expect(estado()).toHaveTextContent(/^Salvo$/));
    expect(new Set(pedidosDeGravacao(api.pedidos))).toEqual(new Set(['PUT /api/cardapios/cardapio-novo-1']));
  }, 90_000); // MUDANÇA NO REGRA+: 7 s sozinho; sob a carga da suíte inteira chegou a estourar os 30 s do gerador

  it('desfazer e refazer só pelo teclado (Ctrl+Z e Ctrl+Y), sem botões no topo e sem mudar a etapa aberta', async () => {
    prepararApi([
      cardapioDeTeste([...ALMOCO_TIPO_2, { tipo: 'adicionarItem', secaoId: 'id-1', produtoId: 'aj-141' }, { tipo: 'irParaEtapa', etapa: 4 }], {
        id: 'cardapio-1',
      }),
    ]);
    const { usuario } = abrirApp('/cardapios/cardapio-1');

    const quantidade = await screen.findByRole('textbox', { name: 'Quantidade de Salada Caprese' });
    // O topo não tem mais os botões de desfazer e refazer
    expect(screen.queryByRole('button', { name: 'Desfazer' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Refazer' })).not.toBeInTheDocument();
    // Sem nada para desfazer, Ctrl+Z não muda nada
    await usuario.keyboard('{Control>}z{/Control}');
    expect(quantidade).toHaveValue('3');
    await usuario.clear(quantidade);
    await usuario.type(quantidade, '4');
    await usuario.tab();
    await usuario.click(screen.getByRole('button', { name: '5. Planilha' }));
    expect(await screen.findByRole('button', { name: 'Sobre Planilha final' })).toBeInTheDocument(); // MUDANÇA NO REGRA+: o título virou a InfoDica

    expect(screen.queryByRole('button', { name: 'Desfazer' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Refazer' })).not.toBeInTheDocument();
    await usuario.keyboard('{Control>}z{/Control}');
    expect(screen.getByRole('button', { name: 'Sobre Planilha final' })).toBeInTheDocument(); // MUDANÇA NO REGRA+: o título virou a InfoDica
    expect(screen.getByRole('textbox', { name: 'Quantidade de Salada Caprese' })).toHaveValue('3');
    await usuario.keyboard('{Control>}y{/Control}');
    expect(screen.getByRole('textbox', { name: 'Quantidade de Salada Caprese' })).toHaveValue('4');
    // Sem nada para refazer, Ctrl+Y não muda nada
    await usuario.keyboard('{Control>}y{/Control}');
    expect(screen.getByRole('textbox', { name: 'Quantidade de Salada Caprese' })).toHaveValue('4');

    await usuario.keyboard('{Control>}z{/Control}');
    expect(screen.getByRole('textbox', { name: 'Quantidade de Salada Caprese' })).toHaveValue('3');
    await usuario.keyboard('{Control>}y{/Control}');
    expect(screen.getByRole('textbox', { name: 'Quantidade de Salada Caprese' })).toHaveValue('4');
    // dentro de um campo, Ctrl+Z é do próprio texto
    await usuario.click(screen.getByRole('textbox', { name: 'Unidade de Salada Caprese' }));
    await usuario.keyboard('{Control>}z{/Control}');
    expect(screen.getByRole('textbox', { name: 'Quantidade de Salada Caprese' })).toHaveValue('4');
  });

  // MUDANÇA NO REGRA+: precisa de um passo que ainda não veio. Volta na parte 3 (Finalizar).
  it.skip('"Salvar e concluir" no passo 6 de um cardápio pronto salva, fecha a tela e volta para a lista dos cardápios', async () => {
    const api = prepararApi([almocoNoPasso(6)]);
    expect(api.cardapios.get('cardapio-1')?.status).toBe('rascunho');
    const { usuario, endereco } = abrirApp('/cardapios/cardapio-1');

    await usuario.click(await screen.findByRole('button', { name: 'Salvar e concluir' }));
    await waitFor(() => expect(endereco()).toBe(caminhos.inicio));
    expect(api.cardapios.get('cardapio-1')?.status).toBe('pronto');
    expect(pedidosDeGravacao(api.pedidos)).toContain('PUT /api/cardapios/cardapio-1');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    // A lista abre nos cardápios prontos, com o cardápio concluído
    expect(await screen.findByRole('tab', { name: 'Cardápios prontos (1)' })).toHaveAttribute('aria-selected', 'true');
    expect(await screen.findByText('Festa de 15 anos')).toBeInTheDocument();
    expect(screen.queryByText('Em edição')).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Voltar para Meus cardápios' })).not.toBeInTheDocument();
    expect(api.lixeira.size).toBe(0);
  }, 20_000);

  // MUDANÇA NO REGRA+: precisa de um passo que ainda não veio. Volta na parte 3 (Finalizar).
  it.skip('"Concluir" no rodapé do passo 6 faz o mesmo que o "Salvar e concluir" do alto: conclui, salva, fecha a tela e volta para a lista dos cardápios', async () => {
    const api = prepararApi([almocoNoPasso(6)]);
    expect(api.cardapios.get('cardapio-1')?.status).toBe('rascunho');
    const { usuario, endereco } = abrirApp('/cardapios/cardapio-1');

    // O botão do alto continua; o rodapé do último passo tem o "Voltar" e o "Concluir", sem o "Continuar"
    expect(await screen.findByRole('button', { name: 'Salvar e concluir' })).toBeInTheDocument();
    expect(botoesDoRodape()).toEqual(['Voltar', 'Concluir']);
    await usuario.click(within(screen.getByRole('contentinfo')).getByRole('button', { name: 'Concluir' }));
    await waitFor(() => expect(endereco()).toBe(caminhos.inicio));
    expect(api.cardapios.get('cardapio-1')?.status).toBe('pronto');
    expect(pedidosDeGravacao(api.pedidos)).toContain('PUT /api/cardapios/cardapio-1');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    // A lista abre nos cardápios prontos, com o cardápio concluído
    expect(await screen.findByRole('tab', { name: 'Cardápios prontos (1)' })).toHaveAttribute('aria-selected', 'true');
    expect(await screen.findByText('Festa de 15 anos')).toBeInTheDocument();
    expect(screen.queryByText('Em edição')).not.toBeInTheDocument();
    expect(api.lixeira.size).toBe(0);
  }, 20_000);

  // MUDANÇA NO REGRA+: precisa de um passo que ainda não veio. Volta na parte 3 (Finalizar).
  it.skip('"Concluir" no rodapé da proposta de um cliente pede o nome dele, como o do alto: sem o nome, avisa, não conclui e não sai da tela; com o nome, conclui e vai para a lista das propostas', async () => {
    const doCliente = { ...almocoNoPasso(6), id: 'p1', uso: 'cliente' as const, baseId: 'festa', baseNome: 'Festa de 15 anos' };
    const api = prepararApi([doCliente]);
    const semNome = abrirApp('/cardapios/p1');
    expect(await screen.findByRole('button', { name: 'Salvar e concluir' })).toBeInTheDocument();
    // Ao entrar, nada é cobrado
    expect(screen.queryByText(FALTA_O_NOME_DO_CLIENTE)).not.toBeInTheDocument();
    await semNome.usuario.click(within(screen.getByRole('contentinfo')).getByRole('button', { name: 'Concluir' }));
    expect(screen.getByText(FALTA_O_NOME_DO_CLIENTE)).toBeInTheDocument();
    // Não conclui nem sai da tela
    expect(semNome.endereco()).toBe('/cardapios/p1');
    expect(screen.getByRole('heading', { name: 'Finalizar proposta' })).toBeInTheDocument();
    expect(api.cardapios.get('p1')?.status).toBe('rascunho');
    expect(pedidosDeGravacao(api.pedidos)).toEqual([]);
    // O botão do alto dá o mesmo aviso, um só
    await semNome.usuario.click(screen.getByRole('button', { name: 'Salvar e concluir' }));
    expect(screen.getAllByText(FALTA_O_NOME_DO_CLIENTE)).toHaveLength(1);
    expect(api.cardapios.get('p1')?.status).toBe('rascunho');
    semNome.unmount();

    const comNome = prepararApi([{ ...doCliente, evento: { cliente: 'Ana Souza' } }]);
    const { usuario, endereco } = abrirApp('/cardapios/p1');
    await screen.findByRole('button', { name: 'Salvar e concluir' });
    await usuario.click(within(screen.getByRole('contentinfo')).getByRole('button', { name: 'Concluir' }));
    await waitFor(() => expect(endereco()).toBe(caminhos.inicio));
    expect(comNome.cardapios.get('p1')).toMatchObject({ status: 'pronto', evento: { cliente: 'Ana Souza' } });
    expect(screen.queryByText(FALTA_O_NOME_DO_CLIENTE)).not.toBeInTheDocument();
    expect(await screen.findByRole('tab', { name: 'Propostas de clientes (1)' })).toHaveAttribute('aria-selected', 'true');
  }, 30_000);

  // MUDANÇA NO REGRA+: precisa de um passo que ainda não veio. Volta na parte 3 (Finalizar).
  it.skip('o rodapé só tem "Concluir" no passo 6, e com o modelo escolhido: nos passos 1 a 5 e no passo 6 sem modelo, não', async () => {
    prepararApi([almocoNoPasso(1), almocoNoPasso(6, false, 'sem-modelo')]);
    const comModelo = abrirApp('/cardapios/cardapio-1');
    for (const passo of PASSOS.slice(0, 5)) {
      await comModelo.usuario.click(await screen.findByRole('button', { name: passo }));
      expect(screen.getByRole('button', { name: passo })).toHaveAttribute('aria-current', 'step');
      expect(botoesDoRodape()).not.toContain('Concluir');
      expect(botoesDoRodape()).toContain('Continuar');
      expect(screen.queryByRole('button', { name: 'Concluir' })).not.toBeInTheDocument();
    }
    // No passo 6, com o modelo, o "Concluir" entra no lugar do "Continuar"
    await comModelo.usuario.click(screen.getByRole('button', { name: '6. Finalizar' }));
    expect(await screen.findByRole('button', { name: 'Salvar e concluir' })).toBeInTheDocument();
    expect(botoesDoRodape()).toEqual(['Voltar', 'Concluir']);
    // Voltar ao passo 5 tira o "Concluir" de novo
    await comModelo.usuario.click(within(screen.getByRole('contentinfo')).getByRole('button', { name: 'Voltar' }));
    expect(await screen.findByRole('button', { name: 'Sobre Planilha final' })).toBeInTheDocument(); // MUDANÇA NO REGRA+: o título virou a InfoDica
    expect(screen.getByRole('button', { name: '5. Planilha' })).toHaveAttribute('aria-current', 'step');
    expect(botoesDoRodape()).toEqual(['Voltar', 'Continuar']);
    comModelo.unmount();

    // Passo 6 sem modelo: não há o que concluir, nem no alto nem no rodapé
    abrirApp('/cardapios/sem-modelo');
    expect(await screen.findByRole('button', { name: 'Escolher o modelo' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Salvar e concluir' })).not.toBeInTheDocument();
    expect(botoesDoRodape()).toEqual(['Voltar']);
  }, 30_000);

  it('o cardápio montado antes com o Coffee break mostra, no passo 3, os formatos desse serviço da base, e os Itens montam as partes dele', async () => {
    prepararApi([cardapioDeTeste([{ tipo: 'escolherServico', servicoId: 'coffee-break' }, { tipo: 'irParaEtapa', etapa: 3 }], { id: 'cardapio-1' })]);
    const { usuario } = abrirApp('/cardapios/cardapio-1');

    await passoAberto('3. Formato'); // MUDANÇA NO REGRA+: o título saiu do corpo (vai no cabeçalho do app); o passo aberto é o da trilha
    // O serviço da base é o primeiro (e único) da lista de serviços, ainda sem formato
    expect(within(screen.getByRole('navigation', { name: 'Serviços do cardápio' })).getAllByRole('button').map((botao) => botao.textContent)).toEqual([
      'Coffee break / Welcome coffeea escolher',
    ]);
    expect(screen.getByRole('list', { name: 'Partes do Tipo 1' })).toHaveTextContent('Café, leite, chá');
    expect(screen.queryByText(/^Na estrutura, você também pode adicionar/)).not.toBeInTheDocument();
    await usuario.click(screen.getByRole('button', { name: 'Tipo 1' }));
    expect(within(screen.getByRole('navigation', { name: 'Serviços do cardápio' })).getAllByRole('button').map((botao) => botao.textContent)).toEqual([
      'Coffee break / Welcome coffeeTipo 1',
    ]);
    await usuario.click(screen.getByRole('button', { name: '4. Itens' }));
    expect(await screen.findByRole('region', { name: 'Página 1: Coffee break / Welcome coffee' })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Café, leite, chá' })).toBeInTheDocument();
  });

  it('clicar de novo no tipo já escolhido não faz nada', async () => {
    prepararApi([cardapioDeTeste([ALMOCO_TIPO_2[0], { tipo: 'irParaEtapa', etapa: 3 }], { id: 'cardapio-1' })]);
    const { usuario } = abrirApp('/cardapios/cardapio-1');

    await passoAberto('3. Formato'); // MUDANÇA NO REGRA+: o título saiu do corpo (vai no cabeçalho do app); o passo aberto é o da trilha
    await usuario.click(screen.getByRole('button', { name: 'Tipo 2' }));
    expect(screen.getByRole('button', { name: 'Tipo 2' })).toHaveAttribute('aria-pressed', 'true');
    await usuario.click(screen.getByRole('button', { name: 'Tipo 2' }));

    // um Ctrl+Z só: o cardápio volta a ficar sem tipo escolhido
    await usuario.keyboard('{Control>}z{/Control}');
    expect(screen.queryAllByRole('button', { pressed: true })).toEqual([]);
    // e não sobra nada para desfazer: outro Ctrl+Z não muda a tela
    await usuario.keyboard('{Control>}z{/Control}');
    expect(screen.queryAllByRole('button', { pressed: true })).toEqual([]);
    await passoAberto('3. Formato'); // MUDANÇA NO REGRA+: o título saiu do corpo (vai no cabeçalho do app); o passo aberto é o da trilha
  });

  it('no cardápio do zero montado antes (com partes), o passo 3 inclui e tira partes; o cardápio sem nada manda escolher os serviços', async () => {
    prepararApi([
      cardapioDeTeste([{ tipo: 'definirSecoesLivres', blocosIds: ['aj-massas'] }, { tipo: 'irParaEtapa', etapa: 3 }], { id: 'cardapio-1' }),
      cardapioDeTeste([{ tipo: 'irParaEtapa', etapa: 3 }], { id: 'vazio' }),
    ]);
    const doZero = abrirApp('/cardapios/cardapio-1');

    expect(await screen.findByRole('button', { name: 'Sobre Escolher as partes' })).toBeInTheDocument(); // MUDANÇA NO REGRA+: o título virou a InfoDica
    expect(screen.getByRole('heading', { name: 'Da planilha Coffee break' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Massas' })).toHaveAttribute('aria-pressed', 'true');
    const risotos = screen.getByRole('button', { name: 'Risotos' });
    expect(risotos.parentElement).toHaveTextContent('Risotos11 produtos · escolha 1');
    await doZero.usuario.click(risotos);
    expect(risotos).toHaveAttribute('aria-pressed', 'true');
    expect(risotos.parentElement).toHaveTextContent('Incluída');
    expect(screen.getByRole('button', { name: 'Bolos' }).parentElement).toHaveTextContent('13 produtos · 100 g por pessoa');

    await doZero.usuario.click(screen.getByRole('button', { name: '4. Itens' }));
    const parte = await screen.findByRole('region', { name: 'Risotos' });
    expect(within(parte).getByText('Falta escolher 1')).toBeInTheDocument();

    await doZero.usuario.click(screen.getByRole('button', { name: '3. Formato' }));
    await doZero.usuario.click(await screen.findByRole('button', { name: 'Risotos' }));
    expect(screen.getByRole('button', { name: 'Risotos' })).toHaveAttribute('aria-pressed', 'false');
    doZero.unmount();

    // O cardápio novo sem serviços (e sem partes) não escolhe partes: escolhe os serviços do modelo
    const { usuario } = abrirApp('/cardapios/vazio');
    await passoAberto('3. Formato'); // MUDANÇA NO REGRA+: o título saiu do corpo (vai no cabeçalho do app); o passo aberto é o da trilha
    expect(screen.getByText(/Escolha os serviços deste cardápio no passo 2/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Sobre Escolher as partes' })).not.toBeInTheDocument(); // MUDANÇA NO REGRA+
    await usuario.click(screen.getByRole('button', { name: 'Ir para Serviços' }));
    await passoAberto('2. Serviços', 'Dados e serviços'); // MUDANÇA NO REGRA+: o título saiu do corpo (vai no cabeçalho do app); o passo aberto é o da trilha
    expect(screen.getByRole('button', { name: '2. Serviços' })).toHaveAttribute('aria-current', 'step');
  });

  // MUDANÇA NO REGRA+: precisa de um passo que ainda não veio. Volta na parte 3 (Finalizar).
  it.skip('passo 6 sem modelo manda escolher no passo 1; escolhido o modelo, o passo 6 abre o editor da proposta', async () => {
    const api = prepararApi([cardapioDeTeste([...ALMOCO_TIPO_2, { tipo: 'irParaEtapa', etapa: 6 }], { id: 'cardapio-1' })]);
    const { usuario } = abrirApp('/cardapios/cardapio-1');

    expect(await screen.findByRole('heading', { name: 'Finalizar proposta' })).toBeInTheDocument();
    expect(screen.getByText('Escolha um modelo no passo 1 para montar as páginas.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Continuar' })).not.toBeInTheDocument();
    await usuario.click(screen.getByRole('button', { name: 'Escolher o modelo' }));

    await passoAberto('1. Modelo', 'Escolher o modelo'); // MUDANÇA NO REGRA+: o título saiu do corpo (vai no cabeçalho do app); o passo aberto é o da trilha
    expect(screen.getByRole('button', { name: '1. Modelo' })).toHaveAttribute('aria-current', 'step');
    const modelo01 = screen.getByRole('button', { name: 'Modelo 01' });
    expect(modelo01).toHaveAttribute('aria-pressed', 'false');
    await usuario.click(modelo01);
    expect(modelo01).toHaveAttribute('aria-pressed', 'true');
    expect(modelo01.parentElement).toHaveTextContent('Escolhido');

    await usuario.click(screen.getByRole('button', { name: '6. Finalizar' }));
    expect(await screen.findByRole('heading', { name: 'Finalizar proposta' })).toBeInTheDocument();
    // A proposta começou com os textos dos modelos
    expect(screen.getByRole('textbox', { name: 'Frase' })).toHaveValue('Muito mais que comida, são pequenos sonhos em pedaços');
    expect(screen.getByRole('button', { name: 'Baixar PDF' })).toBeInTheDocument();
    // "Modelo 01" é a carta (do Word)
    await waitFor(() => expect(api.cardapios.get('cardapio-1')?.proposta.templateId).toBe('modelo-carta'), { timeout: 3_000 });
  });

  it('sair sem mudanças não pergunta nem grava', async () => {
    const api = prepararApi([cardapioDeTeste([], { id: 'cardapio-1' })]);
    const { usuario, endereco } = abrirApp('/cardapios/cardapio-1');

    await passoAberto('1. Modelo', 'Escolher o modelo'); // MUDANÇA NO REGRA+: o título saiu do corpo (vai no cabeçalho do app); o passo aberto é o da trilha
    expect(estado()).toHaveTextContent(/^Salvo$/);
    // O salvamento é automático: não há botão "Salvar" no topo
    expect(screen.queryByRole('button', { name: 'Salvar' })).not.toBeInTheDocument();

    await usuario.click(screen.getByRole('link', { name: 'Meus cardápios' }));
    await waitFor(() => expect(endereco()).toBe(caminhos.inicio));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(pedidosDeGravacao(api.pedidos)).toEqual([]);
    expect(api.cardapios.has('cardapio-1')).toBe(true);
    expect(api.lixeira.size).toBe(0);
  });

  it('cada mudança é salva sozinha depois de uma pausa, até a troca de passo', async () => {
    const api = prepararApi([cardapioDeTeste([{ tipo: 'irParaEtapa', etapa: 2 }], { id: 'cardapio-1' })]);
    const { usuario } = abrirApp('/cardapios/cardapio-1');

    await trocarNome(usuario, 'Almoço da diretoria');
    expect(estado()).toHaveTextContent('Salvando…');
    await waitFor(() => expect(api.cardapios.get('cardapio-1')?.nome).toBe('Almoço da diretoria'), { timeout: 3_000 });
    await waitFor(() => expect(estado()).toHaveTextContent(/^Salvo$/));

    await usuario.click(screen.getByRole('button', { name: '3. Formato' }));
    expect(estado()).toHaveTextContent('Salvando…');
    await waitFor(() => expect(api.cardapios.get('cardapio-1')?.etapa).toBe(3), { timeout: 3_000 });
    await waitFor(() => expect(estado()).toHaveTextContent(/^Salvo$/));
  });

  it('com mudanças por salvar, sair salva sozinho e não pergunta', async () => {
    const api = prepararApi([cardapioDeTeste([{ tipo: 'irParaEtapa', etapa: 2 }], { id: 'cardapio-1' })]);
    const { usuario, endereco } = abrirApp('/cardapios/cardapio-1');

    await trocarNome(usuario, 'Almoço da diretoria');
    expect(estado()).toHaveTextContent('Salvando…');
    expect(pedidosDeGravacao(api.pedidos)).toEqual([]);

    await usuario.click(screen.getByRole('link', { name: 'Meus cardápios' }));
    await waitFor(() => expect(endereco()).toBe(caminhos.inicio));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(api.cardapios.get('cardapio-1')?.nome).toBe('Almoço da diretoria');
    expect(pedidosDeGravacao(api.pedidos)).toEqual(['PUT /api/cardapios/cardapio-1']);
    // Não é recém-criado: continua guardado, fora da Lixeira
    expect(api.pedidos).not.toContain('DELETE /api/cardapios/cardapio-1');
    expect(api.lixeira.size).toBe(0);
  });

  // O cardápio novo só fica se for concluído (pedido de 01/10/2026): sair antes pergunta, e "Sair mesmo assim" o descarta
  it('o cardápio recém-criado em que ninguém mexeu pergunta ao sair: "Continuar aqui" fica; "Sair mesmo assim" o tira da lista e da Lixeira', async () => {
    const api = prepararApi();
    const { usuario, endereco } = abrirApp(caminhos.inicio);

    await usuario.click(await screen.findByRole('button', { name: 'Criar novo cardápio' }));
    await passoAberto('1. Modelo', 'Escolher o modelo'); // MUDANÇA NO REGRA+: o título saiu do corpo (vai no cabeçalho do app); o passo aberto é o da trilha
    expect(api.cardapios.has('cardapio-novo-1')).toBe(true);
    expect(estado()).toHaveTextContent(/^Salvo$/);

    await usuario.click(screen.getByRole('link', { name: 'Meus cardápios' }));
    const aviso = await screen.findByRole('dialog');
    expect(within(aviso).getByRole('heading', { name: 'Sair sem concluir?' })).toBeInTheDocument();
    expect(aviso).toHaveTextContent('Este cardápio ainda não foi concluído: se você sair agora, não fica guardado. Deseja sair mesmo assim?');
    await usuario.click(within(aviso).getByRole('button', { name: 'Continuar aqui' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(endereco()).toBe('/cardapios/cardapio-novo-1');
    await passoAberto('1. Modelo', 'Escolher o modelo'); // MUDANÇA NO REGRA+: o título saiu do corpo (vai no cabeçalho do app); o passo aberto é o da trilha
    expect(api.cardapios.has('cardapio-novo-1')).toBe(true);
    expect(api.pedidos).not.toContain('DELETE /api/cardapios/cardapio-novo-1');

    await usuario.click(screen.getByRole('link', { name: 'Meus cardápios' }));
    await usuario.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Sair mesmo assim' }));
    await waitFor(() => expect(endereco()).toBe(caminhos.inicio));
    expect(api.cardapios.has('cardapio-novo-1')).toBe(false);
    expect(api.lixeira.size).toBe(0);
    expect(api.pedidos).toContain('DELETE /api/cardapios/cardapio-novo-1');
    expect(api.pedidos).toContain('GET /api/lixeira');
    expect(api.pedidos).toContain('DELETE /api/lixeira/cardapio-novo-1-apagado');
    expect(pedidosDeGravacao(api.pedidos)).toEqual([]);
    // MUDANÇA NO REGRA+: o título "Meus cardápios" saiu do corpo; a tela da lista se reconhece pelo botão do topo
    expect(await screen.findByRole('button', { name: 'Criar novo cardápio' })).toBeInTheDocument();
    // A lista é recarregada depois do descarte: o cardápio novo não aparece nela
    await waitFor(() => expect(screen.queryByText('Em edição')).not.toBeInTheDocument());
  }, 20_000);

  it('o cardápio recém-criado em que alguém mexeu (e já foi salvo sozinho) também pergunta ao sair; "Sair mesmo assim" o descarta', async () => {
    const api = prepararApi();
    const { usuario, endereco } = abrirApp(caminhos.inicio);

    await usuario.click(await screen.findByRole('button', { name: 'Criar novo cardápio' }));
    await usuario.click(await screen.findByRole('button', { name: 'Modelo 02' }));
    await usuario.click(screen.getByRole('button', { name: 'Continuar' }));
    await trocarNome(usuario, 'Almoço da diretoria');
    // Enquanto se edita, o salvamento automático continua gravando
    await waitFor(() => expect(api.cardapios.get('cardapio-novo-1')?.nome).toBe('Almoço da diretoria'), { timeout: 3_000 });
    await waitFor(() => expect(estado()).toHaveTextContent(/^Salvo$/));
    expect(api.cardapios.get('cardapio-novo-1')?.proposta.templateId).toBe('modelo-01');

    await usuario.click(screen.getByRole('link', { name: 'Meus cardápios' }));
    const aviso = await screen.findByRole('dialog');
    expect(within(aviso).getByRole('heading', { name: 'Sair sem concluir?' })).toBeInTheDocument();
    await usuario.click(within(aviso).getByRole('button', { name: 'Sair mesmo assim' }));
    await waitFor(() => expect(endereco()).toBe(caminhos.inicio));
    expect(api.cardapios.has('cardapio-novo-1')).toBe(false);
    expect(api.lixeira.size).toBe(0);
    expect(api.pedidos).toContain('DELETE /api/cardapios/cardapio-novo-1');
  }, 20_000);

  it('só andar pelos passos no cardápio recém-criado também pergunta ao sair', async () => {
    const api = prepararApi();
    const { usuario, endereco } = abrirApp(caminhos.inicio);

    await usuario.click(await screen.findByRole('button', { name: 'Criar novo cardápio' }));
    await passoAberto('1. Modelo', 'Escolher o modelo'); // MUDANÇA NO REGRA+: o título saiu do corpo (vai no cabeçalho do app); o passo aberto é o da trilha
    await usuario.click(screen.getByRole('button', { name: 'Continuar' }));
    await passoAberto('2. Serviços', 'Dados e serviços'); // MUDANÇA NO REGRA+: o título saiu do corpo (vai no cabeçalho do app); o passo aberto é o da trilha
    await waitFor(() => expect(api.cardapios.get('cardapio-novo-1')?.etapa).toBe(2), { timeout: 3_000 });

    await usuario.click(screen.getByRole('link', { name: 'Meus cardápios' }));
    expect(within(await screen.findByRole('dialog')).getByRole('heading', { name: 'Sair sem concluir?' })).toBeInTheDocument();
    await usuario.click(screen.getByRole('button', { name: 'Sair mesmo assim' }));
    await waitFor(() => expect(endereco()).toBe(caminhos.inicio));
    await waitFor(() => expect(api.cardapios.has('cardapio-novo-1')).toBe(false));
    await waitFor(() => expect(api.lixeira.size).toBe(0));
  });

  // MUDANÇA NO REGRA+: precisa de um passo que ainda não veio. Volta na parte 3 (Finalizar).
  it.skip('depois de "Concluir", o cardápio recém-criado fica na lista e sair não pergunta mais, nem ao abri-lo de novo', async () => {
    const api = prepararApi();
    const { usuario, endereco } = abrirApp(caminhos.inicio);

    await usuario.click(await screen.findByRole('button', { name: 'Criar novo cardápio' }));
    await usuario.click(await screen.findByRole('button', { name: 'Modelo 02' }));
    await usuario.click(screen.getByRole('button', { name: '6. Finalizar' }));
    expect(await screen.findByRole('heading', { name: 'Finalizar proposta' })).toBeInTheDocument();
    await usuario.click(within(screen.getByRole('contentinfo')).getByRole('button', { name: 'Concluir' }));
    await waitFor(() => expect(endereco()).toBe(caminhos.inicio));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(api.cardapios.get('cardapio-novo-1')?.status).toBe('pronto');
    expect(api.pedidos).not.toContain('DELETE /api/cardapios/cardapio-novo-1');
    expect(api.lixeira.size).toBe(0);
    expect(await screen.findByRole('tab', { name: 'Cardápios prontos (1)' }, { timeout: 3_000 })).toHaveAttribute('aria-selected', 'true');

    // Aberto de novo, é um cardápio como os outros: sem mudanças, sair não pergunta
    await usuario.click(await screen.findByRole('link', { name: 'Abrir Novo cardápio' }));
    expect(await screen.findByRole('navigation', { name: 'Etapas do cardápio' })).toBeInTheDocument();
    await usuario.click(screen.getByRole('link', { name: 'Meus cardápios' }));
    await waitFor(() => expect(endereco()).toBe(caminhos.inicio));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(api.cardapios.get('cardapio-novo-1')?.status).toBe('pronto');
  }, 20_000);

  // MUDANÇA NO REGRA+: precisa de um passo que ainda não veio. Volta na parte 3 (Finalizar).
  it.skip('"Baixar PDF" do cardápio recém-criado não é barrado nem o descarta', async () => {
    const api = prepararApi();
    vi.stubGlobal('print', vi.fn());
    const { usuario, endereco } = abrirApp(caminhos.inicio);

    await usuario.click(await screen.findByRole('button', { name: 'Criar novo cardápio' }));
    await usuario.click(await screen.findByRole('button', { name: 'Modelo 02' }));
    await usuario.click(screen.getByRole('button', { name: '6. Finalizar' }));
    await usuario.click(await screen.findByRole('button', { name: 'Baixar PDF' }));
    await waitFor(() => expect(endereco()).toBe('/cardapios/cardapio-novo-1/imprimir'));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(api.cardapios.get('cardapio-novo-1')?.proposta.templateId).toBe('modelo-01');
    expect(api.pedidos).not.toContain('DELETE /api/cardapios/cardapio-novo-1');
    expect(await screen.findByRole('link', { name: 'Voltar ao cardápio' })).toHaveAttribute('href', '/cardapios/cardapio-novo-1');
  }, 20_000);

  it('com o salvamento falhando, mostra que não foi salvo e o motivo; sair pergunta; tentar de novo salva', async () => {
    const api = prepararApi([cardapioDeTeste([{ tipo: 'irParaEtapa', etapa: 2 }], { id: 'cardapio-1' })]);
    // MUDANÇA NO REGRA+: o servidor em memória (`interceptar`) no lugar do `fetch` trocado
    let semConexao = true;
    api.interceptar((_caminho, opcoes) => {
      if (semConexao && opcoes.method === 'PUT') throw new TypeError('fetch failed');
      return undefined;
    });
    const { usuario, endereco } = abrirApp('/cardapios/cardapio-1');

    await trocarNome(usuario, 'Almoço da diretoria');
    expect(await screen.findByRole('button', { name: 'Não salvo – tentar de novo' }, { timeout: 3_000 })).toBeInTheDocument();
    // MUDANÇA NO REGRA+: a mensagem é a da api do Regra+ (a do gerador mandava subir o servidor local)
    expect(screen.getByText('Não foi possível salvar: Não foi possível falar com o servidor.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Salvar' })).not.toBeInTheDocument();

    await usuario.click(screen.getByRole('link', { name: 'Meus cardápios' }));
    const dialogo = await screen.findByRole('dialog', { name: 'Sair sem salvar?' });
    expect(dialogo).toHaveTextContent('Você tem alterações pendentes (Não foi possível falar com o servidor.). Deseja sair mesmo assim?');

    await usuario.click(within(dialogo).getByRole('button', { name: 'Continuar aqui' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(endereco()).toBe('/cardapios/cardapio-1');
    await passoAberto('2. Serviços', 'Dados e serviços'); // MUDANÇA NO REGRA+: o título saiu do corpo (vai no cabeçalho do app); o passo aberto é o da trilha
    expect(screen.getByRole('textbox', { name: 'Nome do cardápio' })).toHaveValue('Almoço da diretoria');

    // Com a conexão de volta, o botão tenta de novo
    semConexao = false;
    await usuario.click(screen.getByRole('button', { name: 'Não salvo – tentar de novo' }));
    await waitFor(() => expect(estado()).toHaveTextContent(/^Salvo$/));
    expect(screen.queryByText(/^Não foi possível salvar/)).not.toBeInTheDocument();
    expect(api.cardapios.get('cardapio-1')?.nome).toBe('Almoço da diretoria');

    await usuario.click(screen.getByRole('link', { name: 'Meus cardápios' }));
    await waitFor(() => expect(endereco()).toBe(caminhos.inicio));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('com o salvamento falhando, "Sair mesmo assim" sai e nada é gravado', async () => {
    const api = prepararApi([cardapioDeTeste([{ tipo: 'irParaEtapa', etapa: 2 }], { id: 'cardapio-1' })]);
    const nomeGravado = api.cardapios.get('cardapio-1')?.nome;
    // MUDANÇA NO REGRA+: o servidor em memória (`interceptar`) no lugar do `fetch` trocado
    api.interceptar((_caminho, opcoes) => {
      if (opcoes.method === 'PUT') throw new TypeError('fetch failed');
      return undefined;
    });
    const { usuario, endereco } = abrirApp('/cardapios/cardapio-1');

    await trocarNome(usuario, 'Almoço da diretoria');
    await usuario.click(screen.getByRole('link', { name: 'Meus cardápios' }));
    const dialogo = await screen.findByRole('dialog', { name: 'Sair sem salvar?' });
    expect(endereco()).toBe('/cardapios/cardapio-1');

    await usuario.click(within(dialogo).getByRole('button', { name: 'Sair mesmo assim' }));
    await waitFor(() => expect(endereco()).toBe(caminhos.inicio));
    expect(api.cardapios.get('cardapio-1')?.nome).toBe(nomeGravado);
    expect(api.pedidos).not.toContain('DELETE /api/cardapios/cardapio-1');
    expect(api.lixeira.size).toBe(0);
  });

  it('avisa quando o cardápio não existe', async () => {
    prepararApi();
    abrirApp('/cardapios/nao-existe');
    expect(await screen.findByText('Este cardápio não existe ou foi arquivado.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Voltar para Meus cardápios' })).toHaveAttribute('href', caminhos.inicio);
  });
});

describe('o cardápio gravado antes do fluxo de 30/09/2026', () => {
  /** Almoço Tipo 2 com uma salada, gravado no fluxo de antes (Criar, Formato, Estrutura, Planilha, Layout, Finalizar). */
  const gravadoAntes = (etapa: Etapa) => ({ ...almocoNoPasso(etapa, true, 'antigo'), fluxo: 1 as const });

  it('gravado na Estrutura (passo 3 de antes), abre nos Itens (passo 4) com as partes e os itens, e continua a ser editado', async () => {
    const api = prepararApi([gravadoAntes(3)]);
    const { usuario } = abrirApp('/cardapios/antigo');

    await passoAberto('4. Itens', 'Itens do cardápio'); // MUDANÇA NO REGRA+: o título saiu do corpo (vai no cabeçalho do app); o passo aberto é o da trilha
    expect(screen.getByRole('button', { name: '4. Itens' })).toHaveAttribute('aria-current', 'step');
    // O conteúdo está inteiro: a página com o nome do serviço da base, as partes do Tipo 2 e o item
    expect(screen.getByRole('region', { name: 'Página 1: Almoço/Jantar' })).toBeInTheDocument();
    expect(screen.getAllByRole('region').map((parte) => parte.getAttribute('aria-label'))).toEqual([
      'Página 1: Almoço/Jantar',
      'Entradas',
      'Acompanhamentos',
      'Massa',
      'Molho da massa',
      'Proteínas',
      'Toppings',
    ]);
    expect(screen.getByRole('textbox', { name: 'Quantidade de Salada Caprese' })).toHaveValue('3');
    expect(screen.getByTestId('contexto-do-cardapio')).toHaveTextContent('Almoço/Jantar · Tipo 2 · 100 convidados');
    // Só abrir não grava: o arquivo continua como estava
    expect(estado()).toHaveTextContent(/^Salvo$/);
    expect(pedidosDeGravacao(api.pedidos)).toEqual([]);
    expect(api.cardapios.get('antigo')).toMatchObject({ fluxo: 1, etapa: 3 });

    // Continua a ser editado: um item a mais, gravado já no fluxo novo, com o passo novo
    const entradas = screen.getByRole('region', { name: 'Entradas' });
    await usuario.click(within(entradas).getByRole('button', { name: 'Adicionar item' }));
    await usuario.click(within(entradas).getByRole('button', { name: 'Adicionar: Mix de folhas' }));
    await waitFor(() => expect(api.cardapios.get('antigo')?.secoes[0]?.itens).toHaveLength(2), { timeout: 3_000 });
    expect(api.cardapios.get('antigo')).toMatchObject({ fluxo: 3, etapa: 4, servicoId: 'almoco-jantar', tipoId: 'almoco-jantar-tipo-2', servicos: [] });
    await waitFor(() => expect(estado()).toHaveTextContent(/^Salvo$/));
  });

  it('cada passo de antes abre na tela que corresponde a ele no fluxo novo', async () => {
    prepararApi([1, 2, 4, 5, 6].map((etapa) => ({ ...gravadoAntes(etapa as Etapa), id: `antigo-${etapa}` })));
    const esperado: Record<number, [string, string]> = {
      1: ['2. Serviços', 'Dados e serviços'],
      2: ['3. Formato', 'Escolher o formato'],
      4: ['5. Planilha', 'Planilha final'],
      5: ['1. Modelo', 'Escolher o modelo'],
      6: ['6. Finalizar', 'Finalizar proposta'],
    };
    for (const [etapa, [passo, titulo]] of Object.entries(esperado)) {
      const tela = abrirApp(`/cardapios/antigo-${etapa}`);
      // MUDANÇA NO REGRA+: o título saiu do corpo (e o passo 6 ainda não veio): vale o passo aberto da trilha
      await passoAberto(passo, etapa === '4' ? titulo : undefined);
      tela.unmount();
    }
  }, 30_000);

  it('o cardápio gravado no fluxo 2 (30/09/2026, com a Estrutura no passo 5) abre na tela equivalente: a Estrutura abre na Planilha', async () => {
    // Fluxo 2: 1 Modelo, 2 Serviços, 3 Formato, 4 Itens, 5 Estrutura, 6 Planilha, 7 Finalizar
    prepararApi([4, 5, 6, 7].map((etapa) => ({ ...almocoNoPasso(etapa === 7 ? 6 : (etapa as Etapa), true, `fluxo2-${etapa}`), fluxo: 2 as const, etapa: etapa as Etapa })));
    const esperado: Record<number, [string, string]> = {
      4: ['4. Itens', 'Itens do cardápio'],
      5: ['5. Planilha', 'Planilha final'],
      6: ['5. Planilha', 'Planilha final'],
      7: ['6. Finalizar', 'Finalizar proposta'],
    };
    for (const [etapa, [passo, infoDica]] of Object.entries(esperado)) {
      const tela = abrirApp(`/cardapios/fluxo2-${etapa}`);
      // MUDANÇA NO REGRA+: o título saiu do corpo (e o passo 6 ainda não veio): vale o passo aberto da trilha
      await passoAberto(passo, etapa !== '7' ? infoDica : undefined);
      // A trilha não tem a Estrutura
      expect(screen.queryByRole('button', { name: /Estrutura/ })).not.toBeInTheDocument();
      tela.unmount();
    }
  }, 30_000);

  it('no passo 2, o cardápio de antes mostra os serviços para marcar (os do modelo, com as famílias trocadas pelos da base, e o resto da base) e diz que as partes do serviço da base continuam', async () => {
    prepararApi([gravadoAntes(1)]);
    abrirApp('/cardapios/antigo');
    await passoAberto('2. Serviços', 'Dados e serviços'); // MUDANÇA NO REGRA+: o título saiu do corpo (vai no cabeçalho do app); o passo aberto é o da trilha
    expect(screen.getByRole('textbox', { name: 'Nome do cardápio' })).toHaveValue('Festa de 15 anos');
    expect(screen.getAllByRole('checkbox').map((caixa) => caixa.getAttribute('aria-label'))).toEqual([
      'Bebidas',
      'Coquetel',
      'Almoço/Jantar',
      'Sobremesas',
      'Lanche da madrugada',
      'Mesa de saída',
      'Coffee break / Welcome coffee',
      'Café da manhã',
      'Brunch',
      'Ilha gastronômica',
      'Prato quente volante',
      'Empratado',
    ]);
    // O Almoço/Jantar de antes é o serviço da base (cardapio.servicoId), não um serviço marcado: a caixa fica desmarcada
    expect(screen.getByRole('checkbox', { name: 'Almoço/Jantar' })).not.toBeChecked();
    expect(screen.getByText('Este cardápio também tem as partes de Almoço/Jantar, montadas antes; elas continuam no cardápio.')).toBeInTheDocument();
  });
});

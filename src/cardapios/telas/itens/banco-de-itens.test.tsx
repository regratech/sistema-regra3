import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { abrirApp, prepararApi } from '../testes-apoio/telas-apoio';
import { caminhos } from '../caminhos'; // MUDANÇA NO REGRA+
import type { ItemProprio } from '@/cardapios/nucleo/modelo';

const RAVIOLI: ItemProprio = { id: 'item-1', nome: 'Ravioli de abóbora', blocoId: 'aj-massas' };

/** Nomes das categorias à vista, na ordem da tela. */
const categoriasNaTela = () => screen.queryAllByRole('region').map((categoria) => categoria.getAttribute('aria-label'));

describe('Banco de itens', () => {
  it('mostra os itens das planilhas por categoria, com descrição, preço e unidade, e os da equipe como "Seu item"', async () => {
    prepararApi([], undefined, { itens: [RAVIOLI] });
    abrirApp(caminhos.bancoDeItens);

    // MUDANÇA NO REGRA+: o título vai para o cabeçalho do app (a InfoDica da tela) e o menu lateral é o do Regra+, não o do gerador
    expect(await screen.findByRole('button', { name: 'Sobre Banco de itens' })).toBeInTheDocument();
    const saladas = await screen.findByRole('region', { name: 'Saladas verdes' });
    expect(categoriasNaTela()).toHaveLength(25);
    expect(within(saladas).getByRole('heading', { name: 'Saladas verdes (12 itens)' })).toBeInTheDocument();
    expect(within(saladas).getAllByRole('listitem')[0]).toHaveTextContent(
      'Salada CapreseRúcula, tomate sweet grape, mussarela de búfala com manjericão e molho pestoR$ 61,17 / kg',
    );
    expect(within(screen.getByRole('region', { name: 'Bebidas s/ álcool' })).getAllByRole('listitem')[0]).toHaveTextContent('CocaR$ 11,00 / emb. 2 L');

    const massas = screen.getByRole('region', { name: 'Massas' });
    expect(within(massas).getByRole('heading', { name: 'Massas (17 itens)' })).toBeInTheDocument();
    const ravioli = within(massas).getAllByRole('listitem').at(-1)!;
    expect(ravioli).toHaveTextContent('Ravioli de abóboraSeu itemsem peso e preço: digite no cardápio ou edite o item');
    // Os itens das planilhas não mudam por aqui.
    expect(within(massas).queryByRole('button', { name: 'Renomear Penne' })).not.toBeInTheDocument();
    expect(within(massas).getAllByRole('button').map((botao) => botao.getAttribute('aria-label'))).toEqual([
      'Editar Ravioli de abóbora',
      'Renomear Ravioli de abóbora',
      'Excluir Ravioli de abóbora',
    ]);
  });

  it('busca pelo nome em todas as categorias e filtra pela categoria', async () => {
    prepararApi([], undefined, { itens: [RAVIOLI] });
    const { usuario } = abrirApp(caminhos.bancoDeItens);
    const busca = await screen.findByRole('textbox', { name: 'Buscar pelo nome' });

    await usuario.type(busca, 'nhoque');
    expect(categoriasNaTela()).toEqual(['Massas']);
    expect(within(screen.getByRole('region', { name: 'Massas' })).getAllByRole('listitem')).toHaveLength(5);

    await usuario.clear(busca);
    await usuario.type(busca, 'abóbora');
    expect(categoriasNaTela()).toEqual(['Canapés', 'Saladas verdes', 'Risotos', 'Massas', 'Sanduíches / frios']);
    expect(within(screen.getByRole('region', { name: 'Massas' })).getByRole('heading')).toHaveTextContent('Massas (2 itens)');

    await usuario.selectOptions(screen.getByRole('combobox', { name: 'Categoria' }), 'Massas');
    expect(categoriasNaTela()).toEqual(['Massas']);
    await usuario.clear(busca);
    expect(within(screen.getByRole('region', { name: 'Massas' })).getAllByRole('listitem')).toHaveLength(17);

    // Com uma categoria no filtro, a busca olha só nela, e a tela diz isso
    await usuario.type(busca, 'coca');
    expect(categoriasNaTela()).toEqual([]);
    expect(screen.getByText('Nenhum item com esse nome em Massas.')).toBeInTheDocument();
    await usuario.click(screen.getByRole('button', { name: 'Buscar em todas as categorias' }));
    expect(screen.getByRole('combobox', { name: 'Categoria' })).toHaveDisplayValue('Todas as categorias');
    expect(categoriasNaTela()).toEqual(['Bebidas s/ álcool']);

    await usuario.clear(busca);
    await usuario.type(busca, 'não existe');
    expect(categoriasNaTela()).toEqual([]);
    expect(screen.getByText('Nenhum item com esse nome.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Buscar em todas as categorias' })).not.toBeInTheDocument();
  });

  it('cadastra um item com nome e categoria (os dois são obrigatórios) e mostra a categoria dele', async () => {
    const api = prepararApi();
    const { usuario } = abrirApp(caminhos.bancoDeItens);
    const busca = await screen.findByRole('textbox', { name: 'Buscar pelo nome' });
    await usuario.type(busca, 'caprese');

    await usuario.click(await screen.findByRole('button', { name: 'Cadastrar item' }));
    const janela = screen.getByRole('dialog', { name: 'Cadastrar item' });
    expect(janela).toHaveTextContent('Com o peso e o preço, o item entra no cardápio já com o custo. Sem eles, os dois são digitados em cada cardápio.');
    await usuario.click(within(janela).getByRole('button', { name: 'Cadastrar' }));
    expect(within(janela).getByRole('textbox', { name: 'Nome do item' })).toHaveAccessibleDescription('Dê um nome ao item');
    expect(within(janela).getByRole('combobox', { name: 'Categoria' })).toHaveAccessibleDescription('Escolha a categoria');
    expect(api.pedidos).not.toContain('PUT /api/itens');

    await usuario.type(within(janela).getByRole('textbox', { name: 'Nome do item' }), '  Ravioli de abóbora ');
    await usuario.selectOptions(within(janela).getByRole('combobox', { name: 'Categoria' }), 'Massas');
    await usuario.click(within(janela).getByRole('button', { name: 'Cadastrar' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(api.itens().itens).toEqual([{ id: expect.stringMatching(/^item-/), nome: 'Ravioli de abóbora', blocoId: 'aj-massas' }]);
    // O item novo fica à vista: a busca se apaga e o filtro vai para a categoria dele
    expect(busca).toHaveValue('');
    expect(screen.getByRole('combobox', { name: 'Categoria' })).toHaveDisplayValue('Massas');
    expect(categoriasNaTela()).toEqual(['Massas']);
    expect(within(screen.getByRole('region', { name: 'Massas' })).getAllByRole('listitem').at(-1)).toHaveTextContent('Ravioli de abóboraSeu item');
  });

  it('cadastra um item com peso e preço, mostra a ficha na lista e edita depois', async () => {
    const api = prepararApi();
    const { usuario } = abrirApp(caminhos.bancoDeItens);
    await usuario.click(await screen.findByRole('button', { name: 'Cadastrar item' }));
    const janela = screen.getByRole('dialog', { name: 'Cadastrar item' });
    const ficha = within(janela).getByRole('group', { name: 'Peso e preço (opcional)' });
    await usuario.type(within(janela).getByRole('textbox', { name: 'Nome do item' }), 'Ravioli de abóbora');
    await usuario.selectOptions(within(janela).getByRole('combobox', { name: 'Categoria' }), 'Massas');
    // A medida acompanha a categoria (g nas comidas), e os rótulos acompanham a medida
    expect(within(ficha).getByRole('combobox', { name: 'Medida' })).toHaveDisplayValue('gramas');
    await usuario.type(within(ficha).getByRole('textbox', { name: 'Porção por pessoa (g)' }), 'muito');
    await usuario.type(within(ficha).getByRole('textbox', { name: 'Preço por kg (R$)' }), '42,50');
    await usuario.click(within(janela).getByRole('button', { name: 'Cadastrar' }));
    expect(within(ficha).getByRole('textbox', { name: 'Porção por pessoa (g)' })).toHaveAccessibleDescription('Número inválido');
    expect(api.pedidos).not.toContain('PUT /api/itens');

    await usuario.clear(within(ficha).getByRole('textbox', { name: 'Porção por pessoa (g)' }));
    await usuario.type(within(ficha).getByRole('textbox', { name: 'Porção por pessoa (g)' }), '180');
    await usuario.click(within(janela).getByRole('button', { name: 'Cadastrar' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    const ravioli = { id: expect.stringMatching(/^item-/), nome: 'Ravioli de abóbora', blocoId: 'aj-massas', medida: 'G', pesoUnitario: 180, precoUnitario: 42.5 };
    expect(api.itens().itens).toEqual([ravioli]);
    const linha = () => within(screen.getByRole('region', { name: 'Massas' })).getAllByRole('listitem').at(-1) as HTMLElement;
    expect(linha()).toHaveTextContent('180 g por pessoa · R$ 42,50 / kg');

    // Editar: a janela vem com a ficha guardada; em unidades, o preço é por unidade
    await usuario.click(within(linha()).getByRole('button', { name: 'Editar Ravioli de abóbora' }));
    const edicao = screen.getByRole('dialog', { name: 'Editar item' });
    expect(within(edicao).getByRole('textbox', { name: 'Porção por pessoa (g)' })).toHaveValue('180');
    expect(within(edicao).getByRole('textbox', { name: 'Preço por kg (R$)' })).toHaveValue('42,50');
    await usuario.selectOptions(within(edicao).getByRole('combobox', { name: 'Medida' }), 'unidades');
    const precoPorUnidade = within(edicao).getByRole('textbox', { name: 'Preço por un (R$)' });
    await usuario.clear(precoPorUnidade);
    await usuario.type(precoPorUnidade, '3');
    await usuario.click(within(edicao).getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(api.itens().itens).toEqual([{ ...ravioli, medida: 'UND', precoUnitario: 3 }]);
    expect(linha()).toHaveTextContent('180 g cada unidade · R$ 3,00 / un');
  });

  it('o cadastro já vem com a categoria do filtro', async () => {
    prepararApi();
    const { usuario } = abrirApp(caminhos.bancoDeItens);

    await usuario.selectOptions(await screen.findByRole('combobox', { name: 'Categoria' }), 'Molhos');
    await usuario.click(screen.getByRole('button', { name: 'Cadastrar item' }));
    const janela = screen.getByRole('dialog', { name: 'Cadastrar item' });
    expect(within(janela).getByRole('combobox', { name: 'Categoria' })).toHaveDisplayValue('Molhos');
  });

  it('renomeia e exclui os itens da equipe', async () => {
    const api = prepararApi([], undefined, { itens: [RAVIOLI] });
    const { usuario } = abrirApp(caminhos.bancoDeItens);

    await usuario.click(await screen.findByRole('button', { name: 'Renomear Ravioli de abóbora' }));
    const campo = screen.getByRole('textbox', { name: 'Novo nome de Ravioli de abóbora' });
    await usuario.clear(campo);
    await usuario.type(campo, 'Ravioli da casa{Enter}');
    await waitFor(() => expect(api.itens().itens).toEqual([{ ...RAVIOLI, nome: 'Ravioli da casa' }]));
    expect(await screen.findByText('Ravioli da casa')).toBeInTheDocument();

    await usuario.click(screen.getByRole('button', { name: 'Excluir Ravioli da casa' }));
    const janela = screen.getByRole('dialog', { name: 'Excluir o item Ravioli da casa?' });
    expect(janela).toHaveTextContent('Os cardápios que já usam este item continuam iguais.');
    await usuario.click(within(janela).getByRole('button', { name: 'Excluir' }));
    await waitFor(() => expect(api.itens().itens).toEqual([]));
    expect(screen.queryByText('Ravioli da casa')).not.toBeInTheDocument();
  });
});

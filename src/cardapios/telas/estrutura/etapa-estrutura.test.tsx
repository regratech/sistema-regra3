import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, screen, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { ALMOCO_TIPO_2, cardapioDeTeste, indiceGravado } from '@/cardapios/testes/catalogo-gravado';
import { abrirEditor } from '../testes-apoio/editor-apoio';
import { prepararApi } from '../testes-apoio/telas-apoio';
import type { Comando } from '@/cardapios/nucleo/comandos/tipos';
import { BIBLIOTECA_DE_ITENS_VAZIA, type BibliotecaDeItens } from '@/cardapios/nucleo/itens-proprios';
import type { FormatoProprio, ItemProprio } from '@/cardapios/nucleo/modelo';
import { useLojaCardapio } from '../cardapio/loja';
import { Rodape } from '../cardapio/rodape';
import { EtapaEstrutura, EtapaItens } from './etapa-estrutura';

const SALADA_CAPRESE: Comando = { tipo: 'adicionarItem', secaoId: 'id-1', produtoId: 'aj-141' };
const MIX_DE_FOLHAS: Comando = { tipo: 'adicionarItem', secaoId: 'id-1', produtoId: 'aj-144' };

/** As telas com a API de teste: "Adicionar item" lê dela os itens da equipe (Banco de itens). */
function comApi(telas: ReactNode, itens: BibliotecaDeItens = BIBLIOTECA_DE_ITENS_VAZIA) {
  prepararApi([], undefined, itens);
  const cliente = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return <QueryClientProvider client={cliente}>{telas}</QueryClientProvider>;
}

/** O passo 4 (Itens) ou o passo 5 (Estrutura), com o rodapé. */
const tela = (passo: 'itens' | 'estrutura') =>
  passo === 'itens' ? (
    <>
      <EtapaItens />
      <Rodape etapa={4} aoIr={vi.fn()} />
    </>
  ) : (
    <>
      <EtapaEstrutura />
      <Rodape etapa={5} aoIr={vi.fn()} />
    </>
  );

/**
 * Almoço Tipo 2 (100 convidados) com os comandos pedidos, no passo 4 (Itens; o de `passo`) e com o rodapé.
 * `verEstrutura` e `verItens` trocam para o passo 5 (Estrutura) e de volta, com o mesmo cardápio.
 */
function abrir(comandos: readonly Comando[] = [], inicio: readonly Comando[] = ALMOCO_TIPO_2, itens?: BibliotecaDeItens, passo: 'itens' | 'estrutura' = 'itens') {
  const cliente = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  prepararApi([], undefined, itens ?? BIBLIOTECA_DE_ITENS_VAZIA);
  const aberto = abrirEditor(cardapioDeTeste([...inicio, ...comandos]), <QueryClientProvider client={cliente}>{tela(passo)}</QueryClientProvider>);
  return {
    ...aberto,
    verEstrutura: () => aberto.trocarTelas(<QueryClientProvider client={cliente}>{tela('estrutura')}</QueryClientProvider>),
    verItens: () => aberto.trocarTelas(<QueryClientProvider client={cliente}>{tela('itens')}</QueryClientProvider>),
  };
}

describe('passo 4: Itens', () => {
  it('mostra as partes do tipo com as regras e adiciona um produto da base com a quantidade calculada', async () => {
    const { usuario, cardapioAtual } = abrir();

    // As partes do formato ficam dentro da página 1 do cardápio, que leva o nome do serviço
    expect(screen.getAllByRole('region').map((parte) => parte.getAttribute('aria-label'))).toEqual([
      'Página 1: Almoço/Jantar',
      'Entradas',
      'Acompanhamentos',
      'Massa',
      'Molho da massa',
      'Proteínas',
      'Toppings',
    ]);
    expect(screen.getByRole('textbox', { name: 'Título da página 1' })).toHaveValue('Almoço/Jantar');
    // Nesta visão não há a página própria nem o "Adicionar categoria" de cada título
    expect(screen.queryByRole('checkbox', { name: /^Página própria na proposta/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Adicionar categoria em / })).not.toBeInTheDocument();
    // Nos Itens não há a organização das páginas: nem as setas nem a escolha da página (ficam no passo 5)
    expect(screen.queryByRole('button', { name: /^Mover / })).not.toBeInTheDocument();
    expect(screen.queryByRole('radiogroup')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Sobre Itens do cardápio' })).toBeInTheDocument(); // MUDANÇA NO REGRA+: o título virou a InfoDica
    const entradas = screen.getByRole('region', { name: 'Entradas' });
    expect(within(entradas).getByText('escolha 2')).toBeInTheDocument();
    expect(within(entradas).getByText('Falta escolher 2')).toBeInTheDocument();
    const toppings = screen.getByRole('region', { name: 'Toppings' });
    expect(within(toppings).getByText('Molho de salada: escolha 1')).toBeInTheDocument();
    expect(within(toppings).getByText('Parmesão: não está cadastrado na base')).toBeInTheDocument();

    await usuario.click(within(entradas).getByRole('button', { name: 'Adicionar item' }));
    const busca = within(entradas).getByRole('region', { name: 'Adicionar item em Entradas' });
    expect(within(busca).getByRole('list', { name: 'Com preço (da base)' })).toHaveTextContent('Salada CapreseR$ 61,17 / kg');
    await usuario.click(within(busca).getByRole('button', { name: 'Adicionar: Salada Caprese' }));
    expect(within(busca).getByText('Já está nesta parte')).toBeInTheDocument();

    expect(within(entradas).getByRole('textbox', { name: 'Quantidade de Salada Caprese' })).toHaveValue('3');
    expect(within(entradas).getByRole('textbox', { name: 'Unidade de Salada Caprese' })).toHaveValue('kg');
    expect(within(entradas).getByRole('textbox', { name: 'Preço unitário de Salada Caprese' })).toHaveValue('61,17');
    expect(within(entradas).getByRole('textbox', { name: 'Total de Salada Caprese' })).toHaveValue('183,51');
    expect(within(entradas).getByRole('textbox', { name: 'Descrição de Salada Caprese' })).toHaveValue(
      'Rúcula, tomate sweet grape, mussarela de búfala com manjericão e molho pesto',
    );
    expect(within(entradas).getByText('Falta escolher 1')).toBeInTheDocument();
    expect(cardapioAtual()?.secoes[0].itens).toEqual([{ id: expect.any(String), produtoId: 'aj-141', ajustes: {} }]);
  });

  it('quantidade digitada fica destacada e volta ao cálculo automático', async () => {
    const { usuario } = abrir([SALADA_CAPRESE]);

    const quantidade = screen.getByRole('textbox', { name: 'Quantidade de Salada Caprese' });
    await usuario.clear(quantidade);
    await usuario.type(quantidade, '4');
    await usuario.tab();
    expect(quantidade).toHaveValue('4');
    expect(quantidade).toHaveClass('text-primary-forte');
    expect(screen.getByRole('textbox', { name: 'Total de Salada Caprese' })).toHaveValue('244,68');

    await usuario.click(screen.getByRole('button', { name: 'Quantidade de Salada Caprese: voltar ao cálculo automático' }));
    expect(quantidade).toHaveValue('3');
    expect(quantidade).not.toHaveClass('text-primary-forte');
    expect(screen.queryByRole('button', { name: /voltar ao cálculo automático/ })).not.toBeInTheDocument();
  });

  it('unidade digitada fica destacada e volta à unidade automática', async () => {
    const { usuario, cardapioAtual } = abrir([SALADA_CAPRESE]);
    const unidade = () => screen.getByRole('textbox', { name: 'Unidade de Salada Caprese' });
    const automatica = (unidade() as HTMLInputElement).value;

    await usuario.tripleClick(unidade());
    await usuario.keyboard('bandeja');
    expect(unidade()).toHaveFocus();
    await usuario.tab();
    expect(unidade()).toHaveValue('bandeja');
    expect(unidade()).toHaveClass('text-primary-forte');

    await usuario.click(screen.getByRole('button', { name: 'Unidade de Salada Caprese: voltar à unidade automática' }));
    expect(unidade()).toHaveValue(automatica);
    expect(unidade()).not.toHaveClass('text-primary-forte');
    expect(cardapioAtual()?.secoes[0].itens[0].ajustes).toEqual({});
  });

  it('item que saiu da base: a mensagem não mostra o código e oferece trocar ou excluir', async () => {
    const cardapio = cardapioDeTeste([...ALMOCO_TIPO_2, SALADA_CAPRESE]);
    cardapio.secoes[0].itens[0].produtoId = 'aj-999';
    const { usuario, cardapioAtual } = abrirEditor(cardapio, comApi(<EtapaItens />));

    expect(screen.getByText('Este item não está mais na base. Exclua ou troque por outro.')).toBeInTheDocument();
    expect(screen.queryByText(/aj-999/)).not.toBeInTheDocument();
    await usuario.click(screen.getByRole('button', { name: 'Trocar item' }));
    const troca = screen.getByRole('region', { name: 'Trocar item' });
    await usuario.click(within(troca).getByRole('button', { name: 'Usar este: Mix de folhas' }));
    expect(cardapioAtual()?.secoes[0].itens[0]).toMatchObject({ produtoId: 'aj-144', ajustes: {} });
  });

  it('total digitado recalcula o preço unitário; texto inválido volta ao valor anterior', async () => {
    const { usuario, cardapioAtual } = abrir([SALADA_CAPRESE]);

    const total = screen.getByRole('textbox', { name: 'Total de Salada Caprese' });
    await usuario.clear(total);
    await usuario.type(total, '300');
    await usuario.tab();
    expect(screen.getByRole('textbox', { name: 'Preço unitário de Salada Caprese' })).toHaveValue('100,00');
    expect(cardapioAtual()?.secoes[0].itens[0].ajustes).toEqual({ precoUnitario: 100 });
    await usuario.click(screen.getByRole('button', { name: 'Preço de Salada Caprese: voltar ao preço da base' }));
    expect(screen.getByRole('textbox', { name: 'Preço unitário de Salada Caprese' })).toHaveValue('61,17');

    const quantidade = screen.getByRole('textbox', { name: 'Quantidade de Salada Caprese' });
    await usuario.clear(quantidade);
    await usuario.type(quantidade, 'abc');
    expect(quantidade).toHaveAttribute('aria-invalid', 'true');
    await usuario.tab();
    expect(quantidade).toHaveValue('3');
    expect(cardapioAtual()?.secoes[0].itens[0].ajustes).toEqual({});
  });

  it('digitar no total e apagar deixa o preço como estava (da base, sem marcar como digitado)', async () => {
    const { usuario, cardapioAtual } = abrir([SALADA_CAPRESE]);

    const total = screen.getByRole('textbox', { name: 'Total de Salada Caprese' });
    await usuario.clear(total);
    await usuario.type(total, '300');
    await usuario.clear(total);
    await usuario.tab();
    expect(screen.getByRole('textbox', { name: 'Preço unitário de Salada Caprese' })).toHaveValue('61,17');
    expect(screen.queryByRole('button', { name: 'Preço de Salada Caprese: voltar ao preço da base' })).not.toBeInTheDocument();
    expect(cardapioAtual()?.secoes[0].itens[0].ajustes).toEqual({});
  });

  it('edita nome e descrição, sobe, troca e exclui itens', async () => {
    const { usuario, cardapioAtual } = abrir([SALADA_CAPRESE, MIX_DE_FOLHAS]);
    const entradas = screen.getByRole('region', { name: 'Entradas' });
    const nomes = () => within(entradas).getAllByRole('textbox', { name: 'Nome do item' }).map((campo) => (campo as HTMLInputElement).value);

    const descricao = within(entradas).getByRole('textbox', { name: 'Descrição de Mix de folhas' });
    await usuario.clear(descricao);
    await usuario.type(descricao, 'Folhas da estação');
    await usuario.tab();
    expect(cardapioAtual()?.secoes[0].itens[1].ajustes).toEqual({ descricao: 'Folhas da estação' });

    await usuario.click(within(entradas).getByRole('button', { name: 'Subir Mix de folhas' }));
    expect(nomes()).toEqual(['Mix de folhas', 'Salada Caprese']);

    await usuario.click(within(entradas).getByRole('button', { name: 'Trocar Salada Caprese' }));
    const troca = within(entradas).getByRole('region', { name: 'Trocar Salada Caprese' });
    expect(within(troca).getByRole('list', { name: 'Com preço (da base)' })).toBeInTheDocument();
    expect(within(troca).queryByRole('list', { name: 'Sem preço (Guia e seus itens)' })).not.toBeInTheDocument();
    await usuario.click(within(troca).getByRole('button', { name: 'Usar este: Salada Primavera' }));
    expect(within(entradas).queryByRole('region', { name: 'Trocar Salada Caprese' })).not.toBeInTheDocument();
    expect(nomes()).toEqual(['Mix de folhas', 'Salada Primavera']);

    await usuario.click(within(entradas).getByRole('button', { name: 'Excluir Mix de folhas' }));
    expect(nomes()).toEqual(['Salada Primavera']);
    expect(within(entradas).getByText('Falta escolher 1')).toBeInTheDocument();
  });

  it('item do Guia com ficha própria avisa até ter peso e preço', async () => {
    const { usuario } = abrir();
    const entradas = screen.getByRole('region', { name: 'Entradas' });

    await usuario.click(within(entradas).getByRole('button', { name: 'Adicionar item' }));
    const busca = within(entradas).getByRole('region', { name: 'Adicionar item em Entradas' });
    await usuario.type(within(busca).getByRole('textbox'), 'cuscuz');
    expect(within(busca).getByRole('list', { name: 'Com preço (da base)' })).toHaveTextContent('Nenhum produto com esse nome.');
    await usuario.click(within(busca).getByRole('button', { name: 'Adicionar: Cuscuz marroquino' }));
    await usuario.click(within(busca).getByRole('button', { name: 'Fechar' }));

    expect(within(entradas).getByText('Guia · ficha')).toBeInTheDocument();
    expect(within(entradas).getByText('Cuscuz marroquino: informe o peso da porção e o preço')).toBeInTheDocument();
    expect(within(entradas).getByText('Guia MIL Ideias: Saladas (Entradas)')).toBeInTheDocument();
    await usuario.type(within(entradas).getByRole('textbox', { name: 'Peso da porção de Cuscuz marroquino' }), '30');
    expect(within(entradas).getByText('Cuscuz marroquino: informe o preço')).toBeInTheDocument();
    await usuario.type(within(entradas).getByRole('textbox', { name: 'Preço unitário de Cuscuz marroquino' }), '20,79');
    await usuario.tab();

    expect(within(entradas).queryByText(/Cuscuz marroquino: informe/)).not.toBeInTheDocument();
    expect(within(entradas).getByRole('textbox', { name: 'Quantidade de Cuscuz marroquino' })).toHaveValue('3');
    expect(within(entradas).getByRole('textbox', { name: 'Total de Cuscuz marroquino' })).toHaveValue('62,37');
    // o item do Guia conta na regra da parte
    expect(within(entradas).getByText('Falta escolher 1')).toBeInTheDocument();

    await usuario.selectOptions(within(entradas).getByRole('combobox', { name: 'Medida de Cuscuz marroquino' }), 'unidades');
    expect(within(entradas).getByRole('textbox', { name: 'Unidade de Cuscuz marroquino' })).toHaveValue('un');
    expect(within(entradas).getByText('Peso de cada unidade')).toBeInTheDocument();
  });

  it('adiciona um item da equipe da categoria da parte, com a ficha própria, e ele conta na regra da parte', async () => {
    const ravioli: ItemProprio = { id: 'item-1', nome: 'Ravioli de abóbora', blocoId: 'aj-massas' };
    const saladaDaCasa: ItemProprio = { id: 'item-2', nome: 'Salada da casa', blocoId: 'aj-saladas-verdes' };
    const { usuario, cardapioAtual } = abrir([], ALMOCO_TIPO_2, { itens: [saladaDaCasa, ravioli] });
    const massa = screen.getByRole('region', { name: 'Massa' });
    expect(within(massa).getByText('Falta escolher 1')).toBeInTheDocument();

    await usuario.click(within(massa).getByRole('button', { name: 'Adicionar item' }));
    const busca = within(massa).getByRole('region', { name: 'Adicionar item em Massa' });
    const seus = await within(busca).findByRole('list', { name: 'Seus itens' });
    // Só os itens da equipe das categorias da parte
    expect(within(seus).getAllByRole('listitem')).toHaveLength(1);
    expect(seus).toHaveTextContent('Ravioli de abóboraMassas');
    await usuario.click(within(seus).getByRole('button', { name: 'Adicionar: Ravioli de abóbora' }));
    // A Massa tem 1 item no formato: com ele, a parte fica cheia e não recebe mais itens
    expect(within(massa).queryByRole('region', { name: 'Adicionar item em Massa' })).not.toBeInTheDocument();
    expect(within(massa).queryByRole('button', { name: 'Adicionar item' })).not.toBeInTheDocument();
    expect(within(massa).getByText('Esta parte já tem 1 item, como o formato pede. Para mudar, troque um item ou exclua um.')).toBeInTheDocument();

    expect(within(massa).getByText('Seu item · ficha')).toBeInTheDocument();
    expect(within(massa).getByText('Ravioli de abóbora: informe o peso da porção e o preço')).toBeInTheDocument();
    expect(within(massa).getByText('Banco de itens: Massas')).toBeInTheDocument();
    expect(within(massa).queryByText('Falta escolher 1')).not.toBeInTheDocument();
    expect(cardapioAtual()?.secoes.find((secao) => secao.titulo === 'Massa')?.itens).toEqual([
      { id: expect.any(String), produtoId: null, itemProprio: ravioli, ajustes: {} },
    ]);

    await usuario.type(within(massa).getByRole('textbox', { name: 'Peso da porção de Ravioli de abóbora' }), '120');
    await usuario.type(within(massa).getByRole('textbox', { name: 'Preço unitário de Ravioli de abóbora' }), '30');
    await usuario.tab();
    // 100 convidados × 120 g = 12 kg, a R$ 30,00
    expect(within(massa).getByRole('textbox', { name: 'Total de Ravioli de abóbora' })).toHaveValue('360,00');
  });

  it('"Adicionar item" tem duas colunas, filtra por categoria e mostra o Guia por lista, fechado', async () => {
    const { usuario } = abrir();
    const proteinas = screen.getByRole('region', { name: 'Proteínas' });
    await usuario.click(within(proteinas).getByRole('button', { name: 'Adicionar item' }));
    const busca = within(proteinas).getByRole('region', { name: 'Adicionar item em Proteínas' });

    // Duas colunas: com preço (a base) e sem preço (o Guia e os itens da equipe juntos)
    const comPreco = within(busca).getByRole('list', { name: 'Com preço (da base)' });
    const semPreco = within(busca).getByRole('list', { name: 'Sem preço (Guia e seus itens)' });
    expect(within(busca).queryByRole('list', { name: /\(sem custo\)/ })).not.toBeInTheDocument();

    // A parte tem três categorias: botões de categoria, e a base agrupada por categoria
    const categoria = within(busca).getByRole('group', { name: 'Categoria' });
    expect(within(categoria).getAllByRole('button').map((botao) => botao.textContent)).toEqual(['Todas', 'Carnes', 'Aves', 'Peixes']);
    expect(within(categoria).getByRole('button', { name: 'Todas' })).toHaveAttribute('aria-pressed', 'true');
    expect(within(comPreco).getAllByRole('list').map((lista) => lista.getAttribute('aria-label'))).toEqual(['Carnes', 'Aves', 'Peixes']);
    expect(within(comPreco).getByRole('list', { name: 'Aves' })).toHaveTextContent('Frango ao molho mostarda');

    // O Guia agrupado pela lista dele, fechado: só o título e a contagem; os itens da equipe vêm primeiro
    expect(within(semPreco).getByRole('list', { name: 'Seus itens' })).toHaveTextContent('Nenhum item seu nesta parte. Cadastre no Banco de itens.');
    const carneVermelha = within(semPreco).getByRole('button', { name: /^Carne vermelha › Exemplos/ });
    expect(carneVermelha).toHaveAttribute('aria-expanded', 'false');
    expect(within(semPreco).queryByRole('button', { name: /^Adicionar: / })).not.toBeInTheDocument();
    await usuario.click(carneVermelha);
    expect(carneVermelha).toHaveAttribute('aria-expanded', 'true');
    const primeiraIdeia = within(within(semPreco).getByRole('list', { name: 'Carne vermelha › Exemplos' })).getAllByRole('button', { name: /^Adicionar: / })[0];
    const nomeDaIdeia = primeiraIdeia.getAttribute('aria-label')?.replace('Adicionar: ', '') ?? '';
    expect(nomeDaIdeia).not.toBe('');

    // Uma categoria escolhida: só ela nas duas colunas, e a base sem títulos de categoria
    await usuario.click(within(categoria).getByRole('button', { name: 'Aves' }));
    expect(within(comPreco).queryByRole('list', { name: 'Carnes' })).not.toBeInTheDocument();
    expect(comPreco).toHaveTextContent('Frango ao molho mostarda');
    expect(comPreco).not.toHaveTextContent('Filé mignon');
    expect(within(semPreco).queryByRole('button', { name: /^Carne vermelha/ })).not.toBeInTheDocument();
    expect(within(semPreco).getByRole('button', { name: /^Aves › Exemplos/ })).toHaveAttribute('aria-expanded', 'false');

    // A busca abre os grupos do Guia que têm o nome buscado e esconde os outros
    await usuario.click(within(categoria).getByRole('button', { name: 'Todas' }));
    await usuario.type(within(busca).getByRole('textbox'), nomeDaIdeia);
    expect(within(semPreco).getByRole('button', { name: /^Carne vermelha › Exemplos/ })).toHaveAttribute('aria-expanded', 'true');
    expect(within(semPreco).getByRole('button', { name: `Adicionar: ${nomeDaIdeia}` })).toBeInTheDocument();
    const gruposAbertos = within(semPreco).getAllByRole('button', { name: /› / });
    for (const grupo of gruposAbertos) expect(grupo).toHaveAttribute('aria-expanded', 'true');
    // Os grupos sem o nome buscado somem (há três: Carnes, Aves e Peixes)
    expect(gruposAbertos.length).toBeLessThan(3);
    // A busca acha também pelo nome da lista do Guia
    await usuario.clear(within(busca).getByRole('textbox'));
    await usuario.type(within(busca).getByRole('textbox'), 'peixes e frutos');
    expect(within(semPreco).getByRole('button', { name: /^Peixes e frutos do mar › Exemplos/ })).toHaveAttribute('aria-expanded', 'true');
  });

  it('sem itens da equipe na parte, "Adicionar item" diz onde cadastrar', async () => {
    const { usuario } = abrir();
    const entradas = screen.getByRole('region', { name: 'Entradas' });
    await usuario.click(within(entradas).getByRole('button', { name: 'Adicionar item' }));
    expect(await within(entradas).findByText('Nenhum item seu nesta parte. Cadastre no Banco de itens.')).toBeInTheDocument();
  });

  it('item do Guia usa o custo de um produto parecido e pode voltar para a ficha', async () => {
    const { usuario } = abrir([{ tipo: 'adicionarIdeia', secaoId: 'id-1', ideiaId: 'gm-044-cuscuz-marroquino', produtoId: null }]);

    await usuario.click(screen.getByRole('button', { name: 'Usar o custo de um produto parecido' }));
    const busca = screen.getByRole('region', { name: 'Custo de um produto parecido para Cuscuz marroquino' });
    // O mesmo painel serve aos itens da equipe: o texto não fala do Guia
    expect(busca).toHaveTextContent('O item continua com o nome dele; do produto vêm o peso da porção, a embalagem e o preço.');
    expect(within(busca).getAllByRole('button', { name: /^Usar este: / })[0]).toHaveAccessibleName('Usar este: Salada Caprese');
    await usuario.type(within(busca).getByRole('textbox'), 'couscous legumes palmito');
    await usuario.click(within(busca).getByRole('button', { name: /^Usar este: Couscous marroquino com legumes, palmito/ }));

    expect(screen.queryByRole('region', { name: /produto parecido/ })).not.toBeInTheDocument();
    expect(screen.getByText('Guia')).toBeInTheDocument();
    expect(screen.getByText('Couscous marroquino com legumes, palmito pupunha e camarãozinho')).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Nome do item' })).toHaveValue('Cuscuz marroquino');
    expect(screen.getByRole('textbox', { name: 'Preço unitário de Cuscuz marroquino' })).toHaveValue('35,65');

    await usuario.click(screen.getByRole('button', { name: 'Usar ficha própria' }));
    expect(screen.getByText('Cuscuz marroquino: informe o peso da porção e o preço')).toBeInTheDocument();
  });

  it('nos Canapés, o item do Guia sem subgrupo indicado pede a escolha e conta na regra', async () => {
    const { usuario, cardapioAtual } = abrir([
      { tipo: 'adicionarSecao', blocoId: 'aj-canapes' },
      { tipo: 'adicionarIdeia', secaoId: 'id-7', ideiaId: 'gm-020-camarao-na-cana-de-acucar', produtoId: null },
      { tipo: 'adicionarIdeia', secaoId: 'id-7', ideiaId: 'gm-013-espetinho-de-zucchini-grelhada-com-pecorino-e-tomate-seco', produtoId: null },
    ]);

    const canapes = screen.getByRole('region', { name: 'Canapés' });
    expect(within(canapes).getByText('Falta escolher 3 em Frios')).toBeInTheDocument();
    expect(within(canapes).getByText('Falta escolher 2 em Quentes fritos')).toBeInTheDocument();
    // o Guia já diz que o espetinho frio conta em Frios: nada a escolher
    expect(within(canapes).queryByRole('combobox', { name: /^Subgrupo de Espetinho/ })).not.toBeInTheDocument();

    const subgrupo = within(canapes).getByRole('combobox', { name: 'Subgrupo de Camarão na cana de açúcar' });
    expect(subgrupo).toHaveValue('');
    await usuario.selectOptions(subgrupo, 'Quentes fritos');
    expect(subgrupo).toHaveValue('aj-canapes--quentes-fritos');
    expect(within(canapes).getByText('Falta escolher 1 em Quentes fritos')).toBeInTheDocument();
    expect(cardapioAtual()?.secoes[6].itens[0].subgrupoId).toBe('aj-canapes--quentes-fritos');
  });

  it('"Adicionar categoria" põe a categoria na última página; no passo 5 ela pode ir para a página seguinte; ela vira adicional com preço por pessoa; pode sair', async () => {
    const { usuario, cardapioAtual, verEstrutura, verItens } = abrir();

    expect(screen.queryByRole('button', { name: 'Adicionar parte' })).not.toBeInTheDocument();
    await usuario.click(screen.getByRole('button', { name: 'Adicionar categoria' }));
    const painel = screen.getByRole('group', { name: 'Adicionar categoria' });
    // Todas as categorias da base, inclusive as que já estão no cardápio e as de outros serviços
    const categoria = within(painel).getByRole('combobox', { name: 'Categoria' });
    expect(within(categoria).getAllByRole('option')).toHaveLength(26);
    expect(within(categoria).getByRole('option', { name: 'Massas' })).toBeInTheDocument();
    expect(within(categoria).getByRole('option', { name: 'Frios' })).toBeInTheDocument();
    // Falta a categoria: diz o que falta e não fecha
    await usuario.click(within(painel).getByRole('button', { name: 'Adicionar' }));
    expect(categoria).toHaveAccessibleDescription('Escolha a categoria');
    await usuario.selectOptions(categoria, 'Sobremesas volante');
    await usuario.click(within(painel).getByRole('button', { name: 'Adicionar' }));
    expect(screen.queryByRole('group', { name: 'Adicionar categoria' })).not.toBeInTheDocument();

    // A categoria entra na última página, e dali pode ir para a página seguinte (a página se escolhe no passo 5)
    const sobremesas = () => screen.getByRole('region', { name: 'Sobremesas volante' });
    expect(within(screen.getByRole('region', { name: 'Página 1: Almoço/Jantar' })).getByRole('region', { name: 'Sobremesas volante' })).toBeInTheDocument();
    expect(within(sobremesas()).queryByRole('radiogroup')).not.toBeInTheDocument();
    verEstrutura();
    expect(screen.getByRole('button', { name: 'Sobre Estrutura do cardápio' })).toBeInTheDocument(); // MUDANÇA NO REGRA+: o título virou a InfoDica
    const pagina = () => within(sobremesas()).getByRole('radiogroup', { name: 'Página de Sobremesas volante' });
    expect(within(pagina()).getByRole('radio', { name: 'Na mesma página' })).toBeChecked();
    expect(within(pagina()).getByRole('radio', { name: 'Na página seguinte' })).not.toBeChecked();
    await usuario.click(within(pagina()).getByRole('radio', { name: 'Na página seguinte' }));
    expect(within(screen.getByRole('region', { name: 'Página 2: Sobremesas volante' })).getByRole('region', { name: 'Sobremesas volante' })).toBeInTheDocument();
    expect(within(pagina()).getByRole('radio', { name: 'Na página seguinte' })).toBeChecked();
    expect(screen.getByRole('textbox', { name: 'Título da página 2' })).toHaveValue('Sobremesas volante');
    expect(cardapioAtual()?.proposta.momentos.map((momento) => [momento.titulo, momento.secoesIds.length, momento.paginaPropria])).toEqual([
      ['Almoço/Jantar', 6, true],
      ['Sobremesas volante', 1, true],
    ]);

    // No passo 5, a parte só resume os itens: não há "Adicionar item"
    expect(within(sobremesas()).queryByRole('button', { name: 'Adicionar item' })).not.toBeInTheDocument();
    expect(within(sobremesas()).getByText('Sem itens ainda (passo 4).')).toBeInTheDocument();
    verItens();
    expect(screen.getByRole('region', { name: 'Página 2: Sobremesas volante' })).toBeInTheDocument();
    await usuario.click(within(sobremesas()).getByRole('button', { name: 'Adicionar item' }));
    await usuario.click(within(sobremesas()).getByRole('button', { name: 'Adicionar: Mousse de chocolate' }));
    expect(within(sobremesas()).getByText('Sobremesas volante: 70 g por pessoa (previsto: 100 g)')).toBeInTheDocument();

    // "Marcar como adicional" saiu do passo 4 (pedido de 02/10/2026): a parte marcada antes (cardápio gravado) ainda mostra a caixa, para desmarcar
    expect(within(sobremesas()).queryByRole('checkbox')).not.toBeInTheDocument();
    const idDasSobremesas = cardapioAtual()?.secoes.find((secao) => secao.titulo === 'Sobremesas volante')?.id ?? '';
    act(() => void useLojaCardapio.getState().executar({ tipo: 'marcarAdicional', secaoId: idDasSobremesas, adicional: true }, indiceGravado()));
    expect(within(sobremesas()).getByRole('checkbox', { name: 'Adicional' })).toBeChecked();
    // A parte adicional sai das páginas e vai para "Adicionais", sem a escolha da página (também no passo 5)
    expect(screen.queryByRole('region', { name: 'Página 2: Sobremesas volante' })).not.toBeInTheDocument();
    expect(within(screen.getByRole('region', { name: 'Adicionais' })).getByRole('region', { name: 'Sobremesas volante' })).toBeInTheDocument();
    verEstrutura();
    expect(within(screen.getByRole('region', { name: 'Adicionais' })).getByRole('region', { name: 'Sobremesas volante' })).toBeInTheDocument();
    expect(within(sobremesas()).queryByRole('radiogroup')).not.toBeInTheDocument();
    expect(within(sobremesas()).getByText('Mousse de chocolate')).toBeInTheDocument();
    verItens();
    // 7 kg × R$ 59,28 = R$ 414,96, ÷ 0,6 (margem de 40%), ÷ 100 convidados
    expect(within(sobremesas()).getByText('Adicional: R$ 6,92 por pessoa (fora do preço principal)')).toBeInTheDocument();

    expect(within(screen.getByRole('region', { name: 'Entradas' })).queryByRole('button', { name: /^Excluir a parte/ })).not.toBeInTheDocument();
    expect(within(screen.getByRole('region', { name: 'Entradas' })).queryByRole('checkbox')).not.toBeInTheDocument();
    await usuario.click(within(sobremesas()).getByRole('button', { name: 'Excluir a parte Sobremesas volante' }));
    expect(screen.queryByRole('region', { name: 'Sobremesas volante' })).not.toBeInTheDocument();
  });

  it('no passo 5, cada categoria diz em que página fica, menos a primeira do cardápio; no passo 4, "Cancelar" fecha o "Adicionar categoria"', async () => {
    const { usuario, cardapioAtual, verItens } = abrir([], ALMOCO_TIPO_2, undefined, 'estrutura');
    expect(screen.getByRole('button', { name: 'Sobre Estrutura do cardápio' })).toBeInTheDocument(); // MUDANÇA NO REGRA+: o título virou a InfoDica
    // No passo 5 não há como pôr itens nem categorias
    expect(screen.queryByRole('button', { name: 'Adicionar item' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Adicionar categoria' })).not.toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: 'Convidados' })).not.toBeInTheDocument();

    expect(within(screen.getByRole('region', { name: 'Entradas' })).queryByRole('radiogroup')).not.toBeInTheDocument();
    const massa = () => screen.getByRole('region', { name: 'Massa' });
    const pagina = () => within(massa()).getByRole('radiogroup', { name: 'Página de Massa' });
    expect(within(pagina()).getByRole('radio', { name: 'Na mesma página' })).toBeChecked();

    // A Massa começa a página seguinte, e as partes de depois vão junto
    await usuario.click(within(pagina()).getByRole('radio', { name: 'Na página seguinte' }));
    expect(screen.getAllByRole('region').map((parte) => parte.getAttribute('aria-label'))).toEqual([
      'Página 1: Almoço/Jantar',
      'Entradas',
      'Acompanhamentos',
      'Página 2: Massa',
      'Massa',
      'Molho da massa',
      'Proteínas',
      'Toppings',
    ]);
    expect(cardapioAtual()?.proposta.momentos.map((momento) => [momento.titulo, momento.secoesIds, momento.paginaPropria])).toEqual([
      ['Almoço/Jantar', ['id-1', 'id-2'], true],
      ['Massa', ['id-3', 'id-4', 'id-5', 'id-6'], true],
    ]);

    // As setas trocam a parte de lugar só dentro da página: na ponta, ficam desabilitadas
    expect(screen.getByRole('button', { name: 'Mover Acompanhamentos para baixo' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Mover Massa para cima' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Mover Massa para baixo' })).toBeEnabled();

    // De volta à mesma página
    await usuario.click(within(pagina()).getByRole('radio', { name: 'Na mesma página' }));
    expect(screen.queryByRole('region', { name: 'Página 2: Massa' })).not.toBeInTheDocument();
    expect(within(screen.getByRole('region', { name: 'Página 1: Almoço/Jantar' })).getByRole('region', { name: 'Massa' })).toBeInTheDocument();
    expect(cardapioAtual()?.secoes.map((secao) => secao.id)).toEqual(['id-1', 'id-2', 'id-3', 'id-4', 'id-5', 'id-6']);

    verItens();
    await usuario.click(screen.getByRole('button', { name: 'Adicionar categoria' }));
    await usuario.click(within(screen.getByRole('group', { name: 'Adicionar categoria' })).getByRole('button', { name: 'Cancelar' }));
    expect(screen.queryByRole('group', { name: 'Adicionar categoria' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Adicionar categoria' })).toBeInTheDocument();
    expect(cardapioAtual()?.secoes).toHaveLength(6);
  });

  it('formato só com títulos: cada título recebe as categorias, com a quantidade fixa, e pode pedir página própria', async () => {
    const festa: FormatoProprio = {
      id: 'proprio-festa',
      servicoId: 'almoco-jantar',
      nome: 'Festa',
      partes: [
        { id: 'titulo-1', nome: 'Coquetel', quantidade: null, blocosIds: [] },
        { id: 'titulo-2', nome: 'Jantar Franco-Americano', quantidade: null, blocosIds: [] },
      ],
    };
    const { usuario, cardapioAtual, verEstrutura } = abrir([], [ALMOCO_TIPO_2[0], { tipo: 'escolherFormatoProprio', formato: festa }]);
    expect(screen.getAllByRole('region').map((parte) => parte.getAttribute('aria-label'))).toEqual(['Título: Coquetel', 'Título: Jantar Franco-Americano']);
    // Com o formato só de títulos, a tela continua como era: sem o botão único do fim nem a escolha da página
    expect(screen.queryByRole('button', { name: 'Adicionar categoria' })).not.toBeInTheDocument();
    const jantar = screen.getByRole('region', { name: 'Título: Jantar Franco-Americano' });
    expect(jantar).toHaveTextContent('Este título ainda não tem categorias. Escolha o formato dele no passo 3 ou use "Adicionar categoria".');
    expect(jantar).toHaveTextContent('0 categorias');
    expect(jantar).toHaveTextContent('Título principal');
    // A página própria se marca no passo 5
    expect(within(jantar).queryByRole('checkbox', { name: /^Página própria/ })).not.toBeInTheDocument();

    // Adicionar categoria: pede a categoria; a quantidade é opcional
    await usuario.click(within(jantar).getByRole('button', { name: 'Adicionar categoria em Jantar Franco-Americano' }));
    const nova = within(jantar).getByRole('group', { name: 'Adicionar categoria em Jantar Franco-Americano' });
    await usuario.click(within(nova).getByRole('button', { name: 'Adicionar' }));
    expect(within(nova).getByRole('combobox', { name: 'Categoria' })).toHaveAccessibleDescription('Escolha a categoria');
    await usuario.selectOptions(within(nova).getByRole('combobox', { name: 'Categoria' }), 'Saladas verdes');
    await usuario.type(within(nova).getByRole('textbox', { name: 'Quantos itens' }), '2');
    await usuario.click(within(nova).getByRole('button', { name: 'Adicionar' }));
    expect(within(jantar).queryByRole('group', { name: 'Adicionar categoria em Jantar Franco-Americano' })).not.toBeInTheDocument();
    expect(jantar).toHaveTextContent('1 categoria');

    // A categoria é uma parte, com o nome que dá para trocar ("Entradas") e a quantidade fixa
    const saladas = within(jantar).getByRole('region', { name: 'Saladas verdes' });
    expect(within(saladas).getByRole('textbox', { name: 'Quantos itens em Saladas verdes' })).toHaveValue('2');
    expect(within(saladas).queryByRole('radiogroup')).not.toBeInTheDocument();
    expect(within(saladas).getByText('Falta escolher 2')).toBeInTheDocument();
    await usuario.click(within(saladas).getByRole('button', { name: 'Adicionar item' }));
    await usuario.click(within(saladas).getByRole('button', { name: 'Adicionar: Salada Caprese' }));
    await usuario.click(within(saladas).getByRole('button', { name: 'Adicionar: Mix de folhas' }));
    expect(within(saladas).queryByRole('button', { name: /^Adicionar: / })).not.toBeInTheDocument();
    expect(within(saladas).queryByRole('button', { name: 'Adicionar item' })).not.toBeInTheDocument();
    expect(within(saladas).getByText('Esta parte já tem 2 itens, como o formato pede. Para mudar, troque um item ou exclua um.')).toBeInTheDocument();
    // Excluir um item libera o lugar
    await usuario.click(within(saladas).getByRole('button', { name: 'Excluir Mix de folhas' }));
    expect(within(saladas).getByRole('button', { name: 'Adicionar: Mix de folhas' })).toBeInTheDocument();
    expect(within(saladas).getByText('Falta escolher 1')).toBeInTheDocument();

    // A mesma categoria não entra duas vezes no mesmo título, mas entra em outro
    await usuario.click(within(jantar).getByRole('button', { name: 'Adicionar categoria em Jantar Franco-Americano' }));
    const categorias = within(within(jantar).getByRole('group', { name: 'Adicionar categoria em Jantar Franco-Americano' })).getByRole('combobox', { name: 'Categoria' });
    expect(within(categorias).queryByRole('option', { name: 'Saladas verdes' })).not.toBeInTheDocument();
    expect(within(categorias).getByRole('option', { name: 'Massas' })).toBeInTheDocument();

    // Página própria (na tela Estrutura, guardada fora do fluxo) e o nome do título
    verEstrutura();
    const jantarNaEstrutura = screen.getByRole('region', { name: 'Título: Jantar Franco-Americano' });
    expect(within(jantarNaEstrutura).queryByRole('button', { name: /^Adicionar categoria em / })).not.toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Título: Coquetel' })).toHaveTextContent('Este título ainda não tem categorias.');
    expect(within(jantarNaEstrutura).getByRole('region', { name: 'Saladas verdes' })).toHaveTextContent('Salada Caprese');
    await usuario.click(within(jantarNaEstrutura).getByRole('checkbox', { name: 'Página própria na proposta: Jantar Franco-Americano' }));
    const nome = within(jantarNaEstrutura).getByRole('textbox', { name: 'Título principal: Jantar Franco-Americano' });
    await usuario.clear(nome);
    await usuario.type(nome, 'Jantar');
    await usuario.tab();
    expect(cardapioAtual()?.proposta.momentos.map((momento) => [momento.titulo, momento.paginaPropria, momento.secoesIds.length])).toEqual([
      ['Coquetel', false, 0],
      ['Jantar', true, 1],
    ]);
    expect(cardapioAtual()?.secoes.map((secao) => [secao.titulo, secao.escolher, secao.itens.length])).toEqual([['Saladas verdes', 2, 1]]);
  });

  it('no passo 5, renomeia e move as partes; nome vazio volta ao anterior', async () => {
    const { usuario, cardapioAtual } = abrir([], ALMOCO_TIPO_2, undefined, 'estrutura');
    const titulo = within(screen.getByRole('region', { name: 'Proteínas' })).getByRole('textbox', { name: 'Nome da parte' });

    await usuario.clear(titulo);
    expect(screen.getByRole('alert')).toHaveTextContent('Dê um nome à parte');
    await usuario.tab();
    expect(titulo).toHaveValue('Proteínas');
    await usuario.type(titulo, ' quentes');
    await usuario.tab();
    expect(screen.getByRole('region', { name: 'Proteínas quentes' })).toBeInTheDocument();

    expect(screen.getByRole('button', { name: 'Mover Entradas para cima' })).toBeDisabled();
    // Na ponta da página, a última parte não desce
    expect(screen.getByRole('button', { name: 'Mover Toppings para baixo' })).toBeDisabled();
    await usuario.click(screen.getByRole('button', { name: 'Mover Entradas para baixo' }));
    expect(cardapioAtual()?.secoes.map((secao) => secao.titulo).slice(0, 2)).toEqual(['Acompanhamentos', 'Entradas']);
  });

  it('cardápio do zero oferece todas as categorias em "Adicionar categoria"; a primeira começa a página 1', async () => {
    const { usuario, cardapioAtual, verEstrutura } = abrir([], []);
    expect(screen.getByText('Nenhuma categoria ainda. Escolha os serviços (passo 2) e o formato de cada um (passo 3), ou use "Adicionar categoria".')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Adicionar parte' })).not.toBeInTheDocument();

    await usuario.click(screen.getByRole('button', { name: 'Adicionar categoria' }));
    const painel = screen.getByRole('group', { name: 'Adicionar categoria' });
    // As 25 categorias da base e a linha "Escolha a categoria"
    expect(within(within(painel).getByRole('combobox', { name: 'Categoria' })).getAllByRole('option')).toHaveLength(26);
    await usuario.selectOptions(within(painel).getByRole('combobox', { name: 'Categoria' }), 'Frios');
    // A quantidade é opcional, mas tem de ser um número inteiro
    await usuario.type(within(painel).getByRole('textbox', { name: 'Quantos itens' }), 'x');
    await usuario.click(within(painel).getByRole('button', { name: 'Adicionar' }));
    expect(within(painel).getByRole('textbox', { name: 'Quantos itens' })).toHaveAccessibleDescription('Use um número inteiro a partir de 1');
    await usuario.clear(within(painel).getByRole('textbox', { name: 'Quantos itens' }));
    await usuario.type(within(painel).getByRole('textbox', { name: 'Quantos itens' }), '2');
    await usuario.click(within(painel).getByRole('button', { name: 'Adicionar' }));

    expect(screen.queryByText(/^Nenhuma categoria ainda/)).not.toBeInTheDocument();
    const frios = within(screen.getByRole('region', { name: 'Página 1: Frios' })).getByRole('region', { name: 'Frios' });
    expect(within(frios).getByText('Falta escolher 2')).toBeInTheDocument();
    // A primeira categoria do cardápio não escolhe a página
    expect(within(frios).queryByRole('radiogroup')).not.toBeInTheDocument();
    expect(cardapioAtual()?.secoes.map((secao) => [secao.titulo, secao.escolher])).toEqual([['Frios', 2]]);

    // A seguinte entra na última página
    await usuario.click(screen.getByRole('button', { name: 'Adicionar categoria' }));
    await usuario.selectOptions(within(screen.getByRole('group', { name: 'Adicionar categoria' })).getByRole('combobox', { name: 'Categoria' }), 'Massas');
    await usuario.click(within(screen.getByRole('group', { name: 'Adicionar categoria' })).getByRole('button', { name: 'Adicionar' }));
    verEstrutura();
    const massas = within(screen.getByRole('region', { name: 'Página 1: Frios' })).getByRole('region', { name: 'Massas' });
    expect(within(massas).getByRole('radio', { name: 'Na mesma página' })).toBeChecked();
  });

  it('serviço da base sem formato pede o passo 3', async () => {
    const { usuario, cardapioAtual } = abrir([], [{ tipo: 'escolherServico', servicoId: 'almoco-jantar' }]);
    expect(screen.getByRole('status')).toHaveTextContent('Escolha o formato no passo 3 para montar as partes.');
    expect(screen.queryByRole('button', { name: 'Adicionar categoria' })).not.toBeInTheDocument();
    await usuario.click(screen.getByRole('button', { name: 'Ir para Formato' }));
    expect(cardapioAtual()?.etapa).toBe(3);
  });

  it('o passo 5 sem categorias diz que elas vêm dos passos 2 e 3, sem como acrescentar', () => {
    abrir([], [], undefined, 'estrutura');
    expect(screen.getByText('Nenhuma categoria ainda: escolha os serviços e os formatos nos passos 2 e 3.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Adicionar categoria' })).not.toBeInTheDocument();
  });
});

describe('passo 4 e a tela Estrutura (fora do fluxo desde 02/10/2026) com os serviços do modelo', () => {
  const ORDEM = ['servico-coquetel-volante', 'servico-jantar', 'servico-sobremesa'];
  // Os dois serviços recebem a família Almoço/Jantar: a única com produtos na base (os formatos de teste são dela)
  const usar = (servicoId: string, nome: string): Comando => ({ tipo: 'usarServico', servicoId, nome, usar: true, ordem: ORDEM, familia: 'almoco-jantar' });
  const JANTAR_PREMIUM: FormatoProprio = {
    id: 'formato-jantar',
    servicoId: 'almoco-jantar',
    nome: 'Jantar Premium',
    partes: [
      { id: 'parte-1', nome: 'Entradas', quantidade: 1, blocosIds: ['aj-saladas-verdes'] },
      { id: 'parte-2', nome: 'Massas', quantidade: 1, blocosIds: ['aj-massas'] },
    ],
  };
  /** Coquetel volante (sem formato) e Jantar com o Jantar Premium (id-1 Entradas, id-2 Massas). */
  const COM_SERVICOS: readonly Comando[] = [
    usar('servico-jantar', 'Jantar'),
    usar('servico-coquetel-volante', 'Coquetel volante'),
    { tipo: 'escolherFormatoDoServico', servicoId: 'servico-jantar', formato: JANTAR_PREMIUM },
  ];

  it('no passo 4, cada serviço é um título ("Serviço"), na ordem do modelo, com as partes do formato dele; a parte cheia não recebe mais itens', async () => {
    const { usuario, cardapioAtual } = abrir([], COM_SERVICOS);
    expect(screen.getAllByRole('region').map((parte) => parte.getAttribute('aria-label'))).toEqual(['Título: Coquetel volante', 'Título: Jantar', 'Entradas', 'Massas']);
    const coquetel = screen.getByRole('region', { name: 'Título: Coquetel volante' });
    expect(coquetel).toHaveTextContent('Serviço');
    expect(coquetel).not.toHaveTextContent('Título principal');
    expect(coquetel).toHaveTextContent('Este título ainda não tem categorias. Escolha o formato dele no passo 3 ou use "Adicionar categoria".');
    // Sem a organização: nem setas, nem página própria, nem escolha da página
    expect(screen.queryByRole('button', { name: /^Mover / })).not.toBeInTheDocument();
    expect(screen.queryByRole('checkbox', { name: /^Página própria/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('radiogroup')).not.toBeInTheDocument();

    // A quantidade do formato do serviço é a cobrada: com 1 item, a parte fica cheia
    const entradas = screen.getByRole('region', { name: 'Entradas' });
    expect(within(entradas).getByText('escolha 1')).toBeInTheDocument();
    expect(within(entradas).getByText('Falta escolher 1')).toBeInTheDocument();
    await usuario.click(within(entradas).getByRole('button', { name: 'Adicionar item' }));
    await usuario.click(within(entradas).getByRole('button', { name: 'Adicionar: Salada Caprese' }));
    expect(within(entradas).queryByRole('button', { name: 'Adicionar item' })).not.toBeInTheDocument();
    expect(within(entradas).getByText('Esta parte já tem 1 item, como o formato pede. Para mudar, troque um item ou exclua um.')).toBeInTheDocument();
    expect(within(entradas).getByRole('textbox', { name: 'Quantidade de Salada Caprese' })).toHaveValue('3');
    expect(cardapioAtual()?.secoes[0].itens).toEqual([{ id: expect.any(String), produtoId: 'aj-141', ajustes: {} }]);
    // Sem "Marcar como adicional" no passo 4 (pedido de 02/10/2026): nem na parte do formato nem na categoria acrescentada à mão
    expect(within(entradas).queryByRole('checkbox')).not.toBeInTheDocument();
    await usuario.click(within(coquetel).getByRole('button', { name: 'Adicionar categoria em Coquetel volante' }));
    const nova = within(coquetel).getByRole('group', { name: 'Adicionar categoria em Coquetel volante' });
    await usuario.selectOptions(within(nova).getByRole('combobox', { name: 'Categoria' }), 'Canapés');
    await usuario.click(within(nova).getByRole('button', { name: 'Adicionar' }));
    const canapes = within(screen.getByRole('region', { name: 'Título: Coquetel volante' })).getByRole('region', { name: 'Canapés' });
    expect(within(canapes).queryByRole('checkbox')).not.toBeInTheDocument();
    expect(cardapioAtual()?.proposta.momentos.find((momento) => momento.id === 'servico-coquetel-volante')?.secoesIds).toHaveLength(1);
  });

  it('na tela Estrutura, os serviços têm a página própria (já marcada: cada serviço é uma página) e as setas, e as partes só resumem os itens, sem como acrescentar', async () => {
    const { usuario, cardapioAtual } = abrir([{ tipo: 'adicionarItem', secaoId: 'id-1', produtoId: 'aj-141' }], COM_SERVICOS, undefined, 'estrutura');
    expect(screen.getAllByRole('region').map((parte) => parte.getAttribute('aria-label'))).toEqual(['Título: Coquetel volante', 'Título: Jantar', 'Entradas', 'Massas']);
    expect(screen.getByRole('region', { name: 'Título: Coquetel volante' })).toHaveTextContent('Este título ainda não tem categorias.');
    expect(screen.queryByRole('button', { name: /^Adicionar categoria/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Adicionar item' })).not.toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: /^Quantidade de / })).not.toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: 'Convidados' })).not.toBeInTheDocument();
    // O resumo dos itens
    expect(screen.getByRole('region', { name: 'Entradas' })).toHaveTextContent('Salada Caprese');
    expect(screen.getByRole('region', { name: 'Massas' })).toHaveTextContent('Sem itens ainda (passo 4).');
    // Os serviços são títulos: a página própria, sem a escolha "mesma página / página seguinte". Cada serviço já vem
    // como página própria (pedido de 02/10/2026); a caixa ainda deixa desmarcar
    expect(screen.queryByRole('radiogroup')).not.toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: 'Página própria na proposta: Jantar' })).toBeChecked();
    expect(screen.getByRole('checkbox', { name: 'Página própria na proposta: Coquetel volante' })).toBeChecked();
    await usuario.click(screen.getByRole('checkbox', { name: 'Página própria na proposta: Jantar' }));
    expect(cardapioAtual()?.proposta.momentos.find((momento) => momento.id === 'servico-jantar')?.paginaPropria).toBe(false);
    // As setas movem as partes dentro do serviço
    expect(screen.getByRole('button', { name: 'Mover Entradas para cima' })).toBeDisabled();
    await usuario.click(screen.getByRole('button', { name: 'Mover Entradas para baixo' }));
    expect(cardapioAtual()?.secoes.map((secao) => secao.titulo)).toEqual(['Massas', 'Entradas']);
    expect(within(screen.getByRole('region', { name: 'Título: Jantar' })).getAllByRole('region').map((parte) => parte.getAttribute('aria-label'))).toEqual(['Massas', 'Entradas']);
  });
});

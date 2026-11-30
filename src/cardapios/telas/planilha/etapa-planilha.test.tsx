import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ALMOCO_TIPO_2, cardapioDeTeste } from '@/cardapios/testes/catalogo-gravado';
import { abrirEditor } from '../testes-apoio/editor-apoio';
import { prepararApi } from '../testes-apoio/telas-apoio';
import { ADICIONAIS_DAS_PLANILHAS } from '@/cardapios/nucleo/adicionais';
import type { Comando } from '@/cardapios/nucleo/comandos/tipos';
import { useLojaCardapio } from '../cardapio/loja';
import { Rodape } from '../cardapio/rodape';
import { EtapaPlanilha } from './etapa-planilha';
import { TabelaDeItens } from './tabela-de-itens';

const SALADA_CAPRESE: Comando = { tipo: 'adicionarItem', secaoId: 'id-1', produtoId: 'aj-141' };

/** Almoço Tipo 2 (100 convidados) com a Salada Caprese e os comandos pedidos, na Planilha e com o rodapé. */
function abrir(comandos: readonly Comando[] = []) {
  return abrirEditor(
    cardapioDeTeste([...ALMOCO_TIPO_2, SALADA_CAPRESE, ...comandos]),
    <>
      <EtapaPlanilha />
      <Rodape etapa={6} aoIr={vi.fn()} />
    </>,
  );
}

const linhaDoResumo = (rotulo: string) => screen.getByText(rotulo, { selector: 'span' }).parentElement;

describe('passo 6: Planilha', () => {
  it('mostra as partes com itens, os totais e o cálculo da quantidade em frase editável', async () => {
    const { usuario } = abrir();

    const tabela = screen.getAllByRole('table')[0];
    expect(within(tabela).getByText('Entradas')).toBeInTheDocument();
    expect(within(tabela).queryByText('Massa')).not.toBeInTheDocument();
    expect(within(tabela).getByText('Total de entradas').closest('tr')).toHaveTextContent('R$ 183,51');

    await usuario.click(screen.getByRole('button', { name: 'Como a quantidade de Salada Caprese é calculada' }));
    expect(screen.getByText('100 convidados')).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Por pessoa de Salada Caprese' })).toHaveValue('1');
    expect(screen.getByRole('textbox', { name: 'Peso da porção de Salada Caprese' })).toHaveValue('30');
    expect(screen.getByRole('textbox', { name: 'Embalagem de Salada Caprese' })).toHaveValue('1.000');
    expect(screen.getByText('3 kg')).toBeInTheDocument();

    const fc = screen.getByRole('textbox', { name: 'Fator de correção de Salada Caprese' });
    await usuario.clear(fc);
    await usuario.type(fc, '2');
    await usuario.tab();
    expect(screen.getByRole('textbox', { name: 'Quantidade de Salada Caprese' })).toHaveValue('6');
    expect(screen.getByRole('textbox', { name: 'Total de Salada Caprese' })).toHaveValue('367,02');
    expect(screen.getByText('6 kg')).toBeInTheDocument();
    expect(screen.getByText('Serve 100 porções · 3.000 g no total')).toBeInTheDocument();

    await usuario.click(screen.getByRole('button', { name: 'Fator de correção de Salada Caprese: voltar ao valor da base' }));
    expect(fc).toHaveValue('1');
    expect(screen.getByRole('textbox', { name: 'Quantidade de Salada Caprese' })).toHaveValue('3');

    await usuario.click(screen.getByRole('button', { name: 'Como a quantidade de Salada Caprese é calculada' }));
    expect(screen.queryByRole('textbox', { name: 'Fator de correção de Salada Caprese' })).not.toBeInTheDocument();
  });

  it('no passo 6 os valores se editam e cada item tem "Excluir"; não há "Trocar"', async () => {
    const { usuario, cardapioAtual } = abrir();
    const tabela = screen.getAllByRole('table')[0];
    expect(
      within(tabela)
        .getAllByRole('columnheader')
        .map((coluna) => coluna.textContent),
    ).toEqual(['Cálculo', 'Produto', 'Quantidade', 'Unidade', 'Valor unitário', 'Valor total', 'Excluir']);
    const campos = within(tabela).getAllByRole('textbox');
    expect(campos).toHaveLength(5);
    for (const campo of campos) {
      expect(campo).toBeEnabled();
      expect(campo.closest('fieldset')).toBeNull();
    }
    expect(screen.queryByRole('button', { name: /^Trocar / })).not.toBeInTheDocument();

    const preco = within(tabela).getByRole('textbox', { name: 'Preço unitário de Salada Caprese' });
    await usuario.clear(preco);
    await usuario.type(preco, '50');
    await usuario.tab();
    expect(within(tabela).getByRole('textbox', { name: 'Total de Salada Caprese' })).toHaveValue('150,00');

    await usuario.click(within(tabela).getByRole('button', { name: 'Excluir Salada Caprese' }));
    expect(cardapioAtual()?.secoes.flatMap((secao) => secao.itens)).toEqual([]);
    expect(screen.getByText('Nenhum item ainda. Escolha os itens no passo 4 (Itens).')).toBeInTheDocument();
  });

  it('na proposta de um cliente a mesma planilha é só para ver: campos desabilitados e "Trocar" no lugar de "Excluir"', async () => {
    // A busca de itens da troca consulta o Banco de itens
    prepararApi();
    const cliente = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const { usuario, cardapioAtual } = abrirEditor(
      cardapioDeTeste([...ALMOCO_TIPO_2, SALADA_CAPRESE]),
      <QueryClientProvider client={cliente}>
        <TabelaDeItens naProposta />
      </QueryClientProvider>,
    );
    const tabela = screen.getByRole('table');
    expect(
      within(tabela)
        .getAllByRole('columnheader')
        .map((coluna) => coluna.textContent),
    ).toEqual(['Cálculo', 'Produto', 'Quantidade', 'Unidade', 'Valor unitário', 'Valor total', 'Trocar']);
    expect(within(tabela).getByText('Entradas')).toBeInTheDocument();
    expect(within(tabela).getByText('Total de entradas').closest('tr')).toHaveTextContent('R$ 183,51');
    expect(within(tabela).getByRole('textbox', { name: 'Quantidade de Salada Caprese' })).toHaveValue('3');
    for (const campo of within(tabela).getAllByRole('textbox')) {
      expect(campo).toBeDisabled();
      expect(campo.closest('fieldset')).toBeDisabled();
    }
    expect(screen.queryByRole('button', { name: /^Excluir / })).not.toBeInTheDocument();

    // O cálculo da quantidade abre, também só para ver
    await usuario.click(screen.getByRole('button', { name: 'Como a quantidade de Salada Caprese é calculada' }));
    expect(screen.getByRole('textbox', { name: 'Fator de correção de Salada Caprese' })).toBeDisabled();
    await usuario.click(screen.getByRole('button', { name: 'Como a quantidade de Salada Caprese é calculada' }));

    // "Trocar" abre a busca numa linha abaixo do item e troca só aquele item
    const trocar = screen.getByRole('button', { name: 'Trocar Salada Caprese' });
    expect(trocar).toHaveAttribute('aria-expanded', 'false');
    await usuario.click(trocar);
    expect(trocar).toHaveAttribute('aria-expanded', 'true');
    const busca = within(tabela).getByRole('region', { name: 'Trocar Salada Caprese' });
    expect(busca.closest('tr')?.previousElementSibling).toBe(trocar.closest('tr'));
    await usuario.click(await within(busca).findByRole('button', { name: 'Usar este: Mix de folhas' }));
    expect(screen.queryByRole('region', { name: 'Trocar Salada Caprese' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Trocar Mix de folhas' })).toHaveAttribute('aria-expanded', 'false');
    expect(cardapioAtual()?.secoes[0].itens.map((item) => item.produtoId)).toEqual(['aj-144']);
    expect(within(tabela).getByText('Total de entradas').closest('tr')).toHaveTextContent('R$ 82,59');
  });

  it('a planilha sem itens diz o que falta: na Planilha, escolher os itens no passo 4 (Itens); na proposta, que o cardápio pronto não tem itens', () => {
    const doPasso4 = abrirEditor(cardapioDeTeste(ALMOCO_TIPO_2), <TabelaDeItens />);
    expect(screen.getByText('Nenhum item ainda. Escolha os itens no passo 4 (Itens).')).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    doPasso4.unmount();

    abrirEditor(cardapioDeTeste(ALMOCO_TIPO_2), <TabelaDeItens naProposta />);
    expect(screen.getByText('O cardápio pronto ainda não tem itens.')).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });

  it('item com quantidade fixa não usa "por pessoa"; item sem regra pede a quantidade', async () => {
    const { usuario } = abrirEditor(
      cardapioDeTeste([
        { tipo: 'escolherServico', servicoId: 'coffee-break' },
        { tipo: 'escolherTipo', tipoId: 'coffee-break-tipo-1' },
        { tipo: 'adicionarItem', secaoId: 'id-2', produtoId: 'cb-33' },
        { tipo: 'adicionarItem', secaoId: 'id-3', produtoId: 'cb-67' },
      ]),
      <EtapaPlanilha />,
    );

    await usuario.click(screen.getByRole('button', { name: 'Como a quantidade de Quiche lorraine inteira é calculada' }));
    expect(screen.getByText('5 unidades')).toBeInTheDocument();
    expect(screen.getByText('(quantidade fixa da planilha)')).toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: 'Por pessoa de Quiche lorraine inteira' })).not.toBeInTheDocument();

    await usuario.click(screen.getByRole('button', { name: 'Como a quantidade de Bolo de cenoura grande decorado é calculada' }));
    expect(screen.getByText('A planilha não traz regra de quantidade para este item: informe a quantidade na tabela.')).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Quantidade de Bolo de cenoura grande decorado' })).toHaveValue('');
  });

  it('equipe com garçom automático e funções editáveis', async () => {
    const { usuario } = abrir();

    const garcons = screen.getByRole('textbox', { name: 'Quantidade de Garçom' });
    expect(garcons).toHaveValue('5');
    // A regra do garçom não aparece mais escrita embaixo do campo; só no botão de voltar, quando o número é digitado
    expect(screen.queryByText('1 a cada 20')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Voltar para 1 a cada 20 convidados' })).not.toBeInTheDocument();
    await usuario.clear(garcons);
    await usuario.type(garcons, '6');
    await usuario.tab();
    expect(garcons).toHaveValue('6');
    await usuario.click(screen.getByRole('button', { name: 'Voltar para 1 a cada 20 convidados' }));
    expect(garcons).toHaveValue('5');
    expect(screen.queryByText('1 a cada 20')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Voltar para 1 a cada 20 convidados' })).not.toBeInTheDocument();

    const equipe = screen.getByRole('region', { name: 'Equipe' });
    await usuario.click(within(equipe).getByRole('button', { name: 'Adicionar função' }));
    const funcoes = within(equipe).getAllByRole('textbox', { name: 'Função' });
    await usuario.type(funcoes[funcoes.length - 1], 'Copeira');
    await usuario.type(within(equipe).getByRole('textbox', { name: 'Valor da diária de Copeira' }), '120');
    await usuario.tab();
    expect(within(equipe).getByRole('row', { name: /Copeira/ })).toHaveTextContent('R$ 120,00');
    expect(linhaDoResumo('Equipe')).toHaveTextContent('R$ 1.890,00');

    await usuario.click(within(equipe).getByRole('button', { name: 'Excluir Copeira' }));
    expect(linhaDoResumo('Equipe')).toHaveTextContent('R$ 1.770,00');
  });

  it('outros custos: valor, cobrança por convidado e linha nova no grupo "Outros"', async () => {
    const { usuario } = abrir();
    const outros = screen.getByRole('region', { name: 'Outros custos' });

    expect(within(outros).getByRole('row', { name: /Gelo/ })).toBeInTheDocument();
    expect(outros).not.toHaveTextContent('Entra em:');
    const frete = within(outros).getByRole('checkbox', { name: 'Cobrar Frete por convidado' });
    expect(frete).not.toBeChecked();
    await usuario.click(frete);
    expect(within(outros).getByRole('row', { name: /Frete/ })).toHaveTextContent('R$ 15.000,00');
    await usuario.click(frete);

    expect(screen.queryByText('Outros', { selector: 'span' })).not.toBeInTheDocument();
    await usuario.click(within(outros).getByRole('button', { name: 'Adicionar custo' }));
    const itens = within(outros).getAllByRole('textbox', { name: 'Item' });
    await usuario.type(itens[itens.length - 1], 'Transporte extra');
    await usuario.type(within(outros).getByRole('textbox', { name: 'Valor de Transporte extra' }), '50');
    await usuario.tab();
    expect(linhaDoResumo('Outros')).toHaveTextContent('R$ 50,00');
    await usuario.click(within(outros).getByRole('button', { name: 'Excluir Transporte extra' }));
    expect(screen.queryByText('Outros', { selector: 'span' })).not.toBeInTheDocument();
  });

  it('resumo: preço total ou por convidado digitado recalcula a margem; imposto vira encargo à parte', async () => {
    const { usuario } = abrir();

    expect(linhaDoResumo('Custo total')).toHaveTextContent('R$ 3.803,51');
    const precoTotal = screen.getByRole('textbox', { name: 'Preço total' });
    expect(precoTotal).toHaveValue('6.339,18');
    await usuario.clear(precoTotal);
    await usuario.type(precoTotal, '7.000');
    await usuario.tab();
    // 1 − 3.803,51 ÷ 7.000
    expect(screen.getByRole('textbox', { name: 'Margem' })).toHaveValue('45,66');
    expect(screen.getByRole('textbox', { name: 'Preço por convidado' })).toHaveValue('70,00');
    expect(linhaDoResumo('Margem em reais')).toHaveTextContent('R$ 3.196,49');

    const porConvidado = screen.getByRole('textbox', { name: 'Preço por convidado' });
    await usuario.clear(porConvidado);
    await usuario.type(porConvidado, '80');
    await usuario.tab();
    expect(precoTotal).toHaveValue('8.000,00');
    act(() => useLojaCardapio.getState().desfazer());
    expect(precoTotal).toHaveValue('7.000,00');

    await usuario.clear(precoTotal);
    await usuario.type(precoTotal, '3.000');
    expect(screen.getByRole('alert')).toHaveTextContent('O preço está abaixo do custo.');
    await usuario.tab();

    const imposto = screen.getByRole('textbox', { name: 'Imposto (encargos fiscais)' });
    await usuario.clear(imposto);
    await usuario.type(imposto, '10');
    await usuario.tab();
    expect(precoTotal).toHaveValue('3.000,00');
    expect(linhaDoResumo('Encargos fiscais (somados à parte)')).toHaveTextContent('R$ 300,00');
    expect(linhaDoResumo('Total com encargos')).toHaveTextContent('R$ 3.300,00');

    await usuario.clear(imposto);
    await usuario.type(imposto, '100');
    expect(imposto).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByText('O imposto precisa ficar entre 0% e 100% (sem chegar a 100%)')).toBeInTheDocument();
  });

  it('adicionais ficam fora do preço principal, com preço próprio', () => {
    // partes id-1 a id-6, Salada Caprese id-7, Sobremesas volante id-8
    abrir([
      { tipo: 'adicionarSecao', blocoId: 'aj-sobremesas-volante' },
      { tipo: 'adicionarItem', secaoId: 'id-8', produtoId: 'aj-268' },
      { tipo: 'marcarAdicional', secaoId: 'id-8', adicional: true },
    ]);

    expect(screen.getByText('adicional (fora do preço principal)').parentElement).toHaveTextContent('Sobremesas volante');
    const adicionais = screen.getByRole('region', { name: 'Adicionais' });
    expect(within(adicionais).getByRole('row', { name: /Sobremesas volante/ })).toHaveTextContent(
      'Sobremesas volanteR$ 414,96R$ 691,60R$ 6,92R$ 0,00',
    );
    expect(linhaDoResumo('Custo total')).toHaveTextContent('R$ 3.803,51');
    // Sem adicional do banco escolhido, o Resumo não tem as linhas dos adicionais escolhidos
    expect(screen.queryByText(/^Adicionais escolhidos \(/)).not.toBeInTheDocument();
    expect(screen.queryByText('Total com adicionais')).not.toBeInTheDocument();
    expect(screen.queryByText('Por convidado com adicionais')).not.toBeInTheDocument();
  });

  it('com um adicional do banco escolhido (pedido de 02/10/2026), o Resumo mostra o total dele, o total e o por convidado com adicionais; o preço do cardápio não muda', () => {
    const PAELLA = ADICIONAIS_DAS_PLANILHAS.find((adicional) => adicional.id === 'estacao-paella') as (typeof ADICIONAIS_DAS_PLANILHAS)[number];
    abrir([{ tipo: 'escolherAdicional', adicional: PAELLA, usar: true }]);
    // O cardápio custa R$ 6.339,18 (R$ 63,39 por convidado); a Paella, pela conta da planilha a 100 convidados, R$ 4.198,35 (R$ 41,98 por convidado)
    expect(screen.getByRole('textbox', { name: 'Preço total' })).toHaveValue('6.339,18');
    expect(screen.getByRole('textbox', { name: 'Preço por convidado' })).toHaveValue('63,39');
    expect(linhaDoResumo('Adicionais escolhidos (1)')).toHaveTextContent('R$ 4.198,35');
    expect(linhaDoResumo('Total com adicionais')).toHaveTextContent('R$ 10.537,53');
    expect(linhaDoResumo('Por convidado com adicionais')).toHaveTextContent('R$ 105,38');
    expect(linhaDoResumo('Custo total')).toHaveTextContent('R$ 3.803,51');
    // O adicional escolhido não é uma parte do cardápio: não entra na tabela dos adicionais do cardápio
    expect(screen.queryByRole('region', { name: 'Adicionais' })).not.toBeInTheDocument();
  });

  it('com dois adicionais escolhidos e sem convidados, o Resumo conta os dois, o total deles é zero e o por convidado com adicionais fica "—"', () => {
    const PAELLA = ADICIONAIS_DAS_PLANILHAS.find((adicional) => adicional.id === 'estacao-paella') as (typeof ADICIONAIS_DAS_PLANILHAS)[number];
    const CREPE = ADICIONAIS_DAS_PLANILHAS.find((adicional) => adicional.id === 'carrinho-crepe') as (typeof ADICIONAIS_DAS_PLANILHAS)[number];
    abrirEditor(
      cardapioDeTeste(
        [...ALMOCO_TIPO_2, SALADA_CAPRESE, { tipo: 'escolherAdicional', adicional: PAELLA, usar: true }, { tipo: 'escolherAdicional', adicional: CREPE, usar: true }],
        { convidados: null },
      ),
      <EtapaPlanilha />,
    );
    expect(linhaDoResumo('Adicionais escolhidos (2)')).toHaveTextContent('R$ 0,00');
    expect(linhaDoResumo('Total com adicionais')).toHaveTextContent((screen.getByRole('textbox', { name: 'Preço total' }) as HTMLInputElement).value);
    expect(linhaDoResumo('Por convidado com adicionais')).toHaveTextContent('—');
  });
});

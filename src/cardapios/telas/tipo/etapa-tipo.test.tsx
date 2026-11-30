import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ALMOCO_TIPO_2, cardapioDeTeste } from '@/cardapios/testes/catalogo-gravado';
import { abrirApp, passoAberto, prepararApi } from '../testes-apoio/telas-apoio';
import type { Comando } from '@/cardapios/nucleo/comandos/tipos';
import type { FormatoProprio } from '@/cardapios/nucleo/modelo';
import { api as apiDoApp } from '@/cardapios/dados/api'; // MUDANÇA NO REGRA+: a "outra janela" grava pela api, não por `fetch`

const EXECUTIVO: FormatoProprio = {
  id: 'proprio-1',
  servicoId: 'almoco-jantar',
  nome: 'Almoço executivo',
  partes: [
    { id: 'parte-1', nome: 'Entradas', quantidade: 2, blocosIds: ['aj-saladas-verdes'] },
    { id: 'parte-2', nome: 'Proteína', quantidade: 1, blocosIds: ['aj-carnes', 'aj-aves'] },
  ],
};

/** Formato só com os títulos principais (design de 28/09/2026). */
const FESTA: FormatoProprio = {
  id: 'proprio-festa',
  servicoId: 'almoco-jantar',
  nome: 'Festa',
  partes: [
    { id: 'titulo-1', nome: 'Coquetel', quantidade: null, blocosIds: [] },
    { id: 'titulo-2', nome: 'Jantar Franco-Americano', quantidade: null, blocosIds: [] },
  ],
};

const DO_COFFEE: FormatoProprio = {
  id: 'proprio-2',
  servicoId: 'coffee-break',
  nome: 'Coffee da diretoria',
  partes: [{ id: 'parte-9', nome: 'Frios', quantidade: null, blocosIds: ['cb-frios'] }],
};

/**
 * Cardápio de Almoço/Jantar (o serviço da base, como os cardápios de antes do fluxo de 30/09/2026, que têm um formato
 * só) aberto no passo 3 (Formato), com os comandos pedidos antes.
 */
const noPasso3 = (comandos: readonly Comando[] = []) =>
  cardapioDeTeste([ALMOCO_TIPO_2[0], ...comandos, { tipo: 'irParaEtapa', etapa: 3 }], { id: 'cardapio-1' });

describe('passo 3 — Formato (cardápio com o serviço da base e um formato só)', () => {
  it('mostra os formatos da Regra 3, os seus deste serviço e "Criar formato"', async () => {
    prepararApi([noPasso3()], { formatos: [EXECUTIVO, DO_COFFEE], nomes: {} });
    abrirApp('/cardapios/cardapio-1');

    await passoAberto('3. Formato'); // MUDANÇA NO REGRA+: o título saiu do corpo (vai no cabeçalho do app); o passo aberto é o da trilha
    expect(screen.queryByText(/os formatos da Regra 3 dizem/)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: '3. Formato' })).toHaveAttribute('aria-current', 'step');
    expect(screen.getByRole('list', { name: 'Partes do Tipo 2' })).toHaveTextContent('2 entradas');
    expect(screen.getByRole('list', { name: 'Partes do Almoço executivo' })).toHaveTextContent('2 entradasItens de: Saladas verdes1 proteínaItens de: Carnes e Aves');
    expect(screen.getAllByText('Seu formato')).toHaveLength(1);
    expect(screen.queryByRole('button', { name: 'Coffee da diretoria' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Criar formato' })).toBeInTheDocument();
  });

  it('renomeia um formato da Regra 3 para todos os cardápios e volta ao nome original', async () => {
    const api = prepararApi([noPasso3()]);
    const { usuario } = abrirApp('/cardapios/cardapio-1');

    await usuario.click(await screen.findByRole('button', { name: 'Renomear Tipo 2' }));
    const campo = screen.getByRole('textbox', { name: 'Novo nome de Tipo 2' });
    await usuario.clear(campo);
    await usuario.type(campo, 'Almoço completo{Enter}');
    expect(await screen.findByRole('button', { name: 'Almoço completo' })).toBeInTheDocument();
    await waitFor(() => expect(api.formatos().nomes).toEqual({ 'almoco-jantar-tipo-2': 'Almoço completo' }));
    expect(screen.getByText('Nome original: Tipo 2')).toBeInTheDocument();

    // Vazio volta ao nome de antes, sem gravar
    const gravacoes = () => api.pedidos.filter((pedido) => pedido === 'PUT /api/formatos').length;
    const antes = gravacoes();
    await usuario.click(screen.getByRole('button', { name: 'Renomear Almoço completo' }));
    await usuario.clear(screen.getByRole('textbox', { name: 'Novo nome de Almoço completo' }));
    await usuario.tab();
    expect(screen.getByRole('button', { name: 'Almoço completo' })).toBeInTheDocument();
    expect(gravacoes()).toBe(antes);

    await usuario.click(screen.getByRole('button', { name: 'Almoço completo: voltar ao nome original' }));
    expect(await screen.findByRole('button', { name: 'Tipo 2' })).toBeInTheDocument();
    await waitFor(() => expect(api.formatos().nomes).toEqual({}));
  });

  it('renomeia um formato próprio', async () => {
    const api = prepararApi([noPasso3()], { formatos: [EXECUTIVO], nomes: {} });
    const { usuario } = abrirApp('/cardapios/cardapio-1');

    await usuario.click(await screen.findByRole('button', { name: 'Renomear Almoço executivo' }));
    const campo = screen.getByRole('textbox', { name: 'Novo nome de Almoço executivo' });
    await usuario.clear(campo);
    await usuario.type(campo, 'Executivo{Enter}');
    expect(await screen.findByRole('button', { name: 'Executivo' })).toBeInTheDocument();
    await waitFor(() => expect(api.formatos().formatos[0].nome).toBe('Executivo'));
  });

  it('cria um formato: diz o que falta (a quantidade é obrigatória); salvo, ele aparece e, escolhido, monta as partes no passo 4 (Itens)', async () => {
    const api = prepararApi([noPasso3()]);
    const { usuario } = abrirApp('/cardapios/cardapio-1');

    await usuario.click(await screen.findByRole('button', { name: 'Criar formato' }));
    const janela = screen.getByRole('dialog', { name: 'Criar formato' });
    await usuario.click(within(janela).getByRole('button', { name: 'Salvar' }));
    const nomeDoFormato = within(janela).getByRole('textbox', { name: 'Nome do formato' });
    expect(nomeDoFormato).toHaveAttribute('aria-invalid', 'true');
    expect(nomeDoFormato).toHaveAccessibleDescription('Dê um nome ao formato');
    expect(within(janela).getByText('Dê um nome à parte')).toBeInTheDocument();
    expect(within(janela).getByText('Diga quantos itens')).toBeInTheDocument();
    expect(within(janela).getByText('Escolha pelo menos uma categoria')).toBeInTheDocument();

    await usuario.type(nomeDoFormato, 'Almoço executivo');
    const parte1 = within(janela).getByRole('group', { name: 'Parte 1' });
    await usuario.type(within(parte1).getByRole('textbox', { name: 'Nome da parte' }), 'Entradas');
    const quantos = within(parte1).getByRole('textbox', { name: 'Quantos itens' });
    await usuario.type(quantos, '0');
    await usuario.selectOptions(within(parte1).getByRole('combobox', { name: 'Categoria' }), 'Saladas verdes');
    await usuario.click(within(janela).getByRole('button', { name: 'Salvar' }));
    expect(within(parte1).getByText('Use um número inteiro a partir de 1')).toBeInTheDocument();
    await usuario.clear(quantos);
    await usuario.type(quantos, '2');

    await usuario.click(within(janela).getByRole('button', { name: 'Adicionar parte' }));
    const parte2 = within(janela).getByRole('group', { name: 'Parte 2' });
    await usuario.type(within(parte2).getByRole('textbox', { name: 'Nome da parte' }), 'Proteína');
    await usuario.type(within(parte2).getByRole('textbox', { name: 'Quantos itens' }), '1');
    await usuario.selectOptions(within(parte2).getByRole('combobox', { name: 'Categoria' }), 'Aves');
    await usuario.selectOptions(within(parte2).getByRole('combobox', { name: 'Juntar outra categoria' }), 'Carnes');
    await usuario.click(within(janela).getByRole('button', { name: 'Salvar' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(screen.getByRole('list', { name: 'Partes do Almoço executivo' })).toHaveTextContent('2 entradasItens de: Saladas verdes1 proteínaItens de: Carnes e Aves');
    await waitFor(() =>
      expect(api.formatos().formatos).toEqual([
        expect.objectContaining({
          servicoId: 'almoco-jantar',
          nome: 'Almoço executivo',
          partes: [
            expect.objectContaining({ nome: 'Entradas', quantidade: 2, blocosIds: ['aj-saladas-verdes'] }),
            // os blocos ficam na ordem da base
            expect.objectContaining({ nome: 'Proteína', quantidade: 1, blocosIds: ['aj-carnes', 'aj-aves'] }),
          ],
        }),
      ]),
    );

    await usuario.click(screen.getByRole('button', { name: 'Almoço executivo' }));
    expect(screen.getByRole('button', { name: 'Almoço executivo' })).toHaveAttribute('aria-pressed', 'true');
    // MUDANÇA NO REGRA+: os Itens (passo 4) ainda não vieram; a quantidade do formato, que o passo 4 cobra, confere-se no cardápio salvo.
    // Volta com a Task 6 (Itens): abrir os Itens e ver as partes "Entradas" (escolha 2) e "Proteína" (escolha 1).
    await waitFor(
      () => expect(api.cardapios.get('cardapio-1')?.formatoProprio?.partes.map((parte) => [parte.nome, parte.quantidade])).toEqual([['Entradas', 2], ['Proteína', 1]]),
      { timeout: 3_000 },
    );
  });

  it('cada parte escolhe a categoria e mostra só o nome dela, sem os itens', async () => {
    prepararApi([noPasso3()]);
    const { usuario } = abrirApp('/cardapios/cardapio-1');

    await usuario.click(await screen.findByRole('button', { name: 'Criar formato' }));
    const parte1 = within(screen.getByRole('dialog', { name: 'Criar formato' })).getByRole('group', { name: 'Parte 1' });

    // Sem nome, a parte recebe o nome da categoria; aparece só o nome dela (os itens se escolhem no passo 4)
    await usuario.selectOptions(within(parte1).getByRole('combobox', { name: 'Categoria' }), 'Massas');
    expect(within(parte1).getByRole('textbox', { name: 'Nome da parte' })).toHaveValue('Massas');
    const categorias = within(parte1).getByRole('list', { name: 'Categorias da parte 1' });
    expect(within(categorias).getAllByRole('listitem').map((item) => item.textContent)).toEqual(['Massas']);
    expect(categorias).not.toHaveTextContent('Penne');
    expect(parte1).not.toHaveTextContent('Salada Caprese');

    // A lista passa a juntar outra categoria e não oferece a que já está na parte
    const juntar = within(parte1).getByRole('combobox', { name: 'Juntar outra categoria' });
    expect(within(juntar).queryByRole('option', { name: 'Massas' })).not.toBeInTheDocument();
    await usuario.selectOptions(juntar, 'Molhos');
    expect(categorias).toHaveTextContent('Molhos');
    expect(within(parte1).getByRole('textbox', { name: 'Nome da parte' })).toHaveValue('Massas');

    await usuario.click(within(parte1).getByRole('button', { name: 'Tirar Massas' }));
    expect(within(categorias).getAllByRole('listitem').map((item) => item.textContent)).toEqual(['Molhos']);
    expect(within(parte1).queryByRole('button', { name: 'Tirar Massas' })).not.toBeInTheDocument();
  });

  it('a lista da categoria não mostra os itens da equipe (Banco de itens)', async () => {
    prepararApi([noPasso3()], undefined, { itens: [{ id: 'item-1', nome: 'Ravioli de abóbora', blocoId: 'aj-massas' }] });
    const { usuario } = abrirApp('/cardapios/cardapio-1');

    await usuario.click(await screen.findByRole('button', { name: 'Criar formato' }));
    const parte1 = within(screen.getByRole('dialog', { name: 'Criar formato' })).getByRole('group', { name: 'Parte 1' });
    await usuario.selectOptions(within(parte1).getByRole('combobox', { name: 'Categoria' }), 'Massas');
    const categorias = within(parte1).getByRole('list', { name: 'Categorias da parte 1' });
    expect(categorias).toHaveTextContent('Massas');
    expect(within(categorias).getByRole('button', { name: 'Tirar Massas' })).toBeInTheDocument();
    expect(categorias).not.toHaveTextContent('Ravioli de abóbora');
    expect(parte1).not.toHaveTextContent('seu item');
  });

  it('editar um formato em uso: o cartão avisa da versão anterior e clicar traz a versão nova', async () => {
    const api = prepararApi([noPasso3([{ tipo: 'escolherFormatoProprio', formato: EXECUTIVO }])], { formatos: [EXECUTIVO], nomes: {} });
    const { usuario } = abrirApp('/cardapios/cardapio-1');

    expect(await screen.findByRole('button', { name: 'Almoço executivo' })).toHaveAttribute('aria-pressed', 'true');
    await usuario.click(screen.getByRole('button', { name: 'Editar Almoço executivo' }));
    const janela = screen.getByRole('dialog', { name: 'Editar formato' });
    expect(within(janela).getByRole('textbox', { name: 'Nome do formato' })).toHaveValue('Almoço executivo');
    expect(within(within(janela).getByRole('group', { name: 'Parte 1' })).getByRole('textbox', { name: 'Quantos itens' })).toHaveValue('2');
    await usuario.click(within(janela).getByRole('button', { name: 'Adicionar parte' }));
    const parte3 = within(janela).getByRole('group', { name: 'Parte 3' });
    await usuario.type(within(parte3).getByRole('textbox', { name: 'Nome da parte' }), 'Sobremesas');
    await usuario.type(within(parte3).getByRole('textbox', { name: 'Quantos itens' }), '3');
    await usuario.selectOptions(within(parte3).getByRole('combobox', { name: 'Categoria' }), 'Sobremesas volante');
    await usuario.click(within(janela).getByRole('button', { name: 'Salvar' }));

    expect(await screen.findByText('Este cardápio usa uma versão anterior deste formato. Clique para atualizar.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Almoço executivo' })).toHaveAccessibleDescription(
      'Este cardápio usa uma versão anterior deste formato. Clique para atualizar.',
    );
    await usuario.click(screen.getByRole('button', { name: 'Almoço executivo' }));
    expect(screen.queryByText(/versão anterior/)).not.toBeInTheDocument();
    await waitFor(() => expect(api.cardapios.get('cardapio-1')?.formatoProprio?.partes).toHaveLength(3), { timeout: 3_000 });
  });

  it('o formato só de títulos (de 28/09) abre com as partes por completar: a categoria e a quantidade', async () => {
    const api = prepararApi([noPasso3()], { formatos: [FESTA], nomes: {} });
    const { usuario } = abrirApp('/cardapios/cardapio-1');

    await usuario.click(await screen.findByRole('button', { name: 'Editar Festa' }));
    const janela = screen.getByRole('dialog', { name: 'Editar formato' });
    const parte1 = within(janela).getByRole('group', { name: 'Parte 1' });
    expect(within(parte1).getByRole('textbox', { name: 'Nome da parte' })).toHaveValue('Coquetel');
    await usuario.click(within(janela).getByRole('button', { name: 'Salvar' }));
    expect(within(parte1).getByText('Diga quantos itens')).toBeInTheDocument();
    expect(within(parte1).getByText('Escolha pelo menos uma categoria')).toBeInTheDocument();

    await usuario.type(within(parte1).getByRole('textbox', { name: 'Quantos itens' }), '4');
    await usuario.selectOptions(within(parte1).getByRole('combobox', { name: 'Categoria' }), 'Canapés');
    await usuario.click(within(janela).getByRole('button', { name: 'Tirar a parte 2' }));
    await usuario.click(within(janela).getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await waitFor(() => expect(api.formatos().formatos[0].partes).toEqual([{ id: 'titulo-1', nome: 'Coquetel', quantidade: 4, blocosIds: ['aj-canapes'] }]));
  });

  it('excluir pede confirmação; o cardápio que usa o formato continua igual', async () => {
    const api = prepararApi([noPasso3([{ tipo: 'escolherFormatoProprio', formato: EXECUTIVO }])], { formatos: [EXECUTIVO], nomes: {} });
    const { usuario } = abrirApp('/cardapios/cardapio-1');

    await usuario.click(await screen.findByRole('button', { name: 'Excluir Almoço executivo' }));
    const janela = screen.getByRole('dialog', { name: 'Excluir o formato Almoço executivo?' });
    expect(janela).toHaveTextContent('Os cardápios que já usam este formato continuam iguais.');
    await usuario.click(within(janela).getByRole('button', { name: 'Excluir' }));

    await waitFor(() => expect(screen.queryByRole('button', { name: 'Almoço executivo' })).not.toBeInTheDocument());
    await waitFor(() => expect(api.formatos().formatos).toEqual([]));
    expect(screen.getByText('Este cardápio usa o formato "Almoço executivo", que foi excluído. As partes continuam no cardápio.')).toBeInTheDocument();
    expect(api.cardapios.get('cardapio-1')?.formatoProprio?.nome).toBe('Almoço executivo');
  });

  it('grava por cima do que está guardado agora: o que outra janela gravou não se perde', async () => {
    const api = prepararApi([noPasso3()]);
    const { usuario } = abrirApp('/cardapios/cardapio-1');
    await usuario.click(await screen.findByRole('button', { name: 'Renomear Tipo 2' }));

    // Outra janela (da mesma versão da tela) cria um formato enquanto esta está aberta
    const outraJanela = { formatos: [EXECUTIVO], nomes: {} };
    await apiDoApp.salvarFormatos(outraJanela); // MUDANÇA NO REGRA+: pela api (era `fetch`)

    const campo = screen.getByRole('textbox', { name: 'Novo nome de Tipo 2' });
    await usuario.clear(campo);
    await usuario.type(campo, 'Almoço completo{Enter}');
    await waitFor(() => expect(api.formatos().nomes).toEqual({ 'almoco-jantar-tipo-2': 'Almoço completo' }));
    expect(api.formatos().formatos).toEqual([EXECUTIVO]);
  });

  it('depois de uma importação que mudou a base, o que saiu dela não trava os formatos guardados', async () => {
    const antigo: FormatoProprio = { ...EXECUTIVO, partes: [EXECUTIVO.partes[0], { ...EXECUTIVO.partes[1], blocosIds: ['aj-bloco-que-saiu'] }] };
    const api = prepararApi([noPasso3()], { formatos: [antigo], nomes: { 'almoco-jantar-tipo-que-saiu': 'Especial' } });
    const { usuario } = abrirApp('/cardapios/cardapio-1');

    // O bloco que saiu da base não conta: a parte pede outro
    await usuario.click(await screen.findByRole('button', { name: 'Editar Almoço executivo' }));
    const janela = screen.getByRole('dialog', { name: 'Editar formato' });
    await usuario.click(within(janela).getByRole('button', { name: 'Salvar' }));
    const parte2 = within(janela).getByRole('group', { name: 'Parte 2' });
    expect(within(parte2).getByText('Escolha pelo menos uma categoria')).toBeInTheDocument();
    await usuario.selectOptions(within(parte2).getByRole('combobox', { name: 'Categoria' }), 'Carnes');
    await usuario.click(within(janela).getByRole('button', { name: 'Salvar' }));

    // Salvo, o formato fica sem o bloco que saiu, e o nome trocado de um formato que saiu é esquecido
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(api.formatos()).toEqual({ formatos: [{ ...antigo, partes: [antigo.partes[0], { ...antigo.partes[1], blocosIds: ['aj-carnes'] }] }], nomes: {} });
  });

  it('se não der para guardar, as janelas de excluir e de criar mostram o motivo', async () => {
    const antigo: FormatoProprio = { ...EXECUTIVO, id: 'proprio-antigo', nome: 'Antigo', partes: [{ ...EXECUTIVO.partes[0], blocosIds: ['aj-bloco-que-saiu'] }] };
    prepararApi([noPasso3()], { formatos: [antigo, EXECUTIVO], nomes: {} });
    const { usuario } = abrirApp('/cardapios/cardapio-1');
    const motivo = 'Não deu para guardar os formatos: Antigo: bloco aj-bloco-que-saiu não encontrado na base';

    await usuario.click(await screen.findByRole('button', { name: 'Excluir Almoço executivo' }));
    const excluir = screen.getByRole('dialog', { name: 'Excluir o formato Almoço executivo?' });
    await usuario.click(within(excluir).getByRole('button', { name: 'Excluir' }));
    expect(await within(excluir).findByText(motivo)).toBeInTheDocument();
    await usuario.click(within(excluir).getByRole('button', { name: 'Cancelar' }));

    // A janela nova começa sem o erro de antes
    await usuario.click(screen.getByRole('button', { name: 'Criar formato' }));
    const criar = screen.getByRole('dialog', { name: 'Criar formato' });
    expect(within(criar).queryByText(motivo)).not.toBeInTheDocument();
    await usuario.type(within(criar).getByRole('textbox', { name: 'Nome do formato' }), 'Almoço leve');
    await usuario.type(within(criar).getByRole('textbox', { name: 'Nome da parte' }), 'Entradas');
    await usuario.type(within(criar).getByRole('textbox', { name: 'Quantos itens' }), '2');
    await usuario.selectOptions(within(criar).getByRole('combobox', { name: 'Categoria' }), 'Saladas verdes');
    await usuario.click(within(criar).getByRole('button', { name: 'Salvar' }));
    expect(await within(criar).findByText(motivo)).toBeInTheDocument();
  });

  it('se os formatos guardados não abrirem, diz qual formato o cardápio usa', async () => {
    const api = prepararApi([noPasso3([{ tipo: 'escolherFormatoProprio', formato: EXECUTIVO }])], { formatos: [EXECUTIVO], nomes: {} });
    // MUDANÇA NO REGRA+: o servidor em memória (`interceptar`) no lugar do `fetch` trocado
    api.interceptar((caminho) =>
      caminho.endsWith('/api/formatos') ? Response.json({ erro: 'O arquivo formatos.json não é um JSON válido' }, { status: 500 }) : undefined,
    );
    abrirApp('/cardapios/cardapio-1');

    expect(await screen.findByText('Não deu para abrir os formatos guardados: O arquivo formatos.json não é um JSON válido')).toBeInTheDocument();
    expect(screen.getByText('Este cardápio usa o formato "Almoço executivo".')).toBeInTheDocument();
  });
});

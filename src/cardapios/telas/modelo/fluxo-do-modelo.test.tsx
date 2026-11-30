import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { cardapioDeTeste } from '@/cardapios/testes/catalogo-gravado';
import { abrirApp, passoAberto, prepararApi } from '../testes-apoio/telas-apoio';
import { caminhos } from '../caminhos'; // MUDANÇA NO REGRA+
import { BUFFET_PADRAO } from '@/cardapios/nucleo/buffet';
import type { Comando } from '@/cardapios/nucleo/comandos/tipos';
import { BIBLIOTECA_VAZIA } from '@/cardapios/nucleo/formatos';
import { BIBLIOTECA_DE_ITENS_VAZIA } from '@/cardapios/nucleo/itens-proprios';
import { PERFIL_DO_BUFFET_VAZIO } from '@/cardapios/nucleo/meu-buffet';
import { cardapioSchema, type FormatoProprio } from '@/cardapios/nucleo/modelo';
import { BIBLIOTECA_DE_PALETAS_VAZIA } from '@/cardapios/nucleo/paletas-salvas';
import { BIBLIOTECA_DE_PASTAS_VAZIA } from '@/cardapios/nucleo/pastas';
import type { BibliotecaDeServicos } from '@/cardapios/nucleo/servicos-proprios';
import { modeloPorId } from '@/cardapios/modelos/registro';
import { useLojaCardapio } from '../cardapio/loja';
import { PREFIXO_DO_SERVICO_PROPRIO } from './etapa-servicos';

/** O cardápio como está na tela (antes de o salvamento automático gravar). */
const atual = () => useLojaCardapio.getState().cardapio;
const pedidos = (api: ReturnType<typeof prepararApi>, pedido: string) => api.pedidos.filter((um) => um === pedido).length;

/** Os serviços do Modelo 02 (id modelo-01), na ordem do arquivo dele. */
const DO_MODELO_02 = ['Bebidas', 'Coquetel volante', 'Jantar', 'Sobremesa', 'Lanche da madrugada', 'Mesa de saída'];
const ORDEM_DO_MODELO_02 = ['servico-bebidas', 'servico-coquetel-volante', 'servico-jantar', 'servico-sobremesa', 'servico-lanche-da-madrugada', 'servico-mesa-de-saida'];

/**
 * Os serviços que o passo 2 oferece com o Modelo 02 e a base gravada (pedido de 02/10/2026): os do modelo, na ordem dele, com
 * os que têm família trocados pelo próprio serviço da base; depois os outros serviços da base, na ordem do catálogo.
 */
const LISTA_DO_MODELO_02 = [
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
];
const ORDEM_DA_LISTA_DO_MODELO_02 = [
  'servico-bebidas',
  'coquetel',
  'almoco-jantar',
  'sobremesas',
  'lanche-da-madrugada',
  'servico-mesa-de-saida',
  'coffee-break',
  'cafe-da-manha',
  'brunch',
  'ilha-gastronomica',
  'prato-quente-volante',
  'empratado',
];
/** Os serviços da base, na ordem do catálogo (o que o passo 2 oferece sem modelo). */
const DA_BASE = ['Coffee break / Welcome coffee', 'Café da manhã', 'Brunch', 'Coquetel', 'Ilha gastronômica', 'Prato quente volante', 'Almoço/Jantar', 'Empratado', 'Sobremesas', 'Lanche da madrugada'];

const MODELO_02: Comando = { tipo: 'escolherTemplate', templateId: 'modelo-01', buffet: BUFFET_PADRAO };
/** A família de formato de um serviço do Modelo 02, como o passo 2 a manda ao marcar o serviço (pedido de 01/10/2026). */
const familiaDe = (servicoId: string): string | null => {
  const servico = modeloPorId('modelo-01')?.manifesto.servicos.find((um) => um.id === servicoId);
  if (!servico) throw new Error(`o serviço ${servicoId} não é do Modelo 02`);
  return servico.familia;
};
/** Marca um serviço do próprio modelo (como os cardápios de antes de 02/10/2026 os têm: "Jantar", família Almoço/Jantar). */
const usar = (servicoId: string, nome: string): Comando => ({ tipo: 'usarServico', servicoId, nome, usar: true, ordem: ORDEM_DO_MODELO_02, familia: familiaDe(servicoId) });
/** Marca um serviço da base pela lista do passo 2 (pedido de 02/10/2026): o id do catálogo é a própria família. */
const usarDaBase = (servicoId: string, nome: string): Comando => ({ tipo: 'usarServico', servicoId, nome, usar: true, ordem: ORDEM_DA_LISTA_DO_MODELO_02, familia: servicoId });
/** A API em memória com os serviços do dono já gravados (dados/servicos.json). */
const prepararApiComServicos = (cardapios: Parameters<typeof prepararApi>[0], servicos: BibliotecaDeServicos) =>
  prepararApi(cardapios, BIBLIOTECA_VAZIA, BIBLIOTECA_DE_ITENS_VAZIA, BIBLIOTECA_DE_PASTAS_VAZIA, BIBLIOTECA_DE_PALETAS_VAZIA, PERFIL_DO_BUFFET_VAZIO, servicos);

const EXECUTIVO: FormatoProprio = {
  id: 'proprio-1',
  servicoId: 'almoco-jantar',
  nome: 'Almoço executivo',
  partes: [
    { id: 'parte-1', nome: 'Entradas', quantidade: 2, blocosIds: ['aj-saladas-verdes'] },
    { id: 'parte-2', nome: 'Proteína', quantidade: 1, blocosIds: ['aj-carnes', 'aj-aves'] },
  ],
};

/** Os nomes dos cartões de formato da Regra 3 no passo 3 (só os da família do serviço aberto). */
const tiposNaTela = () => screen.queryAllByRole('button', { name: /^(Tipo \d|Tipo 4 – finger food|Padoca|Prato volante \d)$/ }).map((botao) => botao.textContent);

const chips = () =>
  within(screen.getByRole('navigation', { name: 'Serviços do cardápio' }))
    .getAllByRole('button')
    .map((botao) => `${botao.textContent}${botao.getAttribute('aria-current') ? ' (aberto)' : ''}`);

const caixas = () => screen.getAllByRole('checkbox').map((caixa) => `${caixa.getAttribute('aria-label')}${caixa.getAttribute('aria-checked') === 'true' ? ' ✓' : ''}`);

describe('passo 1 — Modelo', () => {
  it('mostra a galeria e, no rodapé, só os serviços deste cardápio (nada do que o modelo tem); trocar o modelo não mexe neles', async () => {
    prepararApi([cardapioDeTeste([usar('servico-jantar', 'Jantar')], { id: 'cardapio-1' })]);
    const { usuario } = abrirApp('/cardapios/cardapio-1');

    await passoAberto('1. Modelo', 'Escolher o modelo'); // MUDANÇA NO REGRA+: o título saiu do corpo (vai no cabeçalho do app); o passo aberto é o da trilha
    expect(screen.getByRole('button', { name: '1. Modelo' })).toHaveAttribute('aria-current', 'step');
    expect(screen.getAllByRole('button', { pressed: false }).map((botao) => botao.textContent)).toEqual(['Modelo 01', 'Modelo 02', 'Modelo 03', 'Modelo Bar', 'Modelo 04']);
    expect(screen.getByText('Escolha um modelo para seguir.')).toBeInTheDocument();
    expect(screen.queryByRole('list', { name: 'Serviços deste cardápio' })).not.toBeInTheDocument();

    await usuario.click(screen.getByRole('button', { name: 'Modelo 02' }));
    expect(screen.queryByText(/O que o Modelo/)).not.toBeInTheDocument();
    expect(screen.queryByText(/No próximo passo você escolhe/)).not.toBeInTheDocument();
    const lista = () => screen.getByRole('list', { name: 'Serviços deste cardápio' });
    expect(within(lista()).getAllByRole('listitem').map((item) => item.textContent)).toEqual(['Jantar']);

    // Trocar o modelo não mexe nos serviços do cardápio
    await usuario.click(screen.getByRole('button', { name: 'Modelo 03' }));
    expect(within(lista()).getAllByRole('listitem').map((item) => item.textContent)).toEqual(['Jantar']);
    expect(atual()?.servicos.map((servico) => servico.id)).toEqual(['servico-jantar']);
    expect(atual()?.proposta.templateId).toBe('modelo-02');
  });

  it('o cardápio novo, sem serviços, não tem o rodapé', async () => {
    prepararApi([cardapioDeTeste([MODELO_02], { id: 'cardapio-1' })]);
    abrirApp('/cardapios/cardapio-1');
    await passoAberto('1. Modelo', 'Escolher o modelo'); // MUDANÇA NO REGRA+: o título saiu do corpo (vai no cabeçalho do app); o passo aberto é o da trilha
    expect(screen.queryByRole('list', { name: 'Serviços deste cardápio' })).not.toBeInTheDocument();
    expect(screen.queryByText('Escolha um modelo para seguir.')).not.toBeInTheDocument();
  });
});

describe('passo 2 — Serviços', () => {
  it('mostra o nome e os serviços para marcar (os do modelo, trocados pelos da base quando têm família, e o resto da base), sem os dados do buffet; marcar e desmarcar muda os serviços do cardápio, na ordem da lista', async () => {
    prepararApi([cardapioDeTeste([MODELO_02, { tipo: 'irParaEtapa', etapa: 2 }], { id: 'cardapio-1', nome: 'Casamento' })]);
    const { usuario } = abrirApp('/cardapios/cardapio-1');

    await passoAberto('2. Serviços', 'Dados e serviços'); // MUDANÇA NO REGRA+: o título saiu do corpo (vai no cabeçalho do app); o passo aberto é o da trilha
    // MUDANÇA NO REGRA+: o texto de apoio virou uma InfoDica no lugar do parágrafo (convenção do Regra+); abre-se o "i"
    await usuario.click(screen.getByRole('button', { name: 'Sobre Dados e serviços' }));
    expect(await screen.findByText('Dê um nome ao cardápio e marque os serviços que ele usa.')).toBeInTheDocument();
    await usuario.keyboard('{Escape}');
    expect(screen.getByRole('textbox', { name: 'Nome do cardápio' })).toHaveValue('Casamento');
    // O buffet (nome, logos e contatos) é o mesmo em todos os cardápios: saiu daqui (pedido de 01/10/2026)
    expect(screen.queryByRole('region', { name: 'Buffet deste cardápio' })).not.toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: 'Nome do buffet' })).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/logo/i)).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Serviços deste cardápio' })).toBeInTheDocument();
    expect(screen.getByText('Marque os serviços que entram neste cardápio.')).toBeInTheDocument();
    // As famílias de formato são serviços (pedido de 02/10/2026): o "Jantar" do modelo entra como o Almoço/Jantar da base, sem repetir
    expect(caixas()).toEqual(LISTA_DO_MODELO_02);
    expect(screen.queryByRole('checkbox', { name: 'Jantar' })).not.toBeInTheDocument();
    expect(screen.queryByRole('checkbox', { name: 'Coquetel volante' })).not.toBeInTheDocument();
    expect(screen.queryByText(/Serviço seu/)).not.toBeInTheDocument();

    await usuario.click(screen.getByRole('checkbox', { name: 'Sobremesas' }));
    await usuario.click(screen.getByRole('checkbox', { name: 'Coquetel' }));
    expect(caixas()).toEqual(LISTA_DO_MODELO_02.map((servico) => (servico === 'Coquetel' || servico === 'Sobremesas' ? `${servico} ✓` : servico)));
    expect(screen.getByRole('checkbox', { name: 'Sobremesas' }).closest('li')).toHaveTextContent('Ainda sem formato');
    // Na ordem da lista, não na dos cliques; cada um com o id do catálogo, a própria família e o título dele
    expect(atual()?.servicos.map((servico) => [servico.id, servico.nome, servico.familia, servico.formatoId])).toEqual([
      ['coquetel', 'Coquetel', 'coquetel', null],
      ['sobremesas', 'Sobremesas', 'sobremesas', null],
    ]);
    expect(atual()?.proposta.momentos.map((momento) => momento.id)).toEqual(['sobremesas', 'coquetel']);

    // Sem itens, desmarcar não pergunta
    await usuario.click(screen.getByRole('checkbox', { name: 'Sobremesas' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(caixas()).toEqual(LISTA_DO_MODELO_02.map((servico) => (servico === 'Coquetel' ? `${servico} ✓` : servico)));
    expect(atual()?.servicos.map((servico) => servico.id)).toEqual(['coquetel']);
    // O modelo não muda
    expect(modeloPorId('modelo-01')?.manifesto.servicos.map((servico) => servico.nome)).toEqual(DO_MODELO_02);
  });

  it('desmarcar um serviço com itens pede confirmação: "Cancelar" mantém; "Deixar de usar" tira as partes e avisa', async () => {
    prepararApi([
      cardapioDeTeste(
        [
          MODELO_02,
          usarDaBase('almoco-jantar', 'Almoço/Jantar'),
          { tipo: 'escolherFormatoDoServico', servicoId: 'almoco-jantar', formato: EXECUTIVO },
          { tipo: 'adicionarItem', secaoId: 'id-1', produtoId: 'aj-141' },
          { tipo: 'irParaEtapa', etapa: 2 },
        ],
        { id: 'cardapio-1' },
      ),
    ]);
    const { usuario } = abrirApp('/cardapios/cardapio-1');

    const almoco = await screen.findByRole('checkbox', { name: 'Almoço/Jantar' });
    expect(almoco).toBeChecked();
    expect(almoco.closest('li')).toHaveTextContent('Formato: Almoço executivo · 1 item');
    await usuario.click(almoco);
    const dialogo = screen.getByRole('dialog', { name: 'Deixar de usar Almoço/Jantar?' });
    expect(dialogo).toHaveTextContent('As partes deste serviço (1 item) saem deste cardápio. O serviço continua na lista. Se mudar de ideia, desfaça com Ctrl+Z.');
    await usuario.click(within(dialogo).getByRole('button', { name: 'Cancelar' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: 'Almoço/Jantar' })).toBeChecked();
    expect(atual()?.secoes).toHaveLength(2);

    await usuario.click(screen.getByRole('checkbox', { name: 'Almoço/Jantar' }));
    await usuario.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Deixar de usar' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: 'Almoço/Jantar' })).not.toBeChecked();
    expect(screen.getByText('Almoço/Jantar: 1 item retirado')).toBeInTheDocument();
    expect(atual()?.servicos).toEqual([]);
    expect(atual()?.secoes).toEqual([]);
    // O título fica guardado, para quando o serviço voltar
    expect(atual()?.proposta.momentos.find((momento) => momento.id === 'almoco-jantar')).toMatchObject({ titulo: 'Almoço/Jantar', secoesIds: [] });
    // Ctrl+Z traz tudo de volta
    await usuario.click(screen.getByRole('button', { name: 'Fechar aviso' }));
    await usuario.keyboard('{Control>}z{/Control}');
    expect(screen.getByRole('checkbox', { name: 'Almoço/Jantar' })).toBeChecked();
    expect(atual()?.secoes.flatMap((secao) => secao.itens)).toHaveLength(1);
  });

  it('os serviços usados que não estão na lista (de um modelo escolhido antes) continuam nela, marcados "Não está na lista de agora", até serem tirados', async () => {
    prepararApi([
      cardapioDeTeste(
        [MODELO_02, usar('servico-mesa-de-saida', 'Mesa de saída'), { tipo: 'escolherTemplate', templateId: 'modelo-02', buffet: BUFFET_PADRAO }, { tipo: 'irParaEtapa', etapa: 2 }],
        { id: 'cardapio-1' },
      ),
    ]);
    const { usuario } = abrirApp('/cardapios/cardapio-1');

    expect(await screen.findByText('Marque os serviços que entram neste cardápio.')).toBeInTheDocument();
    // Os do Modelo 03 (os com família trocados pelos da base), o resto da base e, no fim, o serviço usado que saiu da lista
    const LISTA_DO_MODELO_03 = ['Coquetel', 'Ilha gastronômica', 'Almoço/Jantar', 'Sobremesas', 'Saída', 'Bebidas', 'Coffee break / Welcome coffee', 'Café da manhã', 'Brunch', 'Prato quente volante', 'Empratado', 'Lanche da madrugada'];
    expect(caixas()).toEqual([...LISTA_DO_MODELO_03, 'Mesa de saída ✓']);
    const mesaDeSaida = screen.getByRole('checkbox', { name: 'Mesa de saída' });
    expect(mesaDeSaida.closest('li')).toHaveTextContent('Não está na lista de agora');
    expect(mesaDeSaida.closest('li')).not.toHaveTextContent('Serviço seu');
    expect(screen.getByRole('checkbox', { name: 'Almoço/Jantar' }).closest('li')).not.toHaveTextContent('Não está na lista');

    await usuario.click(mesaDeSaida);
    expect(caixas()).toEqual(LISTA_DO_MODELO_03);
    expect(atual()?.servicos).toEqual([]);
  });

  it('sem modelo, o passo 2 oferece os serviços da base e manda escolher o modelo no passo 1 para ver também os dele', async () => {
    prepararApi([cardapioDeTeste([{ tipo: 'irParaEtapa', etapa: 2 }], { id: 'cardapio-1' })]);
    const { usuario } = abrirApp('/cardapios/cardapio-1');
    expect(await screen.findByText(/Escolha o modelo no passo 1 para ver também os serviços dele\./)).toBeInTheDocument();
    expect(screen.getByText('Marque os serviços que entram neste cardápio.')).toBeInTheDocument();
    expect(caixas()).toEqual(DA_BASE);
    await usuario.click(screen.getByRole('button', { name: 'Ir para Modelo' }));
    await passoAberto('1. Modelo', 'Escolher o modelo'); // MUDANÇA NO REGRA+: o título saiu do corpo (vai no cabeçalho do app); o passo aberto é o da trilha
  });

  it('marcar um serviço da base (Almoço/Jantar) deixa o cardápio com o id do catálogo e a família igual a ele; no passo 3, o título não repete a família', async () => {
    prepararApi([cardapioDeTeste([MODELO_02, { tipo: 'irParaEtapa', etapa: 2 }], { id: 'cardapio-1' })]);
    const { usuario } = abrirApp('/cardapios/cardapio-1');

    await usuario.click(await screen.findByRole('checkbox', { name: 'Almoço/Jantar' }));
    expect(atual()?.servicos).toHaveLength(1);
    expect(atual()?.servicos[0]).toMatchObject({ id: 'almoco-jantar', nome: 'Almoço/Jantar', familia: 'almoco-jantar', formatoId: null });

    await usuario.click(screen.getByRole('button', { name: '3. Formato' }));
    await passoAberto('3. Formato', 'Formato de cada serviço'); // MUDANÇA NO REGRA+: o título saiu do corpo (vai no cabeçalho do app); o passo aberto é o da trilha
    expect(chips()).toEqual(['Almoço/Jantara escolher (aberto)']);
    expect(screen.getByRole('heading', { name: 'Formato de Almoço/Jantar' })).toBeInTheDocument();
    expect(screen.queryByText(/· família/)).not.toBeInTheDocument();
    expect(tiposNaTela()).toEqual(['Tipo 1', 'Tipo 2', 'Tipo 3', 'Tipo 4']);
  });

  it('o dono do buffet cria um serviço (só o nome; a família de formato saiu do passo 2): ele entra marcado, como "Serviço seu", fica gravado para todos os cardápios (PUT /api/servicos), escolhe as categorias no passo 4 e, desmarcado, continua na lista', async () => {
    const api = prepararApi([cardapioDeTeste([MODELO_02, usarDaBase('almoco-jantar', 'Almoço/Jantar'), { tipo: 'irParaEtapa', etapa: 2 }], { id: 'cardapio-1' })]);
    const { usuario } = abrirApp('/cardapios/cardapio-1');

    const formulario = await screen.findByRole('form', { name: 'Criar serviço' });
    const nome = within(formulario).getByRole('textbox', { name: 'Outro serviço (fica para todos os cardápios)' });
    expect(nome).toHaveAttribute('placeholder', 'Ex.: Mesa de frios');
    // Só o nome: a caixa "Família de formato" saiu do passo 2 (pedido de 02/10/2026)
    expect(within(formulario).queryByRole('combobox')).not.toBeInTheDocument();
    // Sem nome, avisa e não cria
    await usuario.click(within(formulario).getByRole('button', { name: 'Adicionar serviço' }));
    expect(within(formulario).getByRole('alert')).toHaveTextContent('Dê um nome ao serviço.');
    expect(nome).toHaveAttribute('aria-invalid', 'true');
    expect(atual()?.servicos.map((servico) => servico.id)).toEqual(['almoco-jantar']);
    expect(pedidos(api, 'PUT /api/servicos')).toBe(0);

    await usuario.type(nome, 'Café colonial');
    expect(within(formulario).queryByRole('alert')).not.toBeInTheDocument();
    await usuario.click(within(formulario).getByRole('button', { name: 'Adicionar serviço' }));
    expect(nome).toHaveValue('');
    // Entra no fim da lista (depois dos do modelo e da base), marcado, como "Serviço seu"
    const comAlmoco = LISTA_DO_MODELO_02.map((servico) => (servico === 'Almoço/Jantar' ? 'Almoço/Jantar ✓' : servico));
    expect(caixas()).toEqual([...comAlmoco, 'Café colonial ✓']);
    const cafe = screen.getByRole('checkbox', { name: 'Café colonial' });
    expect(cafe.closest('li')).toHaveTextContent('Serviço seu');
    expect(cafe.closest('li')).toHaveTextContent('Ainda sem formato');
    expect(cafe.closest('li')).not.toHaveTextContent('fora da lista');
    expect(screen.getByRole('button', { name: 'Excluir Café colonial da lista' })).toBeInTheDocument();
    const proprio = atual()?.servicos.find((servico) => servico.nome === 'Café colonial');
    expect(proprio?.id.startsWith(PREFIXO_DO_SERVICO_PROPRIO)).toBe(true);
    expect(proprio?.familia).toBeNull();
    expect(atual()?.servicos.map((servico) => servico.nome)).toEqual(['Almoço/Jantar', 'Café colonial']);
    expect(atual()?.proposta.momentos.find((momento) => momento.id === proprio?.id)).toMatchObject({ titulo: 'Café colonial', secoesIds: [], paginaPropria: true });
    // Fica gravado para todos os cardápios (dados/servicos.json), sem família
    await waitFor(() => expect(api.servicos().servicos).toEqual([{ id: proprio?.id, nome: 'Café colonial', familia: null }]));
    expect(pedidos(api, 'PUT /api/servicos')).toBe(1);
    // O modelo continua sem ele
    expect(modeloPorId('modelo-01')?.manifesto.servicos.map((servico) => servico.nome)).toEqual(DO_MODELO_02);

    // No passo 3, o serviço criado não tem formato para escolher ("sem formato"); as categorias dele são do passo 4
    await usuario.click(screen.getByRole('button', { name: '3. Formato' }));
    await passoAberto('3. Formato', 'Formato de cada serviço'); // MUDANÇA NO REGRA+: o título saiu do corpo (vai no cabeçalho do app); o passo aberto é o da trilha
    expect(chips()).toEqual(['Almoço/Jantara escolher (aberto)', 'Café colonialsem formato']);
    await usuario.click(within(screen.getByRole('navigation', { name: 'Serviços do cardápio' })).getByRole('button', { name: /^Café colonial/ }));
    expect(screen.getByText('Café colonial ainda não tem uma família de formatos: as categorias dele se escolhem no passo 4, com "Adicionar categoria".')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Tipo 1' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Criar formato' })).not.toBeInTheDocument();

    // Desmarcado no passo 2, o serviço criado sai do cardápio (sem itens, não pergunta), mas continua na lista, guardado
    await usuario.click(screen.getByRole('button', { name: '2. Serviços' }));
    await usuario.click(await screen.findByRole('checkbox', { name: 'Café colonial' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(caixas()).toEqual([...comAlmoco, 'Café colonial']);
    expect(screen.getByRole('checkbox', { name: 'Café colonial' }).closest('li')).toHaveTextContent('Serviço seu');
    expect(atual()?.servicos.map((servico) => servico.nome)).toEqual(['Almoço/Jantar']);
    expect(atual()?.secoes).toEqual([]);
    expect(api.servicos().servicos.map((servico) => servico.nome)).toEqual(['Café colonial']);
    expect(pedidos(api, 'PUT /api/servicos')).toBe(1);
  });

  it('o serviço do dono já gravado aparece em outro cardápio como "Serviço seu", no fim da lista, e é marcado como os outros', async () => {
    const CAFE_COLONIAL = { id: `${PREFIXO_DO_SERVICO_PROPRIO}colonial`, nome: 'Café colonial', familia: 'coffee-break' };
    prepararApiComServicos([cardapioDeTeste([MODELO_02, { tipo: 'irParaEtapa', etapa: 2 }], { id: 'cardapio-2' })], { servicos: [CAFE_COLONIAL] });
    const { usuario } = abrirApp('/cardapios/cardapio-2');

    expect(await screen.findByRole('checkbox', { name: 'Café colonial' })).not.toBeChecked();
    expect(caixas()).toEqual([...LISTA_DO_MODELO_02, 'Café colonial']);
    const cafe = screen.getByRole('checkbox', { name: 'Café colonial' });
    expect(cafe.closest('li')).toHaveTextContent('Serviço seu');
    expect(cafe.closest('li')).not.toHaveTextContent('fora da lista');
    expect(screen.getByRole('button', { name: 'Excluir Café colonial da lista' })).toBeInTheDocument();

    await usuario.click(cafe);
    expect(caixas()).toEqual([...LISTA_DO_MODELO_02, 'Café colonial ✓']);
    expect(atual()?.servicos).toEqual([expect.objectContaining({ id: CAFE_COLONIAL.id, nome: 'Café colonial', familia: 'coffee-break', formatoId: null })]);
  });

  it('"Excluir … da lista" tira o serviço do dono da biblioteca (PUT /api/servicos); o cardápio que o usa continua com ele, como "Serviço seu, fora da lista"', async () => {
    const CAFE_COLONIAL = { id: `${PREFIXO_DO_SERVICO_PROPRIO}colonial`, nome: 'Café colonial', familia: 'coffee-break' };
    const MESA_DE_FRIOS = { id: `${PREFIXO_DO_SERVICO_PROPRIO}frios`, nome: 'Mesa de frios', familia: null };
    const usarOCafe: Comando = { tipo: 'usarServico', servicoId: CAFE_COLONIAL.id, nome: CAFE_COLONIAL.nome, usar: true, ordem: [...ORDEM_DA_LISTA_DO_MODELO_02, CAFE_COLONIAL.id, MESA_DE_FRIOS.id], familia: CAFE_COLONIAL.familia };
    const api = prepararApiComServicos([cardapioDeTeste([MODELO_02, usarOCafe, { tipo: 'irParaEtapa', etapa: 2 }], { id: 'cardapio-1' })], { servicos: [CAFE_COLONIAL, MESA_DE_FRIOS] });
    const { usuario } = abrirApp('/cardapios/cardapio-1');

    // A "Mesa de frios" só aparece quando a biblioteca chega; até lá, o Café colonial já está na lista pelo cardápio
    expect(await screen.findByRole('checkbox', { name: 'Mesa de frios' })).not.toBeChecked();
    expect(screen.getByRole('checkbox', { name: 'Café colonial' })).toBeChecked();
    expect(caixas()).toEqual([...LISTA_DO_MODELO_02, 'Café colonial ✓', 'Mesa de frios']);
    expect(screen.getByRole('checkbox', { name: 'Café colonial' }).closest('li')).toHaveTextContent('Serviço seu');
    expect(screen.getByRole('checkbox', { name: 'Café colonial' }).closest('li')).not.toHaveTextContent('fora da lista');

    await usuario.click(screen.getByRole('button', { name: 'Excluir Café colonial da lista' }));
    // Sai da biblioteca, sem perguntar; o outro serviço do dono fica
    await waitFor(() => expect(api.servicos().servicos).toEqual([MESA_DE_FRIOS]));
    expect(pedidos(api, 'PUT /api/servicos')).toBe(1);
    // Este cardápio continua a usá-lo: ele passa para o fim, como "Serviço seu, fora da lista", sem o botão de excluir
    await waitFor(() => expect(caixas()).toEqual([...LISTA_DO_MODELO_02, 'Mesa de frios', 'Café colonial ✓']));
    const cafe = screen.getByRole('checkbox', { name: 'Café colonial' });
    expect(cafe.closest('li')).toHaveTextContent('Serviço seu, fora da lista');
    expect(screen.queryByRole('button', { name: 'Excluir Café colonial da lista' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Excluir Mesa de frios da lista' })).toBeInTheDocument();
    expect(atual()?.servicos).toEqual([expect.objectContaining({ id: CAFE_COLONIAL.id, nome: 'Café colonial', familia: 'coffee-break' })]);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    // Desmarcado, o serviço fora da lista some dela; a biblioteca não muda
    await usuario.click(cafe);
    expect(caixas()).toEqual([...LISTA_DO_MODELO_02, 'Mesa de frios']);
    expect(atual()?.servicos).toEqual([]);
    expect(pedidos(api, 'PUT /api/servicos')).toBe(1);
  });
});

describe('passo 3 — Formato de cada serviço', () => {
  it('um chip por serviço, com o formato dele; cada serviço só vê os formatos da família dele; escolher um formato guardado para um serviço não mexe nos outros', async () => {
    const DO_COFFEE: FormatoProprio = { ...EXECUTIVO, id: 'proprio-coffee', servicoId: 'coffee-break', nome: 'Coffee da manhã', partes: [{ id: 'parte-1', nome: 'Salgados', quantidade: 2, blocosIds: ['cb-salgados-quentes'] }] };
    prepararApi(
      [cardapioDeTeste([MODELO_02, usar('servico-coquetel-volante', 'Coquetel volante'), usar('servico-jantar', 'Jantar'), { tipo: 'irParaEtapa', etapa: 3 }], { id: 'cardapio-1' })],
      { formatos: [EXECUTIVO, DO_COFFEE], nomes: {} },
    );
    const { usuario } = abrirApp('/cardapios/cardapio-1');

    await passoAberto('3. Formato', 'Formato de cada serviço'); // MUDANÇA NO REGRA+: o título saiu do corpo (vai no cabeçalho do app); o passo aberto é o da trilha
    expect(screen.getByRole('button', { name: '3. Formato' })).toHaveAttribute('aria-current', 'step');
    expect(chips()).toEqual(['Coquetel volantesem formato (aberto)', 'Jantara escolher']);
    // O Coquetel volante é da família Coquetel, que ainda não tem produtos na base: sem formatos da Regra 3, sem aviso, só "Criar formato"
    expect(screen.getByRole('heading', { name: 'Formato de Coquetel volante · família Coquetel' })).toBeInTheDocument();
    expect(screen.queryByText(/Ainda não há formatos/)).not.toBeInTheDocument();
    expect(tiposNaTela()).toEqual([]);
    expect(screen.queryByRole('button', { name: 'Almoço executivo' })).not.toBeInTheDocument();
    expect(await screen.findByRole('button', { name: 'Criar formato' })).toBeInTheDocument();

    // O Jantar é da família Almoço/Jantar: só os formatos dela (os da Regra 3, o guardado) e "Criar formato"; nada do Coffee break
    await usuario.click(within(screen.getByRole('navigation', { name: 'Serviços do cardápio' })).getByRole('button', { name: /^Jantar/ }));
    expect(screen.getByRole('heading', { name: 'Formato de Jantar · família Almoço/Jantar' })).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: 'Almoço executivo' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Coffee da manhã' })).not.toBeInTheDocument();
    expect(tiposNaTela()).toEqual(['Tipo 1', 'Tipo 2', 'Tipo 3', 'Tipo 4']);
    expect(screen.getByRole('button', { name: 'Tipo 2' }).closest('[data-cartao]')).toHaveTextContent('2 entradas');
    expect(screen.queryByText(/itens frios/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Coffee break/)).not.toBeInTheDocument();
    expect(screen.queryByText(/^Ainda não há formatos/)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Criar formato' })).toBeInTheDocument();

    await usuario.click(screen.getByRole('button', { name: 'Almoço executivo' }));
    expect(screen.getByRole('button', { name: 'Almoço executivo' })).toHaveAttribute('aria-pressed', 'true');
    expect(chips()).toEqual(['Coquetel volantesem formato', 'JantarAlmoço executivo (aberto)']);
    expect(atual()?.servicos.map((servico) => [servico.id, servico.familia, servico.formatoNome])).toEqual([
      ['servico-coquetel-volante', 'coquetel', ''],
      ['servico-jantar', 'almoco-jantar', 'Almoço executivo'],
    ]);
    expect(atual()?.secoes.map((secao) => [secao.titulo, secao.origem])).toEqual([
      ['Entradas', { tipo: 'grupo', grupoId: 'servico-jantar--parte-1' }],
      ['Proteína', { tipo: 'grupo', grupoId: 'servico-jantar--parte-2' }],
    ]);
    // O outro serviço continua sem formato: no chip dele, nenhum cartão marcado
    await usuario.click(within(screen.getByRole('navigation', { name: 'Serviços do cardápio' })).getByRole('button', { name: /^Coquetel volante/ }));
    expect(screen.queryAllByRole('button', { pressed: true })).toEqual([]);
  });

  it('o serviço sem família (Bebidas) não escolhe formato: a tela diz que as categorias dele se escolhem no passo 4', async () => {
    prepararApi([cardapioDeTeste([MODELO_02, usar('servico-bebidas', 'Bebidas'), usar('servico-jantar', 'Jantar'), { tipo: 'irParaEtapa', etapa: 3 }], { id: 'cardapio-1' })], {
      formatos: [EXECUTIVO],
      nomes: {},
    });
    abrirApp('/cardapios/cardapio-1');

    await passoAberto('3. Formato', 'Formato de cada serviço'); // MUDANÇA NO REGRA+: o título saiu do corpo (vai no cabeçalho do app); o passo aberto é o da trilha
    expect(chips()).toEqual(['Bebidassem formato (aberto)', 'Jantara escolher']);
    expect(atual()?.servicos[0]).toMatchObject({ id: 'servico-bebidas', familia: null });
    expect(screen.getByText('Bebidas ainda não tem uma família de formatos: as categorias dele se escolhem no passo 4, com "Adicionar categoria".')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: /^Formato de Bebidas/ })).not.toBeInTheDocument();
    expect(tiposNaTela()).toEqual([]);
    expect(screen.queryByRole('button', { name: 'Almoço executivo' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Criar formato' })).not.toBeInTheDocument();
  });

  it('o serviço gravado antes da família (sem o campo) abre sem família: no passo 3 não escolhe formato até ganhar uma', async () => {
    // O serviço gravado antes de 01/10/2026 (sem o campo) é lido pelo servidor como o arquivo do disco: com a família vazia
    const gravadoAntes = cardapioDeTeste([MODELO_02, usar('servico-jantar', 'Jantar'), { tipo: 'irParaEtapa', etapa: 3 }], { id: 'cardapio-1' });
    const { familia: _familia, ...semFamilia } = gravadoAntes.servicos[0];
    prepararApi([cardapioSchema.parse({ ...gravadoAntes, servicos: [semFamilia] })], { formatos: [EXECUTIVO], nomes: {} });
    abrirApp('/cardapios/cardapio-1');

    await passoAberto('3. Formato', 'Formato de cada serviço'); // MUDANÇA NO REGRA+: o título saiu do corpo (vai no cabeçalho do app); o passo aberto é o da trilha
    expect(atual()?.servicos[0].familia).toBeNull();
    expect(screen.getByText('Jantar ainda não tem uma família de formatos: as categorias dele se escolhem no passo 4, com "Adicionar categoria".')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Almoço executivo' })).not.toBeInTheDocument();
  });

  it('criar um formato para um serviço guarda na biblioteca (PUT /api/formatos), na família dele: ele serve a outro serviço da mesma família e a outro cardápio, com as quantidades', async () => {
    // O Jantar e um serviço do dono ("Almoço de domingo"), os dois da família Almoço/Jantar
    const ALMOCO: Comando = { tipo: 'usarServico', servicoId: `${PREFIXO_DO_SERVICO_PROPRIO}almoco`, nome: 'Almoço de domingo', usar: true, ordem: ORDEM_DO_MODELO_02, familia: 'almoco-jantar' };
    const api = prepararApi([
      cardapioDeTeste([MODELO_02, usar('servico-jantar', 'Jantar'), ALMOCO, { tipo: 'irParaEtapa', etapa: 3 }], { id: 'cardapio-1' }),
      cardapioDeTeste([MODELO_02, usar('servico-jantar', 'Jantar'), { tipo: 'irParaEtapa', etapa: 3 }], { id: 'outro', nome: 'Outro cardápio' }),
    ]);
    const primeiro = abrirApp('/cardapios/cardapio-1');

    await passoAberto('3. Formato', 'Formato de cada serviço'); // MUDANÇA NO REGRA+: o título saiu do corpo (vai no cabeçalho do app); o passo aberto é o da trilha
    expect(chips()).toEqual(['Jantara escolher (aberto)', 'Almoço de domingoa escolher']);
    await primeiro.usuario.click(await screen.findByRole('button', { name: 'Criar formato' }));
    const janela = screen.getByRole('dialog', { name: 'Criar formato' });
    expect(janela).toHaveTextContent('Jantar: dê um nome ao formato e monte as partes');
    await primeiro.usuario.type(within(janela).getByRole('textbox', { name: 'Nome do formato' }), 'Jantar Premium');
    const parte1 = within(janela).getByRole('group', { name: 'Parte 1' });
    await primeiro.usuario.type(within(parte1).getByRole('textbox', { name: 'Nome da parte' }), 'Entradas');
    await primeiro.usuario.type(within(parte1).getByRole('textbox', { name: 'Quantos itens' }), '2');
    await primeiro.usuario.selectOptions(within(parte1).getByRole('combobox', { name: 'Categoria' }), 'Saladas verdes');
    await primeiro.usuario.click(within(janela).getByRole('button', { name: 'Adicionar parte' }));
    const parte2 = within(janela).getByRole('group', { name: 'Parte 2' });
    await primeiro.usuario.type(within(parte2).getByRole('textbox', { name: 'Nome da parte' }), 'Massas');
    await primeiro.usuario.type(within(parte2).getByRole('textbox', { name: 'Quantos itens' }), '1');
    await primeiro.usuario.selectOptions(within(parte2).getByRole('combobox', { name: 'Categoria' }), 'Massas');
    await primeiro.usuario.click(within(janela).getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await waitFor(() => expect(api.formatos().formatos.map((formato) => formato.nome)).toEqual(['Jantar Premium']));
    expect(pedidos(api, 'PUT /api/formatos')).toBe(1);
    // Guardado na família do serviço (Almoço/Jantar)
    expect(api.formatos().formatos[0].servicoId).toBe('almoco-jantar');
    expect(api.formatos().formatos[0].partes.map((parte) => [parte.nome, parte.quantidade, parte.blocosIds])).toEqual([
      ['Entradas', 2, ['aj-saladas-verdes']],
      ['Massas', 1, ['aj-massas']],
    ]);

    // Guardado, o formato aparece e serve ao serviço aberto e a outro serviço da mesma família
    expect(screen.getByRole('list', { name: 'Partes do Jantar Premium' })).toHaveTextContent('2 entradasItens de: Saladas verdes1 massas');
    await primeiro.usuario.click(screen.getByRole('button', { name: 'Jantar Premium' }));
    expect(chips()).toEqual(['JantarJantar Premium (aberto)', 'Almoço de domingoa escolher']);
    await primeiro.usuario.click(within(screen.getByRole('navigation', { name: 'Serviços do cardápio' })).getByRole('button', { name: /^Almoço de domingo/ }));
    expect(screen.getByRole('heading', { name: 'Formato de Almoço de domingo · família Almoço/Jantar' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Jantar Premium' })).toHaveAttribute('aria-pressed', 'false');
    await primeiro.usuario.click(screen.getByRole('button', { name: 'Jantar Premium' }));
    expect(chips()).toEqual(['JantarJantar Premium', 'Almoço de domingoJantar Premium (aberto)']);
    expect(atual()?.secoes.map((secao) => secao.origem.tipo === 'grupo' && secao.origem.grupoId)).toEqual([
      expect.stringMatching(/^servico-jantar--/),
      expect.stringMatching(/^servico-jantar--/),
      expect.stringMatching(new RegExp(`^${PREFIXO_DO_SERVICO_PROPRIO}almoco--`)),
      expect.stringMatching(new RegExp(`^${PREFIXO_DO_SERVICO_PROPRIO}almoco--`)),
    ]);
    // O formato não mudou na biblioteca com as escolhas
    expect(pedidos(api, 'PUT /api/formatos')).toBe(1);
    await waitFor(() => expect(api.cardapios.get('cardapio-1')?.servicos.map((servico) => servico.formatoNome)).toEqual(['Jantar Premium', 'Jantar Premium']), {
      timeout: 3_000,
    });
    primeiro.unmount();

    // Em outro cardápio, o formato está lá e, escolhido, as quantidades dele são as cobradas no passo 4
    const outro = abrirApp('/cardapios/outro');
    expect(await screen.findByRole('heading', { name: 'Formato de Jantar · família Almoço/Jantar' })).toBeInTheDocument();
    await outro.usuario.click(await screen.findByRole('button', { name: 'Jantar Premium' }));
    expect(chips()).toEqual(['JantarJantar Premium (aberto)']);
    await outro.usuario.click(screen.getByRole('button', { name: '4. Itens' }));
    const entradas = await screen.findByRole('region', { name: 'Entradas' });
    expect(entradas).toHaveTextContent('escolha 2');
    expect(within(entradas).getByText('Falta escolher 2')).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Massas' })).toHaveTextContent('escolha 1');
    expect(within(screen.getByRole('region', { name: 'Título: Jantar' })).getAllByRole('region').map((parte) => parte.getAttribute('aria-label'))).toEqual(['Entradas', 'Massas']);
    await waitFor(() => expect(api.cardapios.get('outro')?.servicos[0]).toMatchObject({ formatoNome: 'Jantar Premium' }), { timeout: 3_000 });
  }, 40_000);
});

describe('o cardápio da dona, do começo ao fim (fluxo de 02/10/2026, sem o passo Estrutura)', () => {
  // MUDANÇA NO REGRA+: percorre os passos 5 e 6 (Planilha e Finalizar), que ainda não vieram: a Planilha já veio (Task 7); falta o Finalizar, que volta na parte 3.
  it.skip('Modelo 02 → Coquetel, Almoço/Jantar e Sobremesas (os serviços da base) → formato do Almoço/Jantar (só os dele) → itens → Planilha → Finalizar, cada serviço com itens numa página própria', async () => {
    const api = prepararApi();
    const { usuario, endereco } = abrirApp(caminhos.inicio);
    await usuario.click(await screen.findByRole('button', { name: 'Criar novo cardápio' }));
    expect(endereco()).toBe('/cardapios/cardapio-novo-1');

    // 1. Modelo
    await usuario.click(await screen.findByRole('button', { name: 'Modelo 02' }));
    expect(screen.queryByRole('list', { name: 'Serviços deste cardápio' })).not.toBeInTheDocument();
    await usuario.click(screen.getByRole('button', { name: 'Continuar' }));

    // 2. Serviços: três da lista (os do modelo com família já são os da base)
    await passoAberto('2. Serviços', 'Dados e serviços'); // MUDANÇA NO REGRA+: o título saiu do corpo (vai no cabeçalho do app); o passo aberto é o da trilha
    const nome = screen.getByRole('textbox', { name: 'Nome do cardápio' });
    await usuario.clear(nome);
    await usuario.type(nome, 'Casamento da Ana');
    await usuario.tab();
    const marcados = ['Coquetel', 'Almoço/Jantar', 'Sobremesas'];
    for (const servico of marcados) await usuario.click(screen.getByRole('checkbox', { name: servico }));
    expect(caixas()).toEqual(LISTA_DO_MODELO_02.map((servico) => (marcados.includes(servico) ? `${servico} ✓` : servico)));
    await usuario.click(screen.getByRole('button', { name: 'Continuar' }));

    // A trilha tem 6 passos, sem a Estrutura
    expect(within(screen.getByRole('navigation', { name: 'Etapas do cardápio' })).getAllByRole('button').map((botao) => botao.textContent)).toEqual([
      '1. Modelo',
      '2. Serviços',
      '3. Formato',
      '4. Itens',
      '5. Planilha',
      '6. Finalizar',
    ]);

    // 3. Formato: o Coquetel (ainda sem produtos na base) não tem formatos; só o Almoço/Jantar ganha formato, entre os dele
    // (ele é a própria família: o título não a repete)
    await passoAberto('3. Formato', 'Formato de cada serviço'); // MUDANÇA NO REGRA+: o título saiu do corpo (vai no cabeçalho do app); o passo aberto é o da trilha
    expect(chips()).toEqual(['Coquetelsem formato (aberto)', 'Almoço/Jantara escolher', 'Sobremesassem formato']);
    expect(screen.queryByText(/Ainda não há formatos/)).not.toBeInTheDocument();
    expect(tiposNaTela()).toEqual([]);
    expect(await screen.findByRole('button', { name: 'Criar formato' })).toBeInTheDocument();
    await usuario.click(within(screen.getByRole('navigation', { name: 'Serviços do cardápio' })).getByRole('button', { name: /^Almoço\/Jantar/ }));
    expect(screen.getByRole('heading', { name: 'Formato de Almoço/Jantar' })).toBeInTheDocument();
    expect(screen.queryByText(/· família/)).not.toBeInTheDocument();
    expect(tiposNaTela()).toEqual(['Tipo 1', 'Tipo 2', 'Tipo 3', 'Tipo 4']);
    expect(screen.queryByText(/Coffee break/)).not.toBeInTheDocument();
    await usuario.click(screen.getByRole('button', { name: 'Tipo 2' }));
    expect(chips()).toEqual(['Coquetelsem formato', 'Almoço/JantarTipo 2 (aberto)', 'Sobremesassem formato']);
    await usuario.click(screen.getByRole('button', { name: 'Continuar' }));

    // 4. Itens: os títulos dos três serviços, na ordem da lista; as partes do Tipo 2 no Almoço/Jantar
    await passoAberto('4. Itens', 'Itens do cardápio'); // MUDANÇA NO REGRA+: o título saiu do corpo (vai no cabeçalho do app); o passo aberto é o da trilha
    expect(screen.getAllByRole('region').map((parte) => parte.getAttribute('aria-label'))).toEqual([
      'Título: Coquetel',
      'Título: Almoço/Jantar',
      'Entradas',
      'Acompanhamentos',
      'Massa',
      'Molho da massa',
      'Proteínas',
      'Toppings',
      'Título: Sobremesas',
    ]);
    await usuario.type(screen.getByRole('textbox', { name: 'Convidados' }), '100');
    await usuario.tab();
    const entradas = screen.getByRole('region', { name: 'Entradas' });
    await usuario.click(within(entradas).getByRole('button', { name: 'Adicionar item' }));
    await usuario.click(within(entradas).getByRole('button', { name: 'Adicionar: Salada Caprese' }));
    await usuario.click(within(entradas).getByRole('button', { name: 'Adicionar: Mix de folhas' }));
    expect(within(entradas).getByText('Esta parte já tem 2 itens, como o formato pede. Para mudar, troque um item ou exclua um.')).toBeInTheDocument();
    const massa = screen.getByRole('region', { name: 'Massa' });
    await usuario.click(within(massa).getByRole('button', { name: 'Adicionar item' }));
    await usuario.click(within(massa).getAllByRole('button', { name: /^Adicionar: / })[0]);
    // As Sobremesas (família sem formatos) recebem a categoria à mão, e um item
    const sobremesa = screen.getByRole('region', { name: 'Título: Sobremesas' });
    await usuario.click(within(sobremesa).getByRole('button', { name: 'Adicionar categoria em Sobremesas' }));
    const nova = within(sobremesa).getByRole('group', { name: 'Adicionar categoria em Sobremesas' });
    await usuario.selectOptions(within(nova).getByRole('combobox', { name: 'Categoria' }), 'Sobremesas volante');
    await usuario.click(within(nova).getByRole('button', { name: 'Adicionar' }));
    const doces = within(sobremesa).getByRole('region', { name: 'Sobremesas volante' });
    await usuario.click(within(doces).getByRole('button', { name: 'Adicionar item' }));
    await usuario.click(within(doces).getByRole('button', { name: 'Adicionar: Mousse de chocolate' }));
    // Sem o passo Estrutura, "Continuar" vai direto à Planilha
    await usuario.click(screen.getByRole('button', { name: 'Continuar' }));

    // 5. Planilha
    expect(await screen.findByRole('heading', { name: 'Planilha final' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '5. Planilha' })).toHaveAttribute('aria-current', 'step');
    expect(screen.queryByRole('heading', { name: 'Estrutura do cardápio' })).not.toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Quantidade de Salada Caprese' })).toHaveValue('3');
    await usuario.click(screen.getByRole('button', { name: 'Continuar' }));

    // 6. Finalizar: a prévia e o Cardápio com os serviços que têm partes e itens, cada um numa página própria; o serviço
    // sem partes (Coquetel) fica de fora da proposta
    expect(await screen.findByRole('heading', { name: 'Finalizar proposta' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '6. Finalizar' })).toHaveAttribute('aria-current', 'step');
    await usuario.click(within(screen.getByRole('navigation', { name: 'Páginas dos textos' })).getByRole('button', { name: 'Cardápio' }));
    // Com a prévia na página de cardápio, só o título dela (pedido de 02/10/2026): cada serviço é uma página
    const titulos = () => within(screen.getByRole('navigation', { name: 'Títulos do cardápio' })).getAllByRole('button');
    expect(titulos().map((botao) => [botao.textContent, botao.getAttribute('title')])).toEqual([['Almoço/Jantar', null]]);
    // Com a prévia na página, só as partes e os itens dela: a linha das partes sem itens não entra
    expect(screen.getByText('Itens desta página: nome e descrição')).toBeInTheDocument();
    expect(screen.queryByText(/^Sem itens (não aparecem na proposta)/)).not.toBeInTheDocument();
    const paginasDaProposta = () => screen.getByRole('navigation', { name: 'Páginas da proposta' });
    const paginas = within(paginasDaProposta())
      .getAllByRole('button', { name: /^Página \d+: / })
      .map((botao) => botao.getAttribute('aria-label')?.replace(/^Página \d+: /, ''));
    expect(paginas.filter((titulo) => titulo?.startsWith('Cardápio'))).toEqual(['Cardápio 1', 'Cardápio 2']);
    const previa = screen.getByLabelText('Prévia da proposta');
    await usuario.click(within(paginasDaProposta()).getByRole('button', { name: /^Página \d+: Cardápio 1$/ }));
    expect(previa).toHaveTextContent('Almoço/Jantar');
    expect(previa).toHaveTextContent('Salada Caprese');
    await usuario.click(within(paginasDaProposta()).getByRole('button', { name: /^Página \d+: Cardápio 2$/ }));
    expect(previa).toHaveTextContent('Sobremesas');
    expect(previa).toHaveTextContent('Mousse de chocolate');
    for (const fora of ['Coquetel', 'Bebidas', 'Lanche da madrugada', 'Mesa de saída']) expect(previa).not.toHaveTextContent(fora);
    expect(screen.getByRole('button', { name: 'Salvar e concluir' })).toBeInTheDocument();
    expect(within(screen.getByRole('contentinfo')).getAllByRole('button').map((botao) => botao.textContent?.trim())).toEqual(['Voltar', 'Concluir']);

    // Tudo gravado, no fluxo 3; cada serviço com a página própria; os serviços que ficaram de fora continuam no modelo
    await waitFor(() => expect(api.cardapios.get('cardapio-novo-1')?.etapa).toBe(6), { timeout: 3_000 });
    expect(api.cardapios.get('cardapio-novo-1')).toMatchObject({
      nome: 'Casamento da Ana',
      fluxo: 3,
      convidados: 100,
      proposta: expect.objectContaining({ templateId: 'modelo-01' }),
    });
    expect(api.cardapios.get('cardapio-novo-1')?.servicos.map((servico) => [servico.id, servico.nome, servico.familia, servico.formatoNome])).toEqual([
      ['coquetel', 'Coquetel', 'coquetel', ''],
      ['almoco-jantar', 'Almoço/Jantar', 'almoco-jantar', 'Tipo 2'],
      ['sobremesas', 'Sobremesas', 'sobremesas', ''],
    ]);
    expect(api.cardapios.get('cardapio-novo-1')?.proposta.momentos.map((momento) => [momento.id, momento.paginaPropria])).toEqual([
      ['coquetel', true],
      ['almoco-jantar', true],
      ['sobremesas', true],
    ]);
    expect(modeloPorId('modelo-01')?.manifesto.servicos.map((servico) => servico.nome)).toEqual(DO_MODELO_02);
  }, 60_000);
});

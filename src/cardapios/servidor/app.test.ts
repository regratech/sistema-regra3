// @vitest-environment node
import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { CATALOGO_MINI } from '@/cardapios/testes/catalogo-mini';
import { ADICIONAIS_DAS_PLANILHAS, BIBLIOTECA_DE_ADICIONAIS_INICIAL } from '@/cardapios/nucleo/adicionais';
import { criarCardapio } from '@/cardapios/nucleo/criar-cardapio';
import { PERFIL_DO_BUFFET_VAZIO } from '@/cardapios/nucleo/meu-buffet';
import type { Cardapio } from '@/cardapios/nucleo/modelo';
import { criarApp } from './app';
import {
  adicionaisEmArquivo,
  buffetEmArquivo,
  cardapiosEmArquivos,
  formatosEmArquivo,
  imagensEmArquivos,
  itensEmArquivo,
  paletasEmArquivo,
  pastasEmArquivo,
  servicosEmArquivo,
} from './repositorios-arquivo';
import { TAMANHO_MAXIMO_IMAGEM } from './repositorios';

const AGORA = '2026-09-17T12:00:00.000Z';
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]);

let pasta: string;
let app: ReturnType<typeof criarApp>;

beforeEach(async () => {
  pasta = await mkdtemp(path.join(os.tmpdir(), 'api-cardapios-'));
  let cardapios = 0;
  let imagens = 0;
  app = criarApp({
    catalogo: CATALOGO_MINI,
    cardapios: cardapiosEmArquivos(path.join(pasta, 'cardapios'), () => AGORA),
    formatos: formatosEmArquivo(path.join(pasta, 'formatos.json')),
    itens: itensEmArquivo(path.join(pasta, 'itens.json')),
    pastas: pastasEmArquivo(path.join(pasta, 'pastas.json')),
    paletas: paletasEmArquivo(path.join(pasta, 'paletas.json')),
    buffet: buffetEmArquivo(path.join(pasta, 'buffet.json')),
    servicos: servicosEmArquivo(path.join(pasta, 'servicos.json')),
    adicionais: adicionaisEmArquivo(path.join(pasta, 'adicionais.json')),
    imagens: imagensEmArquivos(path.join(pasta, 'uploads'), () => `00000000-0000-4000-8000-${String(++imagens).padStart(12, '0')}`),
    agora: () => AGORA,
    novoId: () => `cardapio-${++cardapios}`,
  });
});

afterEach(async () => {
  await rm(pasta, { recursive: true, force: true });
});

const enviar = (metodo: string, corpo: unknown) => ({
  method: metodo,
  headers: { 'Content-Type': 'application/json' },
  body: typeof corpo === 'string' ? corpo : JSON.stringify(corpo),
});

async function criar(nome = 'Almoço da empresa', convidados: number | null = 100): Promise<Cardapio> {
  const resposta = await app.request('/api/cardapios', enviar('POST', { nome, convidados }));
  expect(resposta.status).toBe(201);
  return (await resposta.json()) as Cardapio;
}

describe('API — catálogo', () => {
  it('devolve o catálogo inteiro', async () => {
    const resposta = await app.request('/api/catalogo');
    expect(resposta.status).toBe(200);
    expect(await resposta.json()).toEqual(CATALOGO_MINI);
  });

  it('responde 404 em português para endereço desconhecido', async () => {
    const resposta = await app.request('/api/nao-existe');
    expect(resposta.status).toBe(404);
    expect(await resposta.json()).toEqual({ erro: 'Endereço não encontrado' });
  });
});

describe('API — cardápios', () => {
  it('cria com as regras de custo copiadas e grava o arquivo', async () => {
    const cardapio = await criar();
    expect(cardapio).toEqual(
      criarCardapio({ id: 'cardapio-1', nome: 'Almoço da empresa', agora: AGORA, convidados: 100 }, CATALOGO_MINI.regras),
    );
    const salvo = JSON.parse(await readFile(path.join(pasta, 'cardapios', 'cardapio-1.json'), 'utf8'));
    expect(salvo).toEqual(cardapio);
    expect(await readdir(path.join(pasta, 'cardapios'))).toEqual(['cardapio-1.json']);
  });

  it('abre, salva com o cálculo do servidor e lista com o preço', async () => {
    const cardapio = await criar();
    const aberto = await app.request('/api/cardapios/cardapio-1');
    expect(await aberto.json()).toEqual(cardapio);

    const alterado: Cardapio = { ...cardapio, convidados: 120, etapa: 2, atualizadoEm: '2026-09-17T12:05:00.000Z' };
    const salvo = await app.request('/api/cardapios/cardapio-1', enviar('PUT', alterado));
    expect(salvo.status).toBe(200);
    const corpo = (await salvo.json()) as Cardapio;
    // sem partes: custo = equipe (garçom 6) + outros custos com 120 convidados
    const subtotal = 1770 + 180 + (10 + 2 + 1.5 + 1.5 + 2) * 120 + 150;
    // o servidor marca a hora da gravação no lugar da que veio
    expect(corpo).toMatchObject({ convidados: 120, etapa: 2, atualizadoEm: AGORA, ultimoCalculo: { convidados: 120, calculadoEm: AGORA } });
    expect(corpo.ultimoCalculo?.subtotal).toBeCloseTo(subtotal, 8);
    expect(corpo.ultimoCalculo?.total).toBeCloseTo(subtotal / 0.6, 8);
    expect(corpo.ultimoCalculo?.porConvidado).toBeCloseTo(subtotal / 0.6 / 120, 8);

    await criar('Coffee da tarde', null);
    const lista = await app.request('/api/cardapios');
    const { cardapios, problemas } = (await lista.json()) as { cardapios: unknown[]; problemas: string[] };
    expect(problemas).toEqual([]);
    expect(cardapios).toEqual([
      {
        id: 'cardapio-1',
        nome: 'Almoço da empresa',
        servicoId: null,
        tipoId: null,
        formatoNome: null,
        servicos: [],
        convidados: 120,
        etapa: 2,
        status: 'rascunho',
        uso: 'base',
        baseNome: '',
        cliente: '',
        atualizadoEm: AGORA,
        total: expect.closeTo(subtotal / 0.6, 8),
        porConvidado: expect.closeTo(subtotal / 0.6 / 120, 8),
      },
      expect.objectContaining({ id: 'cardapio-2', nome: 'Coffee da tarde', convidados: null, total: null, porConvidado: null }),
    ]);
  });

  it('não grava por cima de uma versão mais nova, feita em outra aba', async () => {
    let minuto = 0;
    const comRelogio = criarApp({
      catalogo: CATALOGO_MINI,
      cardapios: cardapiosEmArquivos(path.join(pasta, 'cardapios')),
      formatos: formatosEmArquivo(path.join(pasta, 'formatos.json')),
      itens: itensEmArquivo(path.join(pasta, 'itens.json')),
      pastas: pastasEmArquivo(path.join(pasta, 'pastas.json')),
      paletas: paletasEmArquivo(path.join(pasta, 'paletas.json')),
      imagens: imagensEmArquivos(path.join(pasta, 'uploads')),
      agora: () => `2026-09-21T10:${String(minuto++).padStart(2, '0')}:00.000Z`,
      novoId: () => 'cardapio-1',
    });
    const gravar = (cardapio: Cardapio, versaoBase: string) =>
      comRelogio.request('/api/cardapios/cardapio-1', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', 'X-Versao-Base': versaoBase },
        body: JSON.stringify(cardapio),
      });
    const criado = (await (await comRelogio.request('/api/cardapios', enviar('POST', { nome: 'Almoço', convidados: 100 }))).json()) as Cardapio;

    const abaA = await gravar({ ...criado, nome: 'Aba A' }, criado.atualizadoEm);
    expect(abaA.status).toBe(200);
    const versaoA = ((await abaA.json()) as Cardapio).atualizadoEm;
    expect(versaoA).not.toBe(criado.atualizadoEm);

    // A aba B abriu antes da gravação da A: não grava por cima
    const abaB = await gravar({ ...criado, nome: 'Aba B' }, criado.atualizadoEm);
    expect(abaB.status).toBe(409);
    expect(await abaB.json()).toEqual({ erro: 'Este cardápio foi mudado em outra aba ou janela. Recarregue a página para continuar.' });
    expect(((await (await comRelogio.request('/api/cardapios/cardapio-1')).json()) as Cardapio).nome).toBe('Aba A');

    // A aba A continua gravando a partir da versão dela
    expect((await gravar({ ...criado, nome: 'Aba A de novo' }, versaoA)).status).toBe(200);

    // Duas abas gravando no mesmo instante, a partir da mesma versão: só uma grava
    const atual = (await (await comRelogio.request('/api/cardapios/cardapio-1')).json()) as Cardapio;
    const juntas = await Promise.all([
      gravar({ ...atual, nome: 'Aba C' }, atual.atualizadoEm),
      gravar({ ...atual, nome: 'Aba D' }, atual.atualizadoEm),
    ]);
    expect(juntas.map((resposta) => resposta.status).sort()).toEqual([200, 409]);
  });

  it('arquiva em vez de apagar', async () => {
    await criar();
    const apagado = await app.request('/api/cardapios/cardapio-1', { method: 'DELETE' });
    expect(apagado.status).toBe(204);
    expect(await readdir(path.join(pasta, 'cardapios', '.arquivados'))).toEqual(['cardapio-1-2026-09-17T12-00-00-000Z.json']);
    expect((await app.request('/api/cardapios/cardapio-1')).status).toBe(404);
    expect((await app.request('/api/cardapios/cardapio-1', { method: 'DELETE' })).status).toBe(404);
    const lista = (await (await app.request('/api/cardapios')).json()) as { cardapios: unknown[] };
    expect(lista.cardapios).toEqual([]);
  });

  it('a Lixeira mostra o cardápio apagado, restaura e apaga de vez', async () => {
    await criar('Primeiro');
    await criar('Segundo');
    await app.request('/api/cardapios/cardapio-1', { method: 'DELETE' });
    const chave = 'cardapio-1-2026-09-17T12-00-00-000Z';
    const lixeira = async () =>
      ((await (await app.request('/api/lixeira')).json()) as { itens: { chave: string; apagadoEm: string; resumo: { nome: string }; cardapio: { id: string; nome: string } }[] }).itens;
    expect((await lixeira()).map((item) => [item.chave, item.apagadoEm, item.resumo.nome])).toEqual([[chave, AGORA, 'Primeiro']]);
    // O item traz o cardápio apagado inteiro (06/10/2026): a tela desenha a capa dele sem pedir o cardápio de novo
    const [item] = await lixeira();
    expect(item.cardapio).toMatchObject({ id: 'cardapio-1', nome: 'Primeiro' });
    expect(item.cardapio).toEqual(JSON.parse(await readFile(path.join(pasta, 'cardapios', '.arquivados', `${chave}.json`), 'utf8')));

    expect((await app.request(`/api/lixeira/${chave}/restaurar`, { method: 'POST' })).status).toBe(204);
    expect(await lixeira()).toEqual([]);
    expect((await app.request('/api/cardapios/cardapio-1')).status).toBe(200);

    await app.request('/api/cardapios/cardapio-1', { method: 'DELETE' });
    expect((await app.request(`/api/lixeira/${chave}`, { method: 'DELETE' })).status).toBe(204);
    expect(await readdir(path.join(pasta, 'cardapios', '.arquivados'))).toEqual([]);
    expect((await app.request(`/api/lixeira/${chave}`, { method: 'DELETE' })).status).toBe(404);
    expect((await app.request(`/api/lixeira/${chave}/restaurar`, { method: 'POST' })).status).toBe(404);
    expect((await app.request('/api/lixeira/..%2Fcardapio-2', { method: 'DELETE' })).status).toBe(404);
    expect(await readdir(path.join(pasta, 'cardapios'))).toEqual(['.arquivados', 'cardapio-2.json']);
  });

  it('recusa dados inválidos com mensagens em português', async () => {
    const semNome = await app.request('/api/cardapios', enviar('POST', { nome: ' ', convidados: 10 }));
    expect(semNome.status).toBe(400);
    expect(await semNome.json()).toEqual({ erro: 'Novo cardápio inválido: nome: não pode ficar vazio' });

    const semConvidados = await app.request('/api/cardapios', enviar('POST', { nome: 'X', convidados: 0 }));
    expect(await semConvidados.json()).toEqual({ erro: 'Novo cardápio inválido: convidados: precisa ser maior ou igual a 1' });

    const quebrado = await app.request('/api/cardapios', enviar('POST', '{nome:'));
    expect(quebrado.status).toBe(400);
    expect(await quebrado.json()).toEqual({ erro: 'Envie os dados em JSON' });

    const cardapio = await criar();
    const outroId = await app.request('/api/cardapios/cardapio-1', enviar('PUT', { ...cardapio, id: 'outro' }));
    expect(outroId.status).toBe(400);
    expect(await outroId.json()).toEqual({ erro: 'O id do cardápio não confere com o endereço' });

    const etapaErrada = await app.request('/api/cardapios/cardapio-1', enviar('PUT', { ...cardapio, etapa: 9 }));
    expect(etapaErrada.status).toBe(400);
    expect(((await etapaErrada.json()) as { erro: string }).erro).toMatch(/^Cardápio inválido: etapa: /);

    const inexistente = await app.request('/api/cardapios/sumiu', enviar('PUT', { ...cardapio, id: 'sumiu' }));
    expect(inexistente.status).toBe(404);
    expect((await app.request('/api/cardapios/..%2Fbuffet')).status).toBe(404);
  });

  it('aponta arquivos de cardápio quebrados sem derrubar a lista', async () => {
    await criar();
    await writeFile(path.join(pasta, 'cardapios', 'quebrado.json'), '{', 'utf8');
    await writeFile(path.join(pasta, 'cardapios', 'antigo.json'), JSON.stringify({ id: 'antigo' }), 'utf8');
    const lista = (await (await app.request('/api/cardapios')).json()) as { cardapios: { id: string }[]; problemas: string[] };
    expect(lista.cardapios.map((c) => c.id)).toEqual(['cardapio-1']);
    expect(lista.problemas).toEqual([
      expect.stringMatching(/^O cardápio antigo\.json está inválido: nome: campo obrigatório/),
      'O arquivo quebrado.json não é um JSON válido',
    ]);
    const aberto = await app.request('/api/cardapios/quebrado');
    expect(aberto.status).toBe(500);
    expect(await aberto.json()).toEqual({ erro: 'O arquivo quebrado.json não é um JSON válido' });
  });
});

describe('API — Meu buffet (o nome, os contatos e o logo, os mesmos em todos os cardápios)', () => {
  const PERFIL = { nome: 'Buffet Sabor', instagram: '@sabor', telefone: '(11) 91234-5678', logoClaro: 'logo.png' };

  it('começa em branco e grava o perfil em buffet.json', async () => {
    expect(await (await app.request('/api/buffet')).json()).toEqual(PERFIL_DO_BUFFET_VAZIO);
    const salvo = await app.request('/api/buffet', enviar('PUT', PERFIL));
    expect(salvo.status).toBe(200);
    expect(await salvo.json()).toEqual(PERFIL);
    expect(JSON.parse(await readFile(path.join(pasta, 'buffet.json'), 'utf8'))).toEqual(PERFIL);
    expect(await (await app.request('/api/buffet')).json()).toEqual(PERFIL);
  });

  it('o que faltar no corpo fica em branco; campo errado ou JSON quebrado é recusado em português e nada é gravado', async () => {
    // Só o nome: os outros campos ficam vazios
    const soONome = await app.request('/api/buffet', enviar('PUT', { nome: 'Buffet Sabor' }));
    expect(soONome.status).toBe(200);
    expect(await soONome.json()).toEqual({ ...PERFIL_DO_BUFFET_VAZIO, nome: 'Buffet Sabor' });

    const nomeErrado = await app.request('/api/buffet', enviar('PUT', { ...PERFIL, nome: 123 }));
    expect(nomeErrado.status).toBe(400);
    expect(((await nomeErrado.json()) as { erro: string }).erro).toMatch(/^Dados do buffet inválidos: nome/);
    const logoErrado = await app.request('/api/buffet', enviar('PUT', { ...PERFIL, logoClaro: 7 }));
    expect(logoErrado.status).toBe(400);
    expect(((await logoErrado.json()) as { erro: string }).erro).toMatch(/^Dados do buffet inválidos: logoClaro/);
    const quebrado = await app.request('/api/buffet', enviar('PUT', '{"nome":'));
    expect(quebrado.status).toBe(400);
    // O perfil continua o último gravado
    expect(await (await app.request('/api/buffet')).json()).toEqual({ ...PERFIL_DO_BUFFET_VAZIO, nome: 'Buffet Sabor' });
  });

  it('o "logoEscuro" de quando eram dois logos (até 05/10/2026) é aceito e descartado, no PUT e num buffet.json antigo', async () => {
    // Um cliente antigo ainda manda o logoEscuro: grava sem ele
    const salvo = await app.request('/api/buffet', enviar('PUT', { ...PERFIL, logoEscuro: 'escuro.png' }));
    expect(salvo.status).toBe(200);
    expect(await salvo.json()).toEqual(PERFIL);
    expect(JSON.parse(await readFile(path.join(pasta, 'buffet.json'), 'utf8'))).toEqual(PERFIL);

    // Um buffet.json gravado na época dos dois logos: abre normalmente, só com o logo que ficou
    await writeFile(path.join(pasta, 'buffet.json'), JSON.stringify({ ...PERFIL, logoClaro: 'claro.png', logoEscuro: 'escuro.png' }));
    const aberto = await app.request('/api/buffet');
    expect(aberto.status).toBe(200);
    expect(await aberto.json()).toEqual({ ...PERFIL, logoClaro: 'claro.png' });
  });

  it('um buffet.json quebrado é apontado, sem derrubar o resto da API', async () => {
    await writeFile(path.join(pasta, 'buffet.json'), '{"nome": 5}');
    const aberto = await app.request('/api/buffet');
    expect(aberto.status).toBe(500);
    expect(((await aberto.json()) as { erro: string }).erro).toMatch(/^O arquivo buffet\.json está inválido: nome/);
    expect((await app.request('/api/catalogo')).status).toBe(200);
  });
});

describe('API — serviços do dono do buffet (para marcar em todos os cardápios)', () => {
  const CAFE_COLONIAL = { id: 'servico-proprio-1', nome: 'Café colonial', familia: 'coffee-break' };
  const MESA_DE_FRIOS = { id: 'servico-proprio-2', nome: 'Mesa de frios', familia: null };

  it('começa vazia e grava os serviços em servicos.json', async () => {
    expect(await (await app.request('/api/servicos')).json()).toEqual({ servicos: [] });
    const biblioteca = { servicos: [CAFE_COLONIAL, MESA_DE_FRIOS] };
    const salvo = await app.request('/api/servicos', enviar('PUT', biblioteca));
    expect(salvo.status).toBe(200);
    expect(await salvo.json()).toEqual(biblioteca);
    expect(JSON.parse(await readFile(path.join(pasta, 'servicos.json'), 'utf8'))).toEqual(biblioteca);
    expect(await (await app.request('/api/servicos')).json()).toEqual(biblioteca);
  });

  it('a família que faltar fica null; nome vazio, lista fora do esquema, ids repetidos e JSON quebrado são recusados em português e nada é gravado', async () => {
    const semFamilia = await app.request('/api/servicos', enviar('PUT', { servicos: [{ id: 'servico-proprio-2', nome: 'Mesa de frios' }] }));
    expect(semFamilia.status).toBe(200);
    expect(await semFamilia.json()).toEqual({ servicos: [MESA_DE_FRIOS] });

    const semNome = await app.request('/api/servicos', enviar('PUT', { servicos: [{ ...CAFE_COLONIAL, nome: '' }] }));
    expect(semNome.status).toBe(400);
    expect(((await semNome.json()) as { erro: string }).erro).toMatch(/^Serviços inválidos: servicos\.0\.nome/);
    const foraDoEsquema = await app.request('/api/servicos', enviar('PUT', { servicos: 'nenhum' }));
    expect(foraDoEsquema.status).toBe(400);
    expect(((await foraDoEsquema.json()) as { erro: string }).erro).toMatch(/^Serviços inválidos: servicos/);
    const repetidos = await app.request('/api/servicos', enviar('PUT', { servicos: [CAFE_COLONIAL, { ...MESA_DE_FRIOS, id: CAFE_COLONIAL.id }] }));
    expect(repetidos.status).toBe(400);
    expect(await repetidos.json()).toEqual({ erro: 'Serviços inválidos: há ids repetidos' });
    const quebrado = await app.request('/api/servicos', enviar('PUT', '{"servicos":'));
    expect(quebrado.status).toBe(400);
    // A biblioteca continua a última gravada
    expect(await (await app.request('/api/servicos')).json()).toEqual({ servicos: [MESA_DE_FRIOS] });
    expect(JSON.parse(await readFile(path.join(pasta, 'servicos.json'), 'utf8'))).toEqual({ servicos: [MESA_DE_FRIOS] });
  });

  it('um servicos.json quebrado é apontado, sem derrubar o resto da API', async () => {
    await writeFile(path.join(pasta, 'servicos.json'), JSON.stringify({ servicos: [{ id: 'servico-proprio-1', nome: 5 }] }), 'utf8');
    const aberto = await app.request('/api/servicos');
    expect(aberto.status).toBe(500);
    expect(((await aberto.json()) as { erro: string }).erro).toMatch(/^O arquivo servicos\.json está inválido: servicos\.0\.nome/);
    expect((await app.request('/api/catalogo')).status).toBe(200);
  });
});

describe('API — banco de adicionais da proposta (pedido de 02/10/2026)', () => {
  const SEM_CONTA = { pax: 100, itens: [], equipe: [], outros: [], margemPct: 0, comissaoPct: 0, impostoPct: 0 };
  const MESA_DE_QUEIJOS = { id: 'adicional-1', nome: 'Mesa de queijos', grupo: 'Ilhas', descricao: 'Queijos e embutidos da casa.', inclui: ['Brie', 'Gorgonzola'], ...SEM_CONTA, porConvidado: 12.5 };
  const CARRINHO = { id: 'adicional-2', nome: 'Carrinho de crepe', grupo: '', descricao: '', inclui: [], ...SEM_CONTA, porConvidado: 100 };

  it('sem arquivo, o banco começa com os 21 das planilhas da Regra 3 (e nada é gravado só por ler)', async () => {
    const resposta = await app.request('/api/adicionais');
    expect(resposta.status).toBe(200);
    const banco = (await resposta.json()) as { adicionais: { id: string }[] };
    expect(banco).toEqual(BIBLIOTECA_DE_ADICIONAIS_INICIAL);
    expect(banco.adicionais).toHaveLength(21);
    expect(banco.adicionais.map((adicional) => adicional.id)).toEqual(ADICIONAIS_DAS_PLANILHAS.map((adicional) => adicional.id));
    expect(banco.adicionais[7]).toMatchObject({ id: 'estacao-paella', nome: 'Paella espanhola', margemPct: 40 });
    expect(await readdir(pasta)).not.toContain('adicionais.json');
  });

  it('grava o banco em adicionais.json e devolve o gravado; a descrição, o "inclui" e a conta que faltarem ficam vazios', async () => {
    const biblioteca = { adicionais: [...ADICIONAIS_DAS_PLANILHAS, MESA_DE_QUEIJOS] };
    const salvo = await app.request('/api/adicionais', enviar('PUT', biblioteca));
    expect(salvo.status).toBe(200);
    expect(await salvo.json()).toEqual(biblioteca);
    expect(JSON.parse(await readFile(path.join(pasta, 'adicionais.json'), 'utf8'))).toEqual(biblioteca);
    expect(await (await app.request('/api/adicionais')).json()).toEqual(biblioteca);

    // O banco é o que foi gravado por último: tirar os das planilhas vale, e o que faltar no esquema ganha o padrão
    const semDescricao = await app.request('/api/adicionais', enviar('PUT', { adicionais: [{ id: 'adicional-2', nome: 'Carrinho de crepe', porConvidado: 100 }] }));
    expect(semDescricao.status).toBe(200);
    expect(await semDescricao.json()).toEqual({ adicionais: [CARRINHO] });
    expect(await (await app.request('/api/adicionais')).json()).toEqual({ adicionais: [CARRINHO] });
    const vazio = await app.request('/api/adicionais', enviar('PUT', { adicionais: [] }));
    expect(vazio.status).toBe(200);
    expect(await (await app.request('/api/adicionais')).json()).toEqual({ adicionais: [] });
  });

  it('grava um adicional com a conta da planilha (itens, equipe, outros valores e percentuais), com os padrões do que faltar; sem valor fechado nem conta também é aceito', async () => {
    const comConta = {
      id: 'adicional-5',
      nome: 'Estação de queijos',
      grupo: 'Estações Gastronômicas',
      pax: 80,
      itens: [{ categoria: 'Queijos', nome: 'Brie', porPax: 1, custo: 144 }],
      equipe: [{ nome: 'Chef', quantidade: 1, valorDiaria: 400 }],
      outros: [{ nome: 'Frete', quantidade: 1, unitario: 300, porConvidado: false }],
      margemPct: 40,
    };
    const salvo = await app.request('/api/adicionais', enviar('PUT', { adicionais: [comConta, { id: 'adicional-6', nome: 'Ilha nova' }] }));
    expect(salvo.status).toBe(200);
    expect(await salvo.json()).toEqual({
      adicionais: [
        {
          ...comConta,
          descricao: '',
          inclui: [],
          itens: [{ categoria: 'Queijos', nome: 'Brie', und: 'G', porPax: 1, pesoUnitario: 0, precoUnitario: 0, custo: 144 }],
          equipe: [{ nome: 'Chef', quantidade: 1, diarias: 1, valorDiaria: 400 }],
          outros: [{ nome: 'Frete', quantidade: 1, unitario: 300, porConvidado: false, grupoResumo: 'cmv' }],
          comissaoPct: 0,
          impostoPct: 0,
        },
        { id: 'adicional-6', nome: 'Ilha nova', grupo: '', descricao: '', inclui: [], ...SEM_CONTA },
      ],
    });
    expect(JSON.parse(await readFile(path.join(pasta, 'adicionais.json'), 'utf8'))).toEqual(await (await app.request('/api/adicionais')).json());
    // A conta inválida é recusada: pax zero, item sem nome ou com custo negativo, outro valor com grupo desconhecido
    const paxZero = await app.request('/api/adicionais', enviar('PUT', { adicionais: [{ ...comConta, pax: 0 }] }));
    expect(paxZero.status).toBe(400);
    expect(((await paxZero.json()) as { erro: string }).erro).toMatch(/^Adicionais inválidos: adicionais\.0\.pax/);
    const semNomeDoItem = await app.request('/api/adicionais', enviar('PUT', { adicionais: [{ ...comConta, itens: [{ porPax: 1, custo: 10 }] }] }));
    expect(semNomeDoItem.status).toBe(400);
    expect(((await semNomeDoItem.json()) as { erro: string }).erro).toMatch(/^Adicionais inválidos: adicionais\.0\.itens\.0\.nome/);
    const custoNegativo = await app.request('/api/adicionais', enviar('PUT', { adicionais: [{ ...comConta, itens: [{ nome: 'Brie', porPax: 1, custo: -1 }] }] }));
    expect(custoNegativo.status).toBe(400);
    const grupoResumo = await app.request('/api/adicionais', enviar('PUT', { adicionais: [{ ...comConta, outros: [{ nome: 'Frete', quantidade: 1, unitario: 1, porConvidado: false, grupoResumo: 'x' }] }] }));
    expect(grupoResumo.status).toBe(400);
    expect(((await grupoResumo.json()) as { erro: string }).erro).toMatch(/^Adicionais inválidos: adicionais\.0\.outros\.0\.grupoResumo/);
    // Nada disso foi gravado
    expect(((await (await app.request('/api/adicionais')).json()) as { adicionais: unknown[] }).adicionais).toHaveLength(2);
  });

  it('nome vazio, valor negativo, lista fora do esquema, ids repetidos e JSON quebrado são recusados em português e nada é gravado', async () => {
    expect((await app.request('/api/adicionais', enviar('PUT', { adicionais: [MESA_DE_QUEIJOS] }))).status).toBe(200);

    const semNome = await app.request('/api/adicionais', enviar('PUT', { adicionais: [{ ...MESA_DE_QUEIJOS, nome: '' }] }));
    expect(semNome.status).toBe(400);
    expect(((await semNome.json()) as { erro: string }).erro).toMatch(/^Adicionais inválidos: adicionais\.0\.nome/);
    const negativo = await app.request('/api/adicionais', enviar('PUT', { adicionais: [{ ...MESA_DE_QUEIJOS, porConvidado: -1 }] }));
    expect(negativo.status).toBe(400);
    expect(((await negativo.json()) as { erro: string }).erro).toMatch(/^Adicionais inválidos: adicionais\.0\.porConvidado/);
    const foraDoEsquema = await app.request('/api/adicionais', enviar('PUT', { adicionais: 'nenhum' }));
    expect(foraDoEsquema.status).toBe(400);
    expect(((await foraDoEsquema.json()) as { erro: string }).erro).toMatch(/^Adicionais inválidos: adicionais/);
    const repetidos = await app.request('/api/adicionais', enviar('PUT', { adicionais: [MESA_DE_QUEIJOS, { ...CARRINHO, id: MESA_DE_QUEIJOS.id }] }));
    expect(repetidos.status).toBe(400);
    expect(await repetidos.json()).toEqual({ erro: 'Adicionais inválidos: há ids repetidos' });
    const quebrado = await app.request('/api/adicionais', enviar('PUT', '{"adicionais":'));
    expect(quebrado.status).toBe(400);
    // O banco continua o último gravado
    expect(await (await app.request('/api/adicionais')).json()).toEqual({ adicionais: [MESA_DE_QUEIJOS] });
    expect(JSON.parse(await readFile(path.join(pasta, 'adicionais.json'), 'utf8'))).toEqual({ adicionais: [MESA_DE_QUEIJOS] });
  });

  it('um adicionais.json quebrado é apontado, sem derrubar o resto da API', async () => {
    await writeFile(path.join(pasta, 'adicionais.json'), JSON.stringify({ adicionais: [{ id: 'adicional-1', nome: 5, porConvidado: 1 }] }), 'utf8');
    const aberto = await app.request('/api/adicionais');
    expect(aberto.status).toBe(500);
    expect(((await aberto.json()) as { erro: string }).erro).toMatch(/^O arquivo adicionais\.json está inválido: adicionais\.0\.nome/);
    expect((await app.request('/api/catalogo')).status).toBe(200);
  });

  it('sem o repositório de adicionais, o banco fica só na memória e também começa com os 21 das planilhas', async () => {
    const naMemoria = criarApp({
      catalogo: CATALOGO_MINI,
      cardapios: cardapiosEmArquivos(path.join(pasta, 'cardapios'), () => AGORA),
      formatos: formatosEmArquivo(path.join(pasta, 'formatos.json')),
      itens: itensEmArquivo(path.join(pasta, 'itens.json')),
      pastas: pastasEmArquivo(path.join(pasta, 'pastas.json')),
      paletas: paletasEmArquivo(path.join(pasta, 'paletas.json')),
      imagens: imagensEmArquivos(path.join(pasta, 'uploads')),
    });
    expect(await (await naMemoria.request('/api/adicionais')).json()).toEqual(BIBLIOTECA_DE_ADICIONAIS_INICIAL);
    expect((await naMemoria.request('/api/adicionais', enviar('PUT', { adicionais: [MESA_DE_QUEIJOS] }))).status).toBe(200);
    expect(await (await naMemoria.request('/api/adicionais')).json()).toEqual({ adicionais: [MESA_DE_QUEIJOS] });
    expect(await readdir(pasta)).not.toContain('adicionais.json');
  });
});

describe('API — formatos próprios', () => {
  const EXECUTIVO = {
    id: 'proprio-1',
    servicoId: 'almoco-jantar',
    nome: 'Almoço executivo',
    partes: [{ id: 'parte-1', nome: 'Entradas', quantidade: 2, blocosIds: ['aj-saladas-verdes'] }],
  };

  it('começa vazia e grava os formatos da equipe e os nomes trocados', async () => {
    expect(await (await app.request('/api/formatos')).json()).toEqual({ formatos: [], nomes: {} });
    const biblioteca = { formatos: [EXECUTIVO], nomes: { 'almoco-jantar-tipo-2': 'Almoço completo' } };
    const salvo = await app.request('/api/formatos', enviar('PUT', biblioteca));
    expect(salvo.status).toBe(200);
    expect(JSON.parse(await readFile(path.join(pasta, 'formatos.json'), 'utf8'))).toEqual(biblioteca);
    expect(await (await app.request('/api/formatos')).json()).toEqual(biblioteca);
  });

  it('recusa formato inválido ou fora da base e aponta arquivo quebrado', async () => {
    const semNome = await app.request('/api/formatos', enviar('PUT', { formatos: [{ ...EXECUTIVO, nome: '' }], nomes: {} }));
    expect(semNome.status).toBe(400);
    expect(((await semNome.json()) as { erro: string }).erro).toMatch(/^Formatos inválidos: formatos\.0\.nome/);
    const semBloco = { ...EXECUTIVO, partes: [{ ...EXECUTIVO.partes[0], blocosIds: ['aj-nao-existe'] }] };
    const foraDaBase = await app.request('/api/formatos', enviar('PUT', { formatos: [semBloco], nomes: {} }));
    expect(foraDaBase.status).toBe(400);
    expect(await foraDaBase.json()).toEqual({ erro: 'Almoço executivo: bloco aj-nao-existe não encontrado na base' });
    await writeFile(path.join(pasta, 'formatos.json'), JSON.stringify({ formatos: 'nenhum', nomes: {} }), 'utf8');
    const quebrado = await app.request('/api/formatos');
    expect(quebrado.status).toBe(500);
    expect(((await quebrado.json()) as { erro: string }).erro).toMatch(/^O arquivo formatos\.json está inválido: /);
    await writeFile(path.join(pasta, 'formatos.json'), '{"formatos": [', 'utf8');
    const cortado = await app.request('/api/formatos');
    expect(cortado.status).toBe(500);
    expect(await cortado.json()).toEqual({ erro: 'O arquivo formatos.json não é um JSON válido' });
  });
});

describe('API — itens da equipe (Banco de itens)', () => {
  const NHOQUE = { id: 'item-1', nome: 'Nhoque de batata', blocoId: 'aj-massas' };

  it('começa vazia e grava os itens cadastrados pela equipe', async () => {
    expect(await (await app.request('/api/itens')).json()).toEqual({ itens: [] });
    const biblioteca = { itens: [NHOQUE] };
    const salvo = await app.request('/api/itens', enviar('PUT', biblioteca));
    expect(salvo.status).toBe(200);
    expect(JSON.parse(await readFile(path.join(pasta, 'itens.json'), 'utf8'))).toEqual(biblioteca);
    expect(await (await app.request('/api/itens')).json()).toEqual(biblioteca);
  });

  it('recusa item sem nome ou com categoria fora da base e aponta arquivo quebrado', async () => {
    const semNome = await app.request('/api/itens', enviar('PUT', { itens: [{ ...NHOQUE, nome: '' }] }));
    expect(semNome.status).toBe(400);
    expect(await semNome.json()).toEqual({ erro: 'Itens inválidos: itens.0.nome: não pode ficar vazio' });
    const foraDaBase = await app.request('/api/itens', enviar('PUT', { itens: [{ ...NHOQUE, blocoId: 'aj-nao-existe' }] }));
    expect(foraDaBase.status).toBe(400);
    expect(await foraDaBase.json()).toEqual({ erro: 'Nhoque de batata: categoria aj-nao-existe não encontrada na base' });
    await writeFile(path.join(pasta, 'itens.json'), JSON.stringify({ itens: 'nenhum' }), 'utf8');
    const quebrado = await app.request('/api/itens');
    expect(quebrado.status).toBe(500);
    expect(((await quebrado.json()) as { erro: string }).erro).toMatch(/^O arquivo itens\.json está inválido: /);
  });

  it('um item guardado cuja categoria saiu da base não impede cadastrar outro', async () => {
    const fora = { id: 'item-9', nome: 'Nhoque artesanal', blocoId: 'aj-massas-artesanais' };
    await writeFile(path.join(pasta, 'itens.json'), JSON.stringify({ itens: [fora] }), 'utf8');
    const salvo = await app.request('/api/itens', enviar('PUT', { itens: [fora, NHOQUE] }));
    expect(salvo.status).toBe(200);
  });
});

describe('API — propostas de clientes (cópia de um cardápio pronto)', () => {
  it('"usar para um cliente" grava a cópia como proposta de cliente, com o preço calculado, e não mexe no pronto', async () => {
    const pronto = await criar('Festa de 15 anos', 120);
    const antes = await readFile(path.join(pasta, 'cardapios', 'cardapio-1.json'), 'utf8');

    const resposta = await app.request('/api/cardapios/cardapio-1/copia', { method: 'POST' });
    expect(resposta.status).toBe(201);
    const copia = (await resposta.json()) as Cardapio;
    expect(copia).toMatchObject({
      id: 'cardapio-2',
      nome: 'Festa de 15 anos — novo cliente',
      uso: 'cliente',
      baseId: 'cardapio-1',
      baseNome: 'Festa de 15 anos',
      convidados: null,
      evento: {},
      etapa: 1,
      status: 'rascunho',
      criadoEm: AGORA,
      atualizadoEm: AGORA,
      ultimoCalculo: { convidados: 0, calculadoEm: AGORA },
    });
    expect(copia.equipe).toEqual(pronto.equipe);
    expect(JSON.parse(await readFile(path.join(pasta, 'cardapios', 'cardapio-2.json'), 'utf8'))).toEqual(copia);
    expect(await readFile(path.join(pasta, 'cardapios', 'cardapio-1.json'), 'utf8')).toBe(antes);

    const lista = (await (await app.request('/api/cardapios')).json()) as { cardapios: { id: string; uso: string; baseNome: string; cliente: string }[] };
    expect(lista.cardapios.map(({ id, uso, baseNome, cliente }) => ({ id, uso, baseNome, cliente }))).toEqual(
      expect.arrayContaining([
        { id: 'cardapio-1', uso: 'base', baseNome: '', cliente: '' },
        { id: 'cardapio-2', uso: 'cliente', baseNome: 'Festa de 15 anos', cliente: '' },
      ]),
    );
  });

  it('recusa copiar uma proposta de cliente e responde 404 sem o cardápio', async () => {
    await criar('Festa de 15 anos', 120);
    await app.request('/api/cardapios/cardapio-1/copia', { method: 'POST' });
    const daCopia = await app.request('/api/cardapios/cardapio-2/copia', { method: 'POST' });
    expect(daCopia.status).toBe(400);
    expect(await daCopia.json()).toEqual({ erro: 'Só um cardápio pronto pode ser usado para um cliente' });
    const semCardapio = await app.request('/api/cardapios/nao-existe/copia', { method: 'POST' });
    expect(semCardapio.status).toBe(404);
    expect(await semCardapio.json()).toEqual({ erro: 'Cardápio não encontrado' });
  });
});

describe('API — conjuntos de cores salvos', () => {
  const AZUL = { id: 'p1', nome: 'Azul da casa', fundo: '#f3f6fb', texto: '#1d2a44', destaque: '#3d6db5' };

  it('começa vazia e grava os conjuntos em paletas.json', async () => {
    expect(await (await app.request('/api/paletas')).json()).toEqual({ paletas: [] });
    const salvo = await app.request('/api/paletas', enviar('PUT', { paletas: [AZUL] }));
    expect(salvo.status).toBe(200);
    expect(JSON.parse(await readFile(path.join(pasta, 'paletas.json'), 'utf8'))).toEqual({ paletas: [AZUL] });
    expect(await (await app.request('/api/paletas')).json()).toEqual({ paletas: [AZUL] });
  });

  it('recusa cor inválida e nome repetido (também com o de uma paleta do app)', async () => {
    const corRuim = await app.request('/api/paletas', enviar('PUT', { paletas: [{ ...AZUL, fundo: 'azul' }] }));
    expect(corRuim.status).toBe(400);
    expect(((await corRuim.json()) as { erro: string }).erro).toMatch(/^Conjuntos de cores inválidos: paletas\.0\.fundo/);
    const repetido = await app.request('/api/paletas', enviar('PUT', { paletas: [AZUL, { ...AZUL, id: 'p2' }] }));
    expect(repetido.status).toBe(400);
    expect(await repetido.json()).toEqual({ erro: 'já existe um conjunto de cores chamado Azul da casa' });
    const doApp = await app.request('/api/paletas', enviar('PUT', { paletas: [{ ...AZUL, nome: 'Vinho' }] }));
    expect(await doApp.json()).toEqual({ erro: 'já existe um conjunto de cores chamado Vinho' });
    expect(await (await app.request('/api/paletas')).json()).toEqual({ paletas: [] });
  });
});

describe('API — pastas de Meus cardápios', () => {
  const CASAMENTOS = { id: 'pasta-1', nome: 'Casamentos', cardapiosIds: ['cardapio-1'] };

  it('começa vazia e grava as pastas, sem mudar o arquivo do cardápio', async () => {
    await criar();
    const antes = await readFile(path.join(pasta, 'cardapios', 'cardapio-1.json'), 'utf8');
    expect(await (await app.request('/api/pastas')).json()).toEqual({ pastas: [] });
    const biblioteca = { pastas: [CASAMENTOS] };
    const salvo = await app.request('/api/pastas', enviar('PUT', biblioteca));
    expect(salvo.status).toBe(200);
    expect(JSON.parse(await readFile(path.join(pasta, 'pastas.json'), 'utf8'))).toEqual(biblioteca);
    expect(await (await app.request('/api/pastas')).json()).toEqual(biblioteca);
    expect(await readFile(path.join(pasta, 'cardapios', 'cardapio-1.json'), 'utf8')).toBe(antes);
  });

  it('recusa pasta sem nome ou cardápio em duas pastas e aponta arquivo quebrado', async () => {
    const semNome = await app.request('/api/pastas', enviar('PUT', { pastas: [{ ...CASAMENTOS, nome: '' }] }));
    expect(semNome.status).toBe(400);
    expect(await semNome.json()).toEqual({ erro: 'Pastas inválidas: pastas.0.nome: não pode ficar vazio' });
    const duasVezes = { pastas: [CASAMENTOS, { id: 'pasta-2', nome: 'Empresas', cardapiosIds: ['cardapio-1'] }] };
    const emDuas = await app.request('/api/pastas', enviar('PUT', duasVezes));
    expect(emDuas.status).toBe(400);
    expect(await emDuas.json()).toEqual({ erro: 'o cardápio cardapio-1 está em mais de uma pasta' });
    await writeFile(path.join(pasta, 'pastas.json'), JSON.stringify({ pastas: 'nenhuma' }), 'utf8');
    const quebrado = await app.request('/api/pastas');
    expect(quebrado.status).toBe(500);
    expect(((await quebrado.json()) as { erro: string }).erro).toMatch(/^O arquivo pastas\.json está inválido: /);
  });

  it('um pastas.json vindo de fora com o cardápio em duas pastas é lido como arquivo inválido', async () => {
    await criar();
    const duasVezes = { pastas: [CASAMENTOS, { id: 'pasta-2', nome: 'Empresas', cardapiosIds: ['cardapio-1'] }] };
    await writeFile(path.join(pasta, 'pastas.json'), JSON.stringify(duasVezes), 'utf8');
    const lido = await app.request('/api/pastas');
    expect(lido.status).toBe(500);
    expect(await lido.json()).toEqual({ erro: 'O arquivo pastas.json está inválido: o cardápio cardapio-1 está em mais de uma pasta' });
  });
});

describe('API — imagens', () => {
  const formulario = (conteudo: Uint8Array | string, nome = 'logo.png') => {
    const dados = new FormData();
    dados.append('arquivo', new File([conteudo], nome));
    return { method: 'POST', body: dados };
  };

  it('guarda PNG, JPG e WEBP pelo conteúdo e devolve a imagem', async () => {
    const enviada = await app.request('/api/uploads', formulario(PNG, 'foto.jpg'));
    expect(enviada.status).toBe(201);
    const corpo = (await enviada.json()) as { arquivo: string; url: string };
    expect(corpo).toEqual({
      arquivo: '00000000-0000-4000-8000-000000000001.png',
      url: '/api/uploads/00000000-0000-4000-8000-000000000001.png',
    });
    const lida = await app.request(corpo.url);
    expect(lida.status).toBe(200);
    expect(lida.headers.get('content-type')).toBe('image/png');
    expect(new Uint8Array(await lida.arrayBuffer())).toEqual(PNG);

    const webp = new Uint8Array([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50, 0]);
    expect(await (await app.request('/api/uploads', formulario(webp))).json()).toMatchObject({ arquivo: expect.stringMatching(/\.webp$/) });
    const jpg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0]);
    expect(await (await app.request('/api/uploads', formulario(jpg))).json()).toMatchObject({ arquivo: expect.stringMatching(/\.jpg$/) });
  });

  it('recusa SVG, arquivo ausente, imagem grande e nomes estranhos', async () => {
    const svg = await app.request('/api/uploads', formulario('<svg xmlns="http://www.w3.org/2000/svg"></svg>', 'logo.svg'));
    expect(svg.status).toBe(400);
    expect(await svg.json()).toEqual({ erro: 'Envie uma imagem PNG, JPG ou WEBP' });

    const vazio = await app.request('/api/uploads', { method: 'POST', body: new FormData() });
    expect(await vazio.json()).toEqual({ erro: 'Envie a imagem no campo "arquivo"' });

    const grande = new Uint8Array(TAMANHO_MAXIMO_IMAGEM + 1);
    grande.set(PNG);
    const resposta = await app.request('/api/uploads', formulario(grande));
    expect(resposta.status).toBe(413);
    expect(await resposta.json()).toEqual({ erro: 'A imagem passa de 5 MB' });

    expect((await app.request('/api/uploads/..%2Fbuffet.json')).status).toBe(404);
    expect((await app.request('/api/uploads/00000000-0000-4000-8000-000000000009.png')).status).toBe(404);
  });
});

import { describe, expect, it } from 'vitest';
import { CATALOGO_MINI } from '@/cardapios/testes/catalogo-mini';
import { aplicarTodos, contextoDeTeste, erroDe } from '@/cardapios/testes/comandos-apoio';
import { ADICIONAIS_DAS_PLANILHAS } from '../adicionais';
import { BUFFET_PADRAO, CONDICOES_PADRAO, SOBRE_NOS_PADRAO, type MeuBuffet } from '../buffet';
import { indexarCatalogo } from '../catalogo';
import { copiarParaCliente } from '../copia-para-cliente';
import { criarCardapio } from '../criar-cardapio';
import type { Cardapio } from '../modelo';
import { momentosDaProposta } from '../proposta/momentos';
import { PAGINAS_OPCIONAIS } from './proposta';
import type { ContextoComando } from './tipos';

const indice = indexarCatalogo(CATALOGO_MINI);

/** Textos dos modelos (a proposta começa com eles). */
const BUFFET: MeuBuffet = {
  ...BUFFET_PADRAO,
  formaPagamento: '50% na assinatura e 50% na véspera.',
  validadeDias: 15,
};

/** Almoço/Jantar Tipo 2 do catálogo mini (partes id-1, id-2, id-3) com Canapés (id-4) e Sobremesas volante (id-5). */
function almocoComExtras(contexto: ContextoComando): Cardapio {
  return aplicarTodos(
    criarCardapio({ id: 'c1', nome: 'Teste', agora: '2026-09-16T12:00:00.000Z', convidados: 100 }, CATALOGO_MINI.regras),
    [
      { tipo: 'escolherServico', servicoId: 'almoco-jantar' },
      { tipo: 'escolherTipo', tipoId: 'almoco-jantar-tipo-2' },
      { tipo: 'adicionarSecao', blocoId: 'aj-canapes' },
      { tipo: 'adicionarSecao', blocoId: 'aj-sobremesas-volante' },
      { tipo: 'adicionarItem', secaoId: 'id-4', produtoId: 'aj-77' },
    ],
    contexto,
  );
}

describe('comandos da proposta — modelo, textos padrão e evento', () => {
  it('na primeira escolha do modelo, a proposta começa com os textos padrão e com "Sobre nós" e condições da Regra 3', () => {
    const ctx = contextoDeTeste(indice);
    const c = aplicarTodos(almocoComExtras(ctx), [{ tipo: 'escolherTemplate', templateId: 'modelo-01', buffet: BUFFET }], ctx);
    expect(c.proposta.templateId).toBe('modelo-01');
    expect(c.proposta.textos).toEqual({
      'capa.frase': BUFFET_PADRAO.frase,
      saudacao: BUFFET_PADRAO.saudacao,
      'investimento.formaPagamento': '50% na assinatura e 50% na véspera.',
      'investimento.validade': 'Proposta válida por 15 dias a contar da data de envio.',
      'adicionais.abertura': BUFFET_PADRAO.textoAdicionais,
      'sobreNos.texto': SOBRE_NOS_PADRAO,
      'sobreNos.condicoes': CONDICOES_PADRAO.join('\n'),
    });
    // Nome, contatos, logo, cidade e história são de cada cardápio (passos 1 e 6)
    expect(c.proposta.fotos).toEqual({});
    expect(c.evento).toEqual({});
  });

  it('o que o passo 1 gravou do buffet fica quando o modelo é escolhido', () => {
    const ctx = contextoDeTeste(indice);
    const c = aplicarTodos(
      almocoComExtras(ctx),
      [
        { tipo: 'definirTextoProposta', chave: 'buffet.nome', valor: 'Buffet da Ana' },
        { tipo: 'definirTextoProposta', chave: 'buffet.instagram', valor: '@buffetdaana' },
        { tipo: 'definirFotoProposta', espaco: 'logo', arquivo: '00000000-0000-4000-8000-000000000001.png' },
        { tipo: 'definirEvento', campo: 'cidade', valor: 'Campinas' },
        { tipo: 'escolherTemplate', templateId: 'modelo-01', buffet: BUFFET },
      ],
      ctx,
    );
    expect(c.proposta.textos).toMatchObject({ 'buffet.nome': 'Buffet da Ana', 'buffet.instagram': '@buffetdaana', 'capa.frase': BUFFET_PADRAO.frase });
    expect(c.proposta.fotos).toEqual({ logo: '00000000-0000-4000-8000-000000000001.png' });
    expect(c.evento).toEqual({ cidade: 'Campinas' });
  });

  it('trocar de modelo depois mantém os textos da proposta, mesmo que os textos padrão tenham mudado', () => {
    const ctx = contextoDeTeste(indice);
    const c = aplicarTodos(
      almocoComExtras(ctx),
      [
        { tipo: 'escolherTemplate', templateId: 'modelo-01', buffet: BUFFET },
        { tipo: 'definirTextoProposta', chave: 'capa.frase', valor: 'Sabores que ficam na memória' },
        { tipo: 'escolherTemplate', templateId: 'modelo-03', buffet: { ...BUFFET, formaPagamento: 'À vista' } },
      ],
      ctx,
    );
    expect(c.proposta.templateId).toBe('modelo-03');
    expect(c.proposta.textos['capa.frase']).toBe('Sabores que ficam na memória');
    expect(c.proposta.textos['investimento.formaPagamento']).toBe('50% na assinatura e 50% na véspera.');
  });

  it('guarda os dados do evento e apaga o campo esvaziado', () => {
    const ctx = contextoDeTeste(indice);
    const c = aplicarTodos(
      almocoComExtras(ctx),
      [
        { tipo: 'definirEvento', campo: 'cliente', valor: 'Maria Souza' },
        { tipo: 'definirEvento', campo: 'data', valor: '2026-12-22' },
        { tipo: 'definirEvento', campo: 'local', valor: 'Espaço Jardim' },
        { tipo: 'definirEvento', campo: 'local', valor: '   ' },
      ],
      ctx,
    );
    expect(c.evento).toEqual({ cliente: 'Maria Souza', data: '2026-12-22' });
  });

  it('liga e desliga as páginas do modelo; desligar duas vezes não repete e ligar tira da lista', () => {
    const ctx = contextoDeTeste(indice);
    const c = aplicarTodos(
      almocoComExtras(ctx),
      [
        { tipo: 'ligarPagina', pagina: 'historia', ligada: false },
        { tipo: 'ligarPagina', pagina: 'adicionais', ligada: false },
        { tipo: 'ligarPagina', pagina: 'historia', ligada: false },
        { tipo: 'ligarPagina', pagina: 'adicionais', ligada: true },
      ],
      ctx,
    );
    expect(c.proposta.paginasDesligadas).toEqual(['historia']);
  });

  it('as sete páginas do modelo se desativam (pedido de 30/09/2026); as do cardápio, a última página e o que não é página, não', () => {
    const ctx = contextoDeTeste(indice);
    const base = almocoComExtras(ctx);
    const PAGINAS = ['capa', 'historia', 'saudacao', 'evento', 'investimento', 'adicionais', 'sobreNos'];
    expect([...PAGINAS_OPCIONAIS]).toEqual(PAGINAS);
    for (const pagina of PAGINAS) {
      expect(erroDe(base, { tipo: 'ligarPagina', pagina, ligada: false }, ctx)).toBeNull();
      const desligada = aplicarTodos(base, [{ tipo: 'ligarPagina', pagina, ligada: false }], ctx);
      expect(desligada.proposta.paginasDesligadas).toEqual([pagina]);
      expect(aplicarTodos(desligada, [{ tipo: 'ligarPagina', pagina, ligada: true }], ctx).proposta.paginasDesligadas).toEqual([]);
    }
    // As páginas do cardápio seguem a Estrutura; a contracapa e um nome qualquer não são páginas que se desativam
    for (const pagina of ['cardapio', 'contracapa', 'cardapio-1', 'Capa', '']) {
      expect(erroDe(base, { tipo: 'ligarPagina', pagina, ligada: false }, ctx)).toBe('Esta página não pode ser desligada');
      expect(erroDe(base, { tipo: 'ligarPagina', pagina, ligada: true }, ctx)).toBe('Esta página não pode ser desligada');
    }
    expect(base.proposta.paginasDesligadas).toEqual([]);
  });

  it('desativar uma página não mexe nos textos nem nas fotos dela', () => {
    const ctx = contextoDeTeste(indice);
    const antes = aplicarTodos(
      almocoComExtras(ctx),
      [
        { tipo: 'escolherTemplate', templateId: 'modelo-01', buffet: BUFFET },
        { tipo: 'definirTextoProposta', chave: 'historia', valor: 'Desde 2010 servindo festas.' },
        { tipo: 'definirFotoProposta', espaco: 'capa', arquivo: '00000000-0000-4000-8000-000000000001.png' },
      ],
      ctx,
    );
    const depois = aplicarTodos(
      antes,
      [
        { tipo: 'ligarPagina', pagina: 'historia', ligada: false },
        { tipo: 'ligarPagina', pagina: 'capa', ligada: false },
      ],
      ctx,
    );
    expect(depois.proposta.paginasDesligadas).toEqual(['historia', 'capa']);
    expect(depois.proposta.textos).toEqual(antes.proposta.textos);
    expect(depois.proposta.fotos).toEqual(antes.proposta.fotos);
  });
});

describe('comandos da proposta — momentos', () => {
  it('definir um momento automático o grava com as mesmas partes', () => {
    const ctx = contextoDeTeste(indice);
    const c = aplicarTodos(
      almocoComExtras(ctx),
      [
        { tipo: 'definirMomento', momentoId: 'auto-id-1', campo: 'titulo', valor: 'Jantar' },
        { tipo: 'definirMomento', momentoId: 'auto-id-1', campo: 'horario', valor: 'Servido das 20h às 22h' },
        { tipo: 'definirMomento', momentoId: 'auto-id-1', campo: 'chamada', valor: 'O momento mais esperado da festa!' },
        { tipo: 'definirMomento', momentoId: 'auto-id-4', campo: 'descricao', valor: 'Canapés servidos à francesa.' },
        { tipo: 'definirMomento', momentoId: 'auto-id-4', campo: 'observacao', valor: 'Servidos até as 21h.' },
      ],
      ctx,
    );
    expect(c.proposta.momentos).toEqual([
      {
        id: 'auto-id-1',
        titulo: 'Jantar',
        horario: 'Servido das 20h às 22h',
        chamada: 'O momento mais esperado da festa!',
        descricao: '',
        observacao: '',
        secoesIds: ['id-1', 'id-2', 'id-3'],
        fotos: [],
        legendas: [],
        paginaPropria: false,
      },
      {
        id: 'auto-id-4',
        titulo: 'Canapés',
        horario: '',
        chamada: '',
        descricao: 'Canapés servidos à francesa.',
        observacao: 'Servidos até as 21h.',
        secoesIds: ['id-4'],
        fotos: [],
        legendas: [],
        paginaPropria: false,
      },
    ]);
    expect(erroDe(c, { tipo: 'definirMomento', momentoId: 'auto-id-1', campo: 'titulo', valor: ' ' }, ctx)).toBe('Dê um título ao momento');
    expect(erroDe(c, { tipo: 'definirMomento', momentoId: 'sumiu', campo: 'titulo', valor: 'X' }, ctx)).toBe('Momento não encontrado');
  });

  it('põe e tira as fotos de um momento e as legendas', () => {
    const ctx = contextoDeTeste(indice);
    const c = aplicarTodos(
      almocoComExtras(ctx),
      [
        { tipo: 'definirFotoMomento', momentoId: 'auto-id-4', posicao: 0, arquivo: 'a.png' },
        { tipo: 'definirFotoMomento', momentoId: 'auto-id-4', posicao: 1, arquivo: 'b.jpg' },
        { tipo: 'definirLegendaFoto', momentoId: 'auto-id-4', posicao: 1, legenda: 'Camarão crocante' },
        { tipo: 'definirFotoMomento', momentoId: 'auto-id-4', posicao: 0, arquivo: null },
      ],
      ctx,
    );
    const momento = momentosDaProposta(c, indice).find((m) => m.id === 'auto-id-4');
    expect(momento?.fotos).toEqual(['', 'b.jpg']);
    expect(momento?.legendas).toEqual(['', 'Camarão crocante']);
    expect(erroDe(c, { tipo: 'definirFotoMomento', momentoId: 'auto-id-4', posicao: 5, arquivo: 'c.png' }, ctx)).toBe(
      'Posição de foto inválida',
    );
  });

  it('move uma parte para outro momento ou para um momento novo', () => {
    const ctx = contextoDeTeste(indice);
    const junto = aplicarTodos(almocoComExtras(ctx), [{ tipo: 'moverSecaoParaMomento', secaoId: 'id-4', momentoId: 'auto-id-1' }], ctx);
    expect(momentosDaProposta(junto, indice).map((m) => [m.titulo, m.secoesIds])).toEqual([
      ['Almoço/Jantar', ['id-1', 'id-2', 'id-3', 'id-4']],
      ['Sobremesas volante', ['id-5']],
    ]);

    const separado = aplicarTodos(junto, [{ tipo: 'moverSecaoParaMomento', secaoId: 'id-3', momentoId: null }], ctx);
    expect(momentosDaProposta(separado, indice).map((m) => [m.titulo, m.secoesIds, m.automatico])).toEqual([
      ['Almoço/Jantar', ['id-1', 'id-2', 'id-4'], false],
      // o momento novo leva o título da parte (no catálogo mini, o rótulo do Tipo)
      ['+ toppings (molho de salada, parmesão, farofa)', ['id-3'], false],
      ['Sobremesas volante', ['id-5'], false],
    ]);
    expect(erroDe(separado, { tipo: 'moverSecaoParaMomento', secaoId: 'id-9', momentoId: null }, ctx)).toBe(
      'Parte do cardápio não encontrada',
    );
  });

  it('uma parte adicional não vai para os momentos', () => {
    const ctx = contextoDeTeste(indice);
    const c = aplicarTodos(almocoComExtras(ctx), [{ tipo: 'marcarAdicional', secaoId: 'id-5', adicional: true }], ctx);
    expect(erroDe(c, { tipo: 'moverSecaoParaMomento', secaoId: 'id-5', momentoId: 'auto-id-1' }, ctx)).toBe(
      'Uma parte adicional aparece na página Adicionais, fora dos momentos',
    );
  });
});

describe('comandos da proposta — textos, fotos, cores, selos, adicionais e conclusão', () => {
  it('guarda textos, fotos e cores, e recusa chave, arquivo e cor inválidos', () => {
    const ctx = contextoDeTeste(indice);
    const c = aplicarTodos(
      almocoComExtras(ctx),
      [
        { tipo: 'definirTextoProposta', chave: 'capa.titulo', valor: 'Proposta de casamento' },
        { tipo: 'definirFotoProposta', espaco: 'capa', arquivo: 'capa.jpg' },
        { tipo: 'definirCorProposta', papel: 'destaque', cor: '#8DA757' },
        { tipo: 'definirCorProposta', papel: 'fundo', cor: '#ffffff' },
        { tipo: 'definirCorProposta', papel: 'fundo', cor: null },
      ],
      ctx,
    );
    expect(c.proposta).toMatchObject({
      textos: { 'capa.titulo': 'Proposta de casamento' },
      fotos: { capa: 'capa.jpg' },
      cores: { destaque: '#8da757' },
    });
    expect(erroDe(c, { tipo: 'definirTextoProposta', chave: 'capa titulo', valor: 'x' }, ctx)).toBe('Texto da proposta inválido');
    expect(erroDe(c, { tipo: 'definirFotoProposta', espaco: 'capa', arquivo: '../segredo.png' }, ctx)).toBe('Foto inválida');
    expect(erroDe(c, { tipo: 'definirCorProposta', papel: 'destaque', cor: 'verde' }, ctx)).toBe('Use uma cor no formato #RRGGBB');

    const semFoto = aplicarTodos(c, [{ tipo: 'definirFotoProposta', espaco: 'capa', arquivo: null }], ctx);
    expect(semFoto.proposta.fotos).toEqual({});

    // Um texto esvaziado sai da proposta (o preço por pessoa, por exemplo, volta ao calculado)
    const semTitulo = aplicarTodos(c, [{ tipo: 'definirTextoProposta', chave: 'capa.titulo', valor: '  ' }], ctx);
    expect(semTitulo.proposta.textos).toEqual({});
  });

  it('na proposta de um cliente, o nome automático acompanha o cliente; um nome escrito pela equipe não muda', () => {
    const ctx = contextoDeTeste(indice);
    const pronto = { ...almocoComExtras(ctx), nome: 'Festa de 15 anos' };
    const copia = copiarParaCliente(pronto, { id: 'proposta-1', agora: '2026-09-28T10:00:00.000Z' });
    expect(copia.nome).toBe('Festa de 15 anos — novo cliente');

    const comCliente = aplicarTodos(copia, [{ tipo: 'definirEvento', campo: 'cliente', valor: 'Ana Souza' }], ctx);
    expect(comCliente.nome).toBe('Festa de 15 anos — Ana Souza');
    const trocado = aplicarTodos(comCliente, [{ tipo: 'definirEvento', campo: 'cliente', valor: 'Ana S. Lima' }], ctx);
    expect(trocado.nome).toBe('Festa de 15 anos — Ana S. Lima');
    const semCliente = aplicarTodos(trocado, [{ tipo: 'definirEvento', campo: 'cliente', valor: '' }], ctx);
    expect(semCliente.nome).toBe('Festa de 15 anos — novo cliente');

    // Nome escrito pela equipe: fica
    const renomeado = aplicarTodos(
      comCliente,
      [
        { tipo: 'renomearCardapio', nome: '15 anos da Ana' },
        { tipo: 'definirEvento', campo: 'cliente', valor: 'Ana Souza Lima' },
      ],
      ctx,
    );
    expect(renomeado.nome).toBe('15 anos da Ana');
    // No cardápio pronto, o cliente não mexe no nome
    expect(aplicarTodos(pronto, [{ tipo: 'definirEvento', campo: 'cliente', valor: 'Ana' }], ctx).nome).toBe('Festa de 15 anos');
  });

  it('escolher o Modelo 01 (do Word) põe os textos dele na proposta, sem mexer no que a equipe já escreveu', () => {
    const ctx = contextoDeTeste(indice);
    const c = aplicarTodos(
      almocoComExtras(ctx),
      [
        { tipo: 'definirTextoProposta', chave: 'rodape.frase', valor: 'Nossa frase' },
        { tipo: 'escolherTemplate', templateId: 'modelo-carta', buffet: BUFFET_PADRAO },
      ],
      ctx,
    );
    expect(c.proposta.textos['rodape.frase']).toBe('Nossa frase');
    expect(c.proposta.textos['investimento.complemento']).toBe('+ 15% de encargos fiscais');
    expect(c.proposta.textos['fechamento.texto']).toBe('Qualquer dúvida, estou à disposição.\nAtenciosamente,');
    // Apagado pela equipe, o texto some (não volta ao padrão) — e escolher outro modelo não põe textos do Word
    const apagado = aplicarTodos(c, [{ tipo: 'definirTextoProposta', chave: 'investimento.complemento', valor: '' }], ctx);
    expect(apagado.proposta.textos).not.toHaveProperty('investimento.complemento');
    const ctx2 = contextoDeTeste(indice);
    const outro = aplicarTodos(almocoComExtras(ctx2), [{ tipo: 'escolherTemplate', templateId: 'modelo-02', buffet: BUFFET_PADRAO }], ctx2);
    expect(outro.proposta.textos).not.toHaveProperty('rodape.frase');
  });

  it('troca todas as cores de uma vez (a paleta escolhida); sem cores, a proposta volta às cores do modelo', () => {
    const ctx = contextoDeTeste(indice);
    const c = aplicarTodos(
      almocoComExtras(ctx),
      [
        { tipo: 'definirCorProposta', papel: 'moldura', cor: '#112233' },
        { tipo: 'trocarCoresProposta', cores: { fundo: '#FBF7EF', texto: '#2b2620', destaque: '#a87a2a' } },
      ],
      ctx,
    );
    // A cor que não está na paleta volta à do modelo
    expect(c.proposta.cores).toEqual({ fundo: '#fbf7ef', texto: '#2b2620', destaque: '#a87a2a' });
    expect(aplicarTodos(c, [{ tipo: 'trocarCoresProposta', cores: {} }], ctx).proposta.cores).toEqual({});
    expect(erroDe(c, { tipo: 'trocarCoresProposta', cores: { fundo: 'marfim' } }, ctx)).toBe('Use uma cor no formato #RRGGBB');
    expect(erroDe(c, { tipo: 'trocarCoresProposta', cores: { 'fundo x': '#ffffff' } }, ctx)).toBe('Cor da proposta inválida');
  });

  it('marca os selos de um item', () => {
    const ctx = contextoDeTeste(indice);
    const itemId = 'id-6';
    const c = aplicarTodos(almocoComExtras(ctx), [{ tipo: 'definirSelos', itemId, selos: ['veggie', 'favorito', 'veggie'] }], ctx);
    expect(c.proposta.selos).toEqual({ [itemId]: ['veggie', 'favorito'] });
    const sem = aplicarTodos(c, [{ tipo: 'definirSelos', itemId, selos: [] }], ctx);
    expect(sem.proposta.selos).toEqual({});
    expect(erroDe(c, { tipo: 'definirSelos', itemId: 'nenhum', selos: ['veggie'] }, ctx)).toBe('Item não encontrado');
  });

  it('guarda a descrição e a foto de uma parte adicional', () => {
    const ctx = contextoDeTeste(indice);
    const c = aplicarTodos(
      almocoComExtras(ctx),
      [
        { tipo: 'marcarAdicional', secaoId: 'id-5', adicional: true },
        { tipo: 'definirAdicionalProposta', secaoId: 'id-5', campo: 'descricao', valor: 'Mesa de doces finos.' },
        { tipo: 'definirAdicionalProposta', secaoId: 'id-5', campo: 'foto', valor: 'doces.webp' },
      ],
      ctx,
    );
    expect(c.proposta.adicionais).toEqual({ 'id-5': { descricao: 'Mesa de doces finos.', foto: 'doces.webp' } });
    expect(erroDe(c, { tipo: 'definirAdicionalProposta', secaoId: 'id-4', campo: 'descricao', valor: 'x' }, ctx)).toBe(
      'Esta parte não está marcada como adicional',
    );
  });

  it('concluir marca a proposta como pronta, e pede o modelo antes', () => {
    const ctx = contextoDeTeste(indice);
    const c = almocoComExtras(ctx);
    expect(erroDe(c, { tipo: 'concluir' }, ctx)).toBe('Escolha um modelo no passo 1');
    const pronto = aplicarTodos(c, [{ tipo: 'escolherTemplate', templateId: 'modelo-01', buffet: BUFFET }, { tipo: 'concluir' }], ctx);
    expect(pronto.status).toBe('pronto');
  });
});

describe('comandos da proposta — adicionais do banco (pedido de 02/10/2026)', () => {
  const daPlanilha = (id: string) => ADICIONAIS_DAS_PLANILHAS.find((adicional) => adicional.id === id) as (typeof ADICIONAIS_DAS_PLANILHAS)[number];
  const PAELLA = daPlanilha('estacao-paella');
  const CREPE = daPlanilha('carrinho-crepe');

  it('escolher guarda a cópia do adicional na proposta, na ordem em que foram escolhidos; o guardado é uma cópia, não o objeto recebido', () => {
    const ctx = contextoDeTeste(indice);
    const c = aplicarTodos(
      almocoComExtras(ctx),
      [
        { tipo: 'escolherAdicional', adicional: PAELLA, usar: true },
        { tipo: 'escolherAdicional', adicional: CREPE, usar: true },
      ],
      ctx,
    );
    expect(c.adicionaisEscolhidos).toEqual([PAELLA, CREPE]);
    expect(c.adicionaisEscolhidos[0]).not.toBe(PAELLA);
    expect(c.adicionaisEscolhidos[0].inclui).not.toBe(PAELLA.inclui);
    // A cópia leva a conta da planilha inteira (itens, equipe, outros valores e percentuais), separada do banco
    expect(c.adicionaisEscolhidos[0].itens).toEqual(PAELLA.itens);
    expect(c.adicionaisEscolhidos[0].itens).not.toBe(PAELLA.itens);
    expect(c.adicionaisEscolhidos[0].itens[0]).not.toBe(PAELLA.itens[0]);
    expect(c.adicionaisEscolhidos[1]).toMatchObject({ margemPct: 50, comissaoPct: 4, impostoPct: 8 });
    // Só a cópia: nada de textos nem de descrição e foto
    expect(c.proposta.adicionais).toEqual({});
    expect(Object.keys(c.proposta.textos).filter((chave) => chave.startsWith('adicional.'))).toEqual([]);
    // As partes do cardápio não mudam
    expect(c.secoes.map((secao) => secao.adicional)).toEqual(almocoComExtras(contextoDeTeste(indice)).secoes.map((secao) => secao.adicional));
  });

  it('escolher de novo o mesmo id atualiza a cópia, na mesma posição', () => {
    const ctx = contextoDeTeste(indice);
    const c = aplicarTodos(
      almocoComExtras(ctx),
      [
        { tipo: 'escolherAdicional', adicional: PAELLA, usar: true },
        { tipo: 'escolherAdicional', adicional: CREPE, usar: true },
        { tipo: 'escolherAdicional', adicional: { ...PAELLA, nome: 'Estação: Paella', margemPct: 50, inclui: ['Paella'] }, usar: true },
      ],
      ctx,
    );
    expect(c.adicionaisEscolhidos).toEqual([{ ...PAELLA, nome: 'Estação: Paella', margemPct: 50, inclui: ['Paella'] }, CREPE]);
  });

  it('deixar de usar tira a cópia e a descrição, a foto e o preço por pessoa escritos para ele; os dos outros ficam', () => {
    const ctx = contextoDeTeste(indice);
    const c = aplicarTodos(
      almocoComExtras(ctx),
      [
        { tipo: 'escolherAdicional', adicional: PAELLA, usar: true },
        { tipo: 'escolherAdicional', adicional: CREPE, usar: true },
        { tipo: 'definirAdicionalProposta', secaoId: 'estacao-paella', campo: 'descricao', valor: 'Paella feita na hora.' },
        { tipo: 'definirAdicionalProposta', secaoId: 'estacao-paella', campo: 'foto', valor: 'paella.webp' },
        { tipo: 'definirTextoProposta', chave: 'adicional.estacao-paella.porPessoa', valor: 'R$ 40,00' },
        { tipo: 'definirAdicionalProposta', secaoId: 'carrinho-crepe', campo: 'descricao', valor: 'Crepes doces e salgados.' },
        { tipo: 'definirTextoProposta', chave: 'adicional.carrinho-crepe.porPessoa', valor: 'R$ 120,00' },
      ],
      ctx,
    );
    const sem = aplicarTodos(c, [{ tipo: 'escolherAdicional', adicional: PAELLA, usar: false }], ctx);
    expect(sem.adicionaisEscolhidos).toEqual([CREPE]);
    expect(sem.proposta.adicionais).toEqual({ 'carrinho-crepe': { descricao: 'Crepes doces e salgados.' } });
    expect(sem.proposta.textos['adicional.estacao-paella.porPessoa']).toBeUndefined();
    expect(sem.proposta.textos['adicional.carrinho-crepe.porPessoa']).toBe('R$ 120,00');
    // Deixar de usar um que não está escolhido não é erro e não muda nada
    expect(erroDe(sem, { tipo: 'escolherAdicional', adicional: PAELLA, usar: false }, ctx)).toBeNull();
    expect(aplicarTodos(sem, [{ tipo: 'escolherAdicional', adicional: PAELLA, usar: false }], ctx)).toEqual(sem);
  });

  it('recusa escolher um adicional sem nome (tirar não precisa do nome)', () => {
    const ctx = contextoDeTeste(indice);
    const c = almocoComExtras(ctx);
    expect(erroDe(c, { tipo: 'escolherAdicional', adicional: { ...PAELLA, nome: '' }, usar: true }, ctx)).toBe('O adicional precisa de um nome');
    expect(erroDe(c, { tipo: 'escolherAdicional', adicional: { ...PAELLA, nome: '   ' }, usar: true }, ctx)).toBe('O adicional precisa de um nome');
    expect(c.adicionaisEscolhidos).toEqual([]);
    expect(erroDe(c, { tipo: 'escolherAdicional', adicional: { ...PAELLA, nome: '' }, usar: false }, ctx)).toBeNull();
  });

  it('a descrição e a foto de um adicional escolhido se guardam pelo id dele; id desconhecido é "Adicional não encontrado"', () => {
    const ctx = contextoDeTeste(indice);
    const c = aplicarTodos(
      almocoComExtras(ctx),
      [
        { tipo: 'escolherAdicional', adicional: PAELLA, usar: true },
        { tipo: 'definirAdicionalProposta', secaoId: 'estacao-paella', campo: 'descricao', valor: 'Paella feita na hora.' },
        { tipo: 'definirAdicionalProposta', secaoId: 'estacao-paella', campo: 'foto', valor: 'paella.webp' },
      ],
      ctx,
    );
    expect(c.proposta.adicionais).toEqual({ 'estacao-paella': { descricao: 'Paella feita na hora.', foto: 'paella.webp' } });
    // Tirar a foto deixa a descrição
    expect(aplicarTodos(c, [{ tipo: 'definirAdicionalProposta', secaoId: 'estacao-paella', campo: 'foto', valor: null }], ctx).proposta.adicionais).toEqual({
      'estacao-paella': { descricao: 'Paella feita na hora.' },
    });
    expect(erroDe(c, { tipo: 'definirAdicionalProposta', secaoId: 'estacao-paella', campo: 'foto', valor: '../paella.webp' }, ctx)).toBe('Foto inválida');
    // Um adicional do banco que não foi escolhido (nem é parte do cardápio) não existe nesta proposta
    expect(erroDe(c, { tipo: 'definirAdicionalProposta', secaoId: 'carrinho-crepe', campo: 'descricao', valor: 'x' }, ctx)).toBe('Adicional não encontrado');
    expect(erroDe(c, { tipo: 'definirAdicionalProposta', secaoId: 'nenhum', campo: 'foto', valor: 'x.webp' }, ctx)).toBe('Adicional não encontrado');
    // A parte do cardápio que existe e não está marcada continua com a mensagem de antes
    expect(erroDe(c, { tipo: 'definirAdicionalProposta', secaoId: 'id-4', campo: 'descricao', valor: 'x' }, ctx)).toBe('Esta parte não está marcada como adicional');
  });
});

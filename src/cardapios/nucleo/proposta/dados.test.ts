import { describe, expect, it } from 'vitest';
import { CATALOGO_MINI } from '@/cardapios/testes/catalogo-mini';
import { aplicarTodos, contextoDeTeste } from '@/cardapios/testes/comandos-apoio';
import { ADICIONAIS_DAS_PLANILHAS, valorPorConvidado } from '../adicionais';
import { BUFFET_PADRAO, CONDICOES_PADRAO, SOBRE_NOS_PADRAO, type MeuBuffet } from '../buffet';
import { calcularCardapio } from '../calculo/cardapio';
import { indexarCatalogo } from '../catalogo';
import type { Comando } from '../comandos/tipos';
import { criarCardapio } from '../criar-cardapio';
import { PERFIL_DO_BUFFET_VAZIO, type PerfilDoBuffet } from '../meu-buffet';
import type { Cardapio } from '../modelo';
import { formatarDinheiro } from '../numeros';
import { dataPorExtenso, montarProposta } from './dados';

const indice = indexarCatalogo(CATALOGO_MINI);
const HOJE = '2026-09-21';

/** Textos dos modelos. */
const BUFFET: MeuBuffet = { ...BUFFET_PADRAO, formaPagamento: '50% na assinatura e 50% na véspera.' };

/**
 * Almoço/Jantar Tipo 2 do catálogo mini: entrada (id-1) com Salada Caprese (id-6), massa (id-2) com Penne
 * (id-7), toppings (id-3) vazio, Canapés (id-4) com a cestinha (id-8) e Sobremesas volante (id-5, adicional)
 * com a mousse (id-9). O buffet deste cardápio foi preenchido (passo 1, e a história no passo 6) e o modelo já foi
 * escolhido (a proposta começou com os textos padrão).
 */
function proposta(extras: readonly Comando[] = []): Cardapio {
  const ctx = contextoDeTeste(indice);
  return aplicarTodos(
    criarCardapio({ id: 'c1', nome: 'Casamento', agora: '2026-09-16T12:00:00.000Z', convidados: 100 }, CATALOGO_MINI.regras),
    [
      { tipo: 'escolherServico', servicoId: 'almoco-jantar' },
      { tipo: 'escolherTipo', tipoId: 'almoco-jantar-tipo-2' },
      { tipo: 'adicionarSecao', blocoId: 'aj-canapes' },
      { tipo: 'adicionarSecao', blocoId: 'aj-sobremesas-volante' },
      { tipo: 'adicionarItem', secaoId: 'id-1', produtoId: 'aj-141' },
      { tipo: 'adicionarItem', secaoId: 'id-2', produtoId: 'aj-206' },
      { tipo: 'adicionarItem', secaoId: 'id-4', produtoId: 'aj-77' },
      { tipo: 'adicionarItem', secaoId: 'id-5', produtoId: 'aj-268' },
      { tipo: 'marcarAdicional', secaoId: 'id-5', adicional: true },
      { tipo: 'definirTextoProposta', chave: 'buffet.nome', valor: 'Buffet do teste' },
      { tipo: 'definirTextoProposta', chave: 'buffet.instagram', valor: '@buffetdoteste' },
      { tipo: 'definirTextoProposta', chave: 'buffet.telefone', valor: '(11) 1234-5678' },
      { tipo: 'definirFotoProposta', espaco: 'logo', arquivo: 'logo.png' },
      { tipo: 'definirEvento', campo: 'cidade', valor: 'Campinas' },
      { tipo: 'escolherTemplate', templateId: 'modelo-01', buffet: BUFFET },
      { tipo: 'definirTextoProposta', chave: 'historia', valor: 'Desde 2010 servindo festas.' },
      ...extras,
    ],
    ctx,
  );
}

const montar = (cardapio: Cardapio) => montarProposta(cardapio, calcularCardapio(cardapio, indice), indice, HOJE);

describe('montarProposta', () => {
  it('monta os textos, o evento e o investimento, sem custos', () => {
    const c = proposta([
      { tipo: 'definirEvento', campo: 'cliente', valor: 'Maria Souza' },
      { tipo: 'definirEvento', campo: 'data', valor: '2026-12-22' },
      { tipo: 'definirEvento', campo: 'local', valor: 'Espaço Jardim' },
    ]);
    const resultado = calcularCardapio(c, indice);
    const dados = montar(c);

    // Sem o Meu buffet, o nome, os contatos e o logo são os do cardápio (um logo só, em todas as páginas)
    expect(dados.buffet).toEqual({ nome: 'Buffet do teste', logo: 'logo.png', instagram: '@buffetdoteste', telefone: '(11) 1234-5678' });
    expect(dados.capa).toEqual({ frase: BUFFET_PADRAO.frase, foto: null });
    expect(dados.historia).toBe('Desde 2010 servindo festas.');
    expect(dados.saudacao?.split('\n')[0]).toBe('Olá, Maria Souza!');
    expect(dados.evento).toEqual({
      cliente: 'Maria Souza',
      telefone: '',
      email: '',
      tipoEvento: '',
      data: '22 de dezembro de 2026',
      // Sem horário final, fica em branco (pedido da dona de 06/10/2026)
      horarioFim: '',
      horario: '',
      local: 'Espaço Jardim',
      tipoRecepcao: '',
      cerimonial: '',
      cidade: 'Campinas',
      convidados: '100',
      linhaData: 'Campinas, 21 de setembro de 2026',
    });
    expect(dados.investimento).toEqual({
      porPessoa: formatarDinheiro(resultado.resumo.porConvidado),
      total: formatarDinheiro(resultado.resumo.preco),
      // Sem adicionais marcados, a composição do valor fica vazia
      composicao: '',
      encargosPct: 0,
      convidados: '100',
      formaPagamento: '50% na assinatura e 50% na véspera.',
      validade: 'Proposta válida por 10 dias a contar da data de envio.',
    });
    expect(dados.sobreNos).toEqual({ texto: SOBRE_NOS_PADRAO, condicoes: CONDICOES_PADRAO });
    // nenhum custo, margem ou compra vai para a proposta
    expect(JSON.stringify(dados)).not.toMatch(/custo|margem|compra|subtotal/i);
  });

  it('monta os momentos com partes, itens (nome, descrição e selos), fotos com legenda e os textos do momento', () => {
    const c = proposta([
      { tipo: 'definirMomento', momentoId: 'auto-id-1', campo: 'titulo', valor: 'Jantar' },
      { tipo: 'definirMomento', momentoId: 'auto-id-1', campo: 'horario', valor: 'Das 20h às 22h' },
      { tipo: 'definirMomento', momentoId: 'auto-id-1', campo: 'chamada', valor: 'O momento mais esperado da festa!' },
      { tipo: 'definirMomento', momentoId: 'auto-id-1', campo: 'observacao', valor: 'Bebidas alcoólicas são fornecidas pelo cliente.' },
      { tipo: 'definirFotoMomento', momentoId: 'auto-id-1', posicao: 1, arquivo: 'jantar.jpg' },
      { tipo: 'definirLegendaFoto', momentoId: 'auto-id-1', posicao: 1, legenda: 'Salada da casa' },
      { tipo: 'definirSelos', itemId: 'id-6', selos: ['veggie', 'semGluten'] },
    ]);
    const dados = montar(c);

    expect(dados.momentos).toEqual([
      {
        id: 'auto-id-1',
        titulo: 'Jantar',
        horario: 'Das 20h às 22h',
        chamada: 'O momento mais esperado da festa!',
        descricao: '',
        observacao: 'Bebidas alcoólicas são fornecidas pelo cliente.',
        fotos: [
          { arquivo: '', legenda: '' },
          { arquivo: 'jantar.jpg', legenda: 'Salada da casa' },
        ],
        // a parte sem itens (toppings) não aparece
        partes: [
          {
            id: 'id-1',
            titulo: expect.any(String),
            itens: [
              {
                id: 'id-6',
                nome: 'Salada Caprese',
                descricao: 'Rúcula, tomate sweet grape, mussarela de búfala com manjericão e molho pesto',
                selos: ['veggie', 'semGluten'],
              },
            ],
          },
          { id: 'id-2', titulo: expect.any(String), itens: [{ id: 'id-7', nome: 'Penne', descricao: '', selos: [] }] },
        ],
      },
      {
        id: 'auto-id-4',
        titulo: 'Canapés',
        horario: '',
        chamada: '',
        descricao: '',
        observacao: '',
        fotos: [],
        partes: [
          {
            id: 'id-4',
            titulo: 'Canapés',
            itens: [{ id: 'id-8', nome: 'Cestinha filo com creme de brie e geleia de damasco', descricao: '', selos: [] }],
          },
        ],
      },
    ]);
  });

  it('monta os adicionais com a descrição, a foto e o preço por pessoa', () => {
    const c = proposta([
      { tipo: 'definirAdicionalProposta', secaoId: 'id-5', campo: 'descricao', valor: 'Mesa de doces finos.' },
      { tipo: 'definirAdicionalProposta', secaoId: 'id-5', campo: 'foto', valor: 'doces.webp' },
    ]);
    const resultado = calcularCardapio(c, indice);
    expect(montar(c).adicionais).toEqual({
      abertura: BUFFET_PADRAO.textoAdicionais,
      itens: [
        {
          id: 'id-5',
          titulo: 'Sobremesas volante',
          descricao: 'Mesa de doces finos.',
          foto: 'doces.webp',
          porPessoa: formatarDinheiro(resultado.adicionais[0].porConvidado),
        },
      ],
    });
  });

  it('a página desativada sai dos dados (história, saudação e adicionais) e vai na lista das desativadas; ativada de novo, volta com o mesmo texto; sem parte adicional não há página de adicionais', () => {
    // Sem nada desativado, as três entram e a lista das desativadas vai vazia
    const ligadas = montar(proposta());
    expect(ligadas.historia).toBe('Desde 2010 servindo festas.');
    expect(ligadas.saudacao).toMatch(/^Olá, /);
    expect(ligadas.adicionais?.itens.map((item) => item.titulo)).toEqual(['Sobremesas volante']);
    expect(ligadas.desligadas).toEqual([]);

    const desligar: Comando[] = [
      { tipo: 'ligarPagina', pagina: 'historia', ligada: false },
      { tipo: 'ligarPagina', pagina: 'saudacao', ligada: false },
      { tipo: 'ligarPagina', pagina: 'adicionais', ligada: false },
      { tipo: 'ligarPagina', pagina: 'capa', ligada: false },
    ];
    const desligadas = proposta(desligar);
    expect(desligadas.proposta.paginasDesligadas).toEqual(['historia', 'saudacao', 'adicionais', 'capa']);
    const dados = montar(desligadas);
    expect(dados.historia).toBeNull();
    expect(dados.saudacao).toBeNull();
    expect(dados.adicionais).toBeNull();
    // As outras páginas o modelo tira pela lista (cada modelo diz quais deixa desativar)
    expect(dados.desligadas).toEqual(['historia', 'saudacao', 'adicionais', 'capa']);
    expect(dados.capa).toEqual(ligadas.capa);
    // Os textos continuam guardados no cardápio
    expect(desligadas.proposta.textos).toEqual(proposta().proposta.textos);

    // Ativadas de novo, voltam como eram
    const religadas = montar(proposta([...desligar, ...desligar.map((comando) => ({ ...comando, ligada: true }) as Comando)]));
    expect(religadas).toEqual(ligadas);

    const semAdicional = proposta([{ tipo: 'marcarAdicional', secaoId: 'id-5', adicional: false }]);
    expect(montar(semAdicional).adicionais).toBeNull();
  });

  it('os textos editados na proposta valem mais que os calculados', () => {
    const c = proposta([
      { tipo: 'definirTextoProposta', chave: 'investimento.porPessoa', valor: 'R$ 150,00' },
      { tipo: 'definirTextoProposta', chave: 'investimento.total', valor: 'R$ 15.000,00' },
      { tipo: 'definirTextoProposta', chave: 'investimento.convidados', valor: '100 adultos' },
      { tipo: 'definirTextoProposta', chave: 'evento.linhaData', valor: 'Campinas, 1º de outubro de 2026' },
      { tipo: 'definirTextoProposta', chave: 'adicional.id-5.porPessoa', valor: 'R$ 12,00' },
      { tipo: 'definirTextoProposta', chave: 'sobreNos.condicoes', valor: 'Primeira condição\n\n  Segunda condição  ' },
    ]);
    const dados = montar(c);
    expect(dados.investimento).toMatchObject({ porPessoa: 'R$ 150,00', total: 'R$ 15.000,00', convidados: '100 adultos' });
    expect(dados.evento.linhaData).toBe('Campinas, 1º de outubro de 2026');
    expect(dados.adicionais?.itens[0].porPessoa).toBe('R$ 12,00');
    expect(dados.sobreNos.condicoes).toEqual(['Primeira condição', 'Segunda condição']);
  });

  it('sem o nome do cliente, a saudação mantém {cliente}; sem cidade, a linha de data é só a data', () => {
    const c = proposta();
    c.evento = {};
    const dados = montar(c);
    expect(dados.saudacao?.split('\n')[0]).toBe('Olá, {cliente}!');
    expect(dados.evento.linhaData).toBe('21 de setembro de 2026');
  });

  it('o nome do cliente entra na saudação como foi digitado, mesmo com "$"', () => {
    const c = proposta();
    c.evento = { cliente: 'Festa $$ Cia' };
    expect(montar(c).saudacao?.split('\n')[0]).toBe('Olá, Festa $$ Cia!');
  });

  it('uma legenda digitada sem a foto daquela posição vai para a página, com o espaço da foto vazio', () => {
    const c = proposta([{ tipo: 'definirLegendaFoto', momentoId: 'auto-id-1', posicao: 1, legenda: 'Mini quiche' }]);
    expect(montar(c).momentos[0].fotos).toEqual([
      { arquivo: '', legenda: '' },
      { arquivo: '', legenda: 'Mini quiche' },
    ]);
  });
});

describe('montarProposta com os adicionais do banco escolhidos (pedido de 02/10/2026)', () => {
  const daPlanilha = (id: string) => ADICIONAIS_DAS_PLANILHAS.find((adicional) => adicional.id === id) as (typeof ADICIONAIS_DAS_PLANILHAS)[number];
  const PAELLA = daPlanilha('estacao-paella');
  const ILHA = daPlanilha('ilha-sobremesas');

  it('os escolhidos entram na página Adicionais depois das partes adicionais; sem descrição própria, a descrição é o que ele inclui; o texto editado vale', () => {
    const c = proposta([
      { tipo: 'escolherAdicional', adicional: ILHA, usar: true },
      { tipo: 'escolherAdicional', adicional: PAELLA, usar: true },
    ]);
    const dados = montar(c);
    expect(dados.adicionais?.abertura).toBe(BUFFET_PADRAO.textoAdicionais);
    expect(dados.adicionais?.itens.map((item) => item.id)).toEqual(['id-5', 'ilha-sobremesas', 'estacao-paella']);
    // A ilha não tem descrição: a página lista o que ela inclui; o valor é o fechado
    expect(dados.adicionais?.itens[1]).toEqual({
      id: 'ilha-sobremesas',
      titulo: 'Ilha de sobremesas e mesa de café',
      descricao: ILHA.inclui.join(', '),
      foto: null,
      porPessoa: formatarDinheiro(105.97),
    });
    // A Paella tem descrição: fica ela; o valor sai da conta da planilha para os 100 convidados (R$ 41,98)
    expect(dados.adicionais?.itens[2]).toEqual({
      id: 'estacao-paella',
      titulo: 'Paella espanhola',
      descricao: PAELLA.descricao,
      foto: null,
      porPessoa: formatarDinheiro(valorPorConvidado(PAELLA, 100)),
    });
    expect(dados.adicionais?.itens[2].porPessoa).toBe(formatarDinheiro(41.98));
    // Com outro número de convidados, o por pessoa acompanha a conta
    const cinquenta = { ...c, convidados: 50 };
    expect(montar(cinquenta).adicionais?.itens[2].porPessoa).toBe(formatarDinheiro(valorPorConvidado(PAELLA, 50)));
    expect(montar(cinquenta).adicionais?.itens[2].porPessoa).toBe(formatarDinheiro(52.65));

    const editado = montar(
      proposta([
        { tipo: 'escolherAdicional', adicional: ILHA, usar: true },
        { tipo: 'definirAdicionalProposta', secaoId: 'ilha-sobremesas', campo: 'descricao', valor: 'Doces finos e café.' },
        { tipo: 'definirAdicionalProposta', secaoId: 'ilha-sobremesas', campo: 'foto', valor: 'doces.webp' },
        { tipo: 'definirTextoProposta', chave: 'adicional.ilha-sobremesas.porPessoa', valor: 'R$ 100,00' },
      ]),
    );
    expect(editado.adicionais?.itens[1]).toEqual({
      id: 'ilha-sobremesas',
      titulo: 'Ilha de sobremesas e mesa de café',
      descricao: 'Doces finos e café.',
      foto: 'doces.webp',
      porPessoa: 'R$ 100,00',
    });
  });

  it('só com adicionais escolhidos (sem parte marcada) a página Adicionais existe; desligada, sai mesmo com escolhidos', () => {
    const soEscolhido = proposta([
      { tipo: 'marcarAdicional', secaoId: 'id-5', adicional: false },
      { tipo: 'escolherAdicional', adicional: PAELLA, usar: true },
    ]);
    expect(montar(soEscolhido).adicionais?.itens.map((item) => item.titulo)).toEqual(['Paella espanhola']);
    const desligada = proposta([
      { tipo: 'escolherAdicional', adicional: PAELLA, usar: true },
      { tipo: 'ligarPagina', pagina: 'adicionais', ligada: false },
    ]);
    expect(montar(desligada).adicionais).toBeNull();
  });

  it('o investimento soma os adicionais escolhidos ao preço do cardápio (decisão da dona: entram no total); sem escolhidos, é só o preço', () => {
    const sem = proposta();
    const resultadoSem = calcularCardapio(sem, indice);
    expect(montar(sem).investimento).toMatchObject({
      porPessoa: formatarDinheiro(resultadoSem.resumo.porConvidado),
      total: formatarDinheiro(resultadoSem.resumo.preco),
    });

    const com = proposta([{ tipo: 'escolherAdicional', adicional: PAELLA, usar: true }]);
    const resultado = calcularCardapio(com, indice);
    const investimento = montar(com).investimento;
    // O preço do cardápio é o mesmo; a proposta mostra ele mais a Paella pela conta da planilha (R$ 41,98 por convidado a 100)
    const paella = valorPorConvidado(PAELLA, 100);
    expect(paella).toBeCloseTo(41.98, 2);
    expect(resultado.resumo).toEqual(resultadoSem.resumo);
    expect(investimento.porPessoa).toBe(formatarDinheiro(resultadoSem.resumo.porConvidado + paella));
    expect(investimento.total).toBe(formatarDinheiro(resultadoSem.resumo.preco + paella * 100));
    expect(investimento).toMatchObject({ porPessoa: formatarDinheiro(resultado.comAdicionais.porConvidado), total: formatarDinheiro(resultado.comAdicionais.total) });
    expect(investimento.convidados).toBe('100');
    // O texto editado continua valendo mais
    const editado = montar(proposta([{ tipo: 'escolherAdicional', adicional: PAELLA, usar: true }, { tipo: 'definirTextoProposta', chave: 'investimento.total', valor: 'R$ 15.000,00' }]));
    expect(editado.investimento.total).toBe('R$ 15.000,00');
  });

  it('a composição do investimento (pedido de 05/10/2026): vazia sem adicionais; com eles, "Cardápio R$ X + nome R$ Y … por pessoa", na ordem dos escolhidos', () => {
    expect(montar(proposta()).investimento.composicao).toBe('');
    const com = proposta([
      { tipo: 'escolherAdicional', adicional: PAELLA, usar: true },
      { tipo: 'escolherAdicional', adicional: ILHA, usar: true },
    ]);
    const resultado = calcularCardapio(com, indice);
    const cardapio = formatarDinheiro(resultado.resumo.porConvidado);
    const paella = formatarDinheiro(valorPorConvidado(PAELLA, 100));
    expect(paella).toBe(formatarDinheiro(41.98));
    expect(montar(com).investimento.composicao).toBe(`Cardápio ${cardapio} + Paella espanhola ${paella} + Ilha de sobremesas e mesa de café ${formatarDinheiro(105.97)} por pessoa`);
    // O "Cardápio" da composição é o valor do cardápio sozinho; o por pessoa do investimento é a soma
    expect(cardapio).not.toBe(montar(com).investimento.porPessoa);
    expect(montar(com).investimento.porPessoa).toBe(formatarDinheiro(resultado.comAdicionais.porConvidado));
    // A composição não é um texto editável: o texto do investimento editado não a muda
    const editado = montar(proposta([{ tipo: 'escolherAdicional', adicional: PAELLA, usar: true }, { tipo: 'definirTextoProposta', chave: 'investimento.porPessoa', valor: 'R$ 1,00' }]));
    expect(editado.investimento.porPessoa).toBe('R$ 1,00');
    expect(editado.investimento.composicao).toBe(`Cardápio ${cardapio} + Paella espanhola ${paella} por pessoa`);
  });
});

describe('montarProposta com o Meu buffet (pedido de 01/10/2026)', () => {
  const comPerfil = (perfil: Partial<PerfilDoBuffet>) => montarProposta(proposta(), calcularCardapio(proposta(), indice), indice, HOJE, { ...PERFIL_DO_BUFFET_VAZIO, ...perfil });

  it('o nome, o Instagram, o telefone e o logo do perfil valem mais que os do cardápio', () => {
    const dados = comPerfil({ nome: 'Regra 3', instagram: '@regra3', telefone: '(19) 99999-0000', logoClaro: 'unico.png' });
    expect(dados.buffet).toEqual({ nome: 'Regra 3', instagram: '@regra3', telefone: '(19) 99999-0000', logo: 'unico.png' });
  });

  it('cada campo em branco no perfil (ou só com espaços) usa o que o cardápio tem', () => {
    const dados = comPerfil({ nome: 'Regra 3', instagram: '   ' });
    expect(dados.buffet).toEqual({ nome: 'Regra 3', instagram: '@buffetdoteste', telefone: '(11) 1234-5678', logo: 'logo.png' });
  });

  it('é um logo só (decisão da dona de 06/10/2026): o do perfil entra em `logo` e não existe um `logoEscuro`; sem logo no perfil, entra o do cardápio', () => {
    expect(comPerfil({ logoClaro: 'unico.png' }).buffet).toEqual({ nome: 'Buffet do teste', instagram: '@buffetdoteste', telefone: '(11) 1234-5678', logo: 'unico.png' });
    expect(comPerfil({}).buffet).toMatchObject({ logo: 'logo.png' });
    expect(comPerfil({ logoClaro: 'unico.png' }).buffet).not.toHaveProperty('logoEscuro');
  });

  it('o perfil todo em branco não muda nada: dá o mesmo que sem o perfil (e sem o logo do cardápio, nenhum logo)', () => {
    const semPerfil = montar(proposta());
    expect(comPerfil({})).toEqual(semPerfil);
    expect(montarProposta(proposta(), calcularCardapio(proposta(), indice), indice, HOJE, null)).toEqual(semPerfil);
    const semLogo = proposta([{ tipo: 'definirFotoProposta', espaco: 'logo', arquivo: null }]);
    expect(montarProposta(semLogo, calcularCardapio(semLogo, indice), indice, HOJE, PERFIL_DO_BUFFET_VAZIO).buffet).toMatchObject({ logo: null });
  });
});

describe('dataPorExtenso', () => {
  it('escreve a data por extenso, e deixa como está o que não for uma data completa', () => {
    expect(dataPorExtenso('2026-12-22')).toBe('22 de dezembro de 2026');
    expect(dataPorExtenso('2027-01-05')).toBe('5 de janeiro de 2027');
    expect(dataPorExtenso('sábado à noite')).toBe('sábado à noite');
    expect(dataPorExtenso('2026-13-01')).toBe('2026-13-01');
  });
});

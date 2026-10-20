import { render, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { Selo } from '@/proposta/nucleo/selos';
import type { DadosProposta, MomentoNaProposta } from '@/proposta/nucleo/dados';
import { paginarCardapio } from '@/proposta/nucleo/paginacao';
import { MOMENTOS_DO_MODELO_03 } from '@/test/proposta/exemplos/exemplo-03';
import { FolhaDaPagina } from '@/proposta/modelos/comum/previa';
import { itensDaCaixaVeggie, LEIAUTE_COLUNAS, LEIAUTE_DESTAQUE, linhasDoTituloDeDestaque } from '@/proposta/modelos/modelo-03/cardapio';
import { FOTOS_DO_MODELO_03 } from '@/proposta/modelos/modelo-03/fotos';
import { modelo03 } from '@/proposta/modelos/modelo-03/index';

const apoio = { urlDaFoto: (arquivo: string) => `/fotos/${arquivo}` };

function momento(id: string, partes: [string, string[]][], extras: Partial<MomentoNaProposta> = {}): MomentoNaProposta {
  return {
    id,
    titulo: id,
    horario: '',
    chamada: '',
    descricao: '',
    observacao: '',
    fotos: [],
    partes: partes.map(([titulo, nomes], i) => ({
      id: `${id}-${i}`,
      titulo,
      itens: nomes.map((nome, j) => ({ id: `${id}-${i}-${j}`, nome, descricao: '', selos: [] })),
    })),
    ...extras,
  };
}

/** Marca com um selo os itens (pelo nome) de um momento. */
function comSelo(m: MomentoNaProposta, selo: Selo, nomes: string[]): MomentoNaProposta {
  return {
    ...m,
    partes: m.partes.map((parte) => ({ ...parte, itens: parte.itens.map((item) => (nomes.includes(item.nome) ? { ...item, selos: [selo] } : item)) })),
  };
}

function dados(mudar: Partial<DadosProposta> = {}): DadosProposta {
  return {
    buffet: { nome: 'Buffet Sabor', logo: null, instagram: '@sabor', telefone: '(11) 1234-5678' },
    capa: { frase: 'Muito mais que comida', foto: null },
    historia: 'Nossa história',
    saudacao: 'Olá, Ana!',
    evento: {
      cliente: 'Ana',
      telefone: '',
      email: '',
      tipoEvento: 'Casamento',
      data: '22 de dezembro de 2026',
      horarioFim: '',
      horario: '',
      local: '',
      tipoRecepcao: '',
      cerimonial: '',
      cidade: 'São Paulo',
      convidados: '100',
      linhaData: 'São Paulo, 21 de setembro de 2026',
    },
    momentos: [momento('Coquetel', [['Frios', ['Canapé']]])],
    investimento: {
      porPessoa: 'R$ 150,00',
      total: 'R$ 15.000,00',
      encargosPct: 15,
      convidados: '100',
      formaPagamento: 'Pix',
      validade: 'Proposta válida por 10 dias a contar da data de envio.',
    },
    adicionais: {
      abertura: 'Eleve a sua festa.',
      itens: [{ id: 'ilha', titulo: 'Ilha gastronômica', descricao: 'Sabores', foto: null, porPessoa: 'R$ 30,00' }],
    },
    sobreNos: { texto: 'Sobre o buffet', condicoes: ['Condição 1', 'Condição 2', 'Condição 3', 'Condição 4'] },
    textos: {},
    fotos: {},
    cores: {},
    ...mudar,
  };
}

const paginas = (d: DadosProposta) => modelo03.paginas(d, apoio);

function mostrar(d: DadosProposta, chave: string) {
  const pagina = paginas(d).find((p) => p.chave === chave);
  if (!pagina) throw new Error(`sem a página ${chave}`);
  return render(<FolhaDaPagina modelo={modelo03} dados={d} pagina={pagina} />).container;
}

const textos = (pagina: HTMLElement, seletor: string) => [...pagina.querySelectorAll(seletor)].map((el) => el.textContent);

describe('Modelo 03 — páginas', () => {
  it('segue a ordem do modelo: capa, O evento, cardápio, investimento e sobre nós', () => {
    const d = dados({ momentos: ['A', 'B', 'C', 'D', 'E'].map((id) => momento(id, [['Parte', ['Item']]])) });
    expect(paginas(d).map((p) => [p.chave, p.titulo])).toEqual([
      ['capa', 'Capa'],
      ['evento', 'O evento'],
      ['cardapio-1', 'Cardápio 1'],
      ['cardapio-2', 'Cardápio 2'],
      ['cardapio-3', 'Cardápio 3'],
      ['investimento', 'Investimento'],
      ['sobreNos', 'Sobre nós'],
    ]);
  });

  it('não tem história, saudação, adicionais nem contracapa, mesmo com os textos ligados', () => {
    const tipos = paginas(dados()).map((p) => p.tipo);
    expect(tipos).toEqual(['capa', 'evento', 'cardapio', 'investimento', 'sobreNos']);
    expect(modelo03.manifesto.adicionaisQueCabem).toBe(0);
    // Nenhum modelo traz mais adicionais de exemplo (decisão da dona de 06/10/2026)
    expect(modelo03.manifesto).not.toHaveProperty('adicionaisDeExemplo');
    // Desativar o que o modelo não tem não muda nada
    expect(paginas(dados({ desligadas: ['historia', 'saudacao', 'adicionais'] })).map((p) => p.tipo)).toEqual(tipos);
  });

  it('páginas ativas e desativadas: capa, O evento, investimento e sobre nós saem quando desativadas e voltam quando ativadas; as do cardápio ficam sempre', () => {
    expect(modelo03.manifesto.opcionais).toEqual(['capa', 'evento', 'investimento', 'sobreNos']);
    const todas = paginas(dados()).map((p) => p.chave);
    expect(todas).toEqual(['capa', 'evento', 'cardapio-1', 'investimento', 'sobreNos']);
    for (const tipo of modelo03.manifesto.opcionais) {
      expect(paginas(dados({ desligadas: [tipo] })).map((p) => p.chave)).toEqual(todas.filter((chave) => chave !== tipo));
    }
    expect(paginas(dados({ desligadas: [] })).map((p) => p.chave)).toEqual(todas);
    expect(paginas(dados({ desligadas: ['capa', 'evento', 'investimento', 'sobreNos'] })).map((p) => p.chave)).toEqual(['cardapio-1']);
    expect(paginas(dados({ desligadas: ['cardapio', 'contracapa'] })).map((p) => p.chave)).toEqual(todas);
  });

  it('sem momentos, não há páginas de cardápio', () => {
    expect(paginas(dados({ momentos: [] })).map((p) => p.chave)).toEqual(['capa', 'evento', 'investimento', 'sobreNos']);
  });

  it('manifesto: 508 × 285,75 mm, duas fotos com legenda por momento e os papéis de cor do modelo', () => {
    const { manifesto } = modelo03;
    expect(manifesto.formato).toEqual({ largura: 508, altura: 285.75 });
    expect(manifesto.cardapio.map((leiaute) => [leiaute.id, leiaute.fotos, leiaute.legendas])).toEqual([
      ['destaque', 2, true],
      ['colunas', 1, false],
    ]);
    expect(manifesto.fotos.map((f) => f.id)).toEqual(['capa', 'evento']);
    expect(manifesto.cores.map((c) => [c.id, c.padrao])).toEqual([
      ['destaque', '#000000'],
      ['texto', '#2b2b2b'],
      ['fundo', '#ffffff'],
      ['textoSobreDestaque', '#ffffff'],
    ]);
  });

  it('capa: "PROPOSTA" e "EXPERIMENTE" são textos fixos; a frase (sem aspas) e o nome do buffet só aparecem preenchidos', () => {
    const capa = mostrar(dados(), 'capa');
    expect(within(capa).getByText('PROPOSTA')).toBeInTheDocument();
    expect(within(capa).getByText('EXPERIMENTE')).toBeInTheDocument();
    expect(capa.querySelector('[data-campo="capa.frase"]')?.textContent).toBe('Muito mais que comida');
    expect(capa.querySelector('[data-campo="buffet.nome"]')?.textContent).toBe('Buffet Sabor');
    expect(within(capa).getByRole('img', { name: 'Foto da capa' })).toBeInTheDocument();
    const vazia = mostrar(dados({ buffet: { ...dados().buffet, nome: ' ' }, capa: { frase: '', foto: null } }), 'capa');
    expect(vazia.querySelector('[data-campo="capa.frase"]')).toBeNull();
    expect(vazia.querySelector('[data-campo="buffet.nome"]')).toBeNull();
  });

  it('capa: a frase fica embaixo de "EXPERIMENTE", na largura do fio; o nome, à esquerda do logo, diminui se não couber antes da foto', () => {
    const capa = mostrar(dados(), 'capa');
    const frase = capa.querySelector('[data-campo="capa.frase"]') as HTMLElement;
    expect(frase.style.left).toBe('24.14mm');
    expect(parseFloat(frase.style.width)).toBeCloseTo(128.17 - 24.14, 5);
    expect(parseFloat(frase.style.top)).toBeGreaterThan(122.14);
    const nome = capa.querySelector('[data-campo="buffet.nome"]') as HTMLElement;
    expect(parseFloat(nome.style.left)).toBeCloseTo(449.84 - 7.16, 5);
    expect(nome.style.fontSize).toBe('23pt');
    const comprido = mostrar(dados({ buffet: { ...dados().buffet, nome: 'Regra 3 Escola de Buffet e Gastronomia' } }), 'capa');
    expect(parseFloat((comprido.querySelector('[data-campo="buffet.nome"]') as HTMLElement).style.fontSize)).toBeLessThan(23);
  });

  // Desde 16/10/2026 só a linha com valor aparece (sem local, vale a cidade).
  it('O evento: os rótulos com o seu valor, só os preenchidos; o tipo de evento por último à direita', () => {
    const evento = mostrar(dados(), 'evento');
    expect(within(evento).getByText('O EVENTO')).toBeInTheDocument();
    expect(textos(evento, '.m03-evento p')).toEqual([
      'Cliente: Ana',
      'Local: São Paulo',
      'Data: 22 de dezembro de 2026',
      'Convidados: 100',
      'Tipo de evento: Casamento',
    ]);
    const [esquerda, direita] = [...evento.querySelectorAll('.m03-evento')];
    expect([esquerda.children.length, direita.children.length]).toEqual([4, 1]);
    expect(evento.querySelector('[data-campo="evento.tipoEvento"]')).toHaveTextContent('Tipo de evento: Casamento');
  });

  it('O evento: sem tipo de evento, não há a linha do tipo', () => {
    const evento = mostrar(dados({ evento: { ...dados().evento, tipoEvento: ' ' } }), 'evento');
    expect(evento.querySelector('[data-campo="evento.tipoEvento"]')).toBeNull();
    expect(within(evento).queryByText(/^Tipo de evento:/)).toBeNull();
    expect([...evento.querySelectorAll('.m03-evento')].map((coluna) => coluna.children.length)).toEqual([4, 0]);
  });

  it('O evento: a linha de data (já com a cidade) sai acima dos rótulos, sem rótulo; vazia, não aparece', () => {
    const evento = mostrar(dados(), 'evento');
    const linha = evento.querySelector('[data-campo="evento.linhaData"]') as HTMLElement;
    expect(linha.textContent).toBe('São Paulo, 21 de setembro de 2026');
    expect(linha.style.left).toBe('26.56mm');
    expect(parseFloat(linha.style.top)).toBeLessThan(parseFloat((evento.querySelector('.m03-evento') as HTMLElement).style.top));
    expect(within(evento).queryByText(/Cidade:/)).toBeNull();
    const semData = mostrar(dados({ evento: { ...dados().evento, linhaData: '' } }), 'evento');
    expect(semData.querySelector('[data-campo="evento.linhaData"]')).toBeNull();
  });

  it('investimento: com imposto mostra os encargos; com 0% não', () => {
    expect(within(mostrar(dados(), 'investimento')).getByText('R$ 15.000,00 + 15% de encargos fiscais')).toBeInTheDocument();
    const semImposto = dados({ investimento: { ...dados().investimento, encargosPct: 0 } });
    expect(within(mostrar(semImposto, 'investimento')).getByText('R$ 15.000,00')).toBeInTheDocument();
  });

  it('investimento: com adicionais marcados, a composição do valor ("Cardápio R$ … + … por pessoa") aparece numa linha pequena, sem campo editável; sem adicionais, não aparece nada', () => {
    const composicao = 'Cardápio R$ 105,37 + Paella Espanhola R$ 41,98 por pessoa';
    // O texto pode quebrar em linhas: compara sem depender dos espaços entre as palavras
    const semEspacos = (texto: string | null) => (texto ?? '').replace(/[\s\u00a0]+/g, '');
    const comComposicao = mostrar(dados({ investimento: { ...dados().investimento, composicao } }), 'investimento');
    expect(semEspacos(comComposicao.textContent)).toContain(semEspacos(composicao));
    // Não é um campo da proposta: nenhum data-campo leva a ela
    expect([...comComposicao.querySelectorAll('[data-campo]')].some((campo) => semEspacos(campo.textContent).includes('Paella'))).toBe(false);
    // Os valores continuam
    expect(comComposicao.querySelector('[data-campo="investimento.porPessoa"]')).toHaveTextContent('R$ 150,00 por pessoa');
    for (const sem of [dados(), dados({ investimento: { ...dados().investimento, composicao: '' } })]) {
      expect(semEspacos(mostrar(sem, 'investimento').textContent)).not.toContain('Cardápio');
    }
  });

  it('sem logo, o espaço fica vazio; com logo, usa o endereço da foto', () => {
    expect(within(mostrar(dados(), 'capa')).queryByAltText('Logo')).toBeNull();
    const comLogo = dados({ buffet: { ...dados().buffet, logo: 'logo.png' } });
    expect(within(mostrar(comLogo, 'capa')).getByAltText('Logo')).toHaveAttribute('src', '/fotos/logo.png');
  });

  it('a capa (fundo claro) usa o logo único do buffet (um só, decisão da dona de 06/10/2026; não há logo para fundo escuro)', () => {
    const d = dados({ buffet: { ...dados().buffet, logo: 'unico.png' } });
    expect(d.buffet).not.toHaveProperty('logoEscuro');
    expect(within(mostrar(d, 'capa')).getByAltText('Logo')).toHaveAttribute('src', '/fotos/unico.png');
  });

  it('rodapé: Instagram e "Tel:" com o telefone; sem telefone, não sai o "Tel:"', () => {
    const evento = mostrar(dados(), 'evento');
    expect(evento.querySelector('[data-campo="buffet.instagram"]')).toHaveTextContent('@sabor');
    expect(evento.querySelector('[data-campo="buffet.telefone"]')).toHaveTextContent('Tel: (11) 1234-5678');
    const semTelefone = mostrar(dados({ buffet: { ...dados().buffet, telefone: '' } }), 'sobreNos');
    expect(semTelefone.querySelector('[data-campo="buffet.telefone"]')).toBeNull();
    expect(within(semTelefone).queryByText(/Tel:/)).toBeNull();
  });

  it('marca os textos com o campo do editor', () => {
    const d = dados();
    const evento = mostrar(d, 'evento');
    expect(evento.querySelector('[data-campo="evento.cliente"]')).toHaveTextContent('Cliente: Ana');
    expect(evento.querySelector('[data-campo="foto.evento"]')).toBeInTheDocument();
    expect(mostrar(d, 'capa').querySelector('[data-campo="foto.capa"]')).toBeInTheDocument();
    const investimento = mostrar(d, 'investimento');
    expect(investimento.querySelector('[data-campo="investimento.porPessoa"]')).toHaveTextContent('R$ 150,00 por pessoa');
    expect(investimento.querySelector('[data-campo="investimento.convidados"]')).toHaveTextContent('(valor válido para 100 convidados)');
    expect(investimento.querySelector('[data-campo="investimento.formaPagamento"]')).toHaveTextContent('Pix');
    expect(investimento.querySelector('[data-campo="investimento.validade"]')).toHaveTextContent('Proposta válida por 10 dias');
    const sobre = mostrar(d, 'sobreNos');
    expect(sobre.querySelector('[data-campo="sobreNos.texto"]')).toHaveTextContent('Sobre o buffet');
    expect(sobre.querySelectorAll('[data-campo="sobreNos.condicoes"]')).toHaveLength(4);
  });

  it('usa as cores escolhidas no lugar das do modelo', () => {
    const folha = mostrar(dados({ cores: { destaque: '#112233' } }), 'capa').querySelector('.folha') as HTMLElement;
    expect(folha.style.getPropertyValue('--cor-destaque')).toBe('#112233');
    expect(folha.style.getPropertyValue('--cor-texto')).toBe('#2b2b2b');
  });
});

describe('Modelo 03 — cardápio', () => {
  it('o cardápio do original fica como no arquivo: o coquetel na 1ª página e três colunas em cada uma das outras duas', () => {
    const resumo = paginarCardapio(MOMENTOS_DO_MODELO_03, modelo03.manifesto.cardapio).map((pagina) => [
      pagina.leiaute,
      pagina.vagas.map((vaga) => (vaga.continuacao ? `${vaga.momento.titulo} (continuação)` : vaga.momento.titulo)),
    ]);
    expect(resumo).toEqual([
      ['destaque', ['Coquetel volante']],
      ['colunas', ['Ilha gastronômica', 'Jantar franco-americano', 'Sobremesa']],
      ['colunas', ['Lanche da madrugada', 'Saída', 'Bebidas']],
    ]);
    // A caixa "VEGGIE" do exemplo tem os quatro itens do original.
    expect(itensDaCaixaVeggie(MOMENTOS_DO_MODELO_03).itens.map((item) => item.nome)).toEqual(['Caponata', 'Mini quiche', 'Skordalia', 'Dolmadhes']);
  });

  it('a 1ª página: título em duas linhas (a primeira palavra e o resto)', () => {
    expect(linhasDoTituloDeDestaque('Coquetel volante')).toEqual(['Coquetel', 'volante']);
    expect(linhasDoTituloDeDestaque('Lanche da madrugada')).toEqual(['Lanche', 'da madrugada']);
    expect(linhasDoTituloDeDestaque('Bebidas')).toEqual(['Bebidas', '']);
    expect(linhasDoTituloDeDestaque('Jantar\nfranco-americano')).toEqual(['Jantar', 'franco-americano']);
    const d = dados({ momentos: [momento('m1', [['Frios', ['Canapé']]], { titulo: 'Coquetel volante' })] });
    expect(textos(mostrar(d, 'cardapio-1'), '[data-campo="momento.m1.titulo"]')).toEqual(['Coquetel', 'volante']);
  });

  it('a 1ª página: horário, descrição e frase de destaque antes da lista, nessa ordem, e a coluna começa mais alto', () => {
    const textosDoCoquetel = { horario: 'Das 18h às 19h20', descricao: 'Servido em bandejas.', chamada: 'O momento mais esperado da festa!' };
    const com = mostrar(dados({ momentos: [momento('m1', [['Frios', ['Canapé']]], textosDoCoquetel)] }), 'cardapio-1');
    const coluna = com.querySelector('.m03-lista-a') as HTMLElement;
    expect([...coluna.children].map((el) => el.getAttribute('data-campo') ?? el.tagName)).toEqual([
      'momento.m1.horario',
      'momento.m1.descricao',
      'momento.m1.chamada',
      'UL',
    ]);
    expect(textos(coluna, 'p')).toEqual([textosDoCoquetel.horario, textosDoCoquetel.descricao, textosDoCoquetel.chamada]);
    expect(coluna.querySelector('[data-campo="momento.m1.chamada"]')).toHaveClass('m03-chamada-a');
    const sem = mostrar(dados({ momentos: [momento('m1', [['Frios', ['Canapé']]], { horario: ' ', descricao: '', chamada: '' })] }), 'cardapio-1');
    const colunaSem = sem.querySelector('.m03-lista-a') as HTMLElement;
    expect([...colunaSem.children].map((el) => el.tagName)).toEqual(['UL']);
    expect(parseFloat(coluna.style.top)).toBeLessThan(parseFloat(colunaSem.style.top));
  });

  it('a 1ª página conta horário, descrição e frase de destaque linha a linha, com os 6,05 mm antes de cada um', () => {
    const base = momento('m1', [['Frios', ['Canapé']]]);
    const custo = (extras: Partial<MomentoNaProposta>) => LEIAUTE_DESTAQUE.ocupa.cabecalho({ ...base, ...extras }, false);
    // Horário de 2 linhas e descrição de 1 (Yanone 16 pt, entrelinha 7,67) e frase de 1 linha (Yanone 30 pt, 14,82).
    expect(custo({ horario: 'Das 19h30 às 21h\nCom 1 hora e meia de duração', descricao: 'Servido à mesa.', chamada: 'Café para finalizar' })).toBeCloseTo(
      3 * 6.05 + 2 * 7.67 + 7.67 + 14.82,
      5,
    );
    // Sem eles, a lista fica onde está no modelo: nove itens de uma linha cabem, como antes.
    const nove = momento('m1', [['Frios', Array.from({ length: 9 }, (_, i) => `Item ${i + 1}`)]]);
    expect(paginarCardapio([nove], modelo03.manifesto.cardapio)).toHaveLength(1);
    // A descrição pronta do coquetel volante (4 linhas na largura da lista) empurra o 9º item para a página seguinte.
    const coquetel =
      'O coquetel volante, servido em bandejas personalizadas pelos nossos atendentes, leva comodidade e sofisticação à festa, garantindo uma experiência gastronômica única, sem interromper a diversão de seus convidados.';
    const [primeira] = paginarCardapio([{ ...nove, descricao: coquetel }], modelo03.manifesto.cardapio);
    expect(primeira.vagas[0].momento.partes[0].itens).toHaveLength(8);
  });

  it('a 1ª página tem duas fotos, cada uma com a legenda opcional', () => {
    const d = dados({
      momentos: [momento('m1', [['Frios', ['Canapé']]], { fotos: [{ arquivo: 'a.png', legenda: '' }, { arquivo: '', legenda: 'Mini quiche' }] })],
    });
    const pagina = mostrar(d, 'cardapio-1');
    expect(pagina.querySelector('[data-campo="momento.m1.foto.0"] image')).toHaveAttribute('href', '/fotos/a.png');
    expect(pagina.querySelector('[data-campo="momento.m1.foto.1"]')).toBeInTheDocument();
    expect(pagina.querySelector('[data-campo="momento.m1.legenda.0"]')).toBeNull();
    expect(pagina.querySelector('[data-campo="momento.m1.legenda.1"]')).toHaveTextContent('Mini quiche');
  });

  it('a lista da 1ª página não tem títulos de parte; nas colunas, o momento com duas partes ou mais tem', () => {
    const d = dados({
      momentos: [
        momento('Coquetel', [['Frios', ['Canapé']], ['Quentes', ['Coxinha']]]),
        momento('Bebidas', [['Sem álcool', ['Suco']], ['Com álcool', ['Vinho']]], { observacao: 'Bebidas do cliente.' }),
        momento('Sobremesa', [['Doces', ['Brownie']]]),
      ],
    });
    const primeira = mostrar(d, 'cardapio-1');
    expect(textos(primeira, '.m03-lista-a li')).toEqual(['Canapé', 'Coxinha']);
    expect(primeira.querySelector('.m03-titulo-da-parte')).toBeNull();
    const colunas = mostrar(d, 'cardapio-2');
    expect(textos(colunas, '.m03-titulo-da-parte')).toEqual(['Sem álcool', 'Com álcool']);
    expect(textos(colunas, '.m03-observacao')).toEqual(['Bebidas do cliente.']);
    expect(colunas.querySelectorAll('.m03-marcador')).toHaveLength(3);
  });

  it('as colunas mostram foto, título e descrição de cada momento, da esquerda para a direita; as que sobram ficam vazias', () => {
    const d = dados({
      momentos: [momento('Coquetel', [['Frios', ['Canapé']]]), momento('Jantar', [['Massas', ['Nhoque']]], { descricao: 'Servido à mesa' })],
    });
    const pagina = mostrar(d, 'cardapio-2');
    expect(pagina.querySelector('[data-campo="momento.Jantar.titulo"]')).toHaveTextContent('Jantar');
    expect(pagina.querySelector('[data-campo="momento.Jantar.descricao"]')).toHaveTextContent('Servido à mesa');
    expect(pagina.querySelector('[data-campo="momento.Jantar.foto.0"]')).toBeInTheDocument();
    expect(pagina.querySelectorAll('.m03-coluna')).toHaveLength(1);
  });

  it('nas colunas, o horário fica logo abaixo do título e a frase de destaque antes da lista; vazios não aparecem', () => {
    const d = dados({
      momentos: [
        momento('Coquetel', [['Frios', ['Canapé']]]),
        momento('Jantar', [['Massas', ['Nhoque']]], { horario: 'Das 19h30 às 21h', descricao: 'Servido à mesa', chamada: 'O momento mais esperado da festa!' }),
        momento('Sobremesa', [['Doces', ['Brownie']]], { horario: '', chamada: ' ' }),
      ],
    });
    const pagina = mostrar(d, 'cardapio-2');
    const [jantar, sobremesa] = [...pagina.querySelectorAll('.m03-coluna')];
    expect([...jantar.children].map((el) => el.getAttribute('data-campo') ?? el.className)).toEqual([
      'momento.Jantar.horario',
      'momento.Jantar.descricao',
      'momento.Jantar.chamada',
      'm03-lista',
    ]);
    expect(jantar.querySelector('.m03-horario')).toHaveTextContent('Das 19h30 às 21h');
    expect(jantar.querySelector('.m03-chamada')).toHaveTextContent('O momento mais esperado da festa!');
    expect([...sobremesa.children].map((el) => el.className)).toEqual(['m03-lista']);
  });

  it('nas colunas, um horário de uma linha não mexe na coluna; as linhas a mais e a frase de destaque contam', () => {
    const base = momento('Jantar', [['Massas', ['Nhoque']]], { descricao: 'Servido à mesa' });
    const custo = (extras: Partial<MomentoNaProposta> = {}) => LEIAUTE_COLUNAS.ocupa.cabecalho({ ...base, ...extras }, false);
    expect(custo({ horario: 'Das 19h30 às 21h' })).toBeCloseTo(custo(), 5);
    expect(custo({ horario: 'Das 19h30 às 21h\nCom 1 hora e meia de duração' })).toBeCloseTo(custo() + 7.67, 5);
    // Depois da descrição, uma linha em branco (7,67) e a frase (Yanone 23 pt, 11,11 mm por linha).
    expect(custo({ chamada: 'O momento mais esperado da festa!' })).toBeCloseTo(custo() + 7.67 + 11.11, 5);
    // Sem descrição, a frase é a 1ª peça e dela à lista vai o espaço da descrição à lista (14,69).
    expect(custo({ descricao: '', chamada: 'Café para finalizar' })).toBeCloseTo(custo({ descricao: '' }) + 11.11 + 14.69, 5);
    // O jantar do original enche a coluna: com a frase de destaque, a última parte vai para a coluna seguinte.
    const jantar = MOMENTOS_DO_MODELO_03.find((m) => m.id === 'jantar') as MomentoNaProposta;
    expect(paginarCardapio([{ ...jantar, chamada: 'O momento mais esperado da festa!' }], [LEIAUTE_COLUNAS])[0].vagas).toHaveLength(2);
  });

  it('a continuação de um momento não repete horário, descrição nem frase de destaque', () => {
    const doze = Array.from({ length: 12 }, (_, i) => `Item ${i + 1}`);
    const d = dados({ momentos: [momento('Coquetel', [['Frios', doze]], { horario: 'Das 18h às 19h20', descricao: 'Servido em bandejas.', chamada: 'Boas-vindas' })] });
    const primeira = mostrar(d, 'cardapio-1');
    expect(primeira.querySelector('[data-campo="momento.Coquetel.horario"]')).toBeInTheDocument();
    const continuacao = mostrar(d, 'cardapio-2');
    for (const nome of ['horario', 'descricao', 'chamada']) expect(continuacao.querySelector(`[data-campo="momento.Coquetel.${nome}"]`)).toBeNull();
  });

  it('a caixa "VEGGIE" lista os itens veggie de todos os momentos, em ordem, com a legenda dos quatro selos', () => {
    const d = dados({
      momentos: [
        momento('Coquetel', [['Frios', ['Canapé', 'Caponata']]]),
        comSelo(momento('Jantar', [['Entradas', ['Salada', 'Skordalia']]]), 'veggie', ['Skordalia', 'Salada']),
        comSelo(momento('Ilha', [['Pães', ['Focaccia']]]), 'semGluten', ['Focaccia']),
      ],
    });
    d.momentos[0] = comSelo(d.momentos[0], 'veggie', ['Caponata']);
    const pagina = mostrar(d, 'cardapio-1');
    expect(within(pagina).getByText('VEGGIE')).toBeInTheDocument();
    expect(textos(pagina, '.m03-veggie-itens li')).toEqual(['Caponata', 'Salada', 'Skordalia']);
    for (const nome of ['Veggie', 'Sem glúten', 'Zero lactose', 'Favorito']) expect(within(pagina).getByText(nome)).toBeInTheDocument();
    // A folha depois de cada item da caixa, os 4 ícones da legenda e o selo do Caponata na lista do coquetel.
    expect(within(pagina).getAllByRole('img', { name: 'Veggie' })).toHaveLength(3 + 1 + 1);
  });

  it('sem itens veggie, a caixa "VEGGIE" mostra só a legenda', () => {
    const pagina = mostrar(dados(), 'cardapio-1');
    expect(within(pagina).queryByText('VEGGIE')).toBeNull();
    expect(pagina.querySelector('.m03-veggie-itens')).toBeNull();
    for (const nome of ['Veggie', 'Sem glúten', 'Zero lactose', 'Favorito']) expect(within(pagina).getByText(nome)).toBeInTheDocument();
  });

  it('a caixa "VEGGIE" mostra só os itens que cabem (cinco de uma linha)', () => {
    const nomes = ['Caponata', 'Mini quiche', 'Skordalia', 'Dolmadhes', 'Homus', 'Tabule', 'Falafel'];
    const m = comSelo(momento('Coquetel', [['Frios', nomes]]), 'veggie', nomes);
    expect(itensDaCaixaVeggie([m])).toEqual({ itens: m.partes[0].itens.slice(0, 5), fora: m.partes[0].itens.slice(5) });
    expect(textos(mostrar(dados({ momentos: [m] }), 'cardapio-1'), '.m03-veggie-itens li')).toEqual(nomes.slice(0, 5));
  });

  it('avisa no passo 6 quais itens veggie não cabem na caixa', () => {
    const nomes = ['Caponata', 'Mini quiche', 'Skordalia', 'Dolmadhes', 'Homus', 'Tabule', 'Falafel'];
    const m = comSelo(momento('Coquetel', [['Frios', nomes]]), 'veggie', nomes);
    expect(modelo03.avisos?.(dados({ momentos: [m] }))).toEqual(['A caixa VEGGIE do Modelo 04 mostra 5 itens: Tabule, Falafel ficam de fora.']);
    const cinco = comSelo(momento('Coquetel', [['Frios', nomes.slice(0, 5)]]), 'veggie', nomes.slice(0, 5));
    expect(modelo03.avisos?.(dados({ momentos: [cinco] }))).toEqual([]);
  });

  it('a lista da 1ª página comporta 9 itens de uma linha; o resto continua na 1ª coluna da página seguinte, com a foto do título (brief de 02/10/2026)', () => {
    const nove = Array.from({ length: 9 }, (_, i) => `Item ${i + 1}`);
    expect(paginarCardapio([momento('Coquetel', [['Frios', nove]])], [LEIAUTE_DESTAQUE, LEIAUTE_COLUNAS])).toHaveLength(1);
    const doze = Array.from({ length: 12 }, (_, i) => `Item ${i + 1}`);
    const d = dados({ momentos: [momento('Coquetel', [['Frios', doze]], { fotos: [{ arquivo: 'a.png', legenda: '' }] })] });
    expect(textos(mostrar(d, 'cardapio-1'), '.m03-lista-a li')).toEqual(doze.slice(0, 9));
    const continuacao = mostrar(d, 'cardapio-2');
    expect(continuacao.querySelector('[data-campo="momento.Coquetel.titulo"]')).toHaveTextContent('Coquetel');
    // A coluna da continuação mostra a foto enviada do momento inteiro (a 1ª), no mesmo campo da 1ª página
    expect(continuacao.querySelector('[data-campo="momento.Coquetel.foto.0"] image')).toHaveAttribute('href', '/fotos/a.png');
    expect(continuacao.querySelector('[aria-label="Foto de Coquetel"]')).toHaveAttribute('data-campo', 'momento.Coquetel.foto.0');
    expect(textos(continuacao, '.m03-item')).toEqual(doze.slice(9));
  });

  it('o jantar do original (3 partes, descrição de 3 linhas) cabe numa coluna, como no arquivo da Regra 3', () => {
    const jantar = MOMENTOS_DO_MODELO_03.find((m) => m.id === 'jantar') as MomentoNaProposta;
    expect(paginarCardapio([jantar], [LEIAUTE_COLUNAS])).toEqual([{ leiaute: 'colunas', vagas: [expect.objectContaining({ continuacao: false })] }]);
    const dobrado = { ...jantar, partes: [...jantar.partes, ...jantar.partes.map((p) => ({ ...p, id: `${p.id}-2` }))] };
    expect(paginarCardapio([dobrado], [LEIAUTE_COLUNAS])[0].vagas).toHaveLength(2);
  });

  it('mostra os selos e a descrição do item embaixo do nome, na 1ª página e nas colunas', () => {
    const d = dados({
      momentos: [
        momento('Coquetel', [['Frios', ['Canapé']]]),
        momento('Jantar', [['Massas', ['Nhoque']]]),
      ],
    });
    for (const m of d.momentos) {
      m.partes[0].itens[0].selos = ['semGluten', 'favorito'];
      m.partes[0].itens[0].descricao = 'Com molho da casa';
    }
    for (const chave of ['cardapio-1', 'cardapio-2']) {
      const pagina = mostrar(d, chave);
      const item = pagina.querySelector(`[data-campo="item.${chave === 'cardapio-1' ? 'Coquetel' : 'Jantar'}-0-0"]`) as HTMLElement;
      expect(within(item).getByRole('img', { name: 'Sem glúten' })).toBeInTheDocument();
      expect(within(item).getByRole('img', { name: 'Favorito' })).toBeInTheDocument();
      expect(within(item).getByText('Com molho da casa')).toBeInTheDocument();
    }
  });
});

describe('Modelo 03 — fotos do próprio modelo', () => {
  const foto = (pagina: HTMLElement, rotulo: string) => pagina.querySelector(`[aria-label="${rotulo}"] image`)?.getAttribute('href');
  const lista = (titulo: string) => momento(titulo, [['Itens', ['Um item']]]);

  it('a capa e O evento mostram a foto do modelo sem a foto enviada; a enviada entra no lugar', () => {
    const d = dados();
    expect(foto(mostrar(d, 'capa'), 'Foto da capa')).toBe(FOTOS_DO_MODELO_03.espacos.capa);
    expect(foto(mostrar(d, 'evento'), 'Foto de O evento')).toBe(FOTOS_DO_MODELO_03.espacos.evento);
    expect(foto(mostrar(dados({ fotos: { evento: 'salao.jpg' } }), 'evento'), 'Foto de O evento')).toBe('/fotos/salao.jpg');
  });

  it('o 1º título ganha as duas fotos do Coquetel volante; as colunas, a foto pelo nome e, para os outros, pela ordem', () => {
    const d = dados({ momentos: [lista('Coquetel volante'), lista('Jantar'), lista('Doces'), lista('Entradas')] });
    const padroes = modelo03.fotosDoModelo?.(d) ?? {};
    const de = (pagina: string) => FOTOS_DO_MODELO_03.cardapio.find((f) => f.pagina === pagina)?.foto;
    expect(padroes['momento.Coquetel volante.foto.0']).toBe(de('Coquetel volante'));
    expect(padroes['momento.Coquetel volante.foto.1']).toBe(FOTOS_DO_MODELO_03.segundaDoDestaque);
    expect(padroes['momento.Jantar.foto.0']).toBe(de('Jantar franco-americano'));
    expect(padroes['momento.Doces.foto.0']).toBe(de('Sobremesa'));
    // "Entradas" não tem nome parecido: a primeira foto que sobrou (a da Ilha gastronômica)
    expect(padroes['momento.Entradas.foto.0']).toBe(de('Ilha gastronômica'));
    const destaque = mostrar(d, 'cardapio-1');
    expect(foto(destaque, 'Foto 1 de Coquetel volante')).toBe(de('Coquetel volante'));
    expect(foto(destaque, 'Foto 2 de Coquetel volante')).toBe(FOTOS_DO_MODELO_03.segundaDoDestaque);
    const colunas = mostrar(d, 'cardapio-2');
    expect(foto(colunas, 'Foto de Jantar')).toBe(de('Jantar franco-americano'));
    expect(foto(colunas, 'Foto de Doces')).toBe(de('Sobremesa'));
    expect(foto(colunas, 'Foto de Entradas')).toBe(de('Ilha gastronômica'));
    expect(colunas.querySelector('.camera-da-foto')).toBeNull();
  });

  it('a 2ª foto da página de destaque entra sempre no 1º título, seja ele qual for; a 1ª vem pelo nome ou pela ordem', () => {
    const de = (pagina: string) => FOTOS_DO_MODELO_03.cardapio.find((f) => f.pagina === pagina)?.foto;
    const d = dados({ momentos: [lista('Jantar'), lista('Doces')] });
    const padroes = modelo03.fotosDoModelo?.(d) ?? {};
    expect(padroes['momento.Jantar.foto.0']).toBe(de('Jantar franco-americano'));
    expect(padroes['momento.Jantar.foto.1']).toBe(FOTOS_DO_MODELO_03.segundaDoDestaque);
    expect(padroes).not.toHaveProperty('momento.Doces.foto.1');
    const destaque = mostrar(d, 'cardapio-1');
    expect(foto(destaque, 'Foto 1 de Jantar')).toBe(de('Jantar franco-americano'));
    expect(foto(destaque, 'Foto 2 de Jantar')).toBe(FOTOS_DO_MODELO_03.segundaDoDestaque);
    expect(destaque.querySelector('.camera-da-foto')).toBeNull();
    // Um 1º título sem nome parecido: a 1ª foto pela ordem (Coquetel volante) e a 2ª do destaque
    const semNome = modelo03.fotosDoModelo?.(dados({ momentos: [lista('Entradas')] })) ?? {};
    expect(semNome['momento.Entradas.foto.0']).toBe(de('Coquetel volante'));
    expect(semNome['momento.Entradas.foto.1']).toBe(FOTOS_DO_MODELO_03.segundaDoDestaque);
    // Sem momentos, não há a 2ª foto de ninguém
    expect(Object.keys(modelo03.fotosDoModelo?.(dados({ momentos: [] })) ?? {})).toEqual(['foto.capa', 'foto.evento']);
    // A foto enviada de um título nunca entra em outro: a 2ª do Coquetel enviada fica só na página dele
    const enviada = dados({ momentos: [momento('Coquetel', [['Frios', ['Canapé']]], { fotos: [{ arquivo: 'c1.jpg', legenda: '' }, { arquivo: 'c2.jpg', legenda: '' }] }), lista('Jantar')] });
    expect(foto(mostrar(enviada, 'cardapio-1'), 'Foto 2 de Coquetel')).toBe('/fotos/c2.jpg');
    const colunas = mostrar(enviada, 'cardapio-2');
    expect(foto(colunas, 'Foto de Jantar')).toBe(de('Jantar franco-americano'));
    expect([...colunas.querySelectorAll('image')].map((img) => img.getAttribute('href'))).not.toContain('/fotos/c2.jpg');
  });

  it('a continuação de um título nas colunas repete a foto dele (a do modelo, pelo nome ou pela ordem), no mesmo campo', () => {
    const de = (pagina: string) => FOTOS_DO_MODELO_03.cardapio.find((f) => f.pagina === pagina)?.foto;
    const doze = Array.from({ length: 12 }, (_, i) => `Item ${i + 1}`);
    const d = dados({ momentos: [momento('Coquetel volante', [['Frios', doze]])] });
    expect(paginarCardapio(d.momentos, [LEIAUTE_DESTAQUE, LEIAUTE_COLUNAS]).map((p) => p.vagas.map((v) => v.continuacao))).toEqual([[false], [true]]);
    const continuacao = mostrar(d, 'cardapio-2');
    expect(foto(continuacao, 'Foto de Coquetel volante')).toBe(de('Coquetel volante'));
    expect(continuacao.querySelector('[aria-label="Foto de Coquetel volante"]')).toHaveAttribute('data-campo', 'momento.Coquetel volante.foto.0');
    // Um título sem nome parecido fica com a foto pela ordem (Coquetel volante) nas duas páginas
    const semNome = dados({ momentos: [momento('Entradas', [['Frios', doze]])] });
    expect(foto(mostrar(semNome, 'cardapio-1'), 'Foto 1 de Entradas')).toBe(de('Coquetel volante'));
    const outraContinuacao = mostrar(semNome, 'cardapio-2');
    expect(foto(outraContinuacao, 'Foto de Entradas')).toBe(de('Coquetel volante'));
    expect(outraContinuacao.querySelector('[aria-label="Foto de Entradas"]')).toHaveAttribute('data-campo', 'momento.Entradas.foto.0');
  });

  it('todas as fotos ficam guardadas no modelo, mesmo com um cardápio de um título só', () => {
    const d = dados({ momentos: [lista('Saída')] });
    expect(modelo03.fotosDoModelo?.(d)['momento.Saída.foto.0']).toBe(FOTOS_DO_MODELO_03.cardapio.find((f) => f.pagina === 'Saída')?.foto);
    expect(FOTOS_DO_MODELO_03.cardapio).toHaveLength(7);
    expect(new Set([...FOTOS_DO_MODELO_03.cardapio.map((f) => f.foto), FOTOS_DO_MODELO_03.segundaDoDestaque, FOTOS_DO_MODELO_03.espacos.capa, FOTOS_DO_MODELO_03.espacos.evento]).size).toBe(10);
  });

  it('investimento: sem forma de pagamento, nem o rótulo aparece (16/10/2026)', () => {
    const sem = mostrar(dados({ investimento: { ...dados().investimento, formaPagamento: '' } }), 'investimento');
    expect(sem.textContent).not.toMatch(/Forma de pagamento/);
    const com = mostrar(dados({ investimento: { ...dados().investimento, formaPagamento: '30% no contrato' } }), 'investimento');
    expect(com.textContent).toMatch(/Forma de pagamento/);
  });
});

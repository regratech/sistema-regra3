import { render, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { DadosProposta, MomentoNaProposta } from '@/proposta/nucleo/dados';
import { FolhaDaPagina } from '@/proposta/modelos/comum/previa';
import { partesDaFrase } from '@/proposta/modelos/modelo-carta/capa';
import { CAPACIDADE, DEPOIS, LINHA, VAZIO, VAZIO_14, blocosDoFluxo } from '@/proposta/modelos/modelo-carta/fluxo';
import { modeloCarta } from '@/proposta/modelos/modelo-carta/index';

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

const TEXTOS_DO_WORD = {
  'rodape.frase': 'O nosso objetivo é tornar o que já é bom ainda melhor!',
  'investimento.complemento': '+ 15% de encargos fiscais',
  'observacoes.abertura': 'Listamos importantes informações para a contratação e execução do seu evento.',
  'fechamento.texto': 'Qualquer dúvida, estou à disposição.\nAtenciosamente,',
};

function dados(mudar: Partial<DadosProposta> = {}): DadosProposta {
  return {
    buffet: { nome: 'Chez Isabella', logo: null, instagram: '@chez', telefone: '(11) 1234-5678' },
    capa: { frase: 'Muito mais do que comida, são sonhos em pequenos pedaços', foto: null },
    historia: null,
    saudacao: 'Olá, Rodolpho! Agradecemos a oportunidade.',
    evento: {
      cliente: 'Rodolpho França',
      telefone: '(11) 99999-0000',
      email: 'rodolpho@exemplo.com',
      tipoEvento: 'Casamento',
      data: '22 de dezembro de 2026',
      horarioFim: '',
      horario: '',
      local: 'Espaço Jardim',
      tipoRecepcao: '',
      cerimonial: '',
      cidade: 'São Paulo',
      convidados: '120',
      linhaData: 'São Paulo, 22 de setembro de 2026',
    },
    momentos: [
      momento('Coquetel volante', [['Itens frios', ['Stick caprese', 'Carpaccio com molho de alcaparras']]], {
        horario: 'servido das 18h às 19h20',
        chamada: 'Servido em bandejas personalizadas pelos nossos atendentes',
      }),
      momento('Jantar franco americano', [
        ['Entradas', ['Salada caprese']],
        ['Massa', ['Sorrentini de ricota']],
      ]),
    ],
    investimento: {
      porPessoa: 'R$ 150,00',
      total: 'R$ 18.000,00',
      encargosPct: 15,
      convidados: '120',
      formaPagamento: 'A combinar',
      validade: 'Proposta válida por 10 dias a contar da data de envio.',
    },
    adicionais: {
      abertura: 'Eleve a sua festa.',
      itens: [{ id: 'ilha', titulo: 'Ilha gastronômica', descricao: '', foto: null, porPessoa: 'R$ 30,00' }],
    },
    sobreNos: { texto: 'Sobre o buffet', condicoes: ['Condição 1', 'Condição 2'] },
    textos: TEXTOS_DO_WORD,
    fotos: {},
    cores: {},
    ...mudar,
  };
}

const paginas = (d: DadosProposta) => modeloCarta.paginas(d, apoio);

/** Os parágrafos do fluxo, de todas as páginas depois da capa, na ordem. */
function textosDoFluxo(d: DadosProposta): string[] {
  return paginas(d)
    .slice(1)
    .flatMap((pagina) => [...render(<FolhaDaPagina modelo={modeloCarta} dados={d} pagina={pagina} />).container.querySelectorAll('.mc-fluxo p')])
    .map((p) => p.textContent ?? '');
}

function mostrar(d: DadosProposta, chave: string) {
  const pagina = paginas(d).find((p) => p.chave === chave);
  if (!pagina) throw new Error(`sem a página ${chave}`);
  return render(<FolhaDaPagina modelo={modeloCarta} dados={d} pagina={pagina} />).container;
}

describe('Modelo 01 (carta) — capa', () => {
  it('divide a frase na primeira vírgula: itálico antes, maiúsculas depois; sem vírgula, tudo em itálico', () => {
    expect(partesDaFrase('Muito mais do que comida, são sonhos em pequenos pedaços')).toEqual({ italico: 'Muito mais do que comida', maiusculas: 'são sonhos em pequenos pedaços' });
    expect(partesDaFrase('Sabores que ficam')).toEqual({ italico: 'Sabores que ficam', maiusculas: '' });
    expect(partesDaFrase('')).toEqual({ italico: '', maiusculas: '' });
  });

  it('mostra a foto, o painel, o logo, as duas partes da frase e o nome do buffet', () => {
    const capa = mostrar(dados({ buffet: { nome: 'Chez Isabella', logo: 'logo.png', instagram: '', telefone: '' } }), 'capa');
    expect(capa.querySelector('[data-campo="foto.capa"]')).not.toBeNull();
    expect(capa.querySelector('.mc-capa-painel .mc-capa-borda')).not.toBeNull();
    expect(capa.querySelector('img.mc-capa-logo')).toHaveAttribute('src', '/fotos/logo.png');
    const partes = [...capa.querySelectorAll('[data-campo="capa.frase"]')].map((parte) => parte.textContent);
    expect(partes).toEqual(['Muito mais do que comida', 'são sonhos em pequenos pedaços']);
    expect(capa.querySelector('[data-campo="buffet.nome"]')).toHaveTextContent('Chez Isabella');
  });
});

describe('Modelo 01 (carta) — o fluxo da carta', () => {
  it('a capa e as páginas do fluxo, com o logo no cabeçalho e a frase do rodapé em cada uma', () => {
    const d = dados({ buffet: { nome: 'Chez Isabella', logo: 'logo.png', instagram: '', telefone: '' } });
    const lista = paginas(d);
    expect(lista.map((pagina) => [pagina.titulo, pagina.tipo]).slice(0, 2)).toEqual([
      ['Capa', 'capa'],
      ['Página 2', 'evento'],
    ]);
    for (const umaPagina of lista.slice(1)) {
      const pagina = render(<FolhaDaPagina modelo={modeloCarta} dados={d} pagina={umaPagina} />).container;
      expect(pagina.querySelector('img[alt="Logo"]')).toHaveAttribute('src', '/fotos/logo.png');
      expect(pagina.querySelector('[data-campo="rodape.frase"]')).toHaveTextContent('O nosso objetivo é tornar o que já é bom ainda melhor!');
    }
  });

  it('a carta: data, cliente, contatos, evento, saudação entre aspas e o cardápio com momentos, partes e itens', () => {
    const pagina = mostrar(dados(), 'pagina-2');
    const textos = textosDoFluxo(dados());
    expect(textos.slice(0, 8)).toEqual([
      'São Paulo, 22 de setembro de 2026',
      'Rodolpho França',
      'Telefone: (11) 99999-0000',
      'E-mail: rodolpho@exemplo.com',
      'Tipo de evento: Casamento',
      'Data: 22 de dezembro de 2026',
      'Convidados: 120',
      'Local: Espaço Jardim',
    ]);
    // Vazio não aparece, e o horário vai junto da data (16/10/2026).
    const enxuto = textosDoFluxo(dados({ evento: { ...dados().evento, telefone: '', email: '', tipoEvento: '', local: '', cidade: '', horario: '19:30', horarioFim: '23:00' } }));
    expect(enxuto.slice(0, 4)).toEqual(['São Paulo, 22 de setembro de 2026', 'Rodolpho França', 'Data: 22 de dezembro de 2026, das 19:30 às 23:00', 'Convidados: 120']);
    expect(textos).toContain('“Olá, Rodolpho! Agradecemos a oportunidade.”');
    expect(textos).toContain('Cardápio');
    expect(textos).toContain('Coquetel volante – servido das 18h às 19h20');
    expect(textos).toContain('Servido em bandejas personalizadas pelos nossos atendentes');
    expect(textos).toContain('Itens frios');
    expect(textos).toContain('Stick caprese');
    expect(textos).toContain('Jantar franco americano');
    expect(textos).toContain('Sorrentini de ricota');
    // Cores e estilos do Word
    expect(pagina.querySelector('.mc-22.mc-titulo')).toHaveTextContent('Cardápio');
    expect(pagina.querySelector('.mc-14.mc-momento')).toHaveTextContent('Coquetel volante – servido das 18h às 19h20');
    expect([...pagina.querySelectorAll('.mc-negrito.mc-cinza')].map((p) => p.textContent)).toContain('Itens frios');
    expect(pagina.querySelector('[data-campo="evento.cliente"]')).toHaveClass('mc-negrito');
  });

  it('investimento, adicionais, forma de pagamento, observações (com as condições e a validade) e o fechamento', () => {
    const textos = textosDoFluxo(dados());
    expect(textos).toContain('Investimento:');
    expect(textos).toContain('R$ 150,00 por pessoa I R$ 18.000,00 + 15% de encargos fiscais');
    expect(textos).toContain('(valor válido para 120 convidados)');
    expect(textos).toContain('Adicionais:');
    expect(textos).toContain('Ilha gastronômica - R$ 30,00 por pessoa');
    expect(textos).toContain('Forma de pagamento:');
    expect(textos).toContain('A combinar');
    expect(textos).toContain('Observações e informações:');
    expect(textos).toContain('Listamos importantes informações para a contratação e execução do seu evento.');
    expect(textos).toContain('Condição 1');
    expect(textos).toContain('Proposta válida por 10 dias a contar da data de envio.');
    expect(textos.slice(-2)).toEqual(['Qualquer dúvida, estou à disposição.\nAtenciosamente,', 'Chez Isabella']);
    const ultima = paginas(dados()).slice(-1)[0];
    expect(render(<FolhaDaPagina modelo={modeloCarta} dados={dados()} pagina={ultima} />).container.querySelector('[data-campo="fechamento.texto"]')).toHaveClass('mc-direita');
    // O texto de "Sobre nós" (o parágrafo) não entra, como no Word
    expect(textos).not.toContain('Sobre o buffet');
  });

  it('sem saudação, sem adicionais e sem os textos do Word, os blocos somem; sem convidados, a linha do valor válido some', () => {
    const d = dados({
      saudacao: null,
      adicionais: null,
      textos: {},
      investimento: { porPessoa: 'R$ 150,00', total: 'R$ 18.000,00', encargosPct: 0, convidados: '', formaPagamento: 'Pix', validade: '' },
    });
    const textos = textosDoFluxo(d);
    expect(textos.some((texto) => texto?.startsWith('“'))).toBe(false);
    expect(textos).not.toContain('Adicionais:');
    expect(textos).toContain('R$ 150,00 por pessoa I R$ 18.000,00');
    expect(textos.some((texto) => texto?.startsWith('(valor válido'))).toBe(false);
    expect(textos).not.toContain('Listamos importantes informações para a contratação e execução do seu evento.');
    for (const umaPagina of paginas(d).slice(1)) {
      expect(render(<FolhaDaPagina modelo={modeloCarta} dados={d} pagina={umaPagina} />).container.querySelector('[data-campo="rodape.frase"]')).toBeNull();
    }
    expect(textos.slice(-1)).toEqual(['Chez Isabella']);
  });

  it('páginas ativas e desativadas: a capa sai quando desativada e volta quando ativada; a saudação e os adicionais são blocos que somem; as folhas do fluxo ficam', () => {
    expect(modeloCarta.manifesto.opcionais).toEqual(['capa', 'saudacao', 'adicionais']);
    // Nenhum modelo traz mais adicionais de exemplo (decisão da dona de 06/10/2026)
    expect(modeloCarta.manifesto).not.toHaveProperty('adicionaisDeExemplo');
    const todas = paginas(dados()).map((p) => p.chave);
    expect(todas[0]).toBe('capa');
    expect(paginas(dados({ desligadas: ['capa'] })).map((p) => p.chave)).toEqual(todas.slice(1));
    expect(paginas(dados({ desligadas: [] })).map((p) => p.chave)).toEqual(todas);

    // Como a proposta chega ao modelo: a saudação e os adicionais desativados vêm sem os dados deles, e o bloco some
    const semOsDois = dados({ saudacao: null, adicionais: null, desligadas: ['saudacao', 'adicionais'] });
    const textos = textosDoFluxo(semOsDois);
    expect(textos.some((texto) => texto.startsWith('“'))).toBe(false);
    expect(textos).not.toContain('Adicionais:');
    expect(paginas(semOsDois)[0].chave).toBe('capa');
    expect(textosDoFluxo(dados())).toContain('Adicionais:');

    // A carta corre num texto só: as folhas do fluxo têm vários tipos e não saem inteiras
    const d = dados({ desligadas: ['evento', 'cardapio', 'investimento', 'sobreNos', 'adicionais', 'saudacao'] });
    expect(paginas(d).map((p) => p.chave)).toEqual(todas);
  });

  it('a faixa com as fotos de O evento só aparece com foto enviada, dividindo a faixa por igual', () => {
    expect(mostrar(dados(), 'pagina-2').querySelector('.mc-fotos')).toBeNull();
    const pagina = mostrar(dados({ fotos: { evento1: 'a.jpg', evento3: 'c.jpg' } }), 'pagina-2');
    const fotos = within(pagina.querySelector('.mc-fotos') as HTMLElement).getAllByRole('img');
    expect(fotos.map((foto) => foto.getAttribute('aria-label'))).toEqual(['Foto 1 de O evento', 'Foto 2 de O evento']);
    expect(fotos[0]).toHaveAttribute('width', `${173.8 / 2}mm`);
  });

  it('quando o cardápio não cabe, o fluxo segue em outras páginas, e nenhum título (momento, parte, "Cardápio") fica no fim da página', () => {
    const muitos = Array.from({ length: 60 }, (_, i) => `Item ${i + 1}`);
    // Vários tamanhos de coquetel: em alguns, o título do jantar cairia no pé da página
    for (let canapes = 1; canapes <= 12; canapes++) {
      const d = dados({
        momentos: [
          momento('Coquetel', [['Frios', muitos.slice(0, canapes)]]),
          momento('Jantar', [['Entradas', muitos.slice(0, 25)], ['Principais', muitos.slice(25)]], { horario: 'das 19h30 às 21h' }),
        ],
      });
      const lista = paginas(d);
      expect(lista.length).toBeGreaterThan(2);
      expect(lista[2].tipos).toContain('cardapio');
      for (const pagina of lista.slice(1)) {
        const p = [...render(<FolhaDaPagina modelo={modeloCarta} dados={d} pagina={pagina} />).container.querySelectorAll('.mc-fluxo p')];
        const ultimo = p[p.length - 1];
        const classes = ultimo?.className ?? '';
        const titulo = classes.includes('mc-momento') || classes.includes('mc-22') || classes.includes('mc-14') || (classes.includes('mc-cinza') && classes.includes('mc-negrito'));
        expect(titulo, `coquetel com ${canapes}: "${ultimo?.textContent}" no fim da página`).toBe(false);
      }
    }
  });

  it('cada página do fluxo diz todos os tipos que tem: o selo "Página N" das seções acerta a página', () => {
    const muitos = Array.from({ length: 40 }, (_, i) => `Item ${i + 1}`);
    const lista = paginas(dados({ momentos: [momento('Jantar', [['Entradas', muitos]])] }));
    expect(lista[1].tipos).toEqual(['evento', 'saudacao', 'cardapio']);
    const ultima = lista[lista.length - 1];
    expect(ultima.tipos).toContain('sobreNos');
    expect(lista.slice(1).flatMap((pagina) => pagina.tipos ?? [])).toEqual(expect.arrayContaining(['investimento', 'adicionais', 'sobreNos']));
  });

  it('a linha do investimento aceita texto escrito pela equipe no lugar do valor', () => {
    const d = dados({ investimento: { porPessoa: 'Sob consulta', total: '18.000,00', encargosPct: 0, convidados: '120', formaPagamento: 'Pix', validade: '' }, textos: {} });
    expect(textosDoFluxo(d)).toContain('Sob consulta por pessoa I R$ 18.000,00');
  });

  it('a foto de fundo do cardápio fica só na página em que o "Cardápio" começa', () => {
    const muitos = Array.from({ length: 60 }, (_, i) => `Item ${i + 1}`);
    const d = dados({ fotos: { fundoCardapio: 'fundo.png' }, momentos: [momento('Jantar', [['Entradas', muitos]])] });
    const lista = paginas(d);
    const comFundo = lista.filter((pagina) => render(<FolhaDaPagina modelo={modeloCarta} dados={d} pagina={pagina} />).container.querySelector('.mc-marca-dagua') !== null);
    expect(comFundo.map((pagina) => pagina.chave)).toEqual(['pagina-2']);
  });

  it('as alturas dos blocos seguem as medidas do Word', () => {
    const blocos = blocosDoFluxo(dados(), apoio);
    const altura = (chave: string) => blocos.find((bloco) => bloco.conteudo.chave === chave)?.altura;
    expect(altura('evento.cliente')).toBeCloseTo(LINHA + DEPOIS, 5);
    expect(altura('cardapio.titulo')).toBeCloseTo(9.48 + DEPOIS, 5);
    expect(altura('momento.Coquetel volante.vazio')).toBe(VAZIO_14);
    expect(altura('momento.Coquetel volante.Coquetel volante-0.vazio')).toBe(VAZIO);
    expect(CAPACIDADE).toBeCloseTo(282 - 61 + DEPOIS, 5);
    // Títulos grudam no que vem depois
    expect(blocos.find((bloco) => bloco.conteudo.chave === 'cardapio.titulo')?.juntoComProximo).toBe(true);
    expect(blocos.find((bloco) => bloco.conteudo.chave === 'investimento.titulo')?.juntoComProximo).toBe(true);
  });
});

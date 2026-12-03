import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ALMOCO_TIPO_2, cardapioDeTeste } from '@/cardapios/testes/catalogo-gravado';
import { abrirApp, prepararApi } from '../testes-apoio/telas-apoio';
import { ADICIONAIS_DAS_PLANILHAS } from '@/cardapios/nucleo/adicionais';
import { BUFFET_PADRAO } from '@/cardapios/nucleo/buffet';
import { copiarParaCliente } from '@/cardapios/nucleo/copia-para-cliente';
import { PERFIL_DO_BUFFET_VAZIO } from '@/cardapios/nucleo/meu-buffet';
import type { Cardapio } from '@/cardapios/nucleo/modelo';
import { dataPorExtenso } from '@/cardapios/nucleo/proposta/dados';
import { hojeNoComputador } from '../proposta/proposta';
import { caminhos } from '../caminhos'; // MUDANÇA NO REGRA+

/** Um cardápio pronto (almoço com uma salada e o modelo escolhido) e a proposta de um cliente feita dele. */
const pronto = () =>
  cardapioDeTeste(
    [...ALMOCO_TIPO_2, { tipo: 'adicionarItem', secaoId: 'id-1', produtoId: 'aj-141' }, { tipo: 'escolherTemplate', templateId: 'modelo-01', buffet: BUFFET_PADRAO }],
    { id: 'festa', nome: 'Festa de 15 anos' },
  );
const PAELLA = ADICIONAIS_DAS_PLANILHAS.find((adicional) => adicional.id === 'estacao-paella') as (typeof ADICIONAIS_DAS_PLANILHAS)[number];
/** A proposta com o cliente, o evento (com os dois horários), 100 convidados, a Paella marcada, 10% de imposto e a forma de pagamento. */
const comResumo = (): Cardapio => {
  const base = copiarParaCliente(pronto(), { id: 'p1', agora: '2026-09-20T15:00:00.000Z' });
  return {
    ...base,
    nome: 'Festa de 15 anos — Ana Souza',
    convidados: 100,
    adicionaisEscolhidos: [structuredClone(PAELLA)],
    evento: { cliente: 'Ana Souza', tipoEvento: 'Casamento', data: '2026-12-22', horario: '19:30', horarioFim: '23:00', local: 'Espaço Jardim', cidade: 'Campinas' },
    percentuais: { ...base.percentuais, impostoPct: 10 },
    proposta: { ...base.proposta, textos: { ...base.proposta.textos, 'investimento.formaPagamento': '50% na assinatura e 50% na véspera.' } },
  };
};
const REGRA_3 = { ...PERFIL_DO_BUFFET_VAZIO, nome: 'Regra 3', instagram: '@regra3', telefone: '(19) 99999-0000', logoClaro: 'logo.png' };

/**
 * O jsdom não carrega imagens, e a impressão espera o logo. Esta imagem de mentira avisa que carregou logo depois de
 * receber o endereço e guarda os endereços pedidos (a preparação das telas devolve o `Image` de verdade ao fim).
 */
function imagensQueCarregam(): string[] {
  const pedidas: string[] = [];
  class ImagemQueCarrega {
    onload: (() => void) | null = null;
    onerror: (() => void) | null = null;
    set src(endereco: string) {
      pedidas.push(endereco);
      queueMicrotask(() => this.onload?.());
    }
  }
  vi.stubGlobal('Image', ImagemQueCarrega);
  return pedidas;
}

const resumo = () => screen.getByRole('article', { name: 'Resumo do evento para o cliente' });
const secao = (nome: string) => within(resumo()).getByRole('region', { name: nome });
/** Os pares rótulo → valor da lista de dados do evento. */
const dadosDoEvento = () => [...secao('Dados do evento').querySelectorAll('dt')].map((rotulo) => [rotulo.textContent, rotulo.nextElementSibling?.textContent]);
const linhaDe = (nomeDaSecao: string, texto: string) => within(secao(nomeDaSecao)).getByText(texto).closest('tr') as HTMLElement;

describe('resumo do evento para o cliente, em PDF (/propostas/:id/resumo, pedido da dona de 06/10/2026)', () => {
  it('mostra o buffet, o evento, o cardápio, o adicional escolhido e os valores, e chama a impressão depois do logo', async () => {
    prepararApi([pronto(), comResumo()], undefined, undefined, undefined, undefined, REGRA_3);
    const imprimir = vi.fn();
    vi.stubGlobal('print', imprimir);
    const pedidas = imagensQueCarregam();
    const { usuario } = abrirApp(caminhos.resumo('p1'));

    await waitFor(() => expect(imprimir).toHaveBeenCalledTimes(1));
    expect(document.title).toBe('Resumo - Festa de 15 anos — Ana Souza');
    // Fora da moldura do app: sem o topo nem os passos
    expect(screen.queryByRole('navigation', { name: 'Principal' })).not.toBeInTheDocument();
    expect(screen.queryByRole('navigation', { name: 'Passos da proposta' })).not.toBeInTheDocument();

    // O buffet (do Meu buffet), com o logo único, e a data de emissão
    const logo = within(resumo()).getByRole('img', { name: 'Logo de Regra 3' });
    expect(logo).toHaveAttribute('src', '/api/uploads/logo.png');
    // O `src` da imagem sai absoluto no jsdom: basta terminar no endereço do logo
    expect(pedidas.some((endereco) => endereco.endsWith('/api/uploads/logo.png'))).toBe(true);
    expect(resumo()).toHaveTextContent('Regra 3');
    expect(resumo()).toHaveTextContent('@regra3 · (19) 99999-0000');
    expect(resumo()).toHaveTextContent(`Emitido em ${dataPorExtenso(hojeNoComputador())}`);
    expect(within(resumo()).getByRole('heading', { level: 2 })).toHaveTextContent('Casamento de Ana Souza');

    // Os dados do evento: só os preenchidos, com a data e os dois horários
    expect(dadosDoEvento()).toEqual([
      ['Cliente', 'Ana Souza'],
      ['Data', '22 de dezembro de 2026'],
      ['Horário de início', '19:30'],
      ['Horário final', '23:00'],
      ['Local', 'Espaço Jardim'],
      ['Cidade', 'Campinas'],
      ['Convidados', '100'],
    ]);

    // O cardápio, por título e parte, só com os itens
    const cardapio = secao('Cardápio');
    expect(within(cardapio).getByRole('heading', { level: 4 })).toHaveTextContent('Almoço/Jantar');
    expect(cardapio).toHaveTextContent('Salada Caprese');

    // O adicional contratado: nome, grupo, por convidado e total (os mesmos do passo Resumo)
    expect(within(secao('Adicionais')).getByRole('heading', { name: 'Adicionais contratados' })).toBeInTheDocument();
    const contratados = within(secao('Adicionais')).getByRole('table', { name: 'Adicionais contratados' });
    const paella = within(contratados).getByText('Paella espanhola').closest('tr') as HTMLElement;
    expect(paella).toHaveTextContent('Estações Gastronômicas');
    expect(paella).toHaveTextContent('R$ 41,98');
    expect(paella).toHaveTextContent('R$ 4.198,35');

    // Os valores: o cardápio, uma linha por adicional e o total do evento; embaixo, os encargos à parte, o pagamento e a validade
    const valores = secao('Valores');
    expect(within(valores).getByRole('table', { name: 'Valores do evento' })).toBeInTheDocument();
    expect(linhaDe('Valores', 'Cardápio')).toHaveTextContent('R$ 63,39');
    expect(linhaDe('Valores', 'Cardápio')).toHaveTextContent('R$ 6.339,18');
    expect(linhaDe('Valores', 'Paella espanhola')).toHaveTextContent('Adicional: Paella espanhola');
    expect(linhaDe('Valores', 'Paella espanhola')).toHaveTextContent('R$ 41,98');
    expect(linhaDe('Valores', 'Paella espanhola')).toHaveTextContent('R$ 4.198,35');
    expect(linhaDe('Valores', 'Total do evento')).toHaveTextContent('R$ 105,38');
    expect(linhaDe('Valores', 'Total do evento')).toHaveTextContent('R$ 10.537,53');
    expect(valores).toHaveTextContent('Valores para 100 convidados.');
    expect(valores).toHaveTextContent('Encargos fiscais do cardápio (10%), somados à parte: R$ 633,92');
    expect(valores).toHaveTextContent('Pagamento: 50% na assinatura e 50% na véspera.');
    expect(valores).toHaveTextContent('Proposta válida por 10 dias a contar da data de envio.');
    // O rodapé: o buffet, os contatos e a data de emissão
    expect(resumo().querySelector('footer')).toHaveTextContent(`Regra 3 · @regra3 · (19) 99999-0000 · Resumo emitido em ${dataPorExtenso(hojeNoComputador())}`);

    // A volta ao passo Resumo e o botão de salvar como PDF (chama a impressão de novo)
    expect(screen.getByRole('link', { name: 'Voltar ao resumo' })).toHaveAttribute('href', `${caminhos.proposta('p1')}?passo=resumo`);
    await usuario.click(screen.getByRole('button', { name: 'Salvar como PDF' }));
    expect(imprimir).toHaveBeenCalledTimes(2);
  });

  it('sem adicional, sem imposto, sem cliente e sem Meu buffet: nem a seção Adicionais nem as linhas vazias; o título é o nome da proposta', async () => {
    const base = comResumo();
    prepararApi([
      pronto(),
      {
        ...base,
        nome: 'Festa de 15 anos — novo cliente',
        adicionaisEscolhidos: [],
        evento: { horario: '19:30' },
        percentuais: { ...base.percentuais, impostoPct: 0 },
        proposta: { ...base.proposta, textos: {} },
      },
    ]);
    const imprimir = vi.fn();
    vi.stubGlobal('print', imprimir);
    abrirApp(caminhos.resumo('p1'));

    await waitFor(() => expect(imprimir).toHaveBeenCalledTimes(1));
    expect(within(resumo()).getByRole('heading', { level: 2 })).toHaveTextContent('Festa de 15 anos — novo cliente');
    // Sem o Meu buffet, nada da Regra 3 entra
    expect(resumo()).not.toHaveTextContent('Regra 3');
    expect(within(resumo()).queryByRole('img', { name: /^Logo de Regra 3/ })).not.toBeInTheDocument();
    expect(dadosDoEvento()).toEqual([
      ['Horário de início', '19:30'],
      ['Convidados', '100'],
    ]);
    expect(within(resumo()).queryByRole('region', { name: 'Adicionais' })).not.toBeInTheDocument();
    expect(secao('Valores')).not.toHaveTextContent('Adicional:');
    expect(resumo().querySelector('footer')).toHaveTextContent(/Resumo emitido em /);
    expect(linhaDe('Valores', 'Total do evento')).toHaveTextContent('R$ 6.339,18');
    expect(secao('Valores')).not.toHaveTextContent('Encargos fiscais');
    expect(secao('Valores')).not.toHaveTextContent('Pagamento:');
  });

  // MUDANÇA NO REGRA+ (pedido da dona, 02/12: defeito do PDF do gerador): toda página tem o mesmo respiro em cima e embaixo
  it('o @page do resumo é A4 com margem de cima e de baixo (vale em toda página), e as linhas dos adicionais não se partem', async () => {
    prepararApi([pronto(), comResumo()]);
    vi.stubGlobal('print', vi.fn());
    abrirApp(caminhos.resumo('p1'));
    await screen.findByRole('article', { name: 'Resumo do evento para o cliente' });
    const estilos = [...document.querySelectorAll('style')].map((estilo) => estilo.textContent ?? '').join(' ');
    expect(estilos).toContain('@page { size: A4; margin: 16mm 0 18mm;');
    // Os 6 quadros de margem vazios: sem eles o Chrome imprime o cabeçalho e o rodapé dele (data, título, endereço, página) na margem nova
    for (const quadro of ['top-left', 'top-center', 'top-right', 'bottom-left', 'bottom-center', 'bottom-right']) expect(estilos).toContain(`@${quadro} { content: ''; }`);
    // Só as laterais ficam no padding da folha impressa; o vertical vem do @page
    expect(readFileSync(join(process.cwd(), 'src/cardapios/telas/proposta-cliente/resumo-impresso.css'), 'utf8')).toMatch(/padding: 0 16mm;/);
    const linhas = [...secao('Adicionais').querySelectorAll('tbody tr')];
    expect(linhas.length).toBeGreaterThan(0);
    for (const linha of linhas) expect(linha).toHaveClass('break-inside-avoid');
  });

  // MUDANÇA NO REGRA+ (parte 3, revisão final): o CSS do resumo da Precificação fica carregado na mesma sessão, e o dele tem !important
  it('nenhuma regra do resumo da Precificação alcança este documento, e nenhuma deste alcança o de lá', async () => {
    /** Os seletores de um arquivo CSS, sem os comentários e sem os @. */
    const seletores = (arquivo: string) =>
      [...readFileSync(join(process.cwd(), arquivo), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{/g)]
        .map(([, seletor]) => seletor.trim())
        .filter((seletor) => !seletor.startsWith('@'))
        .flatMap((seletor) => seletor.split(',').map((um) => um.trim()));
    prepararApi([pronto(), comResumo()]);
    vi.stubGlobal('print', vi.fn());
    abrirApp(caminhos.resumo('p1'));
    await screen.findByRole('article', { name: 'Resumo do evento para o cliente' });

    const daPrecificacao = seletores('src/components/proposta/resumo-impresso.css').filter((seletor) => seletor !== 'body');
    expect(daPrecificacao).toContain('.resumo-folha');
    for (const seletor of daPrecificacao) expect(document.querySelector(seletor), seletor).toBeNull();

    const daqui = seletores('src/cardapios/telas/proposta-cliente/resumo-impresso.css');
    expect(daqui).toContain('.resumo-impresso .folha-do-resumo-cardapios');
    expect(resumo()).toHaveClass('folha-do-resumo-cardapios');
    for (const seletor of daqui) expect(seletor).toMatch(/^\.(resumo-impresso|folha-do-resumo-cardapios)\b/);
  });

  it('proposta que não existe: avisa e dá a volta', async () => {
    prepararApi([pronto()]);
    const imprimir = vi.fn();
    vi.stubGlobal('print', imprimir);
    abrirApp(caminhos.resumo('nao-existe'));
    expect(await screen.findByRole('link', { name: 'Voltar ao resumo' })).toHaveAttribute('href', `${caminhos.proposta('nao-existe')}?passo=resumo`);
    expect(screen.queryByRole('article', { name: 'Resumo do evento para o cliente' })).not.toBeInTheDocument();
    expect(imprimir).not.toHaveBeenCalled();
  });
});

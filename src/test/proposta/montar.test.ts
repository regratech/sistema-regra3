// O orçamento vira os dados da proposta (16/10/2026): os pratos viram os
// títulos do cardápio por serviço, o preço soma os adicionais escolhidos, os
// textos vêm da proposta, do buffet e do modelo nessa ordem, e o imposto não
// aparece como "+ encargos" (já está no preço).
import { describe, expect, it } from 'vitest';
import { montarDadosDaProposta, momentosDoOrcamento, servicosDoOrcamento, investimentoDaProposta } from '@/proposta/montar';
import { MODELOS } from '@/proposta/nucleo';
import { orcamentoNovo, type ItemDoOrcamento } from '@/lib/precificacao';
import { propostaVazia, type PropostaVisual } from '@/lib/proposta-store';

const item = (nome: string, categoria: string, receita_id = nome): ItemDoOrcamento => ({
  receita_id, nome, categoria, medida: 'g', porcao: 100, fator_correcao: 1, custo_unidade: 0.02,
});
const ITENS = [
  item('Risoto de limão', 'Risotos'),
  item('Filé ao molho', 'Carnes'),
  item('Brigadeiro', 'Doces finos'),
  item('Gelato de baunilha', 'Sorvetes'),
  item('Calda de chocolate', 'Toppings'),
  item('Suco de uva', 'Bebidas sem álcool'),
];
const orcamento = { ...orcamentoNovo({ empresaId: 'e1' }), id: 'o1', nome: 'Casamento', convidados: 100, data_evento: '2026-12-12' };

const entrada = (visual: PropostaVisual = propostaVazia('o1')) => ({
  orcamento, itens: ITENS, preco: 15000, visual,
  perfil: { nome: 'Buffet Sabor', instagram: '@sabor', telefone: '(19) 99999-0000', logo: 'e1/logo.png', textos: { 'sobreNos.texto': 'Somos o Sabor.' } },
  nomeDoBuffet: 'Cadastro', cliente: { nome: 'Ana', telefone: '+5519999990000', email: 'ana@x.com' }, hoje: '2026-10-16',
});

describe('a proposta a partir do orçamento', () => {
  it('cada serviço vira um título, com as categorias como partes, na ordem do cardápio', () => {
    expect(servicosDoOrcamento(ITENS).map((s) => s.id)).toEqual(['almoco-jantar', 'sobremesas', 'bebidas']);
    // Topping fica só na sobremesa (o primeiro serviço da categoria), não repete no coffee break.
    expect(servicosDoOrcamento(ITENS)[1].partes.map((p) => p.categoria)).toEqual(['Sorvetes', 'Toppings']);
    expect(momentosDoOrcamento(ITENS, propostaVazia('o1')).map((m) => m.titulo)).toEqual(['Jantar', 'Sobremesas', 'Bebidas e drinks']);
  });

  it('o que a equipe escreveu no título vale; a descrição vazia usa a do modelo', () => {
    const visual = { ...propostaVazia('o1'), momentos: [{ id: 'sobremesas', titulo: 'Sobremesa', horario: '23:00', chamada: '', descricao: '', observacao: '', fotos: [], legendas: [], paginaPropria: false }] };
    const dados = montarDadosDaProposta(entrada(visual));
    const sobremesa = dados.momentos.find((m) => m.id === 'sobremesas')!;
    expect(sobremesa).toMatchObject({ titulo: 'Sobremesa', horario: '23:00' });
    expect(sobremesa.descricao).toMatch(/confeitaria/);
  });

  it('os adicionais escolhidos entram no preço por pessoa e no total', () => {
    const visual = { ...propostaVazia('o1'), adicionais_escolhidos: [{ id: 'a1', nome: 'Paella', grupo: '', descricao: '', inclui: [], pax: 100, itens: [], equipe: [], outros: [], margemPct: 0, comissaoPct: 0, impostoPct: 0, porConvidado: 20 }] };
    const inv = investimentoDaProposta(15000, 100, visual);
    expect(inv).toMatchObject({ porConvidadoDoCardapio: 150, porConvidado: 170, total: 17000 });
    const dados = montarDadosDaProposta(entrada(visual));
    expect(dados.investimento.porPessoa).toMatch(/170,00/);
    expect(dados.investimento.composicao).toMatch(/Cardápio R\$\s150,00 \+ Paella R\$\s20,00 por pessoa/);
    expect(dados.adicionais?.itens[0]).toMatchObject({ titulo: 'Paella' });
    expect(dados.investimento.encargosPct).toBe(0);
  });

  it('textos: o da proposta, senão o do buffet, senão o do modelo; e sem "+ encargos fiscais"', () => {
    const visual = { ...propostaVazia('o1'), modelo_id: 'modelo-carta', textos: { saudacao: 'Olá, {cliente}!' } };
    const dados = montarDadosDaProposta(entrada(visual));
    expect(dados.saudacao).toBe('Olá, Ana!');
    expect(dados.sobreNos.texto).toBe('Somos o Sabor.');
    expect(dados.textos['rodape.frase']).toMatch(/objetivo/);
    expect(dados.textos['investimento.complemento']).toBe('');
    expect(dados.buffet).toMatchObject({ nome: 'Buffet Sabor', logo: 'e1/logo.png', instagram: '@sabor' });
    expect(dados.evento).toMatchObject({ cliente: 'Ana', data: '12 de dezembro de 2026', convidados: '100' });
  });

  it('os 4 modelos montam as páginas com os dados do orçamento', () => {
    const dados = montarDadosDaProposta(entrada());
    for (const modelo of MODELOS) {
      const paginas = modelo.paginas({ ...dados, cores: modelo.coresDaPaleta({ id: 'p', nome: 'p', fundo: '#ffffff', texto: '#222222', destaque: '#b08d57' }) }, { urlDaFoto: (a) => a });
      expect(paginas.length, modelo.manifesto.id).toBeGreaterThan(1);
      expect(paginas.some((p) => p.tipo === 'cardapio'), modelo.manifesto.id).toBe(true);
    }
  });

  it('as bebidas do evento vão para o resumo, e sem bebida não aparece nada', () => {
    const visual = { ...propostaVazia('o1'), evento: { bebidas: ['Água', 'Refrigerante'], bebidasObs: 'Cerveja por conta do cliente' } };
    expect(montarDadosDaProposta(entrada(visual)).evento.bebidas).toBe('Água, Refrigerante. Cerveja por conta do cliente');
    expect(montarDadosDaProposta(entrada()).evento).not.toHaveProperty('bebidas');
  });
});

import { describe, expect, it } from 'vitest';
import { textoAviso, type Aviso } from './avisos';

describe('textoAviso', () => {
  const casos: [Aviso, string][] = [
    [{ tipo: 'convidadosNaoInformados' }, 'Informe o número de convidados'],
    [{ tipo: 'escolha', nome: '', esperado: 2, escolhidos: 1 }, 'Falta escolher 1'],
    [{ tipo: 'escolha', nome: 'Frios', esperado: 4, escolhidos: 1 }, 'Falta escolher 3 em Frios'],
    [{ tipo: 'escolha', nome: 'Sucos', esperado: 1, escolhidos: 3 }, '2 a mais que o previsto em Sucos (previsto: 1)'],
    [{ tipo: 'alvoGramas', nome: 'Ilha gastronômica', alvo: 300, atual: 287.5 }, 'Ilha gastronômica: 287,5 g por pessoa (previsto: 300 g)'],
    [{ tipo: 'faltantes', itens: ['parmesão'] }, 'Parmesão: não está cadastrado na base'],
    [{ tipo: 'faltantes', itens: ['leite', 'chá'] }, 'Leite e chá: não estão cadastrados na base'],
    [{ tipo: 'semPreco', itemId: 'i1', nome: 'Coxinha de camarão' }, 'Coxinha de camarão: sem preço na base'],
    [{ tipo: 'quantidadePendente', itemId: 'i1', nome: 'Bolo de cenoura grande decorado' }, 'Bolo de cenoura grande decorado: informe a quantidade'],
    [{ tipo: 'fichaIncompleta', itemId: 'i1', nome: 'Mini quiche de palmito', faltando: ['peso', 'preco'] }, 'Mini quiche de palmito: informe o peso da porção e o preço'],
    [{ tipo: 'fichaIncompleta', itemId: 'i1', nome: 'Suco de abacaxi', faltando: ['preco'] }, 'Suco de abacaxi: informe o preço'],
    [{ tipo: 'fichaIncompleta', itemId: 'i1', nome: 'Salada caesar', faltando: ['peso'] }, 'Salada caesar: informe o peso da porção'],
    [{ tipo: 'produtoInexistente', itemId: 'i1', produtoId: 'aj-999' }, 'O produto aj-999 não está mais na base'],
    [{ tipo: 'ideiaInexistente', itemId: 'i1', ideiaId: 'gm-999-x' }, 'A ideia gm-999-x não está mais no Guia'],
    [{ tipo: 'origemInexistente', secaoId: 's1' }, 'Esta parte não existe mais na base'],
    [{ tipo: 'regraInexistente', linhaId: 'garcom' }, 'A regra automática desta linha da equipe não foi encontrada'],
    [{ tipo: 'precoAbaixoDoCusto' }, 'O preço está abaixo do custo'],
  ];

  it.each(casos)('%o', (aviso, texto) => {
    expect(textoAviso(aviso)).toBe(texto);
  });
});

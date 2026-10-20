// O PDF do resultado do orçamento: sai um PDF de verdade e o nome do arquivo
// não tem acento nem espaço.

import { describe, expect, it } from 'vitest';
import { gerarPdfDoOrcamento, nomeDoArquivo } from '@/lib/orcamento-pdf';
import { EQUIPE_PADRAO, calcularOrcamento, orcamentoNovo, type ItemDoOrcamento } from '@/lib/precificacao';

describe('PDF do orçamento', () => {
  it('gera um PDF com o resultado', async () => {
    const o = { ...orcamentoNovo({ empresaId: 'e1' }), nome: 'Casamento Ana · João', convidados: 120, observacoes: 'Sem glúten na mesa 3' };
    const itens: ItemDoOrcamento[] = [
      { receita_id: 'r1', nome: 'Risoto de limão', categoria: 'Risotos', medida: 'g', porcao: 90, fator_correcao: 1, custo_unidade: 0.02 },
      { receita_id: 'r2', nome: 'Mousse', categoria: 'Sobremesas', medida: 'g', porcao: 70, fator_correcao: 1, custo_unidade: null },
    ];
    const resultado = calcularOrcamento(o, itens, EQUIPE_PADRAO);
    const pdf = await gerarPdfDoOrcamento({ orcamento: o, itens, equipe: EQUIPE_PADRAO, resultado, paraQuem: 'Casamento · Ana', autor: 'Ana' });
    expect(pdf.size).toBeGreaterThan(1000);
    // O Blob do jsdom não tem arrayBuffer(): lê pelo FileReader.
    const texto = await new Promise<string>((ok) => { const f = new FileReader(); f.onload = () => ok(String(f.result)); f.readAsText(pdf); });
    const inicio = texto.slice(0, 5);
    expect(inicio).toBe('%PDF-');
  });

  it('nome do arquivo sem acento nem espaço, com tipo e versão', () => {
    expect(nomeDoArquivo({ nome: 'Casamento Ana · João', versao: 2, tipo: 'proposta' })).toBe('proposta-Casamento-Ana-Joao-v2.pdf');
    expect(nomeDoArquivo({ nome: '***', versao: 1 })).toBe('simulacao-orcamento-v1.pdf');
  });
});

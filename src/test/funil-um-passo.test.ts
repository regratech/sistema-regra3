// O funil anda um passo por vez, para a frente ou para trás (pedido do dono,
// 28/09/2026). "Degustação ou visita" é opcional, o Perdido vale de qualquer
// etapa aberta e reabre onde o negócio estava.
import { describe, expect, it } from 'vitest';
import { etapasVizinhas, passoRecusado, podeMoverPara, sentidoDoPasso, type EtapaFunil } from '@/lib/crm';

describe('etapasVizinhas', () => {
  it.each<[EtapaFunil, EtapaFunil[]]>([
    ['novo', ['proposta', 'perdido']],
    ['proposta', ['qualificado', 'novo', 'perdido']],
    ['qualificado', ['visita', 'negociacao', 'proposta', 'perdido']],
    ['visita', ['negociacao', 'qualificado', 'perdido']],
    ['negociacao', ['fechado', 'visita', 'qualificado', 'perdido']],
    ['fechado', ['negociacao']],
  ])('de %s: %j', (de, esperado) => {
    expect(etapasVizinhas(de)).toEqual(esperado);
  });

  it('não pula etapa: de Novo lead não vai direto para Qualificado nem para Fechado', () => {
    expect(podeMoverPara('novo', 'qualificado')).toBe(false);
    expect(podeMoverPara('novo', 'fechado')).toBe(false);
    expect(podeMoverPara('proposta', 'negociacao')).toBe(false);
    expect(podeMoverPara('fechado', 'qualificado')).toBe(false);
  });

  it('a degustação é opcional: Qualificado e Negociação se falam direto, nos dois sentidos', () => {
    expect(podeMoverPara('qualificado', 'negociacao')).toBe(true);
    expect(podeMoverPara('negociacao', 'qualificado')).toBe(true);
  });

  it('Fechado não perde direto: volta para Negociação antes', () => {
    expect(podeMoverPara('fechado', 'perdido')).toBe(false);
  });

  it('o Perdido reabre só onde o negócio estava; sem registro, em Novo lead', () => {
    expect(etapasVizinhas('perdido', 'visita')).toEqual(['visita']);
    expect(podeMoverPara('perdido', 'negociacao', 'visita')).toBe(false);
    expect(etapasVizinhas('perdido')).toEqual(['novo']);
    expect(etapasVizinhas('perdido', null)).toEqual(['novo']);
  });

  it('ficar onde está não é passo', () => {
    expect(podeMoverPara('proposta', 'proposta')).toBe(false);
  });
});

describe('sentidoDoPasso e passoRecusado', () => {
  it('diz se o passo avança, volta, perde ou reabre', () => {
    expect(sentidoDoPasso('proposta', 'qualificado')).toBe('avancar');
    expect(sentidoDoPasso('proposta', 'novo')).toBe('voltar');
    expect(sentidoDoPasso('negociacao', 'qualificado')).toBe('voltar');
    expect(sentidoDoPasso('visita', 'perdido')).toBe('perder');
    expect(sentidoDoPasso('perdido', 'visita')).toBe('reabrir');
  });

  it('a recusa diz para onde dá para ir', () => {
    expect(passoRecusado('novo')).toBe('De Novo lead o negócio vai para Cardápio e orçamento ou Perdido.');
    expect(passoRecusado('fechado')).toBe('De Fechado o negócio vai para Negociação.');
    expect(passoRecusado('perdido', 'qualificado')).toBe('De Perdido o negócio vai para Qualificado.');
  });
});

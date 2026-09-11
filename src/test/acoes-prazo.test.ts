// A cor do retângulo da ação.
//
// A regra estava copiada em quatro telas e elas já discordavam entre si. Errar
// aqui não dá erro: dá a mesma ação amarela numa tela e vermelha na outra, ou
// uma linha que não muda de cor quando a entrega deixa de estar vencida — que
// foi exatamente a reclamação que originou este arquivo.
import { describe, it, expect } from 'vitest';
import {
  classeDaLinha, situacaoDaAcao, acaoAtrasada,
  colunaDoQuadro, statusDaColuna, COLUNAS_DO_QUADRO, type ColunaDoQuadro,
} from '@/lib/acoes-prazo';

const HOJE = '2026-09-11';

describe('atrasada: uma regra só para o app inteiro', () => {
  it('não concluída e vencida', () => {
    expect(acaoAtrasada('Pendente', '2026-09-10', HOJE)).toBe(true);
  });

  it('INICIADA e vencida também é atrasada', () => {
    // Era aqui que as telas discordavam: a coluna do quadro e o calendário
    // exigiam status "Pendente", então começar a tarefa fazia o sistema parar
    // de cobrar o prazo — que não é o que "atrasado" quer dizer.
    expect(acaoAtrasada('Iniciado', '2026-09-10', HOJE)).toBe(true);
  });

  it('concluída nunca é atrasada, mesmo entregue fora do prazo', () => {
    expect(acaoAtrasada('Concluído', '2026-01-01', HOJE)).toBe(false);
  });

  it('vence HOJE ainda não está atrasada', () => {
    expect(acaoAtrasada('Pendente', HOJE, HOJE)).toBe(false);
  });

  it('sem data nunca está atrasada', () => {
    expect(acaoAtrasada('Pendente', null, HOJE)).toBe(false);
    expect(acaoAtrasada('Pendente', undefined, HOJE)).toBe(false);
    expect(acaoAtrasada('Pendente', '', HOJE)).toBe(false);
  });

  it('a cor da linha acompanha a mesma conta', () => {
    const atrasada = acaoAtrasada('Iniciado', '2026-09-10', HOJE);
    expect(classeDaLinha('Iniciado', atrasada)).toBe('row-atrasado');
  });
});

const NO_PRAZO = false;
const VENCIDA = true;

describe('a cor segue o prazo, não só o status', () => {
  it('pendente e vencida fica tijolo', () => {
    expect(classeDaLinha('Pendente', VENCIDA)).toBe('row-atrasado');
  });

  it('a MESMA ação, com a data trocada para o futuro, volta a amarelo', () => {
    // O pedido do dono do produto, ao pé da letra: "troquei a data pra uma não
    // atrasada mas ele não trocou a cor da linha".
    expect(classeDaLinha('Pendente', VENCIDA)).toBe('row-atrasado');
    expect(classeDaLinha('Pendente', NO_PRAZO)).toBe('row-pendente');
  });

  it('iniciada e vencida também fica tijolo', () => {
    expect(classeDaLinha('Iniciado', VENCIDA)).toBe('row-atrasado');
  });

  it('iniciada no prazo não ganha cor: o trabalho está andando', () => {
    expect(classeDaLinha('Iniciado', NO_PRAZO)).toBe('');
  });
});

describe('concluída manda em tudo', () => {
  it('entregue é entregue, ainda que fora do prazo', () => {
    // Vermelho quer dizer "isto ainda te deve alguma coisa". Uma ação feita
    // não deve nada — senão a tabela teria duas concluídas de cores
    // diferentes, que é o problema que a regra antiga queria evitar.
    expect(classeDaLinha('Concluído', VENCIDA)).toBe('row-concluido');
    expect(classeDaLinha('Concluído', NO_PRAZO)).toBe('row-concluido');
  });

  it('marcar como concluída tira o vermelho na hora', () => {
    expect(classeDaLinha('Pendente', VENCIDA)).toBe('row-atrasado');
    expect(classeDaLinha('Concluído', VENCIDA)).toBe('row-concluido');
  });
});

describe('situação (a cor é só a consequência)', () => {
  it('nomeia os quatro estados', () => {
    expect(situacaoDaAcao('Concluído', VENCIDA)).toBe('concluida');
    expect(situacaoDaAcao('Pendente', VENCIDA)).toBe('atrasada');
    expect(situacaoDaAcao('Pendente', NO_PRAZO)).toBe('pendente');
    expect(situacaoDaAcao('Iniciado', NO_PRAZO)).toBe('iniciada');
  });

  it('status desconhecido cai em pendente, não some da tela', () => {
    expect(situacaoDaAcao('', NO_PRAZO)).toBe('pendente');
    expect(classeDaLinha('qualquer coisa', NO_PRAZO)).toBe('row-pendente');
  });
});

describe('o quadro (kanban) pede a cor sem o atraso', () => {
  it('passando atrasada=false, sai a cor do status puro', () => {
    // A coluna já se chama "Atrasado": pintar o cartão de vermelho lá dentro
    // seria dizer a mesma coisa duas vezes.
    expect(classeDaLinha('Pendente', false)).toBe('row-pendente');
    expect(classeDaLinha('Iniciado', false)).toBe('');
    expect(classeDaLinha('Concluído', false)).toBe('row-concluido');
  });
});

// ── Onde a ação MORA (a coluna do quadro) ────────────────────────────────────
//
// Esta é a segunda conta de atraso, e a separação entre as duas é o que faz o
// arrastar funcionar. Quando as duas viraram uma só, soltar um cartão de
// "Atrasado" em "Iniciado" gravava o status novo e o cartão voltava na hora
// para "Atrasado", porque a data continuava vencida. Para quem usa, o arrastar
// simplesmente não funcionava.
describe('a coluna do quadro empresta cartões só de Pendente', () => {
  const VENCIDA = '2026-09-10';
  const FUTURA = '2026-09-20';

  it('pendente e vencida mora em Atrasado', () => {
    expect(colunaDoQuadro('Pendente', VENCIDA, HOJE)).toBe('Atrasado');
  });

  it('INICIADA e vencida mora em Iniciado, não em Atrasado', () => {
    // O caso do bug. A ação continua devendo o prazo (e por isso fica tijolo,
    // ver acaoAtrasada), mas o lugar dela é a coluna do status.
    expect(colunaDoQuadro('Iniciado', VENCIDA, HOJE)).toBe('Iniciado');
    expect(acaoAtrasada('Iniciado', VENCIDA, HOJE)).toBe(true);
  });

  it('concluída mora em Concluído, vencida ou não', () => {
    expect(colunaDoQuadro('Concluído', VENCIDA, HOJE)).toBe('Concluído');
    expect(colunaDoQuadro('Concluído', FUTURA, HOJE)).toBe('Concluído');
  });

  it('pendente no prazo mora em Pendente', () => {
    expect(colunaDoQuadro('Pendente', FUTURA, HOJE)).toBe('Pendente');
    expect(colunaDoQuadro('Pendente', null, HOJE)).toBe('Pendente');
  });

  it('status estranho não some da tela: cai em Pendente (ou Atrasado se vencido)', () => {
    expect(colunaDoQuadro('', FUTURA, HOJE)).toBe('Pendente');
    expect(colunaDoQuadro('qualquer coisa', VENCIDA, HOJE)).toBe('Atrasado');
  });
});

describe('arrastar tira o cartão do lugar (a regressão que este teste trava)', () => {
  const VENCIDA = '2026-09-10';

  /** Simula soltar o cartão numa coluna: traduz para status e reagrupa. */
  const soltarEm = (coluna: ColunaDoQuadro, entrega: string) =>
    colunaDoQuadro(statusDaColuna(coluna), entrega, HOJE);

  it('de Atrasado para Iniciado: o cartão FICA em Iniciado', () => {
    expect(colunaDoQuadro('Pendente', VENCIDA, HOJE)).toBe('Atrasado');
    expect(soltarEm('Iniciado', VENCIDA)).toBe('Iniciado');
  });

  it('de Atrasado para Concluído: o cartão fica em Concluído', () => {
    expect(soltarEm('Concluído', VENCIDA)).toBe('Concluído');
  });

  it('soltar em "Atrasado" devolve para Pendente, e a vencida volta para lá', () => {
    // 'Atrasado' não é status: é apelido de "Pendente e vencido". Soltar ali
    // grava 'Pendente', e como a data segue vencida o cartão fica na coluna.
    expect(statusDaColuna('Atrasado')).toBe('Pendente');
    expect(soltarEm('Atrasado', VENCIDA)).toBe('Atrasado');
  });

  it('as outras colunas valem pelo próprio nome', () => {
    expect(statusDaColuna('Pendente')).toBe('Pendente');
    expect(statusDaColuna('Iniciado')).toBe('Iniciado');
    expect(statusDaColuna('Concluído')).toBe('Concluído');
  });

  it('nenhuma ação fica sem coluna', () => {
    const casos: Array<[string, string | null]> = [
      ['Pendente', VENCIDA], ['Pendente', null], ['Iniciado', VENCIDA],
      ['Iniciado', null], ['Concluído', VENCIDA], ['', null],
    ];
    for (const [status, entrega] of casos) {
      expect(COLUNAS_DO_QUADRO).toContain(colunaDoQuadro(status, entrega, HOJE));
    }
  });
});

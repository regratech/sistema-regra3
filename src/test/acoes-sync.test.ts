// As telas que mostram a mesma ação têm de concordar.
//
// Este teste trava a LISTA DE CHAVES: quem criar uma tela nova de ação e
// esquecer de registrá-la aqui vê o teste passar — mas quem MUDAR uma chave
// existente (ou apagar uma do helper por engano) quebra o teste na hora. Foi
// esse esquecimento, espalhado por seis handlers, que fazia o status mudar num
// lugar e não no outro.
import { describe, it, expect, vi } from 'vitest';
import { QueryClient, QueryObserver } from '@tanstack/react-query';
import { invalidarAcoesDeCampanha, invalidarAcoesDeOperacao } from '@/lib/acoes-sync';

/** Semeia uma consulta já "fresca" para depois provar que ela foi marcada velha. */
function semear(qc: QueryClient, chave: unknown[], valor: unknown = []) {
  qc.setQueryData(chave, valor);
}

const velha = (qc: QueryClient, chave: unknown[]) =>
  qc.getQueryState(chave)?.isInvalidated === true;

describe('campanha: uma mudança alcança todas as telas', () => {
  const preparar = () => {
    const qc = new QueryClient();
    // As chaves reais, com os sufixos que cada tela usa de verdade.
    semear(qc, ['proximas-acoes', 'self'], { acoes: [], eventosMap: {} });
    semear(qc, ['evento', 'evt-1'], { evento: null, acoes: [] });
    semear(qc, ['eventos-progresso', 'user-1']);
    semear(qc, ['workload', 'user-1']);
    semear(qc, ['my-event-ids', 'Maria']);
    return qc;
  };

  it('marca a fila de Próximas Ações, seja qual for o escopo', () => {
    const qc = preparar();
    invalidarAcoesDeCampanha(qc);
    // Por PREFIXO: quem edita no evento não sabe se a fila está em 'self',
    // no id do dono ou no do usuário que o admin escolheu.
    expect(velha(qc, ['proximas-acoes', 'self'])).toBe(true);
  });

  it('marca o checklist do evento, sem saber o id dele', () => {
    const qc = preparar();
    invalidarAcoesDeCampanha(qc);
    expect(velha(qc, ['evento', 'evt-1'])).toBe(true);
  });

  it('marca o andamento e o semáforo de carga', () => {
    const qc = preparar();
    invalidarAcoesDeCampanha(qc);
    expect(velha(qc, ['eventos-progresso', 'user-1'])).toBe(true);
    expect(velha(qc, ['workload', 'user-1'])).toBe(true);
  });

  it('só mexe no filtro "minhas campanhas" quando o responsável muda', () => {
    const qc = preparar();
    invalidarAcoesDeCampanha(qc);
    expect(velha(qc, ['my-event-ids', 'Maria'])).toBe(false);

    const outro = preparar();
    invalidarAcoesDeCampanha(outro, { responsavelMudou: true });
    expect(velha(outro, ['my-event-ids', 'Maria'])).toBe(true);
  });

  it('não encosta no mundo das operações', () => {
    const qc = preparar();
    semear(qc, ['operacao-acoes', 'op-1']);
    invalidarAcoesDeCampanha(qc);
    expect(velha(qc, ['operacao-acoes', 'op-1'])).toBe(false);
  });
});

describe('operação: uma mudança alcança as duas pontas', () => {
  const preparar = () => {
    const qc = new QueryClient();
    semear(qc, ['operacao-acoes', 'op-1']);
    semear(qc, ['operacao-acoes-todas', 'buffet-1']);
    return qc;
  };

  it('marca o checklist da operação — o caminho que faltava vindo do quadro', () => {
    const qc = preparar();
    invalidarAcoesDeOperacao(qc);
    expect(velha(qc, ['operacao-acoes', 'op-1'])).toBe(true);
  });

  it('marca a chave que serve Próximas Ações, andamento e Financeiro', () => {
    const qc = preparar();
    invalidarAcoesDeOperacao(qc);
    expect(velha(qc, ['operacao-acoes-todas', 'buffet-1'])).toBe(true);
  });

  it('as duas chaves são necessárias: uma NÃO alcança a outra', () => {
    // O React Query compara a chave item a item, não por prefixo de texto:
    // 'operacao-acoes' nunca casa com 'operacao-acoes-todas'.
    const qc = new QueryClient();
    semear(qc, ['operacao-acoes-todas', 'buffet-1']);
    qc.invalidateQueries({ queryKey: ['operacao-acoes'], refetchType: 'none' });
    expect(velha(qc, ['operacao-acoes-todas', 'buffet-1'])).toBe(false);
  });

  it('não encosta no mundo das campanhas', () => {
    const qc = preparar();
    semear(qc, ['proximas-acoes', 'self'], { acoes: [], eventosMap: {} });
    invalidarAcoesDeOperacao(qc);
    expect(velha(qc, ['proximas-acoes', 'self'])).toBe(false);
  });
});

// ── Aviso do Realtime: marcar velho não basta ────────────────────────────────
//
// O padrão do app é marcar as listas como velhas SEM buscar de novo, porque a
// tela aberta já se corrigiu sozinha (update otimista) e um refetch no meio da
// digitação apagaria o texto. Só que o aviso que vem de FORA — outra aba, o
// colega — não passou por update otimista nenhum aqui: se ninguém buscar, a
// tela aberta continua mostrando o valor velho. Era a reclamação: "atualização
// só aparece em outra página se eu atualizar ela".
describe('refazerAgora: a tela que está aberta busca de novo', () => {
  /** Assina a chave como uma tela faria, e conta as idas ao servidor. */
  const abrirTela = (qc: QueryClient, chave: unknown[]) => {
    const contador = { buscas: 0 };
    const obs = new QueryObserver(qc, {
      queryKey: chave,
      queryFn: async () => {
        contador.buscas += 1;
        return [];
      },
    });
    const fechar = obs.subscribe(() => {});
    return { contador, fechar };
  };

  it('sem o aviso, a lista só fica marcada — ninguém busca', async () => {
    const qc = new QueryClient();
    const { contador, fechar } = abrirTela(qc, ['proximas-acoes', 'self']);
    await vi.waitFor(() => expect(contador.buscas).toBe(1));

    invalidarAcoesDeCampanha(qc);
    await new Promise((r) => setTimeout(r, 30));
    expect(contador.buscas).toBe(1);
    fechar();
  });

  it('com o aviso, a mesma lista busca de verdade', async () => {
    const qc = new QueryClient();
    const { contador, fechar } = abrirTela(qc, ['proximas-acoes', 'self']);
    await vi.waitFor(() => expect(contador.buscas).toBe(1));

    invalidarAcoesDeCampanha(qc, { refazerAgora: true });
    await vi.waitFor(() => expect(contador.buscas).toBe(2));
    fechar();
  });

  it('o checklist da operação também', async () => {
    const qc = new QueryClient();
    const { contador, fechar } = abrirTela(qc, ['operacao-acoes', 'op-1']);
    await vi.waitFor(() => expect(contador.buscas).toBe(1));

    invalidarAcoesDeOperacao(qc);
    await new Promise((r) => setTimeout(r, 30));
    expect(contador.buscas).toBe(1);

    invalidarAcoesDeOperacao(qc, { refazerAgora: true });
    await vi.waitFor(() => expect(contador.buscas).toBe(2));
    fechar();
  });

  it('tela FECHADA não busca nem com o aviso: fica marcada e busca ao abrir', async () => {
    // O aviso pede 'active', não 'all'. Um app com dez telas de ação não pode
    // buscar as dez a cada mudança de status do colega.
    const qc = new QueryClient();
    semear(qc, ['evento', 'evt-guardado'], { evento: null, acoes: [] });
    invalidarAcoesDeCampanha(qc, { refazerAgora: true });
    expect(velha(qc, ['evento', 'evt-guardado'])).toBe(true);
    expect(qc.getQueryState(['evento', 'evt-guardado'])?.fetchStatus).toBe('idle');
  });
});

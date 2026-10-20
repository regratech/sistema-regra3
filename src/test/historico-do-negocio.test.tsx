// A aba Histórico do negócio (pedido do dono, 29/09/2026): o dossiê de tudo o
// que acontece na negociação, com data, hora, quem fez e o cargo.
//
// O que este teste guarda:
//   1. o título de cada tipo (etapa, campo, nota, contato, proposta,
//      compromisso e interação), com os valores formatados;
//   2. o que mudou na mesma transação e pela mesma pessoa vira um cartão só,
//      com o que a pessoa fez em cima e o automático embaixo;
//   3. a autoria: nome e cargo, o assistente do WhatsApp, o automático, o
//      sistema e o sem autor;
//   4. o dia é o de Brasília: 23:30 de Brasília é 02:30Z do dia seguinte e
//      fica no dia certo;
//   5. o registro manda o payload certo e não deixa registrar vazio;
//   6. os filtros mostram a contagem e filtram;
//   7. sem podeEditar não há registro;
//   8. os arquivos (29/09/2026): o documento exige tipo e arquivo, a escolha
//      avisa o que não entra, o registro sobe os arquivos antes e manda
//      dados.anexos, a falha apaga o que subiu, o chip abre a URL assinada e
//      o filtro Documentos conta o documento e o que tem anexo;
//   9. enquanto envia, um clique só vale e o registro fica parado (o texto,
//      o tipo, a data e o arrasto de arquivo); trocar de tipo não perde os
//      arquivos; o foco não se perde ao escolher e ao tirar arquivo;
//  10. a etapa atual no topo (pedido do dono, 29/09/2026: "Quero que apareça
//      quando ele troca de status e quem trocou"): a etapa, desde quando e
//      quem trocou; a IA, o automático e o perdido com o motivo; a etapa
//      gravada mais nova que o histórico pede de novo e fica sem o quem; e
//      etapaAtualDoHistorico, a regra pura por trás dela;
//  11. a aba assina o ao vivo do negócio (o hook tem o teste dele em
//      historico-ao-vivo.test.ts).
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { formatTamanho, mimeDoAnexo, nomeDoAnexo, type AnexoDoHistorico, type EventoDoNegocio } from '@/lib/crm';

// Chamável também direto (toast(...)): é o aviso da aba bloqueada.
const toast = vi.hoisted(() => Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }));
vi.mock('sonner', () => ({ toast }));

/** O que a subida "devolve" nos testes: o caminho leva o nome, para dar para conferir. */
const subido = (empresa: string, lead: string, f: File): AnexoDoHistorico => ({
  caminho: `${empresa}/negocio/${lead}/${f.name}`, nome: f.name, tamanho: f.size, mime: f.type,
});

const store = vi.hoisted(() => ({
  registrarNoHistorico: vi.fn(async (p: Record<string, unknown>) => ({ id: 'novo', ...p })),
  enviarAnexoDoHistorico: vi.fn(async (empresa: string, lead: string, f: File) => ({
    caminho: `${empresa}/negocio/${lead}/${f.name}`, nome: f.name, tamanho: f.size, mime: f.type,
  })),
  apagarAnexoOrfao: vi.fn(async (_caminho: string) => {}),
  urlDoDocumento: vi.fn(async (caminho: string) => `https://assinada.test/${caminho}`),
}));
vi.mock('@/lib/crm-store', () => store);

// Para o teste do crm-store de verdade (vi.importActual), que fala com o storage.
const storage = vi.hoisted(() => ({
  upload: vi.fn(async (_caminho: string, _f: File, _o: unknown) => ({ error: null as unknown })),
  remove: vi.fn(async (_caminhos: string[]) => ({ error: null as unknown })),
  from: vi.fn((_bucket: string) => storage),
}));
// O ao vivo (useHistoricoAoVivo): um canal de mentira, que só guarda o que a
// aba pediu. Os avisos em si são do teste do hook.
interface CanalFalso { on: (...a: unknown[]) => CanalFalso; subscribe: (...a: unknown[]) => CanalFalso }
const realtime = vi.hoisted(() => {
  const canal: CanalFalso = {
    on: vi.fn((..._a: unknown[]) => canal),
    subscribe: vi.fn((..._a: unknown[]) => canal),
  };
  return { canal, channel: vi.fn((_nome: string) => canal), removeChannel: vi.fn(async (_c: unknown) => 'ok') };
});
vi.mock('@/integrations/supabase/client', () => ({
  supabase: { storage: { from: storage.from }, channel: realtime.channel, removeChannel: realtime.removeChannel },
  db: () => ({}),
}));

const estado = vi.hoisted(() => ({
  historico: {
    data: [] as unknown[] | undefined,
    isLoading: false,
    isError: false,
    error: null as unknown,
    refetch: (() => Promise.resolve()) as () => Promise<unknown>,
  },
}));
vi.mock('@/hooks/use-crm', () => ({ useHistoricoDoLead: () => estado.historico }));

import HistoricoDoNegocio, { etapaAtualDoHistorico } from '@/components/crm/HistoricoDoNegocio';

// 29/09/2026 (terça), 12:00 em Brasília.
const AGORA = new Date('2026-09-29T15:00:00Z');

let seq = 0;
function evento(p: Partial<EventoDoNegocio>): EventoDoNegocio {
  seq += 1;
  const ocorrida = p.ocorrida_em ?? '2026-09-29T17:32:00Z'; // 14:32 em Brasília
  return {
    id: `ev-${String(seq).padStart(3, '0')}`,
    empresa_id: 'emp-1', lead_id: 'lead-1', tipo: 'nota', subtipo: null, texto: null, dados: {},
    origem: 'equipe', ocorrida_em: ocorrida, autor_usuario_id: 'u-1', autor_nome: 'Patrícia Nogueira',
    autor_cargo: 'Comercial', transacao: null, fonte: null, fonte_id: null, criado_em: ocorrida,
    ...p,
  };
}

/**
 * Do mais recente para o mais antigo, um minuto entre cada (o último da lista
 * é às 10:00 de Brasília): a ordem da lista é a da tela, e sem transação cada
 * evento é um cartão.
 */
const aoLongoDoDia = (lista: Partial<EventoDoNegocio>[]) =>
  lista.map((p, i) => evento({ ocorrida_em: new Date(Date.UTC(2026, 8, 29, 13, lista.length - 1 - i)).toISOString(), ...p }));

function montar(eventos: EventoDoNegocio[] = [], props: Partial<Parameters<typeof HistoricoDoNegocio>[0]> = {}) {
  const refetch = vi.fn(() => Promise.resolve());
  estado.historico = { data: eventos, isLoading: false, isError: false, error: null, refetch };
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const invalidar = vi.spyOn(qc, 'invalidateQueries');
  // Um elemento novo a cada desenho: o mesmo objeto de novo o React nem redesenha.
  const ui = () => (
    <QueryClientProvider client={qc}>
      <HistoricoDoNegocio leadId="lead-1" empresaId="emp-1" valorDoNegocio={32000} podeEditar {...props} />
    </QueryClientProvider>
  );
  const r = render(ui());
  return {
    ...r, invalidar, refetch,
    redesenhar: () => r.rerender(ui()),
    remontar: () => { r.unmount(); return render(ui()); },
  };
}

/** O texto sem o espaço duro do real ("R$ 30.000,00") nem espaço sobrando. */
const limpo = (s: string | null | undefined) => (s ?? '').replace(/\s+/g, ' ').trim();
const titulos = () => screen.getAllByTestId('titulo-do-evento').map((t) => limpo(t.textContent));
const autorias = () => screen.getAllByTestId('autoria').map((t) => limpo(t.textContent));

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(AGORA);
  vi.clearAllMocks();
  sessionStorage.clear();
});
afterEach(() => vi.useRealTimers());

describe('HistoricoDoNegocio: os títulos', () => {
  it('etapa: criado, avanço, perdido com o motivo e reaberto', () => {
    montar(aoLongoDoDia([
      { tipo: 'etapa', dados: { de: 'negociacao', para: 'fechado' } },
      { tipo: 'etapa', dados: { de: 'perdido', para: 'visita' } },
      { tipo: 'etapa', dados: { de: 'negociacao', para: 'perdido', motivo_perda: 'Preço' } },
      { tipo: 'etapa', dados: { de: 'qualificado', para: 'negociacao' } },
      { tipo: 'etapa', dados: { de: null, para: 'novo' } },
    ]));
    expect(titulos()).toEqual([
      'Etapa: Negociação → Fechado',
      'Reaberto em Degustação ou visita',
      'Marcado como perdido',
      'Etapa: Qualificado → Negociação',
      'Negócio criado em Novo lead',
    ]);
    expect(screen.getByText('Motivo: Preço')).toBeInTheDocument();
  });

  it('campo: valor com a diferença, definido, apagado, data pura, convidados, responsável e textos', () => {
    montar(aoLongoDoDia([
      { tipo: 'campo', subtipo: 'valor_estimado', dados: { de: 30000, para: 32000 } },
      { tipo: 'campo', subtipo: 'valor_estimado', dados: { de: 32000, para: 29500 } },
      { tipo: 'campo', subtipo: 'valor_estimado', dados: { de: null, para: 30000 } },
      { tipo: 'campo', subtipo: 'valor_estimado', dados: { de: 30000, para: null } },
      { tipo: 'campo', subtipo: 'data_desejada', dados: { de: '2027-03-10', para: '2027-03-12' } },
      { tipo: 'campo', subtipo: 'pax_estimado', dados: { de: 120, para: 150 } },
      { tipo: 'campo', subtipo: 'responsavel_usuario_id', dados: { de: { id: 'u-1', nome: 'Fulano' }, para: { id: 'u-2', nome: 'Ciclano' } } },
      { tipo: 'campo', subtipo: 'titulo', dados: { de: 'Casamento', para: 'Casamento Ana e Leo' } },
      { tipo: 'campo', subtipo: 'tipo_evento', dados: { de: 'Casamento', para: 'Aniversário' } },
      { tipo: 'campo', subtipo: 'local_evento', dados: { de: 'Salão A', para: 'Chácara do tio' } },
      { tipo: 'campo', subtipo: 'observacoes', dados: { de: null, para: 'Noiva quer mesa posta' } },
    ]));
    expect(titulos()).toEqual([
      'Valor: R$ 30.000,00 → R$ 32.000,00 +R$ 2.000,00',
      'Valor: R$ 32.000,00 → R$ 29.500,00 −R$ 2.500,00',
      'Valor definido: R$ 30.000,00',
      'Valor apagado',
      'Data do evento: 10/03/2027 → 12/03/2027',
      'Convidados: 120 → 150',
      'Responsável: Fulano → Ciclano',
      'Título: Casamento → Casamento Ana e Leo',
      'Tipo de evento: Casamento → Aniversário',
      'Local: Salão A → Chácara do tio',
      'Observações do negócio alteradas',
    ]);
    expect(screen.getByText(/^Era R\$/)).toHaveTextContent(/Era R\$\s30\.000,00/);
    expect(screen.getByText('Noiva quer mesa posta')).toBeInTheDocument();
  });

  it('nota, contato, proposta por canal e interação (a apagada em cinza)', () => {
    montar(aoLongoDoDia([
      { tipo: 'nota', texto: 'Cliente pediu o cardápio vegano' },
      { tipo: 'contato', subtipo: 'whatsapp', texto: 'Mandou fotos do salão' },
      { tipo: 'contato', subtipo: 'ligacao', texto: 'Ligou para confirmar a data' },
      { tipo: 'proposta', subtipo: 'whatsapp', dados: { valor: 32000 } },
      { tipo: 'proposta', subtipo: 'presencial', dados: { valor: 30000 } },
      { tipo: 'proposta', subtipo: 'email', dados: { valor: null } },
      { tipo: 'proposta', subtipo: 'outro', dados: {} },
      { tipo: 'interacao', subtipo: 'reuniao', texto: 'Reunião com os noivos' },
      { tipo: 'interacao', subtipo: 'ligacao', texto: 'Ligação antiga', dados: { interacao_id: 'i-1', apagada_em: '2026-09-29T14:00:00Z', apagada_por_nome: 'Rui' } },
    ]));
    expect(titulos()).toEqual([
      'Anotação',
      'WhatsApp',
      'Ligação',
      'Proposta enviada por WhatsApp · R$ 32.000,00',
      'Proposta entregue em mãos · R$ 30.000,00',
      'Proposta enviada por e-mail',
      'Proposta enviada',
      'Reunião',
      'Ligação',
    ]);
    expect(screen.getByText('Cliente pediu o cardápio vegano')).toBeInTheDocument();
    expect(screen.getByText('Apagada do cadastro do cliente por Rui')).toBeInTheDocument();
    expect(screen.getAllByTestId('titulo-do-evento')[8]).toHaveClass('text-muted-foreground');
  });

  it('compromisso: marcou, pedido, confirmou, remarcou, feita com a leitura, falta e cancelou', () => {
    // sáb 03/10 14h e seg 05/10 10h, em Brasília.
    const base = { tipo: 'degustacao_individual', inicio: '2026-10-03T17:00:00Z' };
    montar(aoLongoDoDia([
      { tipo: 'compromisso', subtipo: 'marcado', dados: base },
      { tipo: 'compromisso', subtipo: 'pedido', dados: base },
      { tipo: 'compromisso', subtipo: 'confirmado', dados: base },
      { tipo: 'compromisso', subtipo: 'remarcado', dados: { ...base, inicio: '2026-10-05T13:00:00Z', de_inicio: '2026-10-03T17:00:00Z' } },
      { tipo: 'compromisso', subtipo: 'realizado', dados: { ...base, classificacao: 'quente' }, texto: 'Gostou · Quer fechar' },
      { tipo: 'compromisso', subtipo: 'realizado', dados: { tipo: 'follow_up', inicio: '2026-09-29T13:00:00Z' } },
      // Tipo que a tela não conhece: "Compromisso", também masculino.
      { tipo: 'compromisso', subtipo: 'realizado', dados: {} },
      { tipo: 'compromisso', subtipo: 'nao_compareceu', dados: base },
      { tipo: 'compromisso', subtipo: 'cancelado', dados: base },
    ]));
    expect(titulos()).toEqual([
      'Marcou degustação individual para sáb 03/10 14h',
      'Pedido de degustação individual para sáb 03/10 14h',
      'Confirmou degustação individual de sáb 03/10 14h',
      'Remarcou degustação individual: sáb 03/10 14h → seg 05/10 10h',
      'Degustação individual feita Quente',
      'Follow up feito',
      'Compromisso feito',
      'Não compareceu: degustação individual de sáb 03/10 14h',
      'Cancelou degustação individual de sáb 03/10 14h',
    ]);
    // A leitura quente com a cor da agenda (terracota), e o resultado no corpo.
    expect(screen.getByText('Quente')).toHaveClass('bg-terracota/10', 'text-terracota');
    expect(screen.getByText('Gostou · Quer fechar')).toBeInTheDocument();
  });
});

describe('HistoricoDoNegocio: o cartão da mesma transação', () => {
  it('a falta e a etapa que voltou viram um cartão só, com a pessoa em cima e o automático embaixo', () => {
    const quando = '2026-09-29T17:32:00Z';
    montar([
      // Na ordem em que o banco pode devolver: o empate no instante não diz nada.
      evento({ tipo: 'etapa', dados: { de: 'visita', para: 'qualificado' }, origem: 'automatico', transacao: 900, ocorrida_em: quando }),
      evento({ tipo: 'compromisso', subtipo: 'nao_compareceu', dados: { tipo: 'degustacao_individual', inicio: '2026-09-29T13:00:00Z' }, transacao: 900, ocorrida_em: quando }),
      // Outra transação: outro cartão.
      evento({ tipo: 'nota', texto: 'Vou ligar amanhã', transacao: 901, ocorrida_em: '2026-09-29T16:00:00Z' }),
      // Mesma transação, outra pessoa: também outro cartão.
      evento({ tipo: 'nota', texto: 'Anotei também', transacao: 901, ocorrida_em: '2026-09-29T16:00:00Z', autor_usuario_id: 'u-2', autor_nome: 'Rui Chef', autor_cargo: 'Gerente' }),
    ]);
    const itens = screen.getAllByTestId('item-do-historico');
    expect(itens).toHaveLength(3);
    const cartao = itens[0];
    expect(within(cartao).getAllByTestId('titulo-do-evento').map((t) => limpo(t.textContent))).toEqual([
      'Não compareceu: degustação individual de hoje 10h',
      'Etapa: Degustação ou visita → Qualificado Automático',
    ]);
    // Uma autoria só, a de quem deu a baixa.
    expect(within(cartao).getAllByTestId('autoria').map((t) => limpo(t.textContent))).toEqual(['Patrícia Nogueira · Comercial · 14:32']);
  });

  it('sem transação (o histórico antigo) nada se junta', () => {
    const quando = '2026-09-29T17:32:00Z';
    montar([
      evento({ tipo: 'etapa', dados: { de: 'novo', para: 'proposta' }, ocorrida_em: quando }),
      evento({ tipo: 'campo', subtipo: 'valor_estimado', dados: { de: 1, para: 2 }, ocorrida_em: quando }),
    ]);
    expect(screen.getAllByTestId('item-do-historico')).toHaveLength(2);
  });
});

describe('HistoricoDoNegocio: a autoria', () => {
  it('nome e cargo, o assistente do WhatsApp, o automático, o sistema e o sem autor', () => {
    montar(aoLongoDoDia([
      { tipo: 'nota', texto: 'a' },
      { tipo: 'contato', subtipo: 'whatsapp', texto: 'b', origem: 'ia', autor_usuario_id: null, autor_nome: null, autor_cargo: null },
      { tipo: 'etapa', dados: { de: 'qualificado', para: 'visita' }, origem: 'automatico', autor_nome: 'Rui Chef', autor_cargo: 'Gerente' },
      { tipo: 'etapa', dados: { de: null, para: 'novo' }, origem: 'sistema', autor_usuario_id: null, autor_nome: null, autor_cargo: null },
      { tipo: 'nota', texto: 'c', autor_usuario_id: null, autor_nome: null, autor_cargo: null },
    ]));
    expect(autorias()).toEqual([
      'Patrícia Nogueira · Comercial · 10:04',
      'Assistente do WhatsApp · 10:03 IA',
      'Rui Chef · Gerente · 10:02 Automático',
      'Sistema · 10:01',
      'Autor não registrado · 10:00',
    ]);
  });

  it('registrado bem depois de acontecer: a hora diz quando foi gravado', () => {
    montar([evento({ tipo: 'contato', subtipo: 'ligacao', texto: 'Ligou ontem', ocorrida_em: '2026-09-28T13:00:00Z', criado_em: '2026-09-29T14:30:00Z' })]);
    expect(screen.getByText('10:00')).toHaveAttribute('title', 'Registrado em 29/09/2026 às 11:30');
  });
});

describe('HistoricoDoNegocio: os dias', () => {
  it('Hoje, Ontem, o dia da semana e o ano quando não é o deste, sempre em Brasília', () => {
    montar([
      evento({ tipo: 'nota', texto: 'hoje', ocorrida_em: '2026-09-29T17:32:00Z' }),
      evento({ tipo: 'nota', texto: 'ontem', ocorrida_em: '2026-09-28T12:00:00Z' }),
      // 23:30 de quarta em Brasília é 02:30Z de quinta.
      evento({ tipo: 'nota', texto: 'de noite', ocorrida_em: '2026-09-24T02:30:00Z' }),
      evento({ tipo: 'nota', texto: 'ano passado', ocorrida_em: '2025-12-20T15:00:00Z' }),
    ]);
    expect(screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent))
      .toEqual(['Registrar no histórico', 'Hoje', 'Ontem', 'Qua 23/09', 'Sáb 20/12/2025']);
    const quarta = screen.getByRole('region', { name: 'Qua 23/09' });
    expect(within(quarta).getByText('de noite')).toBeInTheDocument();
    expect(within(quarta).getByTestId('autoria')).toHaveTextContent('23:30');
  });
});

describe('HistoricoDoNegocio: o registro', () => {
  const registrar = () => screen.getByRole('button', { name: 'Registrar' });

  it('anotação: não registra vazio; registra o texto sem espaço sobrando e limpa', async () => {
    const { invalidar } = montar();
    expect(registrar()).toBeDisabled();
    const caixa = screen.getByPlaceholderText('O que aconteceu?');
    fireEvent.change(caixa, { target: { value: '   ' } });
    expect(registrar()).toBeDisabled();
    // Nem pelo atalho do teclado.
    fireEvent.keyDown(caixa, { key: 'Enter', ctrlKey: true });
    expect(store.registrarNoHistorico).not.toHaveBeenCalled();

    fireEvent.change(caixa, { target: { value: '  Cliente pediu o cardápio vegano  ' } });
    fireEvent.click(registrar());

    await waitFor(() => expect(store.registrarNoHistorico).toHaveBeenCalledTimes(1));
    const payload = store.registrarNoHistorico.mock.calls[0][0];
    expect(payload).toEqual({
      empresa_id: 'emp-1', lead_id: 'lead-1', tipo: 'nota', subtipo: null,
      texto: 'Cliente pediu o cardápio vegano', dados: {},
    });
    expect(payload).not.toHaveProperty('ocorrida_em');
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Registrado no histórico'));
    expect(invalidar).toHaveBeenCalledWith({ queryKey: ['crm', 'leads', 'historico', 'lead-1'] });
    expect(screen.getByPlaceholderText('O que aconteceu?')).toHaveValue('');
  });

  it('contato: o canal é obrigatório e vai no subtipo', async () => {
    montar();
    fireEvent.click(screen.getByRole('radio', { name: 'Contato' }));
    fireEvent.change(screen.getByPlaceholderText('Como foi o contato?'), { target: { value: 'Confirmou os convidados' } });
    expect(registrar()).toBeDisabled();
    expect(registrar()).toHaveAttribute('title', 'Preencha os campos com borda vermelha');
    // O canal que falta já aparece em vermelho, sem precisar tentar registrar.
    expect(screen.getByRole('radiogroup', { name: 'Canal' })).toHaveAttribute('aria-invalid', 'true');
    fireEvent.click(screen.getByRole('radio', { name: 'Ligação' }));
    expect(screen.getByRole('radiogroup', { name: 'Canal' })).not.toHaveAttribute('aria-invalid');
    expect(screen.getByRole('radio', { name: 'Ligação' })).toHaveAttribute('aria-checked', 'true');
    // Com o canal e sem o texto também não dá: o contato precisa dizer como foi.
    const caixa = screen.getByPlaceholderText('Como foi o contato?');
    fireEvent.change(caixa, { target: { value: '  ' } });
    expect(registrar()).toBeDisabled();
    fireEvent.change(caixa, { target: { value: 'Confirmou os convidados' } });
    fireEvent.click(registrar());
    await waitFor(() => expect(store.registrarNoHistorico).toHaveBeenCalled());
    expect(store.registrarNoHistorico.mock.calls[0][0]).toMatchObject({
      tipo: 'contato', subtipo: 'ligacao', texto: 'Confirmou os convidados', dados: {},
    });
  });

  it('proposta: já vem com o valor do negócio, o texto é opcional e o valor digitado vale', async () => {
    montar();
    fireEvent.click(screen.getByRole('radio', { name: 'Proposta enviada' }));
    const valor = screen.getByDisplayValue('32.000,00');
    fireEvent.click(screen.getByRole('radio', { name: 'E-mail' }));
    expect(registrar()).toBeEnabled();
    fireEvent.click(registrar());
    await waitFor(() => expect(store.registrarNoHistorico).toHaveBeenCalledTimes(1));
    expect(store.registrarNoHistorico.mock.calls[0][0]).toMatchObject({
      tipo: 'proposta', subtipo: 'email', texto: null, dados: { valor: 32000 },
    });

    // Depois de registrar o tipo continua, e o resto volta ao começo.
    await waitFor(() => expect(screen.getByRole('radio', { name: 'E-mail' })).toHaveAttribute('aria-checked', 'false'));
    fireEvent.click(screen.getByRole('radio', { name: 'Em mãos' }));
    fireEvent.change(valor, { target: { value: '3250000' } });
    fireEvent.change(screen.getByPlaceholderText('O que foi enviado (opcional)'), { target: { value: 'Cardápio 2 com bebidas' } });
    fireEvent.click(registrar());
    await waitFor(() => expect(store.registrarNoHistorico).toHaveBeenCalledTimes(2));
    expect(store.registrarNoHistorico.mock.calls[1][0]).toMatchObject({
      tipo: 'proposta', subtipo: 'presencial', texto: 'Cardápio 2 com bebidas', dados: { valor: 32500 },
    });
  });

  it('outra data e hora: vai no fuso de Brasília; no futuro não deixa', async () => {
    montar();
    fireEvent.change(screen.getByPlaceholderText('O que aconteceu?'), { target: { value: 'Ligou de manhã' } });
    fireEvent.click(screen.getByRole('button', { name: 'Outra data e hora' }));
    // O rótulo é da hora, e não do "i" do horário de Brasília ao lado dele.
    const hora = screen.getByLabelText('Hora *');
    expect(hora).toHaveAttribute('placeholder', 'Ex.: 14:30');
    // Abre no agora de Brasília.
    expect(hora).toHaveValue('12:00');

    fireEvent.change(hora, { target: { value: '23:00' } });
    expect(screen.getByRole('alert')).toHaveTextContent('A data e a hora não podem ficar no futuro');
    expect(registrar()).toBeDisabled();

    fireEvent.change(hora, { target: { value: '09:30' } });
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    fireEvent.click(registrar());
    await waitFor(() => expect(store.registrarNoHistorico).toHaveBeenCalled());
    expect(store.registrarNoHistorico.mock.calls[0][0]).toMatchObject({
      tipo: 'nota', ocorrida_em: '2026-09-29T09:30:00-03:00',
    });
  });

  it('o rascunho não some ao fechar e abrir de novo', () => {
    const { remontar } = montar();
    fireEvent.click(screen.getByRole('radio', { name: 'Contato' }));
    fireEvent.click(screen.getByRole('radio', { name: 'WhatsApp' }));
    fireEvent.change(screen.getByPlaceholderText('Como foi o contato?'), { target: { value: 'Pediu para ligar depois' } });
    remontar();
    expect(screen.getByRole('radio', { name: 'Contato' })).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByRole('radio', { name: 'WhatsApp' })).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByPlaceholderText('Como foi o contato?')).toHaveValue('Pediu para ligar depois');
  });

  it('o erro do banco aparece; a tabela que ainda não existe tem frase própria', async () => {
    store.registrarNoHistorico.mockRejectedValueOnce({ code: 'PGRST205', message: "Could not find the table 'public.lead_evento' in the schema cache" });
    montar();
    fireEvent.change(screen.getByPlaceholderText('O que aconteceu?'), { target: { value: 'Teste' } });
    fireEvent.click(registrar());
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('O histórico ainda não está ligado neste banco.'));
    // O rascunho fica para tentar de novo.
    expect(screen.getByPlaceholderText('O que aconteceu?')).toHaveValue('Teste');

    // Outro erro: o título em português e o motivo do banco embaixo.
    store.registrarNoHistorico.mockRejectedValueOnce({ code: '42501', message: 'new row violates row-level security policy for table "lead_evento"' });
    fireEvent.click(registrar());
    await waitFor(() => expect(toast.error).toHaveBeenLastCalledWith('Não foi possível registrar', {
      description: 'new row violates row-level security policy for table "lead_evento"',
    }));
    expect(toast.success).not.toHaveBeenCalled();
  });

  it('sem podeEditar não aparece o registro, mas a dica continua', () => {
    montar([evento({ tipo: 'nota', texto: 'Oi' })], { podeEditar: false });
    expect(screen.queryByRole('region', { name: 'Registrar no histórico' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Registrar' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Sobre o histórico' })).toBeInTheDocument();
  });
});

describe('HistoricoDoNegocio: os filtros', () => {
  it('mostram a contagem, somem quando zerados e filtram a linha do tempo', () => {
    montar(aoLongoDoDia([
      { tipo: 'nota', texto: 'a' },
      { tipo: 'nota', texto: 'b' },
      { tipo: 'contato', subtipo: 'ligacao', texto: 'c' },
      { tipo: 'interacao', subtipo: 'whatsapp', texto: 'd' },
      { tipo: 'etapa', dados: { de: 'novo', para: 'proposta' } },
      { tipo: 'etapa', dados: { de: null, para: 'novo' } },
      { tipo: 'campo', subtipo: 'pax_estimado', dados: { de: 100, para: 120 } },
      { tipo: 'proposta', subtipo: 'whatsapp', dados: { valor: 1000 } },
    ]));
    const grupo = screen.getByRole('group', { name: 'Filtrar o histórico' });
    expect(within(grupo).getAllByRole('button').map((b) => limpo(b.textContent))).toEqual([
      'Tudo 8', 'Anotações e contatos 4', 'Etapas 2', 'Valores e dados 1', 'Propostas 1',
    ]);
    expect(within(grupo).getByRole('button', { name: /^Tudo/ })).toHaveAttribute('aria-pressed', 'true');

    fireEvent.click(within(grupo).getByRole('button', { name: /^Etapas/ }));
    expect(within(grupo).getByRole('button', { name: /^Etapas/ })).toHaveAttribute('aria-pressed', 'true');
    expect(titulos()).toEqual(['Etapa: Novo lead → Cardápio e orçamento', 'Negócio criado em Novo lead']);

    fireEvent.click(within(grupo).getByRole('button', { name: /^Anotações e contatos/ }));
    expect(titulos()).toEqual(['Anotação', 'Anotação', 'Ligação', 'WhatsApp']);
  });
});

describe('HistoricoDoNegocio: os estados', () => {
  it('carregando, vazio e erro', () => {
    estado.historico = { data: undefined, isLoading: true, isError: false, error: null, refetch: () => Promise.resolve() };
    const qc = new QueryClient();
    const { rerender } = render(
      <QueryClientProvider client={qc}>
        <HistoricoDoNegocio leadId="lead-1" empresaId="emp-1" valorDoNegocio={null} podeEditar={false} />
      </QueryClientProvider>,
    );
    expect(screen.getByRole('status', { name: 'Carregando o histórico' })).toBeInTheDocument();

    const de = (h: typeof estado.historico) => {
      estado.historico = h;
      rerender(
        <QueryClientProvider client={qc}>
          <HistoricoDoNegocio leadId="lead-1" empresaId="emp-1" valorDoNegocio={null} podeEditar />
        </QueryClientProvider>,
      );
    };
    de({ data: [], isLoading: false, isError: false, error: null, refetch: () => Promise.resolve() });
    expect(screen.getByText('Nada registrado ainda')).toBeInTheDocument();

    de({ data: undefined, isLoading: false, isError: true, error: { message: 'rede caiu' }, refetch: () => Promise.resolve() });
    expect(screen.getByText('Não foi possível carregar o histórico deste negócio.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Tentar de novo' })).toBeInTheDocument();

    // A migração ainda não foi aplicada: nem o registro aparece, porque não teria onde gravar.
    de({ data: undefined, isLoading: false, isError: true, error: { code: '42P01', message: 'relation "public.lead_evento" does not exist' }, refetch: () => Promise.resolve() });
    expect(screen.getByText('O histórico ainda não está ligado neste banco.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Registrar' })).not.toBeInTheDocument();
  });
});

// ── Os arquivos ───────────────────────────────────────────────────────────

/** Um arquivo de mentira: o tamanho vem de fora, sem precisar de 10 MB de conteúdo. */
function arquivo(nome: string, tipo: string, tamanho = 2048): File {
  const f = new File(['x'], nome, { type: tipo, lastModified: 1_700_000_000_000 });
  Object.defineProperty(f, 'size', { value: tamanho });
  return f;
}

const escolher = (...files: File[]) => fireEvent.change(screen.getByTestId('entrada-de-arquivo'), { target: { files } });

const nomesEscolhidos = () => {
  const lista = screen.queryByRole('list', { name: 'Arquivos escolhidos' });
  return lista ? within(lista).getAllByRole('listitem').map((li) => li.querySelector('[title]')?.textContent) : [];
};

const anexo = (nome: string, mime = 'application/pdf', tamanho = 1024): AnexoDoHistorico => ({
  caminho: `emp-1/negocio/lead-1/${nome}`, nome, tamanho, mime,
});

/** Uma promessa que o teste resolve na hora que quiser. */
function adiada<T>() {
  let resolver!: (v: T) => void;
  let rejeitar!: (e: unknown) => void;
  const promessa = new Promise<T>((res, rej) => { resolver = res; rejeitar = rej; });
  return { promessa, resolver, rejeitar };
}

describe('HistoricoDoNegocio: o documento', () => {
  const registrar = () => screen.getByRole('button', { name: 'Registrar' });

  it('exige o tipo e o arquivo, o texto é opcional e vai com subtipo e dados.anexos', async () => {
    montar();
    fireEvent.click(screen.getByRole('radio', { name: 'Documento' }));
    expect(screen.getByRole('radio', { name: 'Documento' })).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByPlaceholderText('Do que é o documento (opcional)')).toBeInTheDocument();
    // No documento o arquivo tem lugar próprio: o "Anexar arquivo" do rodapé sai.
    expect(screen.queryByRole('button', { name: 'Anexar arquivo' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Escolher arquivo' })).toBeInTheDocument();

    expect(registrar()).toBeDisabled();
    expect(registrar()).toHaveAttribute('title', 'Preencha os campos com borda vermelha');
    fireEvent.click(screen.getByRole('radio', { name: 'Contrato' }));
    expect(screen.getByRole('radio', { name: 'Contrato' })).toHaveAttribute('aria-checked', 'true');
    expect(registrar()).toBeDisabled();
    expect(registrar()).toHaveAttribute('title', 'Preencha os campos com borda vermelha');

    const contrato = arquivo('Contrato assinado.pdf', 'application/pdf', 250_000);
    escolher(contrato);
    expect(nomesEscolhidos()).toEqual(['Contrato assinado.pdf']);
    expect(limpo(screen.getByRole('list', { name: 'Arquivos escolhidos' }).textContent)).toBe('Contrato assinado.pdf 244 KB');
    expect(registrar()).toBeEnabled();

    // Tirar o arquivo volta a exigir.
    fireEvent.click(screen.getByRole('button', { name: 'Tirar Contrato assinado.pdf' }));
    expect(nomesEscolhidos()).toEqual([]);
    expect(registrar()).toHaveAttribute('title', 'Preencha os campos com borda vermelha');

    escolher(contrato);
    fireEvent.click(registrar());
    await waitFor(() => expect(store.registrarNoHistorico).toHaveBeenCalledTimes(1));
    expect(store.enviarAnexoDoHistorico).toHaveBeenCalledWith('emp-1', 'lead-1', contrato);
    expect(store.registrarNoHistorico.mock.calls[0][0]).toEqual({
      empresa_id: 'emp-1', lead_id: 'lead-1', tipo: 'documento', subtipo: 'contrato', texto: null,
      dados: { anexos: [subido('emp-1', 'lead-1', contrato)] },
    });
    // Registrado: os arquivos saem da tela e o tipo continua.
    await waitFor(() => expect(nomesEscolhidos()).toEqual([]));
    expect(screen.getByRole('radio', { name: 'Documento' })).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByRole('radio', { name: 'Contrato' })).toHaveAttribute('aria-checked', 'false');
    expect(toast.success).toHaveBeenCalledWith('Registrado no histórico');
  });

  it('anexar avisa e não deixa entrar: tipo errado, acima de 10 MB, vazio e mais de 5', () => {
    montar();
    fireEvent.click(screen.getByRole('radio', { name: 'Documento' }));
    escolher(
      arquivo('planilha.xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'),
      arquivo('escaneado.pdf', 'application/pdf', 10_485_761),
      arquivo('vazio.pdf', 'application/pdf', 0),
      arquivo('ok.pdf', 'application/pdf'),
    );
    expect(toast.error).toHaveBeenCalledWith('Só dá para anexar PDF ou foto (JPG, PNG, WEBP ou HEIC)', { description: 'Ficou de fora: planilha.xlsx' });
    expect(toast.error).toHaveBeenCalledWith('Cada arquivo pode ter até 10 MB', { description: 'Ficou de fora: escaneado.pdf' });
    expect(toast.error).toHaveBeenCalledWith('O arquivo está vazio', { description: 'Ficou de fora: vazio.pdf' });
    expect(nomesEscolhidos()).toEqual(['ok.pdf']);

    // Exatamente 10 MB entra; o que passa de 5 fica de fora, com os nomes.
    toast.error.mockClear();
    escolher(
      arquivo('limite.pdf', 'application/pdf', 10_485_760),
      arquivo('a.jpg', 'image/jpeg'),
      arquivo('b.png', 'image/png'),
      arquivo('c.webp', 'image/webp'),
      arquivo('d.heic', 'image/heic'),
      arquivo('e.pdf', 'application/pdf'),
    );
    expect(nomesEscolhidos()).toEqual(['ok.pdf', 'limite.pdf', 'a.jpg', 'b.png', 'c.webp']);
    expect(toast.error).toHaveBeenCalledTimes(1);
    expect(toast.error).toHaveBeenCalledWith('Dá para anexar até 5 arquivos por registro', { description: 'Ficaram de fora: d.heic, e.pdf' });
    // Cheio, o "Anexar outro" some.
    expect(screen.queryByRole('button', { name: /Anexar outro/ })).not.toBeInTheDocument();
  });

  it('arrastar o arquivo para cima do registro também anexa, com a mesma conferência', () => {
    montar();
    const registro = screen.getByRole('region', { name: 'Registrar no histórico' });
    const pdf = arquivo('orcamento.pdf', 'application/pdf');
    const dataTransfer = { types: ['Files'], files: [pdf, arquivo('video.mp4', 'video/mp4')], dropEffect: 'none' };
    fireEvent.dragOver(registro, { dataTransfer });
    expect(registro).toHaveClass('border-primary/60');
    fireEvent.drop(registro, { dataTransfer });
    expect(registro).not.toHaveClass('border-primary/60');
    expect(nomesEscolhidos()).toEqual(['orcamento.pdf']);
    expect(toast.error).toHaveBeenCalledWith('Só dá para anexar PDF ou foto (JPG, PNG, WEBP ou HEIC)', { description: 'Ficou de fora: video.mp4' });
  });

  it('o mesmo arquivo duas vezes entra uma vez; a foto HEIC sem tipo entra pela extensão', () => {
    montar();
    const planta = arquivo('planta.pdf', 'application/pdf');
    escolher(planta);
    escolher(planta, arquivo('IMG_0001.HEIC', ''));
    expect(nomesEscolhidos()).toEqual(['planta.pdf', 'IMG_0001.HEIC']);
    expect(toast.error).not.toHaveBeenCalled();
  });

  it('trocar de tipo não perde os arquivos escolhidos', () => {
    montar();
    fireEvent.change(screen.getByPlaceholderText('O que aconteceu?'), { target: { value: 'Planta do salão' } });
    escolher(arquivo('planta.pdf', 'application/pdf'));

    fireEvent.click(screen.getByRole('radio', { name: 'Documento' }));
    expect(nomesEscolhidos()).toEqual(['planta.pdf']);
    // O arquivo já conta para o documento; falta só o tipo.
    expect(registrar()).toHaveAttribute('title', 'Preencha os campos com borda vermelha');
    expect(screen.queryByRole('button', { name: 'Escolher arquivo' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Anexar outro/ })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('radio', { name: 'Contato' }));
    expect(nomesEscolhidos()).toEqual(['planta.pdf']);
    expect(screen.getByRole('button', { name: 'Anexar arquivo' })).toBeInTheDocument();
    expect(screen.getByPlaceholderText('Como foi o contato?')).toHaveValue('Planta do salão');
  });

  it('o foco não se perde: do "Escolher arquivo" para o "Anexar outro", do X tirado para o do lado', () => {
    montar();
    fireEvent.click(screen.getByRole('radio', { name: 'Documento' }));
    screen.getByRole('button', { name: 'Escolher arquivo' }).focus();
    escolher(arquivo('a.pdf', 'application/pdf'), arquivo('b.pdf', 'application/pdf'));
    // O "Escolher arquivo" saiu da tela com o foco nele.
    expect(document.activeElement).toBe(screen.getByRole('button', { name: /Anexar outro/ }));

    const tirarA = screen.getByRole('button', { name: 'Tirar a.pdf' });
    tirarA.focus();
    fireEvent.click(tirarA);
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Tirar b.pdf' }));
    fireEvent.click(screen.getByRole('button', { name: 'Tirar b.pdf' }));
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Escolher arquivo' }));
  });
});

describe('HistoricoDoNegocio: anexar na anotação, no contato e na proposta', () => {
  const registrar = () => screen.getByRole('button', { name: /^(Registrar|Enviando)/ });

  it('sobe os arquivos um por um antes de registrar e manda dados.anexos com o que a subida devolveu', async () => {
    const primeiro = adiada<AnexoDoHistorico>();
    const segundo = adiada<AnexoDoHistorico>();
    store.enviarAnexoDoHistorico
      .mockImplementationOnce(() => primeiro.promessa)
      .mockImplementationOnce(() => segundo.promessa);
    const { invalidar } = montar();
    fireEvent.change(screen.getByPlaceholderText('O que aconteceu?'), { target: { value: 'Mandou a planta do salão' } });
    expect(screen.getByRole('button', { name: 'Anexar arquivo' })).toBeInTheDocument();
    const planta = arquivo('planta.pdf', 'application/pdf');
    const foto = arquivo('salao.jpg', 'image/jpeg', 3_200_000);
    escolher(planta, foto);
    expect(nomesEscolhidos()).toEqual(['planta.pdf', 'salao.jpg']);

    fireEvent.click(registrar());
    await waitFor(() => expect(registrar()).toHaveTextContent('Enviando 1 de 2…'));
    expect(registrar()).toBeDisabled();
    // Enquanto sobe, nada de tirar arquivo.
    expect(screen.getByRole('button', { name: 'Tirar planta.pdf' })).toBeDisabled();
    expect(store.registrarNoHistorico).not.toHaveBeenCalled();

    primeiro.resolver(subido('emp-1', 'lead-1', planta));
    await waitFor(() => expect(registrar()).toHaveTextContent('Enviando 2 de 2…'));
    expect(store.registrarNoHistorico).not.toHaveBeenCalled();
    segundo.resolver(subido('emp-1', 'lead-1', foto));

    await waitFor(() => expect(store.registrarNoHistorico).toHaveBeenCalledTimes(1));
    expect(store.enviarAnexoDoHistorico.mock.calls).toEqual([['emp-1', 'lead-1', planta], ['emp-1', 'lead-1', foto]]);
    expect(Math.max(...store.enviarAnexoDoHistorico.mock.invocationCallOrder))
      .toBeLessThan(store.registrarNoHistorico.mock.invocationCallOrder[0]);
    expect(store.registrarNoHistorico.mock.calls[0][0]).toEqual({
      empresa_id: 'emp-1', lead_id: 'lead-1', tipo: 'nota', subtipo: null, texto: 'Mandou a planta do salão',
      dados: { anexos: [subido('emp-1', 'lead-1', planta), subido('emp-1', 'lead-1', foto)] },
    });
    await waitFor(() => expect(nomesEscolhidos()).toEqual([]));
    expect(registrar()).toHaveTextContent('Registrar');
    expect(invalidar).toHaveBeenCalledWith({ queryKey: ['crm', 'leads', 'historico', 'lead-1'] });
    expect(store.apagarAnexoOrfao).not.toHaveBeenCalled();
  });

  it('enviando: um clique só vale, e o resto do registro fica parado até acabar', async () => {
    const subida = adiada<AnexoDoHistorico>();
    store.enviarAnexoDoHistorico.mockImplementationOnce(() => subida.promessa);
    montar();
    const caixa = screen.getByPlaceholderText('O que aconteceu?');
    fireEvent.change(caixa, { target: { value: 'Com a planta' } });
    const planta = arquivo('planta.pdf', 'application/pdf');
    escolher(planta);

    fireEvent.click(registrar());
    await waitFor(() => expect(registrar()).toHaveTextContent('Enviando…'));
    fireEvent.click(registrar());
    fireEvent.keyDown(caixa, { key: 'Enter', ctrlKey: true });
    expect(store.enviarAnexoDoHistorico).toHaveBeenCalledTimes(1);

    // O que se mexesse agora não iria no registro e sumiria com a limpeza.
    expect(caixa).toHaveAttribute('readonly');
    expect(screen.getByRole('radio', { name: 'Contato' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Outra data e hora' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Anexar arquivo' })).toBeDisabled();

    // O arquivo arrastado agora é recusado, mas o arrasto é cancelado: sem
    // isso o navegador abriria o arquivo no lugar do sistema.
    const registro = screen.getByRole('region', { name: 'Registrar no histórico' });
    const dataTransfer = { types: ['Files'], files: [arquivo('outro.pdf', 'application/pdf')], dropEffect: 'copy' };
    expect(fireEvent.dragOver(registro, { dataTransfer })).toBe(false);
    expect(dataTransfer.dropEffect).toBe('none');
    expect(registro).not.toHaveClass('border-primary/60');
    fireEvent.drop(registro, { dataTransfer });
    expect(nomesEscolhidos()).toEqual(['planta.pdf']);

    subida.resolver(subido('emp-1', 'lead-1', planta));
    await waitFor(() => expect(store.registrarNoHistorico).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(caixa).not.toHaveAttribute('readonly'));
    expect(screen.getByRole('radio', { name: 'Contato' })).toBeEnabled();
    expect(store.enviarAnexoDoHistorico).toHaveBeenCalledTimes(1);
  });

  it('tirar o último arquivo da anotação leva o foco para o "Anexar arquivo"', () => {
    montar();
    escolher(arquivo('planta.pdf', 'application/pdf'));
    const tirar = screen.getByRole('button', { name: 'Tirar planta.pdf' });
    tirar.focus();
    fireEvent.click(tirar);
    expect(nomesEscolhidos()).toEqual([]);
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Anexar arquivo' }));
  });

  it('a proposta leva o valor e os anexos juntos', async () => {
    montar();
    fireEvent.click(screen.getByRole('radio', { name: 'Proposta enviada' }));
    fireEvent.click(screen.getByRole('radio', { name: 'E-mail' }));
    const pdf = arquivo('Proposta Ana e Leo.pdf', 'application/pdf');
    escolher(pdf);
    fireEvent.click(registrar());
    await waitFor(() => expect(store.registrarNoHistorico).toHaveBeenCalledTimes(1));
    expect(store.registrarNoHistorico.mock.calls[0][0]).toMatchObject({
      tipo: 'proposta', subtipo: 'email', dados: { valor: 32000, anexos: [subido('emp-1', 'lead-1', pdf)] },
    });
  });

  it('se o registro falha, apaga os arquivos que subiram e deixa tudo para tentar de novo', async () => {
    store.registrarNoHistorico.mockRejectedValueOnce({ code: '23514', message: 'O arquivo precisa estar no storage deste negócio' });
    montar();
    fireEvent.click(screen.getByRole('radio', { name: 'Documento' }));
    fireEvent.click(screen.getByRole('radio', { name: 'Comprovante' }));
    const sinal = arquivo('sinal.pdf', 'application/pdf');
    const pix = arquivo('pix.png', 'image/png');
    escolher(sinal, pix);
    fireEvent.click(registrar());

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Não foi possível registrar', {
      description: 'O arquivo precisa estar no storage deste negócio',
    }));
    await waitFor(() => expect(store.apagarAnexoOrfao).toHaveBeenCalledTimes(2));
    expect(store.apagarAnexoOrfao.mock.calls.map((c) => c[0])).toEqual([
      'emp-1/negocio/lead-1/sinal.pdf', 'emp-1/negocio/lead-1/pix.png',
    ]);
    expect(toast.success).not.toHaveBeenCalled();
    // Os escolhidos e o tipo ficam, para tentar de novo.
    expect(nomesEscolhidos()).toEqual(['sinal.pdf', 'pix.png']);
    expect(screen.getByRole('radio', { name: 'Comprovante' })).toHaveAttribute('aria-checked', 'true');
    expect(registrar()).toBeEnabled();
  });

  it('se a subida de um arquivo falha, apaga os que já subiram e nem tenta registrar', async () => {
    store.enviarAnexoDoHistorico
      .mockImplementationOnce(async (e: string, l: string, f: File) => subido(e, l, f))
      .mockRejectedValueOnce({ message: 'The object exceeded the maximum allowed size' });
    montar();
    fireEvent.change(screen.getByPlaceholderText('O que aconteceu?'), { target: { value: 'Fotos do salão' } });
    escolher(arquivo('frente.jpg', 'image/jpeg'), arquivo('fundo.jpg', 'image/jpeg'));
    fireEvent.click(registrar());

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Não foi possível enviar o arquivo', {
      description: 'fundo.jpg: The object exceeded the maximum allowed size',
    }));
    await waitFor(() => expect(store.apagarAnexoOrfao).toHaveBeenCalledWith('emp-1/negocio/lead-1/frente.jpg'));
    expect(store.apagarAnexoOrfao).toHaveBeenCalledTimes(1);
    expect(store.registrarNoHistorico).not.toHaveBeenCalled();
    expect(screen.getByPlaceholderText('O que aconteceu?')).toHaveValue('Fotos do salão');
  });

  it('o banco sem a migração dos anexos grava a anotação sem eles: avisa e apaga os arquivos soltos', async () => {
    // O gatilho de hoje reconstrói dados como {} na anotação, sem erro.
    store.registrarNoHistorico.mockImplementationOnce(async (p: Record<string, unknown>) => ({ id: 'novo', ...p, dados: {} }));
    montar();
    fireEvent.change(screen.getByPlaceholderText('O que aconteceu?'), { target: { value: 'Com a planta' } });
    escolher(arquivo('planta.pdf', 'application/pdf'));
    fireEvent.click(registrar());
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Registrado, mas sem os arquivos', {
      description: 'Este banco ainda não guarda arquivos no histórico.',
    }));
    await waitFor(() => expect(store.apagarAnexoOrfao).toHaveBeenCalledWith('emp-1/negocio/lead-1/planta.pdf'));
    expect(toast.success).not.toHaveBeenCalled();
    // A anotação foi gravada: o rascunho limpa como sempre.
    expect(screen.getByPlaceholderText('O que aconteceu?')).toHaveValue('');
  });

  it('o rascunho guarda o texto, mas não os arquivos (File não vira JSON)', () => {
    const { remontar } = montar();
    fireEvent.change(screen.getByPlaceholderText('O que aconteceu?'), { target: { value: 'Com foto' } });
    escolher(arquivo('salao.jpg', 'image/jpeg'));
    expect(nomesEscolhidos()).toEqual(['salao.jpg']);
    remontar();
    expect(screen.getByPlaceholderText('O que aconteceu?')).toHaveValue('Com foto');
    expect(nomesEscolhidos()).toEqual([]);
  });
});

describe('HistoricoDoNegocio: os arquivos na linha do tempo', () => {
  it('o título do documento, com o tipo e quantos arquivos', () => {
    montar(aoLongoDoDia([
      { tipo: 'documento', subtipo: 'contrato', texto: 'Assinado pelos noivos', dados: { anexos: [anexo('contrato.pdf')] } },
      { tipo: 'documento', subtipo: 'comprovante', dados: { anexos: [anexo('sinal.pdf'), anexo('pix.jpg', 'image/jpeg')] } },
      { tipo: 'documento', subtipo: 'foto', dados: { anexos: [anexo('salao.heic', 'image/heic')] } },
      { tipo: 'documento', subtipo: 'outro', dados: { anexos: [anexo('outro.pdf')] } },
    ]));
    expect(titulos()).toEqual([
      'Contrato: documento anexado',
      'Comprovante: 2 documentos anexados',
      'Foto: documento anexado',
      'Documento anexado',
    ]);
    expect(screen.getByText('Assinado pelos noivos')).toBeInTheDocument();
  });

  it('aba bloqueada de vez vira aviso com o botão Abrir arquivo, que abre no toque dele', async () => {
    const abrir = vi.spyOn(window, 'open').mockReturnValue(null);
    try {
      montar([evento({
        tipo: 'documento', subtipo: 'contrato', texto: null,
        dados: { anexos: [anexo('Contrato.pdf', 'application/pdf', 2048)] },
      })]);
      fireEvent.click(screen.getByRole('button', { name: 'Abrir Contrato.pdf' }));
      await waitFor(() => expect(toast).toHaveBeenCalledWith('O navegador bloqueou a aba nova', expect.objectContaining({
        action: expect.objectContaining({ label: 'Abrir arquivo' }),
      })));
      const { action } = (toast as unknown as ReturnType<typeof vi.fn>).mock.calls[0][1] as { action: { onClick: () => void } };
      action.onClick();
      expect(abrir).toHaveBeenLastCalledWith('https://assinada.test/emp-1/negocio/lead-1/Contrato.pdf', '_blank', 'noopener');
      expect(toast.error).not.toHaveBeenCalled();
    } finally {
      abrir.mockRestore();
    }
  });

  it('o chip do anexo abre a aba já no toque e aponta para a URL assinada; o erro vira aviso', async () => {
    // A aba em branco que o toque abre (iPhone): ela recebe o endereço depois.
    const aba = { opener: {} as unknown, closed: false, location: { href: '' }, close: vi.fn(), document: { title: '', body: { textContent: '' } } };
    const abrir = vi.spyOn(window, 'open').mockReturnValue(aba as unknown as Window);
    try {
      montar([evento({
        tipo: 'proposta', subtipo: 'email', texto: 'Cardápio 2',
        dados: { valor: 1000, anexos: [anexo('Proposta Ana e Leo.pdf', 'application/pdf', 1_536_000)] },
      })]);
      const chip = screen.getByRole('button', { name: 'Abrir Proposta Ana e Leo.pdf' });
      expect(chip).toHaveAttribute('title', 'Proposta Ana e Leo.pdf');
      expect(limpo(chip.textContent)).toBe('Proposta Ana e Leo.pdf 1,5 MB');

      fireEvent.click(chip);
      // Abre no próprio toque, antes de a URL chegar.
      expect(abrir).toHaveBeenCalledWith('', '_blank');
      await waitFor(() => expect(aba.location.href).toBe('https://assinada.test/emp-1/negocio/lead-1/Proposta Ana e Leo.pdf'));
      expect(aba.opener).toBeNull();
      expect(store.urlDoDocumento).toHaveBeenCalledWith('emp-1/negocio/lead-1/Proposta Ana e Leo.pdf');

      store.urlDoDocumento.mockRejectedValueOnce(new Error('Object not found'));
      fireEvent.click(chip);
      await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Não foi possível abrir o arquivo', { description: 'Object not found' }));
      // A aba em branco daquele toque fecha: não sobra aba vazia.
      expect(aba.close).toHaveBeenCalledTimes(1);
    } finally {
      abrir.mockRestore();
    }
  });

  it('o filtro Documentos conta o documento e tudo o que tem anexo', () => {
    montar(aoLongoDoDia([
      { tipo: 'documento', subtipo: 'contrato', dados: { anexos: [anexo('contrato.pdf')] } },
      { tipo: 'nota', texto: 'Foto do salão', dados: { anexos: [anexo('salao.jpg', 'image/jpeg')] } },
      { tipo: 'nota', texto: 'Sem arquivo' },
      { tipo: 'proposta', subtipo: 'email', dados: { valor: 1000 } },
      // Anexo sem caminho não conta: não teria o que abrir.
      { tipo: 'contato', subtipo: 'ligacao', texto: 'Ligou', dados: { anexos: [{ nome: 'quebrado.pdf' }] } },
    ]));
    const grupo = screen.getByRole('group', { name: 'Filtrar o histórico' });
    expect(within(grupo).getAllByRole('button').map((b) => limpo(b.textContent))).toEqual([
      'Tudo 5', 'Anotações e contatos 3', 'Propostas 1', 'Documentos 2',
    ]);
    fireEvent.click(within(grupo).getByRole('button', { name: /^Documentos/ }));
    expect(titulos()).toEqual(['Contrato: documento anexado', 'Anotação']);
    expect(screen.getAllByRole('button', { name: /^Abrir / }).map((b) => b.getAttribute('aria-label')))
      .toEqual(['Abrir contrato.pdf', 'Abrir salao.jpg']);
  });
});

describe('Anexos: o tipo, o nome e a subida', () => {
  it('mimeDoAnexo: os cinco, o jpg fora do padrão, o HEIC sem tipo e o resto recusado', () => {
    expect(mimeDoAnexo({ name: 'a.pdf', type: 'application/pdf' })).toBe('application/pdf');
    expect(mimeDoAnexo({ name: 'a.jpg', type: 'image/jpg' })).toBe('image/jpeg');
    expect(mimeDoAnexo({ name: 'IMG.HEIC', type: '' })).toBe('image/heic');
    expect(mimeDoAnexo({ name: 'scan.pdf', type: 'application/octet-stream' })).toBe('application/pdf');
    expect(mimeDoAnexo({ name: 'sem-extensao', type: '' })).toBeNull();
    expect(mimeDoAnexo({ name: 'a.gif', type: 'image/gif' })).toBeNull();
    // A extensão só vale quando o navegador não diz o tipo.
    expect(mimeDoAnexo({ name: 'disfarce.pdf', type: 'text/html' })).toBeNull();
  });

  it('formatTamanho: a casa decimal com vírgula, como se escreve em português', () => {
    expect(formatTamanho(0)).toBe('');
    expect(formatTamanho(512)).toBe('512 B');
    expect(formatTamanho(250_000)).toBe('244 KB');
    expect(formatTamanho(1_536_000)).toBe('1,5 MB');
    expect(formatTamanho(10_485_760)).toBe('10 MB');
  });

  it('nomeDoAnexo: apara, corta em 200 sem perder a extensão e dá nome ao vazio', () => {
    expect(nomeDoAnexo('  contrato.pdf  ', 'application/pdf')).toBe('contrato.pdf');
    expect(nomeDoAnexo('   ', 'image/png')).toBe('arquivo.png');
    const longo = nomeDoAnexo(`${'a'.repeat(300)}.pdf`, 'application/pdf');
    expect(longo).toHaveLength(200);
    expect(longo.endsWith('.pdf')).toBe(true);
  });

  it('enviarAnexoDoHistorico sobe no caminho que o banco exige; apagarAnexoOrfao engole o erro', async () => {
    const real = await vi.importActual<typeof import('@/lib/crm-store')>('@/lib/crm-store');
    const f = arquivo('Foto do Salão.JPEG', 'image/jpeg', 4096);
    const a = await real.enviarAnexoDoHistorico('emp-1', 'lead-1', f);
    expect(storage.from).toHaveBeenCalledWith('crm-documentos');
    expect(a.caminho).toMatch(/^emp-1\/negocio\/lead-1\/[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.jpg$/);
    expect(a).toMatchObject({ nome: 'Foto do Salão.JPEG', tamanho: 4096, mime: 'image/jpeg' });
    expect(storage.upload).toHaveBeenCalledWith(a.caminho, f, { contentType: 'image/jpeg', upsert: false });

    await expect(real.enviarAnexoDoHistorico('emp-1', 'lead-1', arquivo('a.gif', 'image/gif'))).rejects.toThrow('Só dá para anexar PDF ou foto');

    const console_ = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      storage.remove.mockResolvedValueOnce({ error: { message: 'new row violates row-level security policy' } });
      await expect(real.apagarAnexoOrfao(a.caminho)).resolves.toBeUndefined();
      expect(storage.remove).toHaveBeenCalledWith([a.caminho]);
      expect(console_).toHaveBeenCalled();
    } finally {
      console_.mockRestore();
    }
  });
});

// ── A etapa atual no topo ─────────────────────────────────────────────────

/** 11:02 em Brasília, de hoje (29/09/2026). */
const TROCA = '2026-09-29T14:02:00Z';

const trocaDeEtapa = (para: string | null, ocorrida_em: string, extra: Partial<EventoDoNegocio> = {}) =>
  evento({ tipo: 'etapa', dados: { de: 'novo', para }, ocorrida_em, ...extra });

describe('HistoricoDoNegocio: a etapa atual no topo', () => {
  const faixa = () => screen.getByRole('region', { name: 'Etapa atual' });
  /** As duas linhas da faixa, uma depois da outra, como o leitor de tela lê. */
  const textoDaFaixa = () => limpo(Array.from(faixa().querySelectorAll('p')).map((p) => p.textContent).join(' '));
  const semFaixa = () => expect(screen.queryByRole('region', { name: 'Etapa atual' })).not.toBeInTheDocument();

  it('mostra a etapa, desde quando e quem trocou antes do registro; a linha do tempo fica como está', () => {
    const { refetch } = montar([
      // O mais recente não é a troca: a faixa acha a troca no meio do resto.
      evento({ tipo: 'nota', texto: 'Mandei o cardápio', ocorrida_em: '2026-09-29T14:40:00Z' }),
      evento({ tipo: 'proposta', subtipo: 'whatsapp', dados: { valor: 32000 }, ocorrida_em: '2026-09-29T14:30:00Z' }),
      evento({
        tipo: 'etapa', dados: { de: 'qualificado', para: 'proposta' }, ocorrida_em: TROCA,
        autor_nome: 'Regra 3', autor_cargo: 'Suporte Regra 3',
      }),
      evento({ tipo: 'etapa', dados: { de: null, para: 'novo' }, ocorrida_em: '2026-09-28T12:00:00Z' }),
    ], { etapaAtual: 'proposta', etapaDesde: TROCA });

    expect(textoDaFaixa()).toBe('Etapa atual Cardápio e orçamento Desde hoje às 11:02 · Regra 3 · Suporte Regra 3');
    // O nome em destaque como na autoria; a bolinha na cor da etapa.
    expect(within(faixa()).getByText('Regra 3')).toHaveClass('font-medium');
    expect(faixa().querySelector('[aria-hidden]')).toHaveClass('bg-petrol/50');
    expect(faixa().querySelector('time')).toHaveAttribute('datetime', TROCA);
    // Antes do registro.
    const registro = screen.getByRole('region', { name: 'Registrar no histórico' });
    expect(faixa().compareDocumentPosition(registro) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // A linha do tempo não mudou.
    expect(titulos()).toEqual([
      'Anotação',
      'Proposta enviada por WhatsApp · R$ 32.000,00',
      'Etapa: Qualificado → Cardápio e orçamento',
      'Negócio criado em Novo lead',
    ]);
    expect(refetch).not.toHaveBeenCalled();
  });

  it('o dia como no resto da aba: ontem, o dia da semana e o ano quando não é o deste', () => {
    const casos: [string, string][] = [
      ['2026-09-28T21:15:00Z', 'Desde ontem às 18:15'],
      ['2026-09-15T18:20:00Z', 'Desde ter 15/09 às 15:20'],
      ['2025-12-20T15:00:00Z', 'Desde sáb 20/12/2025 às 12:00'],
    ];
    for (const [quando, esperado] of casos) {
      const { unmount } = montar([trocaDeEtapa('proposta', quando)], { etapaAtual: 'proposta', etapaDesde: quando });
      expect(limpo(screen.getByTestId('etapa-atual-desde').textContent)).toBe(`${esperado} · Patrícia Nogueira · Comercial`);
      unmount();
    }
  });

  it('a IA, o automático e o sistema, com os mesmos selos da autoria', () => {
    const casos: [Partial<EventoDoNegocio>, string, string | null, string | null][] = [
      [
        { origem: 'ia', autor_usuario_id: null, autor_nome: null, autor_cargo: null },
        'Desde hoje às 11:02 · Assistente do WhatsApp IA', 'IA', 'bg-petrol/10',
      ],
      [
        { origem: 'automatico', autor_nome: 'Rui Chef', autor_cargo: 'Gerente' },
        'Desde hoje às 11:02 · Rui Chef · Gerente Automático', 'Automático', 'bg-muted',
      ],
      [
        { origem: 'sistema', autor_usuario_id: null, autor_nome: null, autor_cargo: null },
        'Desde hoje às 11:02 · Sistema', null, null,
      ],
    ];
    for (const [origem, esperado, selo, cor] of casos) {
      const { unmount } = montar([trocaDeEtapa('qualificado', TROCA, origem)], { etapaAtual: 'qualificado', etapaDesde: TROCA });
      expect(limpo(screen.getByTestId('etapa-atual-desde').textContent)).toBe(esperado);
      if (selo) expect(within(faixa()).getByText(selo)).toHaveClass(cor!);
      unmount();
    }
  });

  it('perdido: a etapa em vermelho e o motivo na segunda linha', () => {
    montar(
      [evento({ tipo: 'etapa', dados: { de: 'negociacao', para: 'perdido', motivo_perda: 'Preço' }, ocorrida_em: TROCA })],
      { etapaAtual: 'perdido', etapaDesde: TROCA },
    );
    expect(textoDaFaixa()).toBe('Etapa atual Perdido Desde hoje às 11:02 · Patrícia Nogueira · Comercial · Motivo: Preço');
    expect(faixa().querySelector('.text-destructive')).toHaveTextContent('Perdido');
    expect(screen.getByTestId('etapa-atual-desde')).toHaveTextContent('Motivo: Preço');
  });

  it('duas trocas na mesma transação: a faixa mostra a etapa final, não a de passagem', () => {
    // crm_dar_baixa com a falta e a próxima degustação: quem deu a baixa leva
    // de Degustação ou visita para Qualificado e o gatilho do compromisso novo
    // leva de volta (automático), com o mesmo now() e a mesma transação.
    const mesma = { ocorrida_em: TROCA, criado_em: TROCA, transacao: 77 };
    const { refetch } = montar([
      evento({ tipo: 'etapa', dados: { de: 'visita', para: 'qualificado' }, ...mesma }),
      evento({ tipo: 'etapa', dados: { de: 'qualificado', para: 'visita' }, origem: 'automatico', ...mesma }),
    ], { etapaAtual: 'visita', etapaDesde: TROCA });

    expect(textoDaFaixa()).toBe('Etapa atual Degustação ou visita Desde hoje às 11:02 · Patrícia Nogueira · Comercial Automático');
    expect(refetch).not.toHaveBeenCalled();
    // A linha do tempo fica na ordem de sempre: o que a pessoa fez em cima e o
    // automático embaixo, com o selo dele.
    expect(titulos()).toEqual([
      'Etapa: Degustação ou visita → Qualificado',
      'Etapa: Qualificado → Degustação ou visita Automático',
    ]);
  });

  it('a etapa gravada é mais nova que a troca do histórico: vale ela sem o quem; pede o histórico de novo uma vez', () => {
    const antiga = trocaDeEtapa('proposta', TROCA, { autor_nome: 'Regra 3', autor_cargo: 'Suporte Regra 3' });
    const { refetch, redesenhar } = montar([antiga], { etapaAtual: 'qualificado', etapaDesde: '2026-09-29T14:30:00Z' });
    expect(textoDaFaixa()).toBe('Etapa atual Qualificado');
    // O "desde" e o "quem" seriam da troca de antes: ficam de fora.
    expect(screen.queryByTestId('etapa-atual-desde')).not.toBeInTheDocument();
    expect(refetch).toHaveBeenCalledTimes(1);

    // Mexer na aba não pede de novo.
    fireEvent.click(screen.getByRole('button', { name: /^Etapas/ }));
    expect(refetch).toHaveBeenCalledTimes(1);

    // A troca nova chegou: a faixa ganha o quando e o quem.
    estado.historico = {
      ...estado.historico,
      data: [trocaDeEtapa('qualificado', '2026-09-29T14:30:00Z', { autor_nome: 'Rui Chef', autor_cargo: 'Gerente' }), antiga],
    };
    redesenhar();
    expect(textoDaFaixa()).toBe('Etapa atual Qualificado Desde hoje às 11:30 · Rui Chef · Gerente');
    expect(refetch).toHaveBeenCalledTimes(1);
  });

  it('sem troca de etapa no histórico: só a etapa gravada, sem pedir de novo', () => {
    const { refetch, unmount } = montar([evento({ tipo: 'nota', texto: 'Oi' })], { etapaAtual: 'negociacao', etapaDesde: TROCA });
    expect(textoDaFaixa()).toBe('Etapa atual Negociação');
    expect(screen.queryByTestId('etapa-atual-desde')).not.toBeInTheDocument();
    expect(refetch).not.toHaveBeenCalled();
    unmount();

    // Nem com o histórico vazio a etapa some.
    montar([], { etapaAtual: 'negociacao', etapaDesde: TROCA });
    expect(textoDaFaixa()).toBe('Etapa atual Negociação');
    expect(screen.getByText('Nada registrado ainda')).toBeInTheDocument();
  });

  it('sem a etapa gravada e sem troca no histórico, não há faixa', () => {
    const { unmount } = montar([]);
    semFaixa();
    unmount();
    montar([evento({ tipo: 'nota', texto: 'Oi' })]);
    semFaixa();
  });

  it('carregando, com erro e desligado: sem faixa', () => {
    const qc = new QueryClient();
    const ui = () => (
      <QueryClientProvider client={qc}>
        <HistoricoDoNegocio leadId="lead-1" empresaId="emp-1" valorDoNegocio={null} podeEditar etapaAtual="proposta" etapaDesde={TROCA} />
      </QueryClientProvider>
    );
    estado.historico = { data: undefined, isLoading: true, isError: false, error: null, refetch: () => Promise.resolve() };
    const { rerender } = render(ui());
    semFaixa();

    // O erro com o que já tinha vindo: o quem e o quando podiam ser de antes.
    estado.historico = { data: [trocaDeEtapa('proposta', TROCA)], isLoading: false, isError: true, error: { message: 'rede caiu' }, refetch: () => Promise.resolve() };
    rerender(ui());
    expect(screen.getByText('Não foi possível carregar o histórico deste negócio.')).toBeInTheDocument();
    semFaixa();

    estado.historico = {
      data: undefined, isLoading: false, isError: true,
      error: { code: '42P01', message: 'relation "public.lead_evento" does not exist' }, refetch: () => Promise.resolve(),
    };
    rerender(ui());
    expect(screen.getByText('O histórico ainda não está ligado neste banco.')).toBeInTheDocument();
    semFaixa();
  });

  it('a aba assina o ao vivo só deste negócio e solta o canal ao fechar', () => {
    const { unmount } = montar();
    expect(realtime.channel).toHaveBeenCalledTimes(1);
    expect(realtime.channel.mock.calls[0][0]).toContain('lead-1');
    expect(realtime.canal.on).toHaveBeenCalledWith(
      'postgres_changes',
      expect.objectContaining({ schema: 'public', table: 'lead_evento', filter: 'lead_id=eq.lead-1' }),
      expect.any(Function),
    );
    unmount();
    expect(realtime.removeChannel).toHaveBeenCalledWith(realtime.canal);
  });
});

describe('etapaAtualDoHistorico', () => {
  it('vale a troca de etapa mais recente, não o evento mais recente', () => {
    const nova = trocaDeEtapa('qualificado', '2026-09-29T14:30:00Z');
    const lista = [
      evento({ tipo: 'nota', texto: 'depois', ocorrida_em: '2026-09-29T14:50:00Z' }),
      trocaDeEtapa('proposta', TROCA),
      nova,
    ];
    expect(etapaAtualDoHistorico(lista)).toEqual({ etapa: 'qualificado', evento: nova });
  });

  it('no empate do instante, a mesma ordem da linha do tempo: o gravado depois, depois a transação maior', () => {
    const primeiro = trocaDeEtapa('proposta', TROCA, { criado_em: TROCA });
    const depois = trocaDeEtapa('qualificado', TROCA, { criado_em: '2026-09-29T14:02:05Z' });
    expect(etapaAtualDoHistorico([depois, primeiro]).evento).toBe(depois);
    expect(etapaAtualDoHistorico([primeiro, depois]).evento).toBe(depois);

    const t1 = trocaDeEtapa('proposta', TROCA, { transacao: 10 });
    const t2 = trocaDeEtapa('visita', TROCA, { transacao: 11 });
    expect(etapaAtualDoHistorico([t1, t2]).etapa).toBe('visita');
  });

  it('sem a etapa gravada, ou com a mesma da troca, vale a troca', () => {
    const troca = trocaDeEtapa('proposta', TROCA);
    expect(etapaAtualDoHistorico([troca])).toEqual({ etapa: 'proposta', evento: troca });
    expect(etapaAtualDoHistorico([troca], null, null)).toEqual({ etapa: 'proposta', evento: troca });
    // A mesma etapa, mesmo com o desde bem mais novo (o negócio foi e voltou).
    expect(etapaAtualDoHistorico([troca], 'proposta', '2026-09-29T15:00:00Z')).toEqual({ etapa: 'proposta', evento: troca });
  });

  it('a gravada é de outra etapa e mais velha que a troca: vale a troca', () => {
    const troca = trocaDeEtapa('proposta', TROCA);
    expect(etapaAtualDoHistorico([troca], 'novo', '2026-09-29T13:00:00Z')).toEqual({ etapa: 'proposta', evento: troca });
  });

  it('a gravada é de outra etapa e mais nova que a troca, passando de 1 s: vale ela, sem evento', () => {
    const troca = trocaDeEtapa('proposta', TROCA);
    expect(etapaAtualDoHistorico([troca], 'qualificado', '2026-09-29T14:02:01.001Z')).toEqual({ etapa: 'qualificado', evento: null });
    expect(etapaAtualDoHistorico([troca], 'perdido', '2026-09-29T15:00:00Z')).toEqual({ etapa: 'perdido', evento: null });
  });

  it('dentro de 1 s, ou sem o desde, vale a troca', () => {
    const troca = trocaDeEtapa('proposta', TROCA);
    expect(etapaAtualDoHistorico([troca], 'qualificado', '2026-09-29T14:02:01.000Z').evento).toBe(troca);
    expect(etapaAtualDoHistorico([troca], 'qualificado', null).evento).toBe(troca);
    expect(etapaAtualDoHistorico([troca], 'qualificado').evento).toBe(troca);
    expect(etapaAtualDoHistorico([troca], 'qualificado', 'não é data').evento).toBe(troca);
  });

  it('sem troca no histórico vale a gravada sozinha; sem as duas, nada', () => {
    const nota = evento({ tipo: 'nota', texto: 'Oi' });
    expect(etapaAtualDoHistorico([nota], 'negociacao', TROCA)).toEqual({ etapa: 'negociacao', evento: null });
    expect(etapaAtualDoHistorico([], 'negociacao')).toEqual({ etapa: 'negociacao', evento: null });
    expect(etapaAtualDoHistorico([nota])).toBeNull();
    expect(etapaAtualDoHistorico([])).toBeNull();
  });

  it('a troca que não diz para onde foi não conta', () => {
    const boa = trocaDeEtapa('proposta', TROCA);
    const semPara = trocaDeEtapa(null, '2026-09-29T14:30:00Z');
    expect(etapaAtualDoHistorico([semPara, boa])).toEqual({ etapa: 'proposta', evento: boa });
    expect(etapaAtualDoHistorico([semPara], 'novo')).toEqual({ etapa: 'novo', evento: null });
  });

  describe('duas trocas na mesma transação (o mesmo now())', () => {
    const mesma = { ocorrida_em: TROCA, criado_em: TROCA, transacao: 77 };
    const troca = (de: string, para: string, extra: Partial<EventoDoNegocio> = {}) =>
      evento({ tipo: 'etapa', dados: { de, para }, ...mesma, ...extra });

    it('a falta com a próxima degustação: a gravada decide, na ordem que vier', () => {
      const volta = troca('visita', 'qualificado');
      const avanco = troca('qualificado', 'visita', { origem: 'automatico' });
      for (const lista of [[volta, avanco], [avanco, volta]]) {
        expect(etapaAtualDoHistorico(lista, 'visita', TROCA)).toEqual({ etapa: 'visita', evento: avanco });
        expect(etapaAtualDoHistorico(lista, 'qualificado', TROCA)).toEqual({ etapa: 'qualificado', evento: volta });
      }
    });

    it('sem a gravada, segue a corrente: fica a troca para onde nenhuma outra do empate saiu; o id não decide', () => {
      const ia = { origem: 'ia' as const, autor_usuario_id: null, autor_nome: null, autor_cargo: null };
      for (const [a, b] of [['ev-a', 'ev-b'], ['ev-b', 'ev-a']]) {
        const lista = [troca('novo', 'qualificado', { id: a, ...ia }), troca('qualificado', 'visita', { id: b, ...ia })];
        expect(etapaAtualDoHistorico(lista).etapa).toBe('visita');
        expect(etapaAtualDoHistorico(lista, 'visita', TROCA).etapa).toBe('visita');
      }
    });

    it('foi e voltou: a gravada decide; sem ela, a ordem da linha do tempo', () => {
      const ida = troca('proposta', 'negociacao');
      const volta = troca('negociacao', 'proposta', { origem: 'automatico' });
      expect(etapaAtualDoHistorico([ida, volta], 'proposta', TROCA).evento).toBe(volta);
      expect(etapaAtualDoHistorico([volta, ida], 'negociacao', TROCA).evento).toBe(ida);
      expect(etapaAtualDoHistorico([volta, ida]).evento).toBe(ida);
    });

    it('de outra transação não é empate: vale a ordem da linha do tempo', () => {
      const antes = troca('novo', 'qualificado', { transacao: 10 });
      const depois = troca('proposta', 'novo', { transacao: 11 });
      expect(etapaAtualDoHistorico([antes, depois]).evento).toBe(depois);
      expect(etapaAtualDoHistorico([antes, depois], 'qualificado', TROCA).evento).toBe(depois);
    });
  });
});

// Quantas mensagens cada conversa tem sem ler (14/10/2026): o número no
// círculo da lista e a soma na aba "Não lidas".
//
// O que este teste guarda:
//   1. a contagem sai de UMA chamada da RPC por página, com os ids da página
//      (no máximo 200), e entra em cada linha;
//   2. a função que ainda não existe no banco (migração não aplicada) ou que
//      falha não derruba a lista: as linhas ficam sem número (o círculo de
//      sempre), e a sessão para de pedir à função que não existe;
//   3. a linha mostra o número no círculo, "99+" acima de 99, e só o círculo
//      sem a contagem; marcar como lida zera o número junto;
//   4. a aba "Não lidas" soma as mensagens quando todas as não lidas têm número;
//   5. o texto da migração 20261014120000 (sem banco).
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, type InfiniteData } from '@tanstack/react-query';

const banco = vi.hoisted(() => ({
  conversas: [] as object[],
  rpc: vi.fn(async (_fn: string, _args: unknown): Promise<{ data: unknown; error: unknown }> => ({ data: [], error: null })),
}));

vi.mock('@/integrations/supabase/client', () => {
  function construtor(tabela: string) {
    const b: Record<string, unknown> = {};
    const passa = () => b;
    ['select', 'not', 'or', 'in', 'order', 'limit', 'eq', 'is'].forEach((k) => { b[k] = passa; });
    b.then = (ok: (r: unknown) => unknown, erro: (e: unknown) => unknown) => Promise.resolve({
      data: tabela === 'whatsapp_conversa' ? banco.conversas : [],
      error: null,
    }).then(ok, erro);
    return b;
  }
  return {
    supabase: {},
    db: () => ({ from: construtor, rpc: banco.rpc }),
    cal: () => ({}),
  };
});

import ListaDeConversas from '@/components/conversas/ListaDeConversas';
import {
  LIMITE_CONTAGEM, chavesConversas, contagemDasAbas, contarNaoLidas, esquecerColunasNovas, esquecerContagem,
  marcarLidaNoCache, numeroDoCirculo, paginaDeConversas,
  type ConversaComLeitura, type NumeroWhatsApp,
} from '@/lib/conversas';

const AGORA = new Date(2026, 9, 14, 16, 0);
const em = (dia: number, hora: number, min = 0) => new Date(2026, 9, dia, hora, min).toISOString();

function conversa(p: Partial<ConversaComLeitura> & { id: string }): ConversaComLeitura {
  return {
    empresa_id: 'emp-1', numero_id: 'num-1', jid: `${p.id}@s.whatsapp.net`,
    telefone: null, lid: null, nome_contato: null, cliente_id: null, lead_id: null, estado: 'equipe',
    assumida_por: null, assumida_em: null, ultima_mensagem_em: em(14, 10), ultima_mensagem_previa: 'Oi',
    ultima_do_cliente_em: em(14, 10), ultima_do_cliente_recebida_em: em(14, 10), ultima_da_equipe_em: null,
    existia_antes: false, ignorada: false, criado_em: em(1, 10), lida_ate: null,
    ...p,
  };
}

beforeEach(() => {
  esquecerContagem();
  esquecerColunasNovas();
  banco.rpc.mockReset();
  banco.rpc.mockResolvedValue({ data: [], error: null });
  banco.conversas = [];
});

describe('contarNaoLidas', () => {
  it('uma chamada com os ids, no máximo 200; devolve o número de cada conversa', async () => {
    banco.rpc.mockResolvedValue({ data: [{ conversa_id: 'a', qtd: 3 }, { conversa_id: 'b', qtd: 0 }], error: null });
    const ids = Array.from({ length: 250 }, (_, i) => `id-${i}`);
    expect(await contarNaoLidas(['a', 'b'])).toEqual({ a: 3, b: 0 });
    await contarNaoLidas(ids);
    expect(banco.rpc).toHaveBeenCalledTimes(2);
    expect(banco.rpc).toHaveBeenLastCalledWith('whatsapp_contar_nao_lidas', { p_conversas: ids.slice(0, LIMITE_CONTAGEM) });
  });

  it('página vazia nem chama', async () => {
    expect(await contarNaoLidas([])).toBeNull();
    expect(banco.rpc).not.toHaveBeenCalled();
  });

  it('a função ainda não existe no banco: null, e a sessão para de pedir', async () => {
    banco.rpc.mockResolvedValue({ data: null, error: { code: 'PGRST202', message: 'Could not find the function' } });
    expect(await contarNaoLidas(['a'])).toBeNull();
    expect(await contarNaoLidas(['a'])).toBeNull();
    expect(banco.rpc).toHaveBeenCalledTimes(1);
  });

  it('outro erro (rede, permissão): null, mas tenta de novo na próxima página', async () => {
    banco.rpc.mockResolvedValueOnce({ data: null, error: { code: '42501', message: 'permission denied' } });
    expect(await contarNaoLidas(['a'])).toBeNull();
    banco.rpc.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    expect(await contarNaoLidas(['a'])).toBeNull();
    banco.rpc.mockResolvedValueOnce({ data: [{ conversa_id: 'a', qtd: 2 }], error: null });
    expect(await contarNaoLidas(['a'])).toEqual({ a: 2 });
  });
});

describe('paginaDeConversas com a contagem', () => {
  it('uma chamada da RPC por página, e o número entra em cada linha', async () => {
    banco.conversas = [conversa({ id: 'a' }), conversa({ id: 'b' }), conversa({ id: 'c' })];
    banco.rpc.mockResolvedValue({ data: [{ conversa_id: 'a', qtd: 4 }, { conversa_id: 'b', qtd: 0 }], error: null });
    const pagina = await paginaDeConversas();
    expect(banco.rpc).toHaveBeenCalledTimes(1);
    expect(banco.rpc).toHaveBeenCalledWith('whatsapp_contar_nao_lidas', { p_conversas: ['a', 'b', 'c'] });
    expect(pagina.map((c) => c.nao_lidas)).toEqual([4, 0, undefined]);
  });

  it('a função que falha não derruba a lista: as linhas vêm sem número', async () => {
    banco.conversas = [conversa({ id: 'a' })];
    banco.rpc.mockResolvedValue({ data: null, error: { code: '42883', message: 'function does not exist' } });
    const pagina = await paginaDeConversas();
    expect(pagina).toHaveLength(1);
    expect(pagina[0].nao_lidas).toBeUndefined();
  });

  it('marcar como lida zera o número no cache (e quem não tinha número segue sem)', () => {
    const qc = new QueryClient();
    const chave = chavesConversas.lista('emp-1', 'todas', '', null);
    qc.setQueryData<InfiniteData<ConversaComLeitura[]>>(chave, {
      pages: [[conversa({ id: 'a', nao_lidas: 5 }), conversa({ id: 'b' })]], pageParams: [null],
    });
    marcarLidaNoCache(qc, 'emp-1', 'a');
    marcarLidaNoCache(qc, 'emp-1', 'b');
    const [a, b] = qc.getQueryData<InfiniteData<ConversaComLeitura[]>>(chave)!.pages[0];
    expect(a.nao_lidas).toBe(0);
    expect('nao_lidas' in b).toBe(false);
  });
});

describe('o número no círculo da lista', () => {
  const NUMERO: NumeroWhatsApp = {
    id: 'num-1', empresa_id: 'emp-1', telefone: '551133334444', nome_perfil: 'Buffet', status: 'conectado',
    status_em: em(14, 8), status_motivo: null, robo_ligado: false, checklist_aceito_em: em(1, 7),
    criado_em: em(1, 7), atualizado_em: em(14, 8),
  };
  const montar = (conversas: ConversaComLeitura[]) => render(
    <MemoryRouter>
      <ListaDeConversas conversas={conversas} numero={NUMERO} filtro="todas" onFiltro={() => {}} busca="" onBusca={() => {}} agora={AGORA} />
    </MemoryRouter>,
  );
  const linha = (nome: string) => screen.getByText(nome).closest('a') as HTMLAnchorElement;

  it('mostra quantas mensagens; "99+" acima de 99; sem a contagem, só o círculo', () => {
    montar([
      conversa({ id: 'a', nome_contato: 'Ana', nao_lidas: 3 }),
      conversa({ id: 'b', nome_contato: 'Bia', nao_lidas: 100 }),
      conversa({ id: 'c', nome_contato: 'Caio', nao_lidas: 1 }),
      conversa({ id: 'd', nome_contato: 'Duda' }),
    ]);
    expect(within(linha('Ana')).getByRole('img', { name: '3 mensagens não lidas' })).toHaveTextContent('3');
    expect(within(linha('Bia')).getByRole('img', { name: '99+ mensagens não lidas' })).toHaveTextContent('99+');
    expect(within(linha('Caio')).getByRole('img', { name: '1 mensagem não lida' })).toHaveTextContent('1');
    const semNumero = within(linha('Duda')).getByRole('img', { name: 'Não lida' });
    expect(semNumero).toBeEmptyDOMElement();
  });

  it('conversa lida não mostra número, mesmo que a contagem ainda diga outro', () => {
    montar([conversa({ id: 'a', nome_contato: 'Ana', lida_ate: em(14, 11), nao_lidas: 2 })]);
    expect(within(linha('Ana')).queryByRole('img', { name: /não lida/ })).toBeNull();
  });

  it('a aba "Não lidas" soma as mensagens quando todas têm número', () => {
    montar([conversa({ id: 'a', nome_contato: 'Ana', nao_lidas: 3 }), conversa({ id: 'b', nome_contato: 'Bia', nao_lidas: 2 })]);
    expect(within(screen.getByRole('group', { name: 'Filtrar as conversas' })).getByTitle('Não lidas')).toHaveTextContent('Não lidas5');
  });

  it('numeroDoCirculo', () => {
    expect(numeroDoCirculo(1)).toBe('1');
    expect(numeroDoCirculo(99)).toBe('99');
    expect(numeroDoCirculo(100)).toBe('99+');
  });
});

describe('contagemDasAbas com o número de mensagens', () => {
  it('soma; com alguma sem número, volta a contar conversas; a do teto (100) vira "pelo menos"', () => {
    const lista = (cs: ConversaComLeitura[]) => ({ conversas: cs, temMais: false });
    expect(contagemDasAbas('todas', lista([conversa({ id: 'a', nao_lidas: 3 }), conversa({ id: 'b', nao_lidas: 7 })])).nao_lidas).toBe('10');
    expect(contagemDasAbas('todas', lista([conversa({ id: 'a', nao_lidas: 3 }), conversa({ id: 'b' })])).nao_lidas).toBe('2');
    expect(contagemDasAbas('todas', lista([conversa({ id: 'a', nao_lidas: 100 })])).nao_lidas).toBe('99+');
    expect(contagemDasAbas('todas', lista([conversa({ id: 'a', nao_lidas: 40 }), conversa({ id: 'b', nao_lidas: 100 })])).nao_lidas).toBe('99+');
    expect(contagemDasAbas('todas', lista([conversa({ id: 'a', nao_lidas: 3 })])).todas).toBe('1');
  });
});

describe('a migração 20261014120000 (texto do SQL, sem banco)', () => {
  const ler = (c: string) => readFileSync(join(process.cwd(), c), 'utf8').replace(/\r\n/g, '\n');
  const sql = ler('supabase/migrations/20261014120000_central_conversas_nao_lidas.sql');
  const rollback = ler('supabase/migrations/ROLLBACK-20261014120000_central_conversas_nao_lidas.sql');
  const semComentarios = sql.split('\n').map((l) => l.replace(/--.*$/, '')).join('\n');
  const funcao = semComentarios.slice(
    semComentarios.indexOf('create or replace function public.whatsapp_contar_nao_lidas('),
    semComentarios.indexOf('$fn$;') + 5,
  );
  const TRAVESSAO = String.fromCharCode(0x2014);

  it('segue o padrão: lock_timeout antes de tudo, sem travessão, recarrega o PostgREST no fim', () => {
    expect(sql).not.toContain(TRAVESSAO);
    const trava = sql.indexOf("set local lock_timeout = '5s';");
    expect(trava).toBeGreaterThan(-1);
    expect(trava).toBeLessThan(sql.search(/^(alter|create|drop|revoke|grant|insert|update|delete|do) /m));
    expect(sql.trimEnd().endsWith("notify pgrst, 'reload schema';")).toBe(true);
    expect(sql).toContain("raise exception 'Aplique antes: %'");
  });

  it('a função só lê, com o buffet de quem chama e nunca de parâmetro', () => {
    expect(funcao).toContain('security definer');
    expect(funcao).toContain("set search_path to 'public'");
    expect(funcao).toContain('stable');
    expect(funcao).toContain('private.empresa_conversas()');
    expect(funcao).toContain('join buffet b on b.empresa_id = c.empresa_id');
    expect(funcao).not.toMatch(/\b(insert|update|delete)\b/i);
    expect(semComentarios).not.toContain('e_admin');
  });

  it('a conta: mensagens do cliente fora do histórico que chegaram depois da leitura da própria pessoa', () => {
    expect(funcao).toContain("m.autor = 'cliente'");
    expect(funcao).toContain('not m.do_historico');
    expect(funcao).toContain("m.recebida_em > coalesce(l.lida_ate, '-infinity'::timestamptz)");
    expect(funcao).toContain('l.usuario_id = auth.uid()');
  });

  it('limitada: até 200 ids e até 100 por conversa', () => {
    expect(funcao).toContain('[1:200]');
    expect(funcao).toContain('limit 100');
  });

  it('execute só para authenticated, e um índice parcial da chegada do cliente', () => {
    expect(sql).toContain('revoke execute on function public.whatsapp_contar_nao_lidas(uuid[]) from public, anon;');
    expect(sql).toContain('grant execute on function public.whatsapp_contar_nao_lidas(uuid[]) to authenticated;');
    expect(sql).toMatch(/create index if not exists idx_whatsapp_mensagem_cliente_chegada\s+on public\.whatsapp_mensagem \(conversa_id, recebida_em\)\s+where autor = 'cliente' and not do_historico;/);
  });

  it('o rollback tira a função e o índice, sem cascade e sem travessão', () => {
    expect(rollback).toContain('drop function if exists public.whatsapp_contar_nao_lidas(uuid[]);');
    expect(rollback).toContain('drop index if exists public.idx_whatsapp_mensagem_cliente_chegada;');
    expect(rollback).not.toMatch(/cascade/i);
    expect(rollback).not.toContain(TRAVESSAO);
  });
});

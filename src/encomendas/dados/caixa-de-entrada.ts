// A Caixa de entrada da loja no Regra+: o dados/caixa-de-entrada.ts das Encomendas (só o que é da loja) e a fila das
// marcas de lido de adm/caixa-de-entrada.tsx. Aqui a mesma aba do navegador pode trocar de conta ou de loja sem
// recarregar, então a fila é presa às duas: trocou uma, a fila velha é esquecida e nunca é gravada na outra loja.
import { useCallback, useEffect, useMemo } from 'react';
import { useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { useAuth } from '@/contexts/AuthContext';
import type { CaixaDeEntrada } from '@/encomendas/dominio/caixa-de-entrada';
import { chamarEncomendas, useEntradaNasEncomendas, type EntradaNasEncomendas } from './api';

const BASE = '/api/caixa-de-entrada';
export const CHAVE_DA_CAIXA = ['encomendas', 'caixa-de-entrada'] as const;
/** De quanto em quanto tempo o sino pergunta de novo (além de reler a cada mudança dos dados da loja). */
export const INTERVALO_DO_SINO = 60_000;

const lista = <T>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : []);

export async function lerCaixa(): Promise<CaixaDeEntrada> {
  const r = await chamarEncomendas<Record<string, unknown>>(BASE);
  return {
    festaSalva: lista(r.festaSalva),
    meuBuffet: lista(r.meuBuffet),
    naoLidas: typeof r.naoLidas === 'number' ? r.naoLidas : 0,
  };
}

/**
 * `aoSair`: a aba está fechando ou indo para o fundo; o pedido vai com `keepalive`, para o navegador terminar de mandar
 * mesmo depois de a página fechar, e sem esperar a leitura da sessão. `daConta`: só manda se a sessão ainda for desta
 * conta (a fila usa).
 */
export async function marcarComoLidas(ids: string[], { aoSair, daConta }: { aoSair?: boolean; daConta?: string } = {}): Promise<void> {
  await chamarEncomendas(`${BASE}/lidas`, { method: 'POST', body: JSON.stringify({ ids }), ...(aoSair && { keepalive: true }) }, { daConta, aoSair });
}

export async function marcarTodas(): Promise<void> {
  await chamarEncomendas(`${BASE}/lidas`, { method: 'POST', body: JSON.stringify({ todas: true }) });
}

/** "Atualizar com a versão do Festa salva": troca a cópia da loja pelo item do aviso (o servidor confere). */
export async function atualizarModelo(id: string): Promise<void> {
  await chamarEncomendas(`${BASE}/atualizar`, { method: 'POST', body: JSON.stringify({ id }) });
}

/** "Copiar para a minha loja" no aviso com um produto ou uma receita (o servidor confere). */
export async function copiarModelo(id: string): Promise<void> {
  await chamarEncomendas(`${BASE}/copiar`, { method: 'POST', body: JSON.stringify({ id }) });
}

/** O caminho de um anexo (foto, vídeo ou PDF) de um aviso, para `useArquivoProtegido` e `baixarArquivoProtegido`. */
export const caminhoDoAnexo = (avisoId: string, anexoId: string) =>
  `${BASE}/anexos/${encodeURIComponent(avisoId)}/${encodeURIComponent(anexoId)}`;

// --- A fila das marcas de lido ---

interface Dono { usuarioId: string; lojaId: string }

/**
 * O que foi aberto nesta aba e ainda não foi gravado como lido. Gravar a marca sobe a versão dos dados da loja e faz as
 * outras abas relerem tudo, então as marcas abertas juntas vão numa gravação só: pouco depois de abrir
 * (`ESPERA_PARA_GRAVAR_AS_LIDAS`), ao sair da caixa e quando a aba fecha ou vai para o fundo. Até lá (e até a releitura
 * depois de gravar), a caixa e o sino já as mostram como lidas.
 */
interface Fila {
  dono?: Dono;
  aGravar: Set<string>;
  /** As mandadas ao servidor, à espera da resposta e da releitura (continuam lidas na tela). */
  emGravacao: Set<string>;
  relogio?: ReturnType<typeof setTimeout>;
}
const filaVazia = (dono?: Dono): Fila => ({ dono, aGravar: new Set(), emGravacao: new Set() });
let fila = filaVazia();

/** Quanto a gravação espera, depois de abrir um item, pelos outros abertos logo em seguida. */
export const ESPERA_PARA_GRAVAR_AS_LIDAS = 300;

const mesmoDono = (a: Dono | undefined, b: Dono | undefined) => !!a && !!b && a.usuarioId === b.usuarioId && a.lojaId === b.lojaId;

function pararRelogio(f: Fila) {
  clearTimeout(f.relogio);
  f.relogio = undefined;
}

/** A fila deste dono; a de outra conta ou de outra loja é esquecida (a resposta de uma gravação dela já não mexe nesta). */
function filaDe(dono: Dono): Fila {
  if (!mesmoDono(fila.dono, dono)) {
    pararRelogio(fila);
    fila = filaVazia(dono);
  }
  return fila;
}

/** Manda as marcas numa gravação só. Falhou: ficam para a próxima. */
function gravar(f: Fila, consultas: QueryClient, aoSair = false) {
  pararRelogio(f);
  if (f !== fila || !f.dono || !f.aGravar.size) return;
  // a entrada já diz que a conta é de outra loja (estas marcas não são dela) ou que só vê (não marca nada)
  const entrada = consultas.getQueryData<EntradaNasEncomendas>(['encomendas', 'entrada', f.dono.usuarioId]);
  if (entrada && (entrada.loja?.id !== f.dono.lojaId || entrada.papel !== 'adm')) {
    f.aGravar.clear();
    void consultas.invalidateQueries({ queryKey: CHAVE_DA_CAIXA });
    return;
  }
  const ids = [...f.aGravar];
  for (const id of ids) {
    f.aGravar.delete(id);
    f.emGravacao.add(id);
  }
  void marcarComoLidas(ids, { aoSair, daConta: f.dono.usuarioId }).then(
    async () => {
      await consultas.invalidateQueries({ queryKey: CHAVE_DA_CAIXA }).catch(() => undefined);
      ids.forEach((id) => f.emGravacao.delete(id));
    },
    () => {
      for (const id of ids) {
        f.emGravacao.delete(id);
        f.aGravar.add(id);
      }
    },
  );
}

/**
 * Depois de ligar ou desligar uma loja nesta aba: a conta pode ser de outra loja, e a entrada guardada ainda diria a
 * antiga. Sai a fila das marcas e tudo o que foi lido das Encomendas, a entrada também; o que está na tela é lido de novo.
 * Ficam as consultas da própria tela dos vínculos (`['encomendas','admin',...]`), que não são de loja nenhuma.
 */
export function esquecerALojaLigada(consultas: QueryClient): void {
  pararRelogio(fila);
  fila = filaVazia();
  void consultas.resetQueries({ queryKey: ['encomendas'], predicate: (q) => q.queryKey[1] !== 'admin' });
}

/** A caixa com as marcas ainda não gravadas desta aba (só as do mesmo dono). */
function comAsDestaAba(dados: CaixaDeEntrada, dono: Dono | undefined): CaixaDeEntrada {
  const { aGravar, emGravacao } = fila;
  if (!mesmoDono(fila.dono, dono) || (!aGravar.size && !emGravacao.size)) return dados;
  const marcar = <T extends { id: string; lida: boolean }>(x: T): T => (!x.lida && (aGravar.has(x.id) || emGravacao.has(x.id)) ? { ...x, lida: true } : x);
  const festaSalva = dados.festaSalva.map(marcar);
  const meuBuffet = dados.meuBuffet.map(marcar);
  return { ...dados, festaSalva, meuBuffet, naoLidas: [...festaSalva, ...meuBuffet].filter((x) => !x.lida).length };
}

/**
 * A conta da tela e a loja da entrada dela; indefinido enquanto uma das duas não chegou. Trocou: a fila velha é esquecida
 * e a caixa guardada (a da outra loja) sai da tela e é lida de novo.
 */
function useDono(): Dono | undefined {
  const consultas = useQueryClient();
  const usuarioId = useAuth().user?.id;
  const lojaId = useEntradaNasEncomendas().data?.loja?.id;
  const dono = useMemo(() => (usuarioId && lojaId ? { usuarioId, lojaId } : undefined), [usuarioId, lojaId]);
  useEffect(() => {
    if (!dono) return;
    const trocou = !!fila.dono && !mesmoDono(fila.dono, dono);
    filaDe(dono);
    if (trocou) void consultas.resetQueries({ queryKey: CHAVE_DA_CAIXA });
  }, [consultas, dono]);
  return dono;
}

/** A caixa de entrada, relida a cada `INTERVALO_DO_SINO`, já com as marcas pendentes desta aba. */
export function useCaixaDeEntrada(ligada: boolean) {
  const dono = useDono();
  return useQuery({
    queryKey: CHAVE_DA_CAIXA,
    queryFn: lerCaixa,
    enabled: ligada,
    refetchInterval: INTERVALO_DO_SINO,
    select: useCallback((dados: CaixaDeEntrada) => comAsDestaAba(dados, dono), [dono]),
  });
}

export interface MarcasDeLido {
  /** Abriu um item não lido: a caixa e o sino já o mostram como lido, e a gravação sai daqui a pouco. Só o ADM da loja marca. */
  marcarNaTela(id: string): void;
  /** Grava agora o que falta: ao sair da caixa e, com `aoSair`, quando a aba fecha ou vai para o fundo. */
  gravarPendentes(opcoes?: { aoSair?: boolean }): void;
  /** Depois de "Marcar todas como lidas" terminar (já relida a caixa): as desta aba não precisam mais ir. */
  esquecerPendentes(): void;
}

/** As funções só mudam quando a conta, a loja ou o papel mudam (servem nas dependências de um efeito). */
export function useMarcasDeLido(): MarcasDeLido {
  const consultas = useQueryClient();
  const dono = useDono();
  const ehAdm = useEntradaNasEncomendas().data?.papel === 'adm';
  return useMemo<MarcasDeLido>(
    () => ({
      marcarNaTela(id) {
        if (!dono || !ehAdm) return;
        const f = filaDe(dono);
        if (f.aGravar.has(id) || f.emGravacao.has(id)) return;
        f.aGravar.add(id);
        f.relogio ??= setTimeout(() => gravar(f, consultas), ESPERA_PARA_GRAVAR_AS_LIDAS);
        // a caixa e o sino releem a marca desta aba (sem pedir ao servidor)
        consultas.setQueryData<CaixaDeEntrada>(CHAVE_DA_CAIXA, (atual) => (atual ? comAsDestaAba(atual, dono) : atual));
      },
      gravarPendentes({ aoSair } = {}) {
        if (mesmoDono(fila.dono, dono)) gravar(fila, consultas, aoSair);
      },
      esquecerPendentes() {
        if (!mesmoDono(fila.dono, dono)) return;
        pararRelogio(fila);
        fila.aGravar.clear();
      },
    }),
    [consultas, dono, ehAdm],
  );
}

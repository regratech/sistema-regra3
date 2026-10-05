// As Edge Functions da central de conversas rodando aqui dentro: o molde de
// whatsapp-entrada.test.ts e whatsapp-instancia.test.ts (não é teste, é o
// apoio dos dois).
//
// O molde é o de guru.test.ts: o arquivo da função é transpilado com o
// TypeScript do projeto, sem os imports, com um `Deno` e um `EdgeRuntime` de
// mentira. As peças de ../_shared entram de verdade (são os mesmos módulos
// que o vitest importa), no lugar dos imports. O cliente do Supabase é um
// banco em memória que guarda as linhas e respeita as chaves únicas que as
// migrações 20260930200000 e 20261001150000 criam, então o que se confere é o
// que a função FAZ: o que grava, o que deixa de gravar e o que responde.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import ts from 'typescript';
import * as evolution from '../../supabase/functions/_shared/evolution';
import * as foto from '../../supabase/functions/_shared/foto-do-contato';
import * as segredo from '../../supabase/functions/_shared/segredo';
import * as segredoDaMensagem from '../../supabase/functions/_shared/segredo-da-mensagem';
import * as mensagem from '../../supabase/functions/_shared/whatsapp-mensagem';

const MODULOS: Record<string, Record<string, unknown>> = {
  '../_shared/evolution.ts': evolution,
  '../_shared/foto-do-contato.ts': foto,
  '../_shared/segredo.ts': segredo,
  '../_shared/segredo-da-mensagem.ts': segredoDaMensagem,
  '../_shared/whatsapp-mensagem.ts': mensagem,
};

export type Porta = (req: Request) => Promise<Response>;

/** Cada função transpilada uma vez só (transpilar é o que pesa) e os nomes que
 *  ela importa de ../_shared. */
const compiladas = new Map<string, { js: string; injetados: Record<string, unknown> }>();

export function compilar(funcao: string) {
  const pronta = compiladas.get(funcao);
  if (pronta) return pronta;
  const fonte = readFileSync(join(process.cwd(), `supabase/functions/${funcao}/index.ts`), 'utf8')
    .replace(/\r\n/g, '\n');
  // Os nomes que a função importa de cada ../_shared entram como parâmetros.
  const injetados: Record<string, unknown> = {};
  for (const m of fonte.matchAll(/^import\s*\{([^}]*)\}\s*from\s*"(\.\.\/_shared\/[^"]+)";/gm)) {
    const mod = MODULOS[m[2]];
    if (!mod) throw new Error(`o teste não conhece ${m[2]}`);
    for (const parte of m[1].split(',')) {
      const nome = parte.trim();
      if (!nome || nome.startsWith('type ')) continue;
      const [original, local] = nome.split(/\s+as\s+/);
      if (!(original in mod)) throw new Error(`${original} não é exportado por ${m[2]}`);
      injetados[local ?? original] = mod[original];
    }
  }
  const semImports = fonte.replace(/^import\s[\s\S]*?["'];[ \t]*$/gm, '');
  const js = ts.transpileModule(semImports, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
  }).outputText.replace(/^export \{\};?\s*$/m, '');
  const nova = { js, injetados };
  compiladas.set(funcao, nova);
  return nova;
}

/** Carrega a função com os segredos de `env` e o banco falso. */
export function carregarFuncao(funcao: string, env: Record<string, string>, banco: BancoFalso) {
  const { js, injetados } = compilar(funcao);
  let porta: Porta | null = null;
  const tarefas: Promise<unknown>[] = [];
  const deno = { env: { get: (nome: string) => env[nome] }, serve: (h: Porta) => { porta = h; } };
  const edgeRuntime = { waitUntil: (p: Promise<unknown>) => { tarefas.push(p); } };
  const nomes = Object.keys(injetados);
  const fabrica = new Function('Deno', 'createClient', 'EdgeRuntime', ...nomes, js);
  fabrica(deno, () => banco.cliente(), edgeRuntime, ...nomes.map((n) => injetados[n]));
  if (!porta) throw new Error('a função não registrou a porta');
  const esperar = async () => { while (tarefas.length) await tarefas.shift(); };
  return { porta: porta as Porta, esperar };
}

/** O AbortSignal do jsdom não tem o timeout que o Deno tem. */
export function comTimeoutNoAbortSignal() {
  if (typeof AbortSignal.timeout !== 'function') {
    Object.assign(AbortSignal, { timeout: () => new AbortController().signal });
  }
}

// ── O banco em memória ────────────────────────────────────────────────────

export type Linha = Record<string, unknown>;
interface Resultado { data: unknown; error: { code?: string; message: string } | null }

/** As chaves únicas das migrações que as funções dependem de verdade. */
const UNICAS: Record<string, string[][]> = {
  whatsapp_numero: [['empresa_id'], ['instance_name']],
  whatsapp_entrada: [['instance_name', 'evento', 'chave']],
  // 20261001150000: a conversa é por número do buffet.
  whatsapp_conversa: [['numero_id', 'telefone_do_buffet', 'telefone'], ['numero_id', 'telefone_do_buffet', 'lid']],
  whatsapp_mensagem: [['numero_id', 'de_mim', 'wa_id']],
  whatsapp_mensagem_segredo: [['mensagem_id']],
};

export class BancoFalso {
  tabelas: Record<string, Linha[]> = {};
  rpcs: Record<string, (p: Linha) => unknown> = {};
  /** O login de cada JWT (svc.auth.getUser). */
  usuarios: Record<string, string> = {};
  uploads: string[] = [];
  /** As tabelas cuja leitura (select) falha: o caminho do erro de banco. */
  leituraFalha = new Set<string>();
  /** Quantas vezes cada tabela foi aberta (from), para conferir o custo. */
  aberturas: Record<string, number> = {};
  private seq = 0;

  linhas(t: string) { return (this.tabelas[t] ??= []); }

  private padrao(t: string): Linha {
    this.seq++;
    const agora = new Date(Date.now() + this.seq).toISOString();
    const base: Linha = { id: `${t}-${this.seq}` };
    if (t === 'whatsapp_entrada') Object.assign(base, { id: this.seq, recebido_em: agora, processado_em: null, tentativas: 0, erro: null });
    if (t === 'whatsapp_conversa') {
      Object.assign(base, {
        criado_em: agora, existia_antes: false, cliente_id: null, lead_id: null, telefone_do_buffet: '',
        foto_url: null, foto_expira_em: null, foto_buscada_em: null,
      });
    }
    if (t === 'whatsapp_mensagem') {
      Object.assign(base, { reacoes: {}, editada_em: null, editada_sem_texto: false, apagada_em: null, texto_original: null });
    }
    if (t === 'whatsapp_registro') Object.assign(base, { criado_em: new Date().toISOString() });
    if (t === 'whatsapp_mensagem_segredo') delete base.id;
    return base;
  }

  /** A chave única que a linha nova fere, se alguma (nulo não conflita). */
  conflito(t: string, nova: Linha, sem?: Linha): string[] | null {
    for (const cols of UNICAS[t] ?? []) {
      if (cols.some((c) => nova[c] == null)) continue;
      if (this.linhas(t).some((l) => l !== sem && cols.every((c) => l[c] === nova[c]))) return cols;
    }
    return null;
  }

  inserir(t: string, dados: Linha, alvo: string[] | null, ignorar: boolean): { linha: Linha | null; erro: Resultado['error'] } {
    const nova = { ...this.padrao(t), ...dados };
    const fere = this.conflito(t, nova);
    if (fere) {
      if (ignorar && alvo && fere.join(',') === alvo.join(',')) return { linha: null, erro: null };
      return { linha: null, erro: { code: '23505', message: `duplicate key value violates unique constraint (${fere.join(', ')})` } };
    }
    this.linhas(t).push(nova);
    return { linha: nova, erro: null };
  }

  cliente() {
    return {
      from: (t: string) => {
        this.aberturas[t] = (this.aberturas[t] ?? 0) + 1;
        return new Consulta(this, t);
      },
      rpc: async (nome: string, params: Linha): Promise<Resultado> => ({ data: this.rpcs[nome]?.(params) ?? [], error: null }),
      storage: {
        from: () => ({
          upload: async (caminho: string) => { this.uploads.push(caminho); return { error: null }; },
          // O bucket vazio (apagar a conexão lista e apaga os arquivos do buffet).
          list: async () => ({ data: [], error: null }),
          remove: async () => ({ data: [], error: null }),
        }),
      },
      auth: {
        getUser: async (jwt: string) => ({ data: { user: this.usuarios[jwt] ? { id: this.usuarios[jwt] } : null }, error: null }),
      },
    };
  }
}

/** Uma condição do filtro `or` do PostgREST (col.op.valor), só as que as funções usam. */
function condicao(texto: string): (l: Linha) => boolean {
  const m = /^(\w+)\.(is|eq|lt|gt)\.(.*)$/.exec(texto);
  if (!m) throw new Error(`or não simulado: ${texto}`);
  const [, col, op, bruto] = m;
  const valor = bruto.replace(/^"(.*)"$/, '$1');
  if (op === 'is') return (l) => (valor === 'null' ? (l[col] ?? null) === null : String(l[col]) === valor);
  if (op === 'eq') return (l) => String(l[col]) === valor;
  if (op === 'lt') return (l) => l[col] != null && String(l[col]) < valor;
  return (l) => l[col] != null && String(l[col]) > valor;
}

class Consulta {
  private op = 'select';
  private dados: Linha | Linha[] | null = null;
  private filtros: Array<(l: Linha) => boolean> = [];
  private opcoes: { onConflict?: string; ignoreDuplicates?: boolean } = {};
  private devolve = false;
  private modo: 'lista' | 'um' = 'lista';
  private ordens: Array<{ col: string; asc: boolean }> = [];
  private teto: number | null = null;

  constructor(private banco: BancoFalso, private t: string) {}

  select() { if (this.op !== 'select') this.devolve = true; return this; }
  insert(d: Linha | Linha[]) { this.op = 'insert'; this.dados = d; return this; }
  upsert(d: Linha | Linha[], o: { onConflict?: string; ignoreDuplicates?: boolean } = {}) { this.op = 'upsert'; this.dados = d; this.opcoes = o; return this; }
  update(d: Linha) { this.op = 'update'; this.dados = d; return this; }
  delete() { this.op = 'delete'; return this; }
  eq(c: string, v: unknown) { this.filtros.push((l) => l[c] === v); return this; }
  neq(c: string, v: unknown) { this.filtros.push((l) => l[c] !== v); return this; }
  in(c: string, vs: unknown[]) { this.filtros.push((l) => vs.includes(l[c])); return this; }
  is(c: string, v: unknown) { this.filtros.push((l) => (l[c] ?? null) === v); return this; }
  lt(c: string, v: unknown) { this.filtros.push((l) => String(l[c]) < String(v)); return this; }
  gt(c: string, v: unknown) { this.filtros.push((l) => l[c] != null && String(l[c]) > String(v)); return this; }
  or(expr: string) {
    const partes = expr.match(/(?:[^,"]|"[^"]*")+/g) ?? [];
    const conds = partes.map(condicao);
    this.filtros.push((l) => conds.some((f) => f(l)));
    return this;
  }
  not(c: string, op: string, v: string) {
    if (op !== 'in') throw new Error(`not ${op} não simulado`);
    const lista = v.replace(/[()]/g, '').split(',');
    this.filtros.push((l) => !lista.includes(String(l[c])));
    return this;
  }
  order(col: string, o: { ascending?: boolean } = {}) { this.ordens.push({ col, asc: o.ascending !== false }); return this; }
  limit(n: number) { this.teto = n; return this; }
  maybeSingle() { this.modo = 'um'; return this; }
  single() { this.modo = 'um'; return this; }

  then<T>(ok: (r: Resultado) => T, falha?: (e: unknown) => T) {
    return Promise.resolve().then(() => this.executar()).then(ok, falha);
  }

  private filtradas() {
    let ls = this.banco.linhas(this.t).filter((l) => this.filtros.every((f) => f(l)));
    if (this.ordens.length) {
      const comparar = (a: unknown, b: unknown) =>
        (typeof a === 'number' && typeof b === 'number' ? a - b : String(a) < String(b) ? -1 : String(a) > String(b) ? 1 : 0);
      ls = [...ls].sort((a, b) => {
        for (const { col, asc } of this.ordens) {
          const r = comparar(a[col], b[col]) * (asc ? 1 : -1);
          if (r) return r;
        }
        return 0;
      });
    }
    if (this.teto != null) ls = ls.slice(0, this.teto);
    return ls;
  }

  private resposta(ls: Linha[]): Resultado {
    const copia = ls.map((l) => structuredClone(l));
    return { data: this.modo === 'um' ? copia[0] ?? null : copia, error: null };
  }

  private executar(): Resultado {
    if (this.op === 'select') {
      if (this.banco.leituraFalha.has(this.t)) return { data: null, error: { message: `leitura de ${this.t} falhou (simulado)` } };
      return this.resposta(this.filtradas());
    }
    if (this.op === 'insert' || this.op === 'upsert') {
      const lista = Array.isArray(this.dados) ? this.dados : [this.dados as Linha];
      const alvo = this.opcoes.onConflict ? this.opcoes.onConflict.split(',') : null;
      const inseridas: Linha[] = [];
      for (const d of lista) {
        const r = this.banco.inserir(this.t, d, alvo, this.op === 'upsert' && !!this.opcoes.ignoreDuplicates);
        if (r.erro) return { data: null, error: r.erro };
        if (r.linha) inseridas.push(r.linha);
      }
      return this.devolve ? this.resposta(inseridas) : { data: null, error: null };
    }
    if (this.op === 'update') {
      const ls = this.filtradas();
      for (const l of ls) {
        const depois = { ...l, ...(this.dados as Linha) };
        const fere = this.banco.conflito(this.t, depois, l);
        if (fere) return { data: null, error: { code: '23505', message: 'duplicate key' } };
        Object.assign(l, this.dados);
      }
      return this.devolve ? this.resposta(ls) : { data: null, error: null };
    }
    const fora = new Set(this.filtradas());
    this.banco.tabelas[this.t] = this.banco.linhas(this.t).filter((l) => !fora.has(l));
    return { data: null, error: null };
  }
}

// Envio para grupo: a mensagem de acesso só sai para quem ESTE grupo dá acesso
// ao sistema agora.
//
// Decisão do dono de 16/09/2026: com o prazo vencido a pessoa não tem acesso ao
// sistema (o app desconecta quem entra assim). Então o convite para criar a
// senha e o aviso de acesso ampliado não saem quando o grupo não abre nenhuma
// tela (grupo_sem_tela), quando o vínculo com o grupo venceu ou quando a conta
// não entra no sistema (conta_acesso_vencido, conta_sem_acesso), nem na prévia
// (email_grupo_previa), nem na criação do lote (email_grupo_candidatos), nem na
// hora de mandar (email_fila_conferir e a Edge Function email-fila, que relê a
// conta logo antes do provedor). O comunicado não passa por essas regras: é um
// aviso e não um link de entrada.
//
// Aqui se prova, sem rede e sem banco:
//   1. a lib da tela lê as três exclusões do acesso na prévia, com a ausente valendo 0;
//   2. a migração 20260915235000 tem as regras na ordem certa, as chaves
//      documentadas, o grant só de leitura em email_config e o teto de espera por trava;
//   3. a Edge Function email-fila, carregada com as dependências falsas, bloqueia
//      o destinatário sem acesso antes de gerar link ou chamar o provedor, e de
//      novo logo antes do provedor (também quem saiu do grupo ou do filtro e quem
//      virou membro de equipe nesse meio tempo).
// Todos os dados são fictícios.
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import ts from 'typescript';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type { ExcluidosDoEnvio, PreviaDoEnvioParaGrupo } from '@/lib/email-grupo';
import { MENSAGEM_DO_MOTIVO } from '@/lib/email-envio';

const rpc = vi.hoisted(() => vi.fn());
vi.mock('@/integrations/supabase/client', () => ({ supabase: {}, cal: () => ({ rpc }) }));

const { previaDoEnvioParaGrupo } = await import('@/lib/email-grupo');

const RAIZ = process.cwd();
const ler = (caminho: string) => readFileSync(join(RAIZ, caminho), 'utf8').replace(/\r\n/g, '\n');

/** Todas as chaves da prévia que a tela lê. O `satisfies` obriga a lista a acompanhar o tipo. */
const CHAVES_DA_PREVIA = {
  grupo_nome: 1, filtro: 1, mensagem: 1, nome_mensagem: 1, total: 1, recebem: 1, excluidos: 1, convite: 1,
  ampliado: 1, liberado: 1, modo: 1, emails_de_teste: 1, cota_disponivel: 1, por_dia: 1, dias_previstos: 1,
  pausado_ate: 1, amostra: 1,
} satisfies Record<keyof PreviaDoEnvioParaGrupo, 1>;

/** Os motivos de exclusão, na ordem do CASE de email_grupo_candidatos. */
const MOTIVOS_EXCLUIDOS = {
  membro_de_equipe: 1, sem_email: 1, grupo_sem_tela: 1, conta_acesso_vencido: 1, conta_sem_acesso: 1,
  endereco_bloqueado: 1, fora_da_lista_de_teste: 1, ja_na_fila: 1,
} satisfies Record<keyof ExcluidosDoEnvio, 1>;

// ── 1. A lib da tela ──────────────────────────────────────────────────────

describe('previaDoEnvioParaGrupo: as exclusões do acesso', () => {
  beforeEach(() => rpc.mockReset());

  const bruta = (excluidos: Record<string, unknown>) => ({
    grupo_nome: 'Grupo de exemplo', filtro: 'todos', mensagem: 'acesso', nome_mensagem: 'Acesso', total: 5,
    recebem: 1, excluidos, convite: 1, ampliado: 0, liberado: false, modo: 'teste', emails_de_teste: [],
    cota_disponivel: 70, por_dia: 70, dias_previstos: 1, pausado_ate: null, amostra: [],
  });

  it('lê grupo_sem_tela, conta_acesso_vencido e conta_sem_acesso como número', async () => {
    rpc.mockResolvedValue({
      data: bruta({ membro_de_equipe: 0, sem_email: 0, grupo_sem_tela: '4', conta_sem_acesso: 2, conta_acesso_vencido: '3',
        endereco_bloqueado: 0, fora_da_lista_de_teste: 0, ja_na_fila: 0 }),
      error: null,
    });
    const p = await previaDoEnvioParaGrupo({ groupId: 'g1', filtro: 'todos', mensagem: 'acesso' });
    expect(rpc).toHaveBeenCalledWith('email_grupo_previa', {
      p_group_id: 'g1', p_filtro: 'todos', p_mensagem: 'acesso', p_comunicado_id: null, p_user_ids: null,
    });
    expect(p.excluidos).toEqual({
      membro_de_equipe: 0, sem_email: 0, grupo_sem_tela: 4, conta_sem_acesso: 2, conta_acesso_vencido: 3,
      endereco_bloqueado: 0, fora_da_lista_de_teste: 0, ja_na_fila: 0,
    });
  });

  it('banco sem as chaves novas: as três valem 0 e as outras continuam', async () => {
    rpc.mockResolvedValue({
      data: bruta({ membro_de_equipe: 1, sem_email: 0, endereco_bloqueado: 2, fora_da_lista_de_teste: 1 }),
      error: null,
    });
    const p = await previaDoEnvioParaGrupo({ groupId: 'g1', filtro: 'vigentes', mensagem: 'comunicado', comunicadoId: 'c1' });
    expect(p.excluidos).toEqual({
      membro_de_equipe: 1, sem_email: 0, grupo_sem_tela: 0, conta_sem_acesso: 0, conta_acesso_vencido: 0,
      endereco_bloqueado: 2, fora_da_lista_de_teste: 1, ja_na_fila: 0,
    });
    expect(Object.keys(p.excluidos).sort()).toEqual(Object.keys(MOTIVOS_EXCLUIDOS).sort());
  });

  it('sem excluidos nenhum: tudo 0', async () => {
    rpc.mockResolvedValue({ data: { ...bruta({}), excluidos: undefined }, error: null });
    const p = await previaDoEnvioParaGrupo({ groupId: 'g1', filtro: 'todos', mensagem: 'acesso' });
    expect(Object.values(p.excluidos)).toEqual(Object.keys(MOTIVOS_EXCLUIDOS).map(() => 0));
  });
});

// ── 2. A migração ─────────────────────────────────────────────────────────

describe('migração 20260915235000: a regra do acesso', () => {
  const sql = ler('supabase/migrations/20260915235000_email_para_grupo.sql');

  /** O corpo de uma função, do create até o `$$;` que a fecha. */
  const funcao = (nome: string) => {
    const i = sql.indexOf(`create or replace function calendario.${nome}(`);
    expect(i, nome).toBeGreaterThan(-1);
    const j = sql.indexOf('\n$$;', i);
    expect(j, `fim de ${nome}`).toBeGreaterThan(i);
    return sql.slice(i, j);
  };
  /** O comentário logo acima da função (as linhas "--" seguidas antes do create). */
  const comentarioDe = (nome: string) => {
    const i = sql.indexOf(`create or replace function calendario.${nome}(`);
    const linhas = sql.slice(0, i).split('\n');
    linhas.pop();
    const bloco: string[] = [];
    while (linhas.length && linhas[linhas.length - 1].startsWith('--')) bloco.unshift(linhas.pop()!);
    return bloco.join('\n');
  };
  /** As chaves do jsonb_build_object do `return`, só o primeiro nível. */
  const chavesDoRetorno = (corpo: string) => {
    const i = corpo.lastIndexOf('return jsonb_build_object(');
    expect(i).toBeGreaterThan(-1);
    const chaves: string[] = [];
    let nivel = 0;
    for (const linha of corpo.slice(i).split('\n').slice(1)) {
      const m = nivel === 0 ? linha.match(/^\s+'([a-z_]+)',/) : null;
      if (m) chaves.push(m[1]);
      nivel += (linha.match(/\(/g) ?? []).length - (linha.match(/\)/g) ?? []).length;
      if (nivel < 0) break;
    }
    return chaves;
  };

  it('os pares de $$ fecham e não há travessão', () => {
    const abre = sql.match(/\bas \$\$\n/g) ?? [];
    const fecha = sql.match(/^\$\$;$/gm) ?? [];
    expect(abre.length).toBeGreaterThan(20);
    expect(fecha.length).toBe(abre.length);
    expect((sql.match(/\$\$/g) ?? []).length).toBe(abre.length * 2);
    expect(sql).not.toContain('—');
  });

  it('o teto de espera por trava vem antes da primeira DDL', () => {
    const teto = sql.indexOf("set local lock_timeout = '5s';");
    const primeiraDdl = sql.search(/^(create|alter|drop|insert|grant|revoke|comment)\b/m);
    expect(teto).toBeGreaterThan(-1);
    expect(teto).toBeLessThan(primeiraDdl);
    expect(sql.match(/lock_timeout/g)).toHaveLength(1);
  });

  it('email_config: o servidor só lê', () => {
    expect(sql).toContain('grant select on calendario.email_config to service_role;');
    expect(sql).not.toMatch(/grant [a-z, ]*(update|insert|delete)[a-z, ]* on calendario\.email_config to service_role/);
    // Nenhuma Edge Function grava na tabela: só a email-fila a nomeia, e só para ler.
    const funcoes = readdirSync(join(RAIZ, 'supabase', 'functions'), { withFileTypes: true })
      .filter((d) => d.isDirectory())
      .flatMap((d) => readdirSync(join(RAIZ, 'supabase', 'functions', d.name))
        .filter((f) => f.endsWith('.ts'))
        .map((f) => `supabase/functions/${d.name}/${f}`));
    const usam = funcoes.filter((f) => /["'`]email_config["'`]/.test(ler(f)));
    expect(usam).toEqual(['supabase/functions/email-fila/index.ts']);
    const fila = ler('supabase/functions/email-fila/index.ts');
    const usos = [...fila.matchAll(/\.from\("email_config"\)\s*\.(\w+)\(/g)].map((m) => m[1]);
    expect(usos).toEqual(['select']);
  });

  /** As posições dos trechos em `texto` a partir de `inicio`, conferindo que todos existem e vêm nesta ordem. */
  const emOrdem = (texto: string, trechos: string[], inicio = 0) => {
    const pos = trechos.map((t) => texto.indexOf(t, inicio));
    trechos.forEach((t, i) => expect(pos[i], t).toBeGreaterThanOrEqual(inicio));
    expect([...pos].sort((a, b) => a - b)).toEqual(pos);
  };

  it('cabeçalho: email_acesso_da_conta só existe na 20260915100000', () => {
    const cabecalho = sql.slice(0, sql.indexOf('set local lock_timeout'));
    expect(cabecalho).toContain('email_acesso_da_conta só é\n-- definida em 20260915100000_emails_validacao');
    expect(cabecalho).not.toMatch(/vale a\s+(--\s+)?versão mais nova/);
    // E é verdade: até a 20260916121000 só aquela migração cria a função. A
    // 20261007180000 (buffet bloqueado) a redefine depois de todas, o que não
    // mexe na ordem entre esta e a 20260916121000.
    const pasta = join(RAIZ, 'supabase', 'migrations');
    const criam = readdirSync(pasta)
      .filter((f) => /^\d{14}_.*\.sql$/.test(f))
      .filter((f) => /create (or replace )?function calendario\.email_acesso_da_conta\(/.test(ler(`supabase/migrations/${f}`)))
      .sort();
    expect(criam[0]).toBe('20260915100000_emails_validacao.sql');
    expect(criam.slice(1).every((f) => f > '20260916121000')).toBe(true);
  });

  it('candidatos: as três do acesso só na mensagem de acesso, na ordem grupo, vínculo e conta', () => {
    const corpo = funcao('email_grupo_candidatos');
    expect(corpo).toContain(
      "case when p_mensagem = 'acesso' then calendario.email_acesso_da_conta(uag.user_id) end as acesso,");
    expect(corpo).toContain('(ag.features && calendario.funcionalidades_com_tela()) as grupo_com_tela,');
    expect(corpo).toContain('(uag.data_fim is not null and uag.data_fim <= now()) as vinculo_vencido,');
    expect(corpo).toContain('join calendario.access_groups ag on ag.id = uag.group_id');
    const inicio = corpo.indexOf('case\n');
    expect(inicio).toBeGreaterThan(-1);
    emOrdem(corpo, [
      "then 'membro_de_equipe'",
      "then 'sem_email'",
      "when p_mensagem = 'acesso' and not b.grupo_com_tela then 'grupo_sem_tela'",
      "when p_mensagem = 'acesso' and b.vinculo_vencido then 'conta_acesso_vencido'",
      "when p_mensagem = 'acesso' and not coalesce((b.acesso ->> 'tem_acesso')::boolean, false)",
      "when b.acesso ->> 'motivo' = 'acesso_vencido' then 'conta_acesso_vencido'",
      "else 'conta_sem_acesso' end)",
      "then 'endereco_bloqueado'",
      "then 'fora_da_lista_de_teste'",
      "then 'ja_na_fila'",
    ], inicio);
    // Todo motivo novo do acesso depende da mensagem: o comunicado não passa por eles.
    for (const linha of corpo.split('\n').filter((l) => /then 'grupo_sem_tela'|b\.vinculo_vencido then/.test(l))) {
      expect(linha).toContain("p_mensagem = 'acesso' and");
    }

    // offset 0 no fim da subconsulta, depois do último filtro e antes do alias:
    // sem ele o planejador achata a subconsulta e repete a chamada da função.
    expect(corpo).toMatch(/and \(p_user_ids is null or uag\.user_id = any \(p_user_ids\)\)\n(\s*--[^\n]*\n)*\s*offset 0\n\s*\) b;/);
    expect(corpo.match(/\boffset 0\b/g)).toHaveLength(1);
    expect(comentarioDe('email_grupo_candidatos')).toMatch(/`offset 0`[\s\S]*email_acesso_da_conta/);

    // O comentário lista os motivos na mesma ordem do CASE.
    const comentario = comentarioDe('email_grupo_candidatos');
    emOrdem(comentario, Object.keys(MOTIVOS_EXCLUIDOS).map((m) => `--   ${m} `));
  });

  it('prévia: devolve e documenta todas as chaves que a tela lê', () => {
    const corpo = funcao('email_grupo_previa');
    expect(chavesDoRetorno(corpo).sort()).toEqual(Object.keys(CHAVES_DA_PREVIA).sort());

    const ex = corpo.slice(corpo.indexOf("'excluidos',"), corpo.indexOf("'convite',"));
    const doExcluidos = [...ex.matchAll(/'([a-z_]+)',\s+v_\w+/g)].map((m) => m[1]);
    expect(doExcluidos).toEqual(Object.keys(MOTIVOS_EXCLUIDOS));
    for (const motivo of Object.keys(MOTIVOS_EXCLUIDOS)) {
      expect(corpo, motivo).toContain(`count(*) filter (where c.motivo = '${motivo}')::integer`);
    }

    const comentario = comentarioDe('email_grupo_previa');
    for (const chave of [...Object.keys(CHAVES_DA_PREVIA), ...Object.keys(MOTIVOS_EXCLUIDOS)]) {
      expect(comentario, chave).toMatch(new RegExp(`\\b${chave}\\b`));
    }
  });

  it('conferir: acesso_motivo só no lote de acesso, documentado e com o tipo da Edge Function', () => {
    const corpo = funcao('email_fila_conferir');
    const inicio = corpo.indexOf("if v_l.mensagem = 'acesso' then");
    expect(inicio).toBeGreaterThan(-1);
    // A mesma ordem de email_grupo_candidatos: o grupo do lote, o vínculo com ele e a conta.
    emOrdem(corpo, [
      'select ag.features && calendario.funcionalidades_com_tela()',
      'where ag.id = v_l.group_id;',
      "if not coalesce(v_grupo_tela, false) then\n      v_sem_acesso := 'grupo_sem_tela';",
      "elsif v_no_grupo and v_fim is not null and v_fim <= now() then\n      v_sem_acesso := 'conta_acesso_vencido';",
      'else\n      v_acesso := calendario.email_acesso_da_conta(v_d.user_id);',
      "then 'conta_acesso_vencido'",
      "else 'conta_sem_acesso' end;",
      'end if;\n  end if;',
    ], inicio);
    // A conta do grupo e a da conta só rodam no lote de acesso.
    expect(corpo.indexOf('funcionalidades_com_tela')).toBeGreaterThan(inicio);
    expect(corpo.indexOf('email_acesso_da_conta')).toBeGreaterThan(inicio);
    const chaves = chavesDoRetorno(corpo);
    expect(chaves).toContain('acesso_motivo');
    const comentario = comentarioDe('email_fila_conferir');
    expect(comentario).toMatch(/--\s+acesso_motivo\s/);
    emOrdem(comentario, ['--   acesso_motivo ', 'grupo_sem_tela', 'conta_acesso_vencido  o vínculo', 'conta_sem_acesso ou conta_acesso_vencido']);
    expect(comentario).toMatch(/chama\s+(--\s+)?esta função de novo logo antes do provedor/);

    // A interface Conferencia da email-fila tem exatamente as chaves do banco.
    const fila = ler('supabase/functions/email-fila/index.ts');
    const bloco = fila.match(/interface Conferencia \{([\s\S]*?)\n\}/);
    expect(bloco).not.toBeNull();
    const campos = [...bloco![1].matchAll(/^\s{2}([a-z_]+):/gm)].map((m) => m[1]);
    expect(campos.sort()).toEqual([...chaves].sort());
  });
});

// ── 3. A Edge Function email-fila ─────────────────────────────────────────

interface Fila {
  processarItem: (admin: unknown, item: Record<string, unknown>, appUrl: string) => Promise<{ desfecho: string; parar?: string }>;
}

const dep = {
  carregarModelo: vi.fn(),
  checarEnderecos: vi.fn(),
  enviarPeloProvedor: vi.fn(),
  registrarEnvio: vi.fn(),
};

/**
 * Carrega a função como o teste do guru-processador: tira os imports, transpila
 * e injeta as dependências. `Deno.serve` só guarda a porta.
 */
function carregarFila(): Fila {
  const fonte = ler('supabase/functions/email-fila/index.ts').replace(/^import\s[^;]*;[ \t]*$/gm, '');
  if (/^import\s/m.test(fonte)) throw new Error('sobrou import na email-fila');
  const js = ts.transpileModule(fonte, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
  }).outputText.replace(/^export \{\};?\s*$/m, '');
  const injetados: Record<string, unknown> = {
    Deno: { env: { get: () => undefined }, serve: () => {} },
    createClient: () => { throw new Error('o teste não cria cliente de verdade'); },
    carregarModelo: (...a: unknown[]) => dep.carregarModelo(...a),
    checarEnderecos: (...a: unknown[]) => dep.checarEnderecos(...a),
    enviarPeloProvedor: (...a: unknown[]) => dep.enviarPeloProvedor(...a),
    registrarEnvio: (...a: unknown[]) => dep.registrarEnvio(...a),
    linkDaTelaDeSenha: () => 'https://exemplo.invalid/redefinir-senha#link-de-teste',
    MARCADOR_LINK: '[link de acesso]',
    MENSAGEM_DO_MOTIVO,
    montarComunicado: () => '<p>Comunicado de teste</p>',
    montarCorpos: (html: string) => ({ enviar: html, registrar: html }),
    preencher: (texto: string) => texto,
    provedorAtual: () => 'resend',
    provedorConfigurado: () => ({ ok: true }),
    validarEndereco: () => ({ ok: true }),
    valoresDoComunicado: () => ({}),
    MOLDURA_DO_COMUNICADO: '',
  };
  const fabrica = new Function(...Object.keys(injetados), `${js}\nreturn { processarItem };`);
  return fabrica(...Object.values(injetados)) as Fila;
}

const EMAIL = 'ana@exemplo.com.br';

const itemDaFila = (extra: Record<string, unknown> = {}) => ({
  id: 'd1', lote_id: 'l1', user_id: 'u1', email: EMAIL, nome: 'Ana Exemplo', tentativas: 1, erros: 0,
  sem_resposta_desde: null, mensagem: 'acesso', modo: 'teste', assunto: null, texto: null, com_botao: null,
  nome_mensagem: 'Acesso', criado_por: 'admin-1', group_id: 'g1', filtro: 'todos', ...extra,
});
const doComunicado = { mensagem: 'comunicado', assunto: 'Aviso de teste', texto: 'Olá.', com_botao: true };

const conferencia = (extra: Record<string, unknown> = {}) => ({
  lote_situacao: 'ativo', liberado: false, modo_ok: true, no_grupo: true, no_filtro: true, membro: false,
  bloqueio: null, email_atual: EMAIL, tem_senha: true, link_recente_em: null, acesso_motivo: null, ...extra,
});

type RespostaDaConferencia = Record<string, unknown> | { erro: string };

/**
 * Um banco falso: devolve a conferência pedida e a configuração com a lista de
 * teste. Com uma lista, cada chamada de email_fila_conferir leva a próxima
 * resposta (a última se repete); `{ erro }` faz a chamada falhar.
 */
function bancoFalso(conf: RespostaDaConferencia | RespostaDaConferencia[]) {
  const respostas = Array.isArray(conf) ? [...conf] : [conf];
  const rpcs: Array<{ nome: string; args: Record<string, unknown> }> = [];
  const generateLink = vi.fn(async () => ({ data: { properties: { hashed_token: 'hash-de-teste' } }, error: null }));
  const admin = {
    schema: () => ({
      rpc: async (nome: string, args: Record<string, unknown>) => {
        rpcs.push({ nome, args });
        if (nome !== 'email_fila_conferir') return { data: null, error: null };
        const r = respostas.length > 1 ? respostas.shift()! : respostas[0];
        return 'erro' in r && typeof r.erro === 'string'
          ? { data: null, error: { message: r.erro } }
          : { data: r, error: null };
      },
      from: () => ({
        select: () => ({
          eq: () => ({
            maybeSingle: async () => ({
              data: {
                massa_liberada: false, emails_de_teste: [EMAIL], pausado_ate: null, pausa_motivo: null,
                limite_devolucao_pct: 4, por_execucao: 20,
              },
              error: null,
            }),
          }),
        }),
      }),
    }),
    auth: { admin: { generateLink } },
  };
  const concluiu = () => rpcs.filter((r) => r.nome === 'email_fila_concluir').map((r) => r.args);
  const chamou = (nome: string) => rpcs.some((r) => r.nome === nome);
  const vezes = (nome: string) => rpcs.filter((r) => r.nome === nome).length;
  return { admin, rpcs, generateLink, concluiu, chamou, vezes };
}

/** A frase do bloqueio pelo grupo, que só a fila conhece (FRASE_DA_FILA). */
const FRASE_GRUPO_SEM_TELA = 'O grupo deste envio não abre nenhuma tela, então a mensagem de acesso não serve para ele.';
/**
 * A frase do prazo vencido no envio para grupo (FRASE_DA_FILA): quase sempre é
 * o vínculo com ESTE grupo que venceu, então não vale a de MENSAGEM_DO_MOTIVO.
 */
const FRASE_PRAZO_VENCIDO = 'O prazo desta conta neste grupo venceu, então a mensagem de acesso não saiu.';
/** A frase de quem saiu do grupo ou do filtro (FRASE_DA_FILA), a mesma nas duas conferências. */
const FRASE_FORA_DO_GRUPO = 'Esta pessoa saiu do grupo ou do filtro do envio depois que o lote foi criado.';
/**
 * A frase do pendente que esperou a trava. Só o lote real espera a trava e ele
 * nunca sai pela lista de teste: a frase não pode prometer isso.
 */
const FRASE_TRAVADO = 'O envio em massa está travado. Esta mensagem só sai depois que ele for liberado.';

describe('email-fila: conta sem acesso não recebe a mensagem de acesso', () => {
  const fila = carregarFila();
  const APP = 'https://exemplo.invalid';

  beforeEach(() => {
    dep.carregarModelo.mockReset().mockResolvedValue({ ok: true, modelo: { html: '<p>Oi</p>', assunto: 'Assunto de teste' } });
    dep.checarEnderecos.mockReset().mockImplementation(async (_a: unknown, lista: string[]) =>
      new Map(lista.map((e) => [e, { ok: true }])));
    dep.enviarPeloProvedor.mockReset().mockResolvedValue({ ok: true, id: 'prov-1', provedor: 'resend' });
    dep.registrarEnvio.mockReset().mockResolvedValue(true);
    // A função registra cada bloqueio no log: aqui só atrapalharia a saída.
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });
  afterEach(() => vi.restoreAllMocks());

  const semSair = (b: ReturnType<typeof bancoFalso>) => {
    expect(dep.enviarPeloProvedor).not.toHaveBeenCalled();
    expect(b.generateLink).not.toHaveBeenCalled();
    expect(b.chamou('email_fila_marcar_chamada')).toBe(false);
  };

  it.each([
    ['grupo_sem_tela', false, 'convite', FRASE_GRUPO_SEM_TELA],
    ['conta_acesso_vencido', true, 'ampliado', FRASE_PRAZO_VENCIDO],
    ['conta_sem_acesso', false, 'convite', MENSAGEM_DO_MOTIVO.conta_sem_acesso],
  ] as const)('%s: bloqueia com a frase do motivo', async (motivo, temSenha, modelo, frase) => {
    const b = bancoFalso(conferencia({ acesso_motivo: motivo, tem_senha: temSenha }));
    const r = await fila.processarItem(b.admin, itemDaFila(), APP);
    expect(r).toEqual({ desfecho: 'bloqueado' });
    semSair(b);
    expect(b.concluiu()).toEqual([expect.objectContaining({
      p_id: 'd1', p_situacao: 'bloqueado', p_motivo: motivo, p_erro: frase, p_modelo_usado: modelo,
    })]);
    expect(dep.registrarEnvio).toHaveBeenCalledTimes(1);
    expect(dep.registrarEnvio.mock.calls[0][1]).toMatchObject({
      situacao: 'bloqueado', motivo_codigo: motivo, erro: frase, modelo,
      origem: 'grupo', evento_id: 'grupo:d1', lote_id: 'l1', link_tipo: 'nenhum',
    });
  });

  it('as frases do grupo sem tela, do prazo vencido neste grupo e da trava são as mesmas na fila e na lista dos envios', () => {
    const fonteDaFila = ler('supabase/functions/email-fila/index.ts');
    const lotes = ler('src/components/admin/EnvioEmMassaLotes.tsx');
    const bloco = (fonte: string, inicio: string) => {
      const i = fonte.indexOf(inicio);
      expect(i, inicio).toBeGreaterThan(-1);
      return fonte.slice(i, fonte.indexOf('\n}', i));
    };
    const daFila = bloco(fonteDaFila, 'const FRASE_DA_FILA = {');
    const daLista = bloco(lotes, 'const MOTIVO_DA_FILA: Record<string, FraseDoMotivo> = {');
    for (const [codigo, frase] of [
      ['grupo_sem_tela', FRASE_GRUPO_SEM_TELA],
      ['conta_acesso_vencido', FRASE_PRAZO_VENCIDO],
      ['envio_travado', FRASE_TRAVADO],
    ] as const) {
      expect(daFila).toContain(`  ${codigo}: "${frase}",`);
      expect(daLista).toContain(`  ${codigo}: '${frase}',`);
      expect(daFila.split(`  ${codigo}:`)).toHaveLength(2);
      expect(daLista.split(`  ${codigo}:`)).toHaveLength(2);
    }
    // A frase nova não é a de MENSAGEM_DO_MOTIVO, que diria que o acesso da conta inteira venceu.
    expect(FRASE_PRAZO_VENCIDO).not.toBe(MENSAGEM_DO_MOTIVO.conta_acesso_vencido);
    // A conta sem acesso continua com a frase de sempre nos dois lugares.
    expect(daFila).not.toMatch(/^\s+conta_sem_acesso:/m);
    expect(daLista).not.toMatch(/^\s+conta_sem_acesso:/m);
    // O pendente da trava é de lote real, que nunca sai pela lista de teste.
    expect(daLista).not.toMatch(/envio_travado:[^\n]*lista de teste/);
  });

  it('com acesso (acesso_motivo null) segue e manda, conferindo o acesso de novo antes do provedor', async () => {
    const b = bancoFalso(conferencia());
    const r = await fila.processarItem(b.admin, itemDaFila(), APP);
    expect(r).toEqual({ desfecho: 'enviado' });
    expect(dep.enviarPeloProvedor).toHaveBeenCalledTimes(1);
    expect(b.vezes('email_fila_conferir')).toBe(2);
    // A segunda conferência vem depois da marca da chamada: é a última olhada antes do provedor.
    const nomes = b.rpcs.map((x) => x.nome);
    expect(nomes.lastIndexOf('email_fila_conferir')).toBeGreaterThan(nomes.indexOf('email_fila_marcar_chamada'));
    expect(b.concluiu()).toEqual([expect.objectContaining({ p_situacao: 'enviado', p_motivo: null })]);
  });

  it.each([
    ['grupo_sem_tela', FRASE_GRUPO_SEM_TELA],
    ['conta_acesso_vencido', FRASE_PRAZO_VENCIDO],
    ['conta_sem_acesso', MENSAGEM_DO_MOTIVO.conta_sem_acesso],
  ] as const)('o acesso muda entre a conferência e o provedor (%s): bloqueia sem chamar o provedor', async (motivo, frase) => {
    const b = bancoFalso([conferencia(), conferencia({ acesso_motivo: motivo })]);
    const r = await fila.processarItem(b.admin, itemDaFila(), APP);
    expect(r).toEqual({ desfecho: 'bloqueado' });
    expect(dep.enviarPeloProvedor).not.toHaveBeenCalled();
    expect(b.vezes('email_fila_conferir')).toBe(2);
    expect(b.concluiu()).toEqual([expect.objectContaining({
      p_id: 'd1', p_situacao: 'bloqueado', p_motivo: motivo, p_erro: frase, p_modelo_usado: 'ampliado', p_link_tipo: 'login',
    })]);
    expect(dep.registrarEnvio).toHaveBeenCalledTimes(1);
    expect(dep.registrarEnvio.mock.calls[0][1]).toMatchObject({
      situacao: 'bloqueado', motivo_codigo: motivo, erro: frase, link_tipo: 'login',
    });
  });

  it('a segunda conferência com código desconhecido também bloqueia como sem acesso', async () => {
    const b = bancoFalso([conferencia(), conferencia({ acesso_motivo: 'outro_codigo' })]);
    expect(await fila.processarItem(b.admin, itemDaFila(), APP)).toEqual({ desfecho: 'bloqueado' });
    expect(dep.enviarPeloProvedor).not.toHaveBeenCalled();
    expect(b.concluiu()[0]).toMatchObject({ p_motivo: 'conta_sem_acesso' });
  });

  it.each([
    ['saiu do grupo', { no_grupo: false, no_filtro: false }, 'fora_do_grupo', FRASE_FORA_DO_GRUPO],
    ['saiu do filtro', { no_filtro: false }, 'fora_do_grupo', FRASE_FORA_DO_GRUPO],
    ['no_grupo que não é true', { no_grupo: null }, 'fora_do_grupo', FRASE_FORA_DO_GRUPO],
    ['virou membro de equipe', { membro: true }, 'membro_de_equipe', MENSAGEM_DO_MOTIVO.membro_de_equipe],
    // A mesma ordem da primeira conferência: sair do grupo vem antes de virar
    // membro, que vem antes do acesso.
    ['saiu do grupo e virou membro', { no_grupo: false, membro: true, acesso_motivo: 'conta_sem_acesso' },
      'fora_do_grupo', FRASE_FORA_DO_GRUPO],
    ['virou membro e perdeu o acesso', { membro: true, acesso_motivo: 'conta_acesso_vencido' },
      'membro_de_equipe', MENSAGEM_DO_MOTIVO.membro_de_equipe],
  ] as const)('a conta muda entre a conferência e o provedor (%s): bloqueia sem chamar o provedor',
    async (_caso, segunda, motivo, frase) => {
      const b = bancoFalso([conferencia(), conferencia(segunda)]);
      const r = await fila.processarItem(b.admin, itemDaFila(), APP);
      expect(r).toEqual({ desfecho: 'bloqueado' });
      expect(dep.enviarPeloProvedor).not.toHaveBeenCalled();
      expect(b.vezes('email_fila_conferir')).toBe(2);
      // A segunda conferência vem depois da marca: é mesmo a última olhada.
      const nomes = b.rpcs.map((x) => x.nome);
      expect(nomes.lastIndexOf('email_fila_conferir')).toBeGreaterThan(nomes.indexOf('email_fila_marcar_chamada'));
      expect(b.concluiu()).toEqual([expect.objectContaining({
        p_id: 'd1', p_situacao: 'bloqueado', p_motivo: motivo, p_erro: frase, p_modelo_usado: 'ampliado', p_link_tipo: 'login',
      })]);
      expect(dep.registrarEnvio).toHaveBeenCalledTimes(1);
      expect(dep.registrarEnvio.mock.calls[0][1]).toMatchObject({
        situacao: 'bloqueado', motivo_codigo: motivo, erro: frase, link_tipo: 'login',
      });
    });

  it('a primeira e a segunda conferência barram com o mesmo código e a mesma frase', async () => {
    for (const conta of [{ no_grupo: false }, { no_filtro: false }, { membro: true }]) {
      const primeira = bancoFalso(conferencia(conta));
      await fila.processarItem(primeira.admin, itemDaFila(), APP);
      const segunda = bancoFalso([conferencia(), conferencia(conta)]);
      await fila.processarItem(segunda.admin, itemDaFila(), APP);
      const [a] = primeira.concluiu();
      const [b] = segunda.concluiu();
      expect(a.p_situacao).toBe('bloqueado');
      expect({ motivo: b.p_motivo, erro: b.p_erro }).toEqual({ motivo: a.p_motivo, erro: a.p_erro });
      expect(primeira.vezes('email_fila_conferir')).toBe(1);
    }
    expect(dep.enviarPeloProvedor).not.toHaveBeenCalled();
  });

  it('convite barrado na segunda conferência: o link foi gerado uma vez e não sai', async () => {
    const semSenha = { tem_senha: false };
    const b = bancoFalso([conferencia(semSenha), conferencia({ ...semSenha, no_grupo: false })]);
    // Quantas chamadas ao banco já tinham saído quando o link foi gerado.
    let antesDoLink = -1;
    b.generateLink.mockImplementation(async () => {
      antesDoLink = b.rpcs.length;
      return { data: { properties: { hashed_token: 'hash-de-teste' } }, error: null };
    });
    const r = await fila.processarItem(b.admin, itemDaFila(), APP);
    expect(r).toEqual({ desfecho: 'bloqueado' });
    expect(b.generateLink).toHaveBeenCalledTimes(1);
    expect(dep.enviarPeloProvedor).toHaveBeenCalledTimes(0);
    expect(b.vezes('email_fila_conferir')).toBe(2);
    // O link nasce depois da marca e antes da última olhada.
    const nomes = b.rpcs.map((x) => x.nome);
    expect(nomes.slice(0, antesDoLink)).toEqual(['email_fila_conferir', 'email_fila_marcar_chamada']);
    expect(nomes.slice(antesDoLink)[0]).toBe('email_fila_conferir');
    expect(b.concluiu()).toEqual([expect.objectContaining({
      p_id: 'd1', p_situacao: 'bloqueado', p_motivo: 'fora_do_grupo', p_erro: FRASE_FORA_DO_GRUPO,
      p_modelo_usado: 'convite', p_link_tipo: 'convite',
    })]);
    expect(dep.registrarEnvio).toHaveBeenCalledTimes(1);
    const registro = dep.registrarEnvio.mock.calls[0][1] as Record<string, unknown>;
    expect(registro).toMatchObject({
      situacao: 'bloqueado', motivo_codigo: 'fora_do_grupo', modelo: 'convite', link_tipo: 'convite',
    });
    // O link de uso único não vai para a fila nem para a auditoria.
    const gravado = JSON.stringify([b.rpcs, dep.registrarEnvio.mock.calls]);
    expect(gravado).not.toContain('link-de-teste');
    expect(gravado).not.toContain('hash-de-teste');
  });

  it('a segunda conferência falha ou vem sem uma das chaves: volta à fila sem chamar o provedor', async () => {
    const sem = (chave: string) => {
      const c: Record<string, unknown> = conferencia();
      delete c[chave];
      return c;
    };
    const casos: Array<[RespostaDaConferencia, string]> = [
      [{ erro: 'conexão caiu' }, 'conexão caiu'],
      [sem('acesso_motivo'), 'acesso_motivo'],
      [sem('no_grupo'), 'no_grupo'],
      [sem('no_filtro'), 'no_filtro'],
      [sem('membro'), 'membro'],
    ];
    for (const [segunda, noErro] of casos) {
      dep.enviarPeloProvedor.mockClear();
      dep.registrarEnvio.mockClear();
      const b = bancoFalso([conferencia(), segunda]);
      expect(await fila.processarItem(b.admin, itemDaFila(), APP), noErro).toEqual({ desfecho: 'adiado' });
      expect(dep.enviarPeloProvedor).not.toHaveBeenCalled();
      expect(dep.registrarEnvio).not.toHaveBeenCalled();
      const concluidos = b.concluiu();
      expect(concluidos, noErro).toEqual([expect.objectContaining({ p_situacao: 'pendente', p_motivo: 'erro_interno' })]);
      expect(String(concluidos[0].p_erro), noErro).toContain(noErro);
    }
  });

  it('código desconhecido conta como sem acesso: na dúvida, não manda', async () => {
    const b = bancoFalso(conferencia({ acesso_motivo: 'outro_codigo' }));
    const r = await fila.processarItem(b.admin, itemDaFila(), APP);
    expect(r.desfecho).toBe('bloqueado');
    semSair(b);
    expect(b.concluiu()[0]).toMatchObject({ p_motivo: 'conta_sem_acesso' });
  });

  it('banco sem a chave acesso_motivo: volta à fila como erro, sem mandar', async () => {
    const conf: Record<string, unknown> = conferencia();
    delete conf.acesso_motivo;
    const b = bancoFalso(conf);
    const r = await fila.processarItem(b.admin, itemDaFila(), APP);
    expect(r).toEqual({ desfecho: 'adiado' });
    semSair(b);
    expect(dep.registrarEnvio).not.toHaveBeenCalled();
    const [concluido] = b.concluiu();
    expect(concluido).toMatchObject({ p_situacao: 'pendente', p_motivo: 'erro_interno' });
    expect(String(concluido.p_erro)).toContain('acesso_motivo');
  });

  it('membro de equipe vem antes; o bloqueio do endereço vem depois', async () => {
    const membro = bancoFalso(conferencia({ acesso_motivo: 'conta_sem_acesso', membro: true }));
    await fila.processarItem(membro.admin, itemDaFila(), APP);
    expect(membro.concluiu()[0]).toMatchObject({ p_motivo: 'membro_de_equipe' });

    const bloqueado = bancoFalso(conferencia({ acesso_motivo: 'conta_acesso_vencido', bloqueio: { motivo: 'devolucao' } }));
    await fila.processarItem(bloqueado.admin, itemDaFila(), APP);
    expect(bloqueado.concluiu()[0]).toMatchObject({ p_motivo: 'conta_acesso_vencido' });
  });

  it('comunicado não passa pela regra do acesso, nem sem a chave', async () => {
    const comCodigo = bancoFalso(conferencia({ acesso_motivo: 'conta_sem_acesso' }));
    expect(await fila.processarItem(comCodigo.admin, itemDaFila(doComunicado), APP)).toEqual({ desfecho: 'enviado' });

    const conf: Record<string, unknown> = conferencia();
    delete conf.acesso_motivo;
    const semChave = bancoFalso(conf);
    expect(await fila.processarItem(semChave.admin, itemDaFila(doComunicado), APP)).toEqual({ desfecho: 'enviado' });
    expect(dep.enviarPeloProvedor).toHaveBeenCalledTimes(2);

    // Nem a segunda conferência: o comunicado confere uma vez só, mesmo que o grupo perca as telas.
    const grupo = bancoFalso([conferencia(), conferencia({ acesso_motivo: 'grupo_sem_tela' })]);
    expect(await fila.processarItem(grupo.admin, itemDaFila(doComunicado), APP)).toEqual({ desfecho: 'enviado' });
    expect(grupo.vezes('email_fila_conferir')).toBe(1);
  });
});

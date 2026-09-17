// Convite da compra: quem compra no Guru ou na Kirvano recebe o e-mail de acesso
// sozinho, pela fila da email-fila.
//
// Decisão do dono de 17/09/2026: "a partir de agora, quem tem grupo de acesso e
// comprar, quero que receba o e-mail", sem mandar nada sozinho para quem já
// existe. O guru-processador deixa o convite em `guru_envio_email` (enviado_em
// nulo) e a email-fila manda só as compras feitas depois do corte
// `convites_desde`, sem passar pela trava do envio em massa, com a mesma pausa,
// a mesma cota (podendo usar a reserva dos e-mails de senha, com uma sobra
// mínima) e as mesmas conferências, repetidas logo antes do provedor.
//
// Aqui se prova, sem rede e sem banco:
//   1. a migração 20260917130000 tem as travas, as chaves e os grants certos;
//   2. a email-fila, carregada com as dependências falsas, manda o convite
//      certo, barra ou adia quando deve e nunca deixa o link de uso único na
//      fila nem na auditoria;
//   3. a rodada manda os convites antes dos lotes, e o modo "compras" não toca
//      nos lotes.
// Todos os dados são fictícios.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import ts from 'typescript';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { MENSAGEM_DO_MOTIVO } from '@/lib/email-envio';

const RAIZ = process.cwd();
const ler = (caminho: string) => readFileSync(join(RAIZ, caminho), 'utf8').replace(/\r\n/g, '\n');

const MIGRACAO = 'supabase/migrations/20260917130000_convite_da_compra.sql';
const FILA = 'supabase/functions/email-fila/index.ts';

// ── 1. A migração ─────────────────────────────────────────────────────────

describe('migração 20260917130000: o convite da compra', () => {
  const sql = ler(MIGRACAO);

  /** O corpo de uma função, do create até o `$$;` que a fecha. */
  const funcao = (nome: string) => {
    const i = sql.indexOf(`create or replace function calendario.${nome}(`);
    expect(i, nome).toBeGreaterThan(-1);
    const j = sql.indexOf('\n$$;', i);
    expect(j, `fim de ${nome}`).toBeGreaterThan(i);
    return sql.slice(i, j);
  };
  /** Os grants de uma função: as linhas de revoke e grant depois do corpo dela. */
  const permissoes = (nome: string) => {
    const i = sql.indexOf(`create or replace function calendario.${nome}(`);
    const fim = sql.indexOf('\n$$;', i);
    const proxima = sql.indexOf('create or replace function', fim);
    return sql.slice(fim, proxima === -1 ? undefined : proxima);
  };
  /** As chaves do jsonb_build_object do `return`, só o primeiro nível. */
  const chavesDoRetorno = (corpo: string) => {
    const i = corpo.lastIndexOf('return jsonb_build_object(');
    expect(i).toBeGreaterThan(-1);
    return [...corpo.slice(i).matchAll(/^\s{4}'([a-z_]+)',/gm)].map((m) => m[1]);
  };

  const SERVIDOR = [
    'email_compra_pegar', 'email_compra_conferir', 'email_compra_marcar_chamada', 'email_compra_concluir',
    'email_compra_destravar',
  ];

  it('os pares de $$ fecham, não há travessão e a espera por trava vem antes da primeira DDL', () => {
    expect((sql.match(/\$\$/g) ?? []).length % 2).toBe(0);
    expect(sql).not.toContain('—');
    const trava = sql.indexOf("set local lock_timeout = '5s';");
    expect(trava).toBeGreaterThan(-1);
    expect(trava).toBeLessThan(sql.search(/^(alter|create) /m));
    // Não mexe no que já está no ar sem ser pela função: nada de drop de tabela ou de função.
    expect(sql).not.toMatch(/^drop (table|function)/im);
  });

  it('as funções do servidor só rodam sem sessão de usuário e só para service_role', () => {
    for (const nome of SERVIDOR) {
      const corpo = funcao(nome);
      expect(corpo, nome).toContain('if auth.uid() is not null then');
      expect(corpo, nome).toContain('security definer');
      expect(corpo, nome).toContain("set search_path to 'calendario', 'public'");
      const grants = permissoes(nome);
      expect(grants, nome).toMatch(/revoke all on function calendario\.email_compra_\w+\([^)]*\)\s+from public, anon, authenticated;/);
      expect(grants, nome).toMatch(/grant execute on function calendario\.email_compra_\w+\([^)]*\)\s+to service_role;/);
      expect(grants, nome).not.toMatch(/to authenticated/);
    }
  });

  it('as internas da cota só para service_role; a configuração da tela só para quem está logado', () => {
    for (const nome of ['email_cota_usados', 'email_cota_disponivel', 'email_cota_compras']) {
      const grants = permissoes(nome);
      expect(grants, nome).toContain(`revoke all on function calendario.${nome}() from public, anon, authenticated;`);
      expect(grants, nome).toContain(`grant execute on function calendario.${nome}() to service_role;`);
    }
    const tela = permissoes('email_config_ler');
    expect(tela).toContain('revoke all on function calendario.email_config_ler() from public, anon, service_role;');
    expect(tela).toContain('grant execute on function calendario.email_config_ler() to authenticated;');
    expect(funcao('email_config_ler')).toContain("if not calendario.has_role(auth.uid(), 'admin'::calendario.app_role) then");
  });

  it('pegar: só convite pendente, depois da espera, dentro da trava, da pausa e da cota', () => {
    const corpo = funcao('email_compra_pegar');
    // A linha de email_config é presa antes dos convites, como em email_fila_pegar.
    const config = corpo.indexOf('from calendario.email_config c where c.id for update;');
    expect(config).toBeGreaterThan(-1);
    expect(corpo.indexOf('for update of g skip locked')).toBeGreaterThan(config);
    expect(corpo).toContain('if v_cfg.pausado_ate is not null and v_cfg.pausado_ate > now() then');
    expect(corpo).toContain('v_n := least(coalesce(p_limite, 0), 20, calendario.email_cota_compras());');
    for (const condicao of [
      'g.enviado_em is null',
      'g.erro is null',
      'g.reservado_em is null',
      'g.user_id is not null',
      "g.tipo in ('convite', 'ampliado')",
      "coalesce(g.proxima_em, g.criado_em + interval '2 minutes') <= now()",
      // O corte, e não a trava do envio em massa.
      'and v_cfg.convites_desde is not null\n       and calendario.email_compra_nova(g.evento_id, v_cfg.convites_desde)',
      // Uma conta por vez: nada dela saindo em outra rodada.
      'and not exists (select 1 from calendario.guru_envio_email r\n                        where r.user_id = g.user_id and r.reservado_em is not null)',
      "and not exists (select 1 from calendario.email_lote_destinatarios d\n                        where d.user_id = g.user_id and d.situacao = 'enviando')",
    ]) expect(corpo, condicao).toContain(condicao);
    expect(corpo).toContain('tentativas         = g.tentativas + 1');
    // A trava do envio em massa e a lista de teste não seguram o convite da compra.
    expect(corpo).not.toMatch(/massa_liberada|emails_de_teste/);
  });

  it('o corte: nasce desligado e só a compra nova depois dele conta', () => {
    expect(sql).toContain('alter table calendario.email_config\n  add column if not exists convites_desde timestamptz;');
    // Nada na migração liga o convite: é um passo à parte.
    expect(sql).not.toMatch(/^\s*update calendario\.email_config/m);
    expect(sql).toMatch(/^-- update calendario\.email_config set convites_desde = now\(\)/m);

    const nova = funcao('email_compra_nova');
    expect(nova).toContain('returns boolean');
    for (const regra of [
      // sem evento ou sem corte: falso
      'if p_evento_id is null or p_desde is null then\n    return false;',
      // o evento chegou antes do corte
      'if not found or v_ev.recebido_em < p_desde then\n    return false;',
      // renovação de assinatura
      "if coalesce(v_ev.ciclo, '') ~ '^[0-9]{1,6}$' and v_ev.ciclo::integer > 1 then\n    return false;",
      // a mesma venda ou assinatura já tinha evento antes do corte
      'and o.recebido_em < p_desde',
      'and (o.transacao_id = v_ev.transacao_id\n            or (v_ev.assinatura_id is not null and o.assinatura_id = v_ev.assinatura_id))',
      // a data da venda: base de análise, pedido no corpo, chegada
      'from calendario.guru_vendas v\n   where v.transacao_id = v_ev.transacao_id',
      "v_ev.payload #>> '{dates,ordered_at}'",
      "return coalesce(v_data, v_ev.recebido_em) >= p_desde - interval '3 days';",
    ]) expect(nova, regra).toContain(regra);
    const grants = permissoes('email_compra_nova');
    expect(grants).toContain('revoke all on function calendario.email_compra_nova(uuid, timestamptz) from public, anon, authenticated;');
    expect(grants).toContain('grant execute on function calendario.email_compra_nova(uuid, timestamptz) to service_role;');
  });

  it('a fila dos lotes: a mesma função de antes, com a conta do convite saindo de fora', () => {
    const antiga = ler('supabase/migrations/20260915235000_email_para_grupo.sql');
    const extrair = (fonte: string) => {
      const i = fonte.indexOf('create or replace function calendario.email_fila_pegar(p_limite integer)');
      const fimDoGrant = 'grant execute on function calendario.email_fila_pegar(integer) to service_role;';
      const j = fonte.indexOf(fimDoGrant, i);
      expect(i).toBeGreaterThan(-1);
      expect(j).toBeGreaterThan(i);
      return fonte.slice(i, j + fimDoGrant.length);
    };
    const acrescimo = [
      '       -- A conta não está recebendo um convite de compra em outra rodada',
      '       -- (migração 20260917130000): um link novo invalidaria o dela.',
      '       and not exists (select 1 from calendario.guru_envio_email r',
      '                        where r.user_id = d.user_id and r.reservado_em is not null)',
      '',
    ].join('\n');
    const nova = extrair(sql);
    expect(nova).toContain(acrescimo);
    // Tirando as linhas novas, é a função que já está no ar, letra por letra.
    expect(nova.replace(acrescimo, '')).toBe(extrair(antiga));
    // O acréscimo fica dentro do where dos pegos, antes da ordenação.
    expect(nova.indexOf(acrescimo)).toBeLessThan(nova.indexOf('order by l.criado_em, d.ordem'));
  });

  it('conferir: devolve e documenta as chaves que a email-fila exige', () => {
    const corpo = funcao('email_compra_conferir');
    const chaves = chavesDoRetorno(corpo);
    const fila = ler(FILA);
    const lista = fila.match(/const CHAVES_DA_CONFERENCIA_DA_COMPRA = \[([\s\S]*?)\] as const;/);
    expect(lista).not.toBeNull();
    const exigidas = [...lista![1].matchAll(/"([a-z_]+)"/g)].map((m) => m[1]);
    expect([...chaves].sort()).toEqual([...exigidas].sort());
    // A interface da Edge Function tem exatamente as mesmas chaves.
    const bloco = fila.match(/interface ConferenciaDaCompra \{([\s\S]*?)\n\}/);
    expect(bloco).not.toBeNull();
    const campos = [...bloco![1].matchAll(/^\s{2}([a-z_]+):/gm)].map((m) => m[1]);
    expect(campos.sort()).toEqual([...chaves].sort());
    // Cada chave está no comentário da função.
    const i = sql.indexOf('create or replace function calendario.email_compra_conferir(');
    const comentario = sql.slice(sql.lastIndexOf('-- CONFERIR UM CONVITE', i), i);
    for (const chave of chaves) expect(comentario, chave).toMatch(new RegExp(`--\\s+${chave}\\s`));
    // O aviso já dado não conta o próprio convite, e o acesso é a regra de sempre.
    expect(corpo).toContain("e.evento_id is distinct from 'compra:' || v_g.id::text");
    expect(corpo).toContain("e.modelo in ('convite', 'ampliado')");
    expect(corpo).toContain('e.criado_em >= v_g.criado_em');
    expect(corpo).toContain('calendario.email_acesso_da_conta(v_g.user_id)');
    // A mesma compra: a mesma transação ou a mesma assinatura, só linhas anteriores
    // desta conta que estão na fila, saíram ou foram encerradas por aviso já dado.
    for (const condicao of [
      'on eo.transacao_id = ev.transacao_id',
      'or (ev.assinatura_id is not null and eo.assinatura_id = ev.assinatura_id)',
      'where ev.id = v_g.evento_id',
      'and o.user_id = v_g.user_id',
      'and o.id <> v_g.id',
      "and o.tipo in ('convite', 'ampliado')",
      "and (o.erro is null or o.motivo_codigo in ('ja_avisado', 'mesma_compra'))",
      'and (o.criado_em, o.id) < (v_g.criado_em, v_g.id)',
    ]) expect(corpo, condicao).toContain(condicao);
    expect(corpo).toContain("'mesma_compra',      coalesce(v_mesma, false),");
  });

  it('marcar e concluir só mexem na linha que ainda está "enviando"', () => {
    const marcar = funcao('email_compra_marcar_chamada');
    expect(marcar).toContain('returns boolean');
    expect(marcar).toContain('return v_mudou > 0;');
    const concluir = funcao('email_compra_concluir');
    for (const corpo of [marcar, concluir]) {
      expect(corpo).toContain('and g.reservado_em is not null');
      expect(corpo).toContain('and g.enviado_em is null');
      expect(corpo).toContain('and g.erro is null;');
    }
    // As situações do banco são as da Edge Function.
    const noBanco = concluir.match(/p_situacao not in \(([^)]*)\)/);
    expect(noBanco).not.toBeNull();
    const situacoesDoBanco = [...noBanco![1].matchAll(/'([a-z]+)'/g)].map((m) => m[1]);
    const tipo = ler(FILA).match(/type SituacaoDoConvite = ([^;]+);/);
    expect(tipo).not.toBeNull();
    const situacoesDaFila = [...tipo![1].matchAll(/"([a-z]+)"/g)].map((m) => m[1]);
    expect(situacoesDoBanco.sort()).toEqual(situacoesDaFila.sort());
    // Encerrar sem frase não deixa `erro` nulo: é ele que tira a linha da fila.
    expect(concluir).toContain("p_situacao in ('falhou', 'bloqueado', 'incerto') and v_erro is null");
    expect(concluir).toContain("erros              = g.erros + case when v_motivo = 'erro_interno' then 1 else 0 end");
  });

  it('destravar: sem chamada volta à fila; com chamada encerra como incerto', () => {
    const corpo = funcao('email_compra_destravar');
    const volta = corpo.indexOf('and g.chamou_provedor_em is null;');
    const incerto = corpo.indexOf('and g.chamou_provedor_em is not null;');
    expect(volta).toBeGreaterThan(-1);
    expect(incerto).toBeGreaterThan(volta);
    expect(corpo.slice(volta, incerto)).toContain("motivo_codigo = 'envio_interrompido'");
    expect(corpo).toContain("return jsonb_build_object('voltaram', v_voltaram, 'incertos', v_incertos);");
  });

  it('a cota: o convite pode usar a reserva, com sobra mínima; o grupo não, e desconta os convites saindo', () => {
    const compras = funcao('email_cota_compras');
    expect(compras).toContain('v_cfg.cota_24h - least(v_cfg.reserva_transacional, 10) - v_24h - v_em_voo');
    expect(compras).toContain('v_cfg.cota_mensal - least(v_cfg.reserva_mensal, 100) - v_mes - v_em_voo');
    const grupo = funcao('email_cota_disponivel');
    expect(grupo).toContain('v_cfg.cota_24h - v_cfg.reserva_transacional - v_24h - v_em_voo');
    for (const corpo of [compras, grupo]) {
      expect(corpo).toContain("(select count(*) from calendario.email_lote_destinatarios d where d.situacao = 'enviando')");
      expect(corpo).toContain('(select count(*) from calendario.guru_envio_email g where g.reservado_em is not null)');
    }
    // O convite que saiu sem auditoria pesa na cota; a linha do aviãozinho (tentativas 0) não conta de novo.
    const usados = funcao('email_cota_usados');
    expect(usados).toContain("where e.evento_id = 'compra:' || g.id::text");
    expect(usados).toContain('and g.tentativas > 0');
    expect(usados).toContain('pa.n_24h + sa.n_24h + ca.n_24h');
  });

  it('a tela: pendentes soma só os convites que vão sair, e o corte aparece', () => {
    const corpo = funcao('email_config_ler');
    expect(corpo).toContain("'pendentes',            v_pendentes + v_convites");
    expect(corpo).toContain("'convites_pendentes',   v_convites");
    expect(corpo).toContain("'convites_desde',       v_cfg.convites_desde");
    expect(corpo).toContain("and g.tipo in ('convite', 'ampliado')\n     and calendario.email_compra_nova(g.evento_id, v_cfg.convites_desde);");
  });

  it('as colunas novas não mudam o que o aviãozinho grava', () => {
    // O aviãozinho insere só email, tipo, provedor_id, enviado_em e erro: as
    // colunas novas precisam de default ou aceitar nulo.
    expect(sql).toContain('add column if not exists tentativas         integer not null default 0');
    expect(sql).toContain('add column if not exists erros              integer not null default 0');
    for (const coluna of ['proxima_em', 'reservado_em', 'chamou_provedor_em', 'motivo_codigo', 'atualizado_em']) {
      expect(sql, coluna).toMatch(new RegExp(`add column if not exists ${coluna}\\s+(timestamptz|text)[,;]\\n`));
    }
    const aviaozinho = ler('supabase/functions/enviar-email/index.ts');
    const insert = aviaozinho.match(/from\("guru_envio_email"\)\.insert\(\{([\s\S]*?)\}\);/);
    expect(insert).not.toBeNull();
    // Nunca nasce pendente: enviado_em ou erro vêm sempre preenchidos.
    expect(insert![1]).toContain('enviado_em: erroDoEnvio ? null : new Date().toISOString()');
    expect(insert![1]).toContain('erro: erroDoEnvio');
  });
});

// ── 2. A Edge Function email-fila ─────────────────────────────────────────

type Resultado = { desfecho: string; parar?: string };
interface Fila {
  processarCompra: (admin: unknown, item: Record<string, unknown>, appUrl: string) => Promise<Resultado>;
  processar: (admin: unknown, inicio: number, appUrl: string, alvo?: string) => Promise<Record<string, unknown>>;
}

const dep = {
  carregarModelo: vi.fn(),
  checarEnderecos: vi.fn(),
  enviarPeloProvedor: vi.fn(),
  registrarEnvio: vi.fn(),
  validarEndereco: vi.fn(),
  provedorConfigurado: vi.fn(),
};

const LINK = 'https://exemplo.invalid/redefinir-senha#link-de-teste';

/** Carrega a função como o teste do envio para grupo: tira os imports, transpila e injeta as dependências. */
function carregarFila(): Fila {
  const fonte = ler(FILA).replace(/^import\s[^;]*;[ \t]*$/gm, '');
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
    linkDaTelaDeSenha: () => LINK,
    MARCADOR_LINK: '[link de acesso removido]',
    MENSAGEM_DO_MOTIVO,
    montarComunicado: () => '<p>Comunicado de teste</p>',
    // Como a de verdade: o corpo que sai leva o link; o guardado leva o marcador.
    montarCorpos: (html: string, valores: Record<string, string>, trocas: Record<string, string>) => ({
      enviar: `${html}<a href="${valores.ConfirmationURL}">Entrar</a>`,
      registrar: `${html}<a href="${trocas.ConfirmationURL ?? valores.ConfirmationURL}">Entrar</a>`,
    }),
    preencher: (texto: string) => texto,
    provedorAtual: () => 'resend',
    provedorConfigurado: () => dep.provedorConfigurado(),
    validarEndereco: (e: string) => dep.validarEndereco(e),
    valoresDoComunicado: () => ({ Nome: 'Ana' }),
    MOLDURA_DO_COMUNICADO: '',
  };
  const fabrica = new Function(...Object.keys(injetados), `${js}\nreturn { processarCompra, processar };`);
  return fabrica(...Object.values(injetados)) as Fila;
}

const EMAIL = 'ana@exemplo.com.br';
const minutosAtras = (m: number) => new Date(Date.now() - m * 60_000).toISOString();

const convite = (extra: Record<string, unknown> = {}) => ({
  id: 'c1', user_id: 'u1', email: EMAIL, tipo: 'convite', tentativas: 1, erros: 0, criado_em: minutosAtras(5), ...extra,
});

const conferencia = (extra: Record<string, unknown> = {}) => ({
  reservado: true, ligado: true, compra_nova: true, email_atual: EMAIL, nome: 'Ana Exemplo',
  tem_senha: true, membro: false, bloqueio: null, link_recente_em: null, avisado_em: null, mesma_compra: false,
  acesso: { tem_conta: true, tem_acesso: true, motivo: 'grupo' }, ...extra,
});

type Resposta = Record<string, unknown> | { erro: string };

interface OpcoesDoBanco {
  /** As respostas de email_compra_conferir, uma por chamada (a última se repete). */
  conferencias?: Resposta[];
  /** O retorno de email_compra_marcar_chamada. */
  marcou?: unknown;
  /** O retorno de email_travar_aviaozinho (a trava de 10 minutos do endereço). */
  trava?: Resposta;
  /** A linha de email_config que a fila relê antes do provedor. */
  config?: Record<string, unknown>;
  /** As respostas de email_compra_pegar, uma por chamada (depois, lista vazia). */
  convites?: Array<Array<Record<string, unknown>> | { erro: string }>;
  /** As respostas de email_fila_pegar, uma por chamada (depois, lista vazia). */
  lotes?: Array<Array<Record<string, unknown>>>;
}

function bancoFalso(o: OpcoesDoBanco = {}) {
  const conferencias = [...(o.conferencias ?? [conferencia()])];
  const convites = [...(o.convites ?? [])];
  const lotes = [...(o.lotes ?? [])];
  const rpcs: Array<{ nome: string; args: Record<string, unknown> }> = [];
  const generateLink = vi.fn(async () => ({ data: { properties: { hashed_token: 'hash-de-teste' } }, error: null }));
  const config = {
    massa_liberada: false, emails_de_teste: [], convites_desde: '2026-09-17T15:00:00+00:00', pausado_ate: null, pausa_motivo: null,
    limite_devolucao_pct: 4, por_execucao: 20, ...o.config,
  };
  const erroOuDado = (r: unknown) =>
    r && typeof r === 'object' && 'erro' in r && typeof (r as { erro: unknown }).erro === 'string'
      ? { data: null, error: { message: (r as { erro: string }).erro } }
      : { data: r, error: null };
  const admin = {
    schema: () => ({
      rpc: async (nome: string, args: Record<string, unknown>) => {
        rpcs.push({ nome, args });
        switch (nome) {
          case 'email_compra_conferir':
            return erroOuDado(conferencias.length > 1 ? conferencias.shift() : conferencias[0]);
          case 'email_compra_marcar_chamada':
            return { data: 'marcou' in o ? o.marcou : true, error: null };
          case 'email_travar_aviaozinho':
            return erroOuDado(o.trava ?? { travado: true, desde: '2026-09-17T12:00:00Z' });
          case 'email_destravar_aviaozinho':
            return { data: true, error: null };
          case 'email_compra_pegar':
            return erroOuDado(convites.length ? convites.shift() : []);
          case 'email_fila_pegar':
            return { data: lotes.length ? lotes.shift() : [], error: null };
          case 'email_fila_devolucao_24h':
            return { data: { enviados: 0, devolvidos: 0, pct: 0 }, error: null };
          case 'email_fila_destravar':
            return { data: { voltaram: 0, cancelados: 0, incertos: 0 }, error: null };
          case 'email_compra_destravar':
            return { data: { voltaram: 0, incertos: 0 }, error: null };
          default:
            return { data: null, error: null };
        }
      },
      from: () => ({
        select: () => ({
          eq: () => ({ maybeSingle: async () => ({ data: config, error: null }) }),
        }),
      }),
    }),
    auth: { admin: { generateLink } },
  };
  const concluiu = () => rpcs.filter((r) => r.nome === 'email_compra_concluir').map((r) => r.args);
  const chamou = (nome: string) => rpcs.some((r) => r.nome === nome);
  const vezes = (nome: string) => rpcs.filter((r) => r.nome === nome).length;
  const nomes = () => rpcs.map((r) => r.nome);
  return { admin, rpcs, generateLink, concluiu, chamou, vezes, nomes };
}

const APP = 'https://exemplo.invalid';

describe('email-fila: o convite da compra', () => {
  const fila = carregarFila();

  beforeEach(() => {
    dep.carregarModelo.mockReset().mockImplementation(async (_a: unknown, chave: string) =>
      ({ ok: true, modelo: { html: `<p>Modelo ${chave}</p>`, assunto: `Assunto ${chave}` } }));
    dep.checarEnderecos.mockReset().mockImplementation(async (_a: unknown, lista: string[]) =>
      new Map(lista.map((e) => [e, { ok: true }])));
    dep.enviarPeloProvedor.mockReset().mockResolvedValue({ ok: true, id: 'prov-1', provedor: 'resend' });
    dep.registrarEnvio.mockReset().mockResolvedValue(true);
    dep.validarEndereco.mockReset().mockImplementation((e: string) => ({ ok: true, email: e }));
    dep.provedorConfigurado.mockReset().mockReturnValue({ ok: true });
    // A função registra cada bloqueio no log: aqui só atrapalharia a saída.
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(console, 'log').mockImplementation(() => {});
  });
  afterEach(() => vi.restoreAllMocks());

  const semSair = (b: ReturnType<typeof bancoFalso>) => {
    expect(dep.enviarPeloProvedor).not.toHaveBeenCalled();
    expect(b.generateLink).not.toHaveBeenCalled();
    expect(b.chamou('email_compra_marcar_chamada')).toBe(false);
  };
  const registro = (n = 0) => dep.registrarEnvio.mock.calls[n][1] as Record<string, unknown>;

  it('com senha: manda o aviso de acesso ampliado com o botão de entrar, como envio automático', async () => {
    const b = bancoFalso();
    const r = await fila.processarCompra(b.admin, convite(), APP);
    expect(r).toEqual({ desfecho: 'enviado' });
    expect(dep.carregarModelo).toHaveBeenCalledWith(b.admin, 'ampliado', expect.anything());
    expect(dep.enviarPeloProvedor).toHaveBeenCalledTimes(1);
    expect(dep.enviarPeloProvedor.mock.calls[0][0]).toMatchObject({
      para: EMAIL, assunto: 'Assunto ampliado', idempotencia: 'compra:c1',
    });
    expect(dep.enviarPeloProvedor.mock.calls[0][0].html).toContain(`${APP}/login`);
    expect(b.generateLink).not.toHaveBeenCalled();
    expect(dep.registrarEnvio).toHaveBeenCalledTimes(1);
    expect(registro()).toMatchObject({
      para: EMAIL, para_nome: 'Ana Exemplo', user_id: 'u1', origem: 'automatico', disparado_por: null,
      evento_id: 'compra:c1', situacao: 'enviado', modelo: 'ampliado', link_tipo: 'login', provedor_id: 'prov-1',
    });
    expect(registro()).not.toHaveProperty('lote_id');
    expect(b.concluiu()).toEqual([expect.objectContaining({
      p_id: 'c1', p_situacao: 'enviado', p_provedor_id: 'prov-1', p_motivo: null, p_erro: null,
    })]);
    // Conferiu duas vezes, a segunda depois da marca: é a última olhada antes do provedor.
    expect(b.vezes('email_compra_conferir')).toBe(2);
    const nomes = b.nomes();
    expect(nomes.lastIndexOf('email_compra_conferir')).toBeGreaterThan(nomes.indexOf('email_compra_marcar_chamada'));
    // A trava do endereço vem depois da última olhada; saiu, então ela fica.
    expect(nomes.indexOf('email_travar_aviaozinho')).toBeGreaterThan(nomes.lastIndexOf('email_compra_conferir'));
    expect(b.rpcs.find((x) => x.nome === 'email_travar_aviaozinho')?.args).toEqual({ p_email: EMAIL, p_disparado_por: null });
    expect(b.chamou('email_destravar_aviaozinho')).toBe(false);
  });

  it('sem senha: convite com link próprio, que não fica na fila nem na auditoria', async () => {
    const b = bancoFalso({ conferencias: [conferencia({ tem_senha: false })] });
    // As chamadas ao banco que já tinham saído quando o link foi gerado.
    let antesDoLinkGerado: string[] = [];
    b.generateLink.mockImplementation(async () => {
      antesDoLinkGerado = b.nomes();
      return { data: { properties: { hashed_token: 'hash-de-teste' } }, error: null };
    });
    const r = await fila.processarCompra(b.admin, convite(), APP);
    expect(r).toEqual({ desfecho: 'enviado' });
    expect(dep.carregarModelo).toHaveBeenCalledWith(b.admin, 'convite', expect.anything());
    expect(b.generateLink).toHaveBeenCalledTimes(1);
    expect(b.generateLink).toHaveBeenCalledWith({
      type: 'recovery', email: EMAIL,
      options: { redirectTo: `${APP}/redefinir-senha?tipo=convite&origem=automatico` },
    });
    // O link nasce por último: depois da marca, da última olhada e da trava do endereço.
    expect(antesDoLinkGerado).toEqual([
      'email_compra_conferir', 'email_compra_marcar_chamada', 'email_compra_conferir', 'email_travar_aviaozinho',
    ]);
    expect(dep.enviarPeloProvedor.mock.calls[0][0].html).toContain(LINK);
    expect(registro()).toMatchObject({ modelo: 'convite', link_tipo: 'convite', situacao: 'enviado' });
    const gravado = JSON.stringify([b.rpcs, dep.registrarEnvio.mock.calls]);
    expect(gravado).not.toContain('link-de-teste');
    expect(gravado).not.toContain('hash-de-teste');
    expect(String(registro().html)).toContain('[link de acesso removido]');
  });

  it('o modelo sai pelo estado da conta agora, não pelo tipo que a compra anotou', async () => {
    const comSenha = bancoFalso();
    await fila.processarCompra(comSenha.admin, convite({ tipo: 'convite' }), APP);
    expect(registro(0)).toMatchObject({ modelo: 'ampliado', link_tipo: 'login' });
    const semSenha = bancoFalso({ conferencias: [conferencia({ tem_senha: false })] });
    await fila.processarCompra(semSenha.admin, convite({ tipo: 'ampliado' }), APP);
    expect(registro(1)).toMatchObject({ modelo: 'convite', link_tipo: 'convite' });
  });

  it.each([
    ['convite automático desligado', { ligado: false }, 'convites_desligados'],
    ['compra anterior ao corte', { compra_nova: false }, 'compra_anterior'],
    ['desligado e compra anterior', { ligado: false, compra_nova: false }, 'convites_desligados'],
  ] as const)('%s: espera sem hora e não manda', async (_caso, corte, motivo) => {
    const b = bancoFalso({ conferencias: [conferencia(corte)] });
    const r = await fila.processarCompra(b.admin, convite(), APP);
    expect(r).toEqual({ desfecho: 'adiado' });
    semSair(b);
    expect(dep.registrarEnvio).not.toHaveBeenCalled();
    expect(b.concluiu()).toEqual([expect.objectContaining({
      p_situacao: 'pendente', p_proxima_em: null, p_motivo: motivo, p_erro: null,
    })]);
  });

  it('a trava do envio em massa não segura o convite: travada e com a lista de teste vazia, manda', async () => {
    const b = bancoFalso({ config: { massa_liberada: false, emails_de_teste: [] } });
    expect(await fila.processarCompra(b.admin, convite(), APP)).toEqual({ desfecho: 'enviado' });
    expect(dep.enviarPeloProvedor).toHaveBeenCalledTimes(1);
    expect(dep.enviarPeloProvedor.mock.calls[0][0]).toMatchObject({ para: EMAIL });
  });

  it.each([
    ['membro de equipe', { membro: true }, 'membro_de_equipe', MENSAGEM_DO_MOTIVO.membro_de_equipe, true],
    ['conta sem e-mail', { email_atual: null, acesso: null }, 'sem_email', 'A conta ficou sem e-mail depois da compra.', true],
    ['e-mail trocado', { email_atual: 'outra@exemplo.com.br' }, 'email_mudou',
      'O e-mail da conta mudou depois da compra. O convite não saiu para o endereço novo.', true],
    ['endereço na lista de bloqueio', { bloqueio: { motivo: 'devolucao' } }, 'endereco_bloqueado',
      MENSAGEM_DO_MOTIVO.endereco_bloqueado, true],
    ['acesso vencido', { acesso: { tem_conta: true, tem_acesso: false, motivo: 'acesso_vencido' } },
      'conta_acesso_vencido', MENSAGEM_DO_MOTIVO.conta_acesso_vencido, true],
    // Os dois que só evitam repetição encerram a linha sem registro em Enviados.
    ['já avisado por outro caminho', { avisado_em: minutosAtras(1) }, 'ja_avisado',
      'Esta pessoa já recebeu um e-mail de acesso depois da compra, então o convite automático não saiu de novo.', false],
    ['confirmação ou renovação da mesma compra', { mesma_compra: true }, 'mesma_compra',
      'Esta compra já tem um e-mail de acesso enviado ou na fila. A confirmação ou a renovação dela não manda outro.', false],
  ] as const)('%s: barra com a frase do motivo, sem gerar link nem chamar o provedor', async (_caso, conta, motivo, frase, auditoria) => {
    const b = bancoFalso({ conferencias: [conferencia(conta)] });
    const r = await fila.processarCompra(b.admin, convite(), APP);
    expect(r).toEqual({ desfecho: 'bloqueado' });
    semSair(b);
    expect(b.chamou('email_travar_aviaozinho')).toBe(false);
    expect(b.concluiu()).toEqual([expect.objectContaining({
      p_id: 'c1', p_situacao: 'bloqueado', p_motivo: motivo, p_erro: frase,
    })]);
    if (!auditoria) {
      expect(dep.registrarEnvio).not.toHaveBeenCalled();
      return;
    }
    expect(dep.registrarEnvio).toHaveBeenCalledTimes(1);
    expect(registro()).toMatchObject({
      situacao: 'bloqueado', motivo_codigo: motivo, erro: frase, origem: 'automatico', evento_id: 'compra:c1',
      link_tipo: 'nenhum',
    });
  });

  it('a ordem: membro de equipe, e-mail, bloqueio, aviso já dado, mesma compra e acesso', async () => {
    const vencido = { tem_conta: true, tem_acesso: false, motivo: 'acesso_vencido' };
    const casos: Array<[Record<string, unknown>, string]> = [
      [{ membro: true, email_atual: null }, 'membro_de_equipe'],
      [{ bloqueio: { motivo: 'reclamacao' }, avisado_em: minutosAtras(1) }, 'endereco_bloqueado'],
      [{ avisado_em: minutosAtras(1), mesma_compra: true }, 'ja_avisado'],
      [{ mesma_compra: true, acesso: vencido }, 'mesma_compra'],
      [{ avisado_em: minutosAtras(1), acesso: vencido }, 'ja_avisado'],
    ];
    for (const [conta, motivo] of casos) {
      const b = bancoFalso({ conferencias: [conferencia(conta)] });
      await fila.processarCompra(b.admin, convite(), APP);
      expect(b.concluiu()[0], motivo).toMatchObject({ p_motivo: motivo });
    }
  });

  it('sem acesso logo depois da compra: espera 15 minutos pelo grupo', async () => {
    const semAcesso = { acesso: { tem_conta: true, tem_acesso: false, motivo: 'sem_acesso' } };
    const b = bancoFalso({ conferencias: [conferencia(semAcesso)] });
    const antes = Date.now();
    const r = await fila.processarCompra(b.admin, convite({ criado_em: minutosAtras(3) }), APP);
    expect(r).toEqual({ desfecho: 'adiado' });
    semSair(b);
    const [c] = b.concluiu();
    expect(c).toMatchObject({ p_situacao: 'pendente', p_motivo: 'aguardando_acesso', p_erro: null });
    const espera = new Date(String(c.p_proxima_em)).getTime() - antes;
    expect(espera).toBeGreaterThanOrEqual(15 * 60_000 - 1_000);
    expect(espera).toBeLessThanOrEqual(15 * 60_000 + 60_000);
  });

  it('sem acesso 24 horas depois da compra: barra', async () => {
    const semAcesso = { acesso: { tem_conta: true, tem_acesso: false, motivo: 'sem_acesso' } };
    const b = bancoFalso({ conferencias: [conferencia(semAcesso)] });
    const r = await fila.processarCompra(b.admin, convite({ criado_em: minutosAtras(24 * 60 + 1) }), APP);
    expect(r).toEqual({ desfecho: 'bloqueado' });
    expect(b.concluiu()[0]).toMatchObject({
      p_situacao: 'bloqueado', p_motivo: 'conta_sem_acesso', p_erro: MENSAGEM_DO_MOTIVO.conta_sem_acesso,
    });
  });

  it('conferência sem a leitura do acesso, com erro ou sem uma chave: volta à fila como erro, sem mandar', async () => {
    const sem = (chave: string) => {
      const c: Record<string, unknown> = conferencia();
      delete c[chave];
      return c;
    };
    const casos: Array<[Resposta, string]> = [
      [conferencia({ acesso: null }), 'acesso'],
      [conferencia({ acesso: { tem_conta: true } }), 'acesso'],
      [{ erro: 'conexão caiu' }, 'conexão caiu'],
      [sem('avisado_em'), 'avisado_em'],
      [sem('reservado'), 'reservado'],
    ];
    for (const [resposta, noLog] of casos) {
      const erros = vi.mocked(console.error);
      erros.mockClear();
      const b = bancoFalso({ conferencias: [resposta] });
      expect(await fila.processarCompra(b.admin, convite(), APP), noLog).toEqual({ desfecho: 'adiado' });
      semSair(b);
      expect(dep.registrarEnvio).not.toHaveBeenCalled();
      expect(b.concluiu(), noLog).toEqual([expect.objectContaining({ p_situacao: 'pendente', p_motivo: 'erro_interno' })]);
      expect(erros.mock.calls.map((c) => c.join(' ')).join('\n'), noLog).toContain(noLog);
    }
  });

  it('o quinto erro seguido antes do provedor encerra como falhou', async () => {
    const b = bancoFalso({ conferencias: [{ erro: 'conexão caiu' }] });
    const r = await fila.processarCompra(b.admin, convite({ erros: 4 }), APP);
    expect(r).toEqual({ desfecho: 'falhou' });
    expect(b.concluiu()).toEqual([expect.objectContaining({ p_situacao: 'falhou', p_motivo: 'erro_interno' })]);
    expect(String(b.concluiu()[0].p_erro)).toContain('conexão caiu');
  });

  it('linha que deixou de estar reservada: não mexe nela', async () => {
    const b = bancoFalso({ conferencias: [conferencia({ reservado: false })] });
    expect(await fila.processarCompra(b.admin, convite(), APP)).toEqual({ desfecho: 'adiado' });
    semSair(b);
    expect(b.concluiu()).toEqual([]);
    expect(dep.registrarEnvio).not.toHaveBeenCalled();
  });

  it('link de senha recente: o convite espera ele vencer; com senha, o aviso sai', async () => {
    const quando = '2026-09-17T10:00:00.000Z';
    const b = bancoFalso({ conferencias: [conferencia({ tem_senha: false, link_recente_em: quando })] });
    expect(await fila.processarCompra(b.admin, convite(), APP)).toEqual({ desfecho: 'adiado' });
    semSair(b);
    expect(b.concluiu()).toEqual([expect.objectContaining({
      p_situacao: 'pendente', p_motivo: 'link_recente', p_proxima_em: '2026-09-18T10:00:00.000Z',
    })]);
    const comSenha = bancoFalso({ conferencias: [conferencia({ link_recente_em: quando })] });
    expect(await fila.processarCompra(comSenha.admin, convite(), APP)).toEqual({ desfecho: 'enviado' });
  });

  it('endereço recusado sem rede ou pelo DNS: barra antes do link', async () => {
    dep.validarEndereco.mockReturnValueOnce({ ok: false, motivo: 'dominio_de_teste', mensagem: 'Domínio de teste.' });
    const semRede = bancoFalso();
    expect(await fila.processarCompra(semRede.admin, convite(), APP)).toEqual({ desfecho: 'bloqueado' });
    semSair(semRede);
    expect(semRede.concluiu()[0]).toMatchObject({ p_motivo: 'dominio_de_teste', p_erro: 'Domínio de teste.' });

    dep.checarEnderecos.mockResolvedValueOnce(new Map([[EMAIL, { ok: false, codigo: 'dominio_nao_recebe', mensagem: 'Não recebe.' }]]));
    const dns = bancoFalso();
    expect(await fila.processarCompra(dns.admin, convite(), APP)).toEqual({ desfecho: 'bloqueado' });
    semSair(dns);
    expect(dns.concluiu()[0]).toMatchObject({ p_motivo: 'dominio_nao_recebe' });
  });

  it('a marca da chamada não pegou: não gera link nem chama o provedor', async () => {
    const b = bancoFalso({ marcou: false, conferencias: [conferencia({ tem_senha: false })] });
    expect(await fila.processarCompra(b.admin, convite(), APP)).toEqual({ desfecho: 'adiado' });
    expect(b.generateLink).not.toHaveBeenCalled();
    expect(dep.enviarPeloProvedor).not.toHaveBeenCalled();
    expect(b.concluiu()).toEqual([]);
  });

  it('a compra deixa de contar como nova antes do provedor (o corte mudou): volta sem hora e sem link', async () => {
    const b = bancoFalso({ conferencias: [conferencia({ tem_senha: false }), conferencia({ tem_senha: false, compra_nova: false })] });
    expect(await fila.processarCompra(b.admin, convite(), APP)).toEqual({ desfecho: 'adiado' });
    expect(b.generateLink).not.toHaveBeenCalled();
    expect(dep.enviarPeloProvedor).not.toHaveBeenCalled();
    expect(b.concluiu()).toEqual([expect.objectContaining({
      p_situacao: 'pendente', p_proxima_em: null, p_motivo: 'compra_anterior',
    })]);
  });

  it('o convite automático é desligado antes do provedor: volta sem hora e não manda', async () => {
    const b = bancoFalso({ config: { convites_desde: null } });
    expect(await fila.processarCompra(b.admin, convite(), APP)).toEqual({ desfecho: 'adiado' });
    expect(dep.enviarPeloProvedor).not.toHaveBeenCalled();
    expect(b.chamou('email_travar_aviaozinho')).toBe(false);
    expect(b.concluiu()).toEqual([expect.objectContaining({
      p_situacao: 'pendente', p_proxima_em: null, p_motivo: 'convites_desligados',
    })]);
  });

  it('a fila pausa antes do provedor: volta e a rodada para', async () => {
    const b = bancoFalso({ config: { pausado_ate: new Date(Date.now() + 3_600_000).toISOString() } });
    expect(await fila.processarCompra(b.admin, convite(), APP)).toEqual({ desfecho: 'adiado', parar: 'pausa' });
    expect(dep.enviarPeloProvedor).not.toHaveBeenCalled();
    expect(b.concluiu()).toEqual([expect.objectContaining({ p_situacao: 'pendente', p_proxima_em: null, p_motivo: null })]);
  });

  it('a conta muda antes do provedor: barra na última olhada, sem gerar link nem pegar a trava', async () => {
    const b = bancoFalso({ conferencias: [conferencia({ tem_senha: false }), conferencia({ tem_senha: false, membro: true })] });
    expect(await fila.processarCompra(b.admin, convite(), APP)).toEqual({ desfecho: 'bloqueado' });
    expect(b.generateLink).not.toHaveBeenCalled();
    expect(b.chamou('email_travar_aviaozinho')).toBe(false);
    expect(dep.enviarPeloProvedor).not.toHaveBeenCalled();
    expect(b.concluiu()).toEqual([expect.objectContaining({ p_situacao: 'bloqueado', p_motivo: 'membro_de_equipe' })]);
    expect(registro()).toMatchObject({ situacao: 'bloqueado', link_tipo: 'nenhum', modelo: 'convite' });
  });

  it('outro e-mail de acesso sai no meio: a última olhada vê e barra sem gerar link', async () => {
    const b = bancoFalso({
      conferencias: [conferencia({ tem_senha: false }), conferencia({ tem_senha: false, avisado_em: minutosAtras(0) })],
    });
    expect(await fila.processarCompra(b.admin, convite(), APP)).toEqual({ desfecho: 'bloqueado' });
    expect(b.generateLink).not.toHaveBeenCalled();
    expect(b.concluiu()).toEqual([expect.objectContaining({ p_situacao: 'bloqueado', p_motivo: 'ja_avisado' })]);
    expect(dep.registrarEnvio).not.toHaveBeenCalled();
  });

  it('um link de senha sai no meio: o convite espera ele vencer, sem gerar outro', async () => {
    const quando = '2026-09-17T11:00:00.000Z';
    const b = bancoFalso({
      conferencias: [conferencia({ tem_senha: false }), conferencia({ tem_senha: false, link_recente_em: quando })],
    });
    expect(await fila.processarCompra(b.admin, convite(), APP)).toEqual({ desfecho: 'adiado' });
    expect(b.generateLink).not.toHaveBeenCalled();
    expect(b.chamou('email_travar_aviaozinho')).toBe(false);
    expect(b.concluiu()).toEqual([expect.objectContaining({
      p_situacao: 'pendente', p_motivo: 'link_recente', p_proxima_em: '2026-09-18T11:00:00.000Z',
    })]);
  });

  it('a trava do endereço está com o aviãozinho: espera 15 minutos sem gerar link nem soltar a trava dos outros', async () => {
    const b = bancoFalso({ trava: { travado: false, desde: minutosAtras(2) }, conferencias: [conferencia({ tem_senha: false })] });
    const antes = Date.now();
    expect(await fila.processarCompra(b.admin, convite(), APP)).toEqual({ desfecho: 'adiado' });
    expect(b.generateLink).not.toHaveBeenCalled();
    expect(dep.enviarPeloProvedor).not.toHaveBeenCalled();
    expect(b.chamou('email_destravar_aviaozinho')).toBe(false);
    const [c] = b.concluiu();
    expect(c).toMatchObject({ p_situacao: 'pendente', p_motivo: 'envio_recente' });
    const espera = new Date(String(c.p_proxima_em)).getTime() - antes;
    expect(espera).toBeGreaterThanOrEqual(15 * 60_000 - 1_000);
    expect(espera).toBeLessThanOrEqual(15 * 60_000 + 60_000);
  });

  it('a trava do endereço falha no banco: volta como erro, sem link', async () => {
    const b = bancoFalso({ trava: { erro: 'conexão caiu' } });
    expect(await fila.processarCompra(b.admin, convite(), APP)).toEqual({ desfecho: 'adiado' });
    expect(b.generateLink).not.toHaveBeenCalled();
    expect(dep.enviarPeloProvedor).not.toHaveBeenCalled();
    expect(b.concluiu()).toEqual([expect.objectContaining({ p_situacao: 'pendente', p_motivo: 'erro_interno' })]);
  });

  it('o link falha depois da trava: solta a trava e volta como erro', async () => {
    const b = bancoFalso({ conferencias: [conferencia({ tem_senha: false })] });
    b.generateLink.mockResolvedValueOnce({ data: null, error: { message: 'Auth fora do ar' } } as never);
    expect(await fila.processarCompra(b.admin, convite(), APP)).toEqual({ desfecho: 'adiado' });
    expect(dep.enviarPeloProvedor).not.toHaveBeenCalled();
    expect(b.rpcs.find((x) => x.nome === 'email_destravar_aviaozinho')?.args).toEqual({ p_email: EMAIL });
    expect(b.concluiu()).toEqual([expect.objectContaining({ p_situacao: 'pendente', p_motivo: 'erro_interno' })]);
  });

  it('a pessoa cria a senha no meio: volta sem mandar a mensagem errada', async () => {
    const b = bancoFalso({ conferencias: [conferencia({ tem_senha: false }), conferencia({ tem_senha: true })] });
    expect(await fila.processarCompra(b.admin, convite(), APP)).toEqual({ desfecho: 'adiado' });
    expect(dep.enviarPeloProvedor).not.toHaveBeenCalled();
    expect(b.concluiu()).toEqual([expect.objectContaining({ p_situacao: 'pendente', p_proxima_em: null, p_motivo: null })]);
  });

  it('a linha deixa de estar reservada antes do provedor: volta como erro, sem mandar', async () => {
    const b = bancoFalso({ conferencias: [conferencia(), conferencia({ reservado: false })] });
    expect(await fila.processarCompra(b.admin, convite(), APP)).toEqual({ desfecho: 'adiado' });
    expect(dep.enviarPeloProvedor).not.toHaveBeenCalled();
    expect(b.concluiu()).toEqual([expect.objectContaining({ p_situacao: 'pendente', p_motivo: 'erro_interno' })]);
  });

  const soltou = (b: ReturnType<typeof bancoFalso>) => b.chamou('email_destravar_aviaozinho');
  const espera = (c: Record<string, unknown>, antes: number) => new Date(String(c.p_proxima_em)).getTime() - antes;

  it('o provedor no limite: volta em 1 hora, solta a trava, pausa a fila e a rodada para', async () => {
    dep.enviarPeloProvedor.mockResolvedValueOnce({ ok: false, motivo: 'cota', erro: 'limite', provedor: 'resend', status: 429 });
    const b = bancoFalso();
    expect(await fila.processarCompra(b.admin, convite(), APP)).toEqual({ desfecho: 'adiado', parar: 'cota' });
    expect(b.concluiu()).toEqual([expect.objectContaining({ p_situacao: 'pendente', p_motivo: 'limite_do_provedor' })]);
    expect(b.rpcs.find((x) => x.nome === 'email_fila_pausar')?.args).toEqual({ p_minutos: 60, p_motivo: 'Limite do provedor atingido' });
    expect(dep.registrarEnvio).not.toHaveBeenCalled();
    expect(soltou(b)).toBe(true);
  });

  it('o provedor recusa o e-mail (4xx): falhou, com a auditoria e a trava solta', async () => {
    dep.enviarPeloProvedor.mockResolvedValueOnce({
      ok: false, motivo: 'recusado', erro: 'Endereço recusado.', provedor: 'resend', status: 422, codigo: 'validation_error',
    });
    const b = bancoFalso();
    expect(await fila.processarCompra(b.admin, convite(), APP)).toEqual({ desfecho: 'falhou' });
    expect(b.concluiu()).toEqual([expect.objectContaining({
      p_situacao: 'falhou', p_erro: 'Endereço recusado.', p_motivo: 'provedor_recusou',
    })]);
    expect(registro()).toMatchObject({ situacao: 'falhou', erro: 'Endereço recusado.' });
    expect(soltou(b)).toBe(true);
  });

  it.each([401, 403])('chave do provedor recusada (%i): o convite espera 1 hora, a trava sai e a rodada para', async (status) => {
    dep.enviarPeloProvedor.mockResolvedValueOnce({
      ok: false, motivo: 'recusado', erro: 'Chave inválida.', provedor: 'resend', status,
    });
    const b = bancoFalso();
    const antes = Date.now();
    expect(await fila.processarCompra(b.admin, convite(), APP)).toEqual({ desfecho: 'adiado', parar: 'configuracao' });
    const [c] = b.concluiu();
    expect(c).toMatchObject({ p_situacao: 'pendente', p_motivo: 'provedor_configuracao', p_erro: null });
    expect(espera(c, antes)).toBeGreaterThanOrEqual(60 * 60_000 - 1_000);
    expect(registro()).toMatchObject({ situacao: 'falhou', erro: 'Chave inválida.' });
    expect(soltou(b)).toBe(true);
  });

  it('provedor sem configuração: o convite espera e a rodada para', async () => {
    dep.enviarPeloProvedor.mockResolvedValueOnce({ ok: false, motivo: 'configuracao', erro: 'Falta RESEND_API_KEY', provedor: 'resend' });
    const b = bancoFalso();
    expect(await fila.processarCompra(b.admin, convite(), APP)).toEqual({ desfecho: 'adiado', parar: 'configuracao' });
    expect(b.concluiu()).toEqual([expect.objectContaining({ p_situacao: 'pendente', p_motivo: 'provedor_configuracao' })]);
  });

  it.each([500, 502, 503])('provedor fora do ar (%i): o convite espera 15 minutos, a trava sai e a rodada para', async (status) => {
    dep.enviarPeloProvedor.mockResolvedValueOnce({
      ok: false, motivo: 'recusado', erro: 'Erro interno do provedor.', provedor: 'resend', status,
    });
    const b = bancoFalso();
    const antes = Date.now();
    expect(await fila.processarCompra(b.admin, convite(), APP)).toEqual({ desfecho: 'adiado', parar: 'provedor' });
    const [c] = b.concluiu();
    expect(c).toMatchObject({ p_situacao: 'pendente', p_motivo: 'provedor_fora', p_erro: null });
    expect(espera(c, antes)).toBeGreaterThanOrEqual(15 * 60_000 - 1_000);
    expect(espera(c, antes)).toBeLessThanOrEqual(15 * 60_000 + 60_000);
    expect(soltou(b)).toBe(true);
  });

  it.each([
    [409, 'concurrent_idempotent_requests'],
    [422, 'invalid_idempotent_request'],
  ])('repetição recusada pela chave de idempotência (%i): incerto, sem repetir e com a trava', async (status, codigo) => {
    dep.enviarPeloProvedor.mockResolvedValueOnce({
      ok: false, motivo: 'recusado', erro: 'Chave já usada.', provedor: 'resend', status, codigo,
    });
    const b = bancoFalso();
    expect(await fila.processarCompra(b.admin, convite(), APP)).toEqual({ desfecho: 'incerto' });
    expect(b.concluiu()).toEqual([expect.objectContaining({
      p_situacao: 'incerto', p_motivo: 'provedor_sem_resposta',
      p_erro: 'Chave já usada. O convite pode ter saído e não será reenviado.',
    })]);
    expect(soltou(b)).toBe(false);
  });

  it('o provedor não responde ou a função cai depois dele: incerto, sem repetir e com a trava', async () => {
    dep.enviarPeloProvedor.mockResolvedValueOnce({ ok: false, motivo: 'tempo', erro: 'Tempo esgotado.', provedor: 'resend' });
    const semResposta = bancoFalso();
    expect(await fila.processarCompra(semResposta.admin, convite(), APP)).toEqual({ desfecho: 'incerto' });
    expect(semResposta.concluiu()).toEqual([expect.objectContaining({
      p_situacao: 'incerto', p_motivo: 'provedor_sem_resposta',
      p_erro: 'Tempo esgotado. O convite pode ter saído e não será reenviado.',
    })]);
    expect(soltou(semResposta)).toBe(false);

    dep.enviarPeloProvedor.mockRejectedValueOnce(new Error('caiu no meio'));
    const caiu = bancoFalso();
    expect(await fila.processarCompra(caiu.admin, convite(), APP)).toEqual({ desfecho: 'incerto' });
    expect(caiu.concluiu()).toEqual([expect.objectContaining({ p_situacao: 'incerto', p_motivo: 'erro_interno' })]);
    expect(soltou(caiu)).toBe(false);
  });

  it('enviado sem auditoria: a rodada para, porque a cota conta pela auditoria', async () => {
    dep.registrarEnvio.mockResolvedValueOnce(false);
    const b = bancoFalso();
    expect(await fila.processarCompra(b.admin, convite(), APP)).toEqual({ desfecho: 'enviado', parar: 'auditoria' });
    expect(b.concluiu()).toEqual([expect.objectContaining({ p_situacao: 'enviado' })]);
  });

  it('as frases novas seguem as regras de escrita', () => {
    const fonte = ler(FILA);
    const bloco = fonte.slice(fonte.indexOf('const FRASE_DA_COMPRA = {'), fonte.indexOf('} as const;', fonte.indexOf('const FRASE_DA_COMPRA = {')));
    const frases = [...bloco.matchAll(/:\s*"([^"]+)"/g)].map((m) => m[1]);
    expect(frases).toHaveLength(4);
    for (const frase of frases) {
      expect(frase).not.toContain('—');
      expect(frase).not.toMatch(/, e /);
      expect(frase).toMatch(/\.$/);
    }
  });
});

// ── 3. A rodada ───────────────────────────────────────────────────────────

describe('email-fila: a rodada com convites e lotes', () => {
  const fila = carregarFila();

  beforeEach(() => {
    dep.carregarModelo.mockReset().mockResolvedValue({ ok: true, modelo: { html: '<p>Oi</p>', assunto: 'Assunto' } });
    dep.checarEnderecos.mockReset().mockImplementation(async (_a: unknown, lista: string[]) =>
      new Map(lista.map((e) => [e, { ok: true }])));
    dep.enviarPeloProvedor.mockReset().mockResolvedValue({ ok: true, id: 'prov-1', provedor: 'resend' });
    dep.registrarEnvio.mockReset().mockResolvedValue(true);
    dep.validarEndereco.mockReset().mockImplementation((e: string) => ({ ok: true, email: e }));
    dep.provedorConfigurado.mockReset().mockReturnValue({ ok: true });
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(console, 'log').mockImplementation(() => {});
  });
  afterEach(() => vi.restoreAllMocks());

  it('modo compras: manda os convites e não toca nos lotes', async () => {
    const b = bancoFalso({ convites: [[convite()]] });
    const r = await fila.processar(b.admin, Date.now(), APP, 'compras');
    expect(r).toMatchObject({ ok: true, processados: 1, enviados: 1, convites_enviados: 1, parou_por: null });
    expect(b.chamou('email_fila_pegar')).toBe(false);
    // Os presos dos dois lados são destravados antes.
    const nomes = b.nomes();
    expect(nomes.indexOf('email_compra_destravar')).toBeLessThan(nomes.indexOf('email_compra_pegar'));
    expect(nomes.indexOf('email_fila_destravar')).toBeLessThan(nomes.indexOf('email_compra_pegar'));
  });

  it('modo processar: os convites saem antes dos lotes e a contagem soma os dois', async () => {
    const b = bancoFalso({ convites: [[convite()]], lotes: [] });
    const r = await fila.processar(b.admin, Date.now(), APP);
    expect(r).toMatchObject({ ok: true, enviados: 1, convites_enviados: 1 });
    const nomes = b.nomes();
    expect(nomes.indexOf('email_compra_pegar')).toBeGreaterThan(-1);
    expect(nomes.indexOf('email_fila_pegar')).toBeGreaterThan(nomes.lastIndexOf('email_compra_pegar'));
  });

  it('erro ao ler os convites: a rodada falha sem tocar nos lotes', async () => {
    const b = bancoFalso({ convites: [{ erro: 'função não existe' }] });
    const r = await fila.processar(b.admin, Date.now(), APP);
    expect(r).toMatchObject({ ok: false, parou_por: 'erro' });
    expect(String(r.erro)).toContain('convites das compras');
    expect(b.chamou('email_fila_pegar')).toBe(false);
  });

  it('o provedor no limite num convite: o resto volta à fila e os lotes não rodam', async () => {
    dep.enviarPeloProvedor.mockResolvedValueOnce({ ok: false, motivo: 'cota', erro: 'limite', provedor: 'resend' });
    const b = bancoFalso({ convites: [[convite(), convite({ id: 'c2', email: 'bia@exemplo.com.br' })]] });
    const r = await fila.processar(b.admin, Date.now(), APP);
    expect(r).toMatchObject({ ok: true, parou_por: 'cota', enviados: 0, adiados: 2 });
    expect(b.concluiu()).toEqual([
      expect.objectContaining({ p_id: 'c1', p_situacao: 'pendente', p_motivo: 'limite_do_provedor' }),
      expect.objectContaining({ p_id: 'c2', p_situacao: 'pendente', p_proxima_em: null }),
    ]);
    expect(b.chamou('email_fila_pegar')).toBe(false);
  });

  it('convite devolvido sem hora não é tratado de novo na mesma rodada', async () => {
    // A trava fechou: o convite volta sem hora e o banco o entrega de novo.
    const b = bancoFalso({
      convites: [[convite()], [convite()]],
      conferencias: [conferencia({ ligado: false })],
    });
    const r = await fila.processar(b.admin, Date.now(), APP, 'compras');
    expect(r).toMatchObject({ ok: true, processados: 1, adiados: 1, enviados: 0 });
    expect(b.vezes('email_compra_pegar')).toBe(2);
    expect(b.vezes('email_compra_conferir')).toBe(1);
    // A segunda entrega volta direto, sem conferir de novo.
    expect(b.concluiu().map((c) => c.p_situacao)).toEqual(['pendente', 'pendente']);
  });

  it('sem provedor configurado: nada é pego, nem convite nem lote', async () => {
    dep.provedorConfigurado.mockReturnValue({ ok: false, erro: 'RESEND_API_KEY ausente' });
    const b = bancoFalso({ convites: [[convite()]] });
    const r = await fila.processar(b.admin, Date.now(), APP);
    expect(r).toMatchObject({ ok: false, parou_por: 'configuracao' });
    expect(b.chamou('email_compra_pegar')).toBe(false);
    expect(b.chamou('email_fila_pegar')).toBe(false);
  });
});

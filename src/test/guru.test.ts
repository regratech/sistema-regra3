// As decisões da integração com o Guru, conferidas caso a caso.
//
// Por que estas funções têm teste e o resto do módulo não: o Guru **não tem
// sandbox** — o teste ponta a ponta é compra real, com cartão, reembolsada
// depois. Então cada regra que dá para verificar sem rede tem que ser
// verificada sem rede, senão a primeira vez que ela roda é com o dinheiro de um
// aluno em cima.
//
// Os casos abaixo saíram um a um da verificação adversarial do parecer
// (docs/GURU.md): cada `it` é um cenário de falha que alguém tentou provocar.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import ts from 'typescript';
import { describe, it, expect, vi } from 'vitest';
import {
  chaveDoEvento, decidirAcao, ehTerminal, extrairCarimbo,
  modoSenhaPermitido, nomeOuEmail, normalizarEmail, normalizarTelefone,
  precedencia, produtosDoEvento, senhaDoTelefone, type StatusGuru,
} from '@/lib/guru';

// Espelho do seed de `calendario.guru_status` na migration 20260903120000.
const CATALOGO: StatusGuru[] = [
  { status: 'chargeback',      rank: 100, acao: 'revogar',  terminal: true },
  { status: 'refunded',        rank: 90,  acao: 'revogar',  terminal: true },
  { status: 'canceled',        rank: 80,  acao: 'revogar',  terminal: true },
  { status: 'expired',         rank: 70,  acao: 'revogar',  terminal: true },
  { status: 'completed',       rank: 50,  acao: 'liberar',  terminal: false },
  { status: 'dispute',         rank: 45,  acao: 'revisar',  terminal: false },
  { status: 'active',          rank: 42,  acao: 'liberar',  terminal: false },
  { status: 'approved',        rank: 40,  acao: 'liberar',  terminal: false },
  { status: 'pastdue',         rank: 35,  acao: 'revisar',  terminal: false },
  { status: 'trial',           rank: 30,  acao: 'liberar',  terminal: false },
  { status: 'waiting_payment', rank: 10,  acao: 'aguardar', terminal: false },
  { status: 'abandoned',       rank: 5,   acao: 'ignorar',  terminal: false },
];

describe('decidirAcao — o que fazer com cada status', () => {
  it('aprovado e concluído liberam', () => {
    expect(decidirAcao('approved', CATALOGO)).toBe('liberar');
    expect(decidirAcao('completed', CATALOGO)).toBe('liberar');
  });

  it('reembolso e chargeback revogam', () => {
    expect(decidirAcao('refunded', CATALOGO)).toBe('revogar');
    expect(decidirAcao('chargeback', CATALOGO)).toBe('revogar');
  });

  it('boleto pendente aguarda — não libera e não manda e-mail', () => {
    expect(decidirAcao('waiting_payment', CATALOGO)).toBe('aguardar');
  });

  it('reembolso apenas SOLICITADO vai para revisão, não revoga', () => {
    // É a janela em que a Regra 3 ainda reverte a venda conversando.
    expect(decidirAcao('dispute', CATALOGO)).toBe('revisar');
  });

  it('status desconhecido cai em revisão — nunca libera, nunca ignora', () => {
    // O caso que importa: o marketing lança um produto novo, o Guru começa a
    // mandar um status que ninguém mapeou. Liberar seria acesso de graça;
    // ignorar seria cliente pagando e não recebendo, em silêncio.
    expect(decidirAcao('status_que_o_guru_inventou', CATALOGO)).toBe('revisar');
    expect(decidirAcao('', CATALOGO)).toBe('revisar');
    expect(decidirAcao(null, CATALOGO)).toBe('revisar');
    expect(decidirAcao(undefined, CATALOGO)).toBe('revisar');
  });

  it('não se importa com caixa nem espaço no status', () => {
    expect(decidirAcao('  APPROVED ', CATALOGO)).toBe('liberar');
  });
});

describe('precedência — evento fora de ordem', () => {
  it('revogação sempre vence aprovação', () => {
    expect(precedencia('refunded', CATALOGO)).toBeGreaterThan(precedencia('approved', CATALOGO));
    expect(precedencia('chargeback', CATALOGO)).toBeGreaterThan(precedencia('refunded', CATALOGO));
  });

  it('transitório nunca vence estado definitivo', () => {
    expect(precedencia('waiting_payment', CATALOGO)).toBeLessThan(precedencia('approved', CATALOGO));
  });

  it('status desconhecido tem precedência zero: não sobrescreve nada', () => {
    expect(precedencia('sei_la', CATALOGO)).toBe(0);
  });

  it('só as revogações são terminais', () => {
    // `rejected`/`failed` NÃO podem ser terminais: uma nova tentativa de
    // pagamento da mesma transação ainda pode aprovar.
    expect(ehTerminal('refunded', CATALOGO)).toBe(true);
    expect(ehTerminal('approved', CATALOGO)).toBe(false);
    expect(ehTerminal('abandoned', CATALOGO)).toBe(false);
  });
});

describe('normalizarEmail — a chave de login', () => {
  it('maiúscula e espaço não criam segunda conta', () => {
    expect(normalizarEmail('  Joao@Buffet.COM ')).toBe('joao@buffet.com');
  });

  it('vazio e nulo viram string vazia, não quebram', () => {
    expect(normalizarEmail(null)).toBe('');
    expect(normalizarEmail(undefined)).toBe('');
    expect(normalizarEmail('   ')).toBe('');
  });
});

describe('nomeOuEmail — nome vazio não vira empresa sem nome', () => {
  it('usa o nome quando existe', () => {
    expect(nomeOuEmail(' Buffet do João ', 'joao@buffet.com')).toBe('Buffet do João');
  });

  it('nome só com espaço cai no e-mail', () => {
    expect(nomeOuEmail('   ', 'Joao@Buffet.com')).toBe('joao@buffet.com');
    expect(nomeOuEmail(null, 'joao@buffet.com')).toBe('joao@buffet.com');
  });
});

describe('normalizarTelefone — a ambiguidade DDI × DDD do payload', () => {
  it('local_code como DDD monta o número brasileiro', () => {
    expect(normalizarTelefone('11', '987650001')).toBe('+5511987650001');
  });

  it('local_code como DDI (o "55" do exemplo da doc) também monta', () => {
    expect(normalizarTelefone('55', '11987650001')).toBe('+5511987650001');
  });

  it('TODO DDD brasileiro vira número brasileiro, não estrangeiro', () => {
    // Metade dos DDDs também é DDI de algum país, e o número resultante é
    // VÁLIDO lá — então o erro passa pelo validador sem reclamar: 27 vira
    // África do Sul, 31 Holanda, 34 Espanha, 41 Suíça, 48 Polônia, 51 Peru,
    // 62 Indonésia, 81 Japão. Foi assim que a primeira versão saiu, porque o
    // teste só cobria o DDD 11.
    const ddds = ['11', '21', '27', '31', '34', '41', '48', '51', '61', '62', '71', '81', '85', '91'];
    for (const ddd of ddds) {
      expect(normalizarTelefone(ddd, '987650001'), `DDD ${ddd}`).toBe(`+55${ddd}987650001`);
    }
  });

  it('máscara no meio do caminho não atrapalha', () => {
    expect(normalizarTelefone('(11)', '98765-0001')).toBe('+5511987650001');
  });

  it('número já completo com país é aceito', () => {
    expect(normalizarTelefone('', '5511987650001')).toBe('+5511987650001');
  });

  it('telefone fixo de 10 dígitos vale', () => {
    expect(normalizarTelefone('11', '32620001')).toBe('+551132620001');
  });

  it('sem telefone devolve null — é campo opcional no Guru', () => {
    expect(normalizarTelefone('11', '')).toBeNull();
    expect(normalizarTelefone(null, null)).toBeNull();
  });

  it('lixo devolve null em vez de inventar número', () => {
    expect(normalizarTelefone('', '123')).toBeNull();
  });
});

describe('senhaDoTelefone — o modo opcional, com as travas', () => {
  it('é o número nacional completo, só dígitos', () => {
    // Não "os 8 últimos": contar dígitos gera chamado de suporte.
    expect(senhaDoTelefone('+5511987650001')).toBe('11987650001');
  });

  it('número de fora do Brasil devolve null e o processador cai no convite', () => {
    // O cliente pagou; ele tem que entrar de algum jeito.
    expect(senhaDoTelefone('+351912345678')).toBeNull();
    expect(senhaDoTelefone('+14155552671')).toBeNull();
  });

  it('sem telefone ou inválido devolve null', () => {
    expect(senhaDoTelefone(null)).toBeNull();
    expect(senhaDoTelefone('')).toBeNull();
    expect(senhaDoTelefone('+5500000')).toBeNull();
  });
});

describe('modoSenhaPermitido — senha previsível não abre o financeiro do vizinho', () => {
  it('grupo com CRM recusa o modo senha', () => {
    expect(modoSenhaPermitido(['eventos', 'crm', 'meus_dados'])).toBe(false);
  });

  it('grupo com Financeiro recusa o modo senha', () => {
    expect(modoSenhaPermitido(['eventos', 'financeiro'])).toBe(false);
  });

  it('grupo com Conversas recusa o modo senha (as conversas de WhatsApp dos clientes)', () => {
    expect(modoSenhaPermitido(['eventos', 'conversas'])).toBe(false);
  });

  it('grupo só de calendário permite', () => {
    expect(modoSenhaPermitido(['eventos', 'proximas_acoes', 'meus_dados'])).toBe(true);
  });

  it('grupo vazio permite', () => {
    expect(modoSenhaPermitido([])).toBe(true);
  });
});

describe('produtosDoEvento — order bump é produto próprio', () => {
  const venda = {
    product: { internal_id: 'p-principal', name: 'Organização 2026', marketplace_id: 'mkt-999' },
    items: [
      { product: { internal_id: 'p-principal', name: 'Organização 2026' } },
      { product: { internal_id: 'p-bump', name: 'Planilha de Custos' } },
    ],
  };

  it('pega o produto principal e o do bump', () => {
    const achados = produtosDoEvento(venda);
    expect(achados.map((a) => a.produtoId)).toEqual(['p-principal', 'p-bump']);
  });

  it('deduplica, mantendo o principal na frente', () => {
    const achados = produtosDoEvento(venda);
    expect(achados.filter((a) => a.produtoId === 'p-principal')).toHaveLength(1);
    expect(achados[0].principal).toBe(true);
    expect(achados[1].principal).toBe(false);
  });

  it('usa internal_id, nunca marketplace_id', () => {
    // marketplace_id é o id no processador de pagamento: muda se a Regra 3
    // trocar de gateway, e levaria todo o de-para com ele.
    const achados = produtosDoEvento(venda);
    expect(achados.map((a) => a.produtoId)).not.toContain('mkt-999');
  });

  it('lê a oferta quando ela vem', () => {
    const comOferta = {
      product: { internal_id: 'p-1', name: 'Turma', offer: { id: 'of-light', name: 'Light' } },
    };
    expect(produtosDoEvento(comOferta)[0].ofertaId).toBe('of-light');
  });

  it('item sem internal_id é descartado em vez de virar produto fantasma', () => {
    const sujo = {
      product: { internal_id: 'p-1', name: 'Bom' },
      items: [{ product: { name: 'Sem id' } }, { nada: true }, null],
    };
    expect(produtosDoEvento(sujo).map((a) => a.produtoId)).toEqual(['p-1']);
  });

  it('payload vazio, nulo ou de outro formato devolve lista vazia', () => {
    expect(produtosDoEvento(null)).toEqual([]);
    expect(produtosDoEvento({})).toEqual([]);
    expect(produtosDoEvento('não é objeto')).toEqual([]);
  });
});

describe('extrairCarimbo — a hora do Guru, não a de chegada', () => {
  it('cancelamento manda sobre atualização', () => {
    const carimbo = extrairCarimbo({
      dates: { canceled_at: '2026-09-02T10:00:00Z', updated_at: '2026-09-03T10:00:00Z' },
    });
    expect(carimbo).toBe('2026-09-02T10:00:00.000Z');
  });

  it('cai para confirmed_at e depois para updated_at', () => {
    expect(extrairCarimbo({ dates: { confirmed_at: '2026-09-01T12:00:00Z' } }))
      .toBe('2026-09-01T12:00:00.000Z');
    expect(extrairCarimbo({ dates: { updated_at: '2026-09-01T12:00:00Z' } }))
      .toBe('2026-09-01T12:00:00.000Z');
  });

  it('data impossível é ignorada em vez de virar Invalid Date no banco', () => {
    expect(extrairCarimbo({ dates: { updated_at: 'ontem à tarde' } })).toBeNull();
  });

  it('sem datas devolve null', () => {
    expect(extrairCarimbo({})).toBeNull();
    expect(extrairCarimbo(null)).toBeNull();
  });
});

describe('chaveDoEvento — idempotência de negócio', () => {
  it('o mesmo evento reenviado produz a mesma chave', () => {
    const a = chaveDoEvento({ tipo: 'transaction', objetoId: 'tx-1', status: 'approved' });
    const b = chaveDoEvento({ tipo: 'transaction', objetoId: 'tx-1', status: 'approved' });
    expect(a).toBe(b);
  });

  it('a chave NÃO depende do id do disparo', () => {
    // O identificador do cabeçalho é gerado a cada envio: ancorar nele faria
    // retentativa e reenvio manual criarem dois convites, e o segundo invalida
    // o link do primeiro — que é o que o cliente costuma abrir.
    const comRequestId = chaveDoEvento({
      tipo: 'transaction', objetoId: 'tx-1', status: 'approved',
      // @ts-expect-error de propósito: request_id não faz parte da chave
      requestId: 'req-abc',
    });
    expect(comRequestId).toBe(chaveDoEvento({ tipo: 'transaction', objetoId: 'tx-1', status: 'approved' }));
  });

  it('mudança de status é evento novo', () => {
    const aprovado = chaveDoEvento({ tipo: 'transaction', objetoId: 'tx-1', status: 'approved' });
    const devolvido = chaveDoEvento({ tipo: 'transaction', objetoId: 'tx-1', status: 'refunded' });
    expect(aprovado).not.toBe(devolvido);
  });

  it('cada ciclo da assinatura é evento novo', () => {
    const c1 = chaveDoEvento({ tipo: 'subscription', objetoId: 'sub-1', status: 'active', ciclo: 1 });
    const c2 = chaveDoEvento({ tipo: 'subscription', objetoId: 'sub-1', status: 'active', ciclo: 2 });
    expect(c1).not.toBe(c2);
  });

  it('não colide entre transação e assinatura de mesmo id', () => {
    expect(chaveDoEvento({ tipo: 'transaction', objetoId: 'x', status: 'approved' }))
      .not.toBe(chaveDoEvento({ tipo: 'subscription', objetoId: 'x', status: 'approved' }));
  });
});


// Decisão do dono de 16/09/2026: a aba Plataformas saiu e o acesso por compra é
// o GRUPO DA OFERTA até o VENCIMENTO DA OFERTA. A regra mora na Edge Function
// (Deno, fora do alcance do vitest), então o que se confere aqui é o texto
// dela: o que `resolverAcesso` lê e o que as pendências dizem.
describe('guru-processador: acesso só pela oferta', () => {
  const fonte = readFileSync(join(process.cwd(), 'supabase/functions/guru-processador/index.ts'), 'utf8')
    .replace(/\r\n/g, '\n');
  const semComentarios = (texto: string) => texto.split('\n')
    .filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l))
    .join('\n');
  const corpoDe = (nome: string) => {
    const i = fonte.indexOf(`async function ${nome}(`);
    expect(i, nome).toBeGreaterThan(-1);
    const j = fonte.indexOf('\n}\n', i);
    return semComentarios(fonte.slice(i, j));
  };

  // Pedido do dono de 06/10/2026 (migração 20261006230000): o prazo é a
  // validade da OFERTA em dias, contada da compra. A data fixa saiu, e os dias
  // do produto continuam fora (decisão de 16/09/2026).
  it('resolverAcesso não lê nada do produto e conta a validade da oferta da compra', () => {
    const corpo = corpoDe('resolverAcesso');
    expect(corpo).not.toContain('guru_produtos');
    expect(corpo).not.toMatch(/\bativo\b|exige_oferta_mapeada/);
    expect(corpo).not.toContain('data_vencimento');
    expect(corpo).toContain('"guru_ofertas"');
    expect(corpo).toContain('.select("group_id, duracao_dias, nome")');
    expect(corpo).toContain('fimDaCompra(compraEm, dias)');
    // Libera só com grupo na oferta, e a compra fora do prazo não fica pronta.
    expect(corpo).toMatch(/pronto: !!groupId && !vencida/);
  });

  it('a releitura da corrida usa a mesma conta, e a data fixa não é lida em lugar nenhum', () => {
    const corpo = corpoDe('algumaOfertaLiberaAgora');
    expect(corpo).toContain('.select("oferta_id, group_id, duracao_dias")');
    expect(corpo).toContain('fimDaCompra(compraEm, diasDaOferta(o.duracao_dias))');
    expect(semComentarios(fonte)).not.toContain('data_vencimento');
    expect(fonte).not.toContain('fimDoVencimento');
  });

  it('o fim é o fim do dia em Brasília e o direito começa na data da compra', () => {
    expect(fonte).toContain('return `${dia}T23:59:59.999-03:00`;');
    const corpo = corpoDe('processarEvento');
    expect(corpo).toContain('const compraEm = dataDaCompra(bruto, agora);');
    expect(corpo).toContain('inicio: compraEm, fim,');
    expect(corpo).not.toContain('inicio: agora.toISOString()');
  });

  it('as pendências e o modo testar não falam mais de Plataformas, de produto ligado nem do aviãozinho', () => {
    const codigo = semComentarios(fonte);
    expect(codigo).not.toMatch(/Plataformas/);
    expect(codigo).not.toMatch(/\blibere\b|\breprocesse\b/i);
    expect(codigo).not.toMatch(/\.eq\("ativo"/);
    expect(codigo).toContain('Configurações, Grupos de acesso, Ofertas');
    // Revisão de 16/09/2026: o envio do aviãozinho está travado e ele não
    // enxerga order bump. Quem resolve é a oferta, que devolve a venda à fila.
    expect(codigo).not.toMatch(/aviãozinho|aviaozinho/i);
    expect(codigo).not.toContain('Configurações, Clientes');
    expect(codigo).toContain('a venda volta para a fila sozinha');
    expect(codigo).toContain('ofertas_com_grupo');
  });

  it('o retorno da sincronização é lido antes de concluir', () => {
    const corpo = corpoDe('processarEvento');
    const sincroniza = corpo.lastIndexOf('rpc("guru_sincronizar_grupos"');
    const confere = corpo.indexOf('faltouGrupoNaSincronizacao(sincronizado)');
    expect(sincroniza).toBeGreaterThan(-1);
    expect(confere).toBeGreaterThan(sincroniza);
    expect(corpo.indexOf('return vencidas.length || bloqueados.length ? "revisao" : "concluido"')).toBeGreaterThan(confere);
  });
});

// A Edge Function inteira, rodando aqui dentro. O arquivo é transpilado com o
// TypeScript do projeto, sem os dois imports `jsr:` e com um `Deno` de mentira;
// o cliente do Supabase é um banco falso que responde por tabela e anota cada
// chamada. Assim o que se confere é o que a função FAZ (o que grava, em que
// ordem, o que devolve), e não só o texto dela.
interface ErroDoFluxo extends Error { tipo: 'permanente' | 'transitorio' }
interface Processador {
  processarEvento: (admin: unknown, ev: Record<string, unknown>, cfg: Record<string, unknown>) => Promise<string>;
  ErroDoFluxo: abstract new (...args: never[]) => ErroDoFluxo;
  resumoDosBloqueados: (bloqueados: Array<Record<string, unknown>>, liberou: boolean) => string;
  resumoDasVencidas: (vencidas: Array<Record<string, unknown>>, liberou: boolean) => string;
  faltouGrupoNaSincronizacao: (retorno: unknown) => string | null;
  eOEstadoGravado: (gravado: unknown, status: string, carimbo: string | null) => boolean;
  fimDaCompra: (compraEm: string, dias: number | null | undefined) => string | null;
  dataDaCompra: (bruto: Record<string, unknown>, agora: Date) => string;
}

type Porta = (req: Request) => Promise<Response>;

/**
 * `env` são os segredos que a função lê; `cliente` é o que `createClient`
 * devolve. A porta (`Deno.serve`) fica guardada para os testes de quem entra.
 */
function carregarProcessador(opcoes: { env?: Record<string, string>; cliente?: () => unknown } = {}):
  Processador & { porta: Porta } {
  const fonte = readFileSync(join(process.cwd(), 'supabase/functions/guru-processador/index.ts'), 'utf8')
    .replace(/\r\n/g, '\n')
    .replace(/^import .*$/gm, '');
  const js = ts.transpileModule(fonte, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
  }).outputText.replace(/^export \{\};?\s*$/m, '');
  let porta: Porta | null = null;
  const deno = {
    env: { get: (nome: string) => opcoes.env?.[nome] },
    serve: (h: Porta) => { porta = h; },
  };
  const semCliente = () => { throw new Error('o teste não cria cliente de verdade'); };
  const fabrica = new Function('Deno', 'createClient', `${js}
return { processarEvento, ErroDoFluxo, resumoDosBloqueados, resumoDasVencidas,
         faltouGrupoNaSincronizacao, eOEstadoGravado, fimDaCompra, dataDaCompra };`);
  const proc = fabrica(deno, opcoes.cliente ?? semCliente) as Processador;
  if (!porta) throw new Error('a função não registrou a porta');
  return { ...proc, porta };
}

interface Chamada { alvo: string; op: string; args: unknown[]; filtros: unknown[][] }
interface Resposta { data?: unknown; error?: { message: string; code?: string } | null; count?: number | null }
interface OfertaFalsa { produto_id: string; nome: string; group_id: string | null; duracao_dias: number | null }
interface Cenario {
  ofertas?: Record<string, OfertaFalsa>;
  /** Quem `guru_user_por_email` acha. */
  usuario?: string | null;
  /** O retorno de `guru_sincronizar_grupos`. */
  sincronizacao?: unknown;
  avancou?: boolean;
  /** A linha de `guru_objeto` depois do avanço. */
  gravado?: unknown;
  /** Quem `guru_user_por_email` acha da segunda busca em diante (depois de perder a trava). */
  usuarioNaSegundaBusca?: string | null;
  /** Quantos e-mails este evento já pôs na fila numa passada anterior. */
  emailsDoEvento?: number;
  /** A conta achada tem a marca `precisa_definir_senha` (nunca teve senha). */
  semSenha?: boolean;
  /** `getUserById` falha. */
  contaIlegivel?: boolean;
  /** A pessoa já tem convite na fila (o índice único barra o segundo). */
  conviteJaNaFila?: boolean;
  /** O insert do convite falha com um erro que não é o do índice. */
  conviteFalha?: boolean;
  /** O erro do `createUser`; sem ele a conta nasce. */
  criarContaFalha?: string | { message: string; status?: number; name?: string };
  /** A trava de `guru_conta` deste e-mail já existe (o insert dá 23505). */
  travaOcupada?: boolean;
  /** A trava existente não tem usuário e é velha: o update que a toma devolve a linha. */
  travaAbandonada?: boolean;
  /** Gravar o usuário na trava falha. */
  gravarTravaFalha?: boolean;
  /** Mudança na oferta logo depois da primeira leitura dela (a tela salvando no meio). */
  mudaDepoisDaLeitura?: Record<string, Partial<OfertaFalsa>>;
  /** A releitura das ofertas bloqueadas falha. */
  releituraFalha?: boolean;
  /** A linha de `guru_config`. */
  config?: Record<string, unknown>;
  /** O tamanho de cada lote que `guru_pegar_lote` devolve, em ordem; depois, vazio. */
  lotes?: number[];
  /** Cada lote avança este relógio em `passo` milissegundos. */
  relogio?: { agora: number; passo: number };
  /** Quantos eventos a contagem final acha em "pendente". */
  pendentesNoFim?: number;
  /** A contagem final falha. */
  contagemFalha?: boolean;
  /** Token do Authorization para o id da conta que ele representa. */
  tokens?: Record<string, string>;
  /** Ids das contas com papel de admin. */
  admins?: string[];
}

function bancoFalso(c: Cenario) {
  const chamadas: Chamada[] = [];
  // Cópia: a mudança no meio do processamento não pode vazar para outro teste.
  const ofertas: Record<string, OfertaFalsa> = structuredClone(c.ofertas ?? {});
  const mudancas = { ...(c.mudaDepoisDaLeitura ?? {}) };
  let buscas = 0;
  let lotesPegos = 0;
  const responder = (ch: Chamada): Resposta => {
    const filtro = (nome: string) => ch.filtros.find((f) => f[0] === nome);
    switch (`${ch.op} ${ch.alvo}`) {
      case 'rpc guru_avancar_objeto': return { data: c.avancou ?? true };
      case 'rpc guru_user_por_email':
        buscas++;
        return { data: buscas > 1 && 'usuarioNaSegundaBusca' in c ? c.usuarioNaSegundaBusca : c.usuario ?? null };
      case 'rpc guru_sincronizar_grupos':
        return { data: 'sincronizacao' in c ? c.sincronizacao : { grupos: 1, incluidos: 1, removidos: 0 } };
      case 'select guru_status': return { data: { acao: 'liberar' } };
      case 'select guru_objeto': return { data: c.gravado ?? null };
      case 'select guru_config': return { data: c.config ?? null };
      case 'select guru_ofertas': {
        const lista = filtro('in');
        if (lista) {
          if (c.releituraFalha && String(ch.args[0]).includes('group_id')) return { error: { message: 'sem leitura' } };
          const ids = (lista[2] as string[]).filter((id) => ofertas[id]);
          return { data: ids.map((id) => ({ oferta_id: id, ...ofertas[id] })) };
        }
        const id = String(filtro('eq')?.[2]);
        const lida = ofertas[id] ? { ...ofertas[id] } : null;
        if (mudancas[id]) {
          ofertas[id] = { ...ofertas[id], ...mudancas[id] };
          delete mudancas[id];
        }
        return { data: lida };
      }
      case 'select members': return { data: null };
      case 'select guru_envio_email': return { count: c.emailsDoEvento ?? 0 };
      case 'insert guru_envio_email': {
        const convite = (ch.args[0] as { tipo?: string }).tipo === 'convite';
        if (c.conviteFalha && convite) return { error: { message: 'falhou', code: 'XX000' } };
        return c.conviteJaNaFila && convite ? { error: { message: 'duplicate key', code: '23505' } } : {};
      }
      case 'insert guru_conta':
        return c.travaOcupada ? { error: { message: 'duplicate key', code: '23505' } } : {};
      case 'update guru_conta':
        if (filtro('lt')) return { data: c.travaAbandonada ? [{ email_norm: 'ana@buffet.com' }] : [] };
        return c.gravarTravaFalha ? { error: { message: 'sem gravação' } } : {};
      case 'select guru_eventos':
        return c.contagemFalha ? { error: { message: 'sem contagem' } } : { count: c.pendentesNoFim ?? 0 };
      case 'select user_roles': {
        const quem = ch.filtros.find((f) => f[0] === 'eq' && f[1] === 'user_id')?.[2];
        return { data: (c.admins ?? []).includes(String(quem)) ? [{ role: 'admin' }] : [] };
      }
      case 'rpc guru_pegar_lote': {
        const n = c.lotes?.[lotesPegos] ?? 0;
        lotesPegos++;
        if (c.relogio) c.relogio.agora += c.relogio.passo;
        return {
          data: Array.from({ length: n }, (_, k) => ({
            ...evento({ product: CURSO }), id: `ev-${lotesPegos}-${k}`, transacao_id: `tx-${lotesPegos}-${k}`,
          })),
        };
      }
      case 'rpc guru_destravar': return { data: 0 };
      default: return {};
    }
  };
  const resolver = (ch: Chamada) => {
    chamadas.push(ch);
    return Promise.resolve({ data: null, error: null, count: null, ...responder(ch) });
  };
  const consulta = (alvo: string) => {
    const ch: Chamada = { alvo, op: '', args: [], filtros: [] };
    const q: Record<string, unknown> = {};
    const anota = (nome: string) => (...args: unknown[]) => { ch.filtros.push([nome, ...args]); return q; };
    const operacao = (op: string) => (...args: unknown[]) => { ch.op = op; ch.args = args; return q; };
    Object.assign(q, {
      select: (...args: unknown[]) => { if (!ch.op) { ch.op = 'select'; ch.args = args; } return q; },
      insert: operacao('insert'), upsert: operacao('upsert'), update: operacao('update'), delete: operacao('delete'),
      eq: anota('eq'), in: anota('in'), is: anota('is'), not: anota('not'), lt: anota('lt'),
      maybeSingle: anota('maybeSingle'),
      then: (ok: (v: unknown) => unknown, falha: (e: unknown) => unknown) => resolver(ch).then(ok, falha),
    });
    return q;
  };
  const admin = {
    schema: () => ({
      from: consulta,
      rpc: (alvo: string, params: unknown) => resolver({ alvo, op: 'rpc', args: [params], filtros: [] }),
    }),
    auth: {
      getUser: async (token: string) => {
        chamadas.push({ alvo: 'auth', op: 'getUser', args: [token], filtros: [] });
        const id = c.tokens?.[token];
        return id
          ? { data: { user: { id } }, error: null }
          : { data: { user: null }, error: { message: 'invalid claim: missing sub claim' } };
      },
      admin: {
        createUser: async (params: unknown) => {
          chamadas.push({ alvo: 'auth', op: 'createUser', args: [params], filtros: [] });
          const falha = typeof c.criarContaFalha === 'string' ? { message: c.criarContaFalha } : c.criarContaFalha;
          return falha
            ? { data: { user: null }, error: { name: 'AuthApiError', ...falha } }
            : { data: { user: { id: 'u-novo' } }, error: null };
        },
        getUserById: async (id: string) => {
          chamadas.push({ alvo: 'auth', op: 'getUserById', args: [id], filtros: [] });
          if (c.contaIlegivel) return { data: { user: null }, error: { message: 'User not found' } };
          return {
            data: { user: { id, user_metadata: c.semSenha ? { app: 'calendario', precisa_definir_senha: true } : { app: 'calendario' } } },
            error: null,
          };
        },
      },
    },
  };
  const gravacoes = (op: string, alvo: string) => chamadas
    .filter((ch) => ch.op === op && ch.alvo === alvo)
    .map((ch) => ch.args[0] as Record<string, unknown>);
  const posicao = (op: string, alvo: string) => chamadas.findIndex((ch) => ch.op === op && ch.alvo === alvo);
  return { admin, chamadas, gravacoes, posicao };
}

const OFERTAS: Record<string, OfertaFalsa> = {
  'of-curso': { produto_id: 'p-curso', nome: 'Curso', group_id: 'g-curso', duracao_dias: null },
  'of-planilha': { produto_id: 'p-planilha', nome: 'Planilha', group_id: null, duracao_dias: null },
  // 30 dias de validade; as vendas dela nos testes são de 10/01/2025 (COMPRA_VELHA).
  'of-velha': { produto_id: 'p-velho', nome: 'Turma 2025', group_id: 'g-velho', duracao_dias: 30 },
};
const CARIMBO = '2026-09-15T16:12:09+00:00';
const CFG = { processar: true, conferir_na_api: false, modo_seguro: false, contas_por_hora: 50 };
const CURSO = { internal_id: 'p-curso', name: 'Curso', offer: { id: 'of-curso' } };
const BUMP_SEM_GRUPO = { internal_id: 'p-planilha', name: 'Planilha', offer: 'of-planilha' };
const ONDE = 'em Configurações, Grupos de acesso, Ofertas: a venda volta para a fila sozinha.';
/** Pedido de 10/01/2025, 12:00 de Brasília: com os 30 dias da of-velha, valeu até 08/02/2025. */
const COMPRA_VELHA = { ordered_at: '2025-01-10T15:00:00Z' };

const evento = (payload: Record<string, unknown>) => ({
  id: 'ev-1', origem: 'guru', webhook_type: 'transaction', status_guru: 'approved',
  transacao_id: 'tx-1', assinatura_id: null, produto_id: null, produto_nome: null, oferta_id: null,
  contato_email: 'ana@buffet.com', contato_email_norm: 'ana@buffet.com', contato_nome: 'Ana',
  contato_doc_hash: null, carimbo_origem: CARIMBO, payload, tentativas: 0,
});

describe('guru-processador: a venda passo a passo, com banco falso', () => {
  const proc = carregarProcessador();
  const processar = async (payload: Record<string, unknown>, c: Cenario = {}, ev: Record<string, unknown> = {}) => {
    const banco = bancoFalso({ ofertas: OFERTAS, ...c });
    const resultado = await proc.processarEvento(banco.admin, { ...evento(payload), ...ev }, CFG)
      .then((situacao) => ({ situacao, erro: null as ErroDoFluxo | null }),
            (erro: ErroDoFluxo) => ({ situacao: null, erro }));
    const pendencias = banco.gravacoes('insert', 'guru_pendencias') as Array<{ tipo: string; resumo: string; sugestao: Record<string, unknown> }>;
    const emails = banco.gravacoes('insert', 'guru_envio_email').map((e) => e.tipo);
    const direitos = banco.gravacoes('upsert', 'guru_direitos');
    return { ...resultado, banco, pendencias, emails, direitos };
  };

  describe('o retorno da sincronização', () => {
    it('sem nenhum grupo não conclui: erro transitório, sem pendência e sem aviso', async () => {
      const r = await processar({ product: CURSO }, { sincronizacao: { grupos: 0, incluidos: 0, removidos: 0 } });
      expect(r.situacao).toBeNull();
      expect(r.erro).toBeInstanceOf(proc.ErroDoFluxo);
      expect(r.erro?.tipo).toBe('transitorio');
      expect(r.erro?.message).toContain('20260916120000');
      // A conta, o convite e o direito ficam: a próxima passada os acha.
      expect(r.emails).toEqual(['convite']);
      expect(r.direitos).toHaveLength(1);
      expect(r.pendencias).toEqual([]);
      expect(r.banco.gravacoes('update', 'guru_eventos')).toEqual([]);
    });

    it('com erro (ou sem resposta) também não conclui', async () => {
      for (const sincronizacao of [{ erro: 'e_membro_de_equipe' }, { erro: 'sem_usuario' }, null, {}]) {
        const r = await processar({ product: CURSO }, { sincronizacao });
        expect(r.erro?.tipo, JSON.stringify(sincronizacao)).toBe('transitorio');
        expect(r.situacao).toBeNull();
      }
    });

    it('com grupo conclui e o direito vai sem prazo quando a oferta não tem vencimento', async () => {
      const r = await processar({ product: CURSO });
      expect(r.erro).toBeNull();
      expect(r.situacao).toBe('concluido');
      expect(r.direitos).toEqual([expect.objectContaining({ produto_id: 'p-curso', oferta_id: 'of-curso', fim: null })]);
      expect(r.emails).toEqual(['convite']);
      expect(r.pendencias).toEqual([]);
    });

    it('a conferência pura: só grupo acima de zero passa', () => {
      expect(proc.faltouGrupoNaSincronizacao({ grupos: 2, incluidos: 1, removidos: 0 })).toBeNull();
      expect(proc.faltouGrupoNaSincronizacao({ grupos: 0 })).toBe('grupos 0');
      expect(proc.faltouGrupoNaSincronizacao({ erro: 'e_membro_de_equipe' })).toBe('erro e_membro_de_equipe');
      expect(proc.faltouGrupoNaSincronizacao(null)).toBe('grupos ausente');
      expect(proc.faltouGrupoNaSincronizacao({ grupos: 'x' })).toBe('grupos x');
    });
  });

  describe('a mesma venda lida de novo (retentativa ou volta para a fila)', () => {
    it('não vira "ignorado" e a conta criada na passada anterior não ganha aviso de ampliado', async () => {
      const r = await processar({ product: CURSO }, {
        avancou: false, usuario: 'u-da-passada', emailsDoEvento: 1,
        gravado: { status_guru: 'approved', evento_em: CARIMBO },
      });
      expect(r.situacao).toBe('concluido');
      expect(r.direitos).toHaveLength(1);
      expect(r.emails).toEqual([]);
    });

    it('cliente que já existia antes deste evento recebe o aviso de ampliado', async () => {
      const r = await processar({ product: CURSO }, { usuario: 'u-antigo', emailsDoEvento: 0 });
      expect(r.situacao).toBe('concluido');
      expect(r.emails).toEqual(['ampliado']);
    });

    it('venda que volta pela oferta (lápide já recuada pelo banco) não ganha segundo aviso de ampliado', async () => {
      const r = await processar({ product: CURSO }, { usuario: 'u-antigo', emailsDoEvento: 1 });
      expect(r.situacao).toBe('concluido');
      expect(r.emails).toEqual([]);
    });

    it('entrega atrasada de verdade continua ignorada', async () => {
      const atrasadas = [
        { status_guru: 'refunded', evento_em: '2026-09-20T10:00:00+00:00' },
        { status_guru: 'approved', evento_em: '2026-09-16T10:00:00+00:00' },
        { status_guru: 'approved', evento_em: null },
        null,
      ];
      for (const gravado of atrasadas) {
        const r = await processar({ product: CURSO }, { avancou: false, gravado });
        expect(r.situacao, JSON.stringify(gravado)).toBe('ignorado');
        expect(r.direitos).toEqual([]);
      }
    });

    it('a conferência pura aceita o mesmo instante escrito de outro jeito', () => {
      expect(proc.eOEstadoGravado({ status_guru: 'approved', evento_em: '2026-09-15T16:12:09.000Z' }, 'approved', CARIMBO)).toBe(true);
      expect(proc.eOEstadoGravado({ status_guru: 'approved', evento_em: CARIMBO }, 'approved', null)).toBe(false);
      expect(proc.eOEstadoGravado({ status_guru: 'refunded', evento_em: CARIMBO }, 'approved', CARIMBO)).toBe(false);
    });

    it('fecha as pendências da passada anterior antes de abrir as novas', async () => {
      const r = await processar({ product: { internal_id: 'p-planilha', name: 'Planilha', offer: { id: 'of-planilha' } } });
      const fechar = r.banco.chamadas.findIndex((ch) => ch.op === 'update' && ch.alvo === 'guru_pendencias');
      expect(fechar).toBeGreaterThan(-1);
      expect(fechar).toBeLessThan(r.banco.posicao('insert', 'guru_pendencias'));
      const filtros = r.banco.chamadas[fechar].filtros;
      expect(filtros).toContainEqual(['eq', 'evento_id', 'ev-1']);
      expect(filtros).toContainEqual(['eq', 'situacao', 'aberta']);
      expect(filtros).toContainEqual(['in', 'tipo', ['produto_nao_mapeado', 'oferta_vencida']]);
      // Fechada como resolvida (e não descartada): a avaliação velha foi
      // substituída pela nova, ninguém desistiu da venda.
      expect(r.banco.chamadas[fechar].args[0]).toMatchObject({ situacao: 'resolvida' });
    });
  });

  // Convite ou ampliado: decide a marca `precisa_definir_senha` da conta, a
  // mesma regra do enviar-email. `guru_conta` não entra mais nessa conta.
  describe('o e-mail da conta que já existia', () => {
    const naoLeuATrava = (r: Awaited<ReturnType<typeof processar>>) =>
      expect(r.banco.chamadas.filter((ch) => ch.op === 'select' && ch.alvo === 'guru_conta')).toEqual([]);

    it('conta sem senha e sem convite na fila recebe o convite no lugar do ampliado', async () => {
      const r = await processar({ product: CURSO }, {
        avancou: false, usuario: 'u-da-passada', emailsDoEvento: 0, semSenha: true,
        gravado: { status_guru: 'approved', evento_em: CARIMBO },
      });
      expect(r.situacao).toBe('concluido');
      expect(r.emails).toEqual(['convite']);
      expect(r.banco.gravacoes('insert', 'guru_envio_email')[0]).toMatchObject({
        evento_id: 'ev-1', user_id: 'u-da-passada', email: 'ana@buffet.com', tipo: 'convite',
      });
      // A conta já existia: nada de criar outra.
      expect(r.banco.posicao('createUser', 'auth')).toBe(-1);
      expect(r.banco.chamadas.find((ch) => ch.op === 'getUserById')?.args).toEqual(['u-da-passada']);
      naoLeuATrava(r);
    });

    it('conta sem senha que já tem convite (de outra compra) recebe o ampliado', async () => {
      const r = await processar({ product: CURSO }, {
        usuario: 'u-da-outra-compra', emailsDoEvento: 0, semSenha: true, conviteJaNaFila: true,
      });
      expect(r.situacao).toBe('concluido');
      // O convite foi tentado, o índice barrou e entrou o aviso de ampliado.
      expect(r.emails).toEqual(['convite', 'ampliado']);
    });

    it('conta com senha recebe só o ampliado, mesmo que a trava aponte para ela', async () => {
      const r = await processar({ product: CURSO }, { usuario: 'u-antigo', emailsDoEvento: 0, semSenha: false });
      expect(r.emails).toEqual(['ampliado']);
      expect(r.banco.chamadas.find((ch) => ch.op === 'getUserById')?.args).toEqual(['u-antigo']);
      naoLeuATrava(r);
    });

    it('sem conseguir ler a conta, fica o ampliado de antes', async () => {
      const r = await processar({ product: CURSO }, { usuario: 'u-antigo', emailsDoEvento: 0, contaIlegivel: true });
      expect(r.situacao).toBe('concluido');
      expect(r.emails).toEqual(['ampliado']);
    });

    it('evento que já pôs e-mail na fila não lê a conta nem enfileira de novo', async () => {
      const r = await processar({ product: CURSO }, { usuario: 'u-da-passada', emailsDoEvento: 1, semSenha: true });
      expect(r.emails).toEqual([]);
      expect(r.banco.posicao('getUserById', 'auth')).toBe(-1);
    });

    it('conta criada agora recebe o convite sem ler a conta de novo', async () => {
      const r = await processar({ product: CURSO });
      expect(r.emails).toEqual(['convite']);
      expect(r.banco.posicao('getUserById', 'auth')).toBe(-1);
    });

    it('resposta do Auth perdida: a próxima passada acha a conta sem senha e manda o convite', async () => {
      const primeira = await processar({ product: CURSO }, {
        criarContaFalha: { message: 'fetch failed', status: 0, name: 'AuthRetryableFetchError' },
      });
      expect(primeira.erro?.tipo).toBe('transitorio');
      expect(primeira.emails).toEqual([]);
      // A conta nasceu no Auth, só a resposta se perdeu.
      const segunda = await processar({ product: CURSO }, {
        avancou: false, gravado: { status_guru: 'approved', evento_em: CARIMBO },
        usuario: 'u-novo', emailsDoEvento: 0, semSenha: true,
      });
      expect(segunda.situacao).toBe('concluido');
      expect(segunda.emails).toEqual(['convite']);
      expect(segunda.banco.posicao('createUser', 'auth')).toBe(-1);
    });

    it('trava sem usuário e convite que falhou: a compra seguinte manda o convite', async () => {
      const primeira = await processar({ product: CURSO }, { gravarTravaFalha: true, conviteFalha: true });
      expect(primeira.situacao).toBe('concluido');
      expect(primeira.banco.gravacoes('update', 'guru_conta')).toEqual([{ user_id: 'u-novo' }]);
      const segunda = await processar({ product: CURSO }, { usuario: 'u-novo', emailsDoEvento: 0, semSenha: true },
        { id: 'ev-2', transacao_id: 'tx-2' });
      expect(segunda.situacao).toBe('concluido');
      expect(segunda.emails).toEqual(['convite']);
      expect(segunda.banco.gravacoes('insert', 'guru_envio_email')[0]).toMatchObject({ evento_id: 'ev-2', user_id: 'u-novo' });
    });

    it('a pergunta antiga (a trava aponta para a conta?) saiu do código', () => {
      const fonte = readFileSync(join(process.cwd(), 'supabase/functions/guru-processador/index.ts'), 'utf8');
      expect(fonte).not.toContain('contaCriadaAqui');
      expect(fonte).toContain('user_metadata?.precisa_definir_senha === true');
    });
  });

  describe('a trava ocupada', () => {
    it('sem conta ainda e trava recente: transitório, sem criar conta', async () => {
      const r = await processar({ product: CURSO }, { travaOcupada: true });
      expect(r.erro?.tipo).toBe('transitorio');
      expect(r.erro?.message).toBe('outra execução está criando esta conta agora');
      expect(r.banco.posicao('createUser', 'auth')).toBe(-1);
      expect(r.direitos).toEqual([]);
      // Tentou tomar a trava, só se estivesse abandonada.
      const tomar = r.banco.chamadas.find((ch) => ch.op === 'update' && ch.alvo === 'guru_conta');
      expect(tomar?.filtros.slice(0, 2)).toEqual([['eq', 'email_norm', 'ana@buffet.com'], ['is', 'user_id', null]]);
      const limite = new Date(String(tomar?.filtros.find((f) => f[0] === 'lt')?.[2])).getTime();
      expect(tomar?.filtros.find((f) => f[0] === 'lt')?.[1]).toBe('criado_em');
      expect(Math.abs(Date.now() - 15 * 60_000 - limite)).toBeLessThan(5_000);
    });

    it('trava sem usuário com mais de 15 minutos é tomada e a conta nasce', async () => {
      const r = await processar({ product: CURSO }, { travaOcupada: true, travaAbandonada: true });
      expect(r.situacao).toBe('concluido');
      expect(r.banco.posicao('createUser', 'auth')).toBeGreaterThan(r.banco.posicao('update', 'guru_conta'));
      expect(r.emails).toEqual(['convite']);
      const gravacoes = r.banco.gravacoes('update', 'guru_conta');
      expect(gravacoes).toHaveLength(2);
      expect(Object.keys(gravacoes[0])).toEqual(['criado_em']);
      expect(gravacoes[1]).toEqual({ user_id: 'u-novo' });
    });

    it('a outra execução já criou a conta: usa a conta e não toma a trava', async () => {
      const r = await processar({ product: CURSO }, { travaOcupada: true, travaAbandonada: true, usuarioNaSegundaBusca: 'u-outra' });
      expect(r.situacao).toBe('concluido');
      expect(r.banco.posicao('createUser', 'auth')).toBe(-1);
      expect(r.banco.gravacoes('update', 'guru_conta')).toEqual([]);
      expect(r.direitos).toEqual([expect.objectContaining({ user_id: 'u-outra' })]);
      // O convite é da execução que criou a conta.
      expect(r.emails).toEqual([]);
    });
  });

  describe('a trava de conta quando a criação falha', () => {
    it('erro de rede ou 5xx do Auth é transitório e solta a trava', async () => {
      const falhas = [
        { message: 'fetch failed', status: 0, name: 'AuthRetryableFetchError' },
        { message: 'Bad Gateway', status: 502, name: 'AuthRetryableFetchError' },
        { message: 'Database error creating new user', status: 500 },
        { message: 'Service Unavailable', status: 503 },
      ];
      for (const criarContaFalha of falhas) {
        const r = await processar({ product: CURSO }, { criarContaFalha });
        expect(r.erro?.tipo, criarContaFalha.message).toBe('transitorio');
        expect(r.erro?.message).toContain(criarContaFalha.message);
        expect(r.banco.posicao('delete', 'guru_conta')).toBeGreaterThan(r.banco.posicao('createUser', 'auth'));
        expect(r.emails).toEqual([]);
      }
    });

    it('limite do Auth: solta a trava sem usuário e continua transitório', async () => {
      const r = await processar({ product: CURSO }, { criarContaFalha: 'Request rate limit reached' });
      expect(r.situacao).toBeNull();
      expect(r.erro).toBeInstanceOf(proc.ErroDoFluxo);
      expect(r.erro?.tipo).toBe('transitorio');
      const soltar = r.banco.chamadas.findIndex((ch) => ch.op === 'delete' && ch.alvo === 'guru_conta');
      expect(soltar).toBeGreaterThan(r.banco.posicao('createUser', 'auth'));
      expect(soltar).toBeGreaterThan(r.banco.posicao('insert', 'guru_conta'));
      expect(r.banco.chamadas[soltar].filtros).toEqual([
        ['eq', 'email_norm', 'ana@buffet.com'],
        ['is', 'user_id', null],
      ]);
      expect(r.emails).toEqual([]);
      expect(r.direitos).toEqual([]);
      expect(r.banco.gravacoes('update', 'guru_conta')).toEqual([]);
    });

    it('erro permanente (4xx ou sem status) também solta a trava e o erro chega igual', async () => {
      const falhas = [
        { message: 'Unable to validate email address: invalid format', status: 400 },
        { message: 'Signups not allowed', status: 422 },
        { message: 'erro sem status' },
      ];
      for (const criarContaFalha of falhas) {
        const r = await processar({ product: CURSO }, { criarContaFalha });
        expect(r.erro?.tipo, criarContaFalha.message).toBe('permanente');
        expect(r.erro?.message).toContain(criarContaFalha.message);
        expect(r.banco.posicao('delete', 'guru_conta')).toBeGreaterThan(-1);
      }
    });

    it('conta criada não solta a trava: grava o usuário nela', async () => {
      const r = await processar({ product: CURSO });
      expect(r.situacao).toBe('concluido');
      expect(r.banco.posicao('delete', 'guru_conta')).toBe(-1);
      expect(r.banco.gravacoes('update', 'guru_conta')).toEqual([{ user_id: 'u-novo' }]);
    });
  });

  describe('pedido misto', () => {
    it('libera o principal, abre a pendência do bump sem grupo no fim e fica em revisão', async () => {
      const r = await processar({ product: CURSO, items: [BUMP_SEM_GRUPO] });
      expect(r.situacao).toBe('revisao');
      expect(r.direitos.map((d) => d.produto_id)).toEqual(['p-curso']);
      expect(r.pendencias).toHaveLength(1);
      expect(r.pendencias[0].tipo).toBe('produto_nao_mapeado');
      expect(r.pendencias[0].resumo).toBe(
        `Venda com oferta sem grupo de acesso (Planilha). O resto do pedido foi liberado, a oferta sem grupo não. Defina o grupo da oferta ${ONDE}`);
      expect(r.pendencias[0].sugestao).toMatchObject({ ofertas: ['of-planilha'], produtos: ['p-planilha'] });
      // Só depois de sincronizar: antes, cada retentativa repetiria a pendência.
      expect(r.banco.posicao('insert', 'guru_pendencias'))
        .toBeGreaterThan(r.banco.posicao('rpc', 'guru_sincronizar_grupos'));
    });

    it('com a sincronização falhando não abre pendência nenhuma', async () => {
      const r = await processar({ product: CURSO, items: [BUMP_SEM_GRUPO] }, { sincronizacao: { grupos: 0 } });
      expect(r.erro?.tipo).toBe('transitorio');
      expect(r.pendencias).toEqual([]);
    });

    it('bump vencido e bump sem grupo abrem as duas pendências', async () => {
      const r = await processar({
        product: CURSO,
        items: [BUMP_SEM_GRUPO, { internal_id: 'p-velho', name: 'Turma 2025', offer: 'of-velha' }],
        dates: COMPRA_VELHA,
      });
      expect(r.situacao).toBe('revisao');
      expect(r.pendencias.map((p) => p.tipo)).toEqual(['oferta_vencida', 'produto_nao_mapeado']);
      expect(r.pendencias[0].resumo).toBe(
        `Venda com item fora da validade da oferta (Turma 2025, validade de 30 dias, acabou em 08/02/2025). O resto do pedido foi liberado, este item não. Se a compra ainda deve liberar acesso, aumente a validade da oferta ${ONDE}`);
      // A chave de antes (o último dia) e de onde ele saiu.
      expect(r.pendencias[0].sugestao).toMatchObject({
        ofertas: ['of-velha'], vencimentos: ['2025-02-08'], dias: [30], compra_em: '2025-01-10T15:00:00.000Z',
      });
      // O curso (sem dias) foi liberado sem prazo, com o inicio na data da compra.
      expect(r.direitos).toEqual([expect.objectContaining({
        produto_id: 'p-curso', fim: null, inicio: '2025-01-10T15:00:00.000Z',
      })]);
    });

    it('item sem oferta no pedido misto tem texto próprio', async () => {
      const r = await processar({ product: CURSO, items: [{ internal_id: 'p-avulso', name: 'Brinde' }] });
      expect(r.situacao).toBe('revisao');
      expect(r.pendencias[0].resumo).toBe(
        'Venda com item sem oferta (Brinde): não há onde definir grupo. O resto do pedido foi liberado, este item não. Confira a venda com o suporte.');
    });

    it('tudo liberado conclui sem pendência', async () => {
      const r = await processar({ product: CURSO, items: [{ internal_id: 'p-curso', name: 'Curso', offer: 'of-curso' }] });
      expect(r.situacao).toBe('concluido');
      expect(r.pendencias).toEqual([]);
    });
  });

  describe('nada a liberar', () => {
    it('oferta sem grupo: nenhuma conta e o texto manda para Ofertas', async () => {
      const r = await processar({ product: { internal_id: 'p-planilha', name: 'Planilha', offer: { id: 'of-planilha' } } });
      expect(r.situacao).toBe('revisao');
      expect(r.banco.posicao('createUser', 'auth')).toBe(-1);
      expect(r.pendencias).toEqual([expect.objectContaining({
        tipo: 'produto_nao_mapeado',
        resumo: `Venda de oferta sem grupo de acesso (Planilha). Nenhuma conta foi criada. Defina o grupo da oferta ${ONDE}`,
      })]);
    });

    it('compra fora da validade: o texto manda aumentar a validade', async () => {
      const r = await processar({
        product: { internal_id: 'p-velho', name: 'Turma 2025', offer: { id: 'of-velha' } }, dates: COMPRA_VELHA,
      });
      expect(r.situacao).toBe('revisao');
      expect(r.banco.posicao('createUser', 'auth')).toBe(-1);
      expect(r.pendencias).toEqual([expect.objectContaining({
        tipo: 'oferta_vencida',
        resumo: `Venda fora da validade da oferta (Turma 2025, validade de 30 dias, acabou em 08/02/2025). Nenhuma conta foi criada. Se a compra ainda deve liberar acesso, aumente a validade da oferta ${ONDE}`,
      })]);
    });

    it('venda sem oferta: não há onde definir grupo', async () => {
      const r = await processar({ product: { internal_id: 'p-avulso', name: 'Curso avulso' } });
      expect(r.situacao).toBe('revisao');
      expect(r.pendencias[0].resumo).toBe(
        'Venda sem oferta (Curso avulso): não há onde definir grupo. Nenhuma conta foi criada. Confira a venda com o suporte.');
    });

    it('venda sem produto e com oferta fora do catálogo: não grava oferta órfã', async () => {
      const r = await processar({ product: { name: 'Lançamento', offer: { id: 'of-nova' } } });
      expect(r.situacao).toBe('revisao');
      expect(r.banco.gravacoes('upsert', 'guru_produtos')).toEqual([]);
      expect(r.banco.gravacoes('upsert', 'guru_ofertas')).toEqual([]);
      expect(r.pendencias[0].resumo).toBe(
        'Venda sem produto (Lançamento): não há onde definir grupo. Nenhuma conta foi criada. Confira a venda com o suporte.');
    });

    it('venda sem produto nem oferta', async () => {
      const r = await processar({});
      expect(r.situacao).toBe('revisao');
      expect(r.pendencias[0].resumo).toBe(
        'Venda sem oferta nem produto: não há onde definir grupo. Nenhuma conta foi criada. Confira a venda com o suporte.');
    });
  });

  // A corrida com a tela de Ofertas: o admin salva a oferta enquanto a venda
  // está em "processando" e `guru_reenfileirar_por_oferta` pula esse evento.
  describe('a oferta que muda no meio do processamento', () => {
    const releituras = (r: Awaited<ReturnType<typeof processar>>) => r.banco.chamadas
      .filter((ch) => ch.op === 'select' && ch.alvo === 'guru_ofertas' && String(ch.args[0]).includes('group_id')
        && ch.filtros.some((f) => f[0] === 'in'));
    const leiturasDe = (r: Awaited<ReturnType<typeof processar>>, oferta: string) => r.banco.chamadas
      .filter((ch) => ch.op === 'select' && ch.alvo === 'guru_ofertas'
        && ch.filtros.some((f) => f[0] === 'eq' && f[2] === oferta));
    const PLANILHA = { internal_id: 'p-planilha', name: 'Planilha', offer: { id: 'of-planilha' } };

    it('oferta que ganha grupo depois da leitura libera na mesma passada', async () => {
      const r = await processar({ product: PLANILHA }, { mudaDepoisDaLeitura: { 'of-planilha': { group_id: 'g-planilha' } } });
      expect(r.situacao).toBe('concluido');
      expect(r.direitos).toEqual([expect.objectContaining({ produto_id: 'p-planilha', oferta_id: 'of-planilha', fim: null })]);
      expect(r.emails).toEqual(['convite']);
      expect(r.pendencias).toEqual([]);
      expect(releituras(r)).toHaveLength(1);
      expect(releituras(r)[0].filtros).toContainEqual(['in', 'oferta_id', ['of-planilha']]);
      // A decisão foi refeita: a oferta foi lida duas vezes, uma antes e uma depois.
      expect(leiturasDe(r, 'of-planilha')).toHaveLength(2);
    });

    it('compra fora da validade que ganha validade maior libera até o fim dela, contado da compra', async () => {
      const r = await processar(
        { product: { internal_id: 'p-velho', name: 'Turma 2025', offer: { id: 'of-velha' } }, dates: COMPRA_VELHA },
        { mudaDepoisDaLeitura: { 'of-velha': { duracao_dias: 3650 } } });
      expect(r.situacao).toBe('concluido');
      // 10/01/2025 + 3650 - 1 dias = 07/01/2035; o direito começa na compra.
      expect(r.direitos).toEqual([expect.objectContaining({
        produto_id: 'p-velho', fim: '2035-01-07T23:59:59.999-03:00', inicio: '2025-01-10T15:00:00.000Z',
      })]);
      expect(r.pendencias).toEqual([]);
    });

    it('pedido misto: o bump que ganha grupo entra no mesmo pedido, depois da primeira sincronização', async () => {
      const r = await processar({ product: CURSO, items: [BUMP_SEM_GRUPO] },
        { mudaDepoisDaLeitura: { 'of-planilha': { group_id: 'g-planilha' } } });
      expect(r.situacao).toBe('concluido');
      expect(r.pendencias).toEqual([]);
      // Primeira gravação só com o curso; a segunda regrava o curso igual e soma o bump.
      expect(r.direitos.map((d) => d.produto_id)).toEqual(['p-curso', 'p-curso', 'p-planilha']);
      const sincronizacoes = r.banco.chamadas.filter((ch) => ch.op === 'rpc' && ch.alvo === 'guru_sincronizar_grupos');
      expect(sincronizacoes).toHaveLength(2);
      const releitura = r.banco.chamadas.indexOf(releituras(r)[0]);
      expect(releitura).toBeGreaterThan(r.banco.posicao('rpc', 'guru_sincronizar_grupos'));
      expect(r.emails).toEqual(['convite']);
      expect(r.banco.gravacoes('createUser', 'auth')).toHaveLength(1);
    });

    it('sem mudança: relê uma vez, não refaz a decisão e grava a revisão', async () => {
      const r = await processar({ product: PLANILHA });
      expect(r.situacao).toBe('revisao');
      expect(releituras(r)).toHaveLength(1);
      expect(r.banco.chamadas.indexOf(releituras(r)[0])).toBeLessThan(r.banco.posicao('insert', 'guru_pendencias'));
      expect(leiturasDe(r, 'of-planilha')).toHaveLength(1);
      expect(r.pendencias.map((p) => p.tipo)).toEqual(['produto_nao_mapeado']);
    });

    it('mudança que continua sem liberar (a validade nova também já acabou) mantém a revisão', async () => {
      const r = await processar(
        { product: { internal_id: 'p-velho', name: 'Turma 2025', offer: { id: 'of-velha' } }, dates: COMPRA_VELHA },
        { mudaDepoisDaLeitura: { 'of-velha': { duracao_dias: 60 } } });
      expect(r.situacao).toBe('revisao');
      expect(leiturasDe(r, 'of-velha')).toHaveLength(1);
      expect(r.pendencias.map((p) => p.tipo)).toEqual(['oferta_vencida']);
      expect(r.banco.posicao('createUser', 'auth')).toBe(-1);
    });

    it('pedido misto sem mudança: relê depois de liberar e abre a pendência do bump', async () => {
      const r = await processar({ product: CURSO, items: [BUMP_SEM_GRUPO] });
      expect(r.situacao).toBe('revisao');
      expect(releituras(r)).toHaveLength(1);
      expect(r.direitos.map((d) => d.produto_id)).toEqual(['p-curso']);
      expect(r.banco.chamadas.filter((ch) => ch.op === 'rpc' && ch.alvo === 'guru_sincronizar_grupos')).toHaveLength(1);
    });

    it('a releitura falha: erro transitório, sem pendência e sem conta', async () => {
      const r = await processar({ product: PLANILHA }, { releituraFalha: true });
      expect(r.situacao).toBeNull();
      expect(r.erro?.tipo).toBe('transitorio');
      expect(r.erro?.message).toContain('reler as ofertas');
      expect(r.pendencias).toEqual([]);
      expect(r.banco.posicao('createUser', 'auth')).toBe(-1);
    });

    it('item sem oferta ou sem produto não tem o que reler', async () => {
      const casos = [
        { product: { internal_id: 'p-avulso', name: 'Brinde' } },
        { product: { name: 'Lançamento', offer: { id: 'of-nova' } } },
        {},
      ];
      for (const payload of casos) {
        const r = await processar(payload);
        expect(r.situacao).toBe('revisao');
        expect(releituras(r)).toEqual([]);
      }
    });
  });

  it('venda sem o id do produto usa o produto da oferta, como o banco', async () => {
    const r = await processar({ product: { name: 'Curso', offer: { id: 'of-curso' } } });
    expect(r.situacao).toBe('concluido');
    expect(r.direitos).toEqual([expect.objectContaining({ produto_id: 'p-curso', oferta_id: 'of-curso' })]);
    const avanco = r.banco.chamadas.find((ch) => ch.op === 'rpc' && ch.alvo === 'guru_avancar_objeto');
    expect(avanco?.args[0]).toMatchObject({ p_produto_id: 'p-curso' });
  });

  it('item com produto e sem nome não apaga o nome do catálogo', async () => {
    const r = await processar({ product: { internal_id: 'p-curso', offer: { id: 'of-curso' } } });
    expect(r.situacao).toBe('concluido');
    const produtos = r.banco.gravacoes('upsert', 'guru_produtos');
    expect(produtos).toHaveLength(1);
    expect(produtos[0]).toMatchObject({ produto_id: 'p-curso' });
    expect(produtos[0]).not.toHaveProperty('nome');
    // Com nome, ele vai.
    const comNome = await processar({ product: CURSO });
    expect(comNome.banco.gravacoes('upsert', 'guru_produtos')[0]).toMatchObject({ produto_id: 'p-curso', nome: 'Curso' });
  });

  it('item repetido sem o id do produto não vira segundo direito', async () => {
    const r = await processar({ product: CURSO, items: [{ name: 'Curso', offer: 'of-curso' }] });
    expect(r.situacao).toBe('concluido');
    expect(r.direitos).toHaveLength(1);
  });

  describe('regras de escrita dos textos', () => {
    const b = (nome: string, motivo: string) => ({ nome, motivo, produtoId: null, ofertaId: null });
    const textos = [
      proc.resumoDosBloqueados([b('A', 'sem_grupo'), b('B', 'sem_grupo')], false),
      proc.resumoDosBloqueados([b('A', 'sem_grupo'), b('B', 'sem_grupo')], true),
      proc.resumoDosBloqueados([b('A', 'sem_grupo'), b('B', 'sem_oferta'), b('C', 'sem_produto')], true),
      proc.resumoDosBloqueados([], false),
      proc.resumoDasVencidas([
        { nome: 'A', fim: '2026-01-02T23:59:59.999-03:00', dias: 1 },
        { nome: 'B', fim: '2026-03-04T23:59:59.999-03:00', dias: 30 },
      ], false),
      proc.resumoDasVencidas([{ nome: 'A', fim: '2026-01-02T23:59:59.999-03:00', dias: 30 }], true),
      proc.resumoDasVencidas([
        { nome: 'A', fim: '2026-01-02T23:59:59.999-03:00', dias: 30 },
        { nome: 'B', fim: '2026-03-04T23:59:59.999-03:00', dias: 30 },
      ], true),
    ];

    it('plural onde há mais de um item', () => {
      expect(textos[0]).toBe(
        `Venda de oferta sem grupo de acesso (A; B). Nenhuma conta foi criada. Defina o grupo das ofertas ${ONDE}`);
      expect(textos[1]).toContain('O resto do pedido foi liberado, as ofertas sem grupo não.');
      expect(textos[2]).toContain('O resto do pedido foi liberado, estes itens não.');
      expect(textos[4]).toBe(
        `Venda fora da validade das ofertas (A, validade de 1 dia, acabou em 02/01/2026; B, validade de 30 dias, acabou em 04/03/2026). Nenhuma conta foi criada. Se as compras ainda devem liberar acesso, aumente a validade das ofertas ${ONDE}`);
      expect(textos[5]).toBe(
        `Venda com item fora da validade da oferta (A, validade de 30 dias, acabou em 02/01/2026). O resto do pedido foi liberado, este item não. Se a compra ainda deve liberar acesso, aumente a validade da oferta ${ONDE}`);
      expect(textos[6]).toContain('Venda com itens fora da validade das ofertas (');
      expect(textos[6]).toContain('O resto do pedido foi liberado, estes itens não.');
    });

    it('sem travessão, sem vírgula antes de "e", sem Plataformas e sem aviãozinho', () => {
      for (const t of textos) {
        expect(t).not.toMatch(/[—–]/);
        expect(t).not.toMatch(/, e /);
        expect(t).not.toMatch(/Plataformas|aviãozinho|Clientes|libere|reprocesse/i);
        expect(t).not.toMatch(/ {2}/);
      }
    });
  });
});

// Pedido do dono de 06/10/2026 (migração 20261006230000): a validade da oferta
// é em dias, contada da compra de cada pessoa. O dia da compra (em Brasília) é
// o primeiro; vale até o fim do último. A mesma conta mora no banco
// (`calendario.guru_fim_da_compra`); os resultados abaixo são os mesmos que a
// simulação com SELECT deu lá, caso a caso.
describe('guru-processador: a validade em dias, contada da compra', () => {
  const proc = carregarProcessador();
  const FIM = (dia: string) => `${dia}T23:59:59.999-03:00`;

  describe('fimDaCompra', () => {
    it('30 dias comprados em 01/10 valem até 30/10, a qualquer hora da compra', () => {
      expect(proc.fimDaCompra('2026-10-01T00:00:00-03:00', 30)).toBe(FIM('2026-10-30'));
      expect(proc.fimDaCompra('2026-10-01T10:00:00-03:00', 30)).toBe(FIM('2026-10-30'));
      expect(proc.fimDaCompra('2026-10-01T23:50:00-03:00', 30)).toBe(FIM('2026-10-30'));
    });

    it('30 dias comprados em 02/10 valem até 31/10', () => {
      expect(proc.fimDaCompra('2026-10-02T00:05:00-03:00', 30)).toBe(FIM('2026-10-31'));
      expect(proc.fimDaCompra('2026-10-02T23:59:59-03:00', 30)).toBe(FIM('2026-10-31'));
    });

    it('1 dia vale só no dia da compra', () => {
      expect(proc.fimDaCompra('2026-10-30T00:00:00-03:00', 1)).toBe(FIM('2026-10-30'));
      expect(proc.fimDaCompra('2026-10-30T12:00:00-03:00', 1)).toBe(FIM('2026-10-30'));
    });

    it('a compra de 30/10 às 23:30 de Brasília (31/10 em UTC) conta como 30/10', () => {
      expect(proc.fimDaCompra('2026-10-31T02:30:00Z', 1)).toBe(FIM('2026-10-30'));
      expect(proc.fimDaCompra('2026-10-31T02:30:00.000Z', 30)).toBe(FIM('2026-11-28'));
      // E 00:30 de Brasília do dia 31 (03:30 UTC) já é dia 31.
      expect(proc.fimDaCompra('2026-10-31T03:30:00Z', 1)).toBe(FIM('2026-10-31'));
    });

    it('vira o mês, o ano e passa pelo 29 de fevereiro', () => {
      expect(proc.fimDaCompra('2027-01-31T12:00:00-03:00', 31)).toBe(FIM('2027-03-02'));
      expect(proc.fimDaCompra('2026-12-15T10:00:00-03:00', 30)).toBe(FIM('2027-01-13'));
      expect(proc.fimDaCompra('2028-02-29T09:00:00-03:00', 365)).toBe(FIM('2029-02-27'));
      expect(proc.fimDaCompra('2026-10-06T12:00:00-03:00', 36500)).toBe(FIM('2126-09-11'));
    });

    it('sem dias, sem prazo', () => {
      expect(proc.fimDaCompra('2026-10-01T10:00:00-03:00', null)).toBeNull();
      expect(proc.fimDaCompra('2026-10-01T10:00:00-03:00', undefined)).toBeNull();
    });

    it('dias abaixo de 1 contam como 1 (o menor prazo, como no banco), nunca como sem prazo', () => {
      expect(proc.fimDaCompra('2026-10-01T10:00:00-03:00', 0)).toBe(FIM('2026-10-01'));
      expect(proc.fimDaCompra('2026-10-01T10:00:00-03:00', -5)).toBe(FIM('2026-10-01'));
    });

    it('na dúvida, não libera: data ou dias ilegíveis viram erro permanente', () => {
      for (const [compra, dias] of [['ontem', 30], ['2026-10-01T10:00:00-03:00', Number.NaN]] as const) {
        let erro: unknown = null;
        try { proc.fimDaCompra(compra, dias); } catch (e) { erro = e; }
        expect(erro, `${compra} ${dias}`).toBeInstanceOf(proc.ErroDoFluxo);
        expect((erro as ErroDoFluxo).tipo).toBe('permanente');
      }
    });
  });

  describe('dataDaCompra', () => {
    const AGORA = new Date('2026-10-06T15:00:00Z');
    it('a confirmação do pagamento, senão o pedido, senão a criação, como a venda gravada', () => {
      expect(proc.dataDaCompra({ dates: {
        confirmed_at: '2026-10-03T12:00:00Z', ordered_at: '2026-10-01T12:00:00Z', created_at: '2026-09-30T12:00:00Z',
      } }, AGORA)).toBe('2026-10-03T12:00:00.000Z');
      expect(proc.dataDaCompra({ dates: { ordered_at: '2026-10-01T12:00:00Z', created_at: '2026-09-30T12:00:00Z' } }, AGORA))
        .toBe('2026-10-01T12:00:00.000Z');
      expect(proc.dataDaCompra({ dates: { created_at: '2026-09-30T12:00:00Z' } }, AGORA)).toBe('2026-09-30T12:00:00.000Z');
    });

    it('aceita o epoch em segundos da API do Guru', () => {
      expect(proc.dataDaCompra({ dates: { confirmed_at: 1790000000 } }, AGORA)).toBe(new Date(1790000000 * 1000).toISOString());
    });

    it('sem data nenhuma (ou só lixo), agora', () => {
      expect(proc.dataDaCompra({}, AGORA)).toBe(AGORA.toISOString());
      expect(proc.dataDaCompra({ dates: { confirmed_at: 'ontem', updated_at: '2026-10-01T12:00:00Z' } }, AGORA))
        .toBe(AGORA.toISOString());
    });
  });

  describe('a venda de uma oferta de 30 dias, com o relógio parado', () => {
    const OFERTA_30: Record<string, OfertaFalsa> = {
      ...OFERTAS,
      'of-30': { produto_id: 'p-30', nome: 'Curso 30 dias', group_id: 'g-30', duracao_dias: 30 },
    };
    const PAYLOAD = {
      product: { internal_id: 'p-30', name: 'Curso 30 dias', offer: { id: 'of-30' } },
      // 01/10/2026 às 23:50 de Brasília (02/10 em UTC).
      dates: { ordered_at: '2026-10-02T02:50:00Z' },
    };
    const processar = async (hoje: string) => {
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(new Date(hoje));
      try {
        const banco = bancoFalso({ ofertas: OFERTA_30 });
        const situacao = await proc.processarEvento(banco.admin, evento(PAYLOAD), CFG);
        return {
          situacao, banco,
          direitos: banco.gravacoes('upsert', 'guru_direitos'),
          pendencias: banco.gravacoes('insert', 'guru_pendencias') as Array<{ tipo: string; resumo: string }>,
        };
      } finally {
        vi.useRealTimers();
      }
    };

    it('dentro do prazo: libera até 30/10, com o inicio na data da compra', async () => {
      const r = await processar('2026-10-15T12:00:00-03:00');
      expect(r.situacao).toBe('concluido');
      expect(r.direitos).toEqual([expect.objectContaining({
        produto_id: 'p-30', oferta_id: 'of-30', fim: FIM('2026-10-30'), inicio: '2026-10-02T02:50:00.000Z',
      })]);
      expect(r.pendencias).toEqual([]);
    });

    it('no último dia, às 23:59, ainda libera', async () => {
      const r = await processar('2026-10-30T23:59:00-03:00');
      expect(r.situacao).toBe('concluido');
      expect(r.direitos).toEqual([expect.objectContaining({ fim: FIM('2026-10-30') })]);
    });

    it('no dia seguinte ao último, não cria conta e abre a pendência da validade', async () => {
      const r = await processar('2026-10-31T00:00:00-03:00');
      expect(r.situacao).toBe('revisao');
      expect(r.direitos).toEqual([]);
      expect(r.banco.posicao('createUser', 'auth')).toBe(-1);
      expect(r.pendencias).toEqual([expect.objectContaining({
        tipo: 'oferta_vencida',
        resumo: `Venda fora da validade da oferta (Curso 30 dias, validade de 30 dias, acabou em 30/10/2026). Nenhuma conta foi criada. Se a compra ainda deve liberar acesso, aumente a validade da oferta ${ONDE}`,
      })]);
    });
  });
});

// A porta. Sem rotina periódica no banco, a venda devolvida para a fila só anda
// quando alguém chama o processador. A tela de Ofertas chama ao salvar com o
// JWT do admin. O segredo continua sendo a chave do webhook e a única dos
// outros modos.
describe('guru-processador: a porta', () => {
  const SEGREDO = 'segredo-do-processador';
  const ENV = { GURU_PROCESSADOR_SECRET: SEGREDO, SUPABASE_URL: 'http://banco', SUPABASE_SERVICE_ROLE_KEY: 'chave-de-servico' };
  const CENARIO: Cenario = {
    tokens: { 'jwt-admin': 'u-admin', 'jwt-comum': 'u-comum' },
    admins: ['u-admin'],
  };
  // O webhook recebe o resumo de um lote; o admin, a soma dos lotes e quantos ficaram.
  const RESUMO_VAZIO = { ok: true, pegos: 0, concluido: 0, ignorado: 0, revisao: 0, erro: 0 };
  const RESUMO_VAZIO_ADMIN = { ...RESUMO_VAZIO, lotes: 1, restantes: 0 };

  const chamar = async (
    cabecalhos: Record<string, string>, corpo: unknown = { modo: 'processar' },
    env: Record<string, string> = ENV, cenario: Cenario = {},
  ) => {
    const bancos: Array<ReturnType<typeof bancoFalso>> = [];
    const { porta } = carregarProcessador({
      env,
      cliente: () => { const b = bancoFalso({ ...CENARIO, ...cenario }); bancos.push(b); return b.admin; },
    });
    const resposta = await porta(new Request('http://banco/functions/v1/guru-processador', {
      method: 'POST', headers: { 'Content-Type': 'application/json', ...cabecalhos }, body: JSON.stringify(corpo),
    }));
    const chamadas = bancos.flatMap((b) => b.chamadas);
    const houve = (op: string, alvo: string) => chamadas.some((ch) => ch.op === op && ch.alvo === alvo);
    return { status: resposta.status, corpo: await resposta.json(), chamadas, houve };
  };

  describe('modo processar', () => {
    it('admin logado entra sem o segredo e recebe o resumo de sempre', async () => {
      const r = await chamar({ Authorization: 'Bearer jwt-admin' });
      expect(r.status).toBe(200);
      expect(r.corpo).toEqual(RESUMO_VAZIO_ADMIN);
      expect(r.houve('rpc', 'guru_pegar_lote')).toBe(true);
      const getUser = r.chamadas.find((ch) => ch.op === 'getUser');
      expect(getUser?.args).toEqual(['jwt-admin']);
      const papel = r.chamadas.find((ch) => ch.op === 'select' && ch.alvo === 'user_roles');
      expect(papel?.filtros).toContainEqual(['eq', 'user_id', 'u-admin']);
      expect(papel?.filtros).toContainEqual(['eq', 'role', 'admin']);
    });

    it('corpo vazio também é processar', async () => {
      const r = await chamar({ Authorization: 'Bearer jwt-admin' }, {});
      expect(r.status).toBe(200);
      expect(r.corpo).toEqual(RESUMO_VAZIO_ADMIN);
    });

    it('conta logada sem papel de admin é recusada e a fila não anda', async () => {
      const r = await chamar({ Authorization: 'Bearer jwt-comum' });
      expect(r.status).toBe(401);
      expect(r.corpo).toEqual({ erro: 'não autorizado' });
      expect(r.houve('rpc', 'guru_pegar_lote')).toBe(false);
    });

    it('sem token, com token vazio, com a service key ou com lixo é recusado', async () => {
      const casos: Array<Record<string, string>> = [
        {}, { Authorization: 'Bearer ' }, { Authorization: 'Bearer chave-de-servico' },
        { Authorization: 'jwt-que-ninguem-conhece' },
      ];
      for (const cabecalhos of casos) {
        const r = await chamar(cabecalhos);
        expect(r.status, JSON.stringify(cabecalhos)).toBe(401);
        expect(r.corpo).toEqual({ erro: 'não autorizado' });
        expect(r.houve('rpc', 'guru_pegar_lote')).toBe(false);
      }
      // Sem token nem chega a perguntar ao Auth.
      expect((await chamar({})).houve('getUser', 'auth')).toBe(false);
    });

    it('o webhook entra com o segredo e a service key, sem conferência de conta', async () => {
      const r = await chamar({ Authorization: 'Bearer chave-de-servico', 'x-guru-secret': SEGREDO });
      expect(r.status).toBe(200);
      expect(r.corpo).toEqual(RESUMO_VAZIO);
      expect(r.houve('getUser', 'auth')).toBe(false);
      expect(r.houve('rpc', 'guru_pegar_lote')).toBe(true);
    });

    it('com o cabeçalho do segredo vale o segredo: errado é recusado mesmo com JWT de admin', async () => {
      for (const segredo of ['errado', '', `${SEGREDO}x`]) {
        const r = await chamar({ Authorization: 'Bearer jwt-admin', 'x-guru-secret': segredo });
        expect(r.status, segredo).toBe(401);
        expect(r.chamadas).toEqual([]);
      }
    });

    it('sem o segredo configurado o webhook recebe 503 e o admin ainda processa', async () => {
      const semSegredo = { ...ENV, GURU_PROCESSADOR_SECRET: '' };
      const webhook = await chamar({ 'x-guru-secret': SEGREDO }, { modo: 'processar' }, semSegredo);
      expect(webhook.status).toBe(503);
      expect(webhook.chamadas).toEqual([]);
      const admin = await chamar({ Authorization: 'Bearer jwt-admin' }, { modo: 'processar' }, semSegredo);
      expect(admin.status).toBe(200);
      expect(admin.corpo).toEqual(RESUMO_VAZIO_ADMIN);
    });

    it('o segredo é comparado em tempo constante', () => {
      const fonte = readFileSync(join(process.cwd(), 'supabase/functions/guru-processador/index.ts'), 'utf8');
      expect(fonte).toContain('segredoConfere(segredoRecebido, esperado)');
      expect(fonte).not.toMatch(/segredoRecebido\s*[!=]==?\s*esperado|esperado\s*[!=]==?\s*segredoRecebido/);
    });
  });

  describe('os outros modos continuam só com o segredo', () => {
    for (const modo of ['testar', 'catalogo', 'destravar', 'modo-inventado']) {
      it(`${modo}: admin é recusado sem tocar em nada`, async () => {
        const r = await chamar({ Authorization: 'Bearer jwt-admin' }, { modo });
        expect(r.status).toBe(403);
        expect(r.corpo).toEqual({ erro: 'este modo só aceita o segredo do processador' });
        // Só a conferência da conta: nenhuma leitura de configuração, fila ou catálogo.
        expect(r.chamadas.map((ch) => `${ch.op} ${ch.alvo}`)).toEqual(['getUser auth', 'select user_roles']);
      });
    }

    it('testar e destravar abrem com o segredo', async () => {
      const testar = await chamar({ 'x-guru-secret': SEGREDO }, { modo: 'testar' });
      expect(testar.status).toBe(200);
      expect(testar.corpo).toMatchObject({ ok: true, segredos: { GURU_PROCESSADOR_SECRET: true } });
      expect(JSON.stringify(testar.corpo)).not.toContain(SEGREDO);
      const destravar = await chamar({ 'x-guru-secret': SEGREDO }, { modo: 'destravar' });
      expect(destravar.status).toBe(200);
      expect(destravar.corpo).toEqual({ ok: true, destravados: 0 });
      expect(destravar.houve('rpc', 'guru_destravar')).toBe(true);
    });

    it('catalogo com o segredo passa da porta (e para na falta do token do Guru)', async () => {
      const r = await chamar({ 'x-guru-secret': SEGREDO }, { modo: 'catalogo' });
      expect(r.status).toBe(400);
      expect(r.corpo).toEqual({ erro: 'GURU_API_TOKEN não configurado' });
    });

    it('sem segredo nem token, os outros modos são recusados', async () => {
      for (const modo of ['testar', 'catalogo', 'destravar']) {
        const r = await chamar({}, { modo });
        expect(r.status, modo).toBe(401);
        expect(r.chamadas).toEqual([]);
      }
    });
  });

  // Mais de 20 vendas paradas: a tela chama uma vez e a fila precisa andar toda.
  describe('lotes seguidos na chamada do admin', () => {
    const ADMIN = { Authorization: 'Bearer jwt-admin' };
    const WEBHOOK = { Authorization: 'Bearer chave-de-servico', 'x-guru-secret': SEGREDO };
    const FILA: Cenario = { ofertas: OFERTAS, config: { processar: true, conferir_na_api: false } };
    const pedidosDeLote = (r: Awaited<ReturnType<typeof chamar>>) =>
      r.chamadas.filter((ch) => ch.op === 'rpc' && ch.alvo === 'guru_pegar_lote');
    const contagens = (r: Awaited<ReturnType<typeof chamar>>) =>
      r.chamadas.filter((ch) => ch.op === 'select' && ch.alvo === 'guru_eventos');

    it('repete enquanto o lote vem cheio e devolve a soma e quantos ficaram', async () => {
      const r = await chamar(ADMIN, { modo: 'processar' }, ENV, { ...FILA, lotes: [20, 20, 7], pendentesNoFim: 0 });
      expect(r.status).toBe(200);
      expect(r.corpo).toEqual({ ok: true, pegos: 47, concluido: 47, ignorado: 0, revisao: 0, erro: 0, lotes: 3, restantes: 0 });
      expect(pedidosDeLote(r)).toHaveLength(3);
      expect(pedidosDeLote(r).map((ch) => ch.args[0])).toEqual([{ p_limite: 20 }, { p_limite: 20 }, { p_limite: 20 }]);
      // Quantos ficaram: só os pendentes, contados depois do último lote.
      expect(contagens(r)).toHaveLength(1);
      expect(contagens(r)[0].filtros).toEqual([['eq', 'situacao', 'pendente']]);
      expect(r.chamadas.indexOf(contagens(r)[0])).toBeGreaterThan(r.chamadas.indexOf(pedidosDeLote(r)[2]));
    });

    it('lote cheio seguido de fila vazia para no lote vazio', async () => {
      const r = await chamar(ADMIN, { modo: 'processar' }, ENV, { ...FILA, lotes: [20] });
      expect(r.corpo).toMatchObject({ pegos: 20, concluido: 20, lotes: 2, restantes: 0 });
      expect(pedidosDeLote(r)).toHaveLength(2);
    });

    it('para de começar lote depois de 60 s e diz quantos ficaram', async () => {
      const relogio = { agora: 1_000_000, passo: 25_000 };
      const agora = vi.spyOn(Date, 'now').mockImplementation(() => relogio.agora);
      try {
        const r = await chamar(ADMIN, { modo: 'processar' }, ENV,
          { ...FILA, lotes: [20, 20, 20, 20, 20], relogio, pendentesNoFim: 40 });
        // 25 s e 50 s continuam; aos 75 s o teto já passou.
        expect(pedidosDeLote(r)).toHaveLength(3);
        expect(r.corpo).toMatchObject({ ok: true, pegos: 60, concluido: 60, lotes: 3, restantes: 40 });
      } finally {
        agora.mockRestore();
      }
    });

    it('os erros de cada lote também somam', async () => {
      // Com a conferência na API ligada e sem o token do Guru, cada venda dá erro permanente.
      const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
      try {
        const r = await chamar(ADMIN, { modo: 'processar' }, ENV, { ofertas: OFERTAS, lotes: [20, 3], pendentesNoFim: 2 });
        expect(r.corpo).toEqual({ ok: true, pegos: 23, concluido: 0, ignorado: 0, revisao: 0, erro: 23, lotes: 2, restantes: 2 });
        expect(log).toHaveBeenCalledTimes(23);
      } finally {
        log.mockRestore();
      }
    });

    it('sem conseguir contar, devolve a soma sem os restantes', async () => {
      const r = await chamar(ADMIN, { modo: 'processar' }, ENV, { ...FILA, lotes: [5], contagemFalha: true });
      expect(r.status).toBe(200);
      expect(r.corpo).toEqual({ ok: true, pegos: 5, concluido: 5, ignorado: 0, revisao: 0, erro: 0, lotes: 1 });
    });

    it('processamento desligado: um lote só, sem contagem', async () => {
      const r = await chamar(ADMIN, { modo: 'processar' }, ENV, { config: { processar: false }, lotes: [20] });
      expect(r.corpo).toEqual({ ok: true, desligado: 1, lotes: 1 });
      expect(pedidosDeLote(r)).toEqual([]);
      expect(contagens(r)).toEqual([]);
    });

    it('o webhook continua com um lote só, mesmo cheio', async () => {
      const r = await chamar(WEBHOOK, { modo: 'processar' }, ENV, { ...FILA, lotes: [20, 20] });
      expect(r.status).toBe(200);
      expect(r.corpo).toEqual({ ok: true, pegos: 20, concluido: 20, ignorado: 0, revisao: 0, erro: 0 });
      expect(pedidosDeLote(r)).toHaveLength(1);
      expect(contagens(r)).toEqual([]);
    });
  });

  it('a chamada do admin vai para o log só com os números', async () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    try {
      await chamar({ Authorization: 'Bearer jwt-admin' });
      const linhas = log.mock.calls.map((c) => c.join(' '));
      const numeros = { pegos: 0, concluido: 0, ignorado: 0, revisao: 0, erro: 0, lotes: 1, restantes: 0 };
      expect(linhas).toEqual([`guru-processador: chamado por um admin: ${JSON.stringify(numeros)}`]);
      expect(linhas.join(' ')).not.toMatch(/u-admin|jwt-admin|@/);
    } finally {
      log.mockRestore();
    }
  });
});

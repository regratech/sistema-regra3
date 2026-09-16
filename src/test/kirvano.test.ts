// As decisões da integração com o Kirvano, conferidas caso a caso.
//
// Por que estas funções têm teste: o Kirvano, como o Guru, NÃO tem sandbox
// documentado — a página oficial não menciona ambiente de teste nem botão de
// enviar evento de teste, só a tela Ver logs. Então o teste ponta a ponta é
// compra real, com cartão, reembolsada depois. Cada regra que dá para verificar
// sem rede TEM de ser verificada sem rede, senão a primeira vez que ela roda é
// com o dinheiro de um aluno em cima.
//
// `src/lib/kirvano.ts` é só função pura, sem cliente do Supabase e sem nada do
// Deno, exatamente como `src/lib/guru.ts`. A Edge Function é uma casca fina em
// volta dele, e é isso que põe toda a decisão testável deste lado.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it, expect } from 'vitest';
import {
  STATUS_KIRVANO, camposDoComprador, chaveComprador, chaveEventoKirvano,
  chaveTransacao, checkoutDoPayload, dataDoPayload, eventoDoPayload,
  lerEventoKirvano, normalizarParaGuru, produtosDoKirvano, traduzirStatus,
  vendaDoPayload,
} from '@/lib/kirvano';
import {
  chaveDoEvento, decidirAcao, extrairCarimbo, produtosDoEvento, type StatusGuru,
} from '@/lib/guru';

// Espelho das linhas de `calendario.guru_status` que o Kirvano usa como destino.
// Conferidas por SELECT no catálogo vivo em 14/09/2026 (o catálogo tem 22 linhas;
// estas 10 são exatamente os destinos de STATUS_KIRVANO). É esta tabela que dá
// sentido à tradução: sem ela, "vira 'failed'" seria só uma troca de string.
const CATALOGO: StatusGuru[] = [
  { status: 'chargeback',      rank: 100, acao: 'revogar',  terminal: true },
  { status: 'refunded',        rank: 90,  acao: 'revogar',  terminal: true },
  { status: 'canceled',        rank: 80,  acao: 'revogar',  terminal: true },
  { status: 'expired',         rank: 70,  acao: 'revogar',  terminal: true },
  { status: 'active',          rank: 42,  acao: 'liberar',  terminal: false },
  { status: 'approved',        rank: 40,  acao: 'liberar',  terminal: false },
  { status: 'waiting_payment', rank: 10,  acao: 'aguardar', terminal: false },
  { status: 'abandoned',       rank: 5,   acao: 'ignorar',  terminal: false },
  { status: 'failed',          rank: 5,   acao: 'ignorar',  terminal: false },
  { status: 'rejected',        rank: 5,   acao: 'ignorar',  terminal: false },
];

// Hora fixa: `dataDoPayload` cai na hora de agora quando o payload não traz
// data, e um teste que dependesse do relógio seria instável.
const AGORA = new Date('2026-09-14T12:00:00.000Z');

// Os dois valores que NUNCA podem chegar ao banco nem ao log.
const CPF = '23875090127';
const TELEFONE = '5511987654321';

// O payload oficial da compra aprovada, variante preço único, copiado da
// documentação do Kirvano e acrescido de um order bump. Três armadilhas moram
// aqui de propósito: `type: 'ONE_TIME'` (que NÃO é o evento), `status:
// 'APPROVED'` (que não é lido, porque quem manda é `event`) e `offer_name`
// (que não é o nome do produto).
const VENDA_APROVADA = {
  event: 'SALE_APPROVED',
  event_description: 'Compra aprovada',
  checkout_id: 'Q8J1N6K3',
  sale_id: 'D2RP8RQ7',
  payment_method: 'CREDIT_CARD',
  total_price: 'R$ 169,80',
  type: 'ONE_TIME',
  status: 'APPROVED',
  created_at: '2023-12-18 16:40:06',
  customer: {
    name: 'João da Silva',
    document: CPF,
    email: '  Joao@Buffet.COM ',
    phone_number: TELEFONE,
  },
  payment: {
    method: 'CREDIT_CARD', brand: 'visa', installments: 1,
    finished_at: '2023-12-18 16:40:10',
  },
  products: [
    {
      id: 'uuid-principal', name: 'Mercado de Ações no Brasil',
      offer_id: 'uuid-oferta', offer_name: 'Oferta que não deve virar produto',
      description: 'Descrição comprida que não interessa', price: 'R$ 119,90',
      is_order_bump: false,
    },
    {
      id: 'uuid-bump', name: 'Planilha de Custos',
      offer_id: 'uuid-oferta-bump', offer_name: 'Bump',
      price: 'R$ 49,90', is_order_bump: true,
    },
  ],
  utm: { src: 'facebook-ads', utm_campaign: 'campanha-123' },
};

/** Açúcar para ler campo de `Record<string, unknown>` sem espalhar cast. */
const campo = (v: unknown): Record<string, unknown> => v as Record<string, unknown>;

describe('traduzirStatus — o Kirvano falando a língua do catálogo', () => {
  it('compra aprovada vira approved, e o catálogo manda liberar', () => {
    expect(traduzirStatus('SALE_APPROVED')).toBe('approved');
    expect(decidirAcao(traduzirStatus('SALE_APPROVED'), CATALOGO)).toBe('liberar');
  });

  it('reembolso e chargeback revogam', () => {
    expect(traduzirStatus('SALE_REFUNDED')).toBe('refunded');
    expect(traduzirStatus('SALE_CHARGEBACK')).toBe('chargeback');
    expect(decidirAcao(traduzirStatus('SALE_REFUNDED'), CATALOGO)).toBe('revogar');
    expect(decidirAcao(traduzirStatus('SALE_CHARGEBACK'), CATALOGO)).toBe('revogar');
  });

  it('ARMADILHA: Pix e boleto vencidos viram failed, NUNCA expired', () => {
    // É o teste que mais vale deste arquivo. No catálogo `expired` significa
    // assinatura vencida e a ação dele é REVOGAR: mapear PIX_EXPIRED para lá
    // faria um Pix que venceu sem ninguém pagar CORTAR o acesso de quem já
    // tinha. `failed` é ignorar, que é o correto.
    expect(traduzirStatus('PIX_EXPIRED')).toBe('failed');
    expect(traduzirStatus('BANK_SLIP_EXPIRED')).toBe('failed');
    expect(decidirAcao(traduzirStatus('PIX_EXPIRED'), CATALOGO)).toBe('ignorar');
    expect(decidirAcao(traduzirStatus('BANK_SLIP_EXPIRED'), CATALOGO)).toBe('ignorar');

    // E o que estaria em jogo se alguém "consertasse" o de-para para 'expired':
    expect(decidirAcao('expired', CATALOGO)).toBe('revogar');
  });

  it('assinatura vencida, essa sim, revoga', () => {
    // O contraste que mostra que os dois 'vencidos' são coisas diferentes.
    expect(traduzirStatus('SUBSCRIPTION_EXPIRED')).toBe('expired');
    expect(decidirAcao(traduzirStatus('SUBSCRIPTION_EXPIRED'), CATALOGO)).toBe('revogar');
  });

  it('boleto e Pix gerados aguardam: não liberam e não mandam e-mail', () => {
    expect(traduzirStatus('PIX_GENERATED')).toBe('waiting_payment');
    expect(traduzirStatus('BANK_SLIP_GENERATED')).toBe('waiting_payment');
    expect(decidirAcao(traduzirStatus('PIX_GENERATED'), CATALOGO)).toBe('aguardar');
  });

  it('TODO destino do de-para existe no catálogo', () => {
    // Se alguém acrescentar um evento novo apontando para um status que o
    // catálogo não tem, a venda cairia em revisão em silêncio. Aqui isso vira
    // teste vermelho.
    for (const [evento, destino] of Object.entries(STATUS_KIRVANO)) {
      expect(decidirAcao(destino, CATALOGO), `${evento} -> ${destino}`).not.toBe('revisar');
    }
  });

  it('evento desconhecido devolve o valor cru e NUNCA approved', () => {
    // Sem tradução ele não está no catálogo, o processador abre pendência
    // 'status_desconhecido' e devolve revisão. Ninguém é liberado e ninguém é
    // revogado por engano.
    expect(traduzirStatus('EVENTO_QUE_O_KIRVANO_INVENTOU')).toBe('evento_que_o_kirvano_inventou');
    expect(traduzirStatus('EVENTO_QUE_O_KIRVANO_INVENTOU')).not.toBe('approved');
    expect(decidirAcao(traduzirStatus('EVENTO_QUE_O_KIRVANO_INVENTOU'), CATALOGO)).toBe('revisar');
  });

  it('sem evento devolve null, que também cai em revisão', () => {
    expect(traduzirStatus('')).toBeNull();
    expect(traduzirStatus(null)).toBeNull();
    expect(traduzirStatus(undefined)).toBeNull();
    expect(decidirAcao(traduzirStatus(null), CATALOGO)).toBe('revisar');
  });

  it('não se importa com caixa, espaço nem hífen', () => {
    expect(traduzirStatus('  sale approved  ')).toBe('approved');
    expect(traduzirStatus('sale-approved')).toBe('approved');
  });
});

describe('eventoDoPayload — o campo que NÃO pode ser lido', () => {
  it('lê event, e o payload oficial traz SALE_APPROVED', () => {
    expect(eventoDoPayload(VENDA_APROVADA)).toBe('SALE_APPROVED');
  });

  it('`type` NÃO é o evento: ONE_TIME é o tipo de cobrança', () => {
    // O engano mais fácil de cometer neste payload. Lido como evento, ele viraria
    // o status 'one_time', que não existe no catálogo, e TODA venda iria para
    // revisão sem ninguém entender por quê.
    const semEvento = { type: 'ONE_TIME', sale_id: 'D2RP8RQ7', status: 'APPROVED' };
    expect(eventoDoPayload(semEvento)).toBeNull();
    expect(traduzirStatus(eventoDoPayload(semEvento))).toBeNull();
    expect(traduzirStatus(eventoDoPayload(semEvento))).not.toBe('one_time');

    // E o `status: 'APPROVED'` do corpo também não é atalho: quem manda é o
    // evento, porque é ele que distingue aprovação de reembolso.
    expect(lerEventoKirvano(semEvento, AGORA).status).toBeNull();
  });

  it('aceita as grafias alternativas em vez de chutar uma só', () => {
    expect(eventoDoPayload({ event_type: 'SALE_REFUNDED' })).toBe('SALE_REFUNDED');
    expect(eventoDoPayload({ event_description: 'SALE_CHARGEBACK' })).toBe('SALE_CHARGEBACK');
    expect(eventoDoPayload({})).toBeNull();
    expect(eventoDoPayload(null)).toBeNull();
  });
});

describe('vendaDoPayload — o id que vira chave de tudo', () => {
  it('sale_id manda, mesmo com checkout_id ao lado', () => {
    expect(vendaDoPayload(VENDA_APROVADA)).toBe('D2RP8RQ7');
    expect(checkoutDoPayload(VENDA_APROVADA)).toBe('Q8J1N6K3');
  });

  it('checkout_id é o último recurso, não o primeiro', () => {
    expect(vendaDoPayload({ checkout_id: 'Q8J1N6K3' })).toBe('Q8J1N6K3');
    expect(vendaDoPayload({ order_id: 'ORD-1', checkout_id: 'Q8J1N6K3' })).toBe('ORD-1');
  });

  it('sem identificador nenhum devolve null em vez de inventar', () => {
    expect(vendaDoPayload({})).toBeNull();
    expect(vendaDoPayload(null)).toBeNull();
  });
});

describe('camposDoComprador — dois dos três campos que o dono pediu', () => {
  it('lê customer.name e customer.email do payload oficial', () => {
    expect(camposDoComprador(VENDA_APROVADA)).toEqual({
      nome: 'João da Silva',
      email: 'joao@buffet.com',
    });
  });

  it('maiúscula e espaço não criam segunda conta', () => {
    // Mesmo motivo do Guru: "Joao@Buffet.com " e "joao@buffet.com" virariam duas
    // contas e dois workspaces de CRM.
    expect(camposDoComprador({ customer: { email: '  Joao@Buffet.COM ' } }).email)
      .toBe('joao@buffet.com');
  });

  it('tolera as grafias alternativas sem quebrar', () => {
    expect(camposDoComprador({ contact: { name: 'Maria', email: 'maria@b.com' } }))
      .toEqual({ nome: 'Maria', email: 'maria@b.com' });
    expect(camposDoComprador({ buyer: { name: 'Ana', email: 'ana@b.com' } }))
      .toEqual({ nome: 'Ana', email: 'ana@b.com' });
    expect(camposDoComprador({ customer: { full_name: 'Carlos' } }).nome).toBe('Carlos');
  });

  it('sem e-mail devolve null, e é isso que barra conta anônima', () => {
    // Null aqui faz o processador lançar erro permanente em vez de criar uma
    // conta sem dono.
    expect(camposDoComprador({ customer: { name: 'Sem e-mail' } }).email).toBeNull();
    expect(camposDoComprador({ customer: { name: '   ', email: '   ' } }))
      .toEqual({ nome: null, email: null });
    expect(camposDoComprador(null)).toEqual({ nome: null, email: null });
  });
});

describe('produtosDoKirvano — products é LISTA, e order bump é produto próprio', () => {
  it('pega o principal e o do bump, com o principal na frente', () => {
    const achados = produtosDoKirvano(VENDA_APROVADA);
    expect(achados.map((a) => a.produtoId)).toEqual(['kirvano:uuid-principal', 'kirvano:uuid-bump']);
    expect(achados[0].principal).toBe(true);
    expect(achados[1].principal).toBe(false);
  });

  it('o principal é o primeiro sem bump, mesmo vindo depois na lista', () => {
    // Tratar só o primeiro item deixaria o cliente pagando por dois e recebendo
    // um, e gravaria o bump como produto principal da venda.
    const bumpPrimeiro = {
      products: [
        { id: 'b', name: 'Bump', is_order_bump: true },
        { id: 'p', name: 'Principal', is_order_bump: false },
      ],
    };
    const achados = produtosDoKirvano(bumpPrimeiro);
    expect(achados[0].produtoId).toBe('kirvano:p');
    expect(achados[0].principal).toBe(true);
  });

  it('se TODOS vierem marcados como bump, o primeiro assume o posto', () => {
    // Não deveria acontecer, mas o payload é de fora. Uma venda sem produto
    // principal não teria o que gravar em `guru_eventos.produto_id`.
    const sóBump = {
      products: [
        { id: 'a', name: 'A', is_order_bump: true },
        { id: 'b', name: 'B', is_order_bump: true },
      ],
    };
    expect(produtosDoKirvano(sóBump)[0]).toEqual({
      produtoId: 'kirvano:a', nome: 'A', principal: true,
      ofertaId: 'kirvano:a', ofertaNome: 'A',
    });
  });

  it('is_order_bump como texto também conta', () => {
    const comTexto = {
      products: [
        { id: 'p', name: 'Principal', is_order_bump: 'false' },
        { id: 'b', name: 'Bump', is_order_bump: 'true' },
      ],
    };
    expect(produtosDoKirvano(comTexto).map((a) => a.principal)).toEqual([true, false]);
  });

  it('lê name, NUNCA offer_name', () => {
    // No exemplo oficial os dois são iguais, mas são campos distintos e o dono
    // pediu o nome do produto.
    const nomes = produtosDoKirvano(VENDA_APROVADA).map((a) => a.nome);
    expect(nomes).toEqual(['Mercado de Ações no Brasil', 'Planilha de Custos']);
    expect(nomes).not.toContain('Oferta que não deve virar produto');
  });

  it('offer_id NÃO vira id de produto', () => {
    // Usá-lo faria duas ofertas do mesmo produto virarem dois produtos na tela.
    const ids = produtosDoKirvano(VENDA_APROVADA).map((a) => a.produtoId);
    expect(ids).not.toContain('kirvano:uuid-oferta');
  });

  it('todo produtoId sai prefixado', () => {
    for (const p of produtosDoKirvano(VENDA_APROVADA)) {
      expect(p.produtoId.startsWith('kirvano:'), p.produtoId).toBe(true);
    }
  });

  it('item sem id cai no apelido do nome, sem acento e sem espaço', () => {
    // Plano B assumidamente frágil: renomear o produto no checkout quebra o
    // de-para em silêncio. O sintoma visível é a venda indo para pendência.
    const semId = { products: [{ name: 'Organização 2026' }] };
    expect(produtosDoKirvano(semId)[0].produtoId).toBe('kirvano:organizacao-2026');
  });

  it('deduplica o mesmo produto repetido', () => {
    const repetido = {
      products: [
        { id: 'p', name: 'Principal' },
        { id: 'p', name: 'Principal de novo' },
      ],
    };
    expect(produtosDoKirvano(repetido)).toHaveLength(1);
  });

  it('products ausente, nulo ou de outro formato devolve lista vazia', () => {
    expect(produtosDoKirvano({})).toEqual([]);
    expect(produtosDoKirvano({ products: null })).toEqual([]);
    expect(produtosDoKirvano({ products: {} })).toEqual([]);
    expect(produtosDoKirvano(null)).toEqual([]);
    expect(produtosDoKirvano('não é objeto')).toEqual([]);
  });
});

describe('dataDoPayload — a data que NUNCA sai nula', () => {
  it('a data sem fuso do Kirvano é lida como horário de Brasília', () => {
    // Confirmado na primeira venda real (14/09/2026): "14:11:16" sem fuso
    // chegou numa chamada das 17:11 em UTC. Ler como UTC gravava a compra 3
    // horas antes. O -03:00 fixo também dá o mesmo resultado na Edge Function
    // (UTC) e no vitest da máquina do dono (Brasília).
    expect(dataDoPayload(VENDA_APROVADA, AGORA)).toBe('2023-12-18T19:40:06.000Z');
    expect(dataDoPayload({ created_at: '2026-09-14 14:11:16' }, AGORA)).toBe('2026-09-14T17:11:16.000Z');
  });

  it('data já com fuso é respeitada', () => {
    expect(dataDoPayload({ created_at: '2023-12-18T16:40:06Z' }, AGORA))
      .toBe('2023-12-18T16:40:06.000Z');
  });

  it('sem created_at cai em payment.finished_at', () => {
    expect(dataDoPayload({ payment: { finished_at: '2024-01-02 03:04:05' } }, AGORA))
      .toBe('2024-01-02T06:04:05.000Z');
  });

  it('sem data nenhuma vale a hora de agora, nunca nulo', () => {
    // `guru_vendas.criada_em` nulo faria a linha afundar para o fim da lista,
    // porque TODOS os ramos de ordenação da RPC da tela usam `nulls last`,
    // inclusive no ascendente, e a tela abre ordenada por compra. A venda
    // existiria e o dono não a veria.
    expect(dataDoPayload({}, AGORA)).toBe(AGORA.toISOString());
    expect(dataDoPayload(null, AGORA)).toBe(AGORA.toISOString());
  });

  it('data impossível é ignorada em vez de virar Invalid Date no banco', () => {
    expect(dataDoPayload({ created_at: 'ontem à tarde' }, AGORA)).toBe(AGORA.toISOString());
  });
});

describe('as chaves — é onde uma colisão custa caro', () => {
  it('transacao_id sempre começa com kirvano:', () => {
    // `guru_vendas.transacao_id` é PK global. Sem prefixo, um id do Kirvano
    // igual ao de uma venda do Guru sobrescreveria a venda REAL no upsert, sem
    // erro nenhum. Protege também a chave do React, que é key={l.transacao_id}.
    expect(chaveTransacao('D2RP8RQ7')).toBe('kirvano:D2RP8RQ7');
    expect(lerEventoKirvano(VENDA_APROVADA, AGORA).transacaoId).toBe('kirvano:D2RP8RQ7');
  });

  it('sem id de venda não inventa transacao_id', () => {
    expect(chaveTransacao(null)).toBeNull();
    expect(chaveTransacao('')).toBeNull();
  });

  it('comprador_id é email:<e-mail em minúsculas>', () => {
    // A MESMA convenção que o processador já usa quando não há id de contato.
    // Sem prefixo de plataforma de propósito: duas compras da mesma pessoa caem
    // numa linha só.
    expect(chaveComprador('  Joao@Buffet.COM ')).toBe('email:joao@buffet.com');
    expect(chaveComprador('')).toBeNull();
    expect(chaveComprador(null)).toBeNull();
  });

  it('o MESMO sale_id com evento diferente produz chaves DIFERENTES', () => {
    // Este teste existe por causa de um achado concreto na documentação do
    // Kirvano: o payload de exemplo do SALE_REFUNDED traz exatamente o mesmo
    // sale_id do SALE_APPROVED. Sem o status na chave, o reembolso seria
    // tratado como duplicata, descartado com 200, e o acesso nunca revogado.
    const aprovado = chaveEventoKirvano({ vendaId: 'D2RP8RQ7', status: 'approved' });
    const devolvido = chaveEventoKirvano({ vendaId: 'D2RP8RQ7', status: 'refunded' });
    expect(aprovado).not.toBe(devolvido);
    expect(aprovado).toBe('kirvano:D2RP8RQ7:approved:0');
  });

  it('o mesmo evento reenviado produz a MESMA chave', () => {
    // É o que faz a repetição ser inofensiva: o banco recusa por chave única e
    // a borda responde 200.
    expect(chaveEventoKirvano({ vendaId: 'D2RP8RQ7', status: 'approved' }))
      .toBe(chaveEventoKirvano({ vendaId: 'D2RP8RQ7', status: 'approved' }));
  });

  it('não colide com uma transação do Guru de mesmo id', () => {
    expect(chaveEventoKirvano({ vendaId: 'X', status: 'approved' }))
      .not.toBe(chaveDoEvento({ tipo: 'transaction', objetoId: 'X', status: 'approved' }));
  });

  it('a cópia de chaveDoEvento no espelho não se afastou da do Guru', () => {
    // O bloco espelhado carrega a sua PRÓPRIA cópia de `chaveDoEvento` e de
    // `normalizarEmail`, porque uma Edge Function não enxerga `src/`. O teste do
    // espelho, mais abaixo, prova que a borda e o módulo montam a chave igual —
    // o que ele não alcança é a origem, `src/lib/guru.ts`. Este aqui fecha essa
    // ponta: se a regra do Guru mudar e a cópia ficar para trás, as duas
    // plataformas deixam de ter uma regra só, e isso passa a ser teste vermelho
    // em vez de uma diferença que ninguém vê.
    for (const status of ['approved', 'refunded', 'waiting_payment', null]) {
      expect(chaveEventoKirvano({ vendaId: 'D2RP8RQ7', status }), String(status))
        .toBe(chaveDoEvento({ tipo: 'kirvano', objetoId: 'D2RP8RQ7', status, ciclo: '0' }));
    }
    expect(chaveEventoKirvano({})).toBe(chaveDoEvento({ tipo: 'kirvano', ciclo: '0' }));
  });

  it('venda sem id e sem status ainda produz chave, e ela não é vazia', () => {
    expect(chaveEventoKirvano({})).toBe('kirvano:sem-objeto:sem-status:0');
  });
});

describe('a poda — regressão de LGPD e do pedido do dono', () => {
  it('CPF, telefone, utm e preços NÃO aparecem em lugar nenhum do resultado', () => {
    // O jeito robusto de escrever isto é serializar o resultado inteiro e
    // afirmar que os valores não aparecem na string: assim o teste pega também
    // um campo novo acrescentado "só para depurar" daqui a seis meses.
    const texto = JSON.stringify(lerEventoKirvano(VENDA_APROVADA, AGORA));

    expect(texto).not.toContain(CPF);
    expect(texto).not.toContain(TELEFONE);
    expect(texto).not.toContain('facebook-ads');
    expect(texto).not.toContain('campanha-123');
    expect(texto).not.toContain('R$ 119,90');
    expect(texto).not.toContain('R$ 169,80');
    expect(texto).not.toContain('CREDIT_CARD');
    expect(texto).not.toContain('visa');
    expect(texto).not.toContain('Descrição comprida que não interessa');
  });

  it('a oferta do Kirvano é guardada, e sem oferta vale o nome do produto', () => {
    // Decisão do dono em 14/09/2026: a coluna Oferta não fica em branco para o
    // Kirvano. Com oferta no payload, ela entra com id prefixado; sem oferta, o
    // produto faz as vezes de oferta, com o id e o nome dele (decisão de
    // 15/09/2026, para a venda poder ganhar vencimento e grupo por oferta).
    const [principal, bump] = produtosDoKirvano(VENDA_APROVADA);
    expect(principal.ofertaId).toBe('kirvano:uuid-oferta');
    expect(principal.ofertaNome).toBe('Oferta que não deve virar produto');
    expect(bump.ofertaId).toBe('kirvano:uuid-oferta-bump');

    const semOferta = produtosDoKirvano({ products: [{ id: 'p', name: 'Mesas & Receitas' }] })[0];
    expect(semOferta.ofertaNome).toBe('Mesas & Receitas');
    expect(semOferta.ofertaId).toBe('kirvano:p');
  });

  it('o que o dono pediu continua lá', () => {
    // O outro lado da poda: podar demais seria igualmente um defeito.
    const texto = JSON.stringify(lerEventoKirvano(VENDA_APROVADA, AGORA));
    expect(texto).toContain('João da Silva');
    expect(texto).toContain('joao@buffet.com');
    expect(texto).toContain('Mercado de Ações no Brasil');
  });
});

describe('normalizarParaGuru — o payload do Kirvano vestido de Guru', () => {
  const n = normalizarParaGuru(VENDA_APROVADA, AGORA);

  it('o leitor de produtos DO GURU entende o payload normalizado', () => {
    // É o teste que prova a ideia central da integração: quem lê do outro lado
    // é `produtosDoEvento`, do módulo do Guru, sem uma linha de mudança.
    expect(produtosDoEvento(n).map((p) => p.produtoId))
      .toEqual(['kirvano:uuid-principal', 'kirvano:uuid-bump']);
    expect(produtosDoEvento(n)[0].principal).toBe(true);
  });

  it('o extrator de carimbo DO GURU acha a data', () => {
    expect(extrairCarimbo(n)).toBe('2023-12-18T19:40:06.000Z');
  });

  it('tem contact, product, items e dates nos lugares que o processador lê', () => {
    expect(Object.keys(n)).toEqual(expect.arrayContaining([
      'id', 'status', 'webhook_type', 'contact', 'product', 'items', 'dates',
    ]));
    expect(n.id).toBe('kirvano:D2RP8RQ7');
    expect(n.status).toBe('approved');
    expect(n.webhook_type).toBe('kirvano');
    expect(campo(n.contact).email).toBe('joao@buffet.com');
    expect(campo(n.product).internal_id).toBe('kirvano:uuid-principal');
  });

  it('contact sai SEM id, e é isso que empurra para a chave email:', () => {
    // De quebra evita uma chamada à API de contatos do Guru que nunca
    // funcionaria para uma venda do Kirvano.
    expect(Object.keys(campo(n.contact))).not.toContain('id');
  });

  it('product.internal_id sai prefixado, que é o que casa o de-para da tela', () => {
    expect(String(campo(n.product).internal_id).startsWith('kirvano:')).toBe(true);
  });

  it('product.offer leva a oferta, e sem oferta leva o nome do produto', () => {
    expect(campo(n.product).offer).toEqual({
      id: 'kirvano:uuid-oferta', name: 'Oferta que não deve virar produto',
    });
    const semOferta = normalizarParaGuru({ sale_id: 'X', products: [{ id: 'p', name: 'Mesas & Receitas' }] }, AGORA);
    expect(campo(semOferta.product).offer).toEqual({ id: 'kirvano:p', name: 'Mesas & Receitas' });
  });

  it('dates.created_at NUNCA sai nulo, nem sem data no payload', () => {
    const semData = normalizarParaGuru({ sale_id: 'X', event: 'SALE_APPROVED' }, AGORA);
    expect(campo(semData.dates).created_at).toBe(AGORA.toISOString());
    expect(campo(semData.dates).created_at).not.toBeNull();
  });

  it('guarda só o necessário para achar a venda no painel do Kirvano', () => {
    expect(campo(n.kirvano)).toEqual({
      event: 'SALE_APPROVED', sale_id: 'D2RP8RQ7', checkout_id: 'Q8J1N6K3',
    });
  });
});

describe('lerEventoKirvano — tudo o que a borda precisa, de uma vez só', () => {
  it('monta a linha da fila a partir do payload oficial', () => {
    const lido = lerEventoKirvano(VENDA_APROVADA, AGORA);
    expect(lido.vendaId).toBe('D2RP8RQ7');
    expect(lido.checkoutId).toBe('Q8J1N6K3');
    expect(lido.eventoCru).toBe('SALE_APPROVED');
    expect(lido.status).toBe('approved');
    expect(lido.comprador).toEqual({ nome: 'João da Silva', email: 'joao@buffet.com' });
    expect(lido.transacaoId).toBe('kirvano:D2RP8RQ7');
    expect(lido.compradorId).toBe('email:joao@buffet.com');
    expect(lido.eventoChave).toBe('kirvano:D2RP8RQ7:approved:0');
    expect(lido.carimbo).toBe('2023-12-18T19:40:06.000Z');
    expect(lido.principal?.nome).toBe('Mercado de Ações no Brasil');
    expect(lido.produtos).toHaveLength(2);
  });

  it('payload vazio ou de outro formato não derruba a borda', () => {
    // A função roda com o que chegar de fora. Explodir aqui viraria 500 e a
    // plataforma retentando para sempre.
    for (const lixo of [{}, null, undefined, 'texto', 42, []]) {
      expect(() => lerEventoKirvano(lixo, AGORA), String(lixo)).not.toThrow();
    }
    const vazio = lerEventoKirvano({}, AGORA);
    expect(vazio.status).toBeNull();
    expect(vazio.transacaoId).toBeNull();
    expect(vazio.compradorId).toBeNull();
    expect(vazio.produtos).toEqual([]);
    expect(vazio.principal).toBeNull();
    expect(vazio.carimbo).toBe(AGORA.toISOString());
  });
});

describe('o espelho da Edge Function', () => {
  // Uma Edge Function roda no Deno, é publicada a partir da própria pasta e NÃO
  // enxerga `src/`. Por isso o miolo está duplicado entre os dois arquivos, como
  // já é costume da casa (`segredoConfere`, `texto` e `obj` estão repetidos em
  // guru-webhook e guru-processador). O que se ganha marcando o trecho é poder
  // PROVAR a igualdade, em vez de confiar na memória de quem editar: quem mudar
  // um lado sem colar no outro quebra este teste, que é exatamente o que se
  // quer. Sem isto, a função publicada poderia se afastar, em silêncio, do
  // único lado que tem teste.
  const INICIO = 'ESPELHO-KIRVANO-INICIO';
  const FIM = 'ESPELHO-KIRVANO-FIM';
  // A raiz vem de `process.cwd()`, e NÃO de `import.meta.url`: o ambiente deste
  // projeto é jsdom (vitest.config.ts), onde `import.meta.url` não é uma URL
  // `file:` e `fileURLToPath` quebra na hora de coletar o arquivo.
  const RAIZ = process.cwd();

  const ler = (caminho: string) => readFileSync(join(RAIZ, caminho), 'utf8');

  function blocoEspelhado(texto: string, arquivo: string): string {
    const i = texto.indexOf(INICIO);
    const j = texto.lastIndexOf(FIM);
    expect(i, `marca de início em ${arquivo}`).toBeGreaterThan(-1);
    expect(j, `marca de fim em ${arquivo}`).toBeGreaterThan(i);
    // Normaliza a quebra de linha: Windows e Deno não precisam concordar nisso.
    return texto.slice(i + INICIO.length, j).replace(/\r\n/g, '\n');
  }

  it('o miolo da Edge Function é igual ao de src/lib/kirvano.ts', () => {
    const doModulo = blocoEspelhado(ler('src/lib/kirvano.ts'), 'src/lib/kirvano.ts');
    const daFuncao = blocoEspelhado(
      ler('supabase/functions/kirvano-webhook/index.ts'),
      'supabase/functions/kirvano-webhook/index.ts',
    );

    expect(daFuncao).toBe(doModulo);
    // Se o bloco encolher para quase nada, a igualdade acima ficaria verdadeira
    // e vazia. Este piso impede o teste de se tornar decorativo.
    expect(doModulo.length).toBeGreaterThan(5000);
  });
});

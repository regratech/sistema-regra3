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
import { describe, it, expect } from 'vitest';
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


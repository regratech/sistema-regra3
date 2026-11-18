import { describe, expect, it, vi } from 'vitest';
import {
  enviadorDesligado,
  eventosDaMudanca,
  jaAvisado,
  mensagemDoEvento,
  mensagemDoPedidoNovo,
  MOTIVO_SEM_SERVICO,
  registrarNotificacoes,
  tentarEnviar,
  type EnviadorDeEmail,
  type Notificacao,
} from '@/encomendas/dominio/notificacoes';
import { formatarEndereco } from '@/encomendas/dominio/contas';
import { formatarReais } from '@/encomendas/dominio/dinheiro';
import { REGRA_PADRAO_DO_FRETE, textoDoFrete } from '@/encomendas/dominio/frete';
import { SITUACOES_DA_ENTREGA, SITUACOES_DO_PAGAMENTO, type Pedido } from '@/encomendas/dominio/pedidos';
import { rotuloDoHorarioDaRetirada, TEXTO_COMBINAR_O_HORARIO } from '@/encomendas/dominio/retirada';

/** O bloco "Seu pedido:" do pedido de teste (1 torta, R$ 164,40; na entrega, o frete sem cálculo fica a combinar). */
const BLOCO = `Seu pedido:\n1 x Torta\nFrete: A combinar\nTotal: ${formatarReais(164.4)}`;
const BLOCO_DA_RETIRADA = `Seu pedido:\n1 x Torta\nFrete: Sem frete (retirada)\nTotal: ${formatarReais(164.4)}`;

const pedido = (mais: Partial<Pedido> = {}): Pedido => ({
  id: 'p1',
  numero: 5400,
  contaId: 'c1',
  criadoEm: '2026-12-01T10:00:00.000Z',
  itens: [{ produtoId: 'torta', nome: 'Torta', modo: 'unidades', quantidade: 1, precoAplicado: 164.4, valor: 164.4 }],
  subtotal: 164.4,
  total: 164.4,
  formaDePagamento: 'pix',
  situacaoDoPagamento: 'Comprovante enviado',
  situacaoDaEntrega: 'A preparar',
  dados: { nomeCompleto: 'Ana Souza', email: 'ana@ex.com', whatsapp: '(11) 98765-4321' },
  endereco: { cep: '01234-567', logradouro: 'Rua A', numero: '10', complemento: '', bairro: 'Centro', cidade: 'São Paulo', uf: 'SP', referencia: 'Portão Azul' },
  entrega: { tipo: 'entrega' },
  horarioParaReceber: { periodo: 'personalizado', de: '13:00', ate: '15:00' },
  responsavelPeloRecebimento: { nome: 'Bia Lima', contato: '(11) 91234-5678' },
  ...mais,
});

const AGORA = '2026-12-02T09:00:00.000Z';

describe('avisos que uma mudança de situação pede', () => {
  it('não existe situação de cancelado: os avisos usam só as situações que o sistema tem', () => {
    expect([...SITUACOES_DO_PAGAMENTO, ...SITUACOES_DA_ENTREGA].some((s) => /cancel/i.test(s))).toBe(false);
  });

  it('pagamento confirmado, preparo iniciado, em transporte e entregue; "Pronto" e as outras situações não avisam', () => {
    const base = { situacaoDoPagamento: 'Confirmado', situacaoDaEntrega: 'Em preparação' } as const;
    expect(eventosDaMudanca({ ...base, situacaoDoPagamento: 'Em análise' }, base)).toEqual([{ evento: 'pagamento-confirmado' }]);
    expect(eventosDaMudanca({ ...base, situacaoDaEntrega: 'A preparar' }, base)).toEqual([{ evento: 'preparo-iniciado' }]);
    expect(eventosDaMudanca(base, { ...base, situacaoDaEntrega: 'Em transporte' })).toEqual([{ evento: 'em-transporte' }]);
    expect(eventosDaMudanca(base, { ...base, situacaoDaEntrega: 'Entregue' })).toEqual([{ evento: 'entregue' }]);
    expect(eventosDaMudanca(base, { ...base, situacaoDaEntrega: 'Pronto' })).toEqual([]);
    expect(eventosDaMudanca({ situacaoDoPagamento: 'Aguardando pagamento', situacaoDaEntrega: 'A preparar' }, { situacaoDoPagamento: 'Em análise', situacaoDaEntrega: 'A preparar' })).toEqual([]);
    // sem mudança, nada (gravar de novo o mesmo pedido)
    expect(eventosDaMudanca(base, base)).toEqual([]);
  });

  it('confirmar o pagamento que também começa o preparo pede um aviso só, que leva o preparo junto', () => {
    expect(
      eventosDaMudanca({ situacaoDoPagamento: 'Comprovante enviado', situacaoDaEntrega: 'A preparar' }, { situacaoDoPagamento: 'Confirmado', situacaoDaEntrega: 'Em preparação' }),
    ).toEqual([{ evento: 'pagamento-confirmado', tambem: ['preparo-iniciado'] }]);
  });
});

describe('pedido de retirada: palavras próprias', () => {
  const retirada = { entrega: { tipo: 'retirada' } } as const;
  const base = { situacaoDoPagamento: 'Confirmado', situacaoDaEntrega: 'Em preparação' } as const;

  it('"Pronto" avisa que está pronto para retirada (só na retirada); "Em transporte" não avisa; "Entregue" avisa', () => {
    expect(eventosDaMudanca(base, { ...base, ...retirada, situacaoDaEntrega: 'Pronto' })).toEqual([{ evento: 'pronto-para-retirada' }]);
    expect(eventosDaMudanca(base, { ...base, ...retirada, situacaoDaEntrega: 'Em transporte' })).toEqual([]);
    expect(eventosDaMudanca(base, { ...base, ...retirada, situacaoDaEntrega: 'Entregue' })).toEqual([{ evento: 'entregue' }]);
    expect(eventosDaMudanca({ ...base, situacaoDaEntrega: 'A preparar' }, { ...base, ...retirada })).toEqual([{ evento: 'preparo-iniciado' }]);
    // na entrega nada muda: "Pronto" continua sem avisar
    expect(eventosDaMudanca(base, { ...base, entrega: { tipo: 'entrega' }, situacaoDaEntrega: 'Pronto' })).toEqual([]);
    expect(eventosDaMudanca(base, { ...base, entrega: { tipo: 'entrega' }, situacaoDaEntrega: 'Em transporte' })).toEqual([{ evento: 'em-transporte' }]);
  });

  it('os textos: pronto para retirada (com o endereço e a preferência de horário) e retirado; nunca "em transporte" nem "foi entregue"', () => {
    const p = pedido({ endereco: undefined, entrega: { tipo: 'retirada', enderecoRetirada: 'Rua do Buffet, 100\nCentro' }, horarioParaReceber: { periodo: 'tarde' }, responsavelPeloRecebimento: undefined });
    expect(mensagemDoEvento(p, 'pronto-para-retirada')).toEqual({
      assunto: 'Pedido #5400: pronto para retirada',
      texto: `Olá, Ana Souza.\n\nSeu pedido #5400 está pronto para retirada.\n\n${BLOCO_DA_RETIRADA}\n\nRetirada em:\nRua do Buffet, 100\nCentro\n\nPreferência de horário informada: Tarde`,
    });
    expect(mensagemDoEvento({ ...p, horarioParaReceber: undefined }, 'pronto-para-retirada').texto).toBe(`Olá, Ana Souza.\n\nSeu pedido #5400 está pronto para retirada.\n\n${BLOCO_DA_RETIRADA}\n\nRetirada em:\nRua do Buffet, 100\nCentro`);
    expect(mensagemDoEvento(p, 'entregue')).toEqual({ assunto: 'Pedido #5400: retirado', texto: `Olá, Ana Souza.\n\nSeu pedido #5400 foi retirado.\n\n${BLOCO_DA_RETIRADA}` });
    for (const evento of ['pagamento-confirmado', 'preparo-iniciado', 'pronto-para-retirada', 'entregue'] as const) {
      const { assunto, texto } = mensagemDoEvento(p, evento);
      expect(assunto + texto).not.toMatch(/transporte|entregue|Entrega em/i);
    }
  });

  it('um aviso de cada por pedido: pronto, voltar e ficar pronto de novo não repete', () => {
    const p = pedido({ situacaoDoPagamento: 'Confirmado', situacaoDaEntrega: 'Em preparação', endereco: undefined, entrega: { tipo: 'retirada' } });
    const pronto = { ...p, situacaoDaEntrega: 'Pronto' as const };
    const primeira = registrarNotificacoes([], p, pronto, { agora: AGORA });
    expect(primeira.novas.map((n) => n.id)).toEqual(['p1:pronto-para-retirada']);
    expect(registrarNotificacoes(primeira.lista, p, pronto, { agora: AGORA }).novas).toEqual([]);
    const retirado = registrarNotificacoes(primeira.lista, pronto, { ...p, situacaoDaEntrega: 'Entregue' }, { agora: AGORA });
    expect(retirado.novas.map((n) => [n.evento, n.assunto])).toEqual([['entregue', 'Pedido #5400: retirado']]);
  });
});

describe('texto das mensagens', () => {
  it('traz o número do pedido, a atualização, os itens e o total, a entrega, a preferência de horário e quem recebe', () => {
    const { assunto, texto } = mensagemDoEvento(pedido(), 'pagamento-confirmado', {}, ['preparo-iniciado']);
    expect(assunto).toBe('Pedido #5400: pagamento confirmado');
    expect(texto).toBe(
      [
        'Olá, Ana Souza.',
        'O pagamento do seu pedido #5400 foi confirmado. O pedido entrou em preparação.',
        BLOCO,
        'Entrega em:\nRua A, 10\nCentro · São Paulo/SP · CEP 01234-567\nPonto de referência: Portão Azul',
        'Preferência de horário informada: Das 13:00 às 15:00',
        'Quem recebe: Bia Lima',
      ].join('\n\n'),
    );
  });

  it('o e-mail de pagamento confirmado traz os itens (quantidade x produto, nome em frase) e o total', () => {
    const p = pedido({
      itens: [
        { produtoId: 'torta', nome: 'torta de frango', modo: 'unidades', quantidade: 2, precoAplicado: 100, valor: 200 },
        { produtoId: 'bolo', nome: 'Bolo', modo: 'pessoas', quantidade: 20, precoAplicado: 5, valor: 100 },
      ],
      total: 300,
    });
    expect(mensagemDoEvento(p, 'pagamento-confirmado').texto).toContain(`Seu pedido:\n2 x Torta de frango\n20 pessoas x Bolo\nFrete: A combinar\nTotal: ${formatarReais(300)}`);
  });

  it('com cupom e frete calculado, o desconto e o frete vêm antes do total e a conta fecha (04/11/2026)', () => {
    const p = pedido({
      itens: [{ produtoId: 'torta', nome: 'Torta', modo: 'unidades', quantidade: 2, precoAplicado: 100, valor: 200 }],
      subtotal: 200,
      cupom: { codigo: 'NATAL10', desconto: 20 },
      frete: { situacao: 'calculado', valor: 15, distanciaKm: 4.2, regra: REGRA_PADRAO_DO_FRETE, calculadoEm: AGORA },
      total: 195,
    });
    expect(mensagemDoEvento(p, 'pagamento-confirmado').texto).toContain(
      `Seu pedido:\n2 x Torta\nDesconto (NATAL10): ${formatarReais(-20)}\nFrete: ${textoDoFrete(p.frete, false, formatarReais)}\nTotal: ${formatarReais(195)}`,
    );
    expect(mensagemDoPedidoNovo(p, 'Regra 3').texto).toContain(
      `Itens:\n2 x Torta\n\nDesconto (NATAL10): ${formatarReais(-20)}\nFrete: ${textoDoFrete(p.frete, false, formatarReais)}\nTotal: ${formatarReais(195)}`,
    );
    // na retirada, o frete com as palavras da retirada
    const retirada = pedido({ entrega: { tipo: 'retirada' }, endereco: undefined });
    expect(mensagemDoPedidoNovo(retirada, 'Regra 3').texto).toContain(`Frete: Sem frete (retirada)\nTotal: ${formatarReais(164.4)}`);
  });

  it('cada aviso diz o que mudou', () => {
    const p = pedido({ horarioParaReceber: undefined, responsavelPeloRecebimento: undefined });
    expect(mensagemDoEvento(p, 'pagamento-confirmado').texto).toContain('O pagamento do seu pedido #5400 foi confirmado.');
    expect(mensagemDoEvento(p, 'pagamento-confirmado').texto).not.toContain('entrou em preparação');
    expect(mensagemDoEvento(p, 'preparo-iniciado')).toMatchObject({ assunto: 'Pedido #5400: em preparação' });
    expect(mensagemDoEvento(p, 'preparo-iniciado').texto).toContain('Seu pedido #5400 entrou em preparação.');
    expect(mensagemDoEvento(p, 'em-transporte')).toMatchObject({ assunto: 'Pedido #5400: em transporte' });
    expect(mensagemDoEvento(p, 'em-transporte').texto).toContain('Seu pedido #5400 está em transporte.');
    // depois de entregue, os dados do recebimento não entram mais
    expect(mensagemDoEvento(p, 'entregue')).toEqual({ assunto: 'Pedido #5400: entregue', texto: `Olá, Ana Souza.\n\nSeu pedido #5400 foi entregue.\n\n${BLOCO}` });
  });

  it('na retirada vai o endereço de retirada (a cópia do pedido ou o de Configurações); pedido antigo mostra a data que guardou', () => {
    const retirada = pedido({ endereco: undefined, entrega: { tipo: 'retirada', enderecoRetirada: 'Rua do Buffet, 100\nCentro' }, horarioParaReceber: { periodo: 'manha' }, responsavelPeloRecebimento: undefined });
    expect(mensagemDoEvento(retirada, 'preparo-iniciado', { enderecoRetirada: 'Outro' }).texto).toContain('Retirada em:\nRua do Buffet, 100\nCentro\n\nPreferência de horário informada: Manhã');
    const semCopia = pedido({ endereco: undefined, entrega: { tipo: 'retirada' } });
    expect(mensagemDoEvento(semCopia, 'preparo-iniciado', { enderecoRetirada: 'Rua de Configurações, 1' }).texto).toContain('Retirada em:\nRua de Configurações, 1');
    expect(mensagemDoEvento(semCopia, 'preparo-iniciado').texto).toContain('Forma de recebimento: retirada.');
    const antigo = pedido({ entrega: { tipo: 'entrega', data: '2026-12-24', horario: '10:00–12:00' } });
    expect(mensagemDoEvento(antigo, 'preparo-iniciado').texto).toContain('Data: qui, 24/12, 10:00–12:00');
  });
});

describe('fila das notificações', () => {
  const pago = pedido({ situacaoDoPagamento: 'Confirmado', situacaoDaEntrega: 'Em preparação' });

  it('a notificação nasce pendente, sem tentativa, com o pedido, o cliente, o aviso, o assunto e o texto', () => {
    const { lista, novas } = registrarNotificacoes([], pedido(), pago, { agora: AGORA, motivo: MOTIVO_SEM_SERVICO });
    expect(lista).toEqual(novas);
    expect(novas).toEqual([
      {
        id: 'p1:pagamento-confirmado',
        pedidoId: 'p1',
        numero: 5400,
        email: 'ana@ex.com',
        nome: 'Ana Souza',
        evento: 'pagamento-confirmado',
        tambem: ['preparo-iniciado'],
        assunto: 'Pedido #5400: pagamento confirmado',
        texto: expect.stringContaining('O pagamento do seu pedido #5400 foi confirmado. O pedido entrou em preparação.') as string,
        criadaEm: AGORA,
        situacao: 'pendente',
        tentativas: 0,
        motivo: MOTIVO_SEM_SERVICO,
      },
    ]);
  });

  it('a mesma mudança de novo não cria outra; nem voltar atrás e entrar de novo na mesma situação', () => {
    const primeira = registrarNotificacoes([], pedido(), pago, { agora: AGORA });
    const repetida = registrarNotificacoes(primeira.lista, pedido(), pago, { agora: AGORA });
    expect(repetida.novas).toEqual([]);
    expect(repetida.lista).toBe(primeira.lista);
    // voltou para "A preparar" e entrou de novo em "Em preparação": o preparo já foi avisado junto com o pagamento
    const voltou = { ...pago, situacaoDaEntrega: 'A preparar' as const };
    expect(registrarNotificacoes(primeira.lista, voltou, pago, { agora: AGORA }).novas).toEqual([]);
    expect(jaAvisado(primeira.lista, 'p1', 'preparo-iniciado')).toBe(true);
    expect(jaAvisado(primeira.lista, 'p1', 'em-transporte')).toBe(false);
    // outro pedido tem os seus próprios avisos
    expect(registrarNotificacoes(primeira.lista, pedido({ id: 'p2' }), { ...pago, id: 'p2', numero: 5401 }, { agora: AGORA }).novas).toHaveLength(1);
  });

  it('quem já recebeu o aviso do preparo não o recebe de novo dentro do aviso do pagamento', () => {
    const emPreparo = pedido({ situacaoDaEntrega: 'Em preparação' });
    const jaPreparando = registrarNotificacoes([], pedido(), emPreparo, { agora: AGORA });
    expect(jaPreparando.novas.map((n) => n.evento)).toEqual(['preparo-iniciado']);
    const depois = registrarNotificacoes(jaPreparando.lista, pedido(), pago, { agora: AGORA });
    expect(depois.novas).toHaveLength(1);
    expect(depois.novas[0]).toMatchObject({ evento: 'pagamento-confirmado' });
    expect(depois.novas[0].tambem).toBeUndefined();
    expect(depois.novas[0].texto).not.toContain('entrou em preparação');
  });
});

describe('envio', () => {
  const pendente: Notificacao = registrarNotificacoes([], pedido(), pedido({ situacaoDaEntrega: 'Entregue' }), { agora: AGORA }).novas[0];

  it('o enviador desligado nunca diz que enviou: a notificação continua pendente, sem tentativa, com o motivo', async () => {
    expect(enviadorDesligado.ligado).toBe(false);
    expect(await enviadorDesligado.enviar({ para: 'ana@ex.com', nome: 'Ana', assunto: 'a', texto: 't' })).toEqual({ enviado: false, motivo: 'Serviço de e-mail não configurado' });
    const depois = await tentarEnviar(pendente, enviadorDesligado, AGORA);
    expect(depois).toEqual({ ...pendente, situacao: 'pendente', tentativas: 0, motivo: 'Serviço de e-mail não configurado' });
    expect(depois.enviadaEm).toBeUndefined();
  });

  it('o encaixe de um serviço de verdade: só vira "enviado" quando o serviço confirma; recusa ou erro vira "falhou"', async () => {
    const enviar = vi.fn<EnviadorDeEmail['enviar']>().mockResolvedValue({ enviado: true });
    const enviada = await tentarEnviar({ ...pendente, motivo: MOTIVO_SEM_SERVICO }, { ligado: true, enviar }, AGORA);
    expect(enviar).toHaveBeenCalledWith({ para: 'ana@ex.com', nome: 'Ana Souza', assunto: pendente.assunto, texto: pendente.texto });
    expect(enviada).toMatchObject({ situacao: 'enviado', tentativas: 1, enviadaEm: AGORA });
    expect(enviada.motivo).toBeUndefined();
    // o que já foi enviado não é enviado de novo
    expect(await tentarEnviar(enviada, { ligado: true, enviar }, AGORA)).toBe(enviada);
    expect(enviar).toHaveBeenCalledTimes(1);

    const recusada = await tentarEnviar(pendente, { ligado: true, enviar: async () => ({ enviado: false, motivo: 'Caixa Cheia' }) }, AGORA);
    expect(recusada).toMatchObject({ situacao: 'falhou', tentativas: 1, motivo: 'Caixa Cheia' });
    const comErro = await tentarEnviar(recusada, { ligado: true, enviar: async () => Promise.reject(new Error('Sem conexão')) }, AGORA);
    expect(comErro).toMatchObject({ situacao: 'falhou', tentativas: 2, motivo: 'Sem conexão' });
  });
});

describe('o e-mail de pedido novo ao administrador (pedido da dona de 04/11/2026)', () => {
  it('o assunto e o resumo completo: número, cliente e contato, itens, total e a entrega', () => {
    const p = pedido({
      itens: [
        { produtoId: 'torta', nome: 'torta de frango', modo: 'unidades', quantidade: 2, precoAplicado: 100, valor: 200 },
        { produtoId: 'bolo', nome: 'Bolo', modo: 'pessoas', quantidade: 20, precoAplicado: 5, valor: 100 },
      ],
      total: 300,
    });
    const m = mensagemDoPedidoNovo(p, 'Buffet da Ana');
    expect(m.assunto).toBe('Novo pedido #5400 de Ana Souza');
    expect(m.texto.split('\n\n')).toEqual([
      'Um novo pedido foi recebido na loja Buffet da Ana.',
      'Pedido #5400',
      'Cliente: Ana Souza, (11) 98765-4321, ana@ex.com',
      'Itens:\n2 x Torta de frango\n20 pessoas x Bolo',
      `Frete: A combinar\nTotal: ${formatarReais(300)}`,
      `Entrega em:\n${formatarEndereco(p.endereco!)}\nPonto de referência: Portão Azul\nPreferência de horário informada: Das 13:00 às 15:00`,
    ]);
    expect(m.texto).not.toContain('Seu pedido:');
  });

  it('na retirada: "Retirada em" com o dia e o horário escolhidos; sem horário, a combinar', () => {
    const retirada = { entrega: { tipo: 'retirada' as const }, endereco: undefined, horarioParaReceber: undefined };
    const horario = { data: '2026-12-24', hora: '10:30' };
    const comHorario = mensagemDoPedidoNovo(pedido({ ...retirada, horarioDaRetirada: horario }), 'Regra 3');
    expect(comHorario.texto.endsWith(`\n\nRetirada em ${rotuloDoHorarioDaRetirada(horario)}`)).toBe(true);
    const aCombinar = mensagemDoPedidoNovo(pedido(retirada), 'Regra 3');
    expect(aCombinar.texto.endsWith(`\n\nForma de recebimento: retirada.\n${TEXTO_COMBINAR_O_HORARIO}`)).toBe(true);
  });

  it('o cliente sem WhatsApp: só o que existe entra na linha do cliente', () => {
    const m = mensagemDoPedidoNovo(pedido({ dados: { nomeCompleto: 'Ana Souza', email: 'ana@ex.com', whatsapp: '' } }), 'Regra 3');
    expect(m.texto).toContain('Cliente: Ana Souza, ana@ex.com');
  });

  it('o nome com quebra de linha vira uma linha só no assunto (nada de cabeçalho a mais no e-mail)', () => {
    const m = mensagemDoPedidoNovo(pedido({ dados: { nomeCompleto: 'Ana\r\nBcc: x@y.com', email: 'ana@ex.com', whatsapp: '' } }), 'Regra 3');
    expect(m.assunto).toBe('Novo pedido #5400 de Ana Bcc: x@y.com');
    expect(m.assunto).not.toMatch(/[\r\n]/);
    expect(m.texto).toContain('Cliente: Ana Bcc: x@y.com, ana@ex.com');
  });

  it('sem o nome do cliente, o assunto fica só com o número', () => {
    const m = mensagemDoPedidoNovo(pedido({ dados: { nomeCompleto: ' \n ', email: 'ana@ex.com', whatsapp: '' } }), 'Regra 3');
    expect(m.assunto).toBe('Novo pedido #5400');
  });
});

/**
 * PENDENTE (decisão da dona de 13/10/2026): as notificações por e-mail ficam para depois. Tudo o que foi construído
 * (os textos, a fila, a interface do enviador e as telas) continua aqui, DORMINDO, atrás de uma chave só:
 * `NOTIFICACOES_POR_EMAIL_LIGADAS`, logo abaixo. Com ela em `false`, nenhuma tela mostra "Notificações Por E-mail", a
 * página `/adm/configuracoes/notificacoes` não existe e o sistema NÃO guarda aviso nenhum quando um pedido muda de
 * situação (a chave `encomendas:notificacoes` nem é escrita).
 *
 * O que é preciso para ligar:
 *  1. Escolher o provedor de envio (por exemplo Resend, Brevo, Amazon SES ou o SMTP de um e-mail do buffet).
 *  2. Ter a chave de API do provedor, guardada só no servidor (variáveis de ambiente; ver `server/enviador-de-email.ts`).
 *  3. Ter um endereço de remetente num domínio do buffet verificado no provedor (SPF e DKIM).
 *  4. A dona decidir se "pagamento confirmado" e "preparo iniciado" saem em UM e-mail só (como está escrito hoje, quando
 *     os dois acontecem na mesma gravação) ou em DOIS e-mails separados.
 *  5. Escrever o enviador de verdade em `server/enviador-de-email.ts` e trocar a chave abaixo para `true`.
 * Não há fila acumulada: como nada é guardado enquanto a chave está desligada, ao ligar só avisam as mudanças de
 * situação que acontecerem dali em diante (nenhum aviso atrasado sai sozinho).
 *
 * Os testes do que está dormindo ligam a chave dentro deles (`vi.mock` deste arquivo com a chave em `true`).
 */
/** A chave única das notificações por e-mail. `false`: nada é guardado e nada aparece nas telas. */
export const NOTIFICACOES_POR_EMAIL_LIGADAS: boolean = true;

/**
 * Notificações por e-mail ao cliente (etapa 2). Por decisão da dona, tudo fica PRONTO mas NADA É ENVIADO: quando um
 * pedido muda para uma das situações abaixo, o sistema escreve a mensagem e a guarda numa fila ("caixa de saída"), como
 * `pendente`. O envio de verdade só começa quando um serviço de e-mail for configurado (ver `EnviadorDeEmail`).
 *
 * Os avisos, só com situações que existem em `pedidos.ts`:
 *  - pagamento confirmado  (situação do pagamento vira "Confirmado")
 *  - preparo iniciado      (situação da entrega vira "Em preparação")
 *  - em transporte         (situação da entrega vira "Em transporte")
 *  - entregue              (situação da entrega vira "Entregue")
 * Pedido de RETIRADA tem as suas próprias palavras (decisão da dona): nunca "em transporte" nem "foi entregue".
 *  - pronto para retirada  (situação vira "Pronto"; só na retirada: na entrega, "Pronto" não avisa)
 *  - "Em transporte" não avisa na retirada
 *  - "Entregue" vira "Seu pedido foi retirado."
 * Pedido cancelado (decisão da dona de 13/10/2026): quando o administrador cancela, sai UM aviso "pedido cancelado",
 * só com a frase do cancelamento (sem o motivo, que é do buffet, e sem os dados do recebimento). Reabrir não avisa, e
 * cancelar de novo o mesmo pedido não repete o aviso (a regra de não repetir, abaixo). A lixeira não é um cancelamento.
 *
 * REGRA DE NÃO REPETIR: cada pedido tem NO MÁXIMO UM aviso de cada tipo, para sempre. Se a situação voltar atrás e
 * entrar de novo na mesma (errou e corrigiu, salvou duas vezes, mudou em lote de novo), nada novo é criado: é mais
 * seguro o cliente deixar de receber um segundo aviso igual do que receber dois.
 *
 * Confirmar o pagamento de um pedido "A preparar" já o leva para "Em preparação" na mesma gravação: nesse caso sai um
 * aviso só (o do pagamento, que diz que o preparo começou), e o de preparo iniciado fica dado por feito.
 */
import { formatarDataCurta } from './agenda';
import { formatarEndereco } from './contas';
import { emFrase } from './titulo';
import { formatarReais } from './dinheiro';
import { textoDoFrete } from './frete';
import { numeroDoPedido, rotuloDaQuantidade, type Pedido } from './pedidos';
import { rotuloDoHorario } from './recebimento';
import { rotuloDoHorarioDaRetirada, TEXTO_COMBINAR_O_HORARIO } from './retirada';

export const EVENTOS_DE_NOTIFICACAO = ['pagamento-confirmado', 'preparo-iniciado', 'pronto-para-retirada', 'em-transporte', 'entregue', 'cancelado'] as const;
export type EventoDeNotificacao = (typeof EVENTOS_DE_NOTIFICACAO)[number];

export const NOME_DO_EVENTO: Record<EventoDeNotificacao, string> = {
  'pagamento-confirmado': 'Pagamento confirmado',
  'preparo-iniciado': 'Preparo iniciado',
  'pronto-para-retirada': 'Pronto para retirada',
  'em-transporte': 'Em transporte',
  entregue: 'Entregue',
  cancelado: 'Pedido cancelado',
};

export const SITUACOES_DA_NOTIFICACAO = ['pendente', 'enviado', 'falhou'] as const;
export type SituacaoDaNotificacao = (typeof SITUACOES_DA_NOTIFICACAO)[number];
export const NOME_DA_SITUACAO: Record<SituacaoDaNotificacao, string> = { pendente: 'Pendente', enviado: 'Enviado', falhou: 'Falhou' };

export interface Notificacao {
  /** `pedidoId:evento`: o mesmo pedido e o mesmo aviso dão sempre o mesmo id. */
  id: string;
  pedidoId: string;
  /** O número que o cliente vê (5400). */
  numero: number;
  email: string;
  nome: string;
  evento: EventoDeNotificacao;
  /** Avisos que esta mensagem já deu junto (o pagamento confirmado que também começou o preparo). */
  tambem?: EventoDeNotificacao[];
  assunto: string;
  /** O corpo da mensagem, em texto simples. */
  texto: string;
  criadaEm: string;
  situacao: SituacaoDaNotificacao;
  /** Quantas vezes o envio foi tentado de verdade (com o serviço desligado, nenhuma). */
  tentativas: number;
  /** Por que ainda não foi (pendente) ou por que não deu certo (falhou). */
  motivo?: string;
  enviadaEm?: string;
}

/** O que o serviço de e-mail recebe para enviar. */
export interface MensagemDeEmail {
  para: string;
  nome: string;
  assunto: string;
  texto: string;
  /** Um botão com link no fim do e-mail (o "Abrir pedido" do e-mail de pedido novo ao administrador). */
  botao?: { rotulo: string; link: string };
}

export type ResultadoDoEnvio = { enviado: true } | { enviado: false; motivo: string };

/**
 * Quem envia o e-mail de verdade. Hoje só existe o `enviadorDesligado`. Para ligar o envio, escreve-se outra
 * implementação desta interface (com um provedor como Resend, Brevo, Amazon SES ou um SMTP) e ela é entregue a
 * `criarRepositoriosLocais(armazenamento, { enviador })` no servidor (ver `server/enviador-de-email.ts`).
 * O que o provedor precisa: a conta no provedor, a chave de API dele (guardada só no servidor, nunca nas telas) e um
 * endereço de remetente num domínio do buffet verificado no provedor (SPF e DKIM), para o e-mail não cair no spam.
 */
export interface EnviadorDeEmail {
  /** `false`: não há serviço configurado; nada é tentado e as notificações ficam pendentes com `motivo`. */
  readonly ligado: boolean;
  /** Por que não envia (quando desligado). */
  readonly motivo?: string;
  enviar(mensagem: MensagemDeEmail): Promise<ResultadoDoEnvio>;
}

export const MOTIVO_SEM_SERVICO = 'Serviço de e-mail não configurado';

/** O único enviador que existe hoje: não envia nada e nunca diz que enviou. */
export const enviadorDesligado: EnviadorDeEmail = {
  ligado: false,
  motivo: MOTIVO_SEM_SERVICO,
  enviar: async () => ({ enviado: false, motivo: MOTIVO_SEM_SERVICO }),
};

type Situacoes = Pick<Pedido, 'situacaoDoPagamento' | 'situacaoDaEntrega'> & { cancelamento?: Pedido['cancelamento'] };
/** O pedido depois da mudança: as situações e como ele é recebido (entrega ou retirada). */
type SituacoesComRecebimento = Situacoes & { entrega?: Pick<NonNullable<Pedido['entrega']>, 'tipo'> };

const NA_ENTREGA: Partial<Record<Pedido['situacaoDaEntrega'], EventoDeNotificacao>> = {
  'Em preparação': 'preparo-iniciado',
  'Em transporte': 'em-transporte',
  Entregue: 'entregue',
};
/** Na retirada: "Pronto" avisa que pode buscar, "Em transporte" não avisa e "Entregue" avisa (com outras palavras). */
const NA_RETIRADA: Partial<Record<Pedido['situacaoDaEntrega'], EventoDeNotificacao>> = {
  'Em preparação': 'preparo-iniciado',
  Pronto: 'pronto-para-retirada',
  Entregue: 'entregue',
};
const ehRetirada = (p: { entrega?: { tipo?: string } }) => p.entrega?.tipo === 'retirada';

/**
 * Os avisos que uma mudança de situação pede: só quando a situação MUDOU para uma das que avisam (gravar de novo o
 * mesmo pedido não pede nada). Quando o pagamento confirmado leva junto o pedido para "Em preparação", volta só o aviso
 * do pagamento, com `tambem: ['preparo-iniciado']`.
 */
export function eventosDaMudanca(antes: Situacoes, depois: SituacoesComRecebimento): { evento: EventoDeNotificacao; tambem?: EventoDeNotificacao[] }[] {
  // cancelou agora: só o aviso do cancelamento; cancelado, o pedido não avisa mais nada (nem ao ser reaberto)
  if (depois.cancelamento) return antes.cancelamento ? [] : [{ evento: 'cancelado' }];
  const pagou = antes.situacaoDoPagamento !== 'Confirmado' && depois.situacaoDoPagamento === 'Confirmado';
  const tabela = ehRetirada(depois) ? NA_RETIRADA : NA_ENTREGA;
  const daEntrega = antes.situacaoDaEntrega !== depois.situacaoDaEntrega ? tabela[depois.situacaoDaEntrega] : undefined;
  if (pagou && daEntrega === 'preparo-iniciado') return [{ evento: 'pagamento-confirmado', tambem: ['preparo-iniciado'] }];
  return [...(pagou ? [{ evento: 'pagamento-confirmado' as const }] : []), ...(daEntrega ? [{ evento: daEntrega }] : [])];
}

/** O que a mensagem pode trazer além do pedido: o que está em Configurações na hora do aviso. */
export interface ContextoDaMensagem {
  /** Endereço de retirada de Configurações (pedidos novos já guardam a cópia do endereço da hora do pedido). */
  enderecoRetirada?: string;
}

const ASSUNTO: Record<EventoDeNotificacao, string> = {
  'pagamento-confirmado': 'pagamento confirmado',
  'preparo-iniciado': 'em preparação',
  'pronto-para-retirada': 'pronto para retirada',
  'em-transporte': 'em transporte',
  entregue: 'entregue',
  cancelado: 'cancelado',
};

/** A frase que conta o que mudou. Na retirada, "entregue" é "retirado". */
function atualizacao(numero: string, evento: EventoDeNotificacao, tambem: readonly EventoDeNotificacao[], retirada: boolean): string {
  if (evento === 'pagamento-confirmado')
    // padrão-dos-textos: manter (é uma frase nova, depois do ponto)
    return `O pagamento do seu pedido ${numero} foi confirmado.${tambem.includes('preparo-iniciado') ? ' O pedido entrou em preparação.' : ''}`;
  if (evento === 'preparo-iniciado') return `Seu pedido ${numero} entrou em preparação.`;
  if (evento === 'pronto-para-retirada') return `Seu pedido ${numero} está pronto para retirada.`;
  if (evento === 'em-transporte') return `Seu pedido ${numero} está em transporte.`;
  if (evento === 'cancelado') return `Seu pedido ${numero} foi cancelado.`;
  return retirada ? `Seu pedido ${numero} foi retirado.` : `Seu pedido ${numero} foi entregue.`;
}

/**
 * Onde e como o pedido é recebido, com o que o próprio cliente informou: entrega (endereço) ou retirada (endereço do
 * buffet), a data e o horário de pedidos antigos, a preferência de horário (sempre escrita como preferência, nunca como
 * horário confirmado) e quem recebe. Nenhum valor em dinheiro.
 */
function linhasDoRecebimento(p: Pedido, contexto: ContextoDaMensagem): string[] {
  const linhas: string[] = [];
  if (p.entrega?.tipo === 'retirada') {
    const endereco = (p.entrega.enderecoRetirada ?? contexto.enderecoRetirada ?? '').trim();
    linhas.push(endereco ? `Retirada em:\n${endereco}` : 'Forma de recebimento: retirada.');
  } else if (p.endereco) {
    linhas.push(linhaDaEntrega(p.endereco));
  }
  const data = [p.entrega?.data && formatarDataCurta(p.entrega.data), p.entrega?.horario].filter(Boolean).join(', ');
  if (data) linhas.push(`Data: ${data}`);
  if (p.horarioParaReceber) linhas.push(linhaDaPreferencia(p.horarioParaReceber));
  if (p.responsavelPeloRecebimento?.nome) linhas.push(`Quem recebe: ${p.responsavelPeloRecebimento.nome}`);
  return linhas;
}

/** "Entrega em:" com o endereço e o ponto de referência. */
function linhaDaEntrega(endereco: NonNullable<Pedido['endereco']>): string {
  const referencia = endereco.referencia?.trim();
  return `Entrega em:\n${formatarEndereco(endereco)}${referencia ? `\nPonto de referência: ${referencia}` : ''}`;
}

/** A preferência de horário, sempre escrita como preferência (nunca como horário confirmado). */
const linhaDaPreferencia = (h: NonNullable<Pedido['horarioParaReceber']>) => `Preferência de horário informada: ${rotuloDoHorario(h)}`;

/**
 * Uma linha por item, "{quantidade} x {produto}". Item por unidades: "2 x Torta"; por pessoas, "20 pessoas x ...". Item
 * por peso (26/11/2026): "2 × 1 kg de Costela".
 */
const linhasDosItens = (p: Pedido): string[] =>
  p.itens.map((i) =>
    i.pesoEscolhido
      ? `${rotuloDaQuantidade(i)} de ${emFrase(i.nome)}` // TEXTO NOVO
      : `${i.modo === 'pessoas' ? rotuloDaQuantidade(i) : i.quantidade} x ${emFrase(i.nome)}`,
  );

/**
 * Os valores depois dos itens, para a conta fechar: o desconto do cupom (quando houve, com o valor negativo, como nas
 * telas), o frete (na retirada, "Sem frete (retirada)"; sem cálculo, "A combinar") e o total (04/11/2026).
 */
const linhasDosValores = (p: Pedido): string[] => [
  ...(p.cupom ? [`Desconto (${p.cupom.codigo}): ${formatarReais(-p.cupom.desconto)}`] : []),
  `Frete: ${textoDoFrete(p.frete, ehRetirada(p), formatarReais)}`,
  `Total: ${formatarReais(p.total)}`,
];

/**
 * O bloco "Seu pedido:" (pedido da dona de 04/11/2026): uma linha por item, "{quantidade} x {produto}", o desconto, o
 * frete e o total, com a quantidade na palavra que a tela do cliente já usa.
 */
function linhasDoPedido(p: Pedido): string {
  return ['Seu pedido:', ...linhasDosItens(p), ...linhasDosValores(p)].join('\n');
}

/** O assunto e o corpo do e-mail de um aviso. Depois de entregue, os dados do recebimento não entram mais. */
export function mensagemDoEvento(
  p: Pedido,
  evento: EventoDeNotificacao,
  contexto: ContextoDaMensagem = {},
  tambem: readonly EventoDeNotificacao[] = [],
): { assunto: string; texto: string } {
  const numero = numeroDoPedido(p.numero);
  const nome = p.dados?.nomeCompleto?.trim();
  const retirada = ehRetirada(p);
  const blocos = [nome ? `Olá, ${nome}.` : 'Olá.', atualizacao(numero, evento, tambem, retirada), linhasDoPedido(p), ...(evento === 'entregue' || evento === 'cancelado' ? [] : linhasDoRecebimento(p, contexto))];
  return { assunto: `Pedido ${numero}: ${evento === 'entregue' && retirada ? 'retirado' : ASSUNTO[evento]}`, texto: blocos.join('\n\n') };
}

/**
 * O e-mail de pedido novo ao administrador (evento `pedido-novo`, pedido da dona de 04/11/2026): vai SÓ para os
 * administradores do buffet (nunca para o cliente) e não entra na fila dos avisos ao cliente. O resumo completo: o
 * número, o cliente e o contato, os itens, o total e como o pedido é recebido. Na retirada, "Retirada em" com o dia e o
 * horário escolhidos (sem horário, a combinar). Na entrega o pedido não guarda data (só a preferência de horário): vai o
 * endereço com a preferência, com as mesmas palavras do aviso ao cliente. O botão "Abrir pedido" é posto pelo enviador.
 */
export function mensagemDoPedidoNovo(p: Pedido, nomeDoBuffet: string): { assunto: string; texto: string } {
  const numero = numeroDoPedido(p.numero);
  // o nome é texto livre: numa linha só (uma quebra de linha no assunto faz o Resend recusar o e-mail) e com limite
  const nome = (p.dados?.nomeCompleto ?? '').replace(/\s+/g, ' ').trim().slice(0, 100).trim();
  const cliente = [nome, p.dados?.whatsapp?.trim(), p.dados?.email?.trim()].filter(Boolean).join(', ');
  let recebimento: string[];
  if (ehRetirada(p)) recebimento = p.horarioDaRetirada ? [`Retirada em ${rotuloDoHorarioDaRetirada(p.horarioDaRetirada)}`] : ['Forma de recebimento: retirada.', TEXTO_COMBINAR_O_HORARIO];
  else recebimento = [...(p.endereco ? [linhaDaEntrega(p.endereco)] : []), ...(p.horarioParaReceber ? [linhaDaPreferencia(p.horarioParaReceber)] : [])];
  const blocos = [
    `Um novo pedido foi recebido na loja ${nomeDoBuffet}.`,
    `Pedido ${numero}`,
    `Cliente: ${cliente}`,
    ['Itens:', ...linhasDosItens(p)].join('\n'),
    linhasDosValores(p).join('\n'),
    ...(recebimento.length ? [recebimento.join('\n')] : []),
  ];
  return { assunto: nome ? `Novo pedido ${numero} de ${nome}` : `Novo pedido ${numero}`, texto: blocos.join('\n\n') };
}

export const idDaNotificacao = (pedidoId: string, evento: EventoDeNotificacao) => `${pedidoId}:${evento}`;

/** Este pedido já tem este aviso (como aviso próprio ou dado junto com outro)? */
export function jaAvisado(lista: readonly Notificacao[], pedidoId: string, evento: EventoDeNotificacao): boolean {
  return lista.some((n) => n.pedidoId === pedidoId && (n.evento === evento || !!n.tambem?.includes(evento)));
}

/**
 * Acrescenta à fila os avisos que a mudança `antes` → `depois` pede e que o pedido ainda não tem. Devolve a fila nova e
 * só as notificações criadas agora. Todas nascem `pendente`, sem tentativa; com o serviço desligado, já com o motivo.
 */
export function registrarNotificacoes(
  lista: readonly Notificacao[],
  antes: Situacoes,
  depois: Pedido,
  opcoes: { agora: string; contexto?: ContextoDaMensagem; motivo?: string },
): { lista: Notificacao[]; novas: Notificacao[] } {
  const novas: Notificacao[] = [];
  for (const { evento, tambem } of eventosDaMudanca(antes, depois)) {
    if (jaAvisado([...lista, ...novas], depois.id, evento)) continue;
    // o que este pedido já avisou antes não é dito de novo dentro desta mensagem
    const juntos = (tambem ?? []).filter((e) => !jaAvisado(lista, depois.id, e));
    novas.push({
      id: idDaNotificacao(depois.id, evento),
      pedidoId: depois.id,
      numero: depois.numero,
      email: depois.dados?.email?.trim() ?? '',
      nome: depois.dados?.nomeCompleto?.trim() ?? '',
      evento,
      ...(juntos.length > 0 && { tambem: juntos }),
      ...mensagemDoEvento(depois, evento, opcoes.contexto, juntos),
      criadaEm: opcoes.agora,
      situacao: 'pendente',
      tentativas: 0,
      ...(opcoes.motivo && { motivo: opcoes.motivo }),
    });
  }
  return { lista: novas.length ? [...lista, ...novas] : (lista as Notificacao[]), novas };
}

/**
 * Tenta enviar uma notificação e devolve como ela fica. Com o serviço desligado nada é tentado: continua `pendente`,
 * com o motivo, e as tentativas não mudam. Só vira `enviado` quando o serviço confirma; qualquer outra resposta (ou
 * erro) vira `falhou`, com o motivo. O que já foi enviado nunca é enviado de novo.
 */
export async function tentarEnviar(n: Notificacao, enviador: EnviadorDeEmail, agora: string): Promise<Notificacao> {
  if (n.situacao === 'enviado') return n;
  if (!enviador.ligado) return { ...n, situacao: 'pendente', motivo: enviador.motivo ?? MOTIVO_SEM_SERVICO };
  let resultado: ResultadoDoEnvio;
  try {
    resultado = await enviador.enviar({ para: n.email, nome: n.nome, assunto: n.assunto, texto: n.texto });
  } catch (erro) {
    resultado = { enviado: false, motivo: erro instanceof Error ? erro.message : String(erro) };
  }
  const { motivo: _motivo, ...semMotivo } = n;
  const tentativas = n.tentativas + 1;
  if (resultado.enviado === true) return { ...semMotivo, situacao: 'enviado', tentativas, enviadaEm: agora };
  return { ...semMotivo, situacao: 'falhou', tentativas, motivo: resultado.motivo };
}

/** A mais nova primeiro. */
export function maisNovaPrimeiro(lista: readonly Notificacao[]): Notificacao[] {
  return [...lista].reverse();
}

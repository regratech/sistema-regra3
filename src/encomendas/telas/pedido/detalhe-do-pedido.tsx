import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Ban, Bike, Car, Loader2, Printer, RotateCcw, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { ErroDasEncomendas } from '@/encomendas/dados/api';
import { abrirComprovante } from '@/encomendas/dados/comprovante';
import { chamarRepositorio, chavesDasEncomendas, usePapelNasEncomendas } from '@/encomendas/dados/repositorio';
import { rotuloDaEntrega } from '@/encomendas/dominio/agenda';
import { perguntaVeiculo, rotuloDaAtribuicao } from '@/encomendas/dominio/atribuicao';
import { linkDeContatoComCliente } from '@/encomendas/dominio/aviso-ao-cliente';
import { formatarReais } from '@/encomendas/dominio/dinheiro';
import { textoDoFrete } from '@/encomendas/dominio/frete';
import { NOTIFICACOES_POR_EMAIL_LIGADAS } from '@/encomendas/dominio/notificacoes';
import { nomeDaForma } from '@/encomendas/dominio/pagamentos';
import {
  MENSAGEM_AGUARDANDO_CONFIRMACAO,
  SITUACOES_DA_ENTREGA,
  SITUACOES_DO_PAGAMENTO,
  comPagamento,
  ehRetirada,
  numeroDoPedido,
  podeMudarEntrega,
  rotuloDaQuantidade,
  type Pedido,
  type SituacaoDaEntrega,
  type SituacaoDoPagamento,
} from '@/encomendas/dominio/pedidos';
import { emFrase } from '@/encomendas/dominio/titulo';
import { comVeiculo } from '@/encomendas/dominio/veiculos';
import { cn } from '@/lib/utils';
import { Alerta } from '../pedidos/alerta';
import { dataCurta } from '../pedidos/formato';
import { motivoDaFalha } from '../pedidos/regras';
import { SeloDeCancelado, SeloDeSituacao, SeloDeTeste } from '../pedidos/selos';
import { textoDaSituacaoDaEntrega } from '../pedidos/selos-texto';
import { useLixeira } from '../pedidos/usar-lixeira';
import { AtribuirEntrega } from './atribuir-entrega';
import { BotaoDoWhatsApp } from './botao-do-whatsapp';
import { CancelarPedido } from './cancelar-pedido';
import { MENSAGEM_NAO_REABRIU, useConfiguracao, useEntregadores, usePedido, useReabrirPedido, useVeiculos } from './dados';
import { EscolherVeiculo } from './escolher-veiculo';
import { CARTAO, SOBRETITULO } from './estilos';
import { NotificacoesDoPedido } from './notificacoes-do-pedido';
import { LinhasDoEndereco, RecebimentoDoPedido } from './recebimento-do-pedido';
import { SeletorDeSituacao } from './seletor-de-situacao';
import { nomeDoVeiculo } from './veiculo-do-pedido';
import { Voltar } from './voltar';

type Campo = 'situacaoDoPagamento' | 'situacaoDaEntrega';

const LISTA_DE_PEDIDOS = '/encomendas/pedidos';
const NAO_CARREGOU = 'Não foi possível carregar o pedido.'; // TEXTO NOVO
const LINHA_DO_CARTAO = 'flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border/70 bg-muted/40 px-3.5 py-2.5 text-sm';

const dataEHora = (iso: string) => new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' }).format(new Date(iso));

/**
 * `/encomendas/pedidos/:id`: o pedido completo. A administração troca à mão as situações do pagamento e da entrega,
 * escolhe quem leva e o veículo, cancela, reabre e exclui; o papel de leitura vê tudo, sem nenhum controle que grava.
 */
export function DetalheDoPedido() {
  const { id = '' } = useParams();
  const consultas = useQueryClient();
  const papel = usePapelNasEncomendas();
  // sem o papel (ainda chegando) ou de leitura: nada que grava
  const podeMexer = papel === 'adm';
  const pedido = usePedido(id);
  const [salvo, setSalvo] = useState<Campo | null>(null);
  const lixeira = useLixeira();
  const configuracao = useConfiguracao();
  const navegar = useNavigate();
  const veiculos = useVeiculos();
  const entregadores = useEntregadores();
  // Janela "Quem leva a entrega?" (modalidade da entrega).
  const [atribuindo, setAtribuindo] = useState(false);
  // Janela "Qual veículo leva?": ao ir para "Em transporte" ou ao trocar o veículo.
  const [escolhendo, setEscolhendo] = useState<'transporte' | 'trocar' | null>(null);
  // Janela "Cancelar o pedido?", com o motivo (opcional).
  const [cancelando, setCancelando] = useState(false);
  const reabrir = useReabrirPedido(id);

  useEffect(() => {
    if (!salvo) return;
    const t = setTimeout(() => setSalvo(null), 2000);
    return () => clearTimeout(t);
  }, [salvo]);

  /** Relê o pedido guardado e muda só uma situação e/ou o veículo (`null` tira o veículo). */
  const trocar = useMutation({
    mutationFn: async ({ campo, valor, veiculoId }: { campo?: Campo; valor?: string; veiculoId?: string | null }) => {
      // o pedido da lista ou da tela pode estar velho: a base da gravação é o que o servidor tem agora
      const atual = await chamarRepositorio<Pedido | undefined>('pedidos', 'obter', id);
      if (!atual) throw new ErroDasEncomendas('Pedido não encontrado.', 404);
      // Confirmar o pagamento de um pedido ainda "A preparar" já o leva para "Em preparação" (na mesma gravação).
      const comCampo =
        campo === 'situacaoDoPagamento' ? comPagamento(atual, valor as SituacaoDoPagamento) : campo ? ({ ...atual, [campo]: valor } as Pedido) : atual;
      const novo = comVeiculo(comCampo, veiculoId);
      await chamarRepositorio<void>('pedidos', 'salvar', novo);
      return { novo, campo };
    },
    onSuccess: ({ novo, campo }) => {
      consultas.setQueryData(chavesDasEncomendas.pedido(id), novo);
      void consultas.invalidateQueries({ queryKey: ['encomendas'], predicate: (q) => q.queryKey[1] !== 'entrada' });
      // a troca só do veículo também mostra o "Salvo" da entrega
      setSalvo(campo ?? 'situacaoDaEntrega');
    },
  });

  function mudarEntrega(valor: string) {
    // quem vai com entregador particular ou por aplicativo não usa veículo do buffet: não pergunta; a retirada também não
    if (valor === 'Em transporte' && pedido.data && !ehRetirada(pedido.data) && perguntaVeiculo(pedido.data.atribuicao)) return setEscolhendo('transporte');
    trocar.mutate({ campo: 'situacaoDaEntrega', valor });
  }

  if (pedido.isLoading) return <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" aria-label="Carregando" />;
  // 403/404: o pedido não é desta loja ou não existe
  if (pedido.isError) return <Alerta>{pedido.error instanceof ErroDasEncomendas && [403, 404].includes(pedido.error.status) ? 'Pedido não encontrado.' : NAO_CARREGOU}</Alerta>;
  const p = pedido.data;
  if (!p) return <Alerta>Pedido não encontrado.</Alerta>;

  const link = linkDeContatoComCliente(p.dados.whatsapp);
  const e = p.endereco;
  const comprovante = p.comprovante;
  const naLixeira = !!p.excluidoEm; // na lixeira o pedido é só para ler
  const cancelamento = p.cancelamento;
  // cancelado, o pedido não muda de situação nem de quem leva, até ser reaberto
  const travado = naLixeira || !!cancelamento;
  // Antes do pagamento confirmado o pedido não sai de "A preparar".
  const aguardandoPagamento = !podeMudarEntrega(p, 'Em preparação');
  // a retirada (o cliente busca no buffet): sem quem leva e sem veículo; "Em transporte" aparece como "Pronto para retirada"
  const retirada = ehRetirada(p);
  // Pedidos novos guardam a cópia do endereço de retirada; os antigos usam o de Configurações.
  const enderecoRetirada = (p.entrega?.enderecoRetirada ?? configuracao.data?.enderecoRetirada ?? '').trim();
  const quemLeva = rotuloDaAtribuicao(p, veiculos.data, entregadores.data) ?? 'Sem atribuição';
  const mostraVeiculo = !retirada && perguntaVeiculo(p.atribuicao) && (p.situacaoDaEntrega === 'Em transporte' || !!p.veiculoId);
  const falhaDaLixeira = lixeira.excluir.error ?? lixeira.restaurar.error;

  return (
    <div className="grid max-w-xl gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <Voltar destino={LISTA_DE_PEDIDOS} />
        {naLixeira ? (
          <Button variant="outline" size="sm" className="ml-auto" disabled>
            <Printer aria-hidden />
            Imprimir comanda
          </Button>
        ) : (
          <Button asChild variant="outline" size="sm" className="ml-auto">
            <Link to={`${LISTA_DE_PEDIDOS}/${p.id}/comanda`}>
              <Printer aria-hidden />
              Imprimir comanda
            </Link>
          </Button>
        )}
        {podeMexer && !naLixeira && cancelamento && (
          <Button variant="outline" size="sm" disabled={reabrir.isPending} onClick={() => reabrir.mutate()}>
            <RotateCcw aria-hidden />
            Reabrir pedido
          </Button>
        )}
        {podeMexer && !naLixeira && !cancelamento && p.situacaoDaEntrega !== 'Entregue' && (
          <Button variant="ghost" size="sm" onClick={() => setCancelando(true)}>
            <Ban aria-hidden />
            Cancelar pedido
          </Button>
        )}
        {podeMexer &&
          (naLixeira ? (
            <Button variant="outline" size="sm" disabled={lixeira.restaurar.isPending} onClick={() => lixeira.restaurar.mutate(p)}>
              <RotateCcw aria-hidden />
              Restaurar
            </Button>
          ) : (
            <Button
              variant="ghost"
              size="sm"
              disabled={lixeira.excluir.isPending}
              onClick={() => lixeira.excluir.mutate(p, { onSuccess: () => navegar(LISTA_DE_PEDIDOS) })}
            >
              <Trash2 aria-hidden />
              Excluir
            </Button>
          ))}
      </div>
      {p.excluidoEm && (
        <Alerta className="mb-0 border-border bg-muted text-foreground">
          Pedido na lixeira desde <span className="tabular-nums">{dataCurta(p.excluidoEm)}</span>.{podeMexer && ' Restaure para mexer nele.'}
        </Alerta>
      )}
      {cancelamento && (
        <Alerta className="mb-0">
          Pedido cancelado em <span className="tabular-nums">{dataEHora(cancelamento.em)}</span>
          {cancelamento.por ? <> por {cancelamento.por}</> : null}.{cancelamento.motivo ? <> Motivo: {cancelamento.motivo}.</> : null}
          {podeMexer && !naLixeira && ' Reabra para mexer nele.'}
        </Alerta>
      )}
      {falhaDaLixeira && <Alerta className="mb-0">{motivoDaFalha(falhaDaLixeira)}</Alerta>}
      {reabrir.isError && <Alerta className="mb-0">{motivoDaFalha(reabrir.error, MENSAGEM_NAO_REABRIU)}</Alerta>}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-2xl font-semibold leading-tight">
        <span>
          <span className="tabular-nums">{numeroDoPedido(p.numero)}</span> · <span className="text-[18px] font-medium tabular-nums text-muted-foreground">{dataEHora(p.criadoEm)}</span>
        </span>
        {cancelamento && <SeloDeCancelado />}
        {p.teste && <SeloDeTeste />}
      </div>

      <section className={cn(CARTAO, 'grid gap-4 p-5 sm:grid-cols-2')}>
        <div className="grid gap-1 text-sm">
          <h2 className={SOBRETITULO}>Cliente</h2>
          <p className="font-semibold">{p.dados.nomeCompleto}</p>
          <p className="text-muted-foreground">{p.dados.email}</p>
          {/* o número fica como texto: o link da conversa é só o "Entrar em contato" */}
          <p className="tabular-nums text-muted-foreground">{p.dados.whatsapp}</p>
          {link && !naLixeira && (
            <BotaoDoWhatsApp link={link} tamanho="sm" className="mt-1 w-fit">
              Entrar em contato
            </BotaoDoWhatsApp>
          )}
        </div>
        <div className="grid gap-1 text-sm">
          <h2 className={SOBRETITULO}>Entrega</h2>
          {p.entrega && <p className="font-semibold tabular-nums">{emFrase(rotuloDaEntrega(p.entrega))}</p>}
          {p.entrega?.tipo === 'retirada' ? enderecoRetirada && <p className="whitespace-pre-line text-muted-foreground">{enderecoRetirada}</p> : e && <LinhasDoEndereco endereco={e} />}
        </div>
        {/* preferência de horário (não é horário confirmado) e quem recebe; pedidos antigos não têm */}
        <RecebimentoDoPedido pedido={p} className="sm:col-span-2 sm:grid-cols-2" />
        {/* a observação que o cliente escreveu no pagamento (10/11/2026); sem ela, nada aparece */}
        {p.observacoes && (
          <div className="grid gap-1 text-sm sm:col-span-2">
            <h2 className={SOBRETITULO}>Observação</h2>
            <p className="whitespace-pre-line break-words">{p.observacoes}</p>
          </div>
        )}
      </section>

      <section className={cn(CARTAO, 'grid gap-4 p-5')}>
        <ul className="grid gap-3 text-sm">
          {p.itens.map((item) => (
            <li key={`${item.produtoId}:${item.modo}:${item.pesoEscolhido ?? ''}`} className="flex items-baseline justify-between gap-4">
              <span className="min-w-0">
                <span className="block font-semibold">{emFrase(item.nome)}</span>
                <span className="text-muted-foreground">{emFrase(rotuloDaQuantidade(item))}</span>
              </span>
              <span className="font-semibold tabular-nums">{formatarReais(item.valor)}</span>
            </li>
          ))}
        </ul>
        <div className="grid gap-1 border-t border-border/80 pt-3 text-sm">
          <p className="flex items-baseline justify-between gap-4">
            <span className="text-muted-foreground">Subtotal</span>
            <span className="tabular-nums">{formatarReais(p.subtotal)}</span>
          </p>
          {/* o cupom de desconto (04/11/2026): o desconto da hora do pedido, só nos produtos */}
          {p.cupom && (
            <p className="flex items-baseline justify-between gap-4">
              <span className="text-muted-foreground">Desconto ({p.cupom.codigo})</span>
              <span className="tabular-nums">{formatarReais(-p.cupom.desconto)}</span>
            </p>
          )}
          {/* o frete guardado na hora do pedido (nunca recalculado); pedido de antes do frete: "A combinar" */}
          <p className="flex items-baseline justify-between gap-4">
            <span className="text-muted-foreground">Frete</span>
            <span className="tabular-nums">{textoDoFrete(p.frete, p.entrega?.tipo === 'retirada', formatarReais)}</span>
          </p>
          {/* o frete próprio (valor fixo, 04/11/2026) não tem regra: só o valor */}
          {p.frete?.situacao === 'calculado' && p.frete.regra && (
            <p className="text-[12px] tabular-nums text-muted-foreground">
              Calculado em {new Date(p.frete.calculadoEm).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}: {formatarReais(p.frete.regra.taxaDeSaida)} até{' '}
              {p.frete.regra.kmIncluidos} km e {formatarReais(p.frete.regra.valorPorKm)} por km a mais{p.frete.regra.veiculo === 'carro' ? `, carro × ${String(p.frete.regra.multiplicadorDoCarro).replace('.', ',')}` : ', moto'}.
            </p>
          )}
        </div>
        <p className="flex items-baseline justify-between gap-4 border-t border-border/80 pt-3">
          <span className="font-semibold">Total</span>
          <span className="text-lg font-semibold tabular-nums">{formatarReais(p.total)}</span>
        </p>
      </section>

      <section className={cn(CARTAO, 'grid gap-3 p-5 text-sm')}>
        <div>
          <h2 className={SOBRETITULO}>Forma de pagamento</h2>
          <p className="mt-1 font-semibold">{emFrase(nomeDaForma(p.formaDePagamento))}</p>
        </div>
        <div>
          <h2 className={SOBRETITULO}>Comprovante</h2>
          {comprovante ? (
            <div className="mt-1 flex flex-wrap items-center justify-between gap-3">
              <p>
                <span className="block font-semibold">{comprovante.nomeDoArquivo}</span>
                <span className="tabular-nums text-muted-foreground">{dataEHora(comprovante.enviadoEm)}</span>
              </p>
              <Button type="button" variant="outline" size="sm" onClick={() => void abrirComprovante(p.id)}>
                Ver comprovante
              </Button>
            </div>
          ) : (
            <p className="mt-1 text-muted-foreground">Ainda não enviado</p>
          )}
        </div>
      </section>

      <section className={cn(CARTAO, 'grid gap-4 p-5')}>
        {podeMexer ? (
          <>
            <p className="text-[13px]">
              <span className="rounded-sm bg-accent px-1.5 py-0.5 text-[11px] font-semibold text-accent-foreground">Regra a conectar</span>
            </p>
            {/* REGRA PENDENTE: regras de aprovação do pagamento (hoje a troca é manual). */}
            <SeletorDeSituacao
              rotulo="Situação do pagamento"
              opcoes={SITUACOES_DO_PAGAMENTO}
              valor={p.situacaoDoPagamento}
              salvo={salvo === 'situacaoDoPagamento'}
              desativado={travado}
              aoMudar={(valor) => trocar.mutate({ campo: 'situacaoDoPagamento', valor })}
            />
            <SeletorDeSituacao
              rotulo="Situação da entrega"
              opcoes={SITUACOES_DA_ENTREGA}
              valor={p.situacaoDaEntrega}
              salvo={salvo === 'situacaoDaEntrega'}
              desativado={travado || aguardandoPagamento}
              aoMudar={mudarEntrega}
              nome={(o) => textoDaSituacaoDaEntrega(o as SituacaoDaEntrega, retirada)}
            />
            {aguardandoPagamento && <p className="-mt-2 text-[13px] text-muted-foreground">{emFrase(MENSAGEM_AGUARDANDO_CONFIRMACAO)}</p>}
          </>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="grid justify-items-start gap-1.5">
              <h2 className={SOBRETITULO}>Situação do pagamento</h2>
              <SeloDeSituacao situacao={p.situacaoDoPagamento} tipo="pagamento" />
            </div>
            <div className="grid justify-items-start gap-1.5">
              <h2 className={SOBRETITULO}>Situação da entrega</h2>
              <SeloDeSituacao situacao={p.situacaoDaEntrega} tipo="entrega" retirada={retirada} />
            </div>
          </div>
        )}
        {!retirada && (
          <div className={LINHA_DO_CARTAO}>
            <p className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5">
              <Bike className="h-4 w-4 shrink-0 text-primary" aria-hidden />
              <span className={SOBRETITULO}>Quem leva</span>
              <span className="min-w-0 break-words font-semibold tabular-nums">{quemLeva}</span>
            </p>
            {podeMexer && (
              <Button variant="ghost" size="sm" disabled={travado} onClick={() => setAtribuindo(true)}>
                Atribuir entrega
              </Button>
            )}
          </div>
        )}
        {p.situacaoDaEntrega === 'Pronto' && p.prontoPelaProducao && (
          <p className="-mt-2 text-[13px] text-muted-foreground">
            Pronto em <span className="tabular-nums">{dataEHora(p.prontoPelaProducao.em)}</span> pela cozinha (comanda concluída).
          </p>
        )}
        {p.situacaoDaEntrega === 'Entregue' && p.entregaConfirmada && (
          <p className="-mt-2 text-[13px] text-muted-foreground">
            Entregue em <span className="tabular-nums">{dataEHora(p.entregaConfirmada.em)}</span> por {p.entregaConfirmada.porNome}.
          </p>
        )}
        {/* o veículo à parte só no pedido de antes; no Entregador Particular ele vem em "Quem Leva" */}
        {mostraVeiculo && (
          <div className={LINHA_DO_CARTAO}>
            <p className="flex min-w-0 items-center gap-2">
              <Car className="h-4 w-4 shrink-0 text-primary" aria-hidden />
              <span className={SOBRETITULO}>Veículo</span>
              <span className="truncate font-semibold tabular-nums">{nomeDoVeiculo(p.veiculoId, veiculos.data) ?? 'Sem veículo'}</span>
            </p>
            {podeMexer && (
              <Button variant="ghost" size="sm" disabled={travado} onClick={() => setEscolhendo('trocar')}>
                Trocar veículo
              </Button>
            )}
          </div>
        )}
        {trocar.isError && <Alerta className="mb-0">{motivoDaFalha(trocar.error)}</Alerta>}
      </section>
      {podeMexer && <AtribuirEntrega pedido={atribuindo ? p : null} aoFechar={() => setAtribuindo(false)} />}
      {podeMexer && <CancelarPedido pedido={p} aberta={cancelando} aoFechar={() => setCancelando(false)} />}
      {NOTIFICACOES_POR_EMAIL_LIGADAS && <NotificacoesDoPedido pedido={p} />}
      {podeMexer && (
        <EscolherVeiculo
          aberta={escolhendo !== null}
          atual={p.veiculoId}
          aoCancelar={() => setEscolhendo(null)}
          aoEscolher={(veiculoId) => {
            trocar.mutate(escolhendo === 'transporte' ? { campo: 'situacaoDaEntrega', valor: 'Em transporte', veiculoId } : { veiculoId });
            setEscolhendo(null);
          }}
        />
      )}
    </div>
  );
}

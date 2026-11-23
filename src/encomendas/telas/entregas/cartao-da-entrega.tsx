import { Bike, Car, ChevronLeft, ChevronRight, Store, Truck } from 'lucide-react';
import { Link } from 'react-router-dom';
import FiltroDropdown from '@/components/FiltroDropdown';
import { rotuloDaEntrega } from '@/encomendas/dominio/agenda';
import { atribuicaoLida, rotuloDaAtribuicao, usaVeiculo } from '@/encomendas/dominio/atribuicao';
import { formatarReais } from '@/encomendas/dominio/dinheiro';
import type { EntregadorNaTela } from '@/encomendas/dominio/entregadores';
import { ehRetirada, numeroDoPedido, SITUACOES_DA_ENTREGA, type Pedido, type SituacaoDaEntrega } from '@/encomendas/dominio/pedidos';
import { emFrase } from '@/encomendas/dominio/titulo';
import { rotuloDoVeiculo, veiculosDoTipo, type Veiculo } from '@/encomendas/dominio/veiculos';
import { cn } from '@/lib/utils';
import { RecebimentoDoPedido } from '../pedido/recebimento-do-pedido';
import { nomeDoVeiculo } from '../pedido/veiculo-do-pedido';
import { enderecoDoPedido } from '../pedidos/regras';
import { SeloDeSituacao, SeloDeTeste } from '../pedidos/selos';
import { textoDaSituacaoDaEntrega } from '../pedidos/selos-texto';

/**
 * O veículo da entrega, trocado direto no cartão em qualquer situação: os veículos cadastrados (no Entregador
 * Particular, só os do tipo escolhido, Moto ou Carro) e "Sem veículo" (apagado quando não há). Se o veículo do pedido
 * foi removido do cadastro, aparece "Veículo excluído".
 */
function SeletorDoVeiculo(props: { pedido: Pedido; veiculos: Veiculo[] | undefined; desativado: boolean; aoTrocar(veiculoId: string | null): void }) {
  const { pedido: p, desativado, aoTrocar } = props;
  const lida = atribuicaoLida(p.atribuicao);
  const veiculos = veiculosDoTipo(props.veiculos ?? [], lida?.modalidade === 'entregador' ? lida.tipoDeVeiculo : undefined);
  const carregado = !!props.veiculos;
  const atual = p.veiculoId ?? '';
  const naoAchado = !!atual && !veiculos.some((v) => v.id === atual);
  const removido = naoAchado && carregado;
  return (
    <div
      role="group"
      aria-label={`Veículo do pedido ${numeroDoPedido(p.numero)}`}
      draggable={false}
      onDragStart={(e) => e.preventDefault()}
      data-apagado={!atual || removido ? 'sim' : undefined}
      className={cn('min-w-0', (!atual || removido) && '[&_button]:text-muted-foreground')}
    >
      <FiltroDropdown
        manterEscolha
        disabled={desativado || !carregado}
        className="h-8 w-full text-[12px] tabular-nums"
        rotuloTodos="Sem veículo"
        valores={atual ? [atual] : []}
        onChange={(v) => {
          const novo = v[0] ?? '';
          if (novo !== atual) aoTrocar(novo || null);
        }}
        opcoes={[
          ...(naoAchado ? [{ value: atual, label: removido ? 'Veículo excluído' : '…' }] : []),
          ...veiculos.map((v) => ({ value: v.id, label: rotuloDoVeiculo(v) })),
        ]}
      />
    </div>
  );
}

/**
 * A etiqueta da modalidade no cartão (16/10/2026): "Retirada" (o cliente busca no buffet) ou "Entrega" (vai até o
 * cliente). Cores fixas do tema, que funcionam no claro e no escuro: a entrega na tinta da tela e a retirada no âmbar
 * de atenção, cada uma com o próprio ícone e o nome escrito (nunca só a cor).
 */
function EtiquetaDaModalidade({ retirada }: { retirada: boolean }) {
  const Icone = retirada ? Store : Truck;
  return (
    <span
      data-modalidade={retirada ? 'retirada' : 'entrega'}
      className={cn(
        'inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold leading-4',
        retirada ? 'bg-warning text-background' : 'bg-foreground text-background',
      )}
    >
      <Icone className="h-3 w-3" aria-hidden />
      {retirada ? 'Retirada' : 'Entrega'}
    </span>
  );
}

/** O nome da etapa para as setas do cartão: na retirada, "Em transporte" é "Pronto para retirada". */
const rotuloDaSeta = (acao: 'Voltar' | 'Avançar', situacao: SituacaoDaEntrega, retirada: boolean) =>
  `${acao} para ${textoDaSituacaoDaEntrega(situacao, retirada).toLocaleLowerCase('pt-BR')}`;

const BOTAO_SETA =
  'grid h-7 w-7 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-40';

/**
 * A linha "quem leva" do cartão: mostra a atribuição ("Entregador Particular · João · Moto") ou "Atribuir entrega", e um
 * toque abre a janela.
 */
function BotaoDaAtribuicao(props: { pedido: Pedido; veiculos: Veiculo[] | undefined; entregadores: EntregadorNaTela[] | undefined; desativado?: boolean; aoAbrir(): void }) {
  const { pedido: p, veiculos, entregadores, desativado, aoAbrir } = props;
  const rotulo = rotuloDaAtribuicao(p, veiculos, entregadores);
  return (
    <button
      type="button"
      draggable={false}
      disabled={desativado}
      aria-label={`Quem leva o pedido ${numeroDoPedido(p.numero)}`}
      title={rotulo ?? undefined}
      onClick={aoAbrir}
      className={cn(
        'flex h-8 w-full min-w-0 items-center gap-2 rounded-md border border-input bg-card px-2.5 text-left text-[12px] transition-colors hover:border-primary/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60',
        !rotulo && 'border-dashed text-muted-foreground',
      )}
    >
      <Bike className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
      <span className="min-w-0 flex-1 truncate">{rotulo ?? 'Atribuir entrega'}</span>
    </button>
  );
}

export function CartaoDaEntrega(props: {
  pedido: Pedido;
  indice: number;
  ocupado: boolean;
  /** Papel de administração: só ele arrasta, usa as setas, atribui e troca o veículo. */
  podeMexer: boolean;
  veiculos: Veiculo[] | undefined;
  entregadores: EntregadorNaTela[] | undefined;
  aoMover(s: SituacaoDaEntrega): void;
  aoTrocarVeiculo(veiculoId: string | null): void;
  aoAtribuir(): void;
  aoArrastar(id: string | null): void;
}) {
  const { pedido: p, indice, ocupado, podeMexer, veiculos, entregadores, aoMover, aoTrocarVeiculo, aoAtribuir, aoArrastar } = props;
  const anterior = SITUACOES_DA_ENTREGA[indice - 1];
  const proxima = SITUACOES_DA_ENTREGA[indice + 1];
  // a retirada (o cliente busca no buffet) não tem entregador nem veículo
  const retirada = ehRetirada(p);
  // quem só lê vê quem leva e o veículo como texto
  const quemLeva = rotuloDaAtribuicao(p, veiculos, entregadores) ?? nomeDoVeiculo(p.veiculoId, veiculos);
  return (
    <li
      draggable={podeMexer}
      onDragStart={(e) => {
        if (!podeMexer || ocupado) return e.preventDefault(); // um movimento está sendo salvo
        e.dataTransfer.setData('text/plain', p.id);
        e.dataTransfer.effectAllowed = 'move';
        aoArrastar(p.id);
      }}
      onDragEnd={() => aoArrastar(null)}
      // nunca mais largo que a coluna: a largura é a da coluna e o conteúdo encolhe por dentro
      className={cn('glass-strong grid w-full min-w-0 grid-cols-[minmax(0,1fr)] gap-2 rounded-xl p-3 text-sm shadow-sm', podeMexer && 'cursor-grab active:cursor-grabbing')}
    >
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <Link to={enderecoDoPedido(p.id)} className="shrink-0 font-semibold tabular-nums text-primary underline-offset-4 hover:underline">
          {numeroDoPedido(p.numero)}
        </Link>
        <EtiquetaDaModalidade retirada={retirada} />
        {p.teste && <SeloDeTeste />}
        <span className="ml-auto whitespace-nowrap text-[13px] font-semibold tabular-nums">{formatarReais(p.total)}</span>
      </div>
      <p className="truncate">{p.dados.nomeCompleto}</p>
      {p.entrega && <p className="-mt-1 truncate text-[12px] tabular-nums text-muted-foreground">{emFrase(rotuloDaEntrega(p.entrega))}</p>}
      {/* preferência de horário (não é horário confirmado) e quem recebe; pedidos antigos não têm */}
      <RecebimentoDoPedido pedido={p} compacto className="-mt-1" />
      {/* quem leva: entregador particular ou serviço de entrega (um toque abre a janela); na retirada, ninguém leva */}
      {!retirada && podeMexer && <BotaoDaAtribuicao pedido={p} veiculos={veiculos} entregadores={entregadores} desativado={ocupado} aoAbrir={aoAtribuir} />}
      {/* o veículo só vale sem atribuição (pedidos de antes) ou com o Entregador Particular; nunca na retirada */}
      {!retirada && podeMexer && usaVeiculo(p.atribuicao) && <SeletorDoVeiculo pedido={p} veiculos={veiculos} desativado={ocupado} aoTrocar={aoTrocarVeiculo} />}
      {!retirada && !podeMexer && quemLeva && (
        <p className="flex items-center gap-1.5 text-[12px] text-muted-foreground">
          <Car className="h-3.5 w-3.5 shrink-0" aria-hidden />
          <span className="truncate">{quemLeva}</span>
        </p>
      )}
      {/* se o selo e as setas não couberem lado a lado, as setas descem e ficam à direita */}
      <div className="flex flex-wrap items-center gap-1">
        <SeloDeSituacao situacao={p.situacaoDoPagamento} tipo="pagamento" compacto />
        {/* na coluna Em transporte, a retirada diz a etapa dela: Pronto para retirada */}
        {retirada && p.situacaoDaEntrega === 'Em transporte' && <SeloDeSituacao situacao={p.situacaoDaEntrega} tipo="entrega" retirada compacto />}
        {podeMexer && (
          <span className="ml-auto flex shrink-0">
            {anterior && (
              <button type="button" className={BOTAO_SETA} disabled={ocupado} aria-label={rotuloDaSeta('Voltar', anterior, retirada)} onClick={() => aoMover(anterior)}>
                <ChevronLeft className="h-4 w-4" aria-hidden />
              </button>
            )}
            {proxima && (
              <button type="button" className={BOTAO_SETA} disabled={ocupado} aria-label={rotuloDaSeta('Avançar', proxima, retirada)} onClick={() => aoMover(proxima)}>
                <ChevronRight className="h-4 w-4" aria-hidden />
              </button>
            )}
          </span>
        )}
      </div>
    </li>
  );
}

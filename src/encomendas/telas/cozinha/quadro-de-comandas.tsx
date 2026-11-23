import { CalendarClock, ChefHat, ChevronRight, Clock, Loader2 } from 'lucide-react';
import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { useComandas } from '@/encomendas/dados/consultas-da-producao';
import { usePapelNasEncomendas } from '@/encomendas/dados/repositorio';
import type { ComandaDaCozinha } from '@/encomendas/dominio/cozinha';
import { numeroDoPedido } from '@/encomendas/dominio/pedidos';
import { rotuloDoHorario } from '@/encomendas/dominio/recebimento';
import { emFrase } from '@/encomendas/dominio/titulo';
import { cn } from '@/lib/utils';
import { CARTAO } from '../pedido/estilos';
import { Alerta } from '../pedidos/alerta';
import { SeloDeTeste } from '../pedidos/selos';
import { ComandaAberta } from './comanda-aberta';
import { Selo } from './cozinha-comum';
import { progresso, quandoSaiDaComanda, situacaoDaComanda } from './cozinha-regras';
import { BotaoImprimirComanda } from './imprimir-comanda';

/**
 * O quadro das comandas da cozinha (pedido da dona de 14/10/2026). Cada pedido com pagamento confirmado chega inteiro,
 * como uma comanda: o número, o primeiro nome do cliente, quando sai e os produtos; nada de preço, custo ou pagamento.
 * Tocar abre a comanda, com o passo a passo de cada produto. A comanda aberta fica no endereço (`?pedido=`), para o
 * "Voltar" do aparelho voltar ao quadro. Quem só lê (papel `leitura`) vê tudo, sem os botões que gravam.
 */
export function QuadroDeComandas() {
  const papel = usePapelNasEncomendas();
  // sem o papel (ainda chegando) ou de leitura: nada que grava
  const podeMexer = papel === 'adm';
  // no ADM a tela não se atualiza sozinha (só a tela própria da cozinha, `useComandas(true)`, que fica no sistema antigo)
  const comandas = useComandas(false);
  const [busca, setBusca] = useSearchParams();
  const [aviso, setAviso] = useState('');

  if (comandas.isLoading) return <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" aria-label="Carregando as comandas…" />;
  if (comandas.isError || !comandas.data)
    return (
      <div className="grid gap-3">
        <Alerta className="mb-0">Não foi possível carregar as comandas.</Alerta>
        <Button variant="outline" className="w-fit" onClick={() => void comandas.refetch()}>
          Tentar novamente
        </Button>
      </div>
    );

  const todas = comandas.data;
  const aberta = todas.find((c) => c.pedidoId === busca.get('pedido'));
  const fechar = () => {
    setAviso('');
    const resto = new URLSearchParams(busca);
    resto.delete('pedido');
    setBusca(resto, { replace: false });
  };
  if (aberta) return <ComandaAberta comanda={aberta} podeMexer={podeMexer} aviso={aviso} aoAvisar={setAviso} aoVoltar={fechar} />;

  const aFazer = todas.filter((c) => !c.pronta);
  const prontas = todas.filter((c) => c.pronta);
  const abrir = (c: ComandaDaCozinha) => {
    setAviso('');
    setBusca({ pedido: c.pedidoId });
  };
  const grade = 'grid gap-3 md:grid-cols-2';
  return (
    <>
      <section aria-labelledby="titulo-para-fazer">
        <h2 id="titulo-para-fazer" className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
          Para fazer ({aFazer.length})
        </h2>
        {!aFazer.length ? (
          <div className={cn(CARTAO, 'grid place-items-center gap-2 px-6 py-10 text-center text-sm text-muted-foreground')}>
            <ChefHat className="h-6 w-6 text-primary" aria-hidden />
            Nenhuma comanda pendente. Os pedidos com pagamento confirmado aparecem aqui automaticamente.
          </div>
        ) : (
          <ul aria-label="Comandas para fazer" className={grade}>
            {aFazer.map((c) => (
              <CartaoDaComanda key={c.pedidoId} comanda={c} aoAbrir={() => abrir(c)} />
            ))}
          </ul>
        )}
      </section>
      {prontas.length > 0 && (
        <section aria-labelledby="titulo-prontas" className="mt-8">
          <h2 id="titulo-prontas" className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
            Prontas ({prontas.length})
          </h2>
          <ul aria-label="Comandas prontas" className={grade}>
            {prontas.map((c) => (
              <CartaoDaComanda key={c.pedidoId} comanda={c} aoAbrir={() => abrir(c)} />
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

function CartaoDaComanda({ comanda: c, aoAbrir }: { comanda: ComandaDaCozinha; aoAbrir(): void }) {
  const numero = numeroDoPedido(c.numero);
  const { prontas, total } = progresso(c);
  // o cartão tem embaixo o "Imprimir comanda" (26/10/2026)
  return (
    <li className={cn(CARTAO, 'flex flex-col overflow-hidden')}>
      <button
        type="button"
        onClick={aoAbrir}
        aria-label={`Abrir a comanda do pedido ${numero}`}
        className="flex w-full flex-1 items-start gap-3 p-4 text-left transition-colors hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
      >
        <span className="grid min-w-0 flex-1 gap-1.5">
          <span className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
            <span className="inline-flex items-center gap-2">
              <span className="text-lg font-semibold leading-tight tabular-nums">{numero}</span>
              {c.teste && <SeloDeTeste />}
            </span>
            <Selo texto={situacaoDaComanda(c)} />
          </span>
          {c.cliente && <span className="truncate font-semibold">{c.cliente}</span>}
          {quandoSaiDaComanda(c) && (
            <span className="flex items-center gap-1.5 text-[13px] tabular-nums text-muted-foreground">
              <CalendarClock className="h-3.5 w-3.5 shrink-0" aria-hidden />
              {quandoSaiDaComanda(c)}
            </span>
          )}
          {c.horarioParaReceber && (
            <span className="flex items-center gap-1.5 text-[13px] tabular-nums text-muted-foreground">
              <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden />
              Preferência: {rotuloDoHorario(c.horarioParaReceber)}
            </span>
          )}
          {c.horarioDaRetirada && (
            <span className="flex items-center gap-1.5 text-[13px] tabular-nums text-muted-foreground">
              <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden />
              Retirada: {c.horarioDaRetirada}
            </span>
          )}
          <span className="mt-1 grid gap-0.5 text-sm">
            {c.itens.map((i) => (
              <span key={i.produtoId} className="break-words tabular-nums">
                <span className="font-semibold">{i.unidades > 0 ? `${i.unidades} ×` : `${i.pessoas} pessoas ·`}</span> {emFrase(i.nome)}
              </span>
            ))}
          </span>
          {total > 0 && (
            <span className="mt-1 text-[13px] font-semibold tabular-nums text-muted-foreground">
              {prontas} de {total} {total === 1 ? 'etapa pronta' : 'etapas prontas'}
            </span>
          )}
        </span>
        <ChevronRight className="mt-1 h-5 w-5 shrink-0 text-muted-foreground" aria-hidden />
      </button>
      <div className="border-t border-border/70 px-4 py-3">
        <BotaoImprimirComanda comanda={c} className="w-full sm:w-auto" />
      </div>
    </li>
  );
}

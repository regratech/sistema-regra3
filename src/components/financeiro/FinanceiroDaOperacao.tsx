// A volta do vínculo: dentro do EVENTO, o estado do dinheiro dele.
//
// A ida (evento → faturamento) já existe na bandeja "Eventos a faturar". Sem
// esta faixa, porém, quem está tocando a operação não tem como saber se o
// cliente já pagou — e essa é justamente a informação que decide se o evento
// pode acontecer. É o alerta do método ("realizar festa de inadimplente é
// prejuízo quase certo") no lugar em que ele é olhado.
//
// Some inteira para quem não tem o Financeiro liberado: sem a funcionalidade a
// consulta não devolve linha nenhuma, e cobrar atenção para uma tela que a
// pessoa não pode abrir seria ruído.
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { AlertTriangle, Banknote, CircleDollarSign } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useAcesso } from '@/hooks/use-acesso';
import { getReceitaDaOperacao } from '@/lib/financeiro-store';
import { brl, hojeIso, recebidoDaReceita, statusDaParcela, totalDaReceita } from '@/lib/financeiro';
import { ehTipoDeDegustacao } from '@/lib/operacoes-store';

export default function FinanceiroDaOperacao({
  operacaoId, eventDate, tipoKey,
}: {
  operacaoId: string;
  /** Data do evento (aaaa-mm-dd) — usada no alerta de "falta pouco e não pagou". */
  eventDate: string;
  /**
   * Tipo da operação. A de degustação não tem venda: não se fatura, e o aviso
   * "ainda não foi faturado" seria cobrança de um dinheiro que não existe.
   */
  tipoKey?: string | null;
}) {
  const { pode } = useAcesso();
  const habilitado = pode('financeiro');

  const { data: receita, isLoading } = useQuery({
    queryKey: ['fin', 'receita-da-operacao', operacaoId],
    enabled: habilitado && !!operacaoId,
    queryFn: () => getReceitaDaOperacao(operacaoId),
  });

  if (!habilitado || isLoading) return null;

  if (!receita) {
    // Degustação sem faturamento é o normal, não uma pendência.
    if (ehTipoDeDegustacao(tipoKey)) return null;
    return (
      <div className="mb-5 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border border-dashed border-border px-4 py-2.5">
        <CircleDollarSign className="h-4 w-4 shrink-0 text-muted-foreground" />
        <span className="text-[13px] text-muted-foreground">
          Este evento ainda não foi faturado.
        </span>
        <Link
          to="/financeiro/faturamento"
          className="ml-auto text-[12.5px] font-semibold text-primary hover:underline"
        >
          Faturar em Financeiro
        </Link>
      </div>
    );
  }

  const hoje = hojeIso();
  const total = totalDaReceita(receita);
  const recebido = recebidoDaReceita(receita);
  const pct = total > 0 ? Math.round((recebido / total) * 100) : 0;
  const parcelas = receita.parcelas ?? [];
  const atrasadas = parcelas.filter((p) => statusDaParcela(p, hoje) === 'atrasado');

  // A regra de proteção do método: evento chegando com menos da metade paga.
  const diasParaOEvento = Math.round(
    (new Date(`${eventDate}T00:00:00`).getTime() - new Date(`${hoje}T00:00:00`).getTime()) / 86400000,
  );
  const risco = total > 0 && recebido / total < 0.5 && diasParaOEvento >= 0 && diasParaOEvento <= 30;

  return (
    <div
      className={cn(
        'mb-5 rounded-xl border px-4 py-3',
        risco || atrasadas.length > 0 ? 'border-destructive/30 bg-destructive/[0.04]' : 'border-border',
      )}
    >
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <Banknote className="h-4 w-4 shrink-0 text-muted-foreground" />
        <span className="text-[13px] text-foreground">
          Faturado <strong>{brl(total)}</strong> em {parcelas.length}x
        </span>
        <span className={cn('text-[13px]', recebido >= total ? 'text-success' : 'text-muted-foreground')}>
          Recebido <strong>{brl(recebido)}</strong> · {pct}%
        </span>
        {atrasadas.length > 0 && (
          <span className="inline-flex items-center gap-1 text-[12.5px] font-semibold text-destructive">
            <AlertTriangle className="h-3.5 w-3.5" />
            {atrasadas.length} parcela(s) em atraso
          </span>
        )}
        <Link
          to="/financeiro/faturamento"
          className="ml-auto text-[12.5px] font-semibold text-primary hover:underline"
        >
          Ver no Financeiro
        </Link>
      </div>

      {total > 0 && (
        <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-muted">
          <div
            className={cn('h-full rounded-full transition-all', risco ? 'bg-destructive' : 'bg-success')}
            style={{ width: `${Math.min(100, pct)}%` }}
          />
        </div>
      )}

      {risco && (
        <p className="mt-2 text-[12.5px] text-destructive">
          Faltam {diasParaOEvento} dia(s) para o evento e menos da metade foi paga. Cobre antes da data.
        </p>
      )}
    </div>
  );
}

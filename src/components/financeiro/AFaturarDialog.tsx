// "Eventos a faturar" — a entrada AUTOMÁTICA do faturamento.
//
// O evento nasce no funil do CRM e, quando o negócio fecha, vai para a Operação
// e para o Financeiro AO MESMO TEMPO: enquanto a equipe executa o checklist, o
// financeiro cobra — o sinal e as primeiras parcelas entram muito antes de a
// festa acontecer. Por isso TODO evento sem faturamento aparece aqui, inclusive
// os que ainda vão acontecer; esperar o evento "concluir" era atrasar a
// cobrança em meses.
//
// Mas quando o dinheiro entra, em quantas vezes e por qual valor, só o buffet
// sabe — por isso a operação não vira faturamento sozinha: ela entra nesta
// bandeja e some dela no instante em que alguém a fatura.
import { useMemo, useState } from 'react';
import { format, parseISO } from 'date-fns';
import { CheckCircle2, PartyPopper } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogFooter, DialogHeader } from '@/components/ui/dialog';
import { TituloComDica } from '@/components/InfoDica';
import CampoBusca from '@/components/CampoBusca';
import { Vazio } from '@/components/crm/Campos';
import { brl, hojeIso } from '@/lib/financeiro';
import { combinaAlgum } from '@/lib/texto';
import { operacoesAFaturar, type Operacao, type OperacaoAcao } from '@/lib/operacoes-store';
import type { Receita } from '@/lib/financeiro';
import type { ReceitaInicial } from './ReceitaFormDialog';

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  operacoes: Operacao[];
  acoes: OperacaoAcao[];
  receitas: Receita[];
  onEscolher: (inicial: ReceitaInicial) => void;
}

export default function AFaturarDialog({
  open, onOpenChange, operacoes, acoes, receitas, onEscolher,
}: Props) {
  const [busca, setBusca] = useState('');
  const hoje = hojeIso();

  // Andamento por operação. Ação oculta fica de fora, como na tela de
  // Operações: o buffet a escondeu porque não vale para este evento.
  const progresso = useMemo(() => {
    const mapa: Record<string, { total: number; done: number }> = {};
    acoes.forEach((a) => {
      if (a.hidden) return;
      const p = (mapa[a.operacao_id] ??= { total: 0, done: 0 });
      p.total++;
      if (a.status === 'Concluído') p.done++;
    });
    return mapa;
  }, [acoes]);

  const pendentes = useMemo(() => {
    // Sem faturamento e sem as de degustação: ela nasce da agenda, sem cliente
    // nem valor, e não há o que faturar. A lista chega inteira porque a chave
    // ['operacoes', dono] é a mesma da tela de Operações. A regra é a mesma do
    // selo do botão (operacoesAFaturar).
    const lista = operacoesAFaturar(operacoes, receitas)
      .map((o) => {
        const p = progresso[o.id];
        const checklistPronto = !!p && p.total > 0 && p.done === p.total;
        // "Realizado" é DATA, e só data: o checklist é todo pré-evento (os
        // prazos contam para trás da data), então um casamento daqui a dois
        // meses com a preparação 100% pronta ainda NÃO aconteceu — contá-lo
        // como realizado inflaria a soma de cobrança atrasada e o poria na
        // frente dela. O checklist pronto vira só o selo "checklist 100%".
        return { op: o, checklistPronto, realizado: o.event_date <= hoje };
      })
      .filter((x) => combinaAlgum(
        [x.op.name, x.op.cliente_nome, x.op.titulo_negocio, x.op.local_evento], busca,
      ));
    // Os já realizados primeiro, do mais recente para o mais antigo — evento
    // que passou sem faturamento é cobrança atrasada. Depois os que ainda vão
    // acontecer, do mais próximo para o mais distante: é a ordem em que o
    // sinal precisa ser lançado.
    return lista.sort((a, b) => {
      if (a.realizado !== b.realizado) return a.realizado ? -1 : 1;
      return a.realizado ? b.op.event_date.localeCompare(a.op.event_date)
                         : a.op.event_date.localeCompare(b.op.event_date);
    });
  }, [operacoes, receitas, progresso, busca, hoje]);

  const totalAberto = pendentes
    .filter((x) => x.realizado)
    .reduce((s, x) => s + Number(x.op.valor_proposta ?? 0), 0);

  const escolher = (op: Operacao) => {
    onEscolher({
      descricao: op.name,
      cliente_id: op.cliente_id,
      cliente_nome: op.cliente_nome,
      operacao_id: op.id,
      valor_operacao: op.valor_proposta != null ? Number(op.valor_proposta) : null,
      data_evento: op.event_date,
    });
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="glass-strong flex max-h-[92vh] flex-col overflow-hidden sm:max-w-2xl">
        <DialogHeader>
          <TituloComDica dica="Todo evento do módulo Operações que ainda não virou faturamento, inclusive os que ainda vão acontecer: o sinal e as primeiras parcelas se cobram antes da festa. Escolher um abre o lançamento já preenchido com cliente, data e o valor fechado. Dali você ajusta o valor, parcela e escolhe as datas. Nada disso altera a operação. As degustações ficam de fora: não têm valor para faturar.">
            Eventos a faturar
          </TituloComDica>
        </DialogHeader>

        <div className="flex flex-wrap items-center gap-2">
          <CampoBusca
            value={busca}
            onChange={setBusca}
            placeholder="Buscar evento…"
            className="min-w-[160px] flex-1"
          />
        </div>

        {totalAberto > 0 && (
          <p className="text-[12.5px] text-muted-foreground">
            {pendentes.filter((x) => x.realizado).length} evento(s) já realizado(s) sem faturamento ·{' '}
            <strong className="text-foreground">{brl(totalAberto)}</strong> pelo valor fechado
          </p>
        )}

        <div className="scroll-fino -mx-1 flex-1 space-y-1.5 overflow-y-auto px-1">
          {pendentes.length === 0 ? (
            <Vazio
              icone={CheckCircle2}
              titulo={busca ? 'Nada encontrado' : 'Nenhum evento esperando'}
              descricao={
                busca
                  ? 'Nenhum evento pendente bate com a busca.'
                  : 'Todo evento cadastrado em Operações já tem faturamento lançado.'
              }
            />
          ) : (
            pendentes.map(({ op, realizado, checklistPronto }) => (
              <button
                key={op.id}
                type="button"
                onClick={() => escolher(op)}
                className={cn(
                  'flex w-full items-center gap-3 rounded-lg border px-3 py-2.5 text-left transition-colors',
                  'hover:border-primary/50 hover:bg-primary/[0.04]',
                  realizado ? 'border-border' : 'border-dashed border-border',
                )}
              >
                <span
                  className={cn(
                    'flex h-8 w-8 shrink-0 items-center justify-center rounded-lg',
                    realizado ? 'bg-primary/10 text-primary' : 'bg-muted text-muted-foreground',
                  )}
                >
                  <PartyPopper className="h-4 w-4" />
                </span>

                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[13.5px] font-semibold text-foreground">{op.name}</span>
                  <span className="block truncate text-[11.5px] text-muted-foreground">
                    {format(parseISO(op.event_date), 'dd/MM/yyyy')}
                    {op.cliente_nome && ` · ${op.cliente_nome}`}
                    {checklistPronto && ' · checklist 100%'}
                    {!realizado && ' · ainda vai acontecer'}
                  </span>
                </span>

                <span className="shrink-0 text-right">
                  <span className="block text-[13.5px] font-bold text-foreground">
                    {op.valor_proposta != null ? brl(Number(op.valor_proposta)) : 'Sem valor'}
                  </span>
                  <span className="block text-[11px] text-muted-foreground">valor fechado</span>
                </span>
              </button>
            ))
          )}
        </div>

        <DialogFooter>
          {/* `self-end`: no rodapé em coluna do celular o botão esticava na
              largura inteira — aqui ele encolhe ao tamanho do texto. */}
          <Button variant="ghost" className="self-end" onClick={() => onOpenChange(false)}>Fechar</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

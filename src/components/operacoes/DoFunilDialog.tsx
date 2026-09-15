// "Do funil" — a entrada AUTOMÁTICA das operações.
//
// O evento nasce no funil do CRM; fechou o negócio, ele vira operação (e o
// financeiro cobra em paralelo). O convite que aparece no próprio funil é um
// toast que passa em doze segundos — esta bandeja é o que FICA: todo negócio
// fechado que ainda não virou operação espera aqui, e some dela no instante em
// que a operação é criada.
//
// MESMO desenho da bandeja "Eventos a faturar" do Financeiro, um módulo à
// frente na esteira: lá, operação sem faturamento; aqui, negócio sem operação.
// Até os estados visuais espelham: data já passada em borda cheia no topo
// (execução atrasada), futuro em borda tracejada com o aviso.
import { useMemo, useState } from 'react';
import { format, parseISO } from 'date-fns';
import { cn } from '@/lib/utils';
import { CheckCircle2, Handshake } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogFooter, DialogHeader } from '@/components/ui/dialog';
import { TituloComDica } from '@/components/InfoDica';
import CampoBusca from '@/components/CampoBusca';
import { Vazio } from '@/components/crm/Campos';
import { combinaAlgum } from '@/lib/texto';
import type { NegocioFechado } from '@/lib/operacoes-store';
import type OperacaoFormDialog from './OperacaoFormDialog';

const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });

type Inicial = NonNullable<React.ComponentProps<typeof OperacaoFormDialog>['inicial']>;

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Negócios fechados que ainda não viraram operação (a tela já cruzou). */
  negocios: NegocioFechado[];
  onEscolher: (inicial: Inicial) => void;
}

export default function DoFunilDialog({ open, onOpenChange, negocios, onEscolher }: Props) {
  const [busca, setBusca] = useState('');
  const hoje = format(new Date(), 'yyyy-MM-dd');

  const pendentes = useMemo(() => {
    const lista = negocios
      .map((n) => ({ n, passou: !!n.data_desejada && n.data_desejada < hoje }))
      .filter((x) => combinaAlgum([x.n.titulo, x.n.cliente?.nome, x.n.local_evento], busca));
    // Data já passada primeiro, da mais recente para a mais antiga — negócio
    // fechado cuja data chegou sem operação é execução atrasada. Depois os que
    // ainda vão acontecer, do mais próximo para o mais distante: é a ordem em
    // que o checklist precisa começar. Sem data vai para o fim.
    return lista.sort((a, b) => {
      if (a.passou !== b.passou) return a.passou ? -1 : 1;
      const da = a.n.data_desejada ?? '';
      const db = b.n.data_desejada ?? '';
      if (!da || !db) return da ? -1 : db ? 1 : 0;
      return a.passou ? db.localeCompare(da) : da.localeCompare(db);
    });
  }, [negocios, busca, hoje]);

  const totalAberto = pendentes
    .filter((x) => x.passou)
    .reduce((s, x) => s + Number(x.n.valor_estimado ?? 0), 0);

  const escolher = (n: NegocioFechado) => {
    onEscolher({
      lead_id: n.id,
      cliente_id: n.cliente_id,
      cliente_nome: n.cliente?.nome ?? '',
      name: n.titulo || n.cliente?.nome || '',
      titulo_negocio: n.titulo ?? '',
      event_date: n.data_desejada ?? '',
      convidados: n.pax_estimado,
      valor_proposta: n.valor_estimado != null ? Number(n.valor_estimado) : null,
      local_evento: n.local_evento ?? '',
    });
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="glass-strong flex max-h-[92vh] flex-col overflow-hidden sm:max-w-2xl">
        <DialogHeader>
          <TituloComDica dica="São os negócios fechados no funil do CRM que ainda não viraram operação. Escolher um abre o cadastro já preenchido com cliente, data, valor e local. Você só confere e escolhe o tipo, que define o checklist. O negócio continua no funil como histórico da venda.">
            Negócios a executar
          </TituloComDica>
        </DialogHeader>

        <div className="flex flex-wrap items-center gap-2">
          <CampoBusca
            value={busca}
            onChange={setBusca}
            placeholder="Buscar negócio…"
            className="min-w-[160px] flex-1"
          />
        </div>

        {totalAberto > 0 && (
          <p className="text-[12.5px] text-muted-foreground">
            {pendentes.filter((x) => x.passou).length} negócio(s) com a data já passada sem operação ·{' '}
            <strong className="text-foreground">{brl.format(totalAberto)}</strong> pelo valor fechado
          </p>
        )}

        <div className="scroll-fino -mx-1 flex-1 space-y-1.5 overflow-y-auto px-1">
          {pendentes.length === 0 ? (
            <Vazio
              icone={CheckCircle2}
              titulo={busca ? 'Nada encontrado' : 'Nenhum negócio esperando'}
              descricao={
                busca
                  ? 'Nenhum negócio pendente bate com a busca.'
                  : 'Todo negócio fechado no funil já virou operação.'
              }
            />
          ) : (
            pendentes.map(({ n, passou }) => (
              <button
                key={n.id}
                type="button"
                onClick={() => escolher(n)}
                className={cn(
                  'flex w-full items-center gap-3 rounded-lg border px-3 py-2.5 text-left transition-colors',
                  'hover:border-primary/50 hover:bg-primary/[0.04]',
                  passou ? 'border-border' : 'border-dashed border-border',
                )}
              >
                <span
                  className={cn(
                    'flex h-8 w-8 shrink-0 items-center justify-center rounded-lg',
                    passou ? 'bg-primary/10 text-primary' : 'bg-muted text-muted-foreground',
                  )}
                >
                  <Handshake className="h-4 w-4" />
                </span>

                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[13.5px] font-semibold text-foreground">
                    {n.titulo || n.cliente?.nome || 'Sem título'}
                  </span>
                  <span className="block truncate text-[11.5px] text-muted-foreground">
                    {n.data_desejada
                      ? format(parseISO(n.data_desejada), 'dd/MM/yyyy')
                      : 'Sem data definida'}
                    {n.titulo && n.cliente?.nome && ` · ${n.cliente.nome}`}
                    {n.pax_estimado != null && ` · ${n.pax_estimado} convidado(s)`}
                    {!passou && n.data_desejada && ' · ainda vai acontecer'}
                  </span>
                </span>

                <span className="shrink-0 text-right">
                  <span className="block text-[13.5px] font-bold text-foreground">
                    {n.valor_estimado != null ? brl.format(Number(n.valor_estimado)) : 'Sem valor'}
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

// Campo de DATA no visual do app — o irmão de uma data só do FiltroPeriodo.
//
// Existe porque o `<input type="date">` nativo obriga a mostrar "dd/mm/aaaa"
// (~130px de largura só para o rótulo vazio) e abre o calendário desenhado pelo
// sistema operacional, que não se parece com nada do resto da tela. Aqui, no
// celular, o campo é um quadradinho com o ícone de calendário — o mesmo desenho
// dos filtros das outras abas — e o calendário que abre é o nosso.
//
// O valor trafega em ISO (aaaa-mm-dd), igual ao resto do sistema, então a
// comparação com `event_date` continua sendo string contra string.
import * as React from 'react';
import { format, parseISO } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { CalendarDays, ChevronDown, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Calendar } from '@/components/ui/calendar';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';

export default function CampoData({
  valor, onChange, className, title = 'Data', placeholder = 'Data', compacto = true,
  disabled = false, fecharAoEscolher = false,
}: {
  /** aaaa-mm-dd. Vazio = sem data. */
  valor: string;
  onChange: (iso: string) => void;
  className?: string;
  title?: string;
  placeholder?: string;
  /** Celular: só o ícone. O rótulo volta a partir do `sm:`. */
  compacto?: boolean;
  disabled?: boolean;
  /**
   * Fecha o calendário ao escolher (dia, Hoje ou Limpar). Para quem GRAVA na
   * hora, como a tabela de ofertas: com o calendário aberto, cada clique de
   * correção seria uma gravação a mais.
   */
  fecharAoEscolher?: boolean;
}) {
  const [aberto, setAberto] = React.useState(false);
  const preenchido = !!valor;
  const rotulo = preenchido ? format(parseISO(valor), 'dd/MM/yyyy', { locale: ptBR }) : placeholder;
  const escolher = (iso: string) => {
    if (fecharAoEscolher) setAberto(false);
    onChange(iso);
  };

  return (
    <Popover open={aberto && !disabled} onOpenChange={(v) => setAberto(v && !disabled)}>
      <PopoverTrigger asChild>
        <button
          type="button"
          disabled={disabled}
          title={preenchido ? `${title}: ${rotulo}` : title}
          className={cn(
            'glass-input flex min-w-0 items-center gap-2 rounded-lg py-2 text-[13.5px] font-medium text-foreground transition-colors',
            'focus:outline-none focus:ring-2 focus:ring-primary/30 disabled:cursor-not-allowed disabled:opacity-60',
            compacto ? 'justify-center gap-1 px-2 sm:justify-between sm:gap-2 sm:px-3' : 'justify-between px-3',
            // Preenchido acende a borda — mesmo sinal dos filtros. O `!` é
            // preciso porque `.glass-input` vem depois das utilitárias.
            // No sm: o campo volta ao BRANCO do .glass-input, e não a
            // transparente: dentro de um popup de vidro o transparente deixava
            // o painel aparecer por baixo, e o campo digitável ficava com a
            // mesma cara do campo travado ao lado dele.
            preenchido && '!border-primary/70 bg-primary/[0.04] sm:bg-white',
            className,
          )}
        >
          <CalendarDays className={cn('h-4 w-4 shrink-0', preenchido ? 'text-primary' : 'text-muted-foreground')} />
          <span className={cn('truncate', !preenchido && 'text-muted-foreground', compacto && 'hidden sm:inline')}>
            {rotulo}
          </span>
          <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground" />
        </button>
      </PopoverTrigger>

      <PopoverContent
        align="start"
        // Rola por dentro quando a tela é baixa: sem isto o calendário abria
        // maior que o espaço disponível e o rodapé ("Hoje"/"Limpar") ficava
        // fora da tela, sem jeito de alcançar.
        className="pointer-events-auto flex max-h-[var(--radix-popover-content-available-height)] w-auto flex-col overflow-y-auto p-0"
      >
        <Calendar
          mode="single"
          locale={ptBR}
          selected={valor ? parseISO(valor) : undefined}
          defaultMonth={valor ? parseISO(valor) : undefined}
          // Por padrão não fecha ao escolher: o calendário só some com clique
          // fora (ou Esc), porque fechar sozinho obrigava a reabrir para
          // corrigir um dia errado. Quem grava na hora pede `fecharAoEscolher`.
          //
          // `required` nesse caso: sem ele, clicar no dia já marcado DESMARCA
          // e apagava a data gravada de quem só abriu para conferir. Para
          // tirar a data, o Limpar.
          required={fecharAoEscolher}
          onSelect={(d) => escolher(d ? format(d, 'yyyy-MM-dd') : '')}
        />
        {/* "Limpar" sempre visível (mesmo sem data escolhida): quem abre o
            calendário por engano precisa de uma saída óbvia — no filtro de
            período é assim, e aqui não seria diferente. */}
        <div className="flex items-center justify-between gap-2 border-t border-border/70 px-3 py-2">
          {/* "Hoje" em todo calendário do app — aqui ele escolhe o dia de hoje. */}
          <button
            type="button"
            onClick={() => escolher(format(new Date(), 'yyyy-MM-dd'))}
            className="inline-flex shrink-0 items-center gap-1 rounded-md px-2 py-1 text-[12.5px] font-semibold text-primary transition-colors hover:bg-primary/10"
          >
            <CalendarDays className="h-3.5 w-3.5" /> Hoje
          </button>
          {preenchido && <span className="min-w-0 flex-1 truncate text-center text-[12px] text-muted-foreground">{rotulo}</span>}
          <button
            type="button"
            onClick={() => escolher('')}
            disabled={!preenchido}
            className="inline-flex shrink-0 items-center gap-1 rounded-md px-2 py-1 text-[12.5px] font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:opacity-40"
          >
            <X className="h-3.5 w-3.5" /> Limpar
          </button>
        </div>
      </PopoverContent>
    </Popover>
  );
}

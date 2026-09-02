import * as React from "react";
import { ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight } from "lucide-react";
import { DayPicker, useDayPicker, useNavigation, type CaptionProps } from "react-day-picker";
import { addYears, format, subYears } from "date-fns";

import { cn } from "@/lib/utils";
import { buttonVariants } from "@/components/ui/button";

export type CalendarProps = React.ComponentProps<typeof DayPicker>;

/**
 * Cabeçalho do calendário com salto de ANO, não só de mês.
 *
 * O padrão do react-day-picker só anda de mês em mês. Com dois anos de eventos
 * cadastrados, chegar em "setembro de 2024" a partir de hoje custava vinte e
 * quatro cliques — e é uma navegação que o Financeiro faz o tempo todo (fechar
 * o ano passado, comparar dezembro com dezembro).
 *
 *   «  ‹   setembro 2024   ›  »
 *
 * As setas duplas pulam doze meses de uma vez.
 */
function CaptionComAno({ displayMonth }: CaptionProps) {
  const { goToMonth, previousMonth, nextMonth } = useNavigation();
  const { locale } = useDayPicker();

  const botao = cn(
    buttonVariants({ variant: "outline" }),
    "h-7 w-7 shrink-0 bg-transparent p-0 opacity-60 transition-opacity hover:opacity-100 disabled:opacity-25",
  );

  return (
    <div className="flex items-center justify-between gap-1 pt-1">
      <div className="flex items-center gap-1">
        <button
          type="button"
          className={botao}
          title="Ano anterior"
          aria-label="Ano anterior"
          onClick={() => goToMonth(subYears(displayMonth, 1))}
        >
          <ChevronsLeft className="h-4 w-4" />
        </button>
        <button
          type="button"
          className={botao}
          title="Mês anterior"
          aria-label="Mês anterior"
          disabled={!previousMonth}
          onClick={() => previousMonth && goToMonth(previousMonth)}
        >
          <ChevronLeft className="h-4 w-4" />
        </button>
      </div>

      {/* `capitalize`: o pt-BR devolve "setembro", e no topo do calendário o
          nome do mês é título. */}
      <span className="min-w-0 flex-1 truncate text-center text-sm font-medium capitalize text-foreground">
        {format(displayMonth, "MMMM yyyy", { locale })}
      </span>

      <div className="flex items-center gap-1">
        <button
          type="button"
          className={botao}
          title="Próximo mês"
          aria-label="Próximo mês"
          disabled={!nextMonth}
          onClick={() => nextMonth && goToMonth(nextMonth)}
        >
          <ChevronRight className="h-4 w-4" />
        </button>
        <button
          type="button"
          className={botao}
          title="Próximo ano"
          aria-label="Próximo ano"
          onClick={() => goToMonth(addYears(displayMonth, 1))}
        >
          <ChevronsRight className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}

// `components` sai do spread de propósito: como `{...props}` é aplicado por
// último, um `components` vindo de fora apagaria o cabeçalho com salto de ano.
// Assim ele se soma, em vez de substituir.
function Calendar({ className, classNames, components, showOutsideDays = true, ...props }: CalendarProps) {
  return (
    <DayPicker
      showOutsideDays={showOutsideDays}
      className={cn("p-3", className)}
      classNames={{
        months: "flex flex-col sm:flex-row space-y-4 sm:space-x-4 sm:space-y-0",
        month: "space-y-4",
        caption: "flex justify-center pt-1 relative items-center",
        caption_label: "text-sm font-medium",
        nav: "space-x-1 flex items-center",
        nav_button: cn(
          buttonVariants({ variant: "outline" }),
          "h-7 w-7 bg-transparent p-0 opacity-50 hover:opacity-100",
        ),
        nav_button_previous: "absolute left-1",
        nav_button_next: "absolute right-1",
        table: "w-full border-collapse space-y-1",
        head_row: "flex",
        head_cell: "text-muted-foreground rounded-md w-9 font-normal text-[0.8rem]",
        row: "flex w-full mt-2",
        // O fundo da célula selecionada é um TOM CLARO do âmbar (era o âmbar
        // cheio, o mesmo do dia escolhido): assim o miolo de um período se lê
        // como faixa, e não como uma fileira de dias todos escolhidos.
        cell: "h-9 w-9 text-center text-sm p-0 relative [&:has([aria-selected].day-range-end)]:rounded-r-md [&:has([aria-selected].day-outside)]:bg-primary/5 [&:has([aria-selected])]:bg-primary/10 first:[&:has([aria-selected])]:rounded-l-md last:[&:has([aria-selected])]:rounded-r-md focus-within:relative focus-within:z-20",
        day: cn(buttonVariants({ variant: "ghost" }), "h-9 w-9 p-0 font-normal aria-selected:opacity-100"),
        day_range_end: "day-range-end",
        day_selected:
          "bg-primary text-primary-foreground hover:bg-primary hover:text-primary-foreground focus:bg-primary focus:text-primary-foreground",
        // HOJE é um contorno, não um preenchimento. Pintado de âmbar (o
        // `bg-accent` de antes é da mesma família do `--primary`) ele ficava
        // idêntico ao dia escolhido, e o calendário parecia ter duas datas
        // marcadas. Quando hoje É o dia escolhido, o preenchimento vence e o
        // contorno sai.
        day_today: "font-bold text-foreground ring-1 ring-inset ring-foreground/30 aria-selected:ring-0 aria-selected:text-primary-foreground",
        day_outside:
          "day-outside text-muted-foreground opacity-50 aria-selected:bg-accent/50 aria-selected:text-muted-foreground aria-selected:opacity-30",
        day_disabled: "text-muted-foreground opacity-50",
        // Miolo do período: tinta clara, texto normal — as duas PONTAS é que
        // ficam com o âmbar cheio (day_selected).
        day_range_middle: "aria-selected:bg-transparent aria-selected:text-foreground",
        day_hidden: "invisible",
        ...classNames,
      }}
      components={{
        // O Caption do react-day-picker traz o rótulo E a navegação juntos —
        // trocando ele, as setas de mês e as de ano ficam no mesmo lugar.
        Caption: CaptionComAno,
        IconLeft: ({ ..._props }) => <ChevronLeft className="h-4 w-4" />,
        IconRight: ({ ..._props }) => <ChevronRight className="h-4 w-4" />,
        ...components,
      }}
      {...props}
    />
  );
}
Calendar.displayName = "Calendar";

export { Calendar };

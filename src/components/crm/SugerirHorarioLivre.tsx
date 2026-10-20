// "Sugerir horário livre" no formulário do compromisso (pedido da dona,
// 19/10/2026): os próximos horários livres do responsável, os mesmos que o
// agente do WhatsApp enxerga (crm_horarios_livres), já sem o que está marcado
// com ele. Escolher um preenche o dia, o início e o fim.
//
// Só funciona para quem ligou a agenda: é a mesma regra do agente, e quem não
// ligou não tem horário livre definido para sugerir.
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { CalendarSearch, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { useDisponibilidades } from '@/hooks/use-disponibilidade';
import { horariosLivres, type HorarioLivre } from '@/lib/disponibilidade';
import { diaFalado, hojeEmBrasilia, horaFalada, partesDeBrasilia, primeiroNome, somarDias } from '@/lib/agenda';

/** Quantos dias à frente procurar e quantos horários mostrar. */
const DIAS_A_FRENTE = 14;
const QUANTOS = 8;

export default function SugerirHorarioLivre({
  empresaId, responsavelId, nomeDoResponsavel, duracaoMin, onEscolher, disabled = false,
}: {
  empresaId: string | null;
  responsavelId: string | null;
  nomeDoResponsavel: string;
  /** A duração do compromisso: o horário sugerido cabe nela. */
  duracaoMin: number;
  onEscolher: (h: { data: string; hora: string; fim: string; duracao: number }) => void;
  disabled?: boolean;
}) {
  const [aberto, setAberto] = useState(false);
  const { data: disponibilidades } = useDisponibilidades(empresaId);
  const ligada = !!responsavelId
    && !!(disponibilidades ?? []).find((d) => d.usuario_id === responsavelId && d.agenda_ligada);
  const hoje = hojeEmBrasilia();

  const { data: livres, isFetching } = useQuery({
    queryKey: ['crm', 'disponibilidade', 'livres', empresaId, responsavelId, duracaoMin, hoje],
    enabled: aberto && ligada && !!empresaId,
    staleTime: 0,
    queryFn: () => horariosLivres({
      empresaId: empresaId!,
      de: hoje,
      ate: somarDias(hoje, DIAS_A_FRENTE),
      duracaoMin,
      usuarios: [responsavelId!],
    }),
  });
  const primeiros = (livres ?? []).filter((h) => h.usuario_id === responsavelId).slice(0, QUANTOS);

  const nome = primeiroNome(nomeDoResponsavel) || 'o responsável';
  const motivo = !responsavelId
    ? 'Escolha o responsável para sugerir um horário livre'
    : !ligada ? `A agenda de ${nome} não está ligada. Ligue em Minha equipe ou na Agenda, em Minha disponibilidade.`
      : undefined;

  const escolher = (h: HorarioLivre) => {
    const comeco = partesDeBrasilia(h.inicio);
    const fim = partesDeBrasilia(h.fim);
    const duracao = Math.round((new Date(h.fim).getTime() - new Date(h.inicio).getTime()) / 60_000);
    onEscolher({ data: comeco.data, hora: comeco.hora, fim: fim.hora, duracao });
    setAberto(false);
  };

  return (
    <Popover open={aberto} onOpenChange={setAberto}>
      {/* O title mora no span: botão desligado não recebe o mouse. */}
      <span className="inline-flex" title={disabled ? undefined : motivo ?? `Os próximos horários livres de ${nome}`}>
        <PopoverTrigger asChild>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-8 px-2.5 text-[12.5px]"
            disabled={disabled || !!motivo}
          >
            <CalendarSearch className="h-3.5 w-3.5" /> Sugerir horário livre
          </Button>
        </PopoverTrigger>
      </span>
      <PopoverContent align="start" className="pointer-events-auto w-64 p-1.5">
        <p className="px-2 pb-1 pt-0.5 text-[11.5px] font-medium text-muted-foreground">
          Próximos horários livres de {nome}
        </p>
        {isFetching && !livres ? (
          <p className="flex items-center gap-1.5 px-2 py-2 text-[13px] text-muted-foreground">
            <Loader2 className="h-3.5 w-3.5 animate-spin" /> Procurando…
          </p>
        ) : primeiros.length === 0 ? (
          <p className="px-2 py-2 text-[13px] text-muted-foreground">
            Nenhum horário livre nos próximos {DIAS_A_FRENTE} dias.
          </p>
        ) : (
          <ul role="listbox" aria-label="Horários livres" className="space-y-0.5">
            {primeiros.map((h) => {
              const comeco = partesDeBrasilia(h.inicio);
              const fim = partesDeBrasilia(h.fim);
              const rotulo = `${diaFalado(comeco.data, hoje)} · ${horaFalada(comeco.hora)} às ${horaFalada(fim.hora)}`;
              return (
                <li key={h.inicio}>
                  <button
                    type="button"
                    role="option"
                    aria-selected={false}
                    onClick={() => escolher(h)}
                    className="w-full rounded-md px-2 py-1.5 text-left text-[13px] tabular-nums text-foreground transition-colors hover:bg-muted"
                  >
                    {rotulo}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </PopoverContent>
    </Popover>
  );
}

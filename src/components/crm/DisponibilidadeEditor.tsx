// O editor da disponibilidade de uma pessoa da equipe, no jeito do horário de
// trabalho do Teams e do Google Agenda: um dia por linha, ligado ou não, com
// um ou mais períodos livres para reunião.
//
// Pedido da dona, 19/10/2026: "cada usuário tem a sua disponibilidade; ele
// pode fazer isso tanto nas configurações ou na aba de agendas" e "tanto o
// próprio usuário como o admin vão habilitar se a agenda dele está
// disponível". Mora aqui e é usado pelo diálogo (Minha equipe, Agenda) e pela
// seção "Minha agenda" de Meus dados.
//
// Meia-noite no fim ("00:00") quer dizer até o fim do dia: o campo de hora do
// app vai até 23:59, e o banco grava esse fim como "24:00".
import { useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { CalendarClock, Copy, Plus, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import CampoHora from '@/components/CampoHora';
import Selecao from '@/components/Selecao';
import InfoDica from '@/components/InfoDica';
import { cn } from '@/lib/utils';
import { useDisponibilidade, invalidarDisponibilidade } from '@/hooks/use-disponibilidade';
import {
  DURACAO_PADRAO, INTERVALO_PADRAO, NOMES_DOS_DIAS, ORDEM_DOS_DIAS, presetComercial, problemasDosPeriodos,
  salvarDisponibilidade, type Disponibilidade, type DadosDaDisponibilidade, type PeriodoLivre, type ProblemaDoPeriodo,
} from '@/lib/disponibilidade';

const DURACOES = [30, 45, 60, 90, 120];
const FOLGAS = [0, 15, 30];

/** 30 vira "30 min", 60 vira "1h", 90 vira "1h30". */
function minutosFalados(min: number): string {
  if (min === 0) return 'Sem folga';
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return `${h}h${m ? String(m).padStart(2, '0') : ''}`;
}

const opcoesDe = (lista: number[], atual: number) =>
  (lista.includes(atual) ? lista : [...lista, atual].sort((a, b) => a - b))
    .map((m) => ({ value: String(m), label: minutosFalados(m) }));

const MOTIVO: Record<ProblemaDoPeriodo, string> = {
  incompleto: 'Preencha o início e o fim',
  fim_antes: 'O fim precisa ser depois do início',
  sobreposto: 'Este período entra em outro do mesmo dia',
};

/** Um período na tela: o fim "24:00" aparece como "00:00" (o campo vai até 23:59). */
interface PeriodoNaTela { chave: string; inicio: string; fim: string }
interface DiaNaTela { ligado: boolean; periodos: PeriodoNaTela[] }

let contador = 0;
const novaChave = () => `p${++contador}`;

const naTela = (fim: string) => (fim === '24:00' ? '00:00' : fim);
const noBanco = (fim: string) => (fim === '00:00' ? '24:00' : fim);

function diasDaTela(horarios: PeriodoLivre[]): DiaNaTela[] {
  return ORDEM_DOS_DIAS.map((dia) => {
    const periodos = horarios
      .filter((p) => p.dia === dia)
      .sort((a, b) => a.inicio.localeCompare(b.inicio))
      .map((p) => ({ chave: novaChave(), inicio: p.inicio, fim: naTela(p.fim) }));
    return { ligado: periodos.length > 0, periodos };
  });
}

/** Os períodos dos dias ligados, como o banco grava. */
function horariosDaTela(dias: DiaNaTela[]): PeriodoLivre[] {
  return dias.flatMap((d, dia) => (d.ligado
    ? d.periodos.map((p) => ({ dia, inicio: p.inicio, fim: noBanco(p.fim) }))
    : []));
}

export interface DisponibilidadeEditorProps {
  /** A pessoa do CRM (public.usuario.id). */
  usuarioId: string;
  /** O buffet dela, quando quem chama já sabe (o banco confere de qualquer jeito). */
  empresaId?: string | null;
  /** Ao abrir pelo interruptor de Minha equipe, a agenda já vem ligada. */
  ligarAoAbrir?: boolean;
  onSalvo?: (d: Disponibilidade) => void;
  /** Mostra o Cancelar (no diálogo). */
  onCancelar?: () => void;
}

export default function DisponibilidadeEditor(props: DisponibilidadeEditorProps) {
  const { data, isLoading } = useDisponibilidade(props.usuarioId);
  if (isLoading) return <p className="py-6 text-center text-[13px] text-muted-foreground">Carregando…</p>;
  // O formulário nasce uma vez com o que veio: a releitura depois de salvar
  // não apaga o que a pessoa está mexendo.
  return <Formulario key={props.usuarioId} {...props} inicial={data ?? null} />;
}

function Formulario({
  usuarioId, empresaId, ligarAoAbrir = false, onSalvo, onCancelar, inicial,
}: DisponibilidadeEditorProps & { inicial: Disponibilidade | null }) {
  const qc = useQueryClient();
  const [agendaLigada, setAgendaLigada] = useState(ligarAoAbrir || !!inicial?.agenda_ligada);
  // Quem nunca salvou começa no horário mais comum, para só ajustar.
  const [dias, setDias] = useState<DiaNaTela[]>(() => diasDaTela(inicial ? inicial.horarios : presetComercial()));
  const [duracao, setDuracao] = useState(inicial?.duracao_min ?? DURACAO_PADRAO);
  const [intervalo, setIntervalo] = useState(inicial?.intervalo_min ?? INTERVALO_PADRAO);
  const [salvando, setSalvando] = useState(false);

  // O problema de cada período, dia por dia (a posição é a do período no dia).
  const problemas = useMemo(() => dias.map((d, dia) => (d.ligado
    ? problemasDosPeriodos(d.periodos.map((p) => ({ dia, inicio: p.inicio, fim: noBanco(p.fim) })))
    : new Map<number, ProblemaDoPeriodo>())), [dias]);
  const temProblema = problemas.some((m) => m.size > 0);
  const algumDia = dias.some((d) => d.ligado);
  const diasLigados = dias.filter((d) => d.ligado).length;
  const primeiroLigado = dias.findIndex((d) => d.ligado);

  const motivoDaTrava = temProblema
    ? 'Preencha os campos com borda vermelha'
    : agendaLigada && !algumDia ? 'Ligue pelo menos um dia com horário livre' : undefined;

  const mudarDia = (dia: number, f: (d: DiaNaTela) => DiaNaTela) =>
    setDias((atual) => atual.map((d, i) => (i === dia ? f(d) : d)));

  const ligarDia = (dia: number, ligado: boolean) => mudarDia(dia, (d) => ({
    ligado,
    // Ligar um dia vazio já traz o horário comercial, para só ajustar.
    periodos: ligado && !d.periodos.length ? [{ chave: novaChave(), inicio: '09:00', fim: '18:00' }] : d.periodos,
  }));

  const mudarPeriodo = (dia: number, chave: string, campo: 'inicio' | 'fim', valor: string) =>
    mudarDia(dia, (d) => ({ ...d, periodos: d.periodos.map((p) => (p.chave === chave ? { ...p, [campo]: valor } : p)) }));

  /** O período novo começa uma hora depois do último (ou às 14h, no dia vazio). */
  const maisPeriodo = (dia: number) => mudarDia(dia, (d) => {
    const ultimo = d.periodos[d.periodos.length - 1];
    const h = ultimo && /^\d\d:\d\d$/.test(ultimo.fim) && ultimo.fim !== '00:00' ? Number(ultimo.fim.slice(0, 2)) + 1 : 14;
    const inicio = `${String(Math.min(h, 22)).padStart(2, '0')}:00`;
    const fim = `${String(Math.min(h + 2, 23)).padStart(2, '0')}:00`;
    return { ligado: true, periodos: [...d.periodos, { chave: novaChave(), inicio, fim }] };
  });

  /** Tirar o último período desliga o dia: dia ligado sem período não existe. */
  const tirarPeriodo = (dia: number, chave: string) => mudarDia(dia, (d) => {
    const periodos = d.periodos.filter((p) => p.chave !== chave);
    return { ligado: periodos.length > 0, periodos };
  });

  const usarPreset = () => setDias(diasDaTela(presetComercial()));

  /** Os períodos do primeiro dia ligado vão para os outros dias ligados. */
  const copiarParaTodos = () => {
    if (primeiroLigado < 0) return;
    const modelo = dias[primeiroLigado].periodos;
    setDias((atual) => atual.map((d, i) => (d.ligado && i !== primeiroLigado
      ? { ligado: true, periodos: modelo.map((p) => ({ ...p, chave: novaChave() })) }
      : d)));
  };

  async function salvar() {
    if (motivoDaTrava || salvando) return;
    const dados: DadosDaDisponibilidade = {
      agenda_ligada: agendaLigada,
      horarios: horariosDaTela(dias),
      duracao_min: duracao,
      intervalo_min: intervalo,
    };
    setSalvando(true);
    try {
      const salvo = await salvarDisponibilidade(usuarioId, dados, empresaId);
      invalidarDisponibilidade(qc);
      toast.success('Disponibilidade salva');
      onSalvo?.(salvo);
    } catch (e) {
      // Sem permissão ou a tabela ainda não existe: a mensagem do banco diz.
      toast.error('Não foi possível salvar a disponibilidade', { description: (e as Error)?.message });
    } finally {
      setSalvando(false);
    }
  }

  return (
    <div className="space-y-4 text-[13px] [&_.glass-input]:!rounded">
      <div className="flex items-center justify-between gap-3 rounded-lg border border-border px-3 py-2">
        <span className="flex items-center gap-1.5 font-medium text-foreground">
          Agenda ligada para o agente
          <InfoDica compacto rotulo="Sobre a agenda ligada">
            Ligada, o agente do WhatsApp pode sugerir aos clientes um dia e um horário com esta pessoa, dentro
            dos horários livres abaixo e sem bater com o que já está marcado. O agente só sugere horário de
            quem está com a agenda ligada.
          </InfoDica>
        </span>
        <Switch
          checked={agendaLigada}
          onCheckedChange={setAgendaLigada}
          aria-label="Agenda ligada para o agente"
          className="shrink-0 data-[state=checked]:bg-success"
        />
      </div>

      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="flex items-center gap-1.5 font-medium text-foreground">
            Horários livres para reunião
            <InfoDica compacto rotulo="Sobre os horários livres">
              Fora destes horários a agenda da pessoa fica trancada em cinza e ninguém marca compromisso ali
              pela grade. Dá para ter mais de um período no mesmo dia, como 09:00 às 12:00 e 14:00 às 18:00.
              Fim 00:00 quer dizer até a meia-noite.
            </InfoDica>
          </span>
          <div className="flex flex-wrap gap-1.5">
            <Button type="button" variant="outline" size="sm" className="h-8 px-2.5 text-[12.5px]" onClick={usarPreset}>
              <CalendarClock className="h-3.5 w-3.5" /> Seg a sex, 9h às 18h
            </Button>
            {/* O title mora no span: botão desligado não recebe o mouse. */}
            <span title={diasLigados < 2 ? 'Ligue pelo menos dois dias para copiar' : `Repete os horários de ${NOMES_DOS_DIAS[primeiroLigado]} nos outros dias ligados`}>
              <Button
                type="button" variant="outline" size="sm" className="h-8 px-2.5 text-[12.5px]"
                disabled={diasLigados < 2}
                onClick={copiarParaTodos}
              >
                <Copy className="h-3.5 w-3.5" /> Copiar para todos os dias
              </Button>
            </span>
          </div>
        </div>

        <ul className="divide-y divide-border/60 rounded-lg border border-border" aria-label="Dias da semana">
          {dias.map((d, dia) => (
            <li key={dia} className="flex items-start gap-3 px-3 py-2" data-dia-semana={dia}>
              <label className="flex h-8 w-[104px] shrink-0 items-center gap-2">
                <Switch
                  checked={d.ligado}
                  onCheckedChange={(v) => ligarDia(dia, v)}
                  aria-label={`${NOMES_DOS_DIAS[dia]} com horário livre`}
                  className="h-5 w-9 [&>span]:h-4 [&>span]:w-4 [&>span]:data-[state=checked]:translate-x-4"
                />
                <span className={cn('font-medium', d.ligado ? 'text-foreground' : 'text-muted-foreground')}>
                  {NOMES_DOS_DIAS[dia]}
                </span>
              </label>
              <div className="min-w-0 flex-1 space-y-1.5">
                {!d.ligado ? (
                  <p className="flex h-8 items-center text-muted-foreground">Indisponível</p>
                ) : (
                  <>
                    {d.periodos.map((p, i) => {
                      const problema = problemas[dia].get(i);
                      const vermelho = '[&_input.glass-input]:!border-destructive';
                      const inicioErrado = problema === 'incompleto' ? !/^\d\d:\d\d$/.test(p.inicio) : !!problema;
                      const fimErrado = problema === 'incompleto' ? !/^\d\d:\d\d$/.test(p.fim) : !!problema;
                      return (
                        <div
                          key={p.chave}
                          className="flex items-center gap-1.5"
                          data-periodo
                          data-problema={problema}
                          title={problema ? MOTIVO[problema] : undefined}
                        >
                          <CampoHora
                            value={p.inicio}
                            onChange={(v) => mudarPeriodo(dia, p.chave, 'inicio', v)}
                            placeholder="09:00"
                            sugestao="09:00"
                            aria-label={`Início do período de ${NOMES_DOS_DIAS[dia]}`}
                            className={cn('w-[96px] [&_input]:h-8 [&_input]:py-1 [&_input]:text-[13px]', inicioErrado && vermelho)}
                          />
                          <span className="text-muted-foreground">às</span>
                          <CampoHora
                            value={p.fim}
                            onChange={(v) => mudarPeriodo(dia, p.chave, 'fim', v)}
                            placeholder="18:00"
                            sugestao="18:00"
                            aria-label={`Fim do período de ${NOMES_DOS_DIAS[dia]}`}
                            className={cn('w-[96px] [&_input]:h-8 [&_input]:py-1 [&_input]:text-[13px]', fimErrado && vermelho)}
                          />
                          <button
                            type="button"
                            onClick={() => tirarPeriodo(dia, p.chave)}
                            title="Tirar este período"
                            aria-label={`Tirar o período de ${NOMES_DOS_DIAS[dia]}`}
                            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive"
                          >
                            <X className="h-4 w-4" />
                          </button>
                        </div>
                      );
                    })}
                    <button
                      type="button"
                      onClick={() => maisPeriodo(dia)}
                      className="inline-flex items-center gap-1 text-[12.5px] font-medium text-primary hover:underline"
                      aria-label={`Mais um período em ${NOMES_DOS_DIAS[dia]}`}
                    >
                      <Plus className="h-3.5 w-3.5" /> período
                    </button>
                  </>
                )}
              </div>
            </li>
          ))}
        </ul>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <label className="flex flex-col gap-1">
          <span className="flex items-center gap-1 text-[12.5px] font-medium text-muted-foreground">
            Duração da reunião
            <InfoDica compacto rotulo="Sobre a duração da reunião">
              O tamanho de cada horário que o agente oferece.
            </InfoDica>
          </span>
          <Selecao
            value={String(duracao)}
            onChange={(v) => setDuracao(Number(v))}
            options={opcoesDe(DURACOES, duracao)}
            busca={false}
            className="h-8 px-2 py-1 text-[13px]"
          />
        </label>
        <label className="flex flex-col gap-1">
          <span className="flex items-center gap-1 text-[12.5px] font-medium text-muted-foreground">
            Folga entre reuniões
            <InfoDica compacto rotulo="Sobre a folga entre reuniões">
              O respiro entre um horário oferecido e o seguinte.
            </InfoDica>
          </span>
          <Selecao
            value={String(intervalo)}
            onChange={(v) => setIntervalo(Number(v))}
            options={opcoesDe(FOLGAS, intervalo)}
            busca={false}
            className="h-8 px-2 py-1 text-[13px]"
          />
        </label>
      </div>

      <div className="flex flex-row gap-2 sm:justify-end">
        {onCancelar && (
          <Button type="button" variant="outline" className="h-8 flex-1 sm:flex-none" onClick={onCancelar}>
            Cancelar
          </Button>
        )}
        <Button
          type="button"
          className="h-8 flex-1 sm:flex-none"
          onClick={() => void salvar()}
          disabled={salvando || !!motivoDaTrava}
          title={salvando ? undefined : motivoDaTrava}
        >
          {salvando ? 'Salvando...' : 'Salvar'}
        </Button>
      </div>
    </div>
  );
}

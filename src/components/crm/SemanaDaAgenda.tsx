// A grade de horários da agenda comercial, no jeito do calendário do Teams
// (pedido do dono, 14/10/2026): as horas descem pela esquerda, cada dia é uma
// coluna e o compromisso ocupa a altura da duração dele. Serve ao Dia (uma
// coluna), à Semana de trabalho (segunda a sexta) e à Semana (sete dias). A
// barra de cima (Hoje, setas, mês e o modo) mora em BarraDaAgenda.
//
// - Clicar no vazio marca um compromisso naquele dia, na meia hora clicada.
// - Compromissos no mesmo horário dividem a largura da coluna, lado a lado.
// - A linha da hora atual atravessa a grade; no dia de hoje ela ganha a bolinha.
// - Os eventos da Operação ficam numa faixa "Dia todo" em cima, em cinza e só
//   para leitura: é para ninguém marcar degustação no dia em que o salão está
//   ocupado.
// - A degustação coletiva é UM bloco, e não um por cliente: o bloco abre a
//   degustação (onAbrirDegustacao), onde estão os clientes.
//
// O dia e a hora de cada compromisso saem de partesDeBrasilia, nunca do fuso do
// navegador: uma degustação às 23h30 de terça em Brasília já é quarta em UTC,
// e quem abre de Portugal tem de ver a mesma terça que o buffet combinou.
import { useEffect, useMemo, useRef, useState, type MouseEvent } from 'react';
import { Lock, MapPin } from 'lucide-react';
import { cn } from '@/lib/utils';
import {
  comQuem, degustacaoLotada, ehPresencial, hojeEmBrasilia, horaFalada, itensDaAgenda, partesDeBrasilia,
  pendentesDaDegustacao, primeiroNome, rotuloStatus, rotuloTipo, somarDias, tipoDoCompromisso,
  vagasCurtas, vagasFaladas,
  type Compromisso, type Degustacao, type EventoDaOperacao, type ItemDaAgenda,
} from '@/lib/agenda';
import { chaveDoItem, horaDosMinutos, minutosDaHora, posicionarDoDia } from '@/lib/agenda-calendario';
import { faixasFechadasDoDia, type PeriodoLivre } from '@/lib/disponibilidade';

/** Na ordem da semana da agenda: começa na segunda (getDay: 0 é domingo). */
const DIAS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
const DIAS_LONGOS = ['Domingo', 'Segunda-feira', 'Terça-feira', 'Quarta-feira', 'Quinta-feira', 'Sexta-feira', 'Sábado'];

/** Altura de uma hora na grade, em pixels. Meia hora é a menor fatia clicável. */
export const HORA_PX = 48;
/** Onde a grade abre quando hoje não está nela: o começo do expediente. */
const HORA_DE_ABRIR = 8;

/** "2026-09-29" vira "29/09". */
const diaMes = (data: string) => `${data.slice(8, 10)}/${data.slice(5, 7)}`;

/** O dia da semana de uma data AAAA-MM-DD, sem passar pelo fuso do navegador. */
const diaDaSemana = (data: string) => new Date(`${data}T12:00:00Z`).getUTCDay();

/** "ter 29/09": o nome do dia na tela e no leitor de tela. */
const rotuloDoDia = (data: string) => `${DIAS[diaDaSemana(data)]} ${diaMes(data)}`;

const instante = (iso: string) => new Date(iso).getTime();

/** Os minutos de agora em Brasília, relidos a cada minuto (a linha da hora anda). */
function useMinutoDeBrasilia() {
  const [agora, setAgora] = useState(() => new Date());
  useEffect(() => {
    const id = window.setInterval(() => setAgora(new Date()), 60_000);
    return () => window.clearInterval(id);
  }, []);
  const partes = partesDeBrasilia(agora);
  return { hoje: partes.data, minutos: minutosDaHora(partes.hora) };
}

interface DoDia { eventos: EventoDaOperacao[]; itens: ItemDaAgenda[] }

export default function SemanaDaAgenda({
  compromissos, degustacoes, eventos, dias, onAbrir, onAbrirDegustacao, onNovo, nomeDoUsuario, meuUsuarioId,
  disponibilidade = null,
}: {
  compromissos: Compromisso[];
  /** As degustações do período, já filtradas: a coletiva vira um bloco só. */
  degustacoes: Degustacao[];
  eventos: EventoDaOperacao[];
  /** Os dias das colunas, AAAA-MM-DD, na ordem: um (Dia), cinco ou sete. */
  dias: string[];
  onAbrir: (c: Compromisso) => void;
  /** O bloco da coletiva abre a degustação, e não um cliente dela. */
  onAbrirDegustacao: (d: Degustacao) => void;
  /** Sem ele, o vazio da grade não marca nada (quem só vê). */
  onNovo?: (data: string, hora: string) => void;
  nomeDoUsuario: (id: string | null) => string;
  meuUsuarioId: string | null;
  /**
   * A disponibilidade da UMA pessoa mostrada (pedido da dona, 19/10/2026):
   * fora dos horários livres dela a grade fica trancada em cinza, como no
   * Teams, e o clique ali não marca compromisso. Com a equipe toda, ou com
   * quem não salvou horário nenhum, nada fica cinza.
   */
  disponibilidade?: { nome: string; horarios: PeriodoLivre[] } | null;
}) {
  const { hoje, minutos: minutoAgora } = useMinutoDeBrasilia();
  const rolagem = useRef<HTMLDivElement>(null);

  const porDia = useMemo(() => {
    const m = new Map<string, DoDia>(dias.map((d) => [d, { eventos: [], itens: [] }]));
    // A RPC devolve a data pura; o slice aguenta se um dia vier com hora junto.
    for (const e of eventos) m.get((e.data ?? '').slice(0, 10))?.eventos.push(e);
    // Os clientes da coletiva entram no item dela; o dia é o da degustação.
    for (const i of itensDaAgenda(compromissos, degustacoes)) m.get(partesDeBrasilia(i.inicio).data)?.itens.push(i);
    for (const v of m.values()) {
      // Pelo instante, e não pelo texto: o banco pode devolver fusos diferentes.
      v.itens.sort((a, b) => instante(a.inicio) - instante(b.inicio));
      v.eventos.sort((a, b) => (a.hora_inicio ?? '99').localeCompare(b.hora_inicio ?? '99'));
    }
    return m;
  }, [dias, eventos, compromissos, degustacoes]);

  const temHoje = dias.includes(hoje);

  // Ao abrir (e ao trocar de período), a grade rola até uma hora antes de
  // agora, quando hoje está nela, ou até o começo do expediente.
  const chaveDoPeriodo = `${dias[0]}|${dias.length}`;
  useEffect(() => {
    const alvo = temHoje ? Math.max(0, minutoAgora - 60) : HORA_DE_ABRIR * 60;
    if (rolagem.current) rolagem.current.scrollTop = (alvo / 60) * HORA_PX;
    // Só quando o período muda: rolar a cada minuto tiraria a tela da mão de quem usa.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chaveDoPeriodo]);

  const temEventos = dias.some((d) => (porDia.get(d)?.eventos.length ?? 0) > 0);
  // A primeira coluna é a das horas; as outras dividem o resto igualmente. No
  // celular a semana rola de lado, com um mínimo legível por dia.
  const colunas = { gridTemplateColumns: `56px repeat(${dias.length}, minmax(${dias.length > 1 ? '96px' : '0'}, 1fr))` };

  // As faixas trancadas de cada coluna, pelo dia da semana dela.
  const fechadasPorDia = useMemo(() => {
    const m = new Map<string, Array<{ inicio: number; fim: number }>>();
    if (!disponibilidade?.horarios.length) return m;
    for (const d of dias) m.set(d, faixasFechadasDoDia(disponibilidade.horarios, diaDaSemana(d)));
    return m;
  }, [dias, disponibilidade]);
  const fechado = (dia: string, min: number) =>
    (fechadasPorDia.get(dia) ?? []).some((f) => f.inicio <= min && min < f.fim);
  const tituloFechado = disponibilidade ? `Fora do horário livre de ${primeiroNome(disponibilidade.nome) || disponibilidade.nome}` : '';

  const marcar = (dia: string, e: MouseEvent<HTMLElement>) => {
    if (!onNovo) return;
    const caixa = e.currentTarget.getBoundingClientRect();
    const meiaHora = Math.floor(((e.clientY - caixa.top) / HORA_PX) * 2);
    const min = Math.min(23 * 60 + 30, Math.max(0, meiaHora * 30));
    // O horário trancado em cinza não marca compromisso pela grade.
    if (fechado(dia, min)) return;
    onNovo(dia, horaDosMinutos(min));
  };

  const pecas = { nomeDoUsuario, meuUsuarioId };

  return (
    <div className="overflow-hidden rounded-xl border border-border bg-background">
      <div
        ref={rolagem}
        className="relative max-h-[calc(100dvh-15rem)] min-h-[420px] overflow-auto overscroll-contain"
        data-testid="grade-da-agenda"
      >
        <div className={cn(dias.length > 1 && 'min-w-[600px] lg:min-w-0')}>
          {/* O cabeçalho dos dias fica parado em cima ao rolar as horas. */}
          <div className="sticky top-0 z-20 grid border-b border-border bg-background" style={colunas}>
            <div className="border-r border-border" />
            {dias.map((d) => {
              const ehHoje = d === hoje;
              return (
                <div
                  key={d}
                  className={cn('min-w-0 border-r border-border px-2 pb-1.5 pt-2 last:border-r-0', ehHoje && 'border-t-2 border-t-primary')}
                >
                  <span className={cn('block text-[22px] font-semibold leading-none tabular-nums', ehHoje ? 'text-primary' : 'text-foreground')}>
                    {Number(d.slice(8, 10))}
                  </span>
                  <span className={cn('mt-1 block truncate text-[12px]', ehHoje ? 'font-medium text-primary' : 'text-muted-foreground')}>
                    {DIAS_LONGOS[diaDaSemana(d)]}
                  </span>
                </div>
              );
            })}
          </div>

          {/* A faixa "Dia todo": os eventos da Operação, só para leitura. */}
          {temEventos && (
            <div className="grid border-b border-border bg-muted/20" style={colunas}>
              <div className="border-r border-border px-1.5 py-1.5 text-right text-[10.5px] leading-tight text-muted-foreground">
                Dia todo
              </div>
              {dias.map((d) => (
                <div key={d} className="min-w-0 space-y-1 border-r border-border p-1 last:border-r-0">
                  {(porDia.get(d)?.eventos ?? []).map((e) => <Evento key={e.id} evento={e} />)}
                </div>
              ))}
            </div>
          )}

          {/* As horas e as colunas dos dias. */}
          <div className="relative grid" style={{ ...colunas, height: 24 * HORA_PX }}>
            <div className="relative border-r border-border" aria-hidden>
              {Array.from({ length: 23 }, (_, i) => i + 1).map((h) => (
                <span
                  key={h}
                  className="absolute right-2 -translate-y-1/2 text-[11px] tabular-nums text-muted-foreground"
                  style={{ top: h * HORA_PX }}
                >
                  {h}h
                </span>
              ))}
            </div>

            {dias.map((d) => {
              const doDia = porDia.get(d) ?? { eventos: [], itens: [] };
              const posicionados = posicionarDoDia(doDia.itens, d);
              const ehHoje = d === hoje;
              const rotulo = rotuloDoDia(d);
              return (
                <section
                  key={d}
                  aria-label={rotulo}
                  data-dia={d}
                  onClick={(e) => marcar(d, e)}
                  title={onNovo ? 'Clique para marcar um compromisso neste horário' : undefined}
                  className={cn(
                    'relative min-w-0 border-r border-border last:border-r-0',
                    onNovo && 'cursor-pointer',
                    ehHoje && 'bg-primary/[0.03]',
                  )}
                  style={{
                    // A linha cheia é a hora; a fraca, a meia hora.
                    backgroundImage:
                      'linear-gradient(to bottom, hsl(var(--border)) 1px, transparent 1px),'
                      + 'linear-gradient(to bottom, hsl(var(--border) / 0.45) 1px, transparent 1px)',
                    backgroundSize: `100% ${HORA_PX}px, 100% ${HORA_PX}px`,
                    backgroundPosition: `0 0, 0 ${HORA_PX / 2}px`,
                  }}
                >
                  {/* Fora do horário livre: cinza listrado com o cadeado, por
                      baixo dos compromissos (que continuam abrindo). O clique
                      aqui não marca nada e o title diz por quê. */}
                  {(fechadasPorDia.get(d) ?? []).map((f) => (
                    <div
                      key={`fechado-${f.inicio}`}
                      data-fechado={`${horaDosMinutos(f.inicio)}-${horaDosMinutos(Math.min(f.fim, 24 * 60 - 1))}`}
                      title={tituloFechado}
                      aria-label={`${tituloFechado}, das ${horaFalada(horaDosMinutos(f.inicio))} às ${f.fim >= 24 * 60 ? '24h' : horaFalada(horaDosMinutos(f.fim))}`}
                      onClick={(e) => e.stopPropagation()}
                      className="absolute inset-x-0 z-[5] cursor-not-allowed bg-muted/70"
                      style={{
                        top: (f.inicio / 60) * HORA_PX,
                        height: ((f.fim - f.inicio) / 60) * HORA_PX,
                        backgroundImage:
                          'repeating-linear-gradient(135deg, hsl(var(--muted-foreground) / 0.09) 0 1px, transparent 1px 8px)',
                      }}
                    >
                      {f.fim - f.inicio >= 30 && (
                        <Lock aria-hidden className="absolute right-1 top-1 h-3 w-3 text-muted-foreground/50" />
                      )}
                    </div>
                  ))}

                  {posicionados.map((p) => (
                    <div
                      key={chaveDoItem(p.item)}
                      className="absolute z-10 px-px py-px"
                      style={{
                        top: (p.inicio / 60) * HORA_PX,
                        height: ((p.fim - p.inicio) / 60) * HORA_PX,
                        left: `${(p.raia / p.raias) * 100}%`,
                        width: `${100 / p.raias}%`,
                      }}
                      // O clique no compromisso abre ele, e não marca outro em cima.
                      onClick={(e) => e.stopPropagation()}
                    >
                      {p.item.tipo === 'compromisso' ? (
                        <Bloco c={p.item.compromisso} onAbrir={onAbrir} naGrade {...pecas} />
                      ) : (
                        <BlocoDaColetiva d={p.item.degustacao} onAbrir={onAbrirDegustacao} naGrade {...pecas} />
                      )}
                    </div>
                  ))}

                  {/* A hora de agora: fraca nos outros dias, com a bolinha em hoje. */}
                  {temHoje && (
                    <div
                      aria-hidden
                      data-agora={ehHoje || undefined}
                      className="pointer-events-none absolute inset-x-0 z-[15]"
                      style={{ top: (minutoAgora / 60) * HORA_PX }}
                    >
                      <div className={cn('h-px w-full', ehHoje ? 'h-0.5 bg-terracota' : 'bg-terracota/40')} />
                      {ehHoje && <div className="absolute -left-1 -top-[3px] h-2 w-2 rounded-full bg-terracota" />}
                    </div>
                  )}
                </section>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}

/** Evento da Operação no dia: cinza, só leitura. O Mês usa o mesmo. */
export function Evento({ evento }: { evento: EventoDaOperacao }) {
  const hora = evento.hora_inicio ? horaFalada(evento.hora_inicio.slice(0, 5)) : null;
  const texto = `Evento: ${evento.nome}${hora ? ` · ${hora}` : ''}`;
  return (
    <div
      title={texto}
      className="truncate rounded-md bg-muted px-2 py-1 text-[11.5px] font-medium text-muted-foreground"
    >
      {texto}
    </div>
  );
}

/** Um compromisso no dia: a cor é a do tipo; o jeito da borda e do texto é o status. O Mês usa o mesmo. */
export function Bloco({
  c, onAbrir, nomeDoUsuario, meuUsuarioId, largo = false, naGrade = false,
}: {
  c: Compromisso;
  onAbrir: (c: Compromisso) => void;
  nomeDoUsuario: (id: string | null) => string;
  meuUsuarioId: string | null;
  /** No celular sobra largura: letra maior e tudo numa linha. */
  largo?: boolean;
  /** Na grade de horários o bloco ocupa a altura toda da duração. */
  naGrade?: boolean;
}) {
  const tipo = tipoDoCompromisso(c.tipo);
  const hora = horaFalada(partesDeBrasilia(c.inicio).hora);
  const quem = comQuem(c);
  const responsavel = primeiroNome(nomeDoUsuario(c.responsavel_usuario_id));
  const presencial = ehPresencial(c.meio);
  // O selo é para quem entra na agenda como convidado: quem é o responsável já
  // sabe que o compromisso é dele.
  const participante = !!meuUsuarioId && c.responsavel_usuario_id !== meuUsuarioId
    && (c.participantes_usuario_ids ?? []).includes(meuUsuarioId);
  const cancelado = c.status === 'cancelado';
  const avisoStatus = c.status === 'solicitado' || c.status === 'nao_compareceu' || cancelado;

  const descricao = [
    hora, rotuloTipo(c.tipo), quem, presencial ? 'presencial' : null, responsavel,
    rotuloStatus(c.status), participante ? 'você participa' : null,
  ].filter(Boolean).join(' · ');

  return (
    <button
      type="button"
      onClick={() => onAbrir(c)}
      aria-label={descricao}
      title={descricao}
      data-status={c.status}
      className={cn(
        'relative w-full min-w-0 overflow-hidden rounded-md border bg-card py-1 pl-2.5 pr-1.5 text-left leading-tight transition-colors hover:bg-muted/50',
        'focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/30',
        largo ? 'min-h-[44px] py-2 pl-3.5 text-[13.5px]' : 'text-[12px]',
        naGrade && 'flex h-full flex-col justify-start bg-primary/5 hover:bg-primary/10',
        c.status === 'solicitado' ? 'border-dashed border-foreground/40' : 'border-border',
        c.status === 'realizado' && 'opacity-50',
        c.status === 'nao_compareceu' && 'opacity-70',
        cancelado && 'opacity-60',
      )}
    >
      <span aria-hidden className={cn('absolute inset-y-0 left-0', largo ? 'w-1.5' : 'w-1', tipo?.cor ?? 'bg-muted-foreground/45')} />
      <span className={cn('flex min-w-0 items-center gap-1', cancelado && 'line-through')}>
        <span className="shrink-0 font-semibold tabular-nums text-foreground">{hora}</span>
        <span className="truncate text-foreground">{tipo?.curto ?? rotuloTipo(c.tipo)}</span>
        {presencial && <MapPin aria-hidden className={cn('shrink-0 text-muted-foreground', largo ? 'h-3.5 w-3.5' : 'h-3 w-3')} />}
        {largo && quem && <span className="truncate text-muted-foreground">· {quem}</span>}
      </span>
      {!largo && quem && (
        <span className={cn('block truncate text-muted-foreground', cancelado && 'line-through')}>{quem}</span>
      )}
      {(participante || avisoStatus || responsavel) && (
        <span className={cn('mt-0.5 flex min-w-0 flex-wrap items-center gap-1', largo ? 'text-[12px]' : 'text-[10.5px]')}>
          {participante && (
            <span className="rounded bg-primary/10 px-1 font-medium text-primary">Participante</span>
          )}
          {avisoStatus && (
            <span
              className={cn(
                'rounded px-1 font-medium',
                c.status === 'solicitado' && 'bg-warning/10 text-warning',
                c.status === 'nao_compareceu' && 'bg-destructive/10 text-destructive',
                cancelado && 'bg-muted text-muted-foreground',
              )}
            >
              {rotuloStatus(c.status)}
            </span>
          )}
          {responsavel && <span className="truncate text-muted-foreground">{responsavel}</span>}
        </span>
      )}
    </button>
  );
}

/**
 * A degustação coletiva no dia, num bloco só: hora, "Coletiva", as vagas
 * ("3 de 8"), os pedidos a confirmar e o selo de lotada. Abre a degustação,
 * onde estão os clientes. O Mês usa o mesmo no "+N mais" e no dia do celular.
 */
export function BlocoDaColetiva({
  d, onAbrir, nomeDoUsuario, meuUsuarioId, largo = false, naGrade = false,
}: {
  d: Degustacao;
  onAbrir: (d: Degustacao) => void;
  nomeDoUsuario: (id: string | null) => string;
  meuUsuarioId: string | null;
  /** No celular sobra largura: letra maior e tudo numa linha. */
  largo?: boolean;
  /** Na grade de horários o bloco ocupa a altura toda da duração. */
  naGrade?: boolean;
}) {
  const tipo = tipoDoCompromisso('degustacao_coletiva');
  const hora = horaFalada(partesDeBrasilia(d.inicio).hora);
  // Quem já teve baixa continua na vaga (inscritos): a que já passou não diz "0 de 8".
  const vagas = vagasCurtas(d);
  const responsavel = primeiroNome(nomeDoUsuario(d.responsavel_usuario_id));
  const presencial = ehPresencial(d.meio);
  // O selo é para quem entra na degustação como convidado, como no Bloco.
  const participante = !!meuUsuarioId && d.responsavel_usuario_id !== meuUsuarioId
    && (d.participantes_usuario_ids ?? []).includes(meuUsuarioId);
  const lotada = degustacaoLotada(d);
  const pedidos = d.pedidos > 0 ? `${d.pedidos} a confirmar` : null;
  // Já acabou e ninguém espera baixa: esmaece, como o compromisso realizado.
  const encerrada = pendentesDaDegustacao(d) === 0 && instante(d.fim) <= Date.now();

  const descricao = [
    hora, tipo?.label, vagasFaladas(d), presencial ? 'presencial' : null, responsavel,
    pedidos, lotada ? 'lotada' : null, participante ? 'você participa' : null,
  ].filter(Boolean).join(' · ');

  return (
    <button
      type="button"
      onClick={() => onAbrir(d)}
      aria-label={descricao}
      title={descricao}
      data-degustacao={d.id}
      className={cn(
        'relative w-full min-w-0 overflow-hidden rounded-md border border-border bg-card py-1 pl-2.5 pr-1.5 text-left leading-tight transition-colors hover:bg-muted/50',
        'focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/30',
        largo ? 'min-h-[44px] py-2 pl-3.5 text-[13.5px]' : 'text-[12px]',
        naGrade && 'flex h-full flex-col justify-start bg-primary/5 hover:bg-primary/10',
        encerrada && 'opacity-50',
      )}
    >
      <span aria-hidden className={cn('absolute inset-y-0 left-0', largo ? 'w-1.5' : 'w-1', tipo?.cor ?? 'bg-primary/55')} />
      <span className="flex min-w-0 items-center gap-1">
        <span className="shrink-0 font-semibold tabular-nums text-foreground">{hora}</span>
        <span className="truncate text-foreground">{tipo?.curto ?? 'Coletiva'}</span>
        {presencial && <MapPin aria-hidden className={cn('shrink-0 text-muted-foreground', largo ? 'h-3.5 w-3.5' : 'h-3 w-3')} />}
        {largo && <span className="shrink-0 text-muted-foreground">· {vagas}</span>}
      </span>
      {!largo && <span className="block truncate text-muted-foreground">{vagas}</span>}
      {(participante || pedidos || lotada || responsavel) && (
        <span className={cn('mt-0.5 flex min-w-0 flex-wrap items-center gap-1', largo ? 'text-[12px]' : 'text-[10.5px]')}>
          {participante && <span className="rounded bg-primary/10 px-1 font-medium text-primary">Participante</span>}
          {pedidos && <span className="rounded bg-warning/10 px-1 font-medium text-warning">{pedidos}</span>}
          {lotada && <span className="rounded bg-warning/10 px-1 font-medium text-warning">Lotada</span>}
          {responsavel && <span className="truncate text-muted-foreground">{responsavel}</span>}
        </span>
      )}
    </button>
  );
}

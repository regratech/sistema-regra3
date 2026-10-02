// A semana da agenda comercial.
//
// No computador, sete colunas (segunda a domingo); no celular, um dia por vez,
// com as setas de dia e uma faixa dos sete dias para tocar. Não é grade hora a
// hora: cada dia é uma LISTA pela hora, que é o que cabe numa tela de 375 px e
// o que a equipe lê ("o que tenho na terça").
//
// Em cima de cada dia vêm, em cinza e só para leitura, os eventos da Operação:
// é para ninguém marcar degustação no dia em que o salão está ocupado.
//
// A degustação coletiva é UM bloco no dia ("14h Coletiva · 3 de 8"), e não um
// por cliente: oito clientes às 14h enchiam a coluna e escondiam o resto do
// dia. O bloco abre a degustação (onAbrirDegustacao), onde estão os clientes.
// A coletiva sem cliente aparece também: ela já ocupa o horário de quem conduz.
//
// O dia de cada compromisso sai de partesDeBrasilia, nunca do fuso do
// navegador: uma degustação às 23h30 de terça em Brasília já é quarta em UTC,
// e quem abre de Portugal tem de ver a mesma terça que o buffet combinou.
import { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, MapPin, Plus } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { useIsMobile } from '@/hooks/use-mobile';
import {
  comQuem, degustacaoLotada, ehPresencial, hojeEmBrasilia, horaFalada, itensDaAgenda, partesDeBrasilia,
  pendentesDaDegustacao, primeiroNome, rotuloStatus, rotuloTipo, segundaDaSemana, somarDias, tipoDoCompromisso,
  vagasCurtas, vagasFaladas,
  type Compromisso, type Degustacao, type EventoDaOperacao, type ItemDaAgenda,
} from '@/lib/agenda';

/** Na ordem da semana da agenda: começa na segunda. */
const DIAS = ['seg', 'ter', 'qua', 'qui', 'sex', 'sáb', 'dom'];
const DIAS_LONGOS = ['Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado', 'Domingo'];

/** "2026-09-29" vira "29/09". */
const diaMes = (data: string) => `${data.slice(8, 10)}/${data.slice(5, 7)}`;

/** "ter 29/09": o nome do dia na tela e no leitor de tela. */
const rotuloDoDia = (data: string, i: number) => `${DIAS[i]} ${diaMes(data)}`;

const instante = (iso: string) => new Date(iso).getTime();

/** A chave do item no dia: o compromisso solto ou a degustação inteira. */
const chaveDoItem = (i: ItemDaAgenda) => (i.tipo === 'compromisso' ? i.compromisso.id : `deg-${i.degustacao.id}`);

interface DoDia { eventos: EventoDaOperacao[]; itens: ItemDaAgenda[] }

export default function SemanaDaAgenda({
  compromissos, degustacoes, eventos, segunda, onMudarSemana, onAbrir, onAbrirDegustacao, onNovo, nomeDoUsuario,
  meuUsuarioId,
}: {
  compromissos: Compromisso[];
  /** As degustações do período, já filtradas: a coletiva vira um bloco só. */
  degustacoes: Degustacao[];
  eventos: EventoDaOperacao[];
  /** AAAA-MM-DD da segunda-feira da semana mostrada. */
  segunda: string;
  onMudarSemana: (novaSegunda: string) => void;
  onAbrir: (c: Compromisso) => void;
  /** O bloco da coletiva abre a degustação, e não um cliente dela. */
  onAbrirDegustacao: (d: Degustacao) => void;
  /** Sem ele, o espaço vazio do dia não marca nada (quem só vê). */
  onNovo?: (data: string, hora: string) => void;
  nomeDoUsuario: (id: string | null) => string;
  meuUsuarioId: string | null;
}) {
  const celular = useIsMobile();
  const hoje = hojeEmBrasilia();
  const dias = useMemo(() => Array.from({ length: 7 }, (_, i) => somarDias(segunda, i)), [segunda]);

  const porDia = useMemo(() => {
    const m = new Map<string, DoDia>(dias.map((d) => [d, { eventos: [], itens: [] }]));
    // A RPC devolve a data pura; o slice aguenta se um dia vier com hora junto.
    for (const e of eventos) m.get((e.data ?? '').slice(0, 10))?.eventos.push(e);
    // Os clientes da coletiva entram no item dela; o dia é o da degustação,
    // que é o horário de todos eles.
    for (const i of itensDaAgenda(compromissos, degustacoes)) m.get(partesDeBrasilia(i.inicio).data)?.itens.push(i);
    for (const v of m.values()) {
      // Pelo instante, e não pelo texto: o banco pode devolver fusos diferentes.
      v.itens.sort((a, b) => instante(a.inicio) - instante(b.inicio));
      v.eventos.sort((a, b) => (a.hora_inicio ?? '99').localeCompare(b.hora_inicio ?? '99'));
    }
    return m;
  }, [dias, eventos, compromissos, degustacoes]);

  // O dia do celular. Escolha que caiu fora da semana mostrada (a semana mudou
  // pelo computador, ou por quem está em volta) não vale: volta para hoje,
  // quando hoje está nesta semana, ou para a segunda.
  const [escolhido, setEscolhido] = useState<string | null>(null);
  const diaVisivel = escolhido && dias.includes(escolhido)
    ? escolhido
    : dias.includes(hoje) ? hoje : dias[0];

  const irParaDia = (d: string) => {
    setEscolhido(d);
    const s = segundaDaSemana(d);
    if (s !== segunda) onMudarSemana(s);
  };

  const irParaHoje = () => {
    setEscolhido(hoje);
    const s = segundaDaSemana(hoje);
    if (s !== segunda) onMudarSemana(s);
  };

  const pecas = { nomeDoUsuario, meuUsuarioId };
  const item = (i: ItemDaAgenda, largo = false) => (i.tipo === 'compromisso'
    ? <Bloco key={chaveDoItem(i)} c={i.compromisso} largo={largo} onAbrir={onAbrir} {...pecas} />
    : (
      <BlocoDaColetiva key={chaveDoItem(i)} d={i.degustacao} largo={largo} onAbrir={onAbrirDegustacao} {...pecas} />
    ));

  if (celular) {
    const i = dias.indexOf(diaVisivel);
    const doDia = porDia.get(diaVisivel) ?? { eventos: [], itens: [] };
    const perto = diaVisivel === hoje ? 'Hoje'
      : diaVisivel === somarDias(hoje, 1) ? 'Amanhã'
        : diaVisivel === somarDias(hoje, -1) ? 'Ontem' : null;

    return (
      <div className="space-y-3">
        <div className="flex items-center gap-2">
          <Button
            variant="outline" size="icon" className="h-11 w-11 shrink-0"
            aria-label="Dia anterior" onClick={() => irParaDia(somarDias(diaVisivel, -1))}
          >
            <ChevronLeft />
          </Button>
          <div className="min-w-0 flex-1 text-center">
            <p className="text-[15px] font-semibold text-foreground">{DIAS_LONGOS[i]} {diaMes(diaVisivel)}</p>
            {perto && <p className="text-[12px] text-muted-foreground">{perto}</p>}
          </div>
          <Button variant="outline" className="h-11 shrink-0 px-3" onClick={irParaHoje}>Hoje</Button>
          <Button
            variant="outline" size="icon" className="h-11 w-11 shrink-0"
            aria-label="Dia seguinte" onClick={() => irParaDia(somarDias(diaVisivel, 1))}
          >
            <ChevronRight />
          </Button>
        </div>

        {/* A faixa dos sete dias: 49 px cada numa tela de 375, sem rolar de lado. */}
        <div className="grid grid-cols-7 gap-1">
          {dias.map((d, j) => {
            const qtd = porDia.get(d)?.itens.length ?? 0;
            const ativo = d === diaVisivel;
            return (
              <button
                key={d}
                type="button"
                aria-pressed={ativo}
                aria-label={`${rotuloDoDia(d, j)}${qtd ? `, ${qtd} ${qtd === 1 ? 'compromisso' : 'compromissos'}` : ''}`}
                onClick={() => irParaDia(d)}
                className={cn(
                  'flex h-14 min-w-0 flex-col items-center justify-center gap-0.5 rounded-lg border text-[12px] transition-colors',
                  ativo ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-background text-foreground',
                  !ativo && d === hoje && 'border-primary/60 text-primary',
                )}
              >
                <span className={cn(!ativo && 'text-muted-foreground')}>{DIAS[j]}</span>
                <span className="text-[14px] font-semibold leading-none">{Number(d.slice(8, 10))}</span>
                <span
                  aria-hidden
                  className={cn('h-1 w-1 rounded-full', qtd ? (ativo ? 'bg-primary-foreground' : 'bg-primary') : 'bg-transparent')}
                />
              </button>
            );
          })}
        </div>

        <section aria-label={rotuloDoDia(diaVisivel, i)} className="flex min-h-[40vh] flex-col gap-1.5">
          {doDia.eventos.map((e) => <Evento key={e.id} evento={e} />)}
          {doDia.itens.map((i) => item(i, true))}
          {!doDia.eventos.length && !doDia.itens.length && (
            <p className="py-6 text-center text-[13px] text-muted-foreground">Nada marcado neste dia</p>
          )}
          {onNovo && (
            <button
              type="button"
              onClick={() => onNovo(diaVisivel, '10:00')}
              className="flex min-h-[44px] w-full flex-1 items-start justify-center gap-1.5 rounded-lg border border-dashed border-border pt-3 text-[13px] font-medium text-muted-foreground transition-colors hover:bg-muted/40"
            >
              <Plus className="h-4 w-4" /> Novo compromisso
            </button>
          )}
        </section>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        <Button
          variant="outline" size="icon" aria-label="Semana anterior"
          onClick={() => onMudarSemana(somarDias(segunda, -7))}
        >
          <ChevronLeft />
        </Button>
        <Button variant="outline" onClick={irParaHoje}>Hoje</Button>
        <Button
          variant="outline" size="icon" aria-label="Semana seguinte"
          onClick={() => onMudarSemana(somarDias(segunda, 7))}
        >
          <ChevronRight />
        </Button>
        <span className="ml-1 text-[14px] font-medium text-foreground">
          {diaMes(dias[0])} a {diaMes(dias[6])}
        </span>
      </div>

      <div className="grid grid-cols-7 gap-px overflow-hidden rounded-xl border border-border bg-border">
        {dias.map((d, i) => {
          const doDia = porDia.get(d) ?? { eventos: [], itens: [] };
          const ehHoje = d === hoje;
          const rotulo = rotuloDoDia(d, i);
          return (
            <section key={d} aria-label={rotulo} className="flex min-h-[340px] min-w-0 flex-col bg-background">
              <div className={cn('flex items-baseline justify-between border-b border-border px-2 py-1.5', ehHoje && 'bg-primary/5')}>
                <span className={cn('text-[12px]', ehHoje ? 'font-medium text-primary' : 'text-muted-foreground')}>
                  {DIAS[i]}
                </span>
                <span
                  className={cn(
                    'text-[14px] font-semibold tabular-nums',
                    ehHoje ? 'rounded-full bg-primary px-1.5 text-primary-foreground' : 'text-foreground',
                  )}
                >
                  {Number(d.slice(8, 10))}
                </span>
              </div>
              <div className="flex flex-1 flex-col gap-1 p-1.5">
                {doDia.eventos.map((e) => <Evento key={e.id} evento={e} />)}
                {doDia.itens.map((i) => item(i))}
                {onNovo ? (
                  // O espaço que sobra no dia é o botão de marcar: um clique no
                  // vazio abre o compromisso novo às 10h daquele dia.
                  <button
                    type="button"
                    aria-label={`Novo compromisso em ${rotulo}`}
                    title="Novo compromisso"
                    onClick={() => onNovo(d, '10:00')}
                    className="group flex min-h-[36px] w-full flex-1 items-start justify-center rounded-md pt-1 transition-colors hover:bg-muted/40 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
                  >
                    <Plus className="h-4 w-4 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100" />
                  </button>
                ) : (
                  <div className="flex-1" />
                )}
              </div>
            </section>
          );
        })}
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
  c, onAbrir, nomeDoUsuario, meuUsuarioId, largo = false,
}: {
  c: Compromisso;
  onAbrir: (c: Compromisso) => void;
  nomeDoUsuario: (id: string | null) => string;
  meuUsuarioId: string | null;
  /** No celular sobra largura: letra maior e tudo numa linha. */
  largo?: boolean;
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
  d, onAbrir, nomeDoUsuario, meuUsuarioId, largo = false,
}: {
  d: Degustacao;
  onAbrir: (d: Degustacao) => void;
  nomeDoUsuario: (id: string | null) => string;
  meuUsuarioId: string | null;
  /** No celular sobra largura: letra maior e tudo numa linha. */
  largo?: boolean;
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

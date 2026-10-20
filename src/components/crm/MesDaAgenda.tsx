// O mês da agenda comercial.
//
// No computador, a grade do mês inteiro na altura da tela: as semanas dividem
// o espaço que sobra embaixo do cabeçalho, e cada dia mostra quantos
// compromissos couberem, com "+N" para o resto (o "+N" abre a lista do dia).
// No celular, a grade vira bolinhas e o dia tocado aparece embaixo, como na
// Semana.
//
// Começa na segunda, igual à Semana da agenda. Os dias dos meses vizinhos
// completam as semanas em cinza, com os compromissos deles.
//
// A degustação coletiva é uma linha só, como na Semana ("14h Coletiva · 3 de
// 8"): na conta de quantos cabem, no "+N" e nas bolinhas do celular ela vale
// um, por mais clientes que tenha. O resumo do mês, esse sim, conta os
// clientes: cada um é um compromisso com o status dele.
//
// O dia de cada compromisso sai de partesDeBrasilia, nunca do fuso do
// navegador (ver SemanaDaAgenda).
import { useLayoutEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react';
import { ChevronDown, ChevronLeft, ChevronRight, MapPin, Plus } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { useIsMobile } from '@/hooks/use-mobile';
import { Bloco, BlocoDaColetiva, Evento } from '@/components/crm/SemanaDaAgenda';
import {
  comQuem, degustacaoLotada, ehPresencial, hojeEmBrasilia, horaFalada, itensDaAgenda, nomeDoMes, partesDeBrasilia,
  pendentesDaDegustacao, primeiroDoMes, primeiroNome, rotuloStatus, rotuloTipo, semanasDoMes, somarMeses,
  STATUS_COMPROMISSO, tipoDoCompromisso, vagasCurtas, vagasFaladas,
  type Compromisso, type Degustacao, type EventoDaOperacao, type ItemDaAgenda,
} from '@/lib/agenda';

const DIAS = ['seg', 'ter', 'qua', 'qui', 'sex', 'sáb', 'dom'];

// As medidas da grade no computador. Tudo em px de propósito: a raiz do app é
// de 15px, então h-5 não mede 20. A conta de quantos cabem por dia usa estas
// mesmas: se mudar a classe, muda aqui.
/** Cabeçalho dos dias da semana. */
const CABECALHO = 34;
/** A borda da grade, em cima e embaixo. */
const BORDA = 2;
/** A linha fina entre as semanas (o gap da grade). */
const VAO = 1;
/** O número do dia no alto da célula (h-[26px]). */
const TOPO_DA_CELULA = 26;
/** Uma linha de compromisso (h-[20px]). */
const ITEM = 20;
/** O espaço entre as linhas (gap-[2px]). */
const ENTRE = 2;
/** O respiro no pé da célula (pb-[4px]). */
const PE = 4;
/** O respiro embaixo da grade (o pb-6 da página). */
const FOLGA = 24;

/** Quantas linhas cabem numa célula desta altura. */
const cabemNa = (celula: number) => Math.floor((celula - TOPO_DA_CELULA - PE + ENTRE) / (ITEM + ENTRE));

/** A menor grade que ainda mostra uma linha por dia; abaixo disto a página rola. */
const pisoDa = (semanas: number) => CABECALHO + BORDA + semanas * (TOPO_DA_CELULA + ITEM + PE + VAO);
/** Sem medida (teste, primeira pintura): quantos mostrar por dia. */
const CAPACIDADE_PADRAO = 3;

const diaMes = (data: string) => `${data.slice(8, 10)}/${data.slice(5, 7)}`;
const instante = (iso: string) => new Date(iso).getTime();

/** A chave do item no dia: o compromisso solto ou a degustação inteira. */
const chaveDoItem = (i: ItemDaAgenda) => (i.tipo === 'compromisso' ? i.compromisso.id : `deg-${i.degustacao.id}`);

/** Os compromissos de um item: ele mesmo, ou os clientes da coletiva. */
const compromissosDoItem = (i: ItemDaAgenda) => (i.tipo === 'compromisso' ? [i.compromisso] : i.clientes);

interface DoDia { eventos: EventoDaOperacao[]; itens: ItemDaAgenda[] }

/** O que conta no resumo do mês, nesta ordem. */
const RESUMO: { status: Compromisso['status']; um: string; varios: string; sempre?: boolean }[] = [
  { status: 'solicitado', um: 'a confirmar', varios: 'a confirmar' },
  { status: 'confirmado', um: 'confirmado', varios: 'confirmados', sempre: true },
  { status: 'realizado', um: 'realizado', varios: 'realizados' },
  { status: 'nao_compareceu', um: 'faltou', varios: 'faltaram' },
];

/** A cor do selo do status, a mesma da Lista (STATUS_COMPROMISSO). */
const corDoStatus = (st: string) => STATUS_COMPROMISSO.find((x) => x.value === st)?.cor ?? 'bg-muted text-foreground';

export default function MesDaAgenda({
  compromissos, degustacoes, eventos, mes, onMudarMes, onAbrir, onAbrirDegustacao, onNovo, nomeDoUsuario, meuUsuarioId,
  carregando = false, semNavegacao = false,
}: {
  compromissos: Compromisso[];
  /** As degustações do período, já filtradas: a coletiva vira uma linha só. */
  degustacoes: Degustacao[];
  eventos: EventoDaOperacao[];
  /** Qualquer dia do mês mostrado (AAAA-MM-DD); vale o mês dele. */
  mes: string;
  onMudarMes: (primeiroDia: string) => void;
  onAbrir: (c: Compromisso) => void;
  /** A linha da coletiva abre a degustação, e não um cliente dela. */
  onAbrirDegustacao: (d: Degustacao) => void;
  /** Sem ele, o espaço vazio do dia não marca nada (quem só vê). */
  onNovo?: (data: string, hora: string) => void;
  nomeDoUsuario: (id: string | null) => string;
  meuUsuarioId: string | null;
  /** Mês novo chegando: o aviso fica na linha da navegação, sem empurrar a grade. */
  carregando?: boolean;
  /** A barra da agenda já tem Hoje, setas e o mês: aqui elas não se repetem. */
  semNavegacao?: boolean;
}) {
  const celular = useIsMobile();
  const hoje = hojeEmBrasilia();
  const primeiro = primeiroDoMes(mes);
  const semanas = useMemo(() => semanasDoMes(primeiro), [primeiro]);
  const prefixo = primeiro.slice(0, 7);
  const doMes = (d: string) => d.startsWith(prefixo);

  const porDia = useMemo(() => {
    const m = new Map<string, DoDia>(semanas.flat().map((d) => [d, { eventos: [], itens: [] }]));
    for (const e of eventos) m.get((e.data ?? '').slice(0, 10))?.eventos.push(e);
    for (const i of itensDaAgenda(compromissos, degustacoes)) m.get(partesDeBrasilia(i.inicio).data)?.itens.push(i);
    for (const v of m.values()) {
      v.itens.sort((a, b) => instante(a.inicio) - instante(b.inicio));
      v.eventos.sort((a, b) => (a.hora_inicio ?? '99').localeCompare(b.hora_inicio ?? '99'));
    }
    return m;
  }, [semanas, eventos, compromissos, degustacoes]);

  // O resumo conta só os dias do mês, não os vizinhos que completam a grade.
  // Da coletiva contam os clientes: é o status de cada um que diz o que falta.
  const resumo = useMemo(() => {
    const n: Record<string, number> = {};
    for (const [d, v] of porDia) {
      if (!d.startsWith(prefixo)) continue;
      for (const c of v.itens.flatMap(compromissosDoItem)) n[c.status] = (n[c.status] ?? 0) + 1;
    }
    return n;
  }, [porDia, prefixo]);

  const pecas = { onAbrir, onAbrirDegustacao, nomeDoUsuario, meuUsuarioId };

  // O dia tocado no celular. Só vale dentro do mês mostrado: trocar de mês
  // volta para hoje (se for este mês) ou para o dia 1.
  const [escolhido, setEscolhido] = useState<string | null>(null);
  const irParaHoje = () => {
    setEscolhido(hoje);
    onMudarMes(primeiroDoMes(hoje));
  };
  /** Tocar num dia cinza (do mês vizinho) leva para o mês dele, já nesse dia. */
  const escolherDia = (d: string) => {
    setEscolhido(d);
    if (!doMes(d)) onMudarMes(primeiroDoMes(d));
  };

  const navegacao = (
    <div className="flex flex-wrap items-center gap-2">
      {!semNavegacao && <NavegacaoDoMes mes={primeiro} onMudarMes={onMudarMes} onHoje={irParaHoje} />}
      {carregando && <span className="text-[12px] text-muted-foreground">Carregando o mês…</span>}
      <div className="ml-auto flex flex-wrap items-center gap-1.5">
        {RESUMO.filter((r) => r.sempre || resumo[r.status]).map((r) => {
          const n = resumo[r.status] ?? 0;
          const texto = `${n} ${n === 1 ? r.um : r.varios}`;
          return (
            <span
              key={r.status}
              title={texto}
              className={cn('inline-flex items-center rounded-full px-2.5 py-1 text-xs font-semibold', corDoStatus(r.status))}
            >
              {texto}
            </span>
          );
        })}
      </div>
    </div>
  );

  if (celular) {
    return (
      <MesNoCelular
        semanas={semanas}
        porDia={porDia}
        hoje={hoje}
        doMes={doMes}
        navegacao={navegacao}
        escolhido={escolhido && doMes(escolhido) ? escolhido : null}
        onEscolher={escolherDia}
        onNovo={onNovo}
        pecas={pecas}
      />
    );
  }

  return (
    <div className="space-y-3">
      {navegacao}
      <GradeDoMes semanas={semanas} porDia={porDia} hoje={hoje} doMes={doMes} onNovo={onNovo} pecas={pecas} />
    </div>
  );
}

type Pecas = {
  onAbrir: (c: Compromisso) => void;
  onAbrirDegustacao: (d: Degustacao) => void;
  nomeDoUsuario: (id: string | null) => string;
  meuUsuarioId: string | null;
};

/** O item no bloco da Semana (no "+N" e no dia do celular). */
function BlocoDoItem({ item, largo = false, pecas }: { item: ItemDaAgenda; largo?: boolean; pecas: Pecas }) {
  const { onAbrir, onAbrirDegustacao, ...resto } = pecas;
  return item.tipo === 'compromisso'
    ? <Bloco c={item.compromisso} largo={largo} onAbrir={onAbrir} {...resto} />
    : <BlocoDaColetiva d={item.degustacao} largo={largo} onAbrir={onAbrirDegustacao} {...resto} />;
}

// ── A navegação: setas, o mês (com a escolha do mês) e Hoje ──────────────

function NavegacaoDoMes({ mes, onMudarMes, onHoje }: { mes: string; onMudarMes: (m: string) => void; onHoje: () => void }) {
  const [aberto, setAberto] = useState(false);
  const [ano, setAno] = useState(Number(mes.slice(0, 4)));
  const mesAtivo = Number(mes.slice(5, 7));
  const anoAtivo = Number(mes.slice(0, 4));

  return (
    <div className="flex min-w-0 items-center gap-1.5">
      <Button variant="outline" size="icon" aria-label="Mês anterior" onClick={() => onMudarMes(somarMeses(mes, -1))}>
        <ChevronLeft />
      </Button>
      <Popover open={aberto} onOpenChange={(v) => { setAberto(v); if (v) setAno(anoAtivo); }}>
        <PopoverTrigger asChild>
          <Button variant="outline" className="min-w-[150px] justify-between gap-2 font-semibold" aria-label={`Escolher o mês, agora ${nomeDoMes(mes)}`}>
            {nomeDoMes(mes)}
            <ChevronDown className="h-4 w-4 opacity-60" />
          </Button>
        </PopoverTrigger>
        <PopoverContent align="start" className="w-64 p-3">
          <div className="mb-2 flex items-center justify-between">
            <button type="button" aria-label="Ano anterior" onClick={() => setAno((a) => a - 1)} className="rounded-md p-1.5 hover:bg-primary/10">
              <ChevronLeft className="h-4 w-4" />
            </button>
            <span className="text-sm font-bold text-foreground">{ano}</span>
            <button type="button" aria-label="Ano seguinte" onClick={() => setAno((a) => a + 1)} className="rounded-md p-1.5 hover:bg-primary/10">
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
          <div className="grid grid-cols-3 gap-1.5">
            {Array.from({ length: 12 }, (_, i) => {
              const alvo = `${ano}-${String(i + 1).padStart(2, '0')}-01`;
              const ativo = i + 1 === mesAtivo && ano === anoAtivo;
              return (
                <button
                  key={i}
                  type="button"
                  onClick={() => { onMudarMes(alvo); setAberto(false); }}
                  className={cn(
                    'rounded-md px-2 py-2 text-sm font-medium transition-colors',
                    ativo ? 'bg-primary text-primary-foreground' : 'text-foreground hover:bg-primary/10',
                  )}
                >
                  {nomeDoMes(alvo, true)}
                </button>
              );
            })}
          </div>
        </PopoverContent>
      </Popover>
      <Button variant="outline" size="icon" aria-label="Mês seguinte" onClick={() => onMudarMes(somarMeses(mes, 1))}>
        <ChevronRight />
      </Button>
      <Button variant="outline" onClick={onHoje}>Hoje</Button>
    </div>
  );
}

// ── Computador: a grade na altura da tela ────────────────────────────────

/**
 * A altura que sobra da grade até o pé da janela. Mede a cada pintura (o que
 * está em cima pode ter mudado de altura) e quando a janela muda. Medir de novo
 * com o mesmo resultado não pinta nada: o estado não muda.
 */
function useAlturaAtePe(ref: RefObject<HTMLElement>, piso: number) {
  const [altura, setAltura] = useState<number | null>(null);
  const medir = () => {
    const el = ref.current;
    if (!el || !window.innerHeight) return;
    const topo = el.getBoundingClientRect().top + window.scrollY;
    setAltura(Math.max(piso, Math.floor(window.innerHeight - topo - FOLGA)));
  };
  useLayoutEffect(medir);
  useLayoutEffect(() => {
    window.addEventListener('resize', medir);
    const obs = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(medir) : null;
    obs?.observe(document.body);
    return () => {
      window.removeEventListener('resize', medir);
      obs?.disconnect();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return altura;
}

function GradeDoMes({
  semanas, porDia, hoje, doMes, onNovo, pecas,
}: {
  semanas: string[][];
  porDia: Map<string, DoDia>;
  hoje: string;
  doMes: (d: string) => boolean;
  onNovo?: (data: string, hora: string) => void;
  pecas: Pecas;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const altura = useAlturaAtePe(ref, pisoDa(semanas.length));
  // A célula: tira a borda, o cabeçalho e as linhas finas entre as semanas.
  const celula = altura ? (altura - BORDA - CABECALHO - semanas.length * VAO) / semanas.length : null;
  const cabem = celula ? Math.max(1, cabemNa(celula)) : CAPACIDADE_PADRAO;

  return (
    <div
      ref={ref}
      className="grid overflow-hidden rounded-xl border border-border bg-border"
      style={{
        height: altura ?? undefined,
        gridTemplateRows: `${CABECALHO}px repeat(${semanas.length}, minmax(0, 1fr))`,
        gap: VAO,
      }}
    >
      <div className="grid grid-cols-7 gap-px">
        {DIAS.map((d, i) => (
          <div
            key={d}
            className={cn(
              'flex items-center justify-center bg-muted/50 text-[11px] font-bold uppercase tracking-wider',
              i >= 5 ? 'text-muted-foreground/60' : 'text-muted-foreground',
            )}
          >
            {d}
          </div>
        ))}
      </div>
      {semanas.map((semana) => (
        <div key={semana[0]} className="grid min-h-0 grid-cols-7 gap-px">
          {semana.map((d, i) => (
            <DiaDaGrade
              key={d}
              data={d}
              indice={i}
              doDia={porDia.get(d) ?? { eventos: [], itens: [] }}
              hoje={hoje}
              doMes={doMes(d)}
              cabem={cabem}
              onNovo={onNovo}
              pecas={pecas}
            />
          ))}
        </div>
      ))}
    </div>
  );
}

function DiaDaGrade({
  data, indice, doDia, hoje, doMes, cabem, onNovo, pecas,
}: {
  data: string;
  indice: number;
  doDia: DoDia;
  hoje: string;
  doMes: boolean;
  cabem: number;
  onNovo?: (data: string, hora: string) => void;
  pecas: Pecas;
}) {
  const rotulo = `${DIAS[indice]} ${diaMes(data)}`;
  const total = doDia.eventos.length + doDia.itens.length;
  // Não coube tudo: a última vaga vira o "+N".
  const vagas = total > cabem ? cabem - 1 : cabem;
  const eventos = doDia.eventos.slice(0, vagas);
  const itens = doDia.itens.slice(0, Math.max(0, vagas - eventos.length));
  const sobram = total - eventos.length - itens.length;
  const ehHoje = data === hoje;

  return (
    <section
      aria-label={rotulo}
      className={cn('flex min-h-0 min-w-0 flex-col overflow-hidden', doMes ? 'bg-background' : 'bg-muted/30')}
    >
      <div className="flex h-[26px] shrink-0 items-center px-1.5">
        <span
          className={cn(
            'flex h-[22px] min-w-[22px] items-center justify-center rounded-full px-1 text-[12px] font-semibold tabular-nums',
            ehHoje ? 'bg-primary text-primary-foreground shadow-sm'
              : doMes ? 'text-foreground' : 'text-muted-foreground/60',
          )}
        >
          {Number(data.slice(8, 10))}
        </span>
      </div>
      <div className="flex min-h-0 flex-1 flex-col gap-[2px] px-1 pb-[4px]">
        {eventos.map((e) => <EventoCurto key={e.id} evento={e} />)}
        {itens.map((i) => (i.tipo === 'compromisso'
          ? <LinhaDoMes key={chaveDoItem(i)} c={i.compromisso} {...pecas} />
          : <LinhaDaColetiva key={chaveDoItem(i)} d={i.degustacao} {...pecas} />))}
        {sobram > 0 && (
          <MaisDoDia rotulo={rotulo} sobram={sobram} doDia={doDia} data={data} onNovo={onNovo} pecas={pecas} />
        )}
        {onNovo ? (
          // O espaço que sobra no dia é o botão de marcar, como na Semana.
          <button
            type="button"
            aria-label={`Novo compromisso em ${rotulo}`}
            title="Novo compromisso"
            onClick={() => onNovo(data, '10:00')}
            className="group flex min-h-0 w-full flex-1 items-start justify-center rounded-md transition-colors hover:bg-muted/40 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
          >
            <Plus className="h-3.5 w-3.5 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100" />
          </button>
        ) : (
          <div className="flex-1" />
        )}
      </div>
    </section>
  );
}

/** Evento da Operação numa linha só, cinza. */
function EventoCurto({ evento }: { evento: EventoDaOperacao }) {
  const hora = evento.hora_inicio ? horaFalada(evento.hora_inicio.slice(0, 5)) : null;
  const texto = `Evento: ${evento.nome}${hora ? ` · ${hora}` : ''}`;
  return (
    <div title={texto} className="h-[20px] shrink-0 truncate rounded bg-muted px-1.5 text-[11px] font-medium leading-[20px] text-muted-foreground">
      {texto}
    </div>
  );
}

/** Um compromisso numa linha: hora, tipo e com quem. O resto vai no title. */
function LinhaDoMes({ c, onAbrir, nomeDoUsuario, meuUsuarioId }: { c: Compromisso } & Pecas) {
  const tipo = tipoDoCompromisso(c.tipo);
  const hora = horaFalada(partesDeBrasilia(c.inicio).hora);
  const quem = comQuem(c);
  const responsavel = primeiroNome(nomeDoUsuario(c.responsavel_usuario_id));
  const participante = !!meuUsuarioId && c.responsavel_usuario_id !== meuUsuarioId
    && (c.participantes_usuario_ids ?? []).includes(meuUsuarioId);
  const descricao = [
    hora, rotuloTipo(c.tipo), quem, ehPresencial(c.meio) ? 'presencial' : null, responsavel,
    rotuloStatus(c.status), participante ? 'você participa' : null,
  ].filter(Boolean).join(' · ');

  return (
    <button
      type="button"
      onClick={() => onAbrir(c)}
      aria-label={descricao}
      title={descricao}
      data-compromisso={c.id}
      data-status={c.status}
      className={cn(
        'relative flex h-[20px] w-full min-w-0 shrink-0 items-center gap-1 overflow-hidden rounded border bg-card pl-2 pr-1 text-left text-[11px] leading-none transition-colors hover:bg-muted/50',
        'focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/30',
        c.status === 'solicitado' ? 'border-dashed border-foreground/40' : 'border-border',
        c.status === 'realizado' && 'opacity-50',
        c.status === 'nao_compareceu' && 'opacity-70',
      )}
    >
      <span aria-hidden className={cn('absolute inset-y-0 left-0 w-1', tipo?.cor ?? 'bg-muted-foreground/45')} />
      <span className="shrink-0 font-semibold tabular-nums text-foreground">{hora}</span>
      <span className="min-w-0 truncate text-foreground">{tipo?.curto ?? rotuloTipo(c.tipo)}</span>
      {ehPresencial(c.meio) && <MapPin aria-hidden className="h-3 w-3 shrink-0 text-muted-foreground" />}
      {quem && <span className="min-w-0 flex-1 truncate text-muted-foreground">· {quem}</span>}
    </button>
  );
}

/**
 * A coletiva numa linha, da altura de um compromisso (h-[20px]): hora,
 * "Coletiva" e as vagas. Pedidos a confirmar, lotada e o responsável vão no
 * title, como o resto da LinhaDoMes.
 */
function LinhaDaColetiva({
  d, onAbrirDegustacao, nomeDoUsuario, meuUsuarioId,
}: { d: Degustacao } & Pecas) {
  const tipo = tipoDoCompromisso('degustacao_coletiva');
  const hora = horaFalada(partesDeBrasilia(d.inicio).hora);
  // As mesmas vagas do bloco da Semana: quem já teve baixa continua na vaga.
  const vagas = vagasCurtas(d);
  const responsavel = primeiroNome(nomeDoUsuario(d.responsavel_usuario_id));
  const participante = !!meuUsuarioId && d.responsavel_usuario_id !== meuUsuarioId
    && (d.participantes_usuario_ids ?? []).includes(meuUsuarioId);
  // Já acabou e ninguém espera baixa: esmaece, como o bloco da Semana.
  const encerrada = pendentesDaDegustacao(d) === 0 && instante(d.fim) <= Date.now();
  const descricao = [
    hora, tipo?.label, vagasFaladas(d), ehPresencial(d.meio) ? 'presencial' : null,
    responsavel, d.pedidos > 0 ? `${d.pedidos} a confirmar` : null, degustacaoLotada(d) ? 'lotada' : null,
    participante ? 'você participa' : null,
  ].filter(Boolean).join(' · ');

  return (
    <button
      type="button"
      onClick={() => onAbrirDegustacao(d)}
      aria-label={descricao}
      title={descricao}
      data-degustacao={d.id}
      className={cn(
        'relative flex h-[20px] w-full min-w-0 shrink-0 items-center gap-1 overflow-hidden rounded border border-border bg-card pl-2 pr-1 text-left text-[11px] leading-none transition-colors hover:bg-muted/50',
        'focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/30',
        encerrada && 'opacity-50',
      )}
    >
      <span aria-hidden className={cn('absolute inset-y-0 left-0 w-1', tipo?.cor ?? 'bg-primary/55')} />
      <span className="shrink-0 font-semibold tabular-nums text-foreground">{hora}</span>
      <span className="min-w-0 truncate text-foreground">{tipo?.curto ?? 'Coletiva'}</span>
      {ehPresencial(d.meio) && <MapPin aria-hidden className="h-3 w-3 shrink-0 text-muted-foreground" />}
      <span className="min-w-0 flex-1 truncate text-muted-foreground">· {vagas}</span>
    </button>
  );
}

/** O "+N": abre a lista inteira do dia, com os mesmos blocos da Semana. */
function MaisDoDia({
  rotulo, sobram, doDia, data, onNovo, pecas,
}: {
  rotulo: string;
  sobram: number;
  doDia: DoDia;
  data: string;
  onNovo?: (data: string, hora: string) => void;
  pecas: Pecas;
}) {
  const [aberto, setAberto] = useState(false);
  // Abrir um item fecha a lista do dia: o formulário ou a degustação vêm por cima.
  const doPopover: Pecas = {
    ...pecas,
    onAbrir: (c) => { setAberto(false); pecas.onAbrir(c); },
    onAbrirDegustacao: (d) => { setAberto(false); pecas.onAbrirDegustacao(d); },
  };
  return (
    <Popover open={aberto} onOpenChange={setAberto}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={`Ver os ${doDia.eventos.length + doDia.itens.length} de ${rotulo}`}
          className="h-[20px] shrink-0 rounded px-1.5 text-left text-[11px] font-semibold text-primary hover:bg-primary/10"
        >
          +{sobram} mais
        </button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        className="flex max-h-[var(--radix-popover-content-available-height)] w-72 flex-col gap-1.5 p-2"
      >
        <p className="shrink-0 px-1 text-[12.5px] font-semibold text-foreground">{rotulo}</p>
        <div className="min-h-0 flex-1 space-y-1 overflow-y-auto">
          {doDia.eventos.map((e) => <Evento key={e.id} evento={e} />)}
          {doDia.itens.map((i) => <BlocoDoItem key={chaveDoItem(i)} item={i} pecas={doPopover} />)}
        </div>
        {onNovo && (
          <Button
            variant="outline"
            className="h-9 w-full shrink-0"
            onClick={() => { setAberto(false); onNovo(data, '10:00'); }}
          >
            <Plus className="mr-1 h-4 w-4" /> Novo compromisso
          </Button>
        )}
      </PopoverContent>
    </Popover>
  );
}

// ── Celular: bolinhas no mês e o dia embaixo ─────────────────────────────

function MesNoCelular({
  semanas, porDia, hoje, doMes, navegacao, escolhido, onEscolher, onNovo, pecas,
}: {
  semanas: string[][];
  porDia: Map<string, DoDia>;
  hoje: string;
  doMes: (d: string) => boolean;
  navegacao: ReactNode;
  /** O dia tocado, já conferido: nulo quando não é deste mês. */
  escolhido: string | null;
  onEscolher: (d: string) => void;
  onNovo?: (data: string, hora: string) => void;
  pecas: Pecas;
}) {
  const dias = semanas.flat();
  const primeiro = dias.find(doMes) ?? dias[0];
  const diaVisivel = escolhido ?? (doMes(hoje) ? hoje : primeiro);

  const doDia = porDia.get(diaVisivel) ?? { eventos: [], itens: [] };
  const i = dias.indexOf(diaVisivel) % 7;

  return (
    <div className="space-y-3">
      {navegacao}
      <div className="overflow-hidden rounded-xl border border-border">
        <div className="grid grid-cols-7 border-b border-border bg-muted/50">
          {DIAS.map((d, j) => (
            <div
              key={d}
              className={cn('py-1.5 text-center text-[11px] font-bold uppercase', j >= 5 ? 'text-muted-foreground/60' : 'text-muted-foreground')}
            >
              {d.charAt(0)}
            </div>
          ))}
        </div>
        <div className="grid grid-cols-7">
          {dias.map((d, j) => {
            const v = porDia.get(d);
            const qtd = (v?.itens.length ?? 0) + (v?.eventos.length ?? 0);
            const ativo = d === diaVisivel;
            return (
              <button
                key={d}
                type="button"
                aria-pressed={ativo}
                aria-label={`${DIAS[j % 7]} ${diaMes(d)}${qtd ? `, ${qtd} ${qtd === 1 ? 'item' : 'itens'}` : ''}`}
                onClick={() => onEscolher(d)}
                className={cn(
                  'flex h-12 min-w-0 flex-col items-center justify-center gap-1 border-b border-r border-border/50 text-[13px] transition-colors [&:nth-child(7n)]:border-r-0',
                  ativo ? 'bg-primary/10' : doMes(d) ? 'bg-background' : 'bg-muted/30',
                )}
              >
                <span
                  className={cn(
                    'flex h-6 w-6 items-center justify-center rounded-full font-semibold tabular-nums',
                    d === hoje ? 'bg-primary text-primary-foreground' : doMes(d) ? 'text-foreground' : 'text-muted-foreground/60',
                  )}
                >
                  {Number(d.slice(8, 10))}
                </span>
                <span className="flex h-1.5 items-center gap-0.5">
                  {/* A coletiva é uma bolinha só, da cor dela, por mais clientes que tenha. */}
                  {(v?.itens ?? []).slice(0, 3).map((it) => (
                    <span
                      key={chaveDoItem(it)}
                      aria-hidden
                      className={cn(
                        'h-1.5 w-1.5 rounded-full',
                        tipoDoCompromisso(it.tipo === 'compromisso' ? it.compromisso.tipo : it.degustacao.tipo)?.cor ?? 'bg-muted-foreground/45',
                      )}
                    />
                  ))}
                  {!v?.itens.length && !!v?.eventos.length && <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-muted-foreground/40" />}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      <section aria-label={`${DIAS[i]} ${diaMes(diaVisivel)}`} className="flex flex-col gap-1.5">
        <p className="text-[13px] font-semibold text-foreground">
          {DIAS[i]} {diaMes(diaVisivel)}{diaVisivel === hoje ? ' · hoje' : ''}
        </p>
        {doDia.eventos.map((e) => <Evento key={e.id} evento={e} />)}
        {doDia.itens.map((i) => <BlocoDoItem key={chaveDoItem(i)} item={i} largo pecas={pecas} />)}
        {!doDia.eventos.length && !doDia.itens.length && (
          <p className="py-4 text-center text-[13px] text-muted-foreground">Nada marcado neste dia</p>
        )}
        {onNovo && (
          <button
            type="button"
            onClick={() => onNovo(diaVisivel, '10:00')}
            className="flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-lg border border-dashed border-border text-[13px] font-medium text-muted-foreground transition-colors hover:bg-muted/40"
          >
            <Plus className="h-4 w-4" /> Novo compromisso
          </button>
        )}
      </section>
    </div>
  );
}

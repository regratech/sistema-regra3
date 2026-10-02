// O painel de uma degustação (a coletiva, quase sempre): dia, hora, vagas, os
// clientes dela e as ações da degustação inteira (pôr cliente, remarcar,
// cancelar, abrir a operação).
//
// Cada cliente tem o seu compromisso e a sua baixa: o clique num cliente abre
// o compromisso dele (quem chama decide se é a baixa ou o formulário). O que
// é da degustação inteira mora aqui: remarcar leva todos os clientes e a data
// da operação junto, cancelar tira todos e apaga a operação. Quem faz isso é
// o banco (gatilhos da migração 20260928120000); a tela só chama e mostra a
// mensagem dele como veio. Depois que a degustação aconteceu, só a baixa de
// cada cliente continua: remarcar, cancelar e pôr cliente saem.
import { useRef, useState, type ReactNode } from 'react';
import { Link, useInRouterContext } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import {
  Ban, CalendarClock, ChevronDown, ClipboardList, Clock, MapPin, UserPlus, UserRound, Users,
} from 'lucide-react';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import ConfirmDialog from '@/components/ConfirmDialog';
import InfoDica from '@/components/InfoDica';
import { cn } from '@/lib/utils';
import NovaDegustacaoDialog from './NovaDegustacaoDialog';
import { useClientesDaDegustacao, useDegustacao } from '@/hooks/use-crm';
import { useEscopo } from '@/contexts/CrmEscopoContext';
import { useAcesso } from '@/hooks/use-acesso';
import { abrirOperacaoDaDegustacao, cancelarDegustacao } from '@/lib/crm-store';
import { rotuloDaEtapa } from '@/lib/crm';
import {
  STATUS_COMPROMISSO, degustacaoJaAconteceu, degustacaoLotada, diaFalado, horaFalada, partesDeBrasilia,
  pendentesDaDegustacao, rotuloMeio, somarDias, vagasFaladas,
  type Compromisso, type Degustacao,
} from '@/lib/agenda';
import { invalidarDaAgenda } from '@/lib/agenda-cache';

export interface DegustacaoPainelProps {
  /** A degustação aberta; nulo fecha o painel. */
  degustacaoId: string | null;
  onFechar: () => void;
  nomeDoUsuario: (id: string | null) => string;
  /** Abrir o compromisso de um cliente (a baixa ou o formulário: quem chama decide). */
  onAbrirCliente: (c: Compromisso) => void;
  /** Pôr mais um cliente. Sem ele (quem só vê), não há o botão. */
  onAdicionarCliente?: (d: Degustacao) => void;
}

const mensagemDoErro = (e: unknown) =>
  (e as { message?: string } | null)?.message || 'Não foi possível mudar a degustação';

/**
 * "sáb 03/10 · 14h às 16h". Perto de hoje ganha o "amanhã" na frente
 * ("amanhã, sáb 03/10"): no painel a data escrita fica sempre, porque é ela
 * que a pessoa repete para o cliente.
 */
function quandoDaDegustacao(d: Pick<Degustacao, 'inicio' | 'fim'>, hoje?: string): string {
  const ini = partesDeBrasilia(d.inicio);
  const fim = partesDeBrasilia(d.fim);
  // Com um "hoje" uma semana depois, diaFalado devolve sempre o dia da semana
  // com a data, nunca "hoje" ou "amanhã".
  const escrito = diaFalado(ini.data, somarDias(ini.data, 7));
  const relativo = diaFalado(ini.data, hoje);
  const dia = relativo === escrito ? escrito : `${relativo}, ${escrito}`;
  return `${dia} · ${horaFalada(ini.hora)} às ${horaFalada(fim.hora)}`;
}

/** Com quem: o nome do cliente ou, sem cliente, o título do negócio. */
const nomeDoCliente = (c: Compromisso) => c.cliente?.nome || c.lead?.titulo || 'Sem nome';

export default function DegustacaoPainel(props: DegustacaoPainelProps) {
  // Quem chama zera o id para fechar. Durante a animação de saída o painel
  // continua com o último, senão a caixa encolhia vazia antes de sumir.
  const ultimo = useRef<string | null>(null);
  if (props.degustacaoId) ultimo.current = props.degustacaoId;
  const id = props.degustacaoId ?? ultimo.current;

  return (
    <Dialog open={!!props.degustacaoId} onOpenChange={(v) => !v && props.onFechar()}>
      <DialogContent aria-describedby={undefined} className="max-h-[calc(100dvh-1.5rem)] overflow-y-auto sm:max-w-md">
        {/* A chave zera o painel a cada degustação (o grupo "Saíram" aberto de
            uma não sobra para a próxima). */}
        {id && <Painel key={id} id={id} {...props} />}
      </DialogContent>
    </Dialog>
  );
}

function Painel({
  id, onFechar, nomeDoUsuario, onAbrirCliente, onAdicionarCliente,
}: Omit<DegustacaoPainelProps, 'degustacaoId'> & { id: string }) {
  const qc = useQueryClient();
  const { podeEditar } = useEscopo();
  // O link da operação só aparece para quem abre Operações: para os outros,
  // a rota devolvia para longe da agenda.
  const { pode } = useAcesso();
  const { data: d, isLoading, isError } = useDegustacao(id);
  const { data: clientes } = useClientesDaDegustacao(id);
  const [remarcando, setRemarcando] = useState(false);
  const [cancelando, setCancelando] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  // Nulo: ainda ninguém mexeu, e vale o padrão (aberto só na cancelada).
  const [verSairam, setVerSairam] = useState<boolean | null>(null);

  if (!d) {
    return (
      <>
        <DialogHeader><DialogTitle>Degustação</DialogTitle></DialogHeader>
        <p className="text-[13.5px] text-muted-foreground">
          {isLoading ? 'Carregando…' : isError ? 'Não foi possível abrir a degustação' : 'Degustação não encontrada'}
        </p>
      </>
    );
  }

  const coletiva = d.tipo === 'degustacao_coletiva';
  const ativa = d.status === 'ativa';
  const lista = clientes ?? [];
  // Já aconteceu: passou do fim ou algum cliente já teve baixa (veio ou
  // faltou; a lista pode mostrar a baixa antes de a contagem voltar). Daí em
  // diante a degustação inteira não muda: cancelar apagava a operação feita e
  // o checklist dela, remarcar levava só os pendentes e pôr cliente criava um
  // confirmado no passado. Cada cliente segue com a baixa dele.
  const encerrada = degustacaoJaAconteceu(d)
    || lista.some((c) => c.status === 'realizado' || c.status === 'nao_compareceu');
  const podeMudar = podeEditar && ativa && !encerrada;
  // Abrir de novo a operação que sumiu vale mesmo depois: ela é o registro do que foi feito.
  const podeReabrir = podeEditar && ativa;
  const lotada = degustacaoLotada(d);
  const dentro = lista.filter((c) => c.status !== 'cancelado');
  const sairam = lista.filter((c) => c.status === 'cancelado');
  // Na cancelada todos saíram: a lista deles é o que sobrou para ver.
  const mostrarSairam = verSairam ?? !ativa;

  const onde = d.local?.trim() || (d.meio === 'presencial_buffet' ? 'No buffet' : rotuloMeio(d.meio));
  const responsavel = nomeDoUsuario(d.responsavel_usuario_id);

  // Vagas e clientes, os negócios que voltam para Qualificado ao cancelar e a
  // operação da degustação, que entra, muda de data ou sai de Operações.
  const invalidar = () => invalidarDaAgenda(qc);

  async function cancelar() {
    if (ocupado) return;
    setOcupado(true);
    try {
      await cancelarDegustacao(d!.id);
      invalidar();
      toast.success('Degustação cancelada');
      onFechar();
    } catch (e) {
      toast.error(mensagemDoErro(e));
    } finally {
      setOcupado(false);
    }
  }

  async function abrirOperacao() {
    if (ocupado) return;
    setOcupado(true);
    try {
      const op = await abrirOperacaoDaDegustacao(d!.id);
      invalidar();
      // Nulo: o buffet não tem dono cadastrado, e a operação não tem de quem ser.
      if (op) toast.success('A operação da degustação voltou para Operações');
      else toast.error('A operação não abriu. Confira se o buffet tem um dono cadastrado.');
    } catch (e) {
      toast.error(mensagemDoErro(e));
    } finally {
      setOcupado(false);
    }
  }

  // Cancelar tira só os pendentes: quem já teve baixa fica com ela (e aí a
  // degustação já nem se cancela). Por isso não é inscritos.
  const n = pendentesDaDegustacao(d);
  const consequencia = n === 0
    ? 'A degustação sai da agenda e a operação dela sai de Operações.'
    : n === 1
      ? 'O cliente sai da degustação, o negócio volta para Qualificado e a operação sai de Operações.'
      : `Os ${n} clientes saem da degustação, os negócios voltam para Qualificado e a operação sai de Operações.`;

  // A individual só abre a operação quando o cliente confirma: antes disso não
  // falta nada, e o botão de abrir de novo enganaria.
  const esperaConfirmar = !coletiva && d.confirmados === 0;

  return (
    <>
      <DialogHeader>
        <DialogTitle className="flex flex-wrap items-center gap-2">
          {coletiva ? 'Degustação coletiva' : 'Degustação individual'}
          {!ativa && (
            <span className="rounded-full bg-muted px-2.5 py-0.5 text-[12px] font-semibold text-muted-foreground">
              Cancelada
            </span>
          )}
        </DialogTitle>
      </DialogHeader>

      <div className="space-y-1.5 rounded-xl border border-border bg-muted/40 px-3 py-2.5">
        <Linha icone={<Clock className="h-4 w-4" />}>
          <span className="font-semibold text-foreground">{quandoDaDegustacao(d)}</span>
        </Linha>
        <Linha icone={<MapPin className="h-4 w-4" />}>{onde}</Linha>
        <Linha icone={<UserRound className="h-4 w-4" />}>
          {responsavel ? `Responsável: ${responsavel}` : 'Sem responsável'}
        </Linha>
        {coletiva && (
          <Linha icone={<Users className="h-4 w-4" />}>
            <span data-testid="vagas">{vagasFaladas(d)}</span>
            {lotada && ativa && (
              <span className="rounded-full bg-warning/10 px-2 py-0.5 text-[11.5px] font-semibold text-warning">
                Lotada
              </span>
            )}
            {d.pedidos > 0 && (
              <span className="inline-flex items-center gap-1">
                · {d.pedidos} {d.pedidos === 1 ? 'pedido esperando' : 'pedidos esperando'}
                <InfoDica rotulo="Sobre os pedidos" compacto>
                  Pedidos a confirmar (da IA, quase sempre). Eles já ocupam vaga: confirme ou cancele cada um pelo compromisso do cliente.
                </InfoDica>
              </span>
            )}
          </Linha>
        )}
        {d.observacoes && (
          <p className="pt-1 text-[12.5px] text-muted-foreground [overflow-wrap:anywhere]">{d.observacoes}</p>
        )}
      </div>

      <div className="flex min-h-[40px] flex-wrap items-center gap-2 text-[13px]">
        <ClipboardList className="h-4 w-4 shrink-0 text-muted-foreground" />
        {d.operacao_id ? (
          pode('operacoes')
            ? <LinkDaOperacao id={d.operacao_id} onAbrir={onFechar} />
            : <span className="text-muted-foreground">A operação está em Operações</span>
        ) : !ativa ? (
          <span className="text-muted-foreground">A operação saiu de Operações</span>
        ) : esperaConfirmar ? (
          <span className="text-muted-foreground">A operação abre quando o cliente confirmar</span>
        ) : podeReabrir ? (
          <Button variant="outline" className="h-10 sm:h-9" onClick={abrirOperacao} disabled={ocupado}>
            Abrir a operação de novo
          </Button>
        ) : (
          <span className="text-muted-foreground">Sem operação em Operações</span>
        )}
      </div>

      <section aria-label="Clientes da degustação" className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-[12px] font-semibold uppercase tracking-wide text-muted-foreground">Clientes</h3>
          {podeMudar && coletiva && onAdicionarCliente && (
            // O title mora no span: botão desligado não recebe o mouse
            // (pointer-events-none), e a explicação sumiria junto.
            <span className="inline-flex" title={lotada ? `A degustação está lotada: ${vagasFaladas(d)}` : undefined}>
              <Button
                variant="outline"
                className="h-10 sm:h-9"
                onClick={() => onAdicionarCliente(d)}
                disabled={lotada || ocupado}
              >
                <UserPlus /> Pôr cliente
              </Button>
            </span>
          )}
        </div>

        {dentro.length > 0 ? (
          <ul className="space-y-1.5">
            {dentro.map((c) => <LinhaDoCliente key={c.id} c={c} onAbrir={onAbrirCliente} />)}
          </ul>
        ) : (
          <p className="text-[13px] text-muted-foreground">Nenhum cliente ainda</p>
        )}

        {sairam.length > 0 && (
          <div className="pt-1">
            <button
              type="button"
              aria-expanded={mostrarSairam}
              onClick={() => setVerSairam(!mostrarSairam)}
              className="flex min-h-[40px] w-full items-center gap-1.5 text-left text-[12.5px] font-medium text-muted-foreground transition-colors hover:text-foreground"
            >
              <ChevronDown className={cn('h-4 w-4 transition-transform', !mostrarSairam && '-rotate-90')} />
              Saíram da degustação ({sairam.length})
            </button>
            {mostrarSairam && (
              <ul className="space-y-1.5 opacity-60">
                {sairam.map((c) => <LinhaDoCliente key={c.id} c={c} onAbrir={onAbrirCliente} />)}
              </ul>
            )}
          </div>
        )}
      </section>

      <DialogFooter className="flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          {podeMudar && (
            <>
              <Button variant="outline" className="h-11 flex-1 sm:h-10 sm:flex-none" onClick={() => setRemarcando(true)} disabled={ocupado}>
                <CalendarClock /> Remarcar
              </Button>
              <Button
                variant="ghost"
                className="h-11 flex-1 text-destructive hover:text-destructive sm:h-10 sm:flex-none"
                onClick={() => setCancelando(true)}
                disabled={ocupado}
              >
                <Ban /> Cancelar a degustação
              </Button>
            </>
          )}
          {podeReabrir && encerrada && (
            <span className="inline-flex items-center gap-1 text-[13px] text-muted-foreground">
              A degustação já aconteceu
              <InfoDica rotulo="Sobre a degustação que já aconteceu" compacto>
                Remarcar, cancelar e pôr cliente não valem mais. A baixa é de cada cliente, pelo compromisso dele na lista.
              </InfoDica>
            </span>
          )}
        </div>
        <Button variant="ghost" className="h-11 sm:h-10" onClick={onFechar}>
          Fechar
        </Button>
      </DialogFooter>

      {podeMudar && (
        <NovaDegustacaoDialog
          aberto={remarcando}
          onFechar={() => setRemarcando(false)}
          empresaId={d.empresa_id}
          degustacao={d}
        />
      )}

      <ConfirmDialog
        open={cancelando}
        onOpenChange={setCancelando}
        title="Cancelar a degustação?"
        description={`${consequencia}\n\nO histórico de cada cliente continua no negócio dele. Degustação cancelada não volta: para outra data, crie uma nova.`}
        confirmLabel="Cancelar a degustação"
        cancelLabel="Voltar"
        destrutiva
        onConfirm={() => void cancelar()}
      />
    </>
  );
}

function Linha({ icone, children }: { icone: ReactNode; children: ReactNode }) {
  return (
    <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] text-muted-foreground [overflow-wrap:anywhere]">
      <span className="shrink-0 text-muted-foreground">{icone}</span>
      {children}
    </p>
  );
}

function LinhaDoCliente({ c, onAbrir }: { c: Compromisso; onAbrir: (c: Compromisso) => void }) {
  const status = STATUS_COMPROMISSO.find((s) => s.value === c.status);
  const nome = nomeDoCliente(c);
  // O título do negócio só entra quando o nome já é o do cliente (senão repetia).
  const negocio = c.lead?.titulo && c.lead.titulo !== nome ? c.lead.titulo : null;
  const detalhe = [negocio, c.lead ? rotuloDaEtapa(c.lead.etapa_funil) : null].filter(Boolean).join(' · ');
  return (
    <li>
      <button
        type="button"
        data-cliente={c.id}
        onClick={() => onAbrir(c)}
        className={cn(
          'flex min-h-[48px] w-full items-center gap-3 rounded-lg border border-border px-3 py-2 text-left transition-colors',
          'hover:bg-muted focus:outline-none focus:ring-2 focus:ring-primary/30',
        )}
      >
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[13.5px] font-semibold text-foreground">{nome}</span>
          {detalhe && <span className="block truncate text-[12px] text-muted-foreground">{detalhe}</span>}
        </span>
        {c.origem === 'ia' && c.status === 'solicitado' && (
          <span className="shrink-0 rounded-full bg-petrol/10 px-2 py-0.5 text-[11.5px] font-semibold text-petrol">
            IA
          </span>
        )}
        <span className={cn('shrink-0 rounded-full px-2 py-0.5 text-[11.5px] font-semibold', status?.cor)}>
          {status?.label ?? c.status}
        </span>
      </button>
    </li>
  );
}

/**
 * O caminho para a operação da degustação. Dentro do app o painel sempre está
 * num Router (a Agenda é uma rota), e o Link troca de tela sem recarregar.
 * Fora de um Router (um teste que monta a Agenda sozinha, por exemplo) vira um
 * link comum, em vez de derrubar o painel inteiro.
 */
function LinkDaOperacao({ id, onAbrir }: { id: string; onAbrir: () => void }) {
  const noRouter = useInRouterContext();
  const destino = `/operacoes/${id}`;
  const cls = 'inline-flex min-h-[40px] items-center font-semibold text-primary underline-offset-4 hover:underline';
  return noRouter
    ? <Link to={destino} onClick={onAbrir} className={cls}>Abrir a operação</Link>
    : <a href={destino} className={cls}>Abrir a operação</a>;
}

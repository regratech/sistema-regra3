// Configurações, E-mails, Comunicados: os envios para grupos (lotes) e o
// andamento de cada um.
//
// Um lote nasce no "Enviar e-mail" da lista de usuários de um grupo e sai aos
// poucos pela Edge Function email-fila, cada vez que ela roda (agendador ou
// "Processar agora"), dentro da cota. Aqui o
// admin acompanha (quantos saíram, quantos o sistema segurou e por quê), pausa,
// retoma ou cancela. "Processar agora" roda a fila na hora e passa pelas mesmas
// travas do agendador (cota, pausa e lista de teste).
//
// Cancelar não tem volta e AVISA dos que já estão saindo: um e-mail entregue ao
// provedor não se desfaz. Dizer "cancelado" sem essa ressalva seria mentir.
import { useMemo, useState } from 'react';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import {
  ChevronDown, ChevronLeft, ChevronRight, Loader2, Pause, Play, Send, X,
} from 'lucide-react';
import ConfirmDialog from '@/components/ConfirmDialog';
import FiltroDropdown from '@/components/FiltroDropdown';
import InfoDica from '@/components/InfoDica';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { MENSAGEM_DO_MOTIVO, type MotivoDeBloqueio } from '@/lib/email-envio';
import { dataHoraDeBrasilia } from '@/lib/email-auditoria';
import {
  CHAVE_CONFIG_ENVIO, CHAVE_ENVIOS_PARA_GRUPOS, cancelarLote, listarDestinatariosDoLote, listarLotes,
  mensagemDeErroDoEnvio, pausarLote, processarFilaAgora, retomarLote,
  type DestinatarioDoLote, type FiltroDoGrupo, type LoteDeEnvio, type SituacaoDoDestinatario, type SituacaoDoLote,
} from '@/lib/email-grupo';

const LOTES_POR_PAGINA = 20;

const ROTULO_DO_FILTRO: Record<FiltroDoGrupo, string> = {
  vigentes: 'Contas com acesso agora',
  vencidos: 'Contas com acesso vencido',
  todos: 'Todas as contas do grupo',
};

/**
 * Por que a rodada parou antes de esvaziar a fila, para completar "Parou
 * porque ...". Os códigos são os da Edge Function email-fila; um desconhecido
 * aparece como veio.
 */
const PAROU_POR: Record<string, string> = {
  devolucao: 'a devolução passou do limite nas últimas 24 horas e a fila foi pausada',
  tempo: 'acabou o tempo da rodada e o que sobrou sai na próxima',
  cota: 'o provedor chegou ao limite de envios e a fila foi pausada por uma hora',
  pausa: 'a fila está pausada',
  limite_da_rodada: 'chegou ao limite por rodada',
  auditoria: 'a auditoria não gravou e a fila parou por segurança',
  configuracao: 'o provedor de e-mail não está configurado',
  provedor: 'o provedor de e-mail está com erro e a fila tenta de novo na próxima rodada',
  erro: 'deu erro no banco ou na função da fila',
};

/**
 * Paradas que pedem atenção do admin: viram toast de aviso, nunca de sucesso.
 * Tempo e limite da rodada são o ritmo normal da fila e ficam de fora.
 */
const PARADA_COM_AVISO = new Set(['devolucao', 'cota', 'pausa', 'auditoria', 'configuracao', 'provedor', 'erro']);

const ROTULO_DA_SITUACAO_DO_LOTE: Record<SituacaoDoLote, string> = {
  ativo: 'Ativo',
  pausado: 'Pausado',
  cancelado: 'Cancelado',
  concluido: 'Concluído',
};

const COR_DA_SITUACAO_DO_LOTE: Record<SituacaoDoLote, string> = {
  ativo: 'bg-primary/15 text-primary',
  pausado: 'bg-amber-500/15 text-amber-800 dark:text-amber-300',
  cancelado: 'bg-muted text-muted-foreground',
  concluido: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400',
};

const ROTULO_DA_SITUACAO: Record<SituacaoDoDestinatario, string> = {
  pendente: 'Pendente',
  enviando: 'Enviando',
  enviado: 'Enviado',
  falhou: 'Falhou',
  bloqueado: 'Bloqueado',
  incerto: 'Incerto',
  cancelado: 'Cancelado',
};

/** As mesmas cores da subaba Enviados: bloqueado âmbar (segurado de propósito), falhou vermelho. */
const COR_DA_SITUACAO: Record<SituacaoDoDestinatario, string> = {
  pendente: 'bg-muted text-muted-foreground',
  enviando: 'bg-primary/15 text-primary',
  enviado: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400',
  falhou: 'bg-destructive/15 text-destructive',
  bloqueado: 'bg-amber-500/15 text-amber-800 dark:text-amber-300',
  incerto: 'bg-orange-500/15 text-orange-700 dark:text-orange-400',
  cancelado: 'bg-muted text-muted-foreground',
};

const OPCOES_DE_SITUACAO = (Object.keys(ROTULO_DA_SITUACAO) as SituacaoDoDestinatario[])
  .map((s) => ({ value: s, label: ROTULO_DA_SITUACAO[s] }));

const PODE_TER_SAIDO = 'o e-mail pode ter saído. Não é reenviado para ninguém receber duas vezes.';

/**
 * Os motivos que só a fila grava. Os outros (endereço recusado, domínio que não
 * recebe, lista de bloqueio) já têm frase em MENSAGEM_DO_MOTIVO, a mesma da
 * auditoria.
 *
 * Alguns códigos aparecem em mais de uma situação e mudam de sentido: "sem
 * resposta do provedor" num pendente quer dizer que a fila tenta de novo; num
 * incerto, que talvez tenha saído e não volta. Por isso a frase pode depender
 * da situação, com `outra` para as demais.
 */
type FraseDoMotivo = string | (Partial<Record<SituacaoDoDestinatario, string>> & { outra: string });

const MOTIVO_DA_FILA: Record<string, FraseDoMotivo> = {
  fora_do_grupo: 'A conta saiu do grupo ou do filtro depois que o envio foi criado.',
  membro_de_equipe: 'A conta virou membro de equipe de outro buffet. O acesso dela vem do dono da equipe.',
  email_mudou: 'O e-mail da conta mudou depois que o envio foi criado. Para avisar o endereço novo, crie outro envio.',
  sem_email: 'A conta ficou sem e-mail depois que o envio foi criado.',
  link_recente: 'Um link de acesso saiu para este endereço nas últimas 24 horas. O convite espera ele vencer para não invalidar o anterior.',
  limite_do_provedor: 'O provedor chegou ao limite de envios. A fila só tenta de novo depois de uma hora.',
  fora_da_lista_de_teste: 'O endereço saiu da lista de teste depois que o envio foi criado.',
  // A fila grava este código no pendente que ela adia por causa da trava. O de
  // cima é do bloqueio, que não volta mais. Só o lote real espera a trava: o de
  // teste sai pela lista de teste e o real nunca, então a lista não entra na
  // frase. A mesma frase de FRASE_DA_FILA na email-fila.
  envio_travado: 'O envio em massa está travado. Esta mensagem só sai depois que ele for liberado.',
  provedor_sem_resposta: {
    pendente: 'O provedor não respondeu a tempo. A fila só tenta de novo depois de alguns minutos, sem mandar duas vezes.',
    outra: `O provedor não respondeu a tempo: ${PODE_TER_SAIDO}`,
  },
  erro_interno: {
    pendente: 'Deu erro antes de chamar o provedor. A fila só tenta de novo depois de alguns minutos.',
    incerto: `Deu erro depois de chamar o provedor: ${PODE_TER_SAIDO}`,
    outra: 'O envio deu erro várias vezes seguidas e a fila desistiu deste endereço.',
  },
  envio_interrompido: `A rodada da fila parou no meio do envio: ${PODE_TER_SAIDO}`,
  ja_na_fila: 'A mesma mensagem já está na fila para este endereço em outro envio. Esta cópia não sai para ninguém receber duas vezes.',
  // Só no envio da mensagem de acesso. As mesmas frases de FRASE_DA_FILA na
  // email-fila. conta_sem_acesso vem de MENSAGEM_DO_MOTIVO. conta_acesso_vencido
  // tem frase própria aqui: num envio para grupo ele quase sempre quer dizer que
  // o vínculo com ESTE grupo venceu, e a conta pode continuar entrando por outro.
  grupo_sem_tela: 'O grupo deste envio não abre nenhuma tela, então a mensagem de acesso não serve para ele.',
  conta_acesso_vencido: 'O prazo desta conta neste grupo venceu, então a mensagem de acesso não saiu.',
};

const MODELO_USADO: Record<string, string> = {
  convite: 'Convite para criar a senha',
  ampliado: 'Aviso de acesso ampliado',
  comunicado: 'Comunicado',
};

/** Por que este destinatário não recebeu (ou ainda não), em uma frase. */
function motivoDoDestinatario(d: DestinatarioDoLote): string {
  if (d.situacao === 'incerto' && !d.motivo_codigo && !d.erro) {
    return `O provedor não respondeu a tempo: ${PODE_TER_SAIDO}`;
  }
  const codigo = d.motivo_codigo ?? '';
  const daFila = MOTIVO_DA_FILA[codigo];
  const frase = typeof daFila === 'object' ? (daFila[d.situacao] ?? daFila.outra) : daFila;
  return frase ?? MENSAGEM_DO_MOTIVO[codigo as MotivoDeBloqueio] ?? d.erro ?? codigo;
}

/**
 * Mostra o motivo de quem não recebeu e também do pendente que a fila adiou com
 * motivo (link recente, limite do provedor): sem isso o admin vê "Pendente"
 * enquanto os outros já saíram, sem explicação.
 */
const mostraMotivo = (d: DestinatarioDoLote) =>
  ['bloqueado', 'falhou', 'incerto'].includes(d.situacao) || (d.situacao === 'pendente' && !!(d.motivo_codigo || d.erro));

const COR_DO_MOTIVO: Partial<Record<SituacaoDoDestinatario, string>> = {
  falhou: 'text-destructive',
  // Pendente adiado é o ritmo da fila, não um problema: cor neutra.
  pendente: 'text-muted-foreground',
};

const numero = (n: number) => n.toLocaleString('pt-BR');

/** Espaço que não quebra linha. Por código, porque o caractere cru some a olho nu e o eslint recusa. */
const NBSP = String.fromCharCode(160);

/** As contagens do lote que não são zero, em texto corrido. */
function contagensDoLote(l: LoteDeEnvio): string {
  return [
    l.pendentes && `${numero(l.pendentes)} ${l.pendentes === 1 ? 'pendente' : 'pendentes'}`,
    l.enviando && `${numero(l.enviando)} enviando`,
    l.bloqueados && `${numero(l.bloqueados)} ${l.bloqueados === 1 ? 'bloqueado' : 'bloqueados'}`,
    l.falharam && `${numero(l.falharam)} ${l.falharam === 1 ? 'falhou' : 'falharam'}`,
    l.incertos && `${numero(l.incertos)} ${l.incertos === 1 ? 'incerto' : 'incertos'}`,
    l.cancelados && `${numero(l.cancelados)} ${l.cancelados === 1 ? 'cancelado' : 'cancelados'}`,
    l.devolvidos && `${numero(l.devolvidos)} ${l.devolvidos === 1 ? 'devolvido' : 'devolvidos'}`,
  ].filter(Boolean).join(' · ');
}

const SEM_DESTINATARIOS: DestinatarioDoLote[] = [];

type Acao = { tipo: 'pausar' | 'retomar' | 'cancelar'; lote: LoteDeEnvio };

/** Os destinatários de um lote, ao expandir. */
function DestinatariosDoLote({ lote }: { lote: LoteDeEnvio }) {
  const [situacao, setSituacao] = useState<'' | SituacaoDoDestinatario>('');
  const { data = SEM_DESTINATARIOS, isLoading, isError, error } = useQuery({
    queryKey: [...CHAVE_ENVIOS_PARA_GRUPOS, 'destinatarios', lote.id],
    queryFn: () => listarDestinatariosDoLote(lote.id),
    staleTime: 0,
    retry: false,
  });
  const visiveis = useMemo(() => (situacao ? data.filter((d) => d.situacao === situacao) : data), [data, situacao]);

  if (isLoading) {
    return (
      <p className="flex items-center gap-2 py-3 text-[12.5px] text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" /> Carregando os destinatários…
      </p>
    );
  }
  if (isError) {
    return <p className="py-3 text-[12.5px] text-destructive">{mensagemDeErroDoEnvio(error)}</p>;
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="grid grid-cols-2 gap-2 sm:flex sm:items-center">
        <FiltroDropdown
          opcoes={OPCOES_DE_SITUACAO}
          valores={situacao ? [situacao] : []}
          onChange={(v) => setSituacao((v.slice(-1)[0] ?? '') as '' | SituacaoDoDestinatario)}
          rotuloTodos="Todas as situações"
          rotuloTodosCurto="Situação"
          title="Filtrar os destinatários pela situação"
          className="sm:w-48"
        />
        {/* Pode quebrar linha no celular (a meia coluna do grid não cabe "1.500
            destinatários de 2.000"), mas só entre os blocos: o espaço fixo
            (NBSP) segura número e palavra juntos. */}
        <span className="min-w-0 self-center text-right text-[12px] tabular-nums text-muted-foreground sm:ml-auto sm:whitespace-nowrap">
          {visiveis.length === 1 ? `1${NBSP}destinatário` : `${numero(visiveis.length)}${NBSP}destinatários`}
          {visiveis.length !== data.length && ` de${NBSP}${numero(data.length)}`}
        </span>
      </div>
      {!visiveis.length ? (
        <p className="py-2 text-[12.5px] text-muted-foreground">
          {data.length ? 'Ninguém nesta situação.' : 'Nenhum destinatário.'}
        </p>
      ) : (
        <ul className="max-h-80 overflow-y-auto rounded-lg border border-border bg-background/60">
          {visiveis.map((d) => {
            const motivo = mostraMotivo(d) ? motivoDoDestinatario(d) : '';
            return (
              <li key={d.email} className="flex items-start justify-between gap-2 border-b border-border/60 px-3 py-2 last:border-0">
                <div className="min-w-0 space-y-0.5">
                  <p className="text-[13px] font-medium text-foreground [overflow-wrap:anywhere]">{d.nome || d.email}</p>
                  {d.nome && <p className="text-[11.5px] text-muted-foreground [overflow-wrap:anywhere]">{d.email}</p>}
                  <p className="text-[11.5px] text-muted-foreground">
                    {[
                      d.modelo_usado ? (MODELO_USADO[d.modelo_usado] ?? d.modelo_usado) : null,
                      d.enviado_em ? `Enviado em ${dataHoraDeBrasilia(d.enviado_em)}` : null,
                      d.tentativas > 1 ? `${d.tentativas} tentativas` : null,
                    ].filter(Boolean).join(' · ')}
                  </p>
                  {motivo && (
                    <p className={cn('text-[11.5px] [overflow-wrap:anywhere]',
                      COR_DO_MOTIVO[d.situacao] ?? 'text-amber-800 dark:text-amber-300')}>
                      {motivo}
                    </p>
                  )}
                </div>
                <span className={cn('shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold', COR_DA_SITUACAO[d.situacao] ?? 'bg-muted text-muted-foreground')}>
                  {ROTULO_DA_SITUACAO[d.situacao] ?? d.situacao}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

export default function EnvioEmMassaLotes() {
  const qc = useQueryClient();
  const [pagina, setPagina] = useState(0);
  const [aberto, setAberto] = useState<string | null>(null);
  const [acao, setAcao] = useState<Acao | null>(null);
  const [agindo, setAgindo] = useState(false);
  const [processando, setProcessando] = useState(false);

  // Sem cache: quem abre quer o andamento de agora. Sem nova tentativa: com a
  // migração ainda não aplicada, o recado aparece na hora.
  const { data, isLoading, isError, error } = useQuery({
    queryKey: [...CHAVE_ENVIOS_PARA_GRUPOS, 'lista', pagina],
    queryFn: () => listarLotes(LOTES_POR_PAGINA, pagina * LOTES_POR_PAGINA),
    placeholderData: keepPreviousData,
    staleTime: 0,
    retry: false,
  });
  const linhas = data?.linhas ?? [];
  const total = data?.total ?? 0;
  const ultima = Math.max(0, Math.ceil(total / LOTES_POR_PAGINA) - 1);

  const recarregar = () => {
    qc.invalidateQueries({ queryKey: CHAVE_ENVIOS_PARA_GRUPOS });
    qc.invalidateQueries({ queryKey: CHAVE_CONFIG_ENVIO });
  };

  const processar = async () => {
    if (processando) return;
    setProcessando(true);
    try {
      const r = await processarFilaAgora();
      const parada = r.parou_por ? `Parou porque ${PAROU_POR[r.parou_por] ?? r.parou_por}.` : undefined;
      if (!r.ok) {
        const erro = r.erro || 'Não foi possível processar a fila.';
        if (parada) toast.error(erro, { description: parada });
        else toast.error(erro);
      } else {
        // A fila manda também os convites das compras: quantos eram vai entre parênteses.
        const convites = r.convites_enviados
          ? ` (${r.convites_enviados === 1 ? '1 convite de compra' : `${numero(r.convites_enviados)} convites de compra`})`
          : '';
        const partes = [
          `${numero(r.enviados ?? 0)} ${r.enviados === 1 ? 'enviado' : 'enviados'}${convites}`,
          r.bloqueados ? `${numero(r.bloqueados)} ${r.bloqueados === 1 ? 'bloqueado' : 'bloqueados'}` : null,
          r.falharam ? `${numero(r.falharam)} ${r.falharam === 1 ? 'falhou' : 'falharam'}` : null,
          r.incertos ? `${numero(r.incertos)} ${r.incertos === 1 ? 'incerto' : 'incertos'}` : null,
          r.adiados ? `${numero(r.adiados)} ${r.adiados === 1 ? 'adiado' : 'adiados'}` : null,
        ].filter(Boolean);
        // O disjuntor de devolução responde ok com zero processados: sem o aviso,
        // uma fila pausada por 24 horas apareceria como "Nada para enviar agora".
        const aviso = !!r.parou_por && PARADA_COM_AVISO.has(r.parou_por);
        const titulo = r.processados
          ? `Fila processada: ${partes.join(', ')}`
          : aviso ? 'A fila parou sem enviar' : 'Nada para enviar agora';
        if (aviso) toast.warning(titulo, { description: parada, duration: 10_000 });
        else toast.success(titulo, { description: parada });
      }
    } catch (e) {
      toast.error(mensagemDeErroDoEnvio(e));
    } finally {
      setProcessando(false);
      recarregar();
    }
  };

  const confirmar = async () => {
    const alvo = acao;
    if (!alvo || agindo) return;
    setAgindo(true);
    try {
      if (alvo.tipo === 'pausar') {
        await pausarLote(alvo.lote.id);
        toast.success('Envio pausado');
      } else if (alvo.tipo === 'retomar') {
        await retomarLote(alvo.lote.id);
        toast.success('Envio retomado');
      } else {
        const r = await cancelarLote(alvo.lote.id);
        toast.success('Envio cancelado', {
          description: r.em_andamento > 0
            ? `${r.cancelados === 1 ? '1 pendente não sai mais' : `${numero(r.cancelados)} pendentes não saem mais`}. ${r.em_andamento === 1 ? '1 e-mail já estava saindo e ainda pode chegar' : `${numero(r.em_andamento)} e-mails já estavam saindo e ainda podem chegar`}.`
            : `${r.cancelados === 1 ? '1 pendente não sai mais' : `${numero(r.cancelados)} pendentes não saem mais`}.`,
          duration: r.em_andamento > 0 ? 10_000 : undefined,
        });
      }
      // Fecha só a confirmação DESTA ação, nunca outra aberta depois.
      setAcao((atual) => (atual === alvo ? null : atual));
    } catch (e) {
      toast.error(mensagemDeErroDoEnvio(e));
    } finally {
      setAgindo(false);
      recarregar();
    }
  };

  const textoDaAcao = (a: Acao): { title: string; description: string; confirmLabel: string } => {
    const { lote } = a;
    if (a.tipo === 'pausar') {
      return {
        title: 'Pausar este envio?',
        description: `Os pendentes para ${lote.group_nome} deixam de sair até o envio ser retomado.\n\nO que já está saindo agora ainda pode chegar.`,
        confirmLabel: agindo ? 'Pausando…' : 'Pausar',
      };
    }
    if (a.tipo === 'retomar') {
      return {
        title: 'Retomar este envio?',
        description: `Os pendentes para ${lote.group_nome} voltam para a fila e saem nas próximas rodadas, dentro da cota.`,
        confirmLabel: agindo ? 'Retomando…' : 'Retomar',
      };
    }
    const pendentes = lote.pendentes === 1 ? '1 pendente não sai mais' : `${numero(lote.pendentes)} pendentes não saem mais`;
    return {
      title: 'Cancelar este envio?',
      description: `${pendentes}. Não dá para desfazer.\n\n${lote.enviando > 0
        ? `${lote.enviando === 1 ? '1 e-mail já está saindo e ainda pode chegar' : `${numero(lote.enviando)} e-mails já estão saindo e ainda podem chegar`}. O que já saiu não volta.`
        : 'O que já saiu não volta.'}`,
      confirmLabel: agindo ? 'Cancelando…' : 'Cancelar envio',
    };
  };

  return (
    <section className="glass-strong flex flex-col gap-3 rounded-2xl p-4 shadow-sm sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Send className="h-5 w-5 shrink-0 text-primary" />
          <h2 className="flex items-center gap-1.5 text-base font-semibold text-foreground">
            Envios para grupos
            <InfoDica rotulo="Sobre os envios para grupos">
              Cada envio criado na lista de usuários de um grupo fica aqui. Os e-mails ficam na fila e saem aos
              poucos cada vez que ela roda (no Processar agora ou pelo agendador, de hora em hora), dentro da
              cota. Teste quer dizer que o envio nasceu com o envio em massa travado e só vai para a lista de
              teste. Os convites das compras não aparecem aqui: eles ficam em Enviados, com a origem Automático
              do Guru ou da Kirvano.
              <br /><br />
              Bloqueado é o que o sistema segurou antes de mandar (a conta saiu do grupo, virou membro de equipe,
              perdeu o acesso ao sistema ou o endereço está na lista de bloqueio). Incerto é o que pode ter saído
              sem confirmação do provedor e não é reenviado para ninguém receber duas vezes.
              <br /><br />
              Processar agora roda a fila na hora, com as mesmas travas. Cada e-mail também aparece na subaba
              Enviados.
            </InfoDica>
          </h2>
        </div>
        <Button variant="outline" size="sm" className="h-9 gap-1.5" onClick={processar} disabled={processando}>
          {processando ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}
          {processando ? 'Processando…' : 'Processar agora'}
        </Button>
      </div>

      {isLoading && (
        <p className="flex items-center gap-2 py-4 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" /> Carregando…
        </p>
      )}
      {isError && (
        <p className="rounded-lg border border-amber-300/60 bg-amber-50/60 px-3 py-2.5 text-[13px] text-amber-800 dark:border-amber-500/30 dark:bg-amber-950/20 dark:text-amber-300">
          {mensagemDeErroDoEnvio(error)}
        </p>
      )}
      {!isLoading && !isError && !linhas.length && (
        <p className="py-4 text-sm text-muted-foreground">Nenhum envio para grupo ainda.</p>
      )}

      {!!linhas.length && (
        <ul className="rounded-xl border border-border">
          {linhas.map((l) => {
            const pct = l.total > 0 ? Math.min(100, Math.round((l.enviados / l.total) * 100)) : 0;
            const expandido = aberto === l.id;
            const contagens = contagensDoLote(l);
            return (
              <li key={l.id} className="flex flex-col gap-2 border-b border-border/60 px-3 py-3 last:border-0">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span className="min-w-0 text-[13.5px] font-medium text-foreground [overflow-wrap:anywhere]">{l.group_nome}</span>
                    <span className={cn('rounded-full px-2 py-0.5 text-[10.5px] font-semibold',
                      l.modo === 'teste' ? 'bg-amber-500/15 text-amber-800 dark:text-amber-300' : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400')}>
                      {l.modo === 'teste' ? 'Teste' : 'Real'}
                    </span>
                    <span className={cn('rounded-full px-2 py-0.5 text-[10.5px] font-semibold', COR_DA_SITUACAO_DO_LOTE[l.situacao] ?? 'bg-muted text-muted-foreground')}>
                      {ROTULO_DA_SITUACAO_DO_LOTE[l.situacao] ?? l.situacao}
                    </span>
                  </div>
                  <div className="space-y-0.5 text-[12px] text-muted-foreground [overflow-wrap:anywhere]">
                    <p>{l.nome_mensagem} · {ROTULO_DO_FILTRO[l.filtro] ?? l.filtro}</p>
                    <p className="tabular-nums">
                      Criado{l.criado_por_nome ? ` por ${l.criado_por_nome}` : ''} em {dataHoraDeBrasilia(l.criado_em)}
                    </p>
                  </div>

                  <div className="space-y-1">
                    <div
                      role="progressbar"
                      aria-label={`Enviados de ${l.group_nome}`}
                      aria-valuemin={0}
                      aria-valuemax={l.total}
                      aria-valuenow={l.enviados}
                      className="h-1.5 overflow-hidden rounded-full bg-muted"
                    >
                      <div className="h-full rounded-full bg-emerald-500 transition-[width]" style={{ width: `${pct}%` }} />
                    </div>
                    <p className="text-[11.5px] tabular-nums text-muted-foreground [overflow-wrap:anywhere]">
                      <span className="font-medium text-foreground">{numero(l.enviados)} de {numero(l.total)} enviados</span>
                      {contagens && ` · ${contagens}`}
                    </p>
                    {l.situacao === 'ativo' && l.proxima_saida && l.pendentes > 0 && (
                      <p className="text-[11.5px] tabular-nums text-muted-foreground">
                        Próxima saída a partir de {dataHoraDeBrasilia(l.proxima_saida)}
                      </p>
                    )}
                    {l.situacao === 'concluido' && l.concluido_em && (
                      <p className="text-[11.5px] tabular-nums text-muted-foreground">
                        Concluído em {dataHoraDeBrasilia(l.concluido_em)}
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <Button variant="ghost" size="sm" className="h-8 gap-1 px-2 text-[12.5px] text-muted-foreground"
                      aria-expanded={expandido}
                      onClick={() => setAberto(expandido ? null : l.id)}>
                      <ChevronDown className={cn('h-4 w-4 transition-transform', expandido && 'rotate-180')} />
                      {expandido ? 'Esconder destinatários' : 'Ver destinatários'}
                    </Button>
                    <span className="flex-1" />
                    {l.situacao === 'ativo' && (
                      <Button variant="outline" size="sm" className="h-8 gap-1.5 px-2.5 text-[12.5px]"
                        disabled={agindo} onClick={() => setAcao({ tipo: 'pausar', lote: l })}>
                        <Pause className="h-3.5 w-3.5" /> Pausar
                      </Button>
                    )}
                    {l.situacao === 'pausado' && (
                      <Button variant="outline" size="sm" className="h-8 gap-1.5 px-2.5 text-[12.5px]"
                        disabled={agindo} onClick={() => setAcao({ tipo: 'retomar', lote: l })}>
                        <Play className="h-3.5 w-3.5" /> Retomar
                      </Button>
                    )}
                    {(l.situacao === 'ativo' || l.situacao === 'pausado') && (
                      <Button variant="outline" size="sm" className="h-8 gap-1.5 px-2.5 text-[12.5px] text-destructive hover:text-destructive"
                        disabled={agindo} onClick={() => setAcao({ tipo: 'cancelar', lote: l })}>
                        <X className="h-3.5 w-3.5" /> Cancelar
                      </Button>
                    )}
                  </div>

                  {expandido && <DestinatariosDoLote lote={l} />}
                </li>
            );
          })}
        </ul>
      )}

      {total > LOTES_POR_PAGINA && (
        <div className="flex items-center justify-between gap-2 pt-1">
          <span className="text-[12px] tabular-nums text-muted-foreground">
            {pagina * LOTES_POR_PAGINA + 1} a {Math.min((pagina + 1) * LOTES_POR_PAGINA, total)} de {numero(total)}
          </span>
          <div className="flex gap-1">
            <button type="button" disabled={pagina === 0} onClick={() => setPagina(pagina - 1)}
              title="Página anterior"
              className="rounded-md border border-border p-1.5 text-muted-foreground transition-colors hover:bg-muted disabled:opacity-40">
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button type="button" disabled={pagina >= ultima} onClick={() => setPagina(pagina + 1)}
              title="Próxima página"
              className="rounded-md border border-border p-1.5 text-muted-foreground transition-colors hover:bg-muted disabled:opacity-40">
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {acao && (
        <ConfirmDialog
          open
          onOpenChange={(o) => { if (!o && !agindo) setAcao(null); }}
          {...textoDaAcao(acao)}
          // "Cancelar" já é o nome da ação: o botão de sair vira "Voltar".
          cancelLabel={acao.tipo === 'cancelar' ? 'Voltar' : 'Cancelar'}
          destrutiva={acao.tipo === 'cancelar'}
          confirmDisabled={agindo}
          fecharAoConfirmar={false}
          onConfirm={confirmar}
        />
      )}
    </section>
  );
}

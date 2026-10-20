// A baixa do compromisso em dois toques, pensada para o celular.
//
// Primeiro toque: Feito, Não compareceu ou Remarcar. Segundo toque: Salvar.
// No Feito o resultado é um chip (mais um texto livre, se quiser) e o próximo
// passo já vem sugerido: follow up por WhatsApp no próximo dia útil às 10h, na
// sequência seguinte. Quem está saindo de uma degustação com o cliente na porta
// não pode ter de preencher um formulário.
//
// A baixa em si é uma transação só no banco (public.crm_dar_baixa): grava o
// resultado, cria o próximo passo ligado a este e, na falta de uma degustação,
// devolve o negócio para Qualificado com o follow up de remarcar.
//
// Cliente de degustação coletiva: o horário é da degustação, não dele. Então
// "Remarcar" vira "Trocar de degustação" (entra em outra coletiva com vaga) e
// cancelar é tirar o cliente da degustação, deixando a vaga livre. Feito e
// Não compareceu continuam de cada cliente.
//
// "Editar compromisso" (pedido do dono, 28/09/2026) fecha a baixa e abre o
// formulário completo: quem chama decide como, pelo `onEditar`.
import { useRef, useState, type ComponentType, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import {
  AlertTriangle, ArrowRightLeft, Ban, CalendarClock, Check, ChevronRight, Mail, MapPin, MessageCircle, Pencil, Phone,
  Store, UserRound, UserX,
} from 'lucide-react';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import ConfirmDialog from '@/components/ConfirmDialog';
import InfoDica from '@/components/InfoDica';
import CampoData from '@/components/CampoData';
import CampoHora from '@/components/CampoHora';
import { cn } from '@/lib/utils';
import { AreaTexto, Campo, Grade, Selecao } from './Campos';
import { EscolhaDaColetiva } from './CompromissoForm';
import { useCompromissosDoLead } from '@/hooks/use-crm';
import { useEscopo } from '@/contexts/CrmEscopoContext';
import { darBaixa, mudarStatusCompromisso, remarcarCompromisso, salvarCompromisso } from '@/lib/crm-store';
import { horaCompleta } from '@/lib/hora';
import {
  CLASSIFICACOES, STATUS_COMPROMISSO, TIPOS_COMPROMISSO, baixaPedeProximoPasso, comQuem, diaFalado, duracaoMinutos,
  duracaoPadrao, ehDaColetiva, estaPendente, horaFalada, hojeEmBrasilia, instanteDeBrasilia, meioPadrao,
  movimentoAoFaltar, partesDeBrasilia, TIPOS_QUE_MOVEM, rotuloMeio, rotuloProximoPasso, rotuloStatus, rotuloTipo,
  somarDias, somarMinutos, tipoDoCompromisso,
  type Classificacao, type Compromisso, type Degustacao, type MeioCompromisso, type ProximaAcao,
  type SequenciaFollowUp, type TipoCompromisso,
} from '@/lib/agenda';
import { invalidarDaAgenda } from '@/lib/agenda-cache';

const RESULTADOS = ['Gostou', 'Pediu ajuste', 'Vai pensar', 'Fechou', 'Não gostou'];

type Passo = 'escolha' | 'feito' | 'faltou' | 'remarcar' | 'trocar';

/** O próximo dia útil (segunda a sexta) depois de `data`. */
function proximoDiaUtil(data: string): string {
  let dia = somarDias(data, 1);
  // Meio-dia de Brasília: longe da virada do dia em qualquer conta de fuso.
  while ([0, 6].includes(partesDeBrasilia(instanteDeBrasilia(dia, '12:00')).diaSemana)) {
    dia = somarDias(dia, 1);
  }
  return dia;
}

/** Depois de uma degustação vem o follow up 1; depois do 1 vem o 2, depois do 2 o final. */
function sequenciaSeguinte(c: Pick<Compromisso, 'tipo' | 'follow_up_seq'>): SequenciaFollowUp {
  if (c.tipo !== 'follow_up') return '1';
  if (c.follow_up_seq === '1') return '2';
  if (c.follow_up_seq === '2' || c.follow_up_seq === 'final') return 'final';
  return '1';
}

/** O fim `min` minutos depois do início, também escrito no fuso -03:00. */
function fimDepoisDe(inicio: string, min: number): string {
  const p = partesDeBrasilia(somarMinutos(inicio, min));
  return instanteDeBrasilia(p.data, p.hora);
}

const mensagemDoErro = (e: unknown) =>
  (e as { message?: string } | null)?.message || 'Não foi possível salvar';

const ehDegustacao = (t: TipoCompromisso) => t === 'degustacao_individual' || t === 'degustacao_coletiva';

/**
 * Os tipos do próximo passo. A coletiva fica de fora: o cliente entra numa
 * coletiva que já existe (degustacao_id), e crm_dar_baixa cria o próximo passo
 * sem ela, o que o banco recusa e desfaz a baixa inteira. A individual fica: o
 * banco cria a degustação dela sozinho.
 */
const TIPOS_DO_PROXIMO = TIPOS_COMPROMISSO
  .filter((t) => t.value !== 'degustacao_coletiva')
  .map((t) => ({ value: t.value, label: t.label }));

/** O ícone de cada meio, para a linha "onde" do resumo. */
const ICONE_DO_MEIO: Record<MeioCompromisso, ComponentType<{ className?: string }>> = {
  ligacao: Phone,
  whatsapp: MessageCircle,
  email: Mail,
  presencial_buffet: Store,
  presencial_fora: MapPin,
};

const comMaiuscula = (t: string) => t.charAt(0).toLocaleUpperCase('pt-BR') + t.slice(1);

/** "Follow up 2", "Degustação individual"... */
function rotuloComSequencia(c: Pick<Compromisso, 'tipo' | 'follow_up_seq'>): string {
  if (c.tipo === 'follow_up' && c.follow_up_seq) {
    return c.follow_up_seq === 'final' ? 'Follow up final' : `Follow up ${c.follow_up_seq}`;
  }
  return rotuloTipo(c.tipo);
}

export default function BaixaRapida({
  compromisso, onFechar, nomeDoUsuario, onEditar,
}: {
  compromisso: Compromisso | null;
  onFechar: () => void;
  nomeDoUsuario: (id: string | null) => string;
  /** Abre o compromisso no formulário completo. Sem ele, a baixa não oferece editar. */
  onEditar?: (c: Compromisso) => void;
}) {
  // Quem chama zera o compromisso para fechar. Durante a animação de saída o
  // painel continua com o último, senão a caixa encolhia vazia antes de sumir.
  const ultimo = useRef<Compromisso | null>(null);
  if (compromisso) ultimo.current = compromisso;
  const c = compromisso ?? ultimo.current;

  return (
    <Dialog open={!!compromisso} onOpenChange={(v) => !v && onFechar()}>
      {/* 460px: com a fonte base do app, o sm:max-w-md dava 420 e o rodapé
          (Cancelar e Editar compromisso lado a lado) não cabia. */}
      <DialogContent aria-describedby={undefined} className="max-h-[calc(100dvh-1.5rem)] overflow-y-auto sm:max-w-[460px]">
        {/* O Radix desmonta o miolo ao fechar, e a chave zera o painel a cada
            compromisso: o chip e o texto de um não sobram para o próximo. */}
        {c && <Painel key={c.id} c={c} onFechar={onFechar} nomeDoUsuario={nomeDoUsuario} onEditar={onEditar} />}
      </DialogContent>
    </Dialog>
  );
}

function Painel({
  c, onFechar, nomeDoUsuario, onEditar,
}: {
  c: Compromisso;
  onFechar: () => void;
  nomeDoUsuario: (id: string | null) => string;
  onEditar?: (c: Compromisso) => void;
}) {
  const qc = useQueryClient();
  const { podeEditar } = useEscopo();
  const [passo, setPasso] = useState<Passo>('escolha');
  const [salvando, setSalvando] = useState(false);
  const [cancelando, setCancelando] = useState(false);

  // Feito
  const [chip, setChip] = useState('');
  const [texto, setTexto] = useState('');
  const [classificacao, setClassificacao] = useState<Classificacao | ''>('');
  const [proximoLigado, setProximoLigado] = useState(false);
  const [prox, setProx] = useState<{ tipo: TipoCompromisso; data: string; hora: string }>(() => ({
    tipo: 'follow_up', data: proximoDiaUtil(hojeEmBrasilia()), hora: '10:00',
  }));

  // Remarcar
  const atual = partesDeBrasilia(c.inicio);
  const [nova, setNova] = useState({ data: atual.data, hora: atual.hora });

  // Trocar de degustação (cliente de coletiva)
  const coletiva = ehDaColetiva(c);
  const [outraColetiva, setOutraColetiva] = useState<Degustacao | null>(null);

  // O banco só dispensa o próximo passo quando o negócio já tem outro
  // compromisso futuro. Enquanto a lista não chega, vale o mais exigente.
  const { data: doNegocio } = useCompromissosDoLead(c.lead_id ?? undefined);
  const agora = Date.now();
  const temOutroFuturo = (doNegocio ?? []).some(
    (o) => o.id !== c.id && estaPendente(o.status) && new Date(o.inicio).getTime() > agora,
  );
  const etapa = c.lead?.etapa_funil ?? null;
  const pede = baixaPedeProximoPasso(c, etapa, temOutroFuturo);
  const comProximo = pede || proximoLigado;
  // Faltar só devolve para Qualificado quando o negócio não tem outra
  // degustação ou visita já confirmada à frente (a mesma regra de crm_dar_baixa).
  const temOutraVisitaFutura = (doNegocio ?? []).some(
    (o) => o.id !== c.id && o.status === 'confirmado' && TIPOS_QUE_MOVEM.includes(o.tipo) && new Date(o.inicio).getTime() > agora,
  );
  const voltaParaQualificado = movimentoAoFaltar(c.tipo, etapa) !== null && !temOutraVisitaFutura;
  const pendente = estaPendente(c.status);
  const podeAgir = podeEditar && pendente;

  const responsavel = nomeDoUsuario(c.responsavel_usuario_id);
  // "Hoje, 10h às 12h". O término só entra quando é no mesmo dia.
  const fimP = c.fim ? partesDeBrasilia(c.fim) : null;
  const quando = `${comMaiuscula(diaFalado(atual.data))}, ${horaFalada(atual.hora)}`
    + (fimP && fimP.data === atual.data && duracaoMinutos(c.inicio, c.fim) > 0 ? ` às ${horaFalada(fimP.hora)}` : '');
  // Na coletiva o meio é o da degustação: o que importa é onde ela acontece.
  const onde = coletiva ? c.local : [rotuloMeio(c.meio), c.local].filter(Boolean).join(' · ');
  const IconeDoMeio = coletiva ? MapPin : ICONE_DO_MEIO[c.meio] ?? MapPin;
  const status = STATUS_COMPROMISSO.find((st) => st.value === c.status);
  const podeAbrir = !!onEditar && (pendente ? podeEditar : true);

  const inicioDoProximo = prox.data && horaCompleta(prox.hora) ? instanteDeBrasilia(prox.data, prox.hora) : null;
  const previaDoProximo = inicioDoProximo
    ? rotuloProximoPasso(
        { tipo: prox.tipo, inicio: inicioDoProximo, follow_up_seq: prox.tipo === 'follow_up' ? sequenciaSeguinte(c) : null },
        responsavel,
      )
    : '';

  // Pedido da dona, 16/10/2026: obrigatório com borda vermelha desde a
  // abertura e o Salvar só libera preenchido. As funções de salvar continuam
  // conferindo antes de gravar.
  const PREENCHA = 'Preencha os campos com borda vermelha';
  const faltaResultado = !chip && !texto.trim();
  const proximoNoPassado = comProximo && !!inicioDoProximo && new Date(inicioDoProximo).getTime() <= Date.now();
  const faltaDiaDoProximo = comProximo && !prox.data;
  const faltaHoraDoProximo = comProximo && (!horaCompleta(prox.hora) || proximoNoPassado);
  const motivoDoFeito = faltaResultado || faltaDiaDoProximo || (comProximo && !horaCompleta(prox.hora)) ? PREENCHA
    : proximoNoPassado ? 'O próximo passo precisa ficar para depois de agora' : undefined;
  const mesmoHorario = nova.data === atual.data && nova.hora === atual.hora;
  const faltaNovoDia = !nova.data;
  const faltaNovaHora = !horaCompleta(nova.hora) || mesmoHorario;
  const motivoDaRemarcacao = faltaNovoDia || !horaCompleta(nova.hora) ? PREENCHA
    : mesmoHorario ? 'Escolha um horário diferente do atual' : undefined;
  const faltaTroca = !outraColetiva;

  const terminar = (mensagem: string) => {
    // A baixa pode mover o negócio (a falta numa degustação volta para
    // Qualificado) e tirar a operação da degustação individual.
    invalidarDaAgenda(qc);
    toast.success(mensagem);
    onFechar();
  };

  async function executar(acao: () => Promise<unknown>, mensagem: string) {
    if (salvando) return;
    setSalvando(true);
    try {
      await acao();
      terminar(mensagem);
    } catch (e) {
      toast.error(mensagemDoErro(e));
    } finally {
      setSalvando(false);
    }
  }

  function salvarFeito() {
    const resultado = [chip, texto.trim()].filter(Boolean).join(' · ');
    if (!resultado) { toast.error('Conte como foi antes de dar baixa'); return; }

    let proxima: ProximaAcao | null = null;
    if (comProximo) {
      if (!inicioDoProximo) { toast.error('Escolha o dia e a hora do próximo passo'); return; }
      if (new Date(inicioDoProximo).getTime() <= Date.now()) {
        toast.error('O próximo passo precisa ficar para depois de agora');
        return;
      }
      proxima = {
        tipo: prox.tipo,
        meio: meioPadrao(prox.tipo),
        inicio: inicioDoProximo,
        fim: fimDepoisDe(inicioDoProximo, duracaoPadrao(prox.tipo)),
        follow_up_seq: prox.tipo === 'follow_up' ? sequenciaSeguinte(c) : null,
      };
    }
    const leitura = ehDegustacao(c.tipo) && classificacao ? classificacao : null;
    void executar(() => darBaixa(c.id, 'realizado', resultado, leitura, proxima), 'Baixa registrada');
  }

  function salvarFalta() {
    void executar(() => darBaixa(c.id, 'nao_compareceu'), 'Falta registrada');
  }

  function salvarRemarcacao() {
    if (!nova.data || !horaCompleta(nova.hora)) { toast.error('Escolha o novo dia e a nova hora'); return; }
    const inicio = instanteDeBrasilia(nova.data, nova.hora);
    if (nova.data === atual.data && nova.hora === atual.hora) {
      toast.error('Escolha um horário diferente do atual');
      return;
    }
    // A duração continua a mesma: só o horário muda.
    const duracao = Math.max(duracaoMinutos(c.inicio, c.fim), 1);
    void executar(() => remarcarCompromisso(c.id, inicio, fimDepoisDe(inicio, duracao)), 'Compromisso remarcado');
  }

  /**
   * O cliente sai desta coletiva e entra em outra. O banco confere a vaga e
   * copia o horário, o local e o responsável da nova; eles vão junto só para
   * a gravação já sair coerente.
   */
  function salvarTroca() {
    const d = outraColetiva;
    if (!d) { toast.error('Escolha a nova degustação'); return; }
    void executar(() => salvarCompromisso({
      id: c.id,
      empresa_id: c.empresa_id,
      tipo: 'degustacao_coletiva',
      degustacao_id: d.id,
      inicio: d.inicio,
      fim: d.fim,
      meio: d.meio,
      local: d.local,
      responsavel_usuario_id: d.responsavel_usuario_id,
      participantes_usuario_ids: d.participantes_usuario_ids ?? [],
    }), 'Cliente trocado de degustação');
  }

  const tituloDoPasso = {
    escolha: 'Dar baixa',
    feito: 'Como foi?',
    faltou: 'Não compareceu',
    remarcar: 'Remarcar',
    trocar: 'Trocar de degustação',
  }[passo];

  return (
    <>
      <DialogHeader>
        <DialogTitle>{tituloDoPasso}</DialogTitle>
      </DialogHeader>

      {/* O resumo: com quem e o quê em cima; quando, onde e quem conduz embaixo. */}
      <section aria-label="Compromisso" className="rounded-xl border border-border bg-card">
        <div className="flex items-start gap-2.5 px-3.5 pb-2.5 pt-3">
          <span aria-hidden className={cn('mt-[7px] h-2.5 w-2.5 shrink-0 rounded-full', tipoDoCompromisso(c.tipo)?.cor ?? 'bg-muted-foreground/45')} />
          <div className="min-w-0 flex-1">
            {/* Duas linhas antes de cortar: no celular o selo do status divide a
                linha com o nome, e "Cooperativa Agro Bom De…" não diz quem é. */}
            <p className="line-clamp-2 text-[15px] font-semibold leading-snug text-foreground [overflow-wrap:anywhere]">{comQuem(c) || 'Sem nome'}</p>
            <p className="text-[12.5px] font-medium text-muted-foreground">{rotuloComSequencia(c)}</p>
          </div>
          {status && (
            <span className={cn('shrink-0 rounded-full px-2 py-0.5 text-[11.5px] font-semibold', status.cor)}>{status.label}</span>
          )}
        </div>
        <ul className="space-y-1.5 border-t border-border/70 px-3.5 py-2.5 text-[13px] text-foreground">
          <LinhaDoResumo icone={CalendarClock} rotulo="Quando">{quando}</LinhaDoResumo>
          {onde && <LinhaDoResumo icone={IconeDoMeio} rotulo="Onde">{onde}</LinhaDoResumo>}
          {responsavel && <LinhaDoResumo icone={UserRound} rotulo="Responsável">{responsavel}</LinhaDoResumo>}
        </ul>
      </section>

      {passo === 'escolha' && (
        pendente ? (
          <div role="group" aria-label="Como foi" className="divide-y divide-border overflow-hidden rounded-xl border border-border">
            <Opcao icone={Check} tom="success" onClick={() => setPasso('feito')} disabled={!podeAgir}>
              Feito
            </Opcao>
            <Opcao icone={UserX} tom="destructive" onClick={() => setPasso('faltou')} disabled={!podeAgir}>
              Não compareceu
            </Opcao>
            {/* Na coletiva o horário é da degustação inteira: o cliente não
                remarca, ele troca de degustação. */}
            {coletiva ? (
              <Opcao icone={ArrowRightLeft} tom="petrol" onClick={() => setPasso('trocar')} disabled={!podeAgir}>
                Trocar de degustação
              </Opcao>
            ) : (
              <Opcao icone={CalendarClock} tom="petrol" onClick={() => setPasso('remarcar')} disabled={!podeAgir}>
                Remarcar
              </Opcao>
            )}
          </div>
        ) : (
          <p className="text-[13.5px] text-muted-foreground">
            Este compromisso já está como {rotuloStatus(c.status).toLowerCase()}.
          </p>
        )
      )}

      {/* O que não é a baixa fica no rodapé: editar o compromisso inteiro ou
          cancelar. No celular um sobre o outro, o editar em cima. */}
      {passo === 'escolha' && (podeAgir || podeAbrir) && (
        <DialogFooter className="sm:justify-between">
          {podeAgir ? (
            <Button
              variant="ghost"
              className="h-11 text-muted-foreground hover:bg-destructive/5 hover:text-destructive sm:h-10"
              onClick={() => setCancelando(true)}
            >
              <Ban /> {coletiva ? 'Tirar da degustação' : 'Cancelar compromisso'}
            </Button>
          ) : <span className="hidden sm:block" />}
          {podeAbrir && (
            <Button variant="outline" className="h-11 sm:h-10" onClick={() => onEditar?.(c)}>
              <Pencil /> {pendente ? 'Editar compromisso' : 'Ver compromisso'}
            </Button>
          )}
        </DialogFooter>
      )}

      {passo === 'feito' && (
        <div className="space-y-4">
          <div className="space-y-2">
            <Rotulo>Resultado *</Rotulo>
            {/* Basta um dos dois: o chip ou o texto. Sem nenhum, os dois ficam em vermelho. */}
            <div className="flex flex-wrap gap-1.5">
              {RESULTADOS.map((r) => (
                <Chip key={r} ativo={chip === r} falta={faltaResultado} onClick={() => setChip(chip === r ? '' : r)}>{r}</Chip>
              ))}
            </div>
            <AreaTexto
              value={texto}
              onChange={(e) => setTexto(e.target.value)}
              placeholder="Conte mais, se quiser"
              maxLength={1000}
              aria-label="Como foi"
              aria-invalid={faltaResultado || undefined}
              className={cn(faltaResultado && '!border-destructive')}
            />
          </div>

          {ehDegustacao(c.tipo) && (
            <div className="space-y-2">
              <Rotulo dica="Quente: quer fechar. Morno: gostou, mas ainda tem dúvida. Frio: não deve fechar.">
                Leitura comercial
              </Rotulo>
              <div className="flex flex-wrap gap-1.5">
                {CLASSIFICACOES.map((k) => (
                  <Chip
                    key={k.value}
                    ativo={classificacao === k.value}
                    onClick={() => setClassificacao(classificacao === k.value ? '' : k.value)}
                  >
                    {k.label}
                  </Chip>
                ))}
              </div>
            </div>
          )}

          <div className="space-y-2">
            {pede ? (
              <Rotulo dica="Todo negócio aberto precisa de um compromisso marcado para a frente. A sugestão é um follow up por WhatsApp no próximo dia útil às 10h.">
                Próximo passo
              </Rotulo>
            ) : (
              <div className="flex items-center justify-between rounded-lg border border-border px-3 py-2.5">
                <span className="flex items-center gap-1 text-[13.5px] text-foreground">
                  Marcar próximo passo
                  <InfoDica rotulo="Sobre o próximo passo">
                    Aqui ele é opcional: o compromisso não tem negócio, o negócio já fechou ou perdeu, ou já existe outro compromisso marcado para a frente.
                  </InfoDica>
                </span>
                <Switch checked={proximoLigado} onCheckedChange={setProximoLigado} aria-label="Marcar próximo passo" />
              </div>
            )}

            {comProximo && (
              <>
                <Grade>
                  <Campo
                    label="Tipo"
                    className="col-span-2"
                    dica="A degustação coletiva não entra aqui: o cliente é posto nela pela agenda, na degustação escolhida."
                  >
                    <Selecao
                      value={prox.tipo}
                      onChange={(v) => setProx((p) => ({ ...p, tipo: v as TipoCompromisso }))}
                      options={TIPOS_DO_PROXIMO}
                    />
                  </Campo>
                  <Campo label="Dia *" falta={faltaDiaDoProximo}>
                    <CampoData
                      valor={prox.data}
                      onChange={(v) => setProx((p) => ({ ...p, data: v }))}
                      compacto={false}
                      title="Dia do próximo passo"
                      placeholder="Escolha o dia"
                      // O botão do dia não é combobox: a borda do Campo não chega nele.
                      className={cn('w-full', faltaDiaDoProximo && '!border-destructive')}
                    />
                  </Campo>
                  <Campo label="Hora *" falta={faltaHoraDoProximo}>
                    <CampoHora value={prox.hora} onChange={(v) => setProx((p) => ({ ...p, hora: v }))} placeholder="Ex.: 10:00" />
                  </Campo>
                </Grade>
                {previaDoProximo && (
                  <p className="text-[12.5px] font-medium text-muted-foreground">
                    {previaDoProximo} · {rotuloMeio(meioPadrao(prox.tipo))}
                  </p>
                )}
              </>
            )}
          </div>
        </div>
      )}

      {passo === 'faltou' && (
        <div className="space-y-3">
          <p className="text-[13.5px] text-foreground">Marcar que não compareceu?</p>
          {voltaParaQualificado && (
            <div className="flex items-start gap-2 rounded-lg border border-warning/40 bg-warning/5 px-3 py-2 text-[12.5px] font-medium text-foreground">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
              <span>
                {temOutroFuturo
                  ? 'O negócio volta para Qualificado. Ele já tem outro compromisso marcado, então nenhum follow up novo é criado.'
                  : 'O negócio volta para Qualificado e o follow up de remarcar é criado sozinho, no próximo dia útil às 10h.'}
              </span>
            </div>
          )}
        </div>
      )}

      {passo === 'remarcar' && (
        <Grade>
          <Campo label="Novo dia *" falta={faltaNovoDia}>
            <CampoData
              valor={nova.data}
              onChange={(v) => setNova((n) => ({ ...n, data: v }))}
              compacto={false}
              title="Novo dia"
              placeholder="Escolha o dia"
              // O botão do dia não é combobox: a borda do Campo não chega nele.
              className={cn('w-full', faltaNovoDia && '!border-destructive')}
            />
          </Campo>
          <Campo label="Nova hora *" falta={faltaNovaHora} dica="A duração continua a mesma. O horário antigo fica guardado no histórico.">
            <CampoHora value={nova.hora} onChange={(v) => setNova((n) => ({ ...n, hora: v }))} placeholder="Ex.: 14:00" />
          </Campo>
        </Grade>
      )}

      {passo === 'trocar' && (
        <div className="space-y-2">
          <Rotulo dica="O cliente sai desta degustação e entra na escolhida, com o dia, a hora e o local dela. A vaga dele aqui fica livre.">
            Nova degustação *
          </Rotulo>
          <div className={cn(faltaTroca && '[&_[role=combobox].glass-input]:!border-destructive')}>
            <EscolhaDaColetiva
              empresaId={c.empresa_id}
              valor={outraColetiva?.id ?? ''}
              onEscolher={setOutraColetiva}
              daVez={c.degustacao_id}
              semDaVez
              vazio="Nenhuma outra degustação coletiva marcada"
            />
          </div>
        </div>
      )}

      {passo !== 'escolha' && (
        <DialogFooter className="flex-row gap-2">
          <Button variant="ghost" className="h-11 flex-1 sm:h-10 sm:flex-none" onClick={() => setPasso('escolha')} disabled={salvando}>
            Voltar
          </Button>
          {passo === 'feito' && (
            <Button className="h-11 flex-1 sm:h-10 sm:flex-none" onClick={salvarFeito}
              disabled={salvando || !!motivoDoFeito} title={salvando ? undefined : motivoDoFeito}>
              {salvando ? 'Salvando…' : 'Salvar'}
            </Button>
          )}
          {passo === 'faltou' && (
            <Button variant="destructive" className="h-11 flex-1 sm:h-10 sm:flex-none" onClick={salvarFalta} disabled={salvando}>
              {salvando ? 'Salvando…' : 'Confirmar falta'}
            </Button>
          )}
          {passo === 'remarcar' && (
            <Button className="h-11 flex-1 sm:h-10 sm:flex-none" onClick={salvarRemarcacao}
              disabled={salvando || !!motivoDaRemarcacao} title={salvando ? undefined : motivoDaRemarcacao}>
              {salvando ? 'Salvando…' : 'Salvar novo horário'}
            </Button>
          )}
          {passo === 'trocar' && (
            <Button className="h-11 flex-1 sm:h-10 sm:flex-none" onClick={salvarTroca}
              disabled={salvando || faltaTroca} title={!salvando && faltaTroca ? PREENCHA : undefined}>
              {salvando ? 'Salvando…' : 'Salvar a troca'}
            </Button>
          )}
        </DialogFooter>
      )}

      <ConfirmDialog
        open={cancelando}
        onOpenChange={setCancelando}
        title={coletiva ? 'Tirar da degustação?' : 'Cancelar compromisso?'}
        description={coletiva
          ? 'O cliente sai da degustação coletiva e a vaga dele fica livre para outro.\n\nA degustação continua para os outros clientes e o histórico fica no negócio.'
          : 'O compromisso sai da agenda e o horário fica livre. O histórico continua no negócio.'}
        confirmLabel={coletiva ? 'Tirar da degustação' : 'Cancelar compromisso'}
        cancelLabel="Voltar"
        destrutiva
        onConfirm={() => void executar(
          () => mudarStatusCompromisso(c.id, 'cancelado'),
          coletiva ? 'O cliente saiu da degustação' : 'Compromisso cancelado',
        )}
      />
    </>
  );
}

// A cor de cada opção é a do status em que ela deixa o compromisso
// (STATUS_COMPROMISSO): Feito dá Realizado, a falta dá Não compareceu.
const TONS = {
  success: 'bg-success/10 text-success',
  destructive: 'bg-destructive/10 text-destructive',
  petrol: 'bg-petrol/10 text-petrol',
} as const;

/** Uma linha da lista de opções. Alvo grande para o polegar: 56 px de altura. */
function Opcao({
  icone: Icone, tom, onClick, disabled, children,
}: {
  icone: ComponentType<{ className?: string }>;
  tom: keyof typeof TONS;
  onClick: () => void;
  disabled?: boolean;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={cn(
        'group flex min-h-[56px] w-full items-center gap-3 bg-background px-3.5 text-left text-[14.5px] font-medium text-foreground transition-colors',
        'hover:bg-muted/50 focus-visible:bg-muted/50 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50',
      )}
    >
      <span className={cn('flex h-9 w-9 shrink-0 items-center justify-center rounded-lg', TONS[tom])}>
        <Icone className="h-[18px] w-[18px]" />
      </span>
      <span className="flex-1">{children}</span>
      <ChevronRight
        aria-hidden
        className="h-4 w-4 shrink-0 text-muted-foreground/50 transition-transform group-hover:translate-x-0.5 group-hover:text-muted-foreground group-disabled:translate-x-0"
      />
    </button>
  );
}

/** Uma linha do resumo: o ícone diz o que é, e o rótulo fica para o leitor de tela. */
function LinhaDoResumo({
  icone: Icone, rotulo, children,
}: {
  icone: ComponentType<{ className?: string }>;
  rotulo: string;
  children: ReactNode;
}) {
  return (
    <li className="flex items-start gap-2">
      <Icone aria-hidden className="mt-[3px] h-3.5 w-3.5 shrink-0 text-muted-foreground" />
      <span className="min-w-0 [overflow-wrap:anywhere]">
        <span className="sr-only">{rotulo}: </span>
        {children}
      </span>
    </li>
  );
}

function Rotulo({ children, dica }: { children: ReactNode; dica?: string }) {
  return (
    <span className="flex items-center gap-1 text-[12.5px] font-medium text-muted-foreground">
      {children}
      {dica && <InfoDica rotulo="Mais informações">{dica}</InfoDica>}
    </span>
  );
}

function Chip({ ativo, onClick, children, falta = false }: {
  ativo: boolean;
  onClick: () => void;
  children: ReactNode;
  /** Nenhum chip escolhido num grupo obrigatório: a borda fica vermelha. */
  falta?: boolean;
}) {
  return (
    <button
      type="button"
      aria-pressed={ativo}
      onClick={onClick}
      className={cn(
        'inline-flex min-h-[40px] items-center gap-1 rounded-full border px-3.5 py-2 text-[13.5px] font-medium transition-colors',
        'focus:outline-none focus:ring-2 focus:ring-primary/30',
        ativo ? 'border-primary bg-primary/10 text-primary'
          : cn(falta ? 'border-destructive' : 'border-border', 'text-foreground hover:bg-muted'),
      )}
    >
      {ativo && <Check className="h-3.5 w-3.5 shrink-0" />}
      {children}
    </button>
  );
}

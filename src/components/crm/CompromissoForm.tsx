// Diálogo de criar e editar um compromisso da agenda comercial.
//
// Tipo e meio vêm primeiro porque são eles que decidem o resto: o tipo sugere
// o meio e a duração (degustação é presencial no buffet e dura 2 horas), e o
// meio decide se existe local. Os blocos de pessoas, cozinha e follow up só
// aparecem quando servem ao tipo escolhido.
//
// Horário: sempre montado com instanteDeBrasilia e lido com partesDeBrasilia.
// Quem abre de outro fuso vê e grava o horário que o buffet combinou.
//
// As regras de verdade moram no banco (conflito de presencial, trava de
// empresa, confirmar degustação move o negócio). Aqui a tela só avisa antes e,
// quando o banco recusa, mostra a mensagem dele como veio.
//
// Degustação coletiva: o cliente não tem horário próprio, ele entra numa
// degustação (crm_degustacao) que já tem dia, hora, local e responsável. Por
// isso o bloco de horário, o meio, o local, o responsável e os participantes
// dão lugar ao campo "Degustação". O que é de cada cliente (pessoas, quem
// decide, restrições, cozinha) continua aqui. A vaga e a lotação são do banco.
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { AlertTriangle, ArrowRight, Ban, CalendarClock, CalendarPlus, Check, MapPin } from 'lucide-react';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import ConfirmDialog from '@/components/ConfirmDialog';
import InfoDica from '@/components/InfoDica';
import CampoData from '@/components/CampoData';
import CampoHora from '@/components/CampoHora';
import { cn } from '@/lib/utils';
import { AreaTexto, Campo, Grade, ListaChips, Secao, Selecao, Texto } from './Campos';
import ClientePicker from './ClientePicker';
import PorNaMinhaAgenda from './PorNaMinhaAgenda';
import NovaDegustacaoDialog from './NovaDegustacaoDialog';
import SugerirHorarioLivre from './SugerirHorarioLivre';
import {
  useDegustacao, useDegustacoes, useEventosOperacao, useFicha, useFornecedores, useLeads, useMeuUsuarioId,
  useNomesUsuarios, useUsuarios,
} from '@/hooks/use-crm';
import { useEscopo } from '@/contexts/CrmEscopoContext';
import { mudarStatusCompromisso, salvarCompromisso } from '@/lib/crm-store';
import { RESTRICOES_COMUNS, TIPOS_FORNECEDOR, labelDe, type LeadFicha } from '@/lib/crm';
import { horaCompleta } from '@/lib/hora';
import {
  CLASSIFICACOES, MEIOS_COMPROMISSO, SEQUENCIAS_FOLLOW_UP, STATUS_COMPROMISSO, TIPOS_COMPROMISSO, TIPOS_QUE_MOVEM,
  comQuem, degustacaoJaAconteceu, degustacaoLotada, duracaoMinutos, duracaoPadrao, ehDaColetiva, estaPendente, hojeEmBrasilia, horaFalada,
  instanteDeBrasilia, meioPadrao, movimentoAoConfirmar, partesDeBrasilia, rotuloMeio, rotuloStatus, rotuloTipo,
  somarDias, somarMinutos, vagasFaladas,
  type Compromisso, type Degustacao, type MeioCompromisso, type SequenciaFollowUp, type TipoCompromisso,
} from '@/lib/agenda';
import { invalidarDaAgenda } from '@/lib/agenda-cache';

type ComQuem = 'negocio' | 'cliente' | 'fornecedor';

type FormState = {
  tipo: TipoCompromisso;
  meio: MeioCompromisso;
  data: string;
  hora: string;
  fim: string;
  /** Minutos entre início e fim: é o que acompanha a troca da hora de início. */
  duracao: number;
  modo: ComQuem;
  lead_id: string;
  cliente_id: string;
  cliente_nome: string;
  fornecedor_id: string;
  responsavel: string;
  participantes: string[];
  local: string;
  motivo: string;
  pessoas_cliente: string;
  quem_decide: string;
  decisor_vem: '' | 'sim' | 'nao';
  restricoes: string[];
  cozinha_precisa: boolean;
  cozinha_o_que: string;
  cozinha_pessoas: string;
  follow_up_seq: '' | SequenciaFollowUp;
  rascunho: string;
  /** A degustação coletiva em que o cliente entra (só vale no tipo coletiva). */
  degustacao_id: string;
};

/** Degustação e visita ao espaço: vem gente do cliente, e importa quem decide. */
const TIPOS_COM_PESSOAS: TipoCompromisso[] = ['degustacao_individual', 'degustacao_coletiva', 'visita_espaco'];
/** Degustação e entrega de amostra: a cozinha prepara alguma coisa. */
const TIPOS_COM_COZINHA: TipoCompromisso[] = ['degustacao_individual', 'degustacao_coletiva', 'entrega_amostra'];

const DURACOES = [15, 30, 45, 60, 90, 120, 180, 240];
const NENHUMA = 'Nenhuma';
const ehNenhuma = (s: string) => s.trim().toLowerCase() === 'nenhuma';

const MODOS: { value: ComQuem; label: string }[] = [
  { value: 'negocio', label: 'Negócio' },
  { value: 'cliente', label: 'Cliente' },
  { value: 'fornecedor', label: 'Fornecedor ou parceiro' },
];

/** O instante do fim: hora de fim menor ou igual à de início é no dia seguinte. */
function fimDoDia(data: string, hora: string, fim: string): string {
  return instanteDeBrasilia(fim <= hora ? somarDias(data, 1) : data, fim);
}

/** 15 vira "15 min", 60 vira "1h" e 90 vira "1h30". */
function duracaoFalada(min: number): string {
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return `${h}h${m ? String(m).padStart(2, '0') : ''}`;
}

/** A hora (Brasília) que fica `min` minutos depois de `hora` no dia `data`. */
function somarHora(data: string, hora: string, min: number): string {
  return partesDeBrasilia(somarMinutos(instanteDeBrasilia(data, hora), min)).hora;
}

/** Sem horário escolhido, o compromisso novo começa na próxima hora cheia. */
function proximaHoraCheia(): { data: string; hora: string } {
  const agora = partesDeBrasilia(new Date());
  const cheia = instanteDeBrasilia(agora.data, `${agora.hora.slice(0, 2)}:00`);
  const proxima = partesDeBrasilia(somarMinutos(cheia, 60));
  // De madrugada ou à noite ninguém marca degustação: a sugestão vira 10h,
  // do mesmo dia antes das 8h e do dia seguinte a partir das 20h.
  const h = Number(proxima.hora.slice(0, 2));
  if (h < 8) return { data: proxima.data, hora: '10:00' };
  if (h >= 20) return { data: somarDias(proxima.data, 1), hora: '10:00' };
  return { data: proxima.data, hora: proxima.hora };
}

/** O endereço do evento na ficha do negócio, numa linha só. */
function enderecoDaFicha(f: LeadFicha | null | undefined): string {
  if (!f) return '';
  const rua = [f.logradouro, f.numero].map((v) => (v ?? '').trim()).filter(Boolean).join(', ');
  return [rua, f.bairro, f.cidade].map((v) => (v ?? '').trim()).filter(Boolean).join(', ');
}

function estadoInicial(c: Compromisso | null | undefined, ini: Partial<Compromisso> | undefined): FormState {
  const base: Partial<Compromisso> = c ?? ini ?? {};
  const tipo = base.tipo ?? 'follow_up';
  const comeco = base.inicio ? partesDeBrasilia(base.inicio) : proximaHoraCheia();
  const duracao = base.inicio && base.fim ? duracaoMinutos(base.inicio, base.fim) : duracaoPadrao(tipo);
  const dur = duracao > 0 ? duracao : duracaoPadrao(tipo);
  const modo: ComQuem = base.lead_id ? 'negocio' : base.fornecedor_id ? 'fornecedor' : base.cliente_id ? 'cliente' : 'negocio';
  return {
    tipo,
    meio: base.meio ?? meioPadrao(tipo),
    data: comeco.data,
    hora: comeco.hora,
    fim: base.fim ? partesDeBrasilia(base.fim).hora : somarHora(comeco.data, comeco.hora, dur),
    duracao: dur,
    modo,
    lead_id: base.lead_id ?? '',
    cliente_id: base.cliente_id ?? '',
    cliente_nome: base.cliente?.nome ?? '',
    fornecedor_id: base.fornecedor_id ?? '',
    responsavel: base.responsavel_usuario_id ?? '',
    participantes: base.participantes_usuario_ids ?? [],
    local: base.local ?? '',
    motivo: base.motivo ?? '',
    pessoas_cliente: base.pessoas_cliente != null ? String(base.pessoas_cliente) : '',
    quem_decide: base.quem_decide ?? '',
    decisor_vem: base.decisor_vem == null ? '' : base.decisor_vem ? 'sim' : 'nao',
    restricoes: base.restricoes ?? [],
    cozinha_precisa: base.cozinha_precisa ?? false,
    cozinha_o_que: base.cozinha_o_que ?? '',
    cozinha_pessoas: base.cozinha_pessoas != null ? String(base.cozinha_pessoas) : '',
    follow_up_seq: base.follow_up_seq ?? '',
    rascunho: base.rascunho ?? '',
    // A individual também tem degustação, mas é a dela (nasce com o
    // compromisso): no campo só entra a coletiva.
    degustacao_id: tipo === 'degustacao_coletiva' ? base.degustacao_id ?? '' : '',
  };
}

const DIAS_DA_SEMANA = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];

/**
 * "sáb 03/10", sempre com a data: na lista das degustações "amanhã" não ajuda
 * a comparar uma com a outra.
 */
function diaComData(iso: string): string {
  const { data, diaSemana } = partesDeBrasilia(iso);
  return `${DIAS_DA_SEMANA[diaSemana]} ${data.slice(8, 10)}/${data.slice(5, 7)}`;
}

/** "sáb 03/10 · 14h · 3 de 8 vagas". */
const rotuloDaColetiva = (d: Degustacao) =>
  [diaComData(d.inicio), horaFalada(partesDeBrasilia(d.inicio).hora), vagasFaladas(d)].join(' · ');

/** A mensagem que o banco devolveu (é o texto do raise, já em português). */
const mensagemDoErro = (e: unknown) =>
  (e as { message?: string } | null)?.message || 'Não foi possível salvar o compromisso';

/** Número inteiro a partir de 1, ou nulo quando vazio. `undefined` = inválido. */
function inteiroPositivo(v: string): number | null | undefined {
  if (!v.trim()) return null;
  const n = Number(v);
  return Number.isInteger(n) && n >= 1 ? n : undefined;
}

type Props = {
  aberto: boolean;
  onFechar: () => void;
  compromisso?: Compromisso | null;
  inicial?: Partial<Compromisso>;
  empresaId: string | null;
  onSalvo?: (c: Compromisso) => void;
  /**
   * O negócio está indo para Degustação ou visita (arrasto no funil): o tipo
   * fica entre degustação e visita, e salvar já confirma. Serve para marcar
   * uma nova ou para confirmar o pedido que a IA deixou.
   */
  marcarVisita?: boolean;
  /** Um botão no aviso de salvo (o funil usa para "Ver na agenda"). */
  acaoAoSalvar?: { label: string; onClick: (c: Compromisso) => void };
};

export default function CompromissoForm(props: Props) {
  // Enquanto o diálogo some na animação de fechar, o conteúdo continua com o
  // que estava na tela: quem chama costuma zerar o compromisso junto com o
  // `aberto`, e o título piscaria "Novo compromisso" no meio do fechamento.
  const ultimo = useRef(props);
  if (props.aberto) ultimo.current = props;
  const p = ultimo.current;

  return (
    <Dialog open={props.aberto} onOpenChange={(v) => !v && props.onFechar()}>
      <DialogContent
        aria-describedby={undefined}
        className="grid max-h-[calc(100dvh-1.5rem)] grid-rows-[auto_minmax(0,1fr)_auto] overflow-hidden sm:max-w-xl"
      >
        {/* O miolo só existe com o diálogo aberto (o Radix desmonta ao fechar):
            cada abertura começa do que veio, e as listas só carregam quando
            alguém de fato abre o formulário. */}
        <Formulario key={p.compromisso?.id ?? 'novo'} {...p} />
      </DialogContent>
    </Dialog>
  );
}

function Formulario({
  onFechar, compromisso, inicial, empresaId, onSalvo, marcarVisita = false, acaoAoSalvar,
}: Omit<Props, 'aberto'>) {
  const qc = useQueryClient();
  const { podeEditar } = useEscopo();
  // Estado nasce uma vez por abertura. Quem chama costuma passar `inicial`
  // como objeto novo a cada render, e reiniciar por ele apagaria o que a
  // pessoa está digitando.
  const [f, setF] = useState<FormState>(() => estadoInicial(compromisso, inicial));
  const [localTocado, setLocalTocado] = useState(!!(compromisso ?? inicial)?.local);
  const [salvando, setSalvando] = useState(false);
  const [cancelando, setCancelando] = useState(false);
  const [criandoColetiva, setCriandoColetiva] = useState(false);
  // A coletiva escolhida agora (na lista ou criada no diálogo): o resumo dela
  // aparece na hora, sem esperar a consulta pelo id.
  const [coletivaEscolhida, setColetivaEscolhida] = useState<Degustacao | null>(null);

  // Ao editar, grava na empresa DO REGISTRO, nunca na de quem está mexendo.
  const empresaDoRegistro = compromisso?.empresa_id ?? empresaId;
  const somenteLeitura = !podeEditar || (!!compromisso && !estaPendente(compromisso.status));
  // Marcando a visita do arrasto, o compromisso é do negócio arrastado: trocar
  // para outro poria este na etapa sem visita nenhuma ligada a ele.
  const travadoNoNegocio = marcarVisita || (!compromisso && !!inicial?.lead_id);

  const { data: leads } = useLeads();
  const { data: fornecedores } = useFornecedores();
  const { data: usuarios } = useUsuarios(empresaDoRegistro);
  const { data: nomesDaEquipe } = useNomesUsuarios();
  const nomeDe = (id: string) => (nomesDaEquipe ?? []).find((u) => u.id === id)?.nome ?? '';
  const { data: meuId } = useMeuUsuarioId();
  const { data: ficha } = useFicha(f.modo === 'negocio' && f.lead_id ? f.lead_id : undefined);
  const diaConsultado = f.data || hojeEmBrasilia();
  const { data: eventos } = useEventosOperacao(diaConsultado, diaConsultado);

  const ehColetiva = f.tipo === 'degustacao_coletiva';
  // A coletiva do campo, lida pelo id: é o que vale para o cliente que já está
  // nela (mesmo passada ou fora da lista) e para a que veio do painel.
  const { data: coletivaLida, isLoading: lendoColetiva } = useDegustacao(
    ehColetiva && f.degustacao_id ? f.degustacao_id : null,
  );
  const coletiva = !ehColetiva || !f.degustacao_id
    ? null
    : coletivaLida?.id === f.degustacao_id
      ? coletivaLida
      : coletivaEscolhida?.id === f.degustacao_id ? coletivaEscolhida : null;
  // O compromisso gravado é de um cliente numa coletiva: cancelar é tirar ele
  // de lá, e a vaga fica livre.
  const daColetiva = !!compromisso && ehDaColetiva(compromisso);
  // Onde o cliente já está: lotada, continua escolhível (a vaga ocupada é a dele).
  const coletivaDoCliente = daColetiva && compromisso && estaPendente(compromisso.status)
    ? compromisso.degustacao_id
    : null;

  const set = <K extends keyof FormState>(k: K, v: FormState[K]) =>
    setF((atual) => ({ ...atual, [k]: v }));

  // Responsável padrão: quem está logado, se for da equipe deste buffet. O
  // admin olhando outro buffet não é, e o banco recusaria.
  // Num compromisso novo, um responsável que veio de fora e não é desta equipe
  // (o admin olhando outro buffet) é descartado, para o padrão valer.
  useEffect(() => {
    if (compromisso || !usuarios) return;
    if (f.responsavel && !usuarios.some((u) => u.id === f.responsavel)) {
      setF((a) => ({ ...a, responsavel: '' }));
      return;
    }
    if (f.responsavel || !meuId) return;
    if (usuarios.some((u) => u.id === meuId)) setF((a) => ({ ...a, responsavel: meuId }));
  }, [compromisso, f.responsavel, meuId, usuarios]);

  // Presencial fora: o endereço vem da ficha do negócio enquanto a pessoa não
  // escreve outro.
  const endereco = useMemo(() => enderecoDaFicha(ficha), [ficha]);
  useEffect(() => {
    if (somenteLeitura || localTocado || f.meio !== 'presencial_fora' || !endereco) return;
    if (f.local !== endereco) setF((a) => ({ ...a, local: endereco }));
  }, [somenteLeitura, localTocado, f.meio, f.local, endereco]);

  const leadEscolhido = (leads ?? []).find((l) => l.id === f.lead_id);
  const etapaDoNegocio = f.modo === 'negocio' && f.lead_id
    ? leadEscolhido?.etapa_funil ?? compromisso?.lead?.etapa_funil ?? inicial?.lead?.etapa_funil ?? null
    : null;
  const vaiMover = movimentoAoConfirmar(f.tipo, etapaDoNegocio) !== null;
  const statusNovo = inicial?.status ?? 'confirmado';
  const vaiMoverAoSalvar = vaiMover && !compromisso && statusNovo === 'confirmado';
  const vaiMoverAoConfirmar = vaiMover && compromisso?.status === 'solicitado';

  const opcoesNegocio = useMemo(() => {
    const lista = (leads ?? [])
      .filter((l) => !empresaDoRegistro || l.empresa_id === empresaDoRegistro)
      // Perdido não recebe compromisso novo, mas o que já estava ligado continua.
      .filter((l) => l.etapa_funil !== 'perdido' || l.id === f.lead_id)
      .map((l) => ({
        value: l.id,
        label: l.titulo || l.cliente?.nome || 'Negócio sem título',
        detalhe: l.titulo ? l.cliente?.nome ?? undefined : undefined,
      }));
    if (f.lead_id && !lista.some((o) => o.value === f.lead_id)) {
      const titulo = compromisso?.lead?.titulo ?? inicial?.lead?.titulo ?? 'Negócio';
      lista.unshift({ value: f.lead_id, label: titulo, detalhe: undefined });
    }
    return lista;
  }, [leads, empresaDoRegistro, f.lead_id, compromisso, inicial]);

  const opcoesFornecedor = useMemo(() => (fornecedores ?? [])
    .filter((x) => !empresaDoRegistro || x.empresa_id === empresaDoRegistro)
    .filter((x) => x.ativo || x.id === f.fornecedor_id)
    .map((x) => ({ value: x.id, label: x.nome, detalhe: labelDe(TIPOS_FORNECEDOR, x.tipo) || undefined })),
  [fornecedores, empresaDoRegistro, f.fornecedor_id]);

  // O responsável gravado pode não estar na lista (alguém sem login, das
  // próximas ações antigas): ele aparece como opção marcada "sem acesso" em vez
  // de o campo mostrar vazio, e salvar pede para trocar.
  const opcoesEquipe = [
    ...(usuarios ?? []).map((u) => ({ value: u.id, label: u.nome })),
    ...(f.responsavel && usuarios && !usuarios.some((u) => u.id === f.responsavel)
      ? [{ value: f.responsavel, label: `${nomeDe(f.responsavel) || 'Pessoa'} (sem acesso)` }]
      : []),
  ];
  const outrosDaEquipe = (usuarios ?? []).filter((u) => u.id !== f.responsavel);

  const opcoesDuracao = (DURACOES.includes(f.duracao) ? DURACOES : [...DURACOES, f.duracao].sort((a, b) => a - b))
    .map((m) => ({ value: String(m), label: duracaoFalada(m) }));

  const eventosDoDia = (eventos ?? []).filter((e) => !empresaDoRegistro || e.empresa_id === empresaDoRegistro);

  const temPessoas = TIPOS_COM_PESSOAS.includes(f.tipo);
  const temCozinha = TIPOS_COM_COZINHA.includes(f.tipo);
  const ehFollowUp = f.tipo === 'follow_up';

  // Pedido da dona, 16/10/2026: obrigatório com borda vermelha desde a
  // abertura e o Salvar só libera preenchido. As mesmas regras do salvar(),
  // que continua conferindo tudo antes de gravar. Só leitura não pinta nada.
  const editavel = !somenteLeitura;
  const faltaColetiva = editavel && ehColetiva && !f.degustacao_id;
  const faltaDia = editavel && !ehColetiva && !f.data;
  const faltaInicio = editavel && !ehColetiva && !horaCompleta(f.hora);
  const fimAntesDoInicio = !ehColetiva && !!f.data && horaCompleta(f.hora) && horaCompleta(f.fim)
    && duracaoMinutos(instanteDeBrasilia(f.data, f.hora), fimDoDia(f.data, f.hora, f.fim)) <= 0;
  const faltaFim = editavel && !ehColetiva && (!horaCompleta(f.fim) || fimAntesDoInicio);
  const faltaComQuem = editavel
    && !(f.modo === 'negocio' ? f.lead_id : f.modo === 'cliente' ? f.cliente_id : f.fornecedor_id);
  const faltaResponsavel = editavel && !ehColetiva
    && (!f.responsavel || (!!usuarios && !usuarios.some((u) => u.id === f.responsavel)));
  const pessoasInvalidas = editavel && temPessoas && inteiroPositivo(f.pessoas_cliente) === undefined;
  const cozinhaInvalida = editavel && temCozinha && f.cozinha_precisa && inteiroPositivo(f.cozinha_pessoas) === undefined;
  const faltaCampo = faltaColetiva || faltaDia || faltaInicio || faltaFim || faltaComQuem || faltaResponsavel
    || pessoasInvalidas || cozinhaInvalida;
  // A coletiva escolhida ainda carregando também segura o Salvar, sem borda:
  // o campo já está preenchido.
  const travaSalvar = faltaCampo || (ehColetiva && !!f.degustacao_id && !coletiva);
  const motivoDaTrava = faltaCampo ? 'Preencha os campos com borda vermelha'
    : travaSalvar ? 'Espere a degustação carregar' : undefined;

  // ── Trocas que mexem em mais de um campo ──

  /** Num compromisso novo, o tipo sugere o meio e a duração. Ao editar, só troca o tipo. */
  const trocarTipo = (v: string) => setF((a) => {
    const tipo = v as TipoCompromisso;
    if (compromisso) return { ...a, tipo };
    const duracao = duracaoPadrao(tipo);
    const fim = horaCompleta(a.hora) ? somarHora(a.data || hojeEmBrasilia(), a.hora, duracao) : a.fim;
    return { ...a, tipo, meio: meioPadrao(tipo), duracao, fim };
  });

  /** Mudar o início leva o fim junto, com a mesma duração. */
  const trocarHora = (hora: string) => setF((a) => (horaCompleta(hora)
    ? { ...a, hora, fim: somarHora(a.data || hojeEmBrasilia(), hora, a.duracao) }
    : { ...a, hora }));

  const trocarDuracao = (v: string) => setF((a) => {
    const duracao = Number(v);
    if (!duracao) return a;
    const fim = horaCompleta(a.hora) ? somarHora(a.data || hojeEmBrasilia(), a.hora, duracao) : a.fim;
    return { ...a, duracao, fim };
  });

  /** Digitar o fim recalcula a duração (fim antes do início é no dia seguinte). */
  const trocarFim = (fim: string) => setF((a) => {
    if (!horaCompleta(fim) || !horaCompleta(a.hora)) return { ...a, fim };
    const d = a.data || hojeEmBrasilia();
    const duracao = duracaoMinutos(instanteDeBrasilia(d, a.hora), fimDoDia(d, a.hora, fim));
    return duracao > 0 ? { ...a, fim, duracao } : { ...a, fim };
  });

  /** "Nenhuma" é exclusiva: escolher ela limpa as outras, e escolher outra tira ela. */
  const trocarRestricoes = (lista: string[]) => {
    const novas = lista.filter((x) => !f.restricoes.includes(x));
    if (novas.some(ehNenhuma)) set('restricoes', [NENHUMA]);
    else set('restricoes', lista.filter((x) => !ehNenhuma(x)));
  };

  const escolherColetiva = (d: Degustacao) => {
    setColetivaEscolhida(d);
    set('degustacao_id', d.id);
  };

  const alternarParticipante = (id: string) => set(
    'participantes',
    f.participantes.includes(id) ? f.participantes.filter((p) => p !== id) : [...f.participantes, id],
  );

  // A agenda pode mover o negócio no funil e abrir, remarcar ou tirar a
  // operação de uma degustação.
  const invalidar = () => invalidarDaAgenda(qc);

  async function salvar(statusForcado?: 'confirmado') {
    if (somenteLeitura || salvando) return;
    if (!empresaDoRegistro) { toast.error('Escolha o buffet antes de marcar o compromisso'); return; }
    if (ehColetiva) {
      // Na coletiva não há dia nem hora para conferir: são os da degustação.
      if (!f.degustacao_id) { toast.error('Escolha a degustação coletiva deste cliente'); return; }
      if (!coletiva) {
        toast.error(lendoColetiva ? 'Espere a degustação carregar' : 'Escolha a degustação coletiva deste cliente');
        return;
      }
    } else {
      if (!f.data) { toast.error('Escolha o dia do compromisso'); return; }
      if (!horaCompleta(f.hora)) { toast.error('Informe a hora de início'); return; }
      if (!horaCompleta(f.fim)) { toast.error('Informe a hora de fim'); return; }
      if (duracaoMinutos(instanteDeBrasilia(f.data, f.hora), fimDoDia(f.data, f.hora, f.fim)) <= 0) {
        toast.error('O fim precisa ser depois do início');
        return;
      }
    }

    const alvo = f.modo === 'negocio' ? f.lead_id : f.modo === 'cliente' ? f.cliente_id : f.fornecedor_id;
    if (!alvo) { toast.error('Escolha com quem é o compromisso'); return; }
    if (!ehColetiva) {
      if (!f.responsavel) { toast.error('Escolha o responsável'); return; }
      if (usuarios && !usuarios.some((u) => u.id === f.responsavel)) {
        toast.error('Escolha um responsável que entre no sistema e seja deste buffet');
        return;
      }
    }

    // Quando, onde e quem da equipe. Na coletiva é tudo da degustação (o banco
    // força os mesmos): vai junto só para a gravação já sair coerente.
    const onde: Pick<Compromisso,
      'inicio' | 'fim' | 'meio' | 'local' | 'responsavel_usuario_id' | 'participantes_usuario_ids'> = ehColetiva && coletiva
      ? {
          inicio: coletiva.inicio,
          fim: coletiva.fim,
          meio: coletiva.meio,
          local: coletiva.local,
          responsavel_usuario_id: coletiva.responsavel_usuario_id,
          participantes_usuario_ids: coletiva.participantes_usuario_ids ?? [],
        }
      : {
          inicio: instanteDeBrasilia(f.data, f.hora),
          fim: fimDoDia(f.data, f.hora, f.fim),
          meio: f.meio,
          local: f.meio === 'presencial_fora' ? f.local.trim() || null : null,
          responsavel_usuario_id: f.responsavel,
          participantes_usuario_ids: f.participantes.filter((id) => id !== f.responsavel),
        };
    // A individual é do próprio compromisso: o banco cria na primeira vez e ela
    // fica com ele enquanto ele for individual. Vindo de outro tipo (a coletiva,
    // inclusive), vai nulo para o banco criar a dele; os outros tipos não têm.
    const degustacaoId = ehColetiva
      ? f.degustacao_id
      : f.tipo === 'degustacao_individual' && compromisso?.tipo === 'degustacao_individual'
        ? compromisso.degustacao_id
        : null;

    const pessoas = temPessoas ? inteiroPositivo(f.pessoas_cliente) : null;
    if (pessoas === undefined) { toast.error('Pessoas do cliente precisa ser um número a partir de 1'); return; }
    const pessoasCozinha = temCozinha && f.cozinha_precisa ? inteiroPositivo(f.cozinha_pessoas) : null;
    if (pessoasCozinha === undefined) { toast.error('O número de pessoas da cozinha precisa ser a partir de 1'); return; }

    const payload: Partial<Compromisso> & { empresa_id: string } = {
      ...(compromisso
        ? { id: compromisso.id }
        : {
            origem: inicial?.origem ?? 'equipe',
            status: statusNovo,
            ...(inicial?.anterior_id ? { anterior_id: inicial.anterior_id } : {}),
          }),
      empresa_id: empresaDoRegistro,
      ...onde,
      tipo: f.tipo,
      degustacao_id: degustacaoId,
      motivo: f.motivo.trim() || null,
      // Só o vínculo do modo escolhido vai. Com negócio, o cliente fica nulo e o
      // banco preenche com o cliente do negócio.
      lead_id: f.modo === 'negocio' ? f.lead_id : null,
      cliente_id: f.modo === 'cliente' ? f.cliente_id : null,
      fornecedor_id: f.modo === 'fornecedor' ? f.fornecedor_id : null,
      pessoas_cliente: pessoas,
      quem_decide: temPessoas ? f.quem_decide.trim() || null : null,
      decisor_vem: temPessoas && f.decisor_vem ? f.decisor_vem === 'sim' : null,
      restricoes: temPessoas || temCozinha ? f.restricoes : [],
      cozinha_precisa: temCozinha && f.cozinha_precisa,
      cozinha_o_que: temCozinha && f.cozinha_precisa ? f.cozinha_o_que.trim() || null : null,
      cozinha_pessoas: pessoasCozinha,
      follow_up_seq: ehFollowUp && f.follow_up_seq ? f.follow_up_seq : null,
      rascunho: ehFollowUp ? f.rascunho.trim() || null : null,
      ...(statusForcado ? { status: statusForcado } : {}),
    };

    setSalvando(true);
    try {
      const salvo = await salvarCompromisso(payload);
      invalidar();
      const aviso = statusForcado === 'confirmado' ? 'Compromisso confirmado' : 'Compromisso salvo';
      if (acaoAoSalvar) {
        toast.success(aviso, { action: { label: acaoAoSalvar.label, onClick: () => acaoAoSalvar.onClick(salvo) } });
      } else {
        toast.success(aviso);
      }
      onSalvo?.(salvo);
      onFechar();
    } catch (e) {
      // Conflito de horário, buffet errado: a mensagem do banco já diz o quê.
      toast.error(mensagemDoErro(e));
    } finally {
      setSalvando(false);
    }
  }

  async function cancelarCompromisso() {
    if (!compromisso) return;
    setSalvando(true);
    try {
      await mudarStatusCompromisso(compromisso.id, 'cancelado');
      invalidar();
      toast.success(daColetiva ? 'O cliente saiu da degustação' : 'Compromisso cancelado');
      onFechar();
    } catch (e) {
      toast.error(mensagemDoErro(e));
    } finally {
      setSalvando(false);
    }
  }

  const statusInfo = STATUS_COMPROMISSO.find((s) => s.value === compromisso?.status);
  const podeCancelar = !!compromisso && !somenteLeitura && estaPendente(compromisso.status);
  const tituloNaAgenda = compromisso
    ? [rotuloTipo(compromisso.tipo), comQuem(compromisso)].filter(Boolean).join(' · ')
    : '';
  const titulo = marcarVisita
    ? 'Marcar a degustação ou visita'
    : !compromisso ? 'Novo compromisso' : somenteLeitura ? 'Compromisso' : 'Editar compromisso';
  // Na marcação da visita o tipo é um destes três: é o que põe o negócio na etapa.
  const opcoesTipo = TIPOS_COMPROMISSO
    .filter((t) => !marcarVisita || TIPOS_QUE_MOVEM.includes(t.value))
    .map((t) => ({ value: t.value, label: t.label }));

  const blocoRestricoes = (
    <Grupo
      label="Restrições alimentares"
      dica={'Marque "Nenhuma" quando o cliente disse que não tem: é diferente de não ter perguntado.'}
      className="col-span-2"
    >
      {somenteLeitura ? (
        <p className="text-[13.5px] text-foreground">{f.restricoes.join(', ') || 'Não informado'}</p>
      ) : (
        <ListaChips
          itens={f.restricoes}
          onChange={trocarRestricoes}
          sugestoes={[NENHUMA, ...RESTRICOES_COMUNS]}
          placeholder="Ex.: Glúten"
        />
      )}
    </Grupo>
  );

  return (
    <>
      <DialogHeader>
        <DialogTitle className="flex items-center gap-1.5">
          {titulo}
          {marcarVisita && (
            <InfoDica rotulo="Por que marcar agora">
              O negócio só entra em Degustação ou visita com a degustação ou a visita marcada. Ao salvar, ela fica confirmada na agenda e o cartão muda de etapa.
            </InfoDica>
          )}
        </DialogTitle>
      </DialogHeader>

      {/* A margem negativa com o padding devolve o espaço do anel de foco. */}
      <div className="scroll-fino -mx-1.5 space-y-5 overflow-y-auto px-1.5 py-2">
        {compromisso && (
          <div className="flex flex-wrap items-center gap-2">
            <span className={cn('rounded-full px-2.5 py-0.5 text-[12px] font-semibold', statusInfo?.cor)}>
              {rotuloStatus(compromisso.status)}
            </span>
            {compromisso.origem === 'ia' && (
              <span className="rounded-full bg-petrol/10 px-2.5 py-0.5 text-[12px] font-semibold text-petrol">
                Pedido da IA
              </span>
            )}
            {compromisso.status === 'solicitado' && !somenteLeitura && !marcarVisita && (
              <span className="ml-auto flex items-center gap-1">
                {vaiMoverAoConfirmar && (
                  <InfoDica rotulo="O que acontece ao confirmar">
                    Ao confirmar, o negócio sai de Qualificado e vai para Degustação ou visita no funil.
                  </InfoDica>
                )}
                <Button
                  className="h-11 sm:h-9"
                  onClick={() => salvar('confirmado')}
                  disabled={salvando || travaSalvar}
                  title={salvando ? undefined : motivoDaTrava}
                >
                  <Check /> Confirmar
                </Button>
              </span>
            )}
          </div>
        )}

        <Secao>
          <Grade>
            <Campo
              label="Tipo"
              className={ehColetiva ? 'col-span-2' : 'col-span-2 sm:col-span-1'}
              dica="O tipo é o porquê do compromisso. O meio é como ele acontece."
            >
              <Selecao
                value={f.tipo}
                onChange={trocarTipo}
                options={opcoesTipo}
                disabled={somenteLeitura}
              />
            </Campo>
            {ehColetiva ? (
              <Grupo
                label="Degustação *"
                falta={faltaColetiva}
                className="col-span-2"
                dica="Na coletiva vários clientes provam juntos, no mesmo dia e hora. Cada cliente tem o seu compromisso, com as pessoas, as restrições e a cozinha dele."
              >
                <div className="flex flex-col gap-2 sm:flex-row sm:items-start">
                  <div className="min-w-0 flex-1">
                    <EscolhaDaColetiva
                      empresaId={empresaDoRegistro}
                      valor={f.degustacao_id}
                      onEscolher={escolherColetiva}
                      daVez={coletivaDoCliente}
                      conhecidas={coletiva ? [coletiva] : undefined}
                      disabled={somenteLeitura}
                    />
                  </div>
                  {!somenteLeitura && (
                    <Button
                      type="button"
                      variant="outline"
                      className="h-11 shrink-0 sm:h-10"
                      onClick={() => setCriandoColetiva(true)}
                      disabled={salvando}
                    >
                      <CalendarPlus /> Nova degustação coletiva
                    </Button>
                  )}
                </div>
                {coletiva && (
                  <ResumoDaColetiva
                    d={coletiva}
                    responsavel={coletiva.responsavel_usuario_id
                      ? (usuarios ?? []).find((u) => u.id === coletiva.responsavel_usuario_id)?.nome
                        ?? nomeDe(coletiva.responsavel_usuario_id)
                      : ''}
                  />
                )}
              </Grupo>
            ) : (
              <>
                <Campo label="Meio" className="col-span-2 sm:col-span-1" dica="Só o presencial ocupa o horário: duas ligações no mesmo horário podem, dois encontros presenciais da mesma pessoa não.">
                  <Selecao
                    value={f.meio}
                    onChange={(v) => set('meio', v as MeioCompromisso)}
                    options={MEIOS_COMPROMISSO}
                    disabled={somenteLeitura}
                  />
                </Campo>
                <Campo label="Dia *" falta={faltaDia}>
                  <CampoData
                    valor={f.data}
                    onChange={(v) => set('data', v)}
                    compacto={false}
                    title="Dia do compromisso"
                    placeholder="Escolha o dia"
                    // O botão do dia não é combobox: a borda do Campo não chega nele.
                    className={cn('w-full', faltaDia && '!border-destructive')}
                    disabled={somenteLeitura}
                  />
                </Campo>
                <Campo label="Início *" falta={faltaInicio}>
                  <CampoHora value={f.hora} onChange={trocarHora} placeholder="Ex.: 14:00" disabled={somenteLeitura} />
                </Campo>
                <Campo label="Duração">
                  <Selecao
                    value={String(f.duracao)}
                    onChange={trocarDuracao}
                    options={opcoesDuracao}
                    busca={false}
                    disabled={somenteLeitura}
                  />
                </Campo>
                <Campo label="Fim *" falta={faltaFim}>
                  <CampoHora value={f.fim} onChange={trocarFim} placeholder="Ex.: 16:00" disabled={somenteLeitura} />
                </Campo>
              </>
            )}
          </Grade>

          {/* Pedido da dona, 19/10/2026: os próximos horários livres do
              responsável, os mesmos que o agente enxerga. Escolher um
              preenche o dia, o início e o fim. */}
          {!ehColetiva && !somenteLeitura && (
            <SugerirHorarioLivre
              empresaId={empresaDoRegistro}
              responsavelId={f.responsavel || null}
              nomeDoResponsavel={(usuarios ?? []).find((u) => u.id === f.responsavel)?.nome ?? nomeDe(f.responsavel)}
              duracaoMin={f.duracao}
              onEscolher={(h) => setF((a) => ({ ...a, data: h.data, hora: h.hora, fim: h.fim, duracao: h.duracao }))}
            />
          )}

          {/* Na coletiva o dia é o da degustação, e quem cuida dele é ela. */}
          {!ehColetiva && eventosDoDia.length > 0 && (
            <div className="flex items-start gap-2 rounded-lg border border-warning/40 bg-warning/5 px-3 py-2 text-[12.5px] font-medium text-foreground">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
              <span className="min-w-0 [overflow-wrap:anywhere]">
                Dia com evento: {eventosDoDia.map((e) => e.nome).join(', ')}
              </span>
            </div>
          )}
        </Secao>

        <Secao>
          <Grade>
            <Grupo label="Com quem *" falta={faltaComQuem} className="col-span-2">
              {!travadoNoNegocio && !somenteLeitura && (
                <div className="flex flex-wrap gap-1.5">
                  {MODOS.map((m) => (
                    <Chip key={m.value} ativo={f.modo === m.value} onClick={() => set('modo', m.value)}>
                      {m.label}
                    </Chip>
                  ))}
                </div>
              )}
              {f.modo === 'negocio' && (
                <Selecao
                  value={f.lead_id}
                  onChange={(v) => set('lead_id', v)}
                  options={opcoesNegocio}
                  placeholder="Escolha o negócio"
                  disabled={somenteLeitura || travadoNoNegocio}
                />
              )}
              {f.modo === 'cliente' && (
                <ClientePicker
                  empresaId={empresaDoRegistro}
                  value={f.cliente_id || null}
                  nomeAtual={f.cliente_nome}
                  onChange={(id, nome) => setF((a) => ({ ...a, cliente_id: id ?? '', cliente_nome: nome }))}
                  disabled={somenteLeitura}
                  className={cn(faltaComQuem && 'border-destructive')}
                />
              )}
              {f.modo === 'fornecedor' && (
                <Selecao
                  value={f.fornecedor_id}
                  onChange={(v) => set('fornecedor_id', v)}
                  options={opcoesFornecedor}
                  placeholder="Escolha o fornecedor ou parceiro"
                  disabled={somenteLeitura}
                />
              )}
            </Grupo>

            {/* Local, responsável e participantes da coletiva são os da degustação. */}
            {!ehColetiva && f.meio === 'presencial_fora' && (
              <Campo
                label="Local"
                className="col-span-2"
                dica={endereco ? 'Vem do endereço do evento na ficha do negócio. Dá para trocar.' : undefined}
              >
                <Texto
                  value={f.local}
                  onChange={(e) => { setLocalTocado(true); set('local', e.target.value); }}
                  placeholder="Endereço"
                  maxLength={200}
                  disabled={somenteLeitura}
                />
              </Campo>
            )}
            {!ehColetiva && f.meio === 'presencial_buffet' && (
              <Grupo label="Local" className="col-span-2">
                <div className="flex items-center gap-2 rounded-lg border border-dashed border-border px-3 py-2 text-[13.5px] text-muted-foreground">
                  <MapPin className="h-4 w-4 shrink-0" /> No buffet
                </div>
              </Grupo>
            )}

            {!ehColetiva && (
              <Campo label="Responsável *" falta={faltaResponsavel} className="col-span-2">
                <Selecao
                  value={f.responsavel}
                  onChange={(v) => set('responsavel', v)}
                  options={opcoesEquipe}
                  placeholder="Escolha o responsável"
                  disabled={somenteLeitura}
                />
              </Campo>
            )}

            {!ehColetiva && outrosDaEquipe.length > 0 && (
              <Grupo
                label="Participantes"
                dica="Quem mais da equipe vai junto, como o chef ou o dono. O compromisso aparece na agenda dessas pessoas também."
                className="col-span-2"
              >
                <div className="flex flex-wrap gap-1.5">
                  {outrosDaEquipe.map((u) => (
                    <Chip
                      key={u.id}
                      ativo={f.participantes.includes(u.id)}
                      onClick={() => alternarParticipante(u.id)}
                      disabled={somenteLeitura}
                    >
                      {u.nome}
                    </Chip>
                  ))}
                </div>
              </Grupo>
            )}

            <Campo label="Motivo" className="col-span-2">
              <Texto
                value={f.motivo}
                onChange={(e) => set('motivo', e.target.value)}
                placeholder="Ex.: Apresentar o cardápio de casamento"
                maxLength={160}
                disabled={somenteLeitura}
              />
            </Campo>
          </Grade>
        </Secao>

        {temPessoas && (
          <Secao titulo="Pessoas do cliente">
            <Grade>
              <Campo label="Quantas pessoas vêm" falta={pessoasInvalidas}>
                <Texto
                  type="number"
                  inputMode="numeric"
                  min={1}
                  value={f.pessoas_cliente}
                  onChange={(e) => set('pessoas_cliente', e.target.value)}
                  disabled={somenteLeitura}
                />
              </Campo>
              <Campo label="Quem decide vem junto?">
                <Selecao
                  value={f.decisor_vem}
                  onChange={(v) => set('decisor_vem', v as FormState['decisor_vem'])}
                  options={[{ value: 'sim', label: 'Sim' }, { value: 'nao', label: 'Não' }]}
                  vazio="Não sei"
                  busca={false}
                  disabled={somenteLeitura}
                />
              </Campo>
              <Campo
                label="Quem decide"
                className="col-span-2"
                dica="Quem bate o martelo no contrato: a noiva, a mãe, o sócio. Se não vier, a degustação convence a pessoa errada."
              >
                <Texto
                  value={f.quem_decide}
                  onChange={(e) => set('quem_decide', e.target.value)}
                  placeholder="Ex.: A mãe da noiva"
                  maxLength={120}
                  disabled={somenteLeitura}
                />
              </Campo>
              {blocoRestricoes}
            </Grade>
          </Secao>
        )}

        {temCozinha && (
          <Secao titulo="Cozinha">
            <Grade>
              <div className="col-span-2 flex items-center justify-between rounded-lg border border-border px-3 py-2.5">
                <span className="text-[13.5px] text-foreground">Precisa da cozinha</span>
                <Switch
                  checked={f.cozinha_precisa}
                  onCheckedChange={(v) => set('cozinha_precisa', v)}
                  disabled={somenteLeitura}
                  aria-label="Precisa da cozinha"
                />
              </div>
              {f.cozinha_precisa && (
                <>
                  <Campo label="O que a cozinha prepara" className="col-span-2">
                    <Texto
                      value={f.cozinha_o_que}
                      onChange={(e) => set('cozinha_o_que', e.target.value)}
                      placeholder="Ex.: 3 entradas e 2 pratos do cardápio A"
                      maxLength={200}
                      disabled={somenteLeitura}
                    />
                  </Campo>
                  <Campo label="Para quantas pessoas" falta={cozinhaInvalida}>
                    <Texto
                      type="number"
                      inputMode="numeric"
                      min={1}
                      value={f.cozinha_pessoas}
                      onChange={(e) => set('cozinha_pessoas', e.target.value)}
                      disabled={somenteLeitura}
                    />
                  </Campo>
                </>
              )}
              {!temPessoas && blocoRestricoes}
            </Grade>
          </Secao>
        )}

        {ehFollowUp && (
          <Secao titulo="Follow up">
            <Grade>
              <Campo label="Sequência">
                <Selecao
                  value={f.follow_up_seq}
                  onChange={(v) => set('follow_up_seq', v as FormState['follow_up_seq'])}
                  options={SEQUENCIAS_FOLLOW_UP}
                  vazio="Sem sequência"
                  busca={false}
                  disabled={somenteLeitura}
                />
              </Campo>
              <Campo
                label="Rascunho da mensagem"
                className="col-span-2"
                dica="O texto que vai para o cliente. Fica guardado aqui para copiar na hora do follow up."
              >
                <AreaTexto
                  value={f.rascunho}
                  onChange={(e) => set('rascunho', e.target.value)}
                  placeholder="Ex.: Oi, Juliana! Conseguiu ver o cardápio que mandei?"
                  maxLength={1000}
                  disabled={somenteLeitura}
                />
              </Campo>
            </Grade>
          </Secao>
        )}

        {compromisso && (compromisso.resultado || compromisso.classificacao) && (
          <Secao titulo="Baixa">
            <div className="space-y-1 rounded-lg border border-border px-3 py-2.5 text-[13.5px]">
              {compromisso.resultado && <p className="[overflow-wrap:anywhere]">{compromisso.resultado}</p>}
              {compromisso.classificacao && (
                <p className="text-muted-foreground">
                  Leitura: {labelDe(CLASSIFICACOES, compromisso.classificacao)}
                </p>
              )}
            </div>
          </Secao>
        )}
      </div>

      <DialogFooter className="flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          {compromisso?.id && <PorNaMinhaAgenda compromisso={compromisso} titulo={tituloNaAgenda} />}
          {podeCancelar && (
            <Button
              variant="ghost"
              className="h-11 text-destructive hover:text-destructive sm:h-10"
              onClick={() => setCancelando(true)}
              disabled={salvando}
            >
              <Ban /> {daColetiva ? 'Tirar da degustação' : 'Cancelar compromisso'}
            </Button>
          )}
          {(vaiMoverAoSalvar || marcarVisita) && !somenteLeitura && (
            <span className="inline-flex items-center gap-1 rounded-full bg-warning/10 py-0.5 pl-2.5 pr-1 text-[12px] font-semibold text-warning">
              <ArrowRight className="h-3.5 w-3.5" /> Degustação ou visita
              <InfoDica rotulo="O que acontece ao salvar" compacto>
                {marcarVisita
                  ? 'Ao salvar, o negócio vai para Degustação ou visita no funil.'
                  : 'Ao salvar, o negócio sai de Qualificado e vai para Degustação ou visita no funil.'}
              </InfoDica>
            </span>
          )}
        </div>
        <div className="flex flex-row gap-2">
          <Button variant="ghost" className="h-11 flex-1 sm:h-10 sm:flex-none" onClick={onFechar}>
            {compromisso ? 'Fechar' : 'Cancelar'}
          </Button>
          {!somenteLeitura && (
            <Button
              className="h-11 flex-1 sm:h-10 sm:flex-none"
              // Marcando a visita, salvar já confirma: pedido da IA sem
              // confirmação não põe o negócio na etapa.
              onClick={() => salvar(marcarVisita ? 'confirmado' : undefined)}
              disabled={salvando || travaSalvar}
              title={salvando ? undefined : motivoDaTrava}
            >
              {salvando ? 'Salvando…' : marcarVisita ? 'Salvar e mover' : 'Salvar'}
            </Button>
          )}
        </div>
      </DialogFooter>

      <ConfirmDialog
        open={cancelando}
        onOpenChange={setCancelando}
        title={daColetiva ? 'Tirar da degustação?' : 'Cancelar compromisso?'}
        description={daColetiva
          ? 'O cliente sai da degustação coletiva e a vaga dele fica livre para outro.\n\nA degustação continua para os outros clientes e o histórico fica no negócio.'
          : 'O compromisso sai da agenda e o horário fica livre. O histórico continua no negócio.'}
        confirmLabel={daColetiva ? 'Tirar da degustação' : 'Cancelar compromisso'}
        cancelLabel="Voltar"
        destrutiva
        onConfirm={cancelarCompromisso}
      />

      {/* A coletiva nova nasce com o dia e a hora que estavam no formulário e
          já fica escolhida para este cliente. */}
      <NovaDegustacaoDialog
        aberto={criandoColetiva}
        onFechar={() => setCriandoColetiva(false)}
        empresaId={empresaDoRegistro}
        inicial={{ data: f.data || undefined, hora: horaCompleta(f.hora) ? f.hora : undefined }}
        onSalva={(d) => {
          escolherColetiva(d);
          setCriandoColetiva(false);
          invalidarDaAgenda(qc);
        }}
      />
    </>
  );
}

/**
 * As degustações coletivas ativas do buffet, de hoje a seis meses, com as
 * vagas ("sáb 03/10 · 14h · 3 de 8 vagas"). A lotada aparece marcada e não se
 * escolhe (o banco recusaria); a de onde o cliente já está (`daVez`) continua
 * escolhível, porque a vaga ocupada é a dele. Serve ao formulário e à troca de
 * degustação na baixa.
 */
export function EscolhaDaColetiva({
  empresaId, valor, onEscolher, daVez = null, semDaVez = false, conhecidas, disabled = false,
  vazio = 'Nenhuma degustação coletiva marcada',
}: {
  empresaId: string | null;
  valor: string;
  onEscolher: (d: Degustacao) => void;
  daVez?: string | null;
  /** Tira da lista a de onde o cliente está (a troca é para OUTRA). */
  semDaVez?: boolean;
  /** Já conhecidas que podem não vir na lista: a escolhida, a recém-criada, a que já passou. */
  conhecidas?: Degustacao[];
  disabled?: boolean;
  /** O que o campo diz quando não há nenhuma para escolher. */
  vazio?: string;
}) {
  const hoje = hojeEmBrasilia();
  const { data, isLoading } = useDegustacoes(
    instanteDeBrasilia(hoje, '00:00'),
    instanteDeBrasilia(somarDias(hoje, 180), '23:59'),
    { soAtivas: true },
  );

  const lista = useMemo(() => {
    const porId = new Map<string, Degustacao>();
    // A da lista vem primeiro: é a que traz as vagas da última leitura.
    for (const d of [...(data ?? []), ...(conhecidas ?? [])]) {
      if (porId.has(d.id) || d.tipo !== 'degustacao_coletiva') continue;
      if (empresaId && d.empresa_id !== empresaId) continue;
      if (semDaVez && d.id === daVez) continue;
      porId.set(d.id, d);
    }
    return [...porId.values()].sort((a, b) => new Date(a.inicio).getTime() - new Date(b.inicio).getTime());
  }, [data, conhecidas, empresaId, semDaVez, daVez]);

  const opcoes = lista.map((d) => {
    const cancelada = d.status === 'cancelada';
    const lotada = !cancelada && degustacaoLotada(d) && d.id !== daVez;
    return {
      value: d.id,
      label: rotuloDaColetiva(d),
      detalhe: cancelada ? 'cancelada' : lotada ? 'lotada' : undefined,
      disabled: cancelada || lotada,
    };
  });

  if (!opcoes.length) {
    return (
      <div className="flex min-h-[40px] items-center rounded-lg border border-dashed border-border px-3 py-2 text-[13.5px] text-muted-foreground">
        {isLoading ? 'Carregando…' : vazio}
      </div>
    );
  }
  return (
    <Selecao
      value={valor}
      onChange={(id) => {
        const d = lista.find((x) => x.id === id);
        if (d) onEscolher(d);
      }}
      options={opcoes}
      placeholder="Escolha a degustação coletiva"
      disabled={disabled}
    />
  );
}

/** O dia, a hora, o local e o responsável da coletiva escolhida, só para ler. */
function ResumoDaColetiva({ d, responsavel }: { d: Degustacao; responsavel: string }) {
  // O local escrito na degustação (a sala, o endereço) vale mais que o meio.
  const onde = d.local?.trim() || (d.meio === 'presencial_buffet' ? 'No buffet' : rotuloMeio(d.meio));
  // O painel só remarca a ativa que ainda não aconteceu: fora disso a dica não
  // manda remarcar o que não se remarca mais.
  const remarcavel = d.status === 'ativa' && !degustacaoJaAconteceu(d);
  return (
    <div className="flex items-start gap-2 rounded-lg border border-border bg-muted/30 px-3 py-2">
      <CalendarClock className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
      <div className="min-w-0 flex-1">
        <p className="text-[13.5px] font-medium text-foreground">
          {diaComData(d.inicio)}, das {horaFalada(partesDeBrasilia(d.inicio).hora)} às {horaFalada(partesDeBrasilia(d.fim).hora)}
        </p>
        <p className="text-[12.5px] text-muted-foreground [overflow-wrap:anywhere]">
          {[onde, responsavel ? `Responsável: ${responsavel}` : 'Sem responsável', vagasFaladas(d)].join(' · ')}
        </p>
      </div>
      <InfoDica rotulo="Sobre o horário da degustação">
        O dia, a hora, o local e o responsável são os da degustação, iguais para todos os clientes dela.
        {remarcavel && ' Para mudar, remarque a degustação na agenda.'}
      </InfoDica>
    </div>
  );
}

/**
 * Rótulo de um grupo com vários controles. Não é `<label>` de propósito: o
 * clique no rótulo acionaria o primeiro botão de dentro (um participante, o
 * "x" de uma restrição).
 */
/** A mesma borda vermelha do `Campo` (Campos.tsx), para o grupo que não é label. */
const GRUPO_FALTANDO =
  '[&_input.glass-input]:!border-destructive [&_[role=combobox].glass-input]:!border-destructive '
  + '[&_div.glass-input]:!border-destructive';

function Grupo({
  label, dica, className, children, falta = false,
}: {
  label: string;
  dica?: string;
  className?: string;
  children: ReactNode;
  /** Falta preencher: o campo de dentro ganha a borda vermelha. */
  falta?: boolean;
}) {
  return (
    <div data-falta={falta || undefined} className={cn('flex flex-col gap-1.5', falta && GRUPO_FALTANDO, className)}>
      <span className="flex items-center gap-1 text-[12.5px] font-medium text-muted-foreground">
        {label}
        {dica && <InfoDica rotulo={`Sobre: ${label}`}>{dica}</InfoDica>}
      </span>
      {children}
    </div>
  );
}

function Chip({
  ativo, onClick, disabled, children,
}: {
  ativo: boolean;
  onClick: () => void;
  disabled?: boolean;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={ativo}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        'inline-flex min-h-[36px] items-center gap-1 rounded-full border px-3 py-1.5 text-[13px] font-medium transition-colors',
        'focus:outline-none focus:ring-2 focus:ring-primary/30 disabled:cursor-not-allowed disabled:opacity-60',
        ativo ? 'border-primary bg-primary/10 text-primary' : 'border-border text-muted-foreground hover:text-foreground',
      )}
    >
      {ativo && <Check className="h-3.5 w-3.5 shrink-0" />}
      {children}
    </button>
  );
}

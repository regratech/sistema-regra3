// Um orçamento de evento (/produtos/precificacao/:id; "novo" para criar).
//
// Refeito em 14/10/2026 para ser rápido de usar, no celular e no computador:
//   * em cima, PARA QUEM: um campo só que acha o negócio ou o cliente (o
//     orçamento do buffet é sempre de alguém). Simulação ou proposta só se
//     pergunta no Salvar (pedido da dona, 15/10/2026);
//   * convidados com menos e mais, data e nome já sugeridos pelo negócio;
//   * o cardápio abre uma janela com busca e as partes do cardápio, onde se
//     marcam vários pratos de uma vez;
//   * equipe e margens ficam fechadas, com o resumo na linha (quase ninguém
//     mexe nelas a cada orçamento), e abrem no clique;
//   * o preço fica sempre à vista: ao lado no computador, embaixo no celular,
//     junto do Salvar.
// Salvar grava o orçamento e registra no histórico do negócio (ou do cliente)
// com o PDF do resultado. Só o Salvar registra: mexer nos números não enche
// o histórico. A conta é a da planilha da Regra 3 (src/lib/precificacao.ts).
//
// Pedido da dona, 16/10/2026: "coloca as abas de montar proposta já aqui no
// orçamento porque aí ele já escolhe tudo". Em cima, as abas Orçamento (o de
// sempre), Evento, Adicionais, Resumo e Visual e PDF (?aba= no endereço). A
// proposta é feita do orçamento AO VIVO: mudar um prato ou os convidados já
// aparece no Resumo e no Visual. O Evento é o do negócio (e volta para ele no
// Salvar) ou, sem negócio, o da proposta (src/lib/evento-do-orcamento.ts). Um
// Salvar só grava tudo; o Baixar PDF pergunta o canal, baixa o arquivo e o
// registra no histórico. O Ver o PDF (16/10/2026) mostra o arquivo antes, sem
// registrar nada; o orçamento novo aberto pela operação já chega com o negócio,
// o cliente, os convidados, a data e o nome no endereço.
import { useCallback, useEffect, useMemo, useRef, useState, type InputHTMLAttributes, type ReactNode } from 'react';
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import {
  AlertTriangle, ArrowLeft, Calculator, CalendarDays, ChevronDown, ClipboardList, Copy, Minus, Palette, Plus, RefreshCw, SlidersHorizontal, Sparkles, UserRound, Users, X,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Drawer, DrawerContent, DrawerHeader, DrawerTitle } from '@/components/ui/drawer';
import { Abas, AreaTexto, Campo, Grade, Texto } from '@/components/crm/Campos';
import Selecao from '@/components/Selecao';
import CodigoBadge from '@/components/CodigoBadge';
import EscolherContato, { type OpcaoDeContato } from '@/components/produtos/EscolherContato';
import ProfissionaisDaFuncao from '@/components/produtos/ProfissionaisDaFuncao';
import CardapioProntoMenu, { type CardapioEmUso } from '@/components/produtos/CardapioProntoMenu';
// A janela dos pratos mora em EscolherPratos desde 19/10/2026: a dos cardápios prontos usa a mesma.
import EscolherPratos from '@/components/produtos/EscolherPratos';
import { contarPratos, layoutDaProposta, pratosComCustoDeHoje, queEntram, rotuloDoCardapio } from '@/lib/cardapio-pronto';
import { rotuloDoLayout } from '@/components/produtos/layout-do-cardapio';
import ClienteForm from '@/components/crm/ClienteForm';
import LeadForm from '@/components/crm/LeadForm';
import EquipeForm from '@/components/crm/EquipeForm';
import { formatarTelefone } from '@/lib/telefone';
import CampoDinheiro from '@/components/CampoDinheiro';
import CampoNumero from '@/components/produtos/CampoNumero';
import InfoDica from '@/components/InfoDica';
import ConfirmDialog from '@/components/ConfirmDialog';
import PassoEvento from '@/components/proposta/PassoEvento';
import PassoAdicionais from '@/components/proposta/PassoAdicionais';
import PassoResumo from '@/components/proposta/PassoResumo';
import ResumoImpresso from '@/components/proposta/ResumoImpresso';
import VisualDaProposta from '@/components/proposta/VisualDaProposta';
import PerfilDoBuffetDialog from '@/components/proposta/PerfilDoBuffetDialog';
import CanalDaPropostaDialog from '@/components/proposta/CanalDaPropostaDialog';
import PreviaDoPdfDialog from '@/components/proposta/PreviaDoPdfDialog';
import { usePropostaDoOrcamento } from '@/hooks/use-proposta-do-orcamento';
import { caminhosDasFotos, dadosDaProposta, hojeNoComputador, nomeDoPdf, useEnderecosDasFotos, type BaseDaProposta } from '@/hooks/use-proposta';
import { aplicarLayout, escolherModelo } from '@/lib/proposta-edicao';
import { faltaNoEvento } from '@/lib/evento-do-orcamento';
import { abrirEmNovaAba } from '@/lib/abrir-arquivo';
import { registrarPropostaEnviada, type CanalDaProposta } from '@/lib/proposta-historico';
import { baixarArquivo, gerarPdfDaProposta, gerarPdfDoResumo } from '@/proposta/gerar-pdf';
import { investimentoDaProposta } from '@/proposta/montar';
import { modeloPorId, type ApoioDoModelo } from '@/proposta/nucleo';
import { useSetHeaderActions } from '@/contexts/HeaderActionsContext';
import { useAuth } from '@/contexts/AuthContext';
import { useItensDasFichas, usePrecosDeReferencia, useReceitas } from '@/hooks/use-produtos';
import { usePrecificacaoEscopo } from '@/hooks/use-precificacao-escopo';
import { brl } from '@/lib/financeiro';
import { cn } from '@/lib/utils';
import { semAcento } from '@/lib/robo';
import { posicaoDaCategoria, type ItemDaFicha, type Receita } from '@/lib/produtos';
import {
  EQUIPE_PADRAO, REFERENCIA_DAS_VERBAS, TIPOS_DO_ORCAMENTO, comoPadraoDoOrcamento, aptoParaFuncao, comDiariasDaEquipe, diariaDaPessoa, comoPadrao, diariaDaFuncao, diariasDaEquipe, equipeInicial, avisosDoOrcamento, calcularOrcamento, custoBaseDaReceita, orcamentoNovo,
  problemaNoOrcamento, quantidadeDaFuncao,
  type FuncaoDaEquipe, type ItemDoOrcamento, type Orcamento, type Resultado, type TipoDoOrcamento,
} from '@/lib/precificacao';
import {
  type CardapioPronto, type NegocioParaOrcar, buscarOrcamento, buscarPadraoDoOrcamento, salvarPadraoDoOrcamento, clientesParaOrcar, codigoDoOrcamento, despesaFixaDoFinanceiro, equipeDoBuffet, listarEquipePadrao, negociosParaOrcar, salvarEquipePadrao, percentuaisDoFinanceiro, registrarOrcamentoNoHistorico,
  salvarOrcamento,
} from '@/lib/precificacao-store';

/** Convidados: o número grande com menos e mais (de 10 em 10), e digitável. */
function Convidados({ valor, onMudar }: { valor: number; onMudar: (v: number) => void }) {
  const passo = (d: number) => onMudar(Math.max(1, Math.round((valor + d) / 10) * 10 || 1));
  const botao = cn(
    'flex h-8 w-7 shrink-0 items-center justify-center rounded-md border border-border text-muted-foreground',
    'transition-colors hover:bg-muted hover:text-foreground disabled:pointer-events-none disabled:opacity-40',
  );
  return (
    <div className="flex items-center gap-1">
      <button type="button" className={botao} aria-label="Menos 10 convidados" onClick={() => passo(-10)} disabled={valor <= 1}>
        <Minus className="h-3.5 w-3.5" />
      </button>
      <div className="w-14">
        <CampoNumero
          valor={valor}
          onMudar={(v) => onMudar(v == null ? 0 : Math.max(0, Math.trunc(v)))}
          inputMode="numeric"
          aria-label="Convidados"
          className={cn('h-8 px-1 text-center', !(valor >= 1) && '!border-destructive')}
        />
      </div>
      <button type="button" className={botao} aria-label="Mais 10 convidados" onClick={() => passo(10)}>
        <Plus className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}

/** Um bloco da tela. Recolhível: o resumo fica na linha do título. */
function Bloco({
  titulo, dica, resumo, children, recolhivel = false, aberto: abertoNoInicio = true, acao, extra,
}: {
  titulo: string;
  dica?: string;
  resumo?: ReactNode;
  /** Entre o título e o resumo (o "Cardápio pronto" do bloco Cardápio). */
  extra?: ReactNode;
  children: ReactNode;
  recolhivel?: boolean;
  aberto?: boolean;
  acao?: ReactNode;
}) {
  const [aberto, setAberto] = useState(abertoNoInicio);
  // O título pequeno em maiúsculas das fichas (Secao). O resumo fica na mesma
  // linha, à direita, para dar a informação sem abrir.
  const cabeca = (
    <span className={cn('flex min-w-0 flex-1 items-center gap-1.5', extra && 'flex-wrap gap-y-1')}>
      <span className="text-[12px] font-semibold uppercase tracking-wide text-muted-foreground">{titulo}</span>
      {dica && <InfoDica compacto rotulo={`Sobre: ${titulo.toLowerCase()}`}>{dica}</InfoDica>}
      {extra && <span className="ml-1 flex min-w-0 items-center">{extra}</span>}
      {resumo && <span className="ml-auto truncate pl-2 text-[12.5px] tabular-nums text-muted-foreground">{resumo}</span>}
    </span>
  );
  if (!recolhivel) {
    return (
      <section className="space-y-1.5">
        <div className="flex min-h-[24px] items-center gap-2">{cabeca}{acao}</div>
        {children}
      </section>
    );
  }
  return (
    <section className="rounded-md border border-border/70">
      <div className="flex items-center gap-2 px-2.5 py-1.5">
        <button type="button" aria-expanded={aberto} onClick={() => setAberto((a) => !a)}
          className="flex min-w-0 flex-1 items-center gap-2 text-left">
          {cabeca}
          <ChevronDown className={cn('h-4 w-4 shrink-0 text-muted-foreground transition-transform', aberto && 'rotate-180')} />
        </button>
        {acao}
      </div>
      <div hidden={!aberto} className="border-t border-border/70 px-2.5 pb-2.5 pt-2.5">{children}</div>
    </section>
  );
}

const SEM_FICHA: ItemDaFicha[] = [];

// As grades das listas, no desenho da equipe do evento (EquipeDoNegocio): no
// computador uma faixa baixa alinhada ao cabeçalho; no celular a linha flui.
const GRADE_PRATO = 'sm:grid sm:grid-cols-[minmax(0,1fr)_6rem_6.5rem_6.5rem_1.75rem] sm:items-center sm:gap-3';
const GRADE_EQUIPE = 'sm:grid sm:grid-cols-[minmax(0,1fr)_8.5rem_6.5rem_2.5rem_6.5rem_1.75rem_1.75rem] sm:items-center sm:gap-3';
const pct = (n: number) => `${n.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`;

interface Estado { orcamento: Orcamento; itens: ItemDoOrcamento[]; equipe: FuncaoDaEquipe[] }
/** Um PDF já gerado: o da prévia, que o Baixar e registrar reaproveita. */
interface PdfGerado { doc: 'proposta' | 'resumo'; pdf: Blob; nomeArquivo: string }

// As abas da tela (16/10/2026). O valor vai no ?aba= do endereço.
type Aba = 'orcamento' | 'evento' | 'adicionais' | 'resumo' | 'visual';
const ABAS: { value: Aba; label: string; icone: typeof Calculator }[] = [
  { value: 'orcamento', label: 'Orçamento', icone: Calculator },
  { value: 'evento', label: 'Evento', icone: CalendarDays },
  { value: 'adicionais', label: 'Adicionais', icone: Sparkles },
  { value: 'resumo', label: 'Resumo', icone: ClipboardList },
  { value: 'visual', label: 'Visual e PDF', icone: Palette },
];
const ehAba = (v: string | null): v is Aba => ABAS.some((a) => a.value === v);

/** Como a proposta foi, na frase do histórico. */
const COMO_FOI: Record<CanalDaProposta, string> = {
  whatsapp: 'por WhatsApp', email: 'por e-mail', presencial: 'em mãos', outro: 'por outro canal',
};
/**
 * O negócio escolhido no orçamento: traz o cliente e, se o orçamento ainda não
 * tem, o nome, os convidados e a data. O mesmo para o escolhido à mão e para o
 * que chega pelo endereço (o "Novo orçamento" da operação).
 */
function comNegocio(o: Orcamento, n: NegocioParaOrcar | null | undefined): Orcamento {
  if (!n) return o;
  const oo = { ...o, cliente_id: n.cliente_id ?? o.cliente_id };
  if (!oo.nome.trim()) oo.nome = [n.titulo, n.cliente].filter(Boolean).join(' · ');
  if (n.convidados && n.convidados > 0) oo.convidados = n.convidados;
  if (n.data_desejada && !oo.data_evento) oo.data_evento = n.data_desejada;
  return oo;
}

/** Os parâmetros que o "Novo orçamento" da operação manda no endereço. */
const PARAMETROS_DO_NOVO = ['lead', 'cliente', 'convidados', 'data', 'nome'] as const;
const SEM_CLIENTE = { nome: '', telefone: '', email: '' };
const NAO_SALVO = 'O orçamento não foi salvo.';
const TRAVA = 'Preencha os campos com borda vermelha';

// ── A página ────────────────────────────────────────────────────────────────

export default function OrcamentoPage() {
  const { id } = useParams<{ id: string }>();
  const novo = !id || id === 'novo';
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { user } = useAuth();
  const escopo = usePrecificacaoEscopo();
  const { isAdmin, empresaId, podeEditar, pronto } = escopo;
  const location = useLocation();
  // A aba aberta fica no endereço (?aba=evento), para um link já abrir nela.
  const [busca, setBusca] = useSearchParams();
  const pedida = busca.get('aba');
  const aba: Aba = ehAba(pedida) ? pedida : 'orcamento';
  const mudarAba = (v: Aba) => setBusca((b) => {
    const n = new URLSearchParams(b);
    if (v === 'orcamento') n.delete('aba'); else n.set('aba', v);
    return n;
  }, { replace: true });

  // As receitas e o custo de hoje de cada uma (ficha técnica x preço de referência).
  const { data: receitas = [] } = useReceitas(escopo);
  const { data: itensDasFichas = SEM_FICHA } = useItensDasFichas(escopo);
  const { produtos, porProduto: precos } = usePrecosDeReferencia(escopo);
  const custoDeHoje = useMemo(() => {
    const porId = new Map(produtos.map((p) => [p.id, p]));
    const fichas = new Map<string, ItemDaFicha[]>();
    itensDasFichas.forEach((i) => {
      const l = fichas.get(i.receita_id);
      if (l) l.push(i); else fichas.set(i.receita_id, [i]);
    });
    const mapa = new Map<string, number | null>();
    receitas.forEach((r) => mapa.set(r.id, custoBaseDaReceita(r, fichas.get(r.id) ?? SEM_FICHA, porId, precos)));
    return mapa;
  }, [receitas, itensDasFichas, produtos, precos]);
  const receitaPorId = useMemo(() => new Map(receitas.map((r) => [r.id, r])), [receitas]);

  // O orçamento: o gravado, ou um novo com os padrões (margem e imposto do Financeiro).
  const carregado = useQuery({
    queryKey: ['prec', 'orcamento', novo ? 'novo' : id, empresaId ?? 'regra3'],
    enabled: pronto,
    staleTime: Infinity,
    queryFn: async (): Promise<Estado | null> => {
      if (!novo) return buscarOrcamento(id!);
      // O novo nasce com o que o buffet já cadastrou: margem e imposto e a
      // despesa fixa do Financeiro, e as diárias da equipe dele.
      const [fin, pessoas, despesa, padrao, padroes] = await Promise.all([
        percentuaisDoFinanceiro(empresaId),
        empresaId ? equipeDoBuffet(empresaId) : Promise.resolve([]),
        empresaId ? despesaFixaDoFinanceiro(empresaId) : Promise.resolve(null),
        empresaId ? listarEquipePadrao(empresaId) : Promise.resolve([]),
        // Os padrões do orçamento do buffet (16/10/2026); sem eles, os da planilha.
        empresaId ? buscarPadraoDoOrcamento(empresaId) : Promise.resolve(null),
      ]);
      return {
        orcamento: orcamentoNovo({
          empresaId: isAdmin ? null : empresaId,
          margemDoFinanceiro: fin.margem,
          impostoDoFinanceiro: fin.imposto,
          despesasFixasDoFinanceiro: despesa?.pct ?? null,
          padrao: padroes,
        }),
        itens: [],
        // A equipe padrão do buffet; sem ela, a da planilha.
        equipe: equipeInicial(padrao, diariasDaEquipe(pessoas)),
      };
    },
  });

  const [estado, setEstado] = useState<Estado | null>(null);
  const [gravado, setGravado] = useState<string>('');
  // O admin trocou de buffet no seletor: o orçamento novo recomeça com os
  // padrões do outro buffet.
  const empresaAntes = useRef(empresaId);
  useEffect(() => {
    if (empresaAntes.current === empresaId) return;
    empresaAntes.current = empresaId;
    if (novo) { setEstado(null); setGravado(''); }
  }, [empresaId, novo]);
  useEffect(() => {
    if (carregado.data && !estado) {
      setEstado(carregado.data);
      setGravado(novo ? '' : JSON.stringify(carregado.data));
    }
  }, [carregado.data, estado, novo]);

  // Para quem: os negócios e os clientes do buffet (o admin da Regra 3 não tem).
  const comVinculo = pronto && !isAdmin && !!empresaId;
  // A equipe do buffet (as diárias por função) e a despesa fixa do Financeiro.
  const pessoasQ = useQuery({ queryKey: ['prec', 'equipe', empresaId], enabled: comVinculo, queryFn: () => equipeDoBuffet(empresaId!) });
  const diarias = useMemo(() => diariasDaEquipe(pessoasQ.data ?? []), [pessoasQ.data]);
  const despesaQ = useQuery({ queryKey: ['prec', 'despesa-fixa', empresaId], enabled: comVinculo, queryFn: () => despesaFixaDoFinanceiro(empresaId!) });
  const negocios = useQuery({ queryKey: ['prec', 'negocios', empresaId], enabled: comVinculo, queryFn: () => negociosParaOrcar(empresaId!) });
  const clientes = useQuery({ queryKey: ['prec', 'clientes', empresaId], enabled: comVinculo, queryFn: () => clientesParaOrcar(empresaId!) });

  // Pedido da dona, 16/10/2026: o "Novo orçamento" da operação abre esta tela
  // com o negócio, o cliente, os convidados, a data e o nome do evento no
  // endereço. Só no orçamento novo: o negócio entra como se escolhido à mão
  // (traz o cliente e o resto) e depois valem os números da operação, que são
  // os do evento de verdade. Feito uma vez, os parâmetros saem do endereço.
  const preenchidoPeloEndereco = useRef(false);
  useEffect(() => {
    if (!novo || !estado || preenchidoPeloEndereco.current) return;
    const lead = busca.get('lead');
    const cliente = busca.get('cliente');
    const convidados = Number(busca.get('convidados'));
    const data = busca.get('data');
    const nome = busca.get('nome')?.trim() ?? '';
    if (!PARAMETROS_DO_NOVO.some((k) => busca.has(k))) return;
    // Espera as listas do buffet para achar o negócio e o cliente.
    if (comVinculo && ((lead && !negocios.isFetched) || (cliente && !clientes.isFetched))) return;
    preenchidoPeloEndereco.current = true;
    setEstado((e) => {
      if (!e) return e;
      let oo = e.orcamento;
      if (comVinculo) {
        const n = lead ? negocios.data?.find((x) => x.id === lead) : undefined;
        const c = cliente ? clientes.data?.find((x) => x.id === cliente) : undefined;
        if (n) oo = comNegocio({ ...oo, lead_id: n.id }, n);
        if (c && (!n || !oo.cliente_id)) oo = { ...oo, cliente_id: c.id };
        if (c && !n && !nome && !oo.nome.trim()) oo = { ...oo, nome: c.nome };
      }
      if (Number.isFinite(convidados) && convidados >= 1) oo = { ...oo, convidados: Math.trunc(convidados) };
      if (data && /^\d{4}-\d{2}-\d{2}$/.test(data)) oo = { ...oo, data_evento: data };
      if (nome) oo = { ...oo, nome: nome.slice(0, 200) };
      return { ...e, orcamento: oo };
    });
    setBusca((b) => {
      const n = new URLSearchParams(b);
      PARAMETROS_DO_NOVO.forEach((k) => n.delete(k));
      return n;
    }, { replace: true });
  }, [novo, estado, busca, setBusca, comVinculo, negocios.isFetched, negocios.data, clientes.isFetched, clientes.data]);

  const [salvando, setSalvando] = useState(false);
  const [escolhendo, setEscolhendo] = useState(false);
  const [detalhes, setDetalhes] = useState(false);
  const [sair, setSair] = useState(false);
  const [novoCliente, setNovoCliente] = useState<{ nome: string } | null>(null);
  const [novoNegocio, setNovoNegocio] = useState(false);
  // "Novo na equipe" de uma linha da equipe: o índice da função.
  const [novoNaEquipe, setNovoNaEquipe] = useState<number | null>(null);
  // O Salvar pergunta antes: simulação ou proposta (e se é nova versão).
  const [perguntar, setPerguntar] = useState<{ novaVersao: boolean } | null>(null);
  // Tirar uma função da equipe pede confirmação (pedido da dona, 15/10/2026).
  const [tirarFuncao, setTirarFuncao] = useState<number | null>(null);
  // Pedido da dona, 19/10/2026: os cardápios prontos do buffet. O que foi
  // usado (ou salvo) por último nesta tela aparece no dropdown do Cardápio; o
  // escolhido com o orçamento já tendo pratos pergunta se troca ou junta.
  const [cardapioEmUso, setCardapioEmUso] = useState<CardapioEmUso | null>(null);
  const [trocarOuJuntar, setTrocarOuJuntar] = useState<CardapioPronto | null>(null);
  const resultado = useMemo(
    () => (estado ? calcularOrcamento(estado.orcamento, estado.itens, estado.equipe) : null),
    [estado],
  );
  const mudouOrcamento = !!estado && JSON.stringify(estado) !== gravado;

  // A proposta do orçamento: as abas Evento, Adicionais, Resumo e Visual e PDF.
  const proposta = usePropostaDoOrcamento({
    orcamentoId: estado?.orcamento.id ?? (novo ? null : id ?? null),
    empresaId: estado ? estado.orcamento.empresa_id : (isAdmin ? null : empresaId),
    leadId: estado?.orcamento.lead_id ?? null,
    clienteId: estado?.orcamento.cliente_id ?? null,
    dataEvento: estado?.orcamento.data_evento ?? null,
    pronto: pronto && !!estado,
  });
  const mudou = mudouOrcamento || proposta.mudou;
  // Os horários do evento são obrigatórios para a proposta (não para a simulação).
  const faltaEvento = faltaNoEvento(proposta.evento);
  const faltaNaProposta = faltaEvento.inicio || faltaEvento.fim;

  // A proposta montada do orçamento AO VIVO (o que muda na aba Orçamento já
  // aparece no Resumo e no Visual). Na aba Orçamento ela não é montada.
  const [hoje] = useState(hojeNoComputador);
  const naProposta = aba !== 'orcamento';
  const base = useMemo<BaseDaProposta | null>(() => (estado && resultado ? {
    orcamento: estado.orcamento,
    itens: estado.itens,
    preco: resultado.cascata.preco,
    cliente: proposta.cliente ? { nome: proposta.cliente.nome, telefone: proposta.cliente.telefone, email: proposta.cliente.email } : SEM_CLIENTE,
    nomeDoBuffet: proposta.nomeDoBuffet,
  } : null), [estado, resultado, proposta.cliente, proposta.nomeDoBuffet]);
  const visualEfetivo = proposta.visualEfetivo;
  const dados = useMemo(
    () => (naProposta && base && visualEfetivo ? dadosDaProposta(base, visualEfetivo, proposta.perfil, hoje) : null),
    [naProposta, base, visualEfetivo, proposta.perfil, hoje],
  );
  const dadosDoModelo = useCallback(
    (modeloId: string) => dadosDaProposta(base!, escolherModelo(visualEfetivo!, modeloId, proposta.perfil), proposta.perfil, hoje),
    [base, visualEfetivo, proposta.perfil, hoje],
  );
  const fotos = useEnderecosDasFotos(naProposta ? caminhosDasFotos(visualEfetivo, proposta.perfil) : []);
  const apoio = useMemo<ApoioDoModelo>(() => ({ urlDaFoto: fotos.urlDaFoto }), [fotos.urlDaFoto]);
  const [perfilAberto, setPerfilAberto] = useState(false);
  // O Baixar PDF: o canal que se pergunta e o documento sendo gerado.
  // Com `pronto`, o canal é do arquivo que veio da prévia (não gera de novo).
  const [pedirCanal, setPedirCanal] = useState<{ doc: 'proposta' | 'resumo'; pronto: PdfGerado | null } | null>(null);
  const [gerando, setGerando] = useState<'proposta' | 'resumo' | null>(null);
  // A prévia do PDF (16/10/2026): o arquivo na janela e o que está sendo gerado.
  const [previa, setPrevia] = useState<PdfGerado | null>(null);
  const [gerandoPrevia, setGerandoPrevia] = useState<'proposta' | 'resumo' | null>(null);
  const gravarProposta = proposta.gravar;

  // Fechar a aba com o que não foi salvo pergunta antes.
  useEffect(() => {
    if (!mudou) return;
    const aviso = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', aviso);
    return () => window.removeEventListener('beforeunload', aviso);
  }, [mudou]);

  const setO = <K extends keyof Orcamento>(k: K, v: Orcamento[K]) =>
    setEstado((e) => (e ? { ...e, orcamento: { ...e.orcamento, [k]: v } } : e));
  const setItem = (i: number, patch: Partial<ItemDoOrcamento>) =>
    setEstado((e) => (e ? { ...e, itens: e.itens.map((x, j) => (j === i ? { ...x, ...patch } : x)) } : e));
  const setFuncao = (i: number, patch: Partial<FuncaoDaEquipe>) =>
    setEstado((e) => (e ? { ...e, equipe: e.equipe.map((x, j) => (j === i ? { ...x, ...patch } : x)) } : e));

  const paraQuem = useCallback((o: Orcamento): string => {
    if (o.lead_id) {
      const n = negocios.data?.find((x) => x.id === o.lead_id);
      if (n) return [n.titulo, n.cliente].filter(Boolean).join(' · ') || 'Negócio';
    }
    if (o.cliente_id) return clientes.data?.find((c) => c.id === o.cliente_id)?.nome ?? '';
    return '';
  }, [negocios.data, clientes.data]);

  /** Grava tudo (o orçamento, a proposta e o evento) e devolve o id do orçamento gravado. */
  const salvar = useCallback(async (comoNovaVersao: boolean, tipo: TipoDoOrcamento): Promise<string | null> => {
    if (!estado || !resultado || salvando) return null;
    const problema = problemaNoOrcamento(estado.orcamento, estado.itens);
    if (problema) { toast.error(problema); return null; }
    setSalvando(true);
    try {
      const orcamento: Orcamento = {
        ...estado.orcamento,
        tipo,
        ...(comoNovaVersao ? { id: null, versao: estado.orcamento.versao + 1 } : {}),
        custo_total: resultado.custoTotal,
        preco_total: resultado.cascata.preco,
      };
      const novoId = await salvarOrcamento(orcamento, estado.itens, estado.equipe);
      // O código é o banco que dá: lê de volta para a tela e o PDF mostrarem.
      const codigo = orcamento.id === novoId && orcamento.codigo ? orcamento.codigo : await codigoDoOrcamento(novoId);
      const salvo: Estado = { ...estado, orcamento: { ...orcamento, id: novoId, codigo } };
      setEstado(salvo);
      setGravado(JSON.stringify(salvo));
      qc.invalidateQueries({ queryKey: ['prec', 'orcamentos'] });

      // A proposta e o evento no mesmo Salvar (16/10/2026), já com o id do
      // orçamento (o novo acabou de ganhar o dele). O evento do negócio volta
      // para o negócio.
      const errosDaProposta = await gravarProposta(novoId);
      errosDaProposta.forEach((m) => toast.error('Orçamento salvo, mas falta uma parte', { description: m }));

      // O histórico: só o orçamento do buffet, e só aqui, no Salvar.
      let onde: 'negocio' | 'cliente' | null = null;
      if (orcamento.empresa_id && (orcamento.lead_id || orcamento.cliente_id)) {
        try {
          const { gerarPdfDoOrcamento, nomeDoArquivo } = await import('@/lib/orcamento-pdf');
          const pdf = await gerarPdfDoOrcamento({
            orcamento: salvo.orcamento, itens: salvo.itens, equipe: salvo.equipe, resultado,
            paraQuem: paraQuem(orcamento), autor: (user?.user_metadata?.nome as string | undefined) ?? user?.email ?? null,
          });
          const tipo = orcamento.tipo === 'proposta' ? 'Proposta' : 'Simulação';
          onde = await registrarOrcamentoNoHistorico({
            empresaId: orcamento.empresa_id,
            leadId: orcamento.lead_id,
            clienteId: orcamento.cliente_id,
            orcamentoId: novoId,
            tipo: orcamento.tipo,
            resumo: `${tipo}${codigo ? ` #${codigo}` : ''} "${orcamento.nome}", versão ${orcamento.versao}: ${orcamento.convidados} convidados, ${brl(resultado.cascata.preco)} (${brl(resultado.precoPorConvidado)} por convidado).`,
            pdf,
            nomeArquivo: nomeDoArquivo(salvo.orcamento),
          });
          if (onde === 'negocio') qc.invalidateQueries({ queryKey: ['crm', 'leads', 'historico', orcamento.lead_id] });
          else qc.invalidateQueries({ queryKey: ['crm', 'interacoes', orcamento.cliente_id] });
        } catch (e) {
          toast.error('Salvo, mas não entrou no histórico', { description: (e as Error).message });
        }
      }

      const oQue = comoNovaVersao ? `Versão ${orcamento.versao} salva` : 'Orçamento salvo';
      toast.success(onde === 'negocio' ? `${oQue} no histórico do negócio, com o PDF.`
        : onde === 'cliente' ? `${oQue} no histórico do cliente, com o PDF.` : `${oQue}.`);
      // A aba aberta continua aberta no endereço novo.
      if (novo || comoNovaVersao) navigate(`/produtos/precificacao/${novoId}${location.search}`, { replace: true });
      return novoId;
    } catch (e) {
      toast.error('Não foi possível salvar', { description: (e as Error).message });
      return null;
    } finally {
      setSalvando(false);
    }
  }, [estado, resultado, salvando, qc, paraQuem, user, novo, navigate, gravarProposta, location.search]);

  // Antes de gravar, confere o que falta; só então pergunta o tipo.
  const pedirSalvar = useCallback((novaVersao: boolean) => {
    if (!estado || salvando) return;
    const problema = problemaNoOrcamento(estado.orcamento, estado.itens);
    if (problema) { toast.error(problema); return; }
    setPerguntar({ novaVersao });
  }, [estado, salvando]);

  // Ctrl+S (ou Cmd+S) salva.
  useEffect(() => {
    const atalho = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        if (podeEditar && (mudou || novo)) pedirSalvar(false);
      }
    };
    window.addEventListener('keydown', atalho);
    return () => window.removeEventListener('keydown', atalho);
  }, [pedirSalvar, podeEditar, mudou, novo]);

  const podeSalvar = podeEditar && !salvando && (mudou || novo);
  // Pedido da dona, 16/10/2026: obrigatório com borda vermelha desde a
  // abertura e o Salvar só libera preenchido. O que falta é o mesmo que o
  // salvar recusa (problemaNoOrcamento), e vai no title do botão travado.
  const problema = estado ? problemaNoOrcamento(estado.orcamento, estado.itens) : null;
  const tituloDoSalvar = problema && !salvando
    ? `Preencha os campos com borda vermelha. ${problema}`
    : 'Salvar (Ctrl+S)';
  // O "Montar a proposta" saiu em 16/10/2026: as abas da proposta estão aqui.
  const acoes = estado && podeEditar ? (
    <>
      {escopo.seletor}
      {!novo && estado.orcamento.id && (
        <Button variant="outline" className="shrink-0 px-2.5 sm:px-4" disabled={salvando || !!problema}
          title={problema && !salvando ? `Preencha os campos com borda vermelha. ${problema}` : 'Salva uma cópia com o número de versão seguinte'}
          onClick={() => pedirSalvar(true)}>
          <Copy className="h-4 w-4" />
          <span className="hidden sm:inline">Nova versão</span>
        </Button>
      )}
      <Button className="shrink-0" disabled={!podeSalvar || !!problema} onClick={() => pedirSalvar(false)} title={tituloDoSalvar}>
        {salvando ? 'Salvando…' : 'Salvar'}
      </Button>
    </>
  ) : <>{escopo.seletor}</>;
  useSetHeaderActions(acoes, [estado, podeEditar, salvando, mudou, novo, escopo.seletor]);

  if (carregado.isError) {
    return <p className="mx-4 mt-4 rounded-lg border border-destructive/30 bg-destructive/5 px-4 py-3 text-[13px] text-destructive md:mx-8">
      Não foi possível abrir o orçamento: {(carregado.error as Error).message}
    </p>;
  }
  if (carregado.isSuccess && carregado.data === null) {
    return <p className="mx-4 mt-4 text-[13.5px] text-muted-foreground md:mx-8">Orçamento não encontrado.</p>;
  }
  if (!estado || !resultado) {
    return (
      <div className="flex min-h-[40vh] items-center justify-center">
        <div className="h-7 w-7 animate-spin rounded-full border-4 border-primary border-t-transparent" />
      </div>
    );
  }

  const { orcamento: o, itens, equipe } = estado;
  // O admin trocou de buffet com um orçamento de outro aberto.
  if (!novo && o.empresa_id && empresaId && o.empresa_id !== empresaId) {
    return (
      <div className="mx-4 mt-6 max-w-xl rounded-lg border border-dashed border-border px-5 py-8 text-center md:mx-8">
        <p className="text-[14px] font-medium text-foreground">Este orçamento é de outro buffet</p>
        <Button variant="outline" className="mt-3" onClick={() => navigate('/produtos/precificacao')}>Ver os orçamentos deste buffet</Button>
      </div>
    );
  }
  const avisos = avisosDoOrcamento(o, resultado);
  const jaNoCardapio = new Set(itens.map((i) => i.receita_id).filter((x): x is string => !!x));
  const receitasDisponiveis = receitas.filter((r) => r.ativo && (r.empresa_id === null || r.empresa_id === o.empresa_id));

  const adicionarReceitas = (ids: string[]) => {
    const novos: ItemDoOrcamento[] = ids.map((rid) => receitaPorId.get(rid)).filter((r): r is Receita => !!r).map((r) => ({
      receita_id: r.id, nome: r.nome, categoria: r.categoria, medida: r.medida,
      porcao: r.porcao ?? 0, fator_correcao: r.fator_correcao || 1, custo_unidade: custoDeHoje.get(r.id) ?? null,
    }));
    setEstado((e) => (e ? { ...e, itens: [...e.itens, ...novos] } : e));
    if (novos.some((n) => !(n.porcao > 0))) toast.info('Algum prato veio sem porção: preencha a porção por convidado.');
  };

  // O cardápio pronto (19/10/2026): só no orçamento do buffet e para quem edita.
  const comCardapioPronto = podeEditar && !!empresaId && o.empresa_id === empresaId;
  /**
   * Traz os pratos do cardápio pronto com o custo de HOJE (o cardápio não
   * guarda custo). Trocar tira os pratos de agora; juntar põe só os que o
   * orçamento ainda não tem. O prato cuja receita saiu da lista vem sem custo.
   */
  const usarCardapio = (c: CardapioPronto, modo: 'trocar' | 'juntar') => {
    const entram = modo === 'juntar' ? queEntram(itens, c.itens) : c.itens;
    const disponiveis = new Set(receitasDisponiveis.map((r) => r.id));
    const { itens: novos, semReceita } = pratosComCustoDeHoje(entram, disponiveis, custoDeHoje);
    setEstado((e) => (e ? { ...e, itens: modo === 'trocar' ? novos : [...e.itens, ...novos] } : e));
    setCardapioEmUso({ id: c.id, nome: c.nome });
    const rotulo = rotuloDoCardapio(c.nome);
    // Pedido da dona, 19/10/2026 ("escolher o modelo de layout que ele vai usar
    // ou se vai usar o resumido"): o cardápio com layout manda a proposta sair
    // com ele, mesmo que ela já tivesse outro (a equipe escolheu este cardápio).
    // O modelo entra como se fosse escolhido à mão, com os textos de sempre.
    const layout = c.layout;
    if (layout && proposta.visual) {
      const perfil = proposta.perfil;
      proposta.setVisual((v) => (v ? aplicarLayout(v, layout, perfil) : v));
      const comOque = layout === 'resumo' ? 'com o resumo do evento' : `com o layout ${rotuloDoLayout(layout) ?? layout}`;
      const pratos = modo === 'trocar' ? `${contarPratos(novos.length)} no orçamento.`
        : novos.length === 0 ? 'Os pratos já estavam no orçamento.'
          : `${contarPratos(novos.length)} ${novos.length === 1 ? 'entrou' : 'entraram'} no orçamento.`;
      toast.success(`${rotulo} aplicado ${comOque}.`, { description: pratos });
    } else if (modo === 'juntar' && novos.length === 0) toast.info(`Os pratos do ${rotulo} já estavam no orçamento.`);
    else if (modo === 'juntar') toast.success(`${contarPratos(novos.length)} do ${rotulo} ${novos.length === 1 ? 'entrou' : 'entraram'} no orçamento.`);
    else toast.success(`${rotulo} no orçamento: ${contarPratos(novos.length)}.`);
    if (semReceita > 0) toast.warning(`${contarPratos(semReceita)} sem custo: a receita saiu da lista`);
    if (novos.some((n) => !(n.porcao > 0))) toast.info('Algum prato veio sem porção: preencha a porção por convidado.');
  };
  const escolherCardapio = (c: CardapioPronto) => {
    // Sem as receitas ainda, todo prato viria sem custo.
    if (receitas.length === 0) { toast.info('As receitas ainda estão carregando. Tente de novo em instantes.'); return; }
    if (itens.length === 0) usarCardapio(c, 'trocar');
    else setTrocarOuJuntar(c);
  };

  const atualizarCustos = () => {
    let mudaram = 0;
    const novos = itens.map((i) => {
      if (!i.receita_id || !custoDeHoje.has(i.receita_id)) return i;
      const c = custoDeHoje.get(i.receita_id) ?? null;
      if (c !== i.custo_unidade) mudaram += 1;
      return { ...i, custo_unidade: c };
    });
    setEstado((e) => (e ? { ...e, itens: novos } : e));
    toast.success(mudaram ? `${mudaram === 1 ? '1 prato atualizado' : `${mudaram} pratos atualizados`} pelo preço de hoje.` : 'Os custos já estavam em dia.');
  };

  // As funções que dá para escolher: as da equipe cadastrada do buffet (com a
  // diária e quantas pessoas fazem), as da planilha e a que já está na linha.
  const opcoesDeFuncao = (atual: string) => {
    const vistas = new Set<string>();
    const lista: { value: string; label: string; detalhe?: string }[] = [];
    const incluir = (nome: string) => {
      const k = semAcento(nome.trim());
      if (!k || vistas.has(k)) return;
      vistas.add(k);
      const d = diariaDaFuncao(nome, diarias);
      lista.push({ value: nome, label: nome, detalhe: d ? `${brl(d.diaria)} · ${d.pessoas} ${d.pessoas === 1 ? 'pessoa' : 'pessoas'}` : undefined });
    };
    [...diarias.values()].forEach((d) => incluir(d.funcao));
    EQUIPE_PADRAO.forEach((f) => incluir(f.funcao));
    if (atual) incluir(atual);
    return lista;
  };
  // Quem está na função. Escolhida a turma inteira e todos com diária, a
  // diária da linha vira a média deles (eles é que vão trabalhar).
  const vincular = (i: number, ids: string[]) => {
    const f = equipe[i];
    const valores = ids.map((id) => {
      const p = (pessoasQ.data ?? []).find((x) => x.id === id);
      return p ? diariaDaPessoa(p, f.funcao) : null;
    });
    const todos = ids.length > 0 && ids.length === quantidadeDaFuncao(f, o.convidados) && valores.every((v) => v != null);
    setFuncao(i, todos
      ? { pessoas: ids, valor_diaria: Math.round((valores as number[]).reduce((s, v) => s + v, 0) / ids.length * 100) / 100 }
      : { pessoas: ids });
  };
  // Quem nasceu pelo "Novo na equipe" já entra na função, se puder fazê-la.
  const pessoaNovaNaEquipe = (i: number, p: { id: string; funcoes: string[] | null; diaria: number | null; ativo: boolean }) => {
    void qc.invalidateQueries({ queryKey: ['prec', 'equipe', empresaId] });
    setEstado((e) => {
      if (!e) return e;
      const fn = e.equipe[i];
      if (!fn || !aptoParaFuncao({ funcoes: p.funcoes ?? [], diaria: p.diaria, ativo: p.ativo }, fn.funcao)) return e;
      const ids = fn.pessoas ?? [];
      return ids.includes(p.id) ? e : { ...e, equipe: e.equipe.map((x, j) => (j === i ? { ...x, pessoas: [...ids, p.id] } : x)) };
    });
  };
  const escolherFuncao = (i: number, nome: string) => {
    const d = diariaDaFuncao(nome, diarias);
    setFuncao(i, d ? { funcao: nome, valor_diaria: Math.round(d.diaria * 100) / 100 } : { funcao: nome });
  };
  // "Salvar como padrão do buffet" em Verbas e margens (16/10/2026).
  const salvarMargensComoPadrao = async () => {
    if (!empresaId) return;
    try {
      await salvarPadraoDoOrcamento(empresaId, comoPadraoDoOrcamento(o));
      void qc.invalidateQueries({ queryKey: ['prec', 'padrao-orcamento', empresaId] });
      qc.removeQueries({ queryKey: ['prec', 'orcamento', 'novo'] });
      toast.success('Estes números viraram os padrões do orçamento do buffet. Os próximos já nascem com eles.');
    } catch (e) {
      toast.error('Não foi possível salvar o padrão', { description: (e as Error).message });
    }
  };
  const salvarComoPadrao = async () => {
    if (!empresaId) return;
    try {
      await salvarEquipePadrao(empresaId, comoPadrao(equipe, diarias));
      void qc.invalidateQueries({ queryKey: ['prec', 'equipe-padrao', empresaId] });
      // O orçamento novo fica guardado na memória da tela: some para nascer com a equipe nova.
      qc.removeQueries({ queryKey: ['prec', 'orcamento', 'novo'] });
      toast.success('Esta equipe virou a padrão do buffet. Os próximos orçamentos já nascem com ela.');
    } catch (e) {
      toast.error('Não foi possível salvar a equipe padrão', { description: (e as Error).message });
    }
  };
  const usarDiariasDaEquipe = () => {
    setEstado((e) => (e ? { ...e, equipe: comDiariasDaEquipe(e.equipe, diarias) } : e));
    toast.success('Diárias trocadas pelas da equipe do buffet.');
  };

  // Cliente e negócio, cada um no seu campo (pedido da dona, 14/10/2026): todo
  // negócio tem um cliente, então escolher o negócio já traz o cliente (e
  // nome, convidados e data). Com o cliente escolhido, o negócio lista só os
  // dele. A busca acha pelo nome ou pelo código (#12).
  const dataBr = (iso: string | null) => (iso ? iso.slice(0, 10).split('-').reverse().join('/') : '');
  const opcoesCliente: OpcaoDeContato[] = (clientes.data ?? []).map((c) => ({
    value: c.id, nome: c.nome || 'Cliente sem nome', codigo: c.codigo,
    detalhe: c.telefone ? formatarTelefone(c.telefone) : undefined,
    telefone: c.telefone,
  }));
  const negociosDoCliente = (negocios.data ?? []).filter((n) => !o.cliente_id || n.cliente_id === o.cliente_id);
  const opcoesNegocio: OpcaoDeContato[] = negociosDoCliente.map((n) => ({
    value: n.id, nome: n.titulo || 'Negócio sem título', codigo: n.codigo,
    detalhe: [n.cliente, n.convidados ? `${n.convidados} convidados` : null, dataBr(n.data_desejada)].filter(Boolean).join(' · ') || undefined,
    telefone: n.cliente_telefone,
  }));
  const escolherCliente = (id: string | null) => setEstado((e) => {
    if (!e) return e;
    const oo = { ...e.orcamento, cliente_id: id };
    // O negócio de outro cliente sai.
    const n = negocios.data?.find((x) => x.id === oo.lead_id);
    if (!id || (n && n.cliente_id !== id)) oo.lead_id = null;
    if (id && !oo.nome.trim()) oo.nome = clientes.data?.find((c) => c.id === id)?.nome ?? '';
    return { ...e, orcamento: oo };
  });
  const aplicarNegocio = (id: string | null, lista: NegocioParaOrcar[] | undefined, clienteDoNovo?: string) => setEstado((e) => {
    if (!e) return e;
    const oo = { ...e.orcamento, lead_id: id };
    if (clienteDoNovo) oo.cliente_id = clienteDoNovo;
    return { ...e, orcamento: comNegocio(oo, id ? lista?.find((x) => x.id === id) : null) };
  });
  const escolherNegocio = (id: string | null) => aplicarNegocio(id, negocios.data);

  // Criar cliente e negócio sem sair do orçamento: as janelas do CRM, e o
  // novo já entra escolhido.
  const clienteCriado = (c: { id: string; nome: string }) => {
    void qc.invalidateQueries({ queryKey: ['prec', 'clientes', empresaId] });
    setEstado((e) => (e ? { ...e, orcamento: {
      ...e.orcamento, cliente_id: c.id, lead_id: null, nome: e.orcamento.nome.trim() ? e.orcamento.nome : c.nome,
    } } : e));
  };
  const negocioCriado = async (l: { id: string; cliente_id: string }) => {
    await qc.refetchQueries({ queryKey: ['prec', 'negocios', empresaId] });
    void qc.invalidateQueries({ queryKey: ['prec', 'clientes', empresaId] });
    aplicarNegocio(l.id, qc.getQueryData<NegocioParaOrcar[]>(['prec', 'negocios', empresaId]), l.cliente_id);
  };

  const voltar = () => (mudou ? setSair(true) : navigate('/produtos/precificacao'));
  const indices = itens.map((_, i) => i).sort((a, b) =>
    posicaoDaCategoria(itens[a].categoria) - posicaoDaCategoria(itens[b].categoria) || a - b);
  const semVinculo = !!o.empresa_id && !o.lead_id && !o.cliente_id;
  // Verbas e margens vem fechado: com algum campo de borda vermelha lá dentro,
  // o resumo da linha avisa (fechado, a borda não aparece).
  // ── O PDF da proposta (16/10/2026, "faz o pdf entrar sozinho no histórico") ──
  // Baixar PDF pergunta o canal, salva o que mudou, gera o arquivo, baixa e
  // registra no histórico do negócio (ou do cliente) com o total da proposta.
  // O orçamento da Regra 3 (sem buffet) só baixa.
  const investimento = visualEfetivo ? investimentoDaProposta(resultado.cascata.preco, o.convidados, visualEfetivo) : null;
  const registraNoHistorico = !!o.empresa_id && !!(o.lead_id || o.cliente_id);
  const pdfTravado = faltaNaProposta || (podeEditar && !!problema) ? TRAVA : null;
  const precisaSalvarAntes = podeEditar && (mudou || novo || !o.id);
  const salvarAntesDoPdf = () => salvar(false, o.id ? o.tipo : 'proposta');
  /** Gera o arquivo do que está na tela agora (o Salvar só grava o mesmo). */
  const gerarArquivo = async (doc: 'proposta' | 'resumo'): Promise<PdfGerado | null> => {
    const modelo = modeloPorId(visualEfetivo?.modelo_id);
    if (!dados || !investimento || (doc === 'proposta' && !modelo)) return null;
    const pdf = doc === 'proposta'
      ? await gerarPdfDaProposta({ modelo: modelo!, dados, apoio })
      : await gerarPdfDoResumo({ dados, investimento, urlDaFoto: fotos.urlDaFoto, convidados: o.convidados, hoje });
    return { doc, pdf, nomeArquivo: `${nomeDoPdf(doc, dados.evento.cliente, o.nome)}.pdf` };
  };
  /**
   * Baixa e registra. Com `pronto` (o arquivo da prévia), não gera de novo:
   * o que baixa e entra no histórico é o mesmo arquivo que a pessoa viu.
   */
  const baixarPdf = async (doc: 'proposta' | 'resumo', canal: CanalDaProposta | null, pronto?: PdfGerado) => {
    const modelo = modeloPorId(visualEfetivo?.modelo_id);
    if (!dados || !investimento || (doc === 'proposta' && !modelo)) return;
    setGerando(doc);
    try {
      let orcamentoId = o.id;
      if (precisaSalvarAntes) {
        orcamentoId = await salvarAntesDoPdf();
        if (!orcamentoId) return;
      }
      const arquivo = pronto ?? await gerarArquivo(doc);
      if (!arquivo) return;
      const { pdf, nomeArquivo } = arquivo;
      baixarArquivo(pdf, nomeArquivo);
      if (!canal || !registraNoHistorico || !orcamentoId || !o.empresa_id) { toast.success('PDF baixado.'); return; }
      const oQue = doc === 'proposta' ? modelo!.manifesto.nome : 'resumo do evento';
      try {
        const onde = await registrarPropostaEnviada({
          empresaId: o.empresa_id,
          leadId: o.lead_id,
          clienteId: o.cliente_id,
          orcamentoId,
          canal,
          valor: investimento.total,
          resumo: `Proposta enviada ${COMO_FOI[canal]}: ${oQue}, ${o.convidados} convidados, ${brl(investimento.total)} (${brl(investimento.porConvidado)} por convidado).`,
          pdf,
          nomeArquivo,
        });
        if (onde === 'negocio') void qc.invalidateQueries({ queryKey: ['crm', 'leads', 'historico', o.lead_id] });
        else {
          // No cliente, o PDF entra nos documentos e a interação na lista dele.
          void qc.invalidateQueries({ queryKey: ['crm', 'interacoes', o.cliente_id] });
          void qc.invalidateQueries({ queryKey: ['crm', 'documentos', o.cliente_id] });
        }
        toast.success(`PDF baixado e registrado no histórico do ${onde === 'negocio' ? 'negócio' : 'cliente'}.`);
      } catch (e) {
        toast.error('PDF baixado, mas não entrou no histórico', { description: (e as Error).message });
      }
    } catch (e) {
      toast.error('Não foi possível gerar o PDF', { description: (e as Error).message });
    } finally {
      setGerando(null);
    }
  };
  // Pedido da dona, 19/10/2026: na aba Visual e PDF, "O que vai para o cliente"
  // decide o documento dos botões (a proposta com o modelo ou o resumo). A aba
  // Resumo continua sempre com o resumo.
  const docDoVisual: 'proposta' | 'resumo' = proposta.visual?.documento === 'resumo' ? 'resumo' : 'proposta';
  const pedirPdf = (doc: 'proposta' | 'resumo') => {
    if (pdfTravado || gerando || gerandoPrevia) return;
    if (registraNoHistorico) setPedirCanal({ doc, pronto: null });
    else void baixarPdf(doc, null);
  };
  // Pedido da dona, 16/10/2026: "opção de visualizar prévia dos PDFs". O Ver o
  // PDF gera o arquivo com as mesmas funções do Baixar e mostra numa janela,
  // sem salvar (as fotos já estão enviadas e o arquivo sai do que está na
  // tela) e sem registrar nada. O "Baixar e registrar" da janela segue o
  // caminho do Baixar com o MESMO arquivo: pergunta o canal, salva o que falta
  // e registra. Fechar a janela não registra nada.
  const verPdf = async (doc: 'proposta' | 'resumo') => {
    if (pdfTravado || gerando || gerandoPrevia) return;
    setGerandoPrevia(doc);
    try {
      const arquivo = await gerarArquivo(doc);
      if (arquivo) setPrevia(arquivo);
    } catch (e) {
      toast.error('Não foi possível gerar a prévia', { description: (e as Error).message });
    } finally {
      setGerandoPrevia(null);
    }
  };
  const baixarAPrevia = () => {
    const arquivo = previa;
    setPrevia(null);
    if (!arquivo) return;
    if (registraNoHistorico) setPedirCanal({ doc: arquivo.doc, pronto: arquivo });
    else void baixarPdf(arquivo.doc, null, arquivo);
  };
  // Imprimir: a página de impressão de antes (lê o que está gravado; com
  // mudança, salva antes). A aba abre já no clique, senão o navegador bloqueia.
  const imprimir = (doc: 'proposta' | 'resumo') => {
    const endereco = (oid: string) => `/produtos/precificacao/${oid}/proposta/imprimir?doc=${doc}`;
    if (!precisaSalvarAntes && o.id) { window.open(endereco(o.id), '_blank', 'noopener'); return; }
    void abrirEmNovaAba(async () => {
      const oid = await salvarAntesDoPdf();
      if (!oid) throw new Error(NAO_SALVO);
      return endereco(oid);
    }).catch((e: Error) => { if (e.message !== NAO_SALVO) toast.error('Não foi possível abrir a impressão', { description: e.message }); });
  };

  const problemaNasMargens =!(o.margem_pct < 100) || !(o.comissao_pct < 100) || !(o.outros_pct < 100)
    || !(o.imposto_pct < 100) || !(o.cmv_alvo_pct > 0);

  return (
    <div className="max-w-6xl px-3 pb-24 text-[13px] md:px-6 lg:pb-8 [&_input.glass-input]:h-8 [&_input.glass-input]:py-1 [&_input.glass-input]:text-[13px] [&_button.glass-input]:h-8 [&_button.glass-input]:py-1 [&_button.glass-input]:text-[13px] [&_label>span]:text-[12px] [&_.glass-input]:!rounded [&_input.glass-input]:!rounded">
      {/* O voltar como botão de verdade (pedido da dona, 15/10/2026): área de
          clique com fundo no passar do mouse, alinhado ao conteúdo, e na mesma
          linha o aviso do que ainda não foi salvo. */}
      <div className="-ml-2 mb-2 flex min-h-[32px] items-center justify-between gap-2">
        <button type="button" onClick={voltar} title="Voltar à lista de orçamentos"
          className="inline-flex h-8 items-center gap-1.5 rounded-md px-2 text-[13px] font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground">
          <ArrowLeft className="h-4 w-4" /> Voltar aos orçamentos
        </button>
        {podeEditar && !novo && mudou && (
          <span className="inline-flex items-center gap-1.5 text-[12px] text-warning">
            <span className="h-1.5 w-1.5 rounded-full bg-warning" /> Alterações não salvas
          </span>
        )}
      </div>

      {/* As abas (16/10/2026): o orçamento e a proposta na mesma tela. O ponto
          vermelho diz que a aba tem campo de borda vermelha. */}
      <div className="mb-3">
        <Abas abas={ABAS.map((a) => ({
          ...a,
          alerta: (a.value === 'orcamento' && !!problema) || (a.value === 'evento' && !!proposta.evento && faltaNaProposta),
        }))} ativa={aba} onChange={mudarAba} />
      </div>

      {/* Simulação ou proposta: só no Salvar. As duas entram no histórico. */}
      <Dialog open={!!perguntar} onOpenChange={(v) => !v && setPerguntar(null)}>
        <DialogContent className="gap-3 sm:max-w-sm">
          <DialogHeader>
            <DialogTitle className="text-[15px]">{perguntar?.novaVersao ? 'Salvar nova versão como' : 'Salvar como'}</DialogTitle>
          </DialogHeader>
          <div className="grid gap-2">
            {TIPOS_DO_ORCAMENTO.map((t) => {
              // A proposta vai para o cliente: precisa dos horários do evento
              // (a simulação, que é só uma conta, não).
              const travada = t.value === 'proposta' && faltaNaProposta;
              return (
                <button key={t.value} type="button" autoFocus={o.tipo === t.value && !travada} disabled={travada}
                  title={travada ? TRAVA : undefined}
                  onClick={() => { const p = perguntar; setPerguntar(null); if (p) void salvar(p.novaVersao, t.value); }}
                  className={cn('rounded-md border px-3 py-2 text-left transition-colors hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:pointer-events-none disabled:opacity-50',
                    o.tipo === t.value && o.id ? 'border-primary/50' : 'border-border')}>
                  <span className="block text-[13.5px] font-medium text-foreground">{t.label}</span>
                  <span className="block text-[12px] text-muted-foreground">
                    {travada ? 'Falta o horário de início ou final na aba Evento.'
                      : t.value === 'proposta' ? 'O valor que vai para o cliente.' : 'Só uma conta, para comparar.'}
                  </span>
                </button>
              );
            })}
          </div>
        </DialogContent>
      </Dialog>

      {aba === 'orcamento' && (
      <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_290px] lg:gap-5">
        <div className="min-w-0 space-y-3">
          {/* ── Para quem ── */}
          <Bloco titulo="Para quem"
            resumo={<span className="inline-flex items-center gap-1.5"><CodigoBadge codigo={o.codigo} title="Código do orçamento" />{o.versao > 1 ? `versão ${o.versao}` : null}</span>}
            dica="O orçamento fica ligado ao negócio ou ao cliente. Ao salvar, ele entra no histórico dele com o PDF do resultado. Mexer nos números não registra nada: só o Salvar.">
            <div className="space-y-4">
              {!isAdmin && (
                <Grade>
                  <Campo label="Cliente *" falta={semVinculo}>
                    <EscolherContato
                      value={o.cliente_id}
                      onChange={escolherCliente}
                      opcoes={opcoesCliente}
                      placeholder="Escolha o cliente"
                      titulo="Clientes do buffet"
                      vazio="Nenhum cliente cadastrado no CRM"
                      falta={semVinculo}
                      criar={{ rotulo: 'Novo cliente', onCriar: (nome) => setNovoCliente({ nome }) }}
                    />
                  </Campo>
                  <Campo label="Negócio" dica="Opcional. Com o negócio, o orçamento entra no histórico dele; sem, no histórico do cliente.">
                    <EscolherContato
                      value={o.lead_id}
                      onChange={escolherNegocio}
                      opcoes={opcoesNegocio}
                      placeholder={o.cliente_id && opcoesNegocio.length === 0 ? 'Este cliente não tem negócio' : 'Escolha o negócio'}
                      titulo={o.cliente_id ? 'Negócios deste cliente' : 'Negócios do buffet'}
                      vazio={o.cliente_id ? 'Este cliente não tem negócio aberto' : 'Nenhum negócio aberto no funil'}
                      criar={{ rotulo: o.cliente_id ? 'Novo negócio para este cliente' : 'Novo negócio', onCriar: () => setNovoNegocio(true) }}
                    />
                  </Campo>
                </Grade>
              )}
              <div className="grid grid-cols-2 gap-x-3 gap-y-2 sm:grid-cols-[minmax(0,1fr)_auto_9.5rem]">
                <Campo label="Nome do orçamento *" className="col-span-2 sm:col-span-1" falta={!o.nome.trim()}>
                  <Texto value={o.nome} onChange={(e) => setO('nome', e.target.value)} placeholder="Casamento Ana e Pedro" maxLength={200} />
                </Campo>
                <Campo label="Convidados *" falta={!(o.convidados >= 1)}>
                  <Convidados valor={o.convidados} onMudar={(v) => setO('convidados', v)} />
                </Campo>
                <Campo label="Data do evento">
                  <Texto type="date" value={o.data_evento ?? ''} onChange={(e) => setO('data_evento', e.target.value || null)} />
                </Campo>
              </div>
            </div>
          </Bloco>

          {/* ── Cardápio ── */}
          <Bloco
            titulo="Cardápio"
            dica="Porção por convidado x convidados com a produção a mais x fator de correção x o custo da ficha técnica, pelo preço dos produtos na sua região. O custo fica guardado no orçamento; Atualizar custos traz o preço de hoje."
            resumo={itens.length > 0 ? `${brl(resultado.alimentos)} · ${resultado.gramasPorConvidado.toLocaleString('pt-BR', { maximumFractionDigits: 0 })} g por convidado` : undefined}
            extra={comCardapioPronto && empresaId ? (
              <CardapioProntoMenu
                empresaId={empresaId}
                itens={itens}
                emUso={cardapioEmUso}
                onEmUso={setCardapioEmUso}
                onEscolher={escolherCardapio}
                layoutDaProposta={layoutDaProposta(proposta.visual)}
              />
            ) : undefined}
          >
            {itens.length === 0 ? (
              <button type="button" onClick={() => setEscolhendo(true)}
                className="flex w-full flex-col items-center gap-1 rounded-lg border border-dashed border-border px-4 py-8 text-center transition-colors hover:border-primary/50 hover:bg-muted/30">
                <Calculator className="h-7 w-7 text-muted-foreground/50" />
                <span className="text-[14px] font-medium text-foreground">Escolher os pratos</span>
                <span className="text-[12.5px] text-muted-foreground">Marque vários de uma vez, por parte do cardápio</span>
              </button>
            ) : (
              <div className="space-y-3">
                <div className="overflow-hidden rounded-lg border border-border">
                  <div className={cn('hidden border-b border-border bg-muted/40 px-2.5 py-1 text-[11px] font-medium text-muted-foreground', GRADE_PRATO)}>
                    <span>Prato</span>
                    <span className="text-right">Porção</span>
                    <span className="text-right">Por convidado</span>
                    <span className="text-right">Total</span>
                    <span />
                  </div>
                  <ul className="divide-y divide-border/70">
                    {indices.map((i, pos) => {
                      const item = itens[i];
                      const linha = resultado.itens[i];
                      const abre = pos === 0 || itens[indices[pos - 1]].categoria !== item.categoria;
                      return (
                        <li key={`${item.receita_id ?? item.nome}-${i}`}>
                          {abre && (
                            <p className="bg-muted/20 px-2.5 py-0.5 text-[10.5px] font-semibold uppercase tracking-wide text-muted-foreground">{item.categoria}</p>
                          )}
                          <div className={cn('flex items-center gap-2 px-2.5 py-1', GRADE_PRATO)}>
                            <span className="min-w-0 flex-1 truncate text-[13px] text-foreground" title={item.nome}>{item.nome}</span>
                            <div className="w-[84px] shrink-0 sm:w-auto">
                              <CampoNumero
                                valor={item.porcao}
                                onMudar={(v) => setItem(i, { porcao: v ?? 0 })}
                                sufixo={item.medida}
                                aria-label={`Porção de ${item.nome}`}
                                className={cn('h-7', !(item.porcao > 0) && '!border-destructive')}
                              />
                            </div>
                            <span className="hidden text-right text-[13px] tabular-nums text-muted-foreground sm:block">
                              {linha.custoPorConvidado != null ? brl(linha.custoPorConvidado) : ''}
                            </span>
                            <span className="w-[86px] shrink-0 text-right text-[13px] tabular-nums text-foreground sm:w-auto">
                              {linha.custo != null ? brl(linha.custo) : (
                                <span className="inline-flex items-center gap-1 text-[12px] text-warning" title="Falta o preço de algum produto da ficha técnica">
                                  <AlertTriangle className="h-3 w-3" /> sem custo
                                </span>
                              )}
                            </span>
                            <button type="button" aria-label={`Tirar ${item.nome} do cardápio`} title="Tirar do cardápio"
                              onClick={() => setEstado((e) => (e ? { ...e, itens: e.itens.filter((_, j) => j !== i) } : e))}
                              className="shrink-0 rounded-md p-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground sm:justify-self-end">
                              <X className="h-4 w-4" />
                            </button>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button variant="outline" size="sm" onClick={() => setEscolhendo(true)}>
                    <Plus className="mr-1.5 h-4 w-4" /> Mais pratos
                  </Button>
                  <Button variant="ghost" size="sm" onClick={atualizarCustos} title="Recalcula o custo de cada prato pelo preço de hoje">
                    <RefreshCw className="mr-1.5 h-4 w-4" /> Atualizar custos
                  </Button>
                  <div className="ml-auto flex items-center gap-1.5 text-[13px] text-muted-foreground">
                    <span>Produção a mais</span>
                    <InfoDica compacto rotulo="Sobre a produção a mais">
                      Quanto se produz além dos convidados, para não faltar comida. Em buffet o usual é 10%
                      (1,1 por convidado). Entra na quantidade de cada prato, não nas porções do cardápio.
                    </InfoDica>
                    <div className="w-[76px]">
                      <CampoNumero valor={o.producao_pct} onMudar={(v) => setO('producao_pct', v ?? 0)} sufixo="%"
                        aria-label="Produção a mais" className={cn('h-7', !(o.producao_pct >= 0 && o.producao_pct <= 100) && '!border-destructive')} />
                    </div>
                  </div>
                </div>
              </div>
            )}
          </Bloco>

          {/* ── Equipe (fechada) ── */}
          <Bloco
            titulo="Equipe"
            recolhivel
            aberto={false}
            resumo={`${resultado.pessoasDaEquipe} pessoas · ${brl(resultado.maoDeObra)}`}
            dica="Já vem com a equipe padrão do buffet. Em cada função, 1x N (1 profissional a cada N convidados, arredondando para o mais próximo) ou um número fixo."
          >
            <div className="overflow-hidden rounded-lg border border-border">
              <div className={cn('hidden border-b border-border bg-muted/40 px-2.5 py-1 text-[11px] font-medium text-muted-foreground', GRADE_EQUIPE)}>
                <span>Função</span>
                <span className="flex items-center gap-1">
                  Quantos
                  <InfoDica compacto rotulo="Sobre quantos">
                    "1x" segue os convidados: 1x 10 é 1 profissional a cada 10 convidados, arredondando para o mais
                    próximo. "Fixo" é um número certo. Clique na palavra para trocar.
                  </InfoDica>
                </span>
                <span>Diária</span>
                <span className="text-right">Qtd.</span>
                <span className="text-right">Total</span>
                <span className="flex justify-center" title="Profissional vinculado"><UserRound className="h-3.5 w-3.5" /></span>
                <span />
              </div>
              <ul className="divide-y divide-border/70">
                {equipe.map((f, i) => {
                  const porConvidados = f.proporcao != null;
                  const nome = f.funcao || 'a função';
                  const qtd = quantidadeDaFuncao(f, o.convidados);
                  return (
                    <li key={i} className={cn('relative px-2.5 py-1', GRADE_EQUIPE, qtd === 0 && 'text-muted-foreground')}>
                      <div className="w-[calc(100%-2rem)] sm:w-full">
                        <Selecao
                          value={f.funcao}
                          onChange={(v) => escolherFuncao(i, v)}
                          placeholder="Escolha a função"
                          busca
                          options={opcoesDeFuncao(f.funcao)}
                          acoes={[{ rotulo: 'Usar o nome digitado', icone: Plus, levaBusca: true, onSelecionar: (t) => t && escolherFuncao(i, t) }]}
                          className="h-7 !border-transparent !bg-transparent px-1.5 hover:!border-border"
                        />
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 sm:contents">
                        <div className="flex items-center gap-1.5">
                          <button type="button"
                            title={porConvidados ? '1 a cada tantos convidados. Clique para um número fixo' : 'Número fixo. Clique para seguir os convidados'}
                            onClick={() => setFuncao(i, porConvidados
                              ? { proporcao: null, quantidade: qtd }
                              : { proporcao: 10, quantidade: null })}
                            className="w-8 shrink-0 whitespace-nowrap text-left text-[12.5px] text-muted-foreground underline decoration-dotted underline-offset-2 hover:text-foreground">
                            {porConvidados ? '1x' : 'fixo'}
                          </button>
                          <div className="w-14">
                            {porConvidados ? (
                              <CampoNumero valor={f.proporcao} onMudar={(v) => v != null && v > 0 && setFuncao(i, { proporcao: v })}
                                aria-label={`Convidados para cada ${nome}`} inputMode="numeric" className="h-7 px-2" />
                            ) : (
                              <CampoNumero valor={f.quantidade} onMudar={(v) => setFuncao(i, { quantidade: v == null ? 0 : Math.max(0, Math.trunc(v)) })}
                                aria-label={`Quantidade fixa de ${nome}`} inputMode="numeric" className="h-7 px-2" />
                            )}
                          </div>
                        </div>
                        <div className="w-28 sm:w-auto">
                          <CampoDinheiro compacto className="[&_input]:h-7" valor={f.valor_diaria}
                            onChange={(v) => setFuncao(i, { valor_diaria: v })} title={`Diária de ${nome}`} />
                        </div>
                        <span className="text-right text-[13px] font-medium tabular-nums text-foreground" title="Quantidade">
                          <span className="text-[12px] font-normal text-muted-foreground sm:hidden">Qtd. </span>{qtd}
                        </span>
                        <span className="ml-auto text-right text-[13px] tabular-nums sm:ml-0">{brl(resultado.equipe[i]?.total ?? 0)}</span>
                        <span className="flex justify-center">
                          <ProfissionaisDaFuncao funcao={f.funcao} quantidade={qtd} pessoas={f.pessoas ?? []}
                            equipe={pessoasQ.data ?? []} onMudar={(ids) => vincular(i, ids)} desligado={!podeEditar}
                            onNovo={empresaId ? () => setNovoNaEquipe(i) : undefined} />
                        </span>
                      </div>
                      <button type="button" aria-label={`Tirar ${nome}`} title="Tirar da equipe"
                        onClick={() => setTirarFuncao(i)}
                        className="absolute right-2 top-2 rounded-md p-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground sm:static sm:justify-self-end">
                        <X className="h-4 w-4" />
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1">
              <button type="button" onClick={() => setEstado((e) => (e ? {
                ...e, equipe: [...e.equipe, { funcao: '', proporcao: null, quantidade: 1, diarias: 1, valor_diaria: 0 }],
              } : e))}
                className="inline-flex items-center gap-1 text-[13px] font-medium text-primary hover:underline">
                <Plus className="h-3.5 w-3.5" /> Adicionar função
              </button>
              {!isAdmin && empresaId && podeEditar && (
                <button type="button" onClick={() => void salvarComoPadrao()}
                  title="Os próximos orçamentos nascem com estas funções, proporções e diárias"
                  className="inline-flex items-center gap-1 text-[13px] text-muted-foreground hover:text-foreground hover:underline">
                  <Users className="h-3.5 w-3.5" /> Salvar como equipe padrão
                </button>
              )}
              {diarias.size > 0 && (
                <button type="button" onClick={usarDiariasDaEquipe}
                  title="Troca a diária de cada função pela da equipe cadastrada do buffet"
                  className="inline-flex items-center gap-1 text-[13px] text-muted-foreground hover:text-foreground hover:underline">
                  <RefreshCw className="h-3.5 w-3.5" /> Usar diárias da equipe
                </button>
              )}
            </div>
          </Bloco>

          {/* ── Verbas e margens (fechadas) ── */}
          <Bloco
            titulo="Verbas e margens"
            recolhivel
            aberto={false}
            resumo={problemaNasMargens
              ? <span className="text-destructive">Corrija os campos com borda vermelha</span>
              : `Margem ${pct(o.margem_pct)} · Impostos ${pct(o.imposto_pct)}`}
            dica="Já vem com os padrões do orçamento do buffet. Margem e impostos vêm do Financeiro."
          >
            <div className="space-y-5">
              <div>
                <p className="mb-2 text-[12px] font-semibold uppercase tracking-wide text-muted-foreground">Por convidado</p>
                <Grade cols={3}>
                  <Campo label="Bebida" dica={`Referência: ${REFERENCIA_DAS_VERBAS.bebida}`}><CampoNumero valor={o.verba_bebida} onMudar={(v) => setO('verba_bebida', v ?? 0)} sufixo="R$" /></Campo>
                  <Campo label="Gelo" dica={`Referência: ${REFERENCIA_DAS_VERBAS.gelo}`}><CampoNumero valor={o.verba_gelo} onMudar={(v) => setO('verba_gelo', v ?? 0)} sufixo="R$" /></Campo>
                  <Campo label="Descartáveis" dica={`Referência: ${REFERENCIA_DAS_VERBAS.descartaveis}`}><CampoNumero valor={o.verba_descartaveis} onMudar={(v) => setO('verba_descartaveis', v ?? 0)} sufixo="R$" /></Campo>
                </Grade>
              </div>
              <div>
                <p className="mb-2 text-[12px] font-semibold uppercase tracking-wide text-muted-foreground">Outros custos</p>
                <Grade cols={3}>
                  <Campo label="Refeição da equipe" dica="Por pessoa da equipe e por diária. Entra no CMV.">
                    <CampoNumero valor={o.alimentacao_equipe} onMudar={(v) => setO('alimentacao_equipe', v ?? 0)} sufixo="R$" />
                  </Campo>
                  <Campo label="Degustação" dica="O custo da degustação deste cliente, se ela entra no preço.">
                    <CampoNumero valor={o.degustacao} onMudar={(v) => setO('degustacao', v ?? 0)} sufixo="R$" />
                  </Campo>
                </Grade>
              </div>
              <div>
                <p className="mb-2 text-[12px] font-semibold uppercase tracking-wide text-muted-foreground">Preço</p>
                <Grade cols={4}>
                  <Campo label="Margem" falta={!(o.margem_pct < 100)}><CampoNumero valor={o.margem_pct} onMudar={(v) => setO('margem_pct', v ?? 0)} sufixo="%" /></Campo>
                  <Campo label="Comissão" falta={!(o.comissao_pct < 100)}><CampoNumero valor={o.comissao_pct} onMudar={(v) => setO('comissao_pct', v ?? 0)} sufixo="%" /></Campo>
                  <Campo label="Impostos" falta={!(o.imposto_pct < 100)}><CampoNumero valor={o.imposto_pct} onMudar={(v) => setO('imposto_pct', v ?? 0)} sufixo="%" /></Campo>
                  <Campo label="Outros" falta={!(o.outros_pct < 100)}><CampoNumero valor={o.outros_pct} onMudar={(v) => setO('outros_pct', v ?? 0)} sufixo="%" /></Campo>
                </Grade>
              </div>
              <div>
                <p className="mb-2 text-[12px] font-semibold uppercase tracking-wide text-muted-foreground">Referências</p>
                <Grade cols={4}>
                  <Campo label="CMV alvo *" falta={!(o.cmv_alvo_pct > 0)} dica="Quanto do valor sem imposto a comida e as verbas devem ser. É a base das louças e da verba extra.">
                    <CampoNumero valor={o.cmv_alvo_pct} onMudar={(v) => setO('cmv_alvo_pct', v ?? 0)} sufixo="%" />
                  </Campo>
                  <Campo label="Louças e frete" dica="Para cada CMV alvo, quanto vai para louças, locação e frete. O sugerido é 9 para cada 18.">
                    <CampoNumero valor={o.loucas_pct} onMudar={(v) => setO('loucas_pct', v ?? 0)} sufixo="%" />
                  </Campo>
                  <Campo label="Verba extra" dica="Para cada CMV alvo, a reserva para imprevistos. O sugerido é 2 para cada 18.">
                    <CampoNumero valor={o.extra_pct} onMudar={(v) => setO('extra_pct', v ?? 0)} sufixo="%" />
                  </Campo>
                  <Campo label="Equipe alvo" dica="Só para comparar: quanto do valor sem imposto a equipe deve ser.">
                    <CampoNumero valor={o.equipe_alvo_pct} onMudar={(v) => setO('equipe_alvo_pct', v ?? 0)} sufixo="%" />
                  </Campo>
                  <Campo label="Despesas fixas" dica={despesaQ.data
                    ? `Parte da margem que paga o custo fixo. No Financeiro do buffet: ${brl(despesaQ.data.despesaAnual)} de custo fixo por ano ÷ ${brl(despesaQ.data.faturamentoLiquido)} de faturamento líquido nos últimos 12 meses = ${pct(despesaQ.data.pct)}. O orçamento novo já vem com esse número.`
                    : 'Parte da margem que paga o custo fixo do buffet. Sem custo fixo e faturamento no Financeiro, vale o dos padrões do orçamento.'}>
                    <CampoNumero valor={o.despesas_fixas_pct} onMudar={(v) => setO('despesas_fixas_pct', v ?? 0)} sufixo="%" />
                  </Campo>
                  <Campo label="Investimento" dica="Parte da margem guardada para investir. O que sobra é o lucro.">
                    <CampoNumero valor={o.investimento_pct} onMudar={(v) => setO('investimento_pct', v ?? 0)} sufixo="%" />
                  </Campo>
                </Grade>
              </div>
              {!isAdmin && empresaId && podeEditar && (
                <button type="button" onClick={() => void salvarMargensComoPadrao()} disabled={problemaNasMargens}
                  title="Os próximos orçamentos nascem com estas verbas, custos e referências (margem e impostos continuam vindo do Financeiro)"
                  className="inline-flex items-center gap-1 text-[13px] text-muted-foreground hover:text-foreground hover:underline disabled:pointer-events-none disabled:opacity-50">
                  <SlidersHorizontal className="h-3.5 w-3.5" /> Salvar como padrão do buffet
                </button>
              )}
            </div>
          </Bloco>

          <Bloco titulo="Observações" recolhivel aberto={!!o.observacoes}>
            <AreaTexto value={o.observacoes ?? ''} onChange={(e) => setO('observacoes', e.target.value || null)}
              placeholder="O que o cliente pediu, o que ficou de fora" />
          </Bloco>
        </div>

        {/* ── O resultado: ao lado no computador ── */}
        <aside className="hidden lg:sticky lg:top-14 lg:block lg:self-start">
          <Resumo o={o} r={resultado} avisos={avisos} />
        </aside>
      </div>
      )}

      {/* ── As abas da proposta ── */}
      {naProposta && (proposta.erro ? (
        <p className="rounded-lg border border-destructive/30 bg-destructive/5 px-4 py-3 text-[13px] text-destructive">
          Não foi possível abrir a proposta: {proposta.erro.message}
        </p>
      ) : !proposta.visual || !proposta.evento || !dados || !investimento ? (
        <div className="flex min-h-[30vh] items-center justify-center">
          <div className="h-7 w-7 animate-spin rounded-full border-4 border-primary border-t-transparent" />
        </div>
      ) : (
        <>
          {aba === 'evento' && (
            <PassoEvento evento={proposta.evento} onMudar={proposta.setEvento} podeEditar={podeEditar}
              tipos={o.empresa_id ? proposta.tipos : null}
              negocio={o.lead_id && proposta.negocio ? { codigo: proposta.negocio.lead.codigo, titulo: proposta.negocio.lead.titulo } : null}
              cliente={proposta.cliente} operacao={proposta.operacao} />
          )}
          {aba === 'adicionais' && (
            <PassoAdicionais empresaId={o.empresa_id} convidados={o.convidados} visual={proposta.visual} onMudar={proposta.setVisual}
              podeEditar={podeEditar} porConvidadoDoCardapio={investimento.porConvidadoDoCardapio} />
          )}
          {aba === 'resumo' && (
            <PassoResumo dados={dados} investimento={investimento} onBaixarPdf={() => pedirPdf('resumo')} onImprimir={() => imprimir('resumo')}
              onVerPdf={() => void verPdf('resumo')} gerandoPrevia={gerandoPrevia === 'resumo'}
              urlDaFoto={fotos.urlDaFoto} convidados={o.convidados} baixando={gerando === 'resumo' || salvando} pdfTravado={pdfTravado} />
          )}
          {aba === 'visual' && (
            <VisualDaProposta
              modelo={modeloPorId(proposta.visual.modelo_id)} visual={proposta.visual} onMudar={proposta.setVisual} dados={dados}
              dadosDoModelo={dadosDoModelo} apoio={apoio} itens={itens} convidados={o.convidados} perfil={proposta.perfil}
              empresaId={o.empresa_id} podeEditar={podeEditar}
              onEscolherModelo={(mid) => proposta.setVisual(escolherModelo(proposta.visual!, mid, proposta.perfil))}
              onDadosDoBuffet={o.empresa_id ? () => setPerfilAberto(true) : undefined}
              onBaixarPdf={() => pedirPdf(docDoVisual)} onImprimir={() => imprimir(docDoVisual)}
              onVerPdf={() => void verPdf(docDoVisual)} gerandoPrevia={gerandoPrevia === docDoVisual}
              pdfTravado={pdfTravado} baixando={gerando === docDoVisual || salvando}
              resumo={<ResumoImpresso dados={dados} investimento={investimento} urlDaFoto={fotos.urlDaFoto} convidados={o.convidados} />}
            />
          )}
        </>
      ))}

      {perfilAberto && o.empresa_id && (
        <PerfilDoBuffetDialog aberto onFechar={() => setPerfilAberto(false)} empresaId={o.empresa_id}
          nomeDoCadastro={proposta.nomeDoBuffet} podeEditar={podeEditar} />
      )}
      <CanalDaPropostaDialog aberto={!!pedirCanal} onFechar={() => setPedirCanal(null)} ondeEntra={o.lead_id ? 'negocio' : 'cliente'}
        onEscolher={(canal) => {
          const pedido = pedirCanal;
          setPedirCanal(null);
          if (pedido) void baixarPdf(pedido.doc, canal, pedido.pronto ?? undefined);
        }} />
      <PreviaDoPdfDialog
        pdf={previa?.pdf ?? null}
        nomeArquivo={previa?.nomeArquivo ?? ''}
        titulo={previa?.doc === 'resumo' ? 'Prévia do resumo' : 'Prévia da proposta'}
        rotuloDoBaixar={registraNoHistorico ? 'Baixar e registrar' : 'Baixar PDF'}
        onBaixar={baixarAPrevia}
        onFechar={() => setPrevia(null)}
      />

      {/* ── O resultado: embaixo no celular, com o Salvar ── */}
      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-background/95 px-4 py-2.5 backdrop-blur lg:hidden">
        <div className="flex items-center gap-3">
          <button type="button" onClick={() => setDetalhes(true)} className="min-w-0 flex-1 text-left" aria-label="Ver como o preço foi calculado">
            <span className="block text-[18px] font-bold leading-tight tabular-nums text-foreground">{brl(resultado.cascata.preco)}</span>
            <span className="flex items-center gap-1 text-[12px] text-muted-foreground">
              {brl(resultado.precoPorConvidado)} por convidado
              {avisos.length > 0 && <AlertTriangle className="h-3.5 w-3.5 text-warning" />}
              <ChevronDown className="h-3.5 w-3.5 rotate-180" />
            </span>
          </button>
          {podeEditar && (
            <Button className="shrink-0" disabled={!podeSalvar || !!problema} onClick={() => pedirSalvar(false)}
              title={problema && !salvando ? tituloDoSalvar : undefined}>
              {salvando ? 'Salvando…' : 'Salvar'}
            </Button>
          )}
        </div>
      </div>
      <Drawer open={detalhes} onOpenChange={setDetalhes}>
        <DrawerContent className="max-h-[88dvh]">
          <DrawerHeader className="pb-0"><DrawerTitle>Como o preço foi calculado</DrawerTitle></DrawerHeader>
          <div className="overflow-y-auto px-4 pb-6"><Resumo o={o} r={resultado} avisos={avisos} semMoldura /></div>
        </DrawerContent>
      </Drawer>

      <EscolherPratos
        aberto={escolhendo}
        onFechar={() => setEscolhendo(false)}
        receitas={receitasDisponiveis}
        custoDeHoje={custoDeHoje}
        convidados={o.convidados}
        jaNoCardapio={jaNoCardapio}
        onAdicionar={adicionarReceitas}
      />

      {/* O cardápio pronto escolhido com o orçamento já tendo pratos (19/10/2026). */}
      <Dialog open={!!trocarOuJuntar} onOpenChange={(v) => !v && setTrocarOuJuntar(null)}>
        <DialogContent className="gap-3 sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-[15px]">Usar o cardápio "{trocarOuJuntar?.nome}"</DialogTitle>
            <DialogDescription className="text-[13px]">
              Este orçamento já tem {contarPratos(itens.length)}. O cardápio tem {contarPratos(trocarOuJuntar?.itens.length ?? 0)}.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="flex-row flex-wrap justify-end gap-2">
            <Button variant="ghost" onClick={() => setTrocarOuJuntar(null)}>Cancelar</Button>
            <Button variant="outline" title="Entram só os pratos que o orçamento ainda não tem"
              onClick={() => { const c = trocarOuJuntar; setTrocarOuJuntar(null); if (c) usarCardapio(c, 'juntar'); }}>
              Juntar aos pratos
            </Button>
            <Button title="Os pratos de agora saem e entram os do cardápio"
              onClick={() => { const c = trocarOuJuntar; setTrocarOuJuntar(null); if (c) usarCardapio(c, 'trocar'); }}>
              Trocar os pratos
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* As janelas do CRM só montam quando pedidas: abrir o orçamento não
          carrega o cadastro inteiro do cliente e do negócio. */}
      {!isAdmin && empresaId && (
        <>
          {novoCliente && (
          <ClienteForm
            aberto
            onFechar={() => setNovoCliente(null)}
            empresaId={empresaId}
            nomeInicial={novoCliente?.nome ?? ''}
            onSalvo={clienteCriado}
            onUsarExistente={(c) => clienteCriado({ id: c.id, nome: c.nome })}
          />
          )}
          {novoNaEquipe != null && (
          <EquipeForm
            aberto
            pessoa={null}
            funcaoInicial={equipe[novoNaEquipe]?.funcao}
            onFechar={() => setNovoNaEquipe(null)}
            onSalvo={(p) => { const i = novoNaEquipe; if (i != null) pessoaNovaNaEquipe(i, p); }}
          />
          )}
          {novoNegocio && (
          <LeadForm
            aberto
            onFechar={() => setNovoNegocio(false)}
            lead={null}
            clienteInicial={o.cliente_id}
            onSalvo={(l) => void negocioCriado(l)}
          />
          )}
        </>
      )}

      <ConfirmDialog
        open={tirarFuncao != null}
        onOpenChange={(v) => !v && setTirarFuncao(null)}
        title={`Tirar ${(tirarFuncao != null && estado?.equipe[tirarFuncao]?.funcao) || 'esta função'} da equipe?`}
        description="A função sai deste orçamento. Dá para colocar de novo em Adicionar função."
        confirmLabel="Tirar"
        destrutiva
        onConfirm={() => {
          const i = tirarFuncao;
          setTirarFuncao(null);
          if (i != null) setEstado((e) => (e ? { ...e, equipe: e.equipe.filter((_, j) => j !== i) } : e));
        }}
      />
      <ConfirmDialog
        open={sair}
        onOpenChange={setSair}
        title="Sair sem salvar?"
        description="As mudanças deste orçamento ainda não foram salvas e não entram no histórico."
        confirmLabel="Sair sem salvar"
        destrutiva
        onConfirm={() => navigate('/produtos/precificacao')}
      />
    </div>
  );
}

// ── O resumo do preço ───────────────────────────────────────────────────────

function Linha({ rotulo, valor, forte, sub, dica }: { rotulo: string; valor: number; forte?: boolean; sub?: string; dica?: string }) {
  return (
    <div className={cn('flex items-baseline justify-between gap-3 py-0.5', forte && 'font-semibold text-foreground')}>
      <span className={cn('flex items-center gap-1', !forte && 'text-muted-foreground')}>
        {rotulo}
        {dica && <InfoDica compacto rotulo={`Sobre: ${rotulo}`}>{dica}</InfoDica>}
      </span>
      <span className="text-right tabular-nums">
        {brl(valor)}
        {sub && <span className="block text-[11.5px] font-normal text-muted-foreground">{sub}</span>}
      </span>
    </div>
  );
}

/** Um bloco de custo contra o alvo: o % no valor sem imposto e o preço que só ele sugere. */
function BlocoConferido({ rotulo, pctAtual, alvo, sugerido, convidados, acima }: {
  rotulo: string; pctAtual: number; alvo: number; sugerido: number | null; convidados: number; acima: boolean;
}) {
  return (
    <div className="py-0.5">
      <div className="flex justify-between">
        <span className="text-muted-foreground">{rotulo}</span>
        <span className={cn('tabular-nums', acima && 'font-semibold text-warning')}>
          {pct(pctAtual)} <span className="font-normal text-muted-foreground">de {pct(alvo)}</span>
        </span>
      </div>
      {sugerido != null && (
        <p className="text-right text-[11.5px] tabular-nums text-muted-foreground">
          preço por este bloco {brl(sugerido)}{convidados > 0 && ` · ${brl(sugerido / convidados)} por convidado`}
        </p>
      )}
    </div>
  );
}

function Resumo({ o, r, avisos, semMoldura = false }: { o: Orcamento; r: Resultado; avisos: string[]; semMoldura?: boolean }) {
  const acimaDoAlvo = (atual: number, alvo: number) => atual > alvo + 0.05;
  return (
    <div className={cn('space-y-2.5 text-[12.5px]', !semMoldura && 'rounded-lg border border-border bg-card p-3')}>
      <div>
        <p className="text-[12px] font-semibold uppercase tracking-wide text-muted-foreground">
          {o.id ? `${o.tipo === 'proposta' ? 'Proposta' : 'Simulação'} · preço do evento` : 'Preço do evento'}
        </p>
        <p className="mt-0.5 text-[21px] font-bold tabular-nums leading-tight text-foreground">{brl(r.cascata.preco)}</p>
        <p className="text-[12px] text-muted-foreground">
          {brl(r.precoPorConvidado)} por convidado · {o.convidados} convidados
        </p>
      </div>

      {avisos.length > 0 && (
        <ul className="space-y-1.5 rounded-lg bg-warning/10 px-3 py-2 text-[12.5px] text-foreground">
          {avisos.map((a) => (
            <li key={a} className="flex gap-1.5"><AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-warning" />{a}</li>
          ))}
        </ul>
      )}

      <div className="divide-y divide-border">
        <div className="pb-1.5">
          <Linha rotulo="Comida" valor={r.alimentos} />
          {r.alimentacaoEquipe > 0 && <Linha rotulo="Refeição da equipe" valor={r.alimentacaoEquipe} />}
          <Linha rotulo="Bebida, gelo e descartáveis" valor={r.verbas.total} />
          <Linha rotulo="CMV" valor={r.cmv} forte />
        </div>
        <div className="py-1.5">
          <Linha rotulo="Equipe" valor={r.maoDeObra} />
          <Linha rotulo="Louças e frete" valor={r.loucas} />
          <Linha rotulo="Verba extra" valor={r.extra} />
          {r.degustacao > 0 && <Linha rotulo="Degustação" valor={r.degustacao} />}
          <Linha rotulo="Custo total" valor={r.custoTotal} forte sub={`markup ${r.markup.toLocaleString('pt-BR', { maximumFractionDigits: 2 })}`} />
        </div>
        <div className="py-1.5">
          <Linha rotulo={`Margem (${pct(o.margem_pct)})`} valor={r.cascata.margem} />
          <Linha rotulo={`Comissão (${pct(o.comissao_pct)})`} valor={r.cascata.comissao} />
          {o.outros_pct > 0 && <Linha rotulo={`Outros (${pct(o.outros_pct)})`} valor={r.cascata.outros} />}
          <Linha rotulo={`Impostos (${pct(o.imposto_pct)})`} valor={r.cascata.imposto} />
          <Linha rotulo="Preço" valor={r.cascata.preco} forte />
        </div>
        <div className="py-1.5">
          <p className="pb-1 text-[11.5px] font-semibold uppercase tracking-wide text-muted-foreground">Para onde vai a margem</p>
          <Linha rotulo={`Despesas fixas (${pct(o.despesas_fixas_pct)})`} valor={r.divisao.despesasFixas} />
          <Linha rotulo={`Investimento (${pct(o.investimento_pct)})`} valor={r.divisao.investimento} />
          <Linha rotulo={`Lucro (${pct(r.divisao.lucroPct)})`} valor={r.divisao.lucro} forte
            dica="Os percentuais da margem incidem sobre o custo com a margem, antes da comissão e do imposto." />
        </div>
        <div className="pt-1.5">
          <p className="flex items-center gap-1 pb-1 text-[11.5px] font-semibold uppercase tracking-wide text-muted-foreground">
            Conferência por bloco
            <InfoDica compacto rotulo="Sobre a conferência por bloco">
              O percentual de cada bloco é sobre o valor sem imposto ({brl(r.valorSemImposto)}), que é a base dos alvos.
              O preço sugerido é o custo do bloco dividido pelo alvo, com o imposto por cima. Se um bloco sugere um preço
              bem maior que o do evento, ele está estourado: revise o custo dele antes de mexer na margem.
            </InfoDica>
          </p>
          <BlocoConferido rotulo="CMV" pctAtual={r.cmvPct} alvo={o.cmv_alvo_pct} sugerido={r.pilares.cmv}
            convidados={o.convidados} acima={acimaDoAlvo(r.cmvPct, o.cmv_alvo_pct)} />
          <BlocoConferido rotulo="Equipe" pctAtual={r.maoDeObraPct} alvo={o.equipe_alvo_pct} sugerido={r.pilares.equipe}
            convidados={o.convidados} acima={acimaDoAlvo(r.maoDeObraPct, o.equipe_alvo_pct)} />
          {r.verbas.total === 0 && r.itens.length > 0 && (
            <p className="mt-1 flex items-start gap-1 text-[11.5px] text-muted-foreground">
              Bebida, gelo e descartáveis estão em zero.
              <InfoDica compacto rotulo="Sobre bebida, gelo e descartáveis">
                Ficam em Verbas e margens, por convidado. Referências: bebida {REFERENCIA_DAS_VERBAS.bebida} Gelo{' '}
                {REFERENCIA_DAS_VERBAS.gelo} Descartáveis {REFERENCIA_DAS_VERBAS.descartaveis} Se o cliente leva a bebida,
                a de bebida fica em zero, mas o gelo continua.
              </InfoDica>
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

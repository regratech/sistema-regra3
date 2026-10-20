// Detalhe da operação: ficha do evento + checklist em BLOCOS e AÇÕES.
//
// Mesmo formato do cronograma de campanhas (Calendário): cada bloco é um card
// com sua tabela — o que fazer, responsável, dias p/ entrega, data, status —
// e tudo se edita na própria linha. O conteúdo padrão de cada bloco vem do
// tipo de evento, montado pelo admin em "Editar ações de eventos".
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useLocation, Navigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { differenceInCalendarDays, format, parseISO } from 'date-fns';
import { toast } from 'sonner';
import { useAuth } from '@/contexts/AuthContext';
import { useIsAdmin } from '@/hooks/use-is-admin';
import { useMembership } from '@/hooks/use-membership';
import { useAcesso } from '@/hooks/use-acesso';
import { getMyMembers } from '@/lib/supabase-store';
import {
  getOperacao, getAcoesDaOperacao, getTipos, addAcao, updateAcao, deleteAcao,
  ocultarBloco, aplicarPadraoDoTipo, dataDaAcao, empresaDoDono, getEquipeDoBuffet,
  meuUsuarioId, OPCOES_STATUS_ACAO, type OperacaoAcao, type StatusAcao,
  degustacaoDaOperacao, ehOperacaoDeDegustacao, contextoDasColunasDaOperacao, horaDaDegustacao,
  type DegustacaoDaOperacao,
} from '@/lib/operacoes-store';
import {
  STATUS_COMPROMISSO, comQuem, estaPendente, partesDeBrasilia, vagasFaladas, type Compromisso,
} from '@/lib/agenda';
import { colunasDaEtapa, listarColunas, type ColunaPersonalizada } from '@/lib/colunas-store';
import { classeDaLinha, acaoAtrasada } from '@/lib/acoes-prazo';
import { invalidarAcoesDeOperacao } from '@/lib/acoes-sync';
import { marcarDigitacao } from '@/lib/acoes-ao-vivo';
import {
  podeEditarConteudo as podeEditarAcao,
  podeOcultar as podeOcultarAcao,
  podeExcluirAcao,
  campoDaExecucao,
} from '@/lib/acoes-trava';
import { useOrdemColunas } from '@/hooks/use-ordem-colunas';
import {
  ordenarPorColuna, proximaDirecao, escolheuOutraColuna, posicaoPelaEntrega, PASSO_DA_ORDEM,
  type OrdenacaoDoBloco,
} from '@/lib/acoes-ordem';
import {
  listarBlocosComOrdemPropria, ordenarBlocoOperacao, voltarOrdemPadraoOperacao,
  type MarcaDeOrdemPropria,
} from '@/lib/ordem-propria';
import CampoExtra from '@/components/CampoExtra';
import BotaoDuplicarAcao from '@/components/BotaoDuplicarAcao';
import { podeDuplicar, textoDaCopia } from '@/lib/duplicar-acao';
import ColunasPersonalizadasDialog from '@/components/ColunasPersonalizadasDialog';
import ThArrastavel from '@/components/ThArrastavel';
import OrdenarPorMenu from '@/components/OrdenarPorMenu';
import BarraFixa from '@/components/BarraFixa';
import OperacaoFormDialog from '@/components/operacoes/OperacaoFormDialog';
import ResponsavelPicker from '@/components/ResponsavelPicker';
import ConfirmDialog from '@/components/ConfirmDialog';
import ExcluirColunaDialog from '@/components/ExcluirColunaDialog';
import InputDialog from '@/components/InputDialog';
import InfoDica, { TituloComDica } from '@/components/InfoDica';
import { Dialog, DialogContent, DialogFooter, DialogHeader } from '@/components/ui/dialog';
import FinanceiroDaOperacao from '@/components/financeiro/FinanceiroDaOperacao';
import OrcamentosDaOperacao from '@/components/operacoes/OrcamentosDaOperacao';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Switch } from '@/components/ui/switch';
import Selecao from '@/components/Selecao';
import CodigoBadge from '@/components/CodigoBadge';
import {
  ArrowLeft, Pencil, Plus, Trash2, Users, MapPin, UserCircle2, StickyNote, Layers, Lock, Eye, EyeOff,
  Columns3, CalendarClock, CalendarDays, RotateCcw,
} from 'lucide-react';

const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });

/**
 * "sáb 03/10/2026" a partir de AAAA-MM-DD (a data já é a de Brasília). O dia
 * da semana é o mesmo abreviado da agenda ("sáb 03/10"); o locale do date-fns
 * escreve "sábado" inteiro.
 */
const DIAS_DA_SEMANA = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
const diaComSemana = (data: string) => {
  const [a, m, d] = data.split('-').map(Number);
  const semana = DIAS_DA_SEMANA[new Date(Date.UTC(a, m - 1, d)).getUTCDay()] ?? '';
  return `${semana} ${data.split('-').reverse().join('/')}`.trim();
};

/**
 * Os clientes da degustação na ordem de quem ainda vem: a confirmar e
 * confirmados, depois os que já tiveram baixa, e os cancelados no fim.
 * Dentro de cada grupo fica a ordem de chegada, que é a da consulta.
 */
const pesoDoStatus = (c: Compromisso) =>
  estaPendente(c.status) ? 0 : c.status === 'cancelado' ? 2 : 1;
const clientesEmOrdem = (lista: Compromisso[]) =>
  lista.map((c, i) => ({ c, i }))
    .sort((a, b) => pesoDoStatus(a.c) - pesoDoStatus(b.c) || a.i - b.i)
    .map((x) => x.c);

const statusClass = (s: string) =>
  s === 'Concluído' ? 'status-concluido' : s === 'Iniciado' ? 'status-iniciado' : 'status-pendente';

/**
 * Cor do retângulo da ação — mesma regra do calendário, em `acoes-prazo.ts`.
 *
 * Passou a receber TAMBÉM o prazo, e não só o status: era isso que faltava
 * para a linha reagir quando a data deixa de estar vencida. O `atrasada` vem
 * de quem chama, com a mesma conta que pinta a data logo ao lado — linha e
 * data discordando na mesma tela é o que fazia a tela parecer travada.
 */
const rowClass = (status: string, atrasada: boolean) => classeDaLinha(status, atrasada);

/** Fora do componente para ter identidade estável entre renders. */
const SEM_ACOES: OperacaoAcao[] = [];
const SEM_MARCAS = new Map<string, MarcaDeOrdemPropria>();

/**
 * A etapa na sequência nova, do mesmo jeito que o banco grava
 * (`ordenar_bloco_operacao`): ela reaproveita os PRÓPRIOS números, em ordem
 * crescente. É isso que a mantém no lugar, porque a posição da etapa na
 * operação mora no `sort_order` das ações dela. Número repetido não daria
 * ordem nenhuma; aí ela é numerada de um em um a partir do menor, como lá.
 *
 * As ações que não vieram em `ids` vão para o fim, na ordem em que estavam.
 * Cada vaga da etapa na lista recebe a próxima da sequência nova, e as outras
 * etapas não se mexem: a tela fica igual ao que o banco vai devolver.
 */
function reordenarEtapa(lista: OperacaoAcao[], bloco: string, ids: readonly string[]): OperacaoAcao[] {
  const daEtapa = lista.filter((a) => a.bloco === bloco);
  if (!daEtapa.length) return lista;
  const pedida = new Map(ids.map((idDaAcao, i) => [idDaAcao, i]));
  const posicao = (a: OperacaoAcao) => pedida.get(a.id) ?? Number.POSITIVE_INFINITY;
  const nova = daEtapa
    .map((a, vaga) => ({ a, vaga }))
    .sort((x, y) => (posicao(x.a) - posicao(y.a)) || x.vaga - y.vaga)
    .map((x) => x.a);
  const numeros = daEtapa.map((a) => a.sort_order).sort((x, y) => x - y);
  const repetido = new Set(numeros).size !== numeros.length;
  const numerada = nova.map((a, i) => ({ ...a, sort_order: repetido ? numeros[0] + i : numeros[i] }));
  let i = 0;
  return lista.map((a) => (a.bloco === bloco ? numerada[i++] : a));
}

/** Tira a etapa do mapa de ordenações locais (a seta some junto). */
const semEtapa = (o: Record<string, OrdenacaoDoBloco>, bloco: string) => {
  const resto = { ...o };
  delete resto[bloco];
  return resto;
};

/**
 * O prazo da ação em dias antes do evento, que é o que decide a ordem de
 * entrega. Sem `days_to_delivery`, sai da data de entrega: a ação criada
 * "Sem prazo" e depois com a data posta na coluna Entrega só tem a data (o
 * campo grava só ela). Contar só os dias a deixava sem prazo, e a ação nova
 * passava por cima dela fora da ordem de entrega. Sem nenhum dos dois, a ação
 * não tem prazo e fica no fim.
 *
 * É a mesma conta da tela do evento (prazoEmDias em EventoDetalhePage.tsx) e
 * da `propagate_new_action` no banco (`coalesce(days_to_delivery, event_date
 * - delivery_date)`): as três têm que concordar sobre onde fica uma ação.
 */
function prazoEmDias(
  a: Pick<OperacaoAcao, 'days_to_delivery' | 'delivery_date'>,
  dataDoEvento: string | null | undefined,
): number | null {
  if (typeof a.days_to_delivery === 'number') return a.days_to_delivery;
  if (!a.delivery_date || !dataDoEvento) return null;
  const dias = differenceInCalendarDays(parseISO(dataDoEvento), parseISO(a.delivery_date));
  // Data que não se lê não vira prazo (nem "NaN" no campo da ação nova).
  return Number.isFinite(dias) ? dias : null;
}

/** Onde a ação nova entra: o número dela e as ações que andam para abrir a vaga. */
export interface LugarDaAcaoNova {
  /** O `sort_order` da ação nova. */
  numero: number;
  /**
   * As ações da etapa que mudam de número, já na ordem de gravar: de trás para
   * frente, e cada uma só SOBE (nunca desce para baixo de uma que ainda espera
   * a vez). Se a gravação cair no meio, nenhuma fica com o número de outra e a
   * etapa segue na mesma ordem.
   */
  renumerar: Array<{ id: string; sort_order: number }>;
}

/**
 * O lugar da ação nova numa etapa da operação.
 *
 * A regra é a do calendário (acoes-ordem.ts): a nova entra SEMPRE no lugar do
 * prazo dela, o que vence antes em cima (posicaoPelaEntrega). Vale também na
 * etapa que não está toda em ordem de entrega: a etapa Comercial do dono com
 * 45, 45, 50, 20 recebe a de 30 depois da de 50, e não no fim. Até a parte 3
 * a etapa fora de ordem mandava a nova para o fim, e era isso que o dono via
 * acontecer ("por padrão deixa sempre na ordem do mais recente para o mais
 * distante", 06/10/2026).
 *
 * A exceção é uma só, `outraColuna`: a etapa foi ordenada de propósito pelo
 * cabeçalho de outra coluna, ou pela entrega ao contrário (quem decide é a
 * tela, com escolheuOutraColuna). Aí a nova vai para o fim, para não desfazer
 * a ordem que a seta ainda mostra.
 *
 * A etapa aqui não tem número próprio (`category_order`): o lugar dela na
 * operação é o MENOR `sort_order` das ações dela. Por isso a nova ganha um
 * número entre as vizinhas, sem sair do intervalo da etapa:
 *   - no fim, o maior número da etapa mais um passo, como sempre foi;
 *   - em etapa nova (vazia), o maior número da OPERAÇÃO mais um passo. Antes
 *     era 10 fixo, e as operações que vêm do modelo são numeradas 1, 2, 3...:
 *     a etapa nova aparecia no meio do checklist, não no fim;
 *   - entre duas ações, o número do meio, quando há buraco;
 *   - sem buraco, ou no topo (abaixo do menor número a etapa poderia passar
 *     à frente de outra), a etapa é renumerada com os próprios números e mais
 *     um no fim, como `ordenar_bloco_operacao` faz. Gravação direta e sem marca:
 *     entrar pelo prazo é seguir a regra, não escolher outra ordem.
 *
 * O prazo `dias` é o que a pessoa digitou antes de criar (ver
 * PrazoDaNovaAcao). Herdar o da última ação, como era, punha a nova sempre no
 * fim: numa etapa em ordem de entrega a última é a que vence depois.
 *
 * O prazo das que já estão na etapa é o de prazoEmDias: os dias, ou a data de
 * entrega contada a partir de `dataDoEvento` quando só há a data. Sem a data
 * do evento, só os dias contam.
 *
 * Numa etapa fora de ordem os números continuam crescendo na ordem da tela
 * (a lista vem do banco por `sort_order`), então a conta da vaga é a mesma:
 * as de cima da vaga ficam, as de baixo andam uma casa, e nenhuma troca de
 * lugar com outra.
 *
 * `podeRenumerar`: abrir a vaga regrava ações de outras pessoas, e isso é de
 * quem ordena a etapa (dono, admin da equipe, admin do Regra 3). Hoje ninguém
 * mais chega aqui: o editor nem cria ação (em `operacao_acoes` ele só tem o
 * UPDATE das ações em que é o responsável, nenhum INSERT) e a tela não cria
 * nada enquanto o vínculo carrega. Fica para o dia em que o editor puder
 * criar: sem poder mexer nas dos outros, a nova dele iria para o fim.
 *
 * `posicaoPedida`: a vaga já vem escolhida (0 = topo da etapa). É a do
 * "Duplicar", logo abaixo da original: aí nem o prazo nem a seta do cabeçalho
 * decidem, e o resto da conta (o buraco, a renumeração) é o mesmo.
 */
// eslint-disable-next-line react-refresh/only-export-components -- função pura, com teste próprio
export function lugarDaAcaoNova(
  acoes: readonly OperacaoAcao[],
  bloco: string,
  dias: number | null,
  podeRenumerar: boolean,
  outraColuna: boolean,
  dataDoEvento: string | null = null,
  posicaoPedida?: number,
): LugarDaAcaoNova {
  const daEtapa = acoes.filter((a) => a.bloco === bloco);
  if (!daEtapa.length) {
    return { numero: Math.max(0, ...acoes.map((a) => a.sort_order)) + PASSO_DA_ORDEM, renumerar: [] };
  }
  const numeros = daEtapa.map((a) => a.sort_order);
  const noFim: LugarDaAcaoNova = { numero: Math.max(...numeros) + PASSO_DA_ORDEM, renumerar: [] };
  if (posicaoPedida === undefined && outraColuna) return noFim;
  const posicao = posicaoPedida !== undefined
    ? Math.max(0, Math.min(Math.trunc(posicaoPedida), daEtapa.length))
    : posicaoPelaEntrega(daEtapa.map((a) => prazoEmDias(a, dataDoEvento)), dias);
  if (posicao >= daEtapa.length) return noFim;
  if (posicao > 0) {
    const antes = daEtapa[posicao - 1].sort_order;
    const depois = daEtapa[posicao].sort_order;
    if (depois - antes >= 2) return { numero: Math.floor((antes + depois) / 2), renumerar: [] };
  }
  if (!podeRenumerar) return noFim;

  // A lista vem do banco por `sort_order` (empate pela criação), então os
  // números da etapa já estão em ordem crescente. Sem repetido, a etapa
  // reaproveita os próprios números e ganha mais um no fim: da vaga para
  // baixo, cada ação pega o número da seguinte.
  const ordenados = [...numeros].sort((x, y) => x - y);
  const repetido = new Set(ordenados).size !== ordenados.length;
  const sequencia = [...daEtapa.slice(0, posicao), null, ...daEtapa.slice(posicao)];
  // Com número repetido não há números distintos para reaproveitar: cada vaga
  // é o maior entre "um a mais que a anterior" e o número atual da ação. Numerar
  // de um em um a partir do menor, como era, mandava ação para BAIXO: em 5, 5,
  // 50, 51, 100 a de 100 ia para 10 e passava à frente das de 50 e 51, que
  // ainda esperavam a vez. Se a gravação caísse ali, a etapa saía da ordem.
  const vagas: number[] = [];
  if (repetido) {
    sequencia.forEach((a, i) => {
      const minima = i === 0 ? ordenados[0] : vagas[i - 1] + 1;
      vagas.push(a ? Math.max(minima, a.sort_order) : minima);
    });
  } else {
    vagas.push(...ordenados, noFim.numero);
  }
  const renumerar = sequencia
    .flatMap((a, i) => (a && a.sort_order !== vagas[i] ? [{ id: a.id, sort_order: vagas[i] }] : []))
    .reverse();
  return { numero: vagas[posicao], renumerar };
}

export default function OperacaoDetalhePage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const location = useLocation();

  /*
    VOLTAR para de onde a pessoa veio.

    A operação é aberta de quatro telas diferentes — faturamento, cliente,
    próximas ações e a própria lista —, e a seta mandava todo mundo para
    /operacoes. Quem estava conferindo uma parcela ia parar numa lista de
    eventos e tinha que refazer o caminho inteiro, filtro e busca inclusive.

    Quem chama pode dizer o destino em `state.voltar` e ganha o nome escrito
    no botão. Sem isso, a seta anda uma casa no histórico do navegador — que é
    o mesmo lugar, só sem o rótulo. E quando não há histórico (link colado,
    aba nova), aí sim a lista de operações é o destino honesto.
  */
  const volta = (location.state as { voltar?: { href: string; rotulo: string } } | null)?.voltar;
  const temHistorico = location.key !== 'default';
  const voltar = () => {
    if (volta) navigate(volta.href);
    else if (temHistorico) navigate(-1);
    else navigate('/operacoes');
  };
  const qc = useQueryClient();
  const { user } = useAuth();
  const membership = useMembership();
  const { isMember, canEdit, isEditor, name: meuNome, ownerId } = membership;
  const donoId = ownerId ?? user?.id ?? '';

  const { isAdmin } = useIsAdmin();
  const [colunaAExcluir, setColunaAExcluir] = useState<ColunaPersonalizada | null>(null);
  const podeEditarTudo = !isMember || membership.isTeamAdmin;
  // Ordenar as linhas de uma etapa (cabeçalho e "Ordenar" do celular): o dono
  // do buffet, o admin da equipe e o admin do Regra 3, a mesma conta que o
  // banco faz em `ordenar_bloco_operacao`. Membro leitura e editor só olham.
  // Enquanto o vínculo carrega, ninguém ordena: senão o membro leitura via o
  // cabeçalho clicável por um instante e o clique voltava com erro do banco.
  const podeOrdenar = !membership.loading && (isAdmin || !isMember || membership.isTeamAdmin);
  // Editor mexe só nas ações em que é o responsável (o RLS garante; a UI espelha).
  // Compara VÍNCULO, não nome: com string, dois homônimos na equipe dariam
  // acesso um ao trabalho do outro, e renomear um membro tirava o acesso dele.
  const { data: meuUsuario = null } = useQuery({
    queryKey: ['meu-usuario-crm'], queryFn: meuUsuarioId,
  });
  const podeMexer = (a: OperacaoAcao) =>
    podeEditarTudo || (isEditor && !!meuUsuario && a.responsavel_usuario_id === meuUsuario);

  // O que é PADRÃO (veio do tipo) o buffet não altera: só o admin muda o método.
  // O buffet acrescenta o que é dele e esconde o que não se aplica.
  const ehPadrao = (a: OperacaoAcao) => !a.is_user_created;
  // Ocultar / editar / excluir: a regra é a mesma da tela de evento e mora em
  // `acoes-trava.ts`. Aqui só se soma o papel de equipe (quem nem `podeMexer`
  // não mexe em nada).
  const podeOcultar = (a: OperacaoAcao) => podeOcultarAcao(a, isAdmin);
  const podeEditarConteudo = (a: OperacaoAcao) => podeMexer(a) && podeEditarAcao(a, isAdmin);
  // Excluir de vez: só o que o próprio buffet criou (o admin apaga qualquer).
  const podeExcluir = (a: OperacaoAcao) => podeEditarTudo && podeExcluirAcao(a, isAdmin);
  // Bloco padrão = tem alguma ação do método. Não se renomeia nem se apaga:
  // esconde-se (o admin, esse sim, mexe no padrão em "Editar ações de eventos").
  const blocoEhPadrao = (bloco: string) =>
    !isAdmin && acoes.some((a) => a.bloco === bloco && ehPadrao(a));

  const { data: operacao, isLoading } = useQuery({
    queryKey: ['operacao', id], enabled: !!id, queryFn: () => getOperacao(id!),
  });
  // `SEM_ACOES` e não `[]`: o valor padrão do `useQuery` é avaliado a cada
  // render, e um array novo alimentava o efeito logo abaixo — que grava estado,
  // que renderiza de novo, que cria outro array. Enquanto a consulta não
  // respondia, a tela girava até o React cortar com "Maximum update depth".
  const { data: acoesServidor = SEM_ACOES } = useQuery({
    queryKey: ['operacao-acoes', id], enabled: !!id, queryFn: () => getAcoesDaOperacao(id!),
  });
  const { data: tipos = [] } = useQuery({ queryKey: ['operacao-tipos'], queryFn: () => getTipos(false) });

  // As etapas que o buffet ordenou do jeito dele (calendario.ordem_propria).
  // Elas não recebem mais a ordem do modelo do admin e ganham o botão de
  // voltar. No banco sem a migração a lista vem vazia e a tela segue como era.
  const chaveDasMarcas = ['ordem-propria', 'operacao', id];
  const { data: marcas = SEM_MARCAS, isPending: marcasCarregando } = useQuery({
    queryKey: chaveDasMarcas, enabled: !!id,
    queryFn: () => listarBlocosComOrdemPropria({ operacaoId: id! }),
  });

  // Operação de DEGUSTAÇÃO: nasce da agenda comercial, sem cliente, valor nem
  // negócio. Dia, hora, vagas e clientes são da degustação (public.crm_degustacao)
  // e se leem de lá. A chave fica dentro de ['crm', 'compromissos'] para a
  // agenda, ao gravar, atualizar esta ficha junto. Sem o CRM o RLS devolve
  // vazio e a ficha fica com o que a operação sabe.
  const ehDegustacao = ehOperacaoDeDegustacao(operacao);
  const { pode } = useAcesso();
  const temAgenda = pode('crm');
  const { data: daAgenda = null } = useQuery({
    queryKey: ['crm', 'compromissos', 'degustacao-da-operacao', id],
    enabled: !!id && ehDegustacao,
    queryFn: () => degustacaoDaOperacao(id!),
  });
  const dg = daAgenda?.degustacao ?? null;
  // Remarcar na agenda leva a data da operação e os prazos do checklist (no
  // banco), mas a agenda não sabe desta tela. Se a degustação chegou com outro
  // dia, a operação em cache é a de antes: busca de novo. Não entra em laço:
  // o efeito só volta a rodar se uma das duas datas mudar.
  const diaDaDegustacao = dg ? partesDeBrasilia(dg.inicio).data : null;
  useEffect(() => {
    if (!diaDaDegustacao || !operacao || diaDaDegustacao === operacao.event_date) return;
    qc.invalidateQueries({ queryKey: ['operacao', id] });
    qc.invalidateQueries({ queryKey: ['operacao-acoes', id] });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [diaDaDegustacao, operacao?.event_date]);

  // A equipe é a do buffet DONO da operação — o admin abrindo a operação de um
  // cliente precisa ver os membros daquele buffet, não os dele.
  const donoDaOperacao = operacao?.user_id ?? donoId;
  const { data: empresaDaOperacao = null } = useQuery({
    queryKey: ['empresa-do-dono', donoDaOperacao],
    enabled: !!donoDaOperacao,
    queryFn: () => empresaDoDono(donoDaOperacao),
  });
  const { data: equipe = [] } = useQuery({
    queryKey: ['equipe-do-buffet', empresaDaOperacao],
    enabled: !!empresaDaOperacao,
    queryFn: () => getEquipeDoBuffet(empresaDaOperacao!),
  });

  // Cópia local: a linha responde na hora e a gravação vai por trás.
  const [acoes, setAcoes] = useState<OperacaoAcao[]>([]);
  useEffect(() => { setAcoes(acoesServidor); }, [acoesServidor]);

  const [editarOperacao, setEditarOperacao] = useState(false);
  const [aplicando, setAplicando] = useState(false);
  const [novoBlocoAberto, setNovoBlocoAberto] = useState(false);
  /** A etapa que vai receber a ação nova enquanto o prazo dela é perguntado. */
  const [novaAcaoNoBloco, setNovaAcaoNoBloco] = useState<string | null>(null);
  // Colunas personalizadas (definidas pelo admin, por etapa).
  const [colunasAbertas, setColunasAbertas] = useState(false);
  const { data: colunasCustom = [], isPending: colunasCarregando } = useQuery({
    queryKey: ['acao-colunas'], staleTime: 5 * 60_000, queryFn: () => listarColunas(),
  });
  // A marca das etapas e as colunas decidem a exceção da ação nova (ver
  // etapaComOutraOrdem). Enquanto não chegam, a etapa ordenada pelo
  // cabeçalho de outra coluna pareceria sem ordem e a nova entraria pelo
  // prazo: o "Adicionar ação" espera. Erro na leitura não prende o botão
  // (a nova segue a regra do prazo).
  const ordemCarregando = marcasCarregando || colunasCarregando;
  // A ordem das colunas vale para todos os buffets: só admin arrasta.
  const arrastarColuna = useOrdemColunas(colunasCustom, isAdmin);
  const [renomearBloco, setRenomearBloco] = useState<string | null>(null);
  /** Qual coluna o clique pôs no comando de cada etapa (só para a seta). */
  const [ordenacoes, setOrdenacoes] = useState<Record<string, OrdenacaoDoBloco>>({});
  const [excluirAcao, setExcluirAcao] = useState<OperacaoAcao | null>(null);
  const [excluirBloco, setExcluirBloco] = useState<string | null>(null);

  // Texto e notas gravam com folga; select e data gravam na hora.
  const timers = useRef<Record<string, ReturnType<typeof setTimeout>>>({});

  // Recarrega ESTE checklist (com busca de verdade) e marca as telas irmãs.
  const recarregar = () => {
    const releitura = qc.invalidateQueries({ queryKey: ['operacao-acoes', id] });
    invalidarAcoesDeOperacao(qc);
    return releitura;
  };

  const blocos = useMemo(() => {
    const mapa = new Map<string, OperacaoAcao[]>();
    acoes.forEach((a) => (mapa.get(a.bloco) ?? mapa.set(a.bloco, []).get(a.bloco)!).push(a));
    return [...mapa.entries()];
  }, [acoes]);

  /** Atualiza a linha na tela e agenda (ou faz) a gravação. */
  const mudar = (a: OperacaoAcao, campo: keyof OperacaoAcao, valor: unknown, comFolga = false) => {
    // Trava do admin, no funil de escrita e não só no JSX: qualquer caminho que
    // chegue aqui numa ação travada para antes de gravar. O banco recusa de
    // qualquer forma; parar aqui evita a tela mostrar um valor que não foi.
    if (campo === 'hidden' && !podeOcultar(a)) {
      toast.error('Ação obrigatória do método: não dá para ocultar.');
      return;
    }
    if (!podeEditarConteudo(a) && !campoDaExecucao(campo as string)) {
      toast.error('Ação travada pelo administrador: só o status pode mudar.');
      return;
    }
    setAcoes((prev) => prev.map((x) => (x.id === a.id ? { ...x, [campo]: valor } as OperacaoAcao : x)));

    const gravar = async () => {
      try {
        const patch: Partial<OperacaoAcao> = { [campo]: valor } as Partial<OperacaoAcao>;
        // Mudou "dias p/ entrega" → a data de entrega acompanha.
        if (campo === 'days_to_delivery' && operacao) {
          patch.delivery_date = valor === null ? null : dataDaAcao(operacao.event_date, Number(valor));
          setAcoes((prev) => prev.map((x) => (x.id === a.id ? { ...x, delivery_date: patch.delivery_date! } : x)));
        }
        await updateAcao(a.id, patch);
        // Grava também no CACHE desta tela. Sem isto, a alteração só existia no
        // estado local: ao sair e voltar dentro do minuto de cache, a lista era
        // reposta do último fetch e a ação voltava a aparecer oculta.
        // `setQueryData` em vez de `invalidate` de propósito — invalidar
        // dispararia um refetch que atropelaria o texto ainda sendo digitado.
        qc.setQueryData<OperacaoAcao[]>(['operacao-acoes', id], (antigas) =>
          antigas?.map((x) => (x.id === a.id ? { ...x, ...patch } : x)));
        // Avisa as telas irmãs (Próximas Ações das operações, o andamento em
        // /operacoes e o Financeiro). Marcadas como velhas, sem refazer agora:
        // esta tela já está certa pelo otimista acima, e um refetch no meio da
        // digitação jogaria fora a nota sendo escrita.
        invalidarAcoesDeOperacao(qc);
      } catch (e) {
        toast.error((e as Error).message || 'Sem permissão para alterar esta ação');
        recarregar();
      }
    };

    const chave = `${a.id}:${String(campo)}`;
    if (timers.current[chave]) clearTimeout(timers.current[chave]);
    if (comFolga) {
      // Campo com folga = campo digitado. Avisa o ouvinte do Realtime, senão um
      // aviso chegando nestes 600ms buscaria o texto do servidor (ainda sem as
      // últimas teclas) e o colocaria por cima do que está na tela.
      marcarDigitacao();
      timers.current[chave] = setTimeout(gravar, 600);
    } else {
      gravar();
    }
  };

  /**
   * Grava agora o que estava esperando a folga.
   *
   * Sem isto, sair do campo (ou fechar o balão de notas) dentro dos 600ms
   * deixava o texto só na tela: o timer morria junto com o clique de fora e
   * nada chegava ao banco.
   */
  const gravarAgora = (a: OperacaoAcao, campo: keyof OperacaoAcao, valor: unknown) => {
    const chave = `${a.id}:${String(campo)}`;
    if (!timers.current[chave]) return;
    clearTimeout(timers.current[chave]);
    delete timers.current[chave];
    mudar(a, campo, valor);
  };

  /**
   * O prazo que o campo da ação nova sugere: o da última ação da etapa. Com a
   * mesma conta do lugar (prazoEmDias): a última que só tem a data sugere os
   * dias dessa data, e não o campo vazio.
   */
  const prazoDaUltima = (bloco: string) => {
    const doBloco = acoes.filter((x) => x.bloco === bloco);
    return doBloco.length ? prazoEmDias(doBloco[doBloco.length - 1], operacao?.event_date) : null;
  };

  /**
   * Cria a ação no lugar que o prazo dá (ver lugarDaAcaoNova), a não ser que a
   * etapa esteja ordenada por outra coluna (etapaComOutraOrdem): aí no fim. O
   * prazo chega de PrazoDaNovaAcao, perguntado antes: é ele que acha a vaga.
   * Mudar o prazo depois, na linha, não tira a ação do lugar (a linha que foge
   * enquanto se digita é o caso de 15/09/2026).
   *
   * `origem`: o "Duplicar" da linha (ver src/lib/duplicar-acao.ts). A cópia
   * abre a vaga do mesmo jeito, só que logo abaixo da original, e leva o
   * conteúdo dela (texto com "(cópia)", prazo e data, responsável, nota e
   * colunas personalizadas). O andamento não vai: nasce Pendente e visível. É
   * do buffet (is_user_created), então nasce editável e ocultável e o banco
   * não a liga ao modelo. Devolve se gravou.
   */
  const adicionarAcao = async (bloco: string, dias: number | null, origem?: OperacaoAcao): Promise<boolean> => {
    // Enquanto o vínculo carrega, o membro parece o dono (isMember falso): a
    // conta da vaga sairia com a permissão errada e o clique voltaria com erro.
    if (!operacao || membership.loading) return false;
    // A etapa inteira, ocultas inclusive: é a lista da tabela e a da vaga.
    const daEtapa = acoes.filter((x) => x.bloco === bloco);
    const daOrigem = origem ? daEtapa.findIndex((x) => x.id === origem.id) : -1;
    // A original saiu da lista (excluída ou relida sem ela): não há abaixo de quem pôr a cópia.
    if (origem && daOrigem < 0) return false;
    const lugar = lugarDaAcaoNova(
      acoes, bloco, dias, podeOrdenar, etapaComOutraOrdem(bloco), operacao.event_date,
      origem ? daOrigem + 1 : undefined,
    );
    const conteudo = origem
      ? {
        what_to_do: textoDaCopia(origem.what_to_do, daEtapa.map((x) => x.what_to_do)),
        // A data da original como ela está (pode ter sido posta à mão na
        // coluna Entrega); sem ela, a dos dias.
        delivery_date: origem.delivery_date ?? (dias !== null ? dataDaAcao(operacao.event_date, dias) : null),
        responsavel_usuario_id: origem.responsavel_usuario_id,
        notes: origem.notes ?? '',
        campos_extras: { ...(origem.campos_extras ?? {}) },
        editable: true,
        hideable: true,
        hidden: false,
      }
      : {
        what_to_do: '',
        delivery_date: dias !== null ? dataDaAcao(operacao.event_date, dias) : null,
        responsavel_usuario_id: null,
        notes: '',
      };
    try {
      // Abre a vaga antes de criar a ação, uma gravação por vez e de trás para
      // frente: se cair no meio, a etapa continua na mesma ordem.
      for (const r of lugar.renumerar) await updateAcao(r.id, { sort_order: r.sort_order });
      await addAcao({
        operacao_id: operacao.id,
        user_id: operacao.user_id,
        bloco,
        days_to_delivery: dias,
        status: 'Pendente',
        sort_order: lugar.numero,
        is_user_created: true,
        ...conteudo,
      });
      const releitura = recarregar();
      // A cópia espera a lista nova: a próxima cópia tira dela o texto e a vaga.
      if (origem) await releitura;
      return true;
    } catch (e) {
      toast.error((e as Error).message || (origem ? 'Erro ao duplicar' : 'Erro ao adicionar'));
      // Parte da vaga pode ter sido gravada: a tela relê o que ficou.
      if (lugar.renumerar.length) recarregar();
      return false;
    }
  };

  // Uma cópia por vez na tela inteira, como no evento (ver EventoDetalhePage):
  // o texto e a vaga saem da lista de agora, e duas cópias ao mesmo tempo
  // leriam a mesma lista e sairiam com o mesmo "(cópia)" no mesmo número. O
  // botão fica desligado até a cópia gravar e a lista ser relida; a ref barra
  // o segundo clique na hora, antes de a tela redesenhar.
  const duplicandoAgora = useRef(false);
  const [duplicando, setDuplicando] = useState(false);

  /** "Duplicar" da linha: a cópia entra logo abaixo da original, com o prazo dela. */
  const duplicarAcao = async (a: OperacaoAcao) => {
    if (!podeDuplicar(a.what_to_do) || duplicandoAgora.current) return;
    duplicandoAgora.current = true;
    setDuplicando(true);
    try {
      if (await adicionarAcao(a.bloco, a.days_to_delivery, a)) toast.success('Ação duplicada.');
    } finally {
      duplicandoAgora.current = false;
      setDuplicando(false);
    }
  };

  const aplicarPadrao = async () => {
    if (!id) return;
    setAplicando(true);
    try {
      const n = await aplicarPadraoDoTipo(id);
      toast.success(n === 0
        ? 'O checklist já tem todas as ações padrão deste tipo.'
        : `${n} ação(ões) adicionada(s) do padrão do tipo.`);
      recarregar();
    } catch (e) {
      toast.error((e as Error).message || 'Erro ao aplicar o padrão');
      // A vaga das ações padrão é aberta antes da criação, uma linha por vez:
      // se parou no meio, parte da etapa já mudou de número. A ordem é a mesma,
      // mas a próxima ação nova faria a conta com os números velhos.
      recarregar();
    } finally {
      setAplicando(false);
    }
  };

  const confirmarExcluirAcao = async () => {
    if (!excluirAcao) return;
    try {
      await deleteAcao(excluirAcao.id);
      setExcluirAcao(null);
      recarregar();
    } catch (e) {
      toast.error((e as Error).message || 'Erro ao excluir');
    }
  };

  const alternarBloco = async (bloco: string, ocultar: boolean) => {
    if (!id) return;
    // O botão do bloco NÃO passa por cima da trava. Ele mandava um update em
    // massa por (operação, bloco) sem olhar nada: um clique sumia com o bloco
    // inteiro do método, ações obrigatórias inclusive. Agora ele alcança
    // exatamente as ações que o usuário poderia ocultar uma a uma.
    const alvos = acoes.filter((a) => a.bloco === bloco && podeOcultar(a));
    if (!alvos.length) {
      toast.error('Nenhuma ação deste bloco pode ser ocultada: são do método.');
      return;
    }
    const ids = new Set(alvos.map((a) => a.id));
    setAcoes((prev) => prev.map((a) => (ids.has(a.id) ? { ...a, hidden: ocultar } : a)));
    try {
      await ocultarBloco(id, bloco, ocultar, [...ids]);
      // Mesmo motivo do `mudar`: o cache da tela precisa saber do que mudou.
      qc.setQueryData<OperacaoAcao[]>(['operacao-acoes', id], (antigas) =>
        antigas?.map((x) => (ids.has(x.id) ? { ...x, hidden: ocultar } : x)));
      qc.invalidateQueries({ queryKey: ['operacao-acoes-todas'] });
    } catch (e) {
      toast.error((e as Error).message || 'Erro ao alterar o bloco');
      recarregar();
    }
  };

  const confirmarExcluirBloco = async () => {
    if (!excluirBloco) return;
    try {
      await Promise.all(acoes.filter((a) => a.bloco === excluirBloco).map((a) => deleteAcao(a.id)));
      toast.success('Bloco excluído');
      setExcluirBloco(null);
      recarregar();
    } catch (e) {
      toast.error((e as Error).message || 'Erro ao excluir o bloco');
    }
  };

  const salvarNovoBloco = async (nome: string) => {
    if (!operacao) return;
    if (acoes.some((a) => a.bloco.toLowerCase() === nome.toLowerCase())) {
      toast.error('Já existe um bloco com esse nome');
      return;
    }
    // Etapa nova não tem vizinhas: vai para o fim da operação, sem prazo.
    await adicionarAcao(nome, null);
  };

  const aplicarRenomearBloco = async (novo: string) => {
    if (!renomearBloco) return;
    try {
      await Promise.all(
        acoes.filter((a) => a.bloco === renomearBloco).map((a) => updateAcao(a.id, { bloco: novo }))
      );
      setRenomearBloco(null);
      recarregar();
    } catch (e) {
      toast.error((e as Error).message || 'Erro ao renomear');
    }
  };

  // ── ORDEM das ações dentro de uma etapa ──────────────────────────────────
  //
  // O clique no cabeçalho é uma FOTO gravada, não uma ordem viva: arruma a
  // etapa por aquela coluna uma vez e grava a sequência. Ordem viva faria a
  // linha pular de lugar enquanto a pessoa digita a data (o caso de
  // 15/09/2026 no calendário). Vale para a etapa inteira, ações do método
  // inclusive, e o banco marca a etapa: ela deixa de receber a ordem do modelo
  // do admin até alguém clicar em "Voltar à ordem do admin".

  /**
   * Qual coluna está mandando na etapa. A marca do banco vem primeiro, porque
   * é ela que sobrevive ao F5; sem coluna na marca, vale o último clique.
   *
   * `colunas` são as que a etapa mostra agora. Uma coluna que saiu da etapa
   * (o admin desativou, excluiu ou mudou as etapas dela) não manda mais: sem
   * isso o "Ordenar" do celular ficava aceso sem nenhuma coluna marcada. A
   * etapa continua com ordem própria e o botão de voltar segue lá; só a seta
   * cai para o último clique.
   */
  const ordenacaoDaEtapa = (bloco: string, colunas: readonly { id: string }[]): OrdenacaoDoBloco | null => {
    const existe = (colunaId: string) => colunas.some((c) => c.id === colunaId);
    const marca = marcas.get(bloco);
    if (marca?.coluna && existe(marca.coluna)) return { colunaId: marca.coluna, direcao: marca.direcao ?? 'asc' };
    const local = ordenacoes[bloco];
    return local && existe(local.colunaId) ? local : null;
  };

  /**
   * A etapa está ordenada de propósito por OUTRA coluna? É a única exceção à
   * ação nova pelo prazo (lugarDaAcaoNova): aí ela vai para o fim.
   *
   * Conta a coluna que a seta mostra (ordenacaoDaEtapa: a marca do banco,
   * senão o último clique), traduzida na chave. O que a marca guarda é o id
   * ('sys-dias', 'sys-data'), e é a chave ('dias', 'data') que diz que a
   * coluna é a da entrega: pelo id, "Dias" crescente contaria como outra
   * coluna. Crescente na entrega é a própria regra do prazo e não é exceção;
   * decrescente, outra coluna e coluna personalizada são (escolheuOutraColuna).
   * Marca sem coluna e marca de uma coluna que saiu da etapa não contam, a
   * mesma conta de "Aplicar ações padrão" (etapasComOutraOrdem em
   * operacoes-store.ts). `colunasDoBloco` mora mais abaixo, com as outras
   * peças que dependem da operação carregada.
   */
  const etapaComOutraOrdem = (bloco: string): boolean => {
    const colunas = colunasDoBloco(bloco);
    const atual = ordenacaoDaEtapa(bloco, colunas);
    const coluna = atual ? colunas.find((c) => c.id === atual.colunaId) : undefined;
    if (!atual || !coluna) return false;
    return escolheuOutraColuna({ colunaId: coluna.id, chave: coluna.chave, direcao: atual.direcao });
  };

  /** A seta de um cabeçalho: só na coluna que está mandando na etapa. */
  const setaDaColuna = (bloco: string, colunaId: string, colunas: readonly { id: string }[]) => {
    const atual = ordenacaoDaEtapa(bloco, colunas);
    return atual?.colunaId === colunaId ? atual.direcao : null;
  };

  /** Clique no cabeçalho (ou no "Ordenar" do celular): arruma a etapa por esta coluna e GRAVA. */
  const ordenarEtapaPor = async (
    bloco: string, coluna: ColunaPersonalizada, colunas: readonly { id: string }[],
  ) => {
    if (!id || !podeOrdenar) return;
    const daEtapa = acoes.filter((a) => a.bloco === bloco);
    if (!daEtapa.length) return;
    const direcao = proximaDirecao(ordenacaoDaEtapa(bloco, colunas), coluna.id);
    // Todas as ações da etapa, ocultas inclusive: aqui elas ficam na mesma
    // tabela, e a ordem gravada é a que a tela mostra.
    const ids = ordenarPorColuna(daEtapa, coluna, direcao).map((a) => a.id);

    // Otimista: a linha e a seta mudam na hora, e a marca também (é ela que
    // faz o botão de voltar aparecer). Se o banco recusar, tudo volta ao que
    // era: por isso a marca de antes fica guardada.
    const marcasAntes = qc.getQueryData<Map<string, MarcaDeOrdemPropria>>(chaveDasMarcas);
    setOrdenacoes((o) => ({ ...o, [bloco]: { colunaId: coluna.id, direcao } }));
    setAcoes((prev) => reordenarEtapa(prev, bloco, ids));
    qc.setQueryData<Map<string, MarcaDeOrdemPropria>>(chaveDasMarcas, (antigas) =>
      new Map(antigas ?? []).set(bloco, { coluna: coluna.id, direcao }));

    try {
      await ordenarBlocoOperacao(id, bloco, ids, coluna.id, direcao);
      // Mesmo motivo do `mudar`: sem o cache, sair e voltar dentro do minuto
      // mostraria a ordem de antes até a consulta refazer.
      qc.setQueryData<OperacaoAcao[]>(['operacao-acoes', id], (antigas) =>
        antigas && reordenarEtapa(antigas, bloco, ids));
      invalidarAcoesDeOperacao(qc);
    } catch (e) {
      toast.error((e as Error).message || 'Não foi possível salvar a ordem das ações.');
      setOrdenacoes((o) => semEtapa(o, bloco));
      // A marca otimista também volta, aqui e não só na releitura do
      // `finally`: no celular sem sinal a releitura cai junto com a gravação,
      // o React Query guarda o último dado (a marca falsa) e a seta e o botão
      // de voltar ficavam numa etapa que o banco nunca marcou.
      qc.setQueryData<Map<string, MarcaDeOrdemPropria>>(chaveDasMarcas, new Map(marcasAntes ?? []));
      // Desfaz pelo cache, que não foi tocado. Só reler não bastaria: o banco
      // devolve a mesma lista do cache, o React Query mantém a mesma
      // referência e o efeito que copia o servidor para a tela nem roda.
      setAcoes(qc.getQueryData<OperacaoAcao[]>(['operacao-acoes', id]) ?? acoesServidor);
      recarregar();
    } finally {
      qc.invalidateQueries({ queryKey: chaveDasMarcas });
    }
  };

  /**
   * "Voltar à ordem do admin": o banco tira a marca e reaplica a ordem do
   * modelo do tipo. A conta é da operação inteira (a posição da etapa mora no
   * `sort_order`), por isso a lista é relida do banco em vez de remontada aqui.
   */
  const voltarOrdemDoAdmin = async (bloco: string) => {
    if (!id || !podeOrdenar) return;
    setOrdenacoes((o) => semEtapa(o, bloco));
    try {
      await voltarOrdemPadraoOperacao(id, bloco);
      qc.setQueryData<Map<string, MarcaDeOrdemPropria>>(chaveDasMarcas, (antigas) => {
        const novas = new Map(antigas ?? []);
        novas.delete(bloco);
        return novas;
      });
      toast.success('A etapa voltou para a ordem do admin.');
    } catch (e) {
      toast.error((e as Error).message || 'Não foi possível voltar à ordem do admin.');
    } finally {
      qc.invalidateQueries({ queryKey: chaveDasMarcas });
      recarregar();
    }
  };

  if (isLoading) {
    return (
      <div className="flex min-h-[50vh] max-w-7xl items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent" />
      </div>
    );
  }
  if (!operacao) return <Navigate to="/operacoes" replace />;

  const tipoObj = tipos.find((x) => x.key === operacao.tipo_key) ?? null;
  const tipoLabel = tipoObj?.label ?? operacao.tipo_key;
  const hoje = format(new Date(), 'yyyy-MM-dd');
  const atrasada = (a: OperacaoAcao) => acaoAtrasada(a.status, a.delivery_date, hoje);
  const classeDaData = (a: OperacaoAcao) => (atrasada(a) ? 'text-destructive font-semibold' : 'text-foreground');
  const podeAdicionar = podeEditarTudo || canEdit;

  // Helpers das colunas personalizadas (os HOOKS delas ficam lá em cima, antes
  // dos returns condicionais — Rules of Hooks).
  // O tipo do evento decide as colunas criadas dentro de um tipo (Editar ações
  // de eventos). As globais continuam valendo para qualquer tipo. Na
  // degustação o tipo traz também o pacote do Calendário, e é ele que faz
  // Função e Quando aparecerem: o valor já veio copiado do pacote em
  // campos_extras, com os mesmos ids de coluna.
  const contextoDasColunas = contextoDasColunasDaOperacao(operacao.tipo_key, tipoObj);
  const colunasDoBloco = (bloco: string) =>
    colunasDaEtapa(colunasCustom, 'operacao', bloco, contextoDasColunas);
  // Texto e número gravam com folga (e avisam o ouvinte do Realtime); sim/não,
  // lista e data são um clique só e gravam na hora.
  const campoExtra = (a: OperacaoAcao, c: ColunaPersonalizada, v: unknown) =>
    mudar(a, 'campos_extras', { ...(a.campos_extras ?? {}), [c.id]: v },
      c.tipo === 'texto' || c.tipo === 'numero');

  /** Conteúdo de UMA célula, escolhido pela coluna — a linha é montada
   *  percorrendo o catálogo, e é isso que deixa o admin reordenar arrastando. */
  const celulaDaColuna = (a: OperacaoAcao, c: ColunaPersonalizada) => {
    switch (c.chave) {
      case 'what_to_do': return campoTexto(a);
      case 'responsavel':
        return (
          <ResponsavelPicker
            value={a.responsavel_usuario_id ?? ''}
            pessoas={equipe}
            // Quem saiu da equipe continua com o nome na ação que era dele.
            nomeAtual={a.responsible}
            onChange={(id) => mudar(a, 'responsavel_usuario_id', id || null)}
            canEdit={podeEditarTudo}
          />
        );
      case 'dias':   return campoDias(a);
      case 'data':   return campoData(a);
      case 'status': return campoStatus(a);
      default:
        return (
          <CampoExtra
            coluna={c}
            valor={(a.campos_extras ?? {})[c.id]}
            disabled={!podeMexer(a)}
            onChange={(v) => campoExtra(a, c, v)}
          />
        );
    }
  };

  const larguraDaColuna = (c: ColunaPersonalizada) =>
    c.chave === 'what_to_do' ? 'min-w-[220px]'
      : c.chave === 'responsavel' || c.chave === 'status' ? 'w-32'
        : c.chave === 'data' ? 'w-36'
          : c.chave === 'dias' ? 'w-28' : 'w-36';

  // ── Peças reaproveitadas nas duas versões (tabela e cartão) ──
  const campoTexto = (a: OperacaoAcao) =>
    podeEditarConteudo(a) ? (
      <input
        type="text"
        value={a.what_to_do}
        onChange={(e) => mudar(a, 'what_to_do', e.target.value, true)}
        placeholder="Insira sua ação…"
        className="w-full rounded bg-transparent px-1 text-sm font-medium text-foreground placeholder:text-muted-foreground/40 focus:bg-primary/5 focus:outline-none"
      />
    ) : (
      // Mesma caixa do <input> acima (px-1) e o cadeado FORA do fluxo, na
      // margem da célula: com ele na linha, o texto travado começava adiantado
      // em relação ao das outras e a coluna ficava torta.
      <span className="relative block w-full rounded px-1 text-sm font-medium text-foreground"
        title="Ação padrão do método (não editável)">
        <Lock className="absolute -left-2.5 top-1/2 h-3 w-3 -translate-y-1/2 text-muted-foreground/60" />
        {a.what_to_do || ''}
      </span>
    );

  // Prazo e data seguem a MESMA trava do texto. Estavam presos só ao papel de
  // equipe (`podeMexer`): a ação aparecia com cadeado no "o que fazer" e, duas
  // colunas ao lado, o usuário trocava o prazo do método à vontade.
  // A linha travada usa O MESMO campo, só que somente leitura: um <span> com as
  // mesmas classes não bastava, porque o campo de número reserva espaço interno
  // para as setinhas e o de data tem o recuo dos próprios segmentos — o texto
  // saía alguns pixels fora do prumo da coluna.
  const campoDias = (a: OperacaoAcao) => (
    <input
      type="number"
      value={a.days_to_delivery ?? ''}
      readOnly={!podeEditarConteudo(a)}
      tabIndex={podeEditarConteudo(a) ? undefined : -1}
      title={podeEditarConteudo(a) ? undefined : 'Prazo do método (não editável)'}
      onChange={(e) => mudar(a, 'days_to_delivery', e.target.value ? parseInt(e.target.value) : null, true)}
      className={`w-14 rounded-md border border-transparent bg-transparent px-1 py-1 text-center text-sm font-medium text-foreground [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none ${
        podeEditarConteudo(a)
          ? 'transition-colors hover:border-border focus:border-primary/50 focus:bg-primary/5 focus:outline-none'
          : 'cursor-default'
      }`}
    />
  );

  const campoData = (a: OperacaoAcao) => {
    // Sem data e travada: vale o travessão, não há texto para alinhar.
    if (!podeEditarConteudo(a) && !a.delivery_date) {
      return (
        <span className="inline-block rounded-md border border-transparent px-2 py-1 text-sm font-medium text-muted-foreground">Sem data</span>
      );
    }
    return (
      <input
        type="date"
        value={a.delivery_date ?? ''}
        readOnly={!podeEditarConteudo(a)}
        tabIndex={podeEditarConteudo(a) ? undefined : -1}
        title={atrasada(a) ? 'Entrega atrasada' : podeEditarConteudo(a) ? undefined : 'Entrega definida pelo método'}
        onChange={(e) => mudar(a, 'delivery_date', e.target.value || null)}
        className={`rounded-md border border-transparent bg-transparent px-2 py-1 text-sm font-medium ${classeDaData(a)} ${
          podeEditarConteudo(a)
            ? 'transition-colors hover:border-border focus:border-primary/50 focus:bg-primary/5 focus:outline-none'
            : 'cursor-default [&::-webkit-calendar-picker-indicator]:hidden'
        }`}
      />
    );
  };

  const campoStatus = (a: OperacaoAcao) => (
    <Selecao
      variante="pilula"
      value={a.status}
      disabled={!podeMexer(a)}
      onChange={(v) => mudar(a, 'status', v as StatusAcao)}
      options={OPCOES_STATUS_ACAO}
      className={`rounded-md border-0 px-2.5 py-1 text-xs font-bold ${statusClass(a.status)}`}
    />
  );

  const acoesDaLinha = (a: OperacaoAcao) => (
    <div className="flex items-center gap-1">
      {/* Visível: é assim que o buffet tira do caminho uma ação do método que
          não se aplica a este evento — sem apagar o padrão. O admin pode
          travar caso a caso (`hideable`): aí nem o dono tira do checklist. */}
      <Switch
        checked={!a.hidden}
        disabled={!podeMexer(a) || !podeOcultar(a)}
        onCheckedChange={() => mudar(a, 'hidden', !a.hidden)}
        title={
          !podeOcultar(a)
            ? 'Ação obrigatória do método: não dá para ocultar'
            : a.hidden ? 'Ação oculta: não aparece em Próximas ações' : 'Ação visível'
        }
        className="scale-75 data-[state=checked]:bg-success"
      />
      <Popover>
        <PopoverTrigger asChild>
          <button
            className={`p-1 transition-colors ${a.notes ? 'text-primary' : 'text-muted-foreground/40 hover:text-muted-foreground'}`}
            title="Notas"
          >
            <StickyNote className="h-4 w-4" fill={a.notes ? 'hsl(var(--primary))' : 'none'} />
          </button>
        </PopoverTrigger>
        {/* Balão mais largo e campo mais alto: nota de ação costuma ser frase,
            não palavra. No celular ele nunca passa da tela, e dá para esticar
            arrastando o canto. */}
        <PopoverContent className="pointer-events-auto w-[min(24rem,calc(100vw-2rem))]" align="end">
          <label className="mb-1 block text-xs font-semibold text-muted-foreground">Notas</label>
          <textarea
            value={a.notes ?? ''}
            readOnly={!podeMexer(a)}
            onChange={(e) => mudar(a, 'notes', e.target.value, true)}
            // Sair do campo grava na hora: fechar o balão antes dos 600ms da
            // folga deixava o texto só na tela.
            onBlur={(e) => gravarAgora(a, 'notes', e.target.value)}
            className="w-full resize-y rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30"
            rows={8}
            placeholder="Adicionar notas..."
          />
        </PopoverContent>
      </Popover>
      {/* Duplicar é criar uma ação na etapa: aparece para quem vê o "Adicionar
          ação", menos na linha sem texto (não tem o que duplicar). */}
      {podeAdicionar && podeDuplicar(a.what_to_do) && (
        <BotaoDuplicarAcao
          pequeno
          onClick={() => { void duplicarAcao(a); }}
          disabled={membership.loading || duplicando}
        />
      )}
      {podeExcluir(a) && (
        <button
          onClick={() => setExcluirAcao(a)}
          className="p-1 text-destructive/60 transition-colors hover:text-destructive"
          title="Excluir ação"
        >
          <Trash2 className="h-3.5 w-3.5" />
        </button>
      )}
    </div>
  );

  const cabecalhoDoBloco = (bloco: string, lista: OperacaoAcao[]) => {
    const padrao = blocoEhPadrao(bloco);
    const colunas = colunasDoBloco(bloco);
    // "Tudo oculto" conta só o que PODE ser ocultado — senão o botão promete um
    // estado que a trava não deixa alcançar e fica alternando sem efeito.
    const ocultaveis = lista.filter((a) => podeOcultar(a));
    const todoOculto = ocultaveis.length > 0 && ocultaveis.every((a) => a.hidden);
    return (
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-muted/50 px-4 py-2.5 sm:px-5">
        <h3 className={`flex min-w-0 items-center gap-2 text-sm font-bold ${todoOculto ? 'text-muted-foreground' : 'text-foreground'}`}>
          <Layers className="h-4 w-4 shrink-0 text-muted-foreground/60" />
          <span className="truncate">{bloco}</span>
          {padrao && (
            <span title="Bloco do método: o conteúdo padrão é definido pela Regra 3">
              <Lock className="h-3 w-3 shrink-0 text-muted-foreground/60" />
            </span>
          )}
          {todoOculto && <span className="shrink-0 text-[11px] font-medium">(oculto)</span>}
        </h3>
        {(podeAdicionar || podeOrdenar) && (
          <div className="flex shrink-0 items-center gap-2">
            {/* Etapa com ordem própria: o buffet ordenou e ela não segue mais
                o modelo do admin. O botão desfaz isso. */}
            {podeOrdenar && marcas.has(bloco) && (
              <span className="inline-flex items-center gap-0.5">
                <button
                  type="button"
                  onClick={() => voltarOrdemDoAdmin(bloco)}
                  title="Voltar à ordem do admin"
                  aria-label="Voltar à ordem do admin"
                  className="p-1 text-muted-foreground/60 transition-colors hover:text-primary"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                </button>
                <InfoDica compacto rotulo="Sobre a ordem desta etapa">
                  Esta etapa está na ordem que vocês escolheram e não recebe mais a ordem que o admin monta no
                  modelo. Voltar à ordem do admin desfaz a escolha só nesta etapa.
                </InfoDica>
              </span>
            )}
            {/* Celular: os cartões não têm cabeçalho, então a ordem por coluna
                mora neste botão, com as mesmas colunas da tabela. */}
            {podeOrdenar && (
              <span className="md:hidden">
                <OrdenarPorMenu
                  colunas={colunas.map((c) => ({ id: c.id, label: c.label }))}
                  ordenacao={ordenacaoDaEtapa(bloco, colunas)}
                  onOrdenar={(colunaId) => {
                    const coluna = colunas.find((c) => c.id === colunaId);
                    if (coluna) ordenarEtapaPor(bloco, coluna, colunas);
                  }}
                />
              </span>
            )}
            {podeAdicionar && (
              <>
                {/* Acrescentar ação vale para qualquer bloco, inclusive os do método. */}
                {/* Pergunta o prazo antes de criar: é dele que sai o lugar da
                    ação nova na etapa. */}
                <button
                  onClick={() => setNovaAcaoNoBloco(bloco)}
                  disabled={membership.loading || ordemCarregando}
                  className="inline-flex items-center gap-1 rounded p-1 sm:p-0 text-xs font-semibold text-primary transition-colors hover:text-primary/80 disabled:opacity-50"
                >
                  <Plus className="h-4 w-4 sm:h-3.5 sm:w-3.5" /><span className="sr-only sm:not-sr-only">Adicionar ação</span>
                </button>
                {podeEditarTudo && (
                  <>
                    {ocultaveis.length > 0 && (
                      <button
                        onClick={() => alternarBloco(bloco, !todoOculto)}
                        title={todoOculto ? 'Mostrar o bloco' : 'Ocultar o bloco inteiro'}
                        className="p-1 text-muted-foreground/60 transition-colors hover:text-foreground"
                      >
                        {todoOculto ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
                      </button>
                    )}
                    {/* Renomear e excluir só valem para bloco criado pelo buffet:
                        o do método se esconde, não se apaga. */}
                    {!padrao && (
                      <>
                        <button onClick={() => setRenomearBloco(bloco)} title="Renomear bloco"
                          className="p-1 text-muted-foreground/60 transition-colors hover:text-primary">
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button onClick={() => setExcluirBloco(bloco)} title="Excluir bloco"
                          className="p-1 text-destructive/60 transition-colors hover:text-destructive">
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </>
                    )}
                  </>
                )}
              </>
            )}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="max-w-7xl px-4 pb-4 md:px-8 md:pb-6">
      <BarraFixa>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={voltar}
            title={volta ? `Voltar para ${volta.rotulo}` : 'Voltar'}
            className="flex shrink-0 items-center gap-1 rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          >
            <ArrowLeft className="h-5 w-5" />
            {/* O nome do destino só aparece quando ele é SABIDO — e some no
                celular, onde a largura pertence ao nome do evento. */}
            {volta && (
              <span className="hidden text-[13px] font-medium sm:inline">{volta.rotulo}</span>
            )}
          </button>
          <div className="min-w-0 flex-1">
            <div className="flex min-w-0 items-center gap-2">
              <h1 className="truncate text-xl font-bold text-foreground">{operacao.name}</h1>
              <CodigoBadge codigo={operacao.codigo} title="Código da operação" />
            </div>
            <p className="text-[12.5px] text-muted-foreground">
              {format(parseISO(operacao.event_date), 'dd/MM/yyyy')}
              {dg && ` ${horaDaDegustacao(dg)}`} · {tipoLabel}
            </p>
          </div>
          {/* A degustação não tem o lápis: o formulário é de evento vendido
              (cliente, valor), e o que muda nela muda na agenda. O "i" da
              ficha diz onde. */}
          {podeEditarTudo && !ehDegustacao && (
            // Só o lápis: ao lado do nome do evento, o rótulo era palavra
            // gasta — o ícone sozinho já diz o que faz (e o title explica).
            <Button variant="outline" size="icon" onClick={() => setEditarOperacao(true)} title="Editar operação">
              <Pencil className="h-4 w-4" />
            </Button>
          )}
        </div>
      </BarraFixa>

      {/* Ficha do evento */}
      {ehDegustacao ? (
        <FichaDaDegustacao
          tipoLabel={tipoLabel}
          eventDate={operacao.event_date}
          local={dg ? (dg.local ?? '') : operacao.local_evento}
          responsavel={daAgenda?.responsavel || operacao.responsible}
          notas={dg?.observacoes || operacao.notes}
          daAgenda={daAgenda}
          temAgenda={temAgenda}
        />
      ) : (
      <section className="glass-strong mb-5 animate-fade-in rounded-2xl p-5 shadow-sm">
        <div className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2 lg:grid-cols-3">
          {operacao.cliente_nome && (
            <p className="flex items-center gap-1.5 text-foreground">
              <UserCircle2 className="h-4 w-4 text-muted-foreground" />
              <Link
                to={`/cadastros/clientes/${operacao.cliente_id}`}
                className="truncate hover:text-primary hover:underline"
                title="Abrir a ficha do cliente"
              >
                {operacao.cliente_nome}
              </Link>
            </p>
          )}
          {operacao.titulo_negocio && <p className="text-muted-foreground">{operacao.titulo_negocio}</p>}
          {operacao.convidados != null && (
            <p className="flex items-center gap-1.5 text-foreground">
              <Users className="h-4 w-4 text-muted-foreground" /> {operacao.convidados} convidados
            </p>
          )}
          {operacao.valor_proposta != null && (
            <p className="font-semibold text-foreground">{brl.format(Number(operacao.valor_proposta))}</p>
          )}
          {operacao.local_evento && (
            <p className="flex items-center gap-1.5 text-foreground">
              <MapPin className="h-4 w-4 text-muted-foreground" /> {operacao.local_evento}
            </p>
          )}
          {operacao.responsible && <p className="text-foreground">Responsável: {operacao.responsible}</p>}
        </div>
        {operacao.notes && (
          <p className="mt-3 whitespace-pre-line rounded-lg bg-muted/50 p-3 text-[13px] text-muted-foreground">
            {operacao.notes}
          </p>
        )}
      </section>
      )}

      {/* Como está o dinheiro deste evento. Some para quem não tem Financeiro.
          A degustação não tem dinheiro nenhum: nem a faixa aparece. */}
      {!ehDegustacao && (
        <FinanceiroDaOperacao operacaoId={operacao.id} eventDate={operacao.event_date} tipoKey={operacao.tipo_key} />
      )}

      {/* Pedido da dona, 16/10/2026: "na aba de operações pode colocar o
          orçamento também". Os orçamentos do negócio (ou do cliente) deste
          evento e o atalho para um novo já ligado a ele. Some para quem não
          tem Produtos e preços; a degustação não tem venda, então não tem. */}
      {!ehDegustacao && (
        <OrcamentosDaOperacao
          leadId={operacao.lead_id}
          clienteId={operacao.cliente_id}
          convidados={operacao.convidados}
          data={operacao.event_date}
          nome={operacao.name}
          podeCriar={isAdmin || !isMember || canEdit}
        />
      )}

      {/* Barra do checklist */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-bold text-foreground">Checklist da operação</h2>
        {podeAdicionar && (
          <div className="flex flex-wrap items-center gap-1.5">
            {/* No celular os botões ficam só com o ícone — o title diz o resto. */}
            {/* Na degustação o botão some. Ele lê o padrão de Editar ações de
                eventos (operacao_templates), que as degustações não têm: o
                checklist delas é o pacote do Calendário, copiado pelo banco
                quando a operação nasce, com Função e Quando. Ler o pacote daqui
                repetiria essa cópia na tela, e não há o que repor: o buffet
                não apaga ação do pacote, só esconde.
                Só para quem ordena a etapa (podeOrdenar): cada ação padrão
                entra na etapa dela pelo prazo, e abrir a vaga muda o número
                de ações de outras pessoas. O editor não tem esse UPDATE nem o
                INSERT: clicava e recebia o aviso de sem permissão. */}
            {!ehDegustacao && podeOrdenar && (
              <Button variant="outline" onClick={aplicarPadrao} disabled={aplicando} title="Aplicar ações padrão">
                <Layers className="h-4 w-4" />
                <span className="hidden sm:inline">{aplicando ? 'Aplicando…' : 'Aplicar ações padrão'}</span>
              </Button>
            )}
            {isAdmin && (
              <Button variant="outline" onClick={() => setColunasAbertas(true)} title="Colunas personalizadas">
                <Columns3 className="h-4 w-4" />
                <span className="hidden sm:inline">Colunas</span>
              </Button>
            )}
            <Button onClick={() => setNovoBlocoAberto(true)} disabled={membership.loading} title="Novo bloco">
              <Plus className="h-4 w-4" />
              <span className="hidden sm:inline">Novo</span>
            </Button>
          </div>
        )}
      </div>

      {blocos.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">
          {ehDegustacao
            ? 'Esta degustação está sem ações. O checklist dela vem do pacote em Ações padrão do Calendário.'
            : 'Este tipo de evento ainda não tem ações padrão.'}
          {podeAdicionar && !ehDegustacao ? ' Crie um bloco por aqui ou peça ao admin para montar o padrão do tipo.' : ''}
        </div>
      ) : (
        <>
          {/* Desktop: uma tabela por bloco */}
          <div className="hidden md:block">
            {blocos.map(([bloco, lista]) => (
              <div key={bloco} className="glass mb-4 overflow-hidden rounded-2xl">
                {cabecalhoDoBloco(bloco, lista)}
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-border text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                      {colunasDoBloco(bloco).map((c, _i, colunas) => (
                        <ThArrastavel
                          key={c.id}
                          id={c.id}
                          arrastar={arrastarColuna}
                          onOrdenar={podeOrdenar ? () => ordenarEtapaPor(bloco, c, colunas) : undefined}
                          ordenacao={setaDaColuna(bloco, c.id, colunas)}
                          className={`px-4 py-2.5 ${c.chave === 'dias' ? 'text-center' : 'text-left'} ${larguraDaColuna(c)}`}
                          // Lixeira: só o admin, só nas colunas que ele criou.
                          onExcluir={isAdmin && !c.sistema ? () => setColunaAExcluir(c) : undefined}
                        >
                          {c.label}
                        </ThArrastavel>
                      ))}
                      <th className="w-20 px-4 py-2.5" />
                    </tr>
                  </thead>
                  <tbody>
                    {lista.map((a) => (
                      <tr key={a.id} className={`border-b border-border/60 last:border-0 ${rowClass(a.status, atrasada(a) && !a.hidden)}`}>
                        {colunasDoBloco(bloco).map((c) => (
                          <td key={c.id} className={`px-4 py-2 ${c.chave === 'dias' ? 'text-center' : ''}`}>
                            {celulaDaColuna(a, c)}
                          </td>
                        ))}
                        <td className="px-4 py-2">{acoesDaLinha(a)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ))}
          </div>

          {/* Celular: cartões empilhados */}
          <div className="space-y-4 md:hidden">
            {blocos.map(([bloco, lista]) => (
              <div key={bloco} className="glass overflow-hidden rounded-2xl">
                {cabecalhoDoBloco(bloco, lista)}
                <div className="divide-y divide-border/60">
                  {lista.map((a) => (
                    <div key={a.id} className={`p-4 ${rowClass(a.status, atrasada(a) && !a.hidden)}`}>
                      {/* Rótulo e controles na mesma linha; o campo vem inteiro
                          embaixo — mesma anatomia do cartão das campanhas. */}
                      <div className="mb-1 flex items-center justify-between gap-2">
                        <span className="whitespace-nowrap text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">O que fazer</span>
                        {acoesDaLinha(a)}
                      </div>
                      {campoTexto(a)}

                      {/* Mesma ordem do desktop: reordenar no cabeçalho vale
                          aqui também. "O que fazer" já apareceu acima. */}
                      <div className="mt-3 grid grid-cols-2 gap-x-4 gap-y-3">
                        {colunasDoBloco(bloco)
                          .filter((c) => c.chave !== 'what_to_do')
                          .map((c) => (
                            <div key={c.id} className="min-w-0">
                              <span className="block truncate text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">{c.label}</span>
                              <div className="mt-1">{celulaDaColuna(a, c)}</div>
                            </div>
                          ))}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </>
      )}

      <ColunasPersonalizadasDialog
        aberto={colunasAbertas}
        onFechar={() => setColunasAbertas(false)}
        escopoPadrao="operacao"
        // Só as colunas que valem nesta operação, pelo mesmo critério das
        // tabelas (contextoDasColunas): não as dos outros tipos e pacotes.
        noEvento={{ escopo: 'operacao', nome: operacao.name, contexto: contextoDasColunas }}
      />

      {!ehDegustacao && (
        <OperacaoFormDialog
          open={editarOperacao}
          onOpenChange={setEditarOperacao}
          operacao={operacao}
        />
      )}

      <PrazoDaNovaAcao
        bloco={novaAcaoNoBloco}
        prazoSugerido={novaAcaoNoBloco === null ? null : prazoDaUltima(novaAcaoNoBloco)}
        onFechar={() => setNovaAcaoNoBloco(null)}
        onAdicionar={adicionarAcao}
      />
      <InputDialog
        open={novoBlocoAberto}
        onOpenChange={setNovoBlocoAberto}
        title="Novo bloco"
        placeholder='Ex.: "Comercial", "Pré-produção", "Dia do evento"'
        onConfirm={salvarNovoBloco}
      />
      <InputDialog
        open={!!renomearBloco}
        onOpenChange={(o) => { if (!o) setRenomearBloco(null); }}
        title="Renomear bloco"
        defaultValue={renomearBloco ?? ''}
        onConfirm={aplicarRenomearBloco}
      />

      <ExcluirColunaDialog coluna={colunaAExcluir} onFechar={() => setColunaAExcluir(null)} />
      <ConfirmDialog
        open={!!excluirAcao}
        onOpenChange={(o) => { if (!o) setExcluirAcao(null); }}
        title="Excluir ação"
        description={`"${excluirAcao?.what_to_do || 'Ação sem descrição'}" será removida do checklist.`}
        confirmLabel="Excluir"
        onConfirm={confirmarExcluirAcao}
      />
      <ConfirmDialog
        open={!!excluirBloco}
        onOpenChange={(o) => { if (!o) setExcluirBloco(null); }}
        title="Excluir bloco"
        description={`O bloco "${excluirBloco ?? ''}" e todas as ações dele saem desta operação.`}
        confirmLabel="Excluir"
        onConfirm={confirmarExcluirBloco}
      />
    </div>
  );
}

/**
 * O prazo da ação nova, perguntado ANTES de criar.
 *
 * É do prazo que sai o lugar da ação na etapa (lugarDaAcaoNova), e nesta
 * tela mudar o prazo depois não move a linha. Criar primeiro e acertar o
 * prazo na linha, como era, punha a nova sempre no fim (ela herdava o prazo
 * da última, que é a que vence depois): o buffet trocava o prazo, nada se
 * movia e a etapa saía da ordem de entrega.
 *
 * O campo vem com o prazo da última ação da etapa e pode ficar vazio: sem
 * prazo, a ação vai para o fim. A etapa que não está toda em ordem de entrega
 * recebe a nova pelo prazo do mesmo jeito. A única exceção é a etapa ordenada
 * de propósito (no cabeçalho ou no "Ordenar" do celular) por outra coluna ou
 * pela entrega ao contrário: aí a nova vai para o fim. Nesta tela não há
 * arrastar nem diálogo de ordem, então essa é a única forma de escolher uma
 * ordem.
 */
function PrazoDaNovaAcao({
  bloco, prazoSugerido, onFechar, onAdicionar,
}: {
  /** A etapa que recebe a ação. Nula = diálogo fechado. */
  bloco: string | null;
  prazoSugerido: number | null;
  onFechar: () => void;
  onAdicionar: (bloco: string, dias: number | null) => Promise<unknown>;
}) {
  const [dias, setDias] = useState('');
  const [salvando, setSalvando] = useState(false);
  const aberto = bloco !== null;

  useEffect(() => {
    if (!aberto) return;
    setDias(prazoSugerido === null ? '' : String(prazoSugerido));
    setSalvando(false);
    // Só na abertura: enquanto está aberto, quem manda no campo é quem digita.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aberto, bloco]);

  const adicionar = async () => {
    if (bloco === null || salvando) return;
    const n = dias.trim() === '' ? null : parseInt(dias, 10);
    setSalvando(true);
    try {
      // Quem cria já avisa o erro (toast) e relê a lista: aqui só se fecha.
      await onAdicionar(bloco, n !== null && Number.isFinite(n) ? n : null);
      onFechar();
    } finally {
      setSalvando(false);
    }
  };

  return (
    <Dialog open={aberto} onOpenChange={(o) => { if (!o) onFechar(); }}>
      <DialogContent className="glass-strong sm:max-w-sm">
        <DialogHeader>
          <TituloComDica
            dica={`A ação entra na etapa “${bloco ?? ''}” no lugar do prazo (o que vence antes fica em cima), mesmo que a etapa não esteja toda em ordem de entrega. Ela vai para o fim se o campo ficar vazio ou se a etapa foi ordenada (no cabeçalho da tabela ou no botão Ordenar) por outra coluna ou pela entrega ao contrário. Número negativo é depois do evento. Depois de criada, mudar o prazo ou a data na linha não a tira do lugar.`}
          >
            Nova ação
          </TituloComDica>
        </DialogHeader>
        <label className="flex flex-col gap-1">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
            Dias antes do evento
          </span>
          <input
            autoFocus
            type="number"
            value={dias}
            onChange={(e) => setDias(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') adicionar(); }}
            placeholder="Sem prazo"
            className="glass-input w-full rounded-lg px-3 py-2 text-sm font-medium text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/30 [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
          />
        </label>
        <DialogFooter className="flex-row gap-2 sm:justify-end">
          <Button variant="outline" className="flex-1 sm:flex-none" onClick={onFechar}>Cancelar</Button>
          <Button className="flex-1 sm:flex-none" disabled={salvando} onClick={adicionar}>
            {salvando ? 'Adicionando…' : 'Adicionar'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/**
 * A ficha da operação de DEGUSTAÇÃO: tipo, dia e hora, local, responsável,
 * vagas e os clientes. Nada de valor, convidados ou negócio: ela não tem.
 *
 * Tudo aqui se lê da degustação (`daAgenda`), que é quem manda: a operação só
 * guarda a data e o local que o banco copiou. Sem a degustação (quem não tem o
 * CRM recebe vazio do RLS), a ficha fica com o que a operação sabe, sem a
 * lista de clientes e sem o link para uma agenda que a pessoa não abre.
 */
function FichaDaDegustacao({
  tipoLabel, eventDate, local, responsavel, notas, daAgenda, temAgenda,
}: {
  tipoLabel: string;
  /** Data da operação (AAAA-MM-DD): vale enquanto a degustação não chega. */
  eventDate: string;
  local: string;
  responsavel: string;
  notas: string;
  daAgenda: DegustacaoDaOperacao | null;
  /** A pessoa abre a Agenda comercial (funcionalidade `crm`)? */
  temAgenda: boolean;
}) {
  const dg = daAgenda?.degustacao ?? null;
  const dia = dg ? partesDeBrasilia(dg.inicio).data : eventDate;
  const clientes = daAgenda ? clientesEmOrdem(daAgenda.clientes) : [];
  const statusDe = (s: Compromisso['status']) => STATUS_COMPROMISSO.find((x) => x.value === s);

  return (
    <section className="glass-strong mb-5 animate-fade-in rounded-2xl p-5 shadow-sm" aria-label="Ficha da degustação">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-1.5 text-sm font-bold text-foreground">
          {tipoLabel}
          <InfoDica rotulo="Onde mudar esta degustação">
            Dia, hora e clientes se mudam na Agenda comercial. A operação acompanha sozinha: remarcar leva a data
            e os prazos do checklist. Cancelar a degustação apaga esta operação.
          </InfoDica>
        </h2>
        {temAgenda && (
          // Abre a Semana no dia da degustação (a agenda lê o `?dia=`).
          <Link
            to={`/comercial/agenda?dia=${dia}`}
            className="inline-flex items-center gap-1 text-[12.5px] font-semibold text-primary hover:underline"
          >
            <CalendarDays className="h-3.5 w-3.5" /> Ver na agenda
          </Link>
        )}
      </div>

      <div className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2 lg:grid-cols-3">
        <p className="flex items-center gap-1.5 text-foreground">
          <CalendarClock className="h-4 w-4 shrink-0 text-muted-foreground" />
          {diaComSemana(dia)}{dg && ` · ${horaDaDegustacao(dg, true)}`}
        </p>
        {local && (
          <p className="flex items-center gap-1.5 text-foreground">
            <MapPin className="h-4 w-4 shrink-0 text-muted-foreground" /> {local}
          </p>
        )}
        {responsavel && <p className="text-foreground">Responsável: {responsavel}</p>}
        {dg && (
          <p className="flex items-center gap-1.5 text-foreground">
            <Users className="h-4 w-4 shrink-0 text-muted-foreground" /> {vagasFaladas(dg)}
          </p>
        )}
      </div>

      {daAgenda && (
        <div className="mt-4">
          <h3 className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Clientes</h3>
          {clientes.length === 0 ? (
            <p className="text-[13px] text-muted-foreground">Nenhum cliente nesta degustação ainda.</p>
          ) : (
            <ul className="divide-y divide-border/60 rounded-lg border border-border">
              {clientes.map((c) => {
                const st = statusDe(c.status);
                const nome = comQuem(c) || 'Sem nome';
                // O título do negócio só quando diz algo além do nome.
                const negocio = c.lead?.titulo && c.lead.titulo !== nome ? c.lead.titulo : '';
                return (
                  <li
                    key={c.id}
                    className={`flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2 text-[13px] ${
                      c.status === 'cancelado' ? 'opacity-60' : ''
                    }`}
                  >
                    <span className="min-w-0 flex-1">
                      {temAgenda && c.cliente_id ? (
                        <Link
                          to={`/cadastros/clientes/${c.cliente_id}`}
                          className="block truncate font-semibold text-foreground hover:text-primary hover:underline"
                          title="Abrir a ficha do cliente"
                        >
                          {nome}
                        </Link>
                      ) : (
                        <span className="block truncate font-semibold text-foreground">{nome}</span>
                      )}
                      {negocio && <span className="block truncate text-[11.5px] text-muted-foreground">{negocio}</span>}
                    </span>
                    {st && (
                      <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold ${st.cor}`}>
                        {st.label}
                      </span>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}

      {notas && (
        <p className="mt-3 whitespace-pre-line rounded-lg bg-muted/50 p-3 text-[13px] text-muted-foreground">
          {notas}
        </p>
      )}
    </section>
  );
}

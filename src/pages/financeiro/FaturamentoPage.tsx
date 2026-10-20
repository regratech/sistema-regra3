// Faturamento — o que a empresa vendeu e o dinheiro que entra por isso.
//
// A tela tem DUAS leituras do mesmo dado, e a troca entre elas é o botão do
// canto:
//
//   "Faturamentos" — por evento/venda (competência). Responde "quanto vendi".
//   "Recebimentos" — por parcela, na ordem do vencimento (caixa). Responde
//                    "o que entra esta semana e o que está atrasado".
//
// O buffet precisa das duas: o mês pode ter faturado alto e não ter caixa,
// porque o dinheiro do casamento de junho entra em quatro parcelas até outubro.
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { format, parseISO } from 'date-fns';
import { toast } from 'sonner';
import {
  AlertTriangle, ArrowDownToLine, ArrowUpRight, Banknote, CalendarClock, CalendarRange,
  ChevronRight,
  ChevronsDownUp, ChevronsUpDown, CircleDollarSign, Coins, Eraser, Layers, Pencil, Plus,
  Search, Trash2, TrendingUp,
  Undo2, X,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { useSetHeaderActions } from '@/contexts/HeaderActionsContext';
import {
  useAcoesDoBuffet, useFinanceiroEscopo, useOperacoesDoBuffet, useReceitas,
} from '@/hooks/use-financeiro';
import {
  excluirReceita, excluirRecebimento, limparRecebimentos, registrarRecebimento,
} from '@/lib/financeiro-store';
import {
  FORMAS_PAGAMENTO, STATUS_PARCELA, brl, faltaDaParcela, hojeIso, quitada,
  recebidoDaParcela, recebidoDaReceita, rotuloForma, statusDaParcela, totalDaReceita,
  ultimoRecebimento, type Parcela, type Receita, type StatusParcela,
} from '@/lib/financeiro';
import { combinaAlgum } from '@/lib/texto';
import { operacoesAFaturar, type Operacao } from '@/lib/operacoes-store';
import BarraFixa from '@/components/BarraFixa';
import AdminUserPicker from '@/components/AdminUserPicker';
import CampoBusca from '@/components/CampoBusca';
import FiltroDropdown from '@/components/FiltroDropdown';
import ConfirmDialog from '@/components/ConfirmDialog';
import CampoData from '@/components/CampoData';
import CampoDinheiro from '@/components/CampoDinheiro';
import Selecao from '@/components/Selecao';
import {
  Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Campo, Vazio } from '@/components/crm/Campos';
import CartaoIndicador from '@/components/financeiro/CartaoIndicador';
import ReceitaFormDialog, { type ReceitaInicial } from '@/components/financeiro/ReceitaFormDialog';
import AFaturarDialog from '@/components/financeiro/AFaturarDialog';
import VisaoMensalFaturamento from '@/components/financeiro/VisaoMensalFaturamento';
import { estadoDoBuffet } from '@/components/financeiro/EstadoDoBuffet';
import OrdenarColuna from '@/components/financeiro/OrdenarColuna';
import { BotaoOrdemPadrao, compararPor, type Ordem } from '@/components/ThOrd';
import OrdenarPorMenu from '@/components/OrdenarPorMenu';
import { useEstadoPersistente } from '@/hooks/use-estado-persistente';
import { useOrdemTabela } from '@/hooks/use-ordem-tabela';

type Visao = 'faturamentos' | 'recebimentos' | 'meses';

/*
  A ORDEM DA TABELA DE FATURAMENTOS (06/10/2026, "fin.faturamentos").

  De partida, a de sempre: o próximo vencimento em aberto, que é a resposta a
  "o que eu preciso cobrar primeiro" (ver `compararPorVencimento`). Ela não tem
  coluna na tabela, então mora no menu "Ordenar" junto das outras: sem ele, o
  primeiro clique num cabeçalho a fazia sumir de vez para quem não tem como
  voltar (o admin, que grava o padrão).
*/
type ColunaFaturamentos = 'vencimento' | 'descricao' | 'data' | 'total' | 'recebido';
const ORDEM_DOS_FATURAMENTOS: Ordem<ColunaFaturamentos> = { campo: 'vencimento', asc: true };
const COLUNAS_DOS_FATURAMENTOS: Array<{ id: ColunaFaturamentos; label: string }> = [
  { id: 'vencimento', label: 'Próximo vencimento' },
  { id: 'descricao', label: 'Faturamento' },
  { id: 'data', label: 'Data' },
  { id: 'total', label: 'Total' },
  { id: 'recebido', label: 'Recebido' },
];
const CAMPOS_DOS_FATURAMENTOS = COLUNAS_DOS_FATURAMENTOS.map((c) => c.id);
const VALOR_DA_RECEITA: Record<Exclude<ColunaFaturamentos, 'vencimento'>, (r: Receita) => string | number | null> = {
  descricao: (r) => r.descricao,
  data: (r) => r.data_evento,
  total: (r) => totalDaReceita(r),
  recebido: (r) => recebidoDaReceita(r),
};

/**
 * O vencimento mais próximo que ainda tem dinheiro para entrar.
 *
 * `null` quando não falta nada — é o que joga o faturamento quitado para o fim
 * da lista. Olha o que FALTA em cada parcela (e não a data de baixa), então uma
 * parcela recebida pela metade continua puxando a linha para cima pelo dia em
 * que venceu.
 */
const proximoVencimento = (r: Receita): string | null => {
  const abertas = (r.parcelas ?? []).filter((p) => faltaDaParcela(p) >= 0.005);
  if (abertas.length === 0) return null;
  return abertas.reduce((menor, p) => (p.vencimento < menor ? p.vencimento : menor), abertas[0].vencimento);
};

/**
 * A ordem pelo PRÓXIMO VENCIMENTO em aberto, não pela data do evento. Eram
 * coisas parecidas enquanto todo faturamento tinha uma parcela só; com
 * parcelamento elas se separam, e é o vencimento que manda ligar para o
 * cliente. O casamento de junho parcelado até outubro reaparece no topo toda
 * vez que uma parcela dele vence.
 *
 * Quem não deve mais nada vai para o fim nas DUAS direções, na ordem inversa
 * do evento (o mais recente primeiro): é histórico, e histórico se lê de trás
 * para a frente. É a mesma linha que aparece em cinza.
 */
const compararPorVencimento = (asc: boolean) => (a: Receita, b: Receita) => {
  const va = proximoVencimento(a);
  const vb = proximoVencimento(b);
  if (!va || !vb) {
    if (va === vb) return (b.data_evento ?? '').localeCompare(a.data_evento ?? '');
    return va ? -1 : 1;
  }
  return asc ? va.localeCompare(vb) : vb.localeCompare(va);
};

/**
 * Viaja junto com o link para a operação: é o que faz a seta de lá dizer
 * "Voltar para Faturamento" e trazer a pessoa de volta a esta tela, do jeito
 * que ela estava (busca, filtros e linhas abertas ficam no sessionStorage).
 */
const VOLTAR_PARA_FATURAMENTO = {
  voltar: { href: '/financeiro/faturamento', rotulo: 'Faturamento' },
};

export default function FaturamentoPage() {
  const escopo = useFinanceiroEscopo();
  const {
    isAdmin, empresaId, donoUserId, owners, adminUserId, setAdminUserId, podeEditar, esperando,
  } = escopo;
  const aviso = estadoDoBuffet(escopo);
  const qc = useQueryClient();
  const hoje = hojeIso();

  const { data: receitas = [], isLoading } = useReceitas(empresaId);
  const { data: operacoes = [] } = useOperacoesDoBuffet(donoUserId);
  const { data: acoes = [] } = useAcoesDoBuffet(donoUserId);

  const [visao, setVisao] = useEstadoPersistente<Visao>('fin.fat.visao', 'faturamentos');
  const [busca, setBusca] = useEstadoPersistente('fin.fat.busca', '');
  const [statusFiltro, setStatusFiltro] = useEstadoPersistente<string[]>('fin.fat.status', []);
  const { ordem, ordenar, personalizada, voltarAoPadrao } = useOrdemTabela<ColunaFaturamentos>(
    'fin.faturamentos', ORDEM_DOS_FATURAMENTOS, { validas: CAMPOS_DOS_FATURAMENTOS },
  );
  /** O menu "Ordenar" e o "Voltar à ordem padrão": moram na célula da busca. */
  const ordenarPorMenu = (
    <>
      <span className="-my-1.5 shrink-0">
        <OrdenarPorMenu
          colunas={COLUNAS_DOS_FATURAMENTOS}
          ordenacao={{ colunaId: ordem.campo, direcao: ordem.asc ? 'asc' : 'desc' }}
          onOrdenar={(c) => ordenar(c as ColunaFaturamentos)}
        />
      </span>
      <BotaoOrdemPadrao visivel={personalizada} onClick={voltarAoPadrao} />
    </>
  );
  const [form, setForm] = useState<'nova' | Receita | null>(null);
  const [inicial, setInicial] = useState<ReceitaInicial | null>(null);
  const [aFaturar, setAFaturar] = useState(false);
  const [excluir, setExcluir] = useState<Receita | null>(null);
  /** Parcela esperando a confirmação de data e forma. */
  const [baixando, setBaixando] = useState<Parcela | null>(null);
  const [abertas, setAbertas] = useEstadoPersistente<Record<string, boolean>>('fin.fat.abertas', {});
  /*
    Quais PARCELAS estão com o extrato aberto.

    Guardado na página, e não dentro da linha, porque a linha desmonta toda vez
    que o faturamento acima dela recolhe — e quem abriu três extratos para
    comparar não quer reabrir os três ao voltar de outra aba.
  */
  const [extratos, setExtratos] = useEstadoPersistente<Record<string, boolean>>('fin.fat.extratos', {});
  const alternarExtrato = (id: string) => setExtratos((m) => ({ ...m, [id]: !(m[id] ?? false) }));

  const abrirNova = () => { setInicial(null); setForm('nova'); };

  /**
   * Selo do botão "A faturar": quantos eventos fechados ainda não viraram
   * faturamento. TODOS contam, inclusive os que ainda vão acontecer — o
   * financeiro corre em paralelo com a operação, e o sinal se cobra antes da
   * festa. Só a degustação fica de fora: é operação sem venda.
   *
   * É um NÚMERO, e é ele que entra nas dependências do cabeçalho. Depender das
   * listas seria um laço infinito: `data: x = []` cria um array novo a cada
   * render enquanto a consulta não resolve, o efeito reescreve as ações do
   * cabeçalho, o contexto re-renderiza a página, e recomeça.
   */
  const pendentes = useMemo(
    () => pendentesDeFaturar(operacoes, receitas),
    [operacoes, receitas],
  );

  useSetHeaderActions(
    podeEditar ? (
      <>
        <Button variant="outline" onClick={() => setAFaturar(true)} title="Eventos fechados que ainda não viraram faturamento">
          <Layers className="h-4 w-4" />
          <span className="hidden sm:inline">A faturar</span>
          {pendentes > 0 && (
            <span className="ml-1 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-bold text-primary-foreground">
              {pendentes}
            </span>
          )}
        </Button>
        <Button onClick={abrirNova} title="Lançar faturamento manual">
          <Plus className="h-4 w-4" />
          <span className="hidden sm:inline">Novo</span>
        </Button>
      </>
    ) : null,
    [podeEditar, pendentes],
  );

  const receitasVisiveis = useMemo(
    () => receitas
      .filter((r) => combinaAlgum([r.descricao, r.cliente_nome, r.observacoes], busca))
      .filter((r) => statusFiltro.length === 0
        || (r.parcelas ?? []).some((p) => statusFiltro.includes(statusDaParcela(p, hoje))))
      // A ordem é viva: uma baixa registrada move a linha na hora, como antes.
      .sort(ordem.campo === 'vencimento'
        ? compararPorVencimento(ordem.asc)
        : compararPor(VALOR_DA_RECEITA[ordem.campo], ordem.asc)),
    [receitas, busca, statusFiltro, hoje, ordem],
  );

  /*
    ABRIR/FECHAR TODOS os faturamentos da lista.

    Conferir "o que entrou este mês" é ler as parcelas, não os totais — e com
    vinte faturamentos na tela isso eram vinte cliques antes de a leitura
    começar. O botão olha só o que está VISÍVEL: com uma busca ou um filtro
    ligado, abrir todos abre o recorte, e não os cento e vinte da base.
  */
  const todosRecolhidos = receitasVisiveis.every((r) => !(abertas[r.id] ?? false));
  const alternarTodos = () => setAbertas(() => {
    if (!todosRecolhidos) return {};
    const mapa: Record<string, boolean> = {};
    receitasVisiveis.forEach((r) => { mapa[r.id] = true; });
    return mapa;
  });

  /** Parcelas soltas, com o faturamento de origem junto — a visão de caixa. */
  const parcelasVisiveis = useMemo(() => {
    const linhas: { p: Parcela; r: Receita; status: StatusParcela }[] = [];
    receitas.forEach((r) => {
      if (!combinaAlgum([r.descricao, r.cliente_nome, r.observacoes], busca)) return;
      (r.parcelas ?? []).forEach((p) => {
        const status = statusDaParcela(p, hoje);
        if (statusFiltro.length > 0 && !statusFiltro.includes(status)) return;
        linhas.push({ p, r, status });
      });
    });
    return linhas.sort((a, b) => a.p.vencimento.localeCompare(b.p.vencimento));
  }, [receitas, busca, statusFiltro, hoje]);

  /*
    ── Totais do período (sempre pela parcela: é onde o dinheiro está) ─────

    Os quatro números fecham: recebido + a receber + atrasado = o que foi
    faturado. Para isso a parcela é DIVIDIDA, e não classificada inteira num
    dos baldes: a de R$ 9.150 que recebeu R$ 500 põe 500 em "recebido" e os
    8.650 restantes em "atrasado".

    Antes, com a baixa sendo tudo-ou-nada, jogar a parcela inteira num balde
    dava no mesmo. Com recebimento em pedaços, não: o dinheiro que entrou de
    verdade sumia do "recebido" até a parcela fechar, e o painel mostrava menos
    caixa do que o buffet tinha.
  */
  const totais = useMemo(() => {
    let faturado = 0, recebido = 0, aReceber = 0, atrasado = 0;
    receitas.forEach((r) => {
      (r.parcelas ?? []).forEach((p) => {
        faturado += Number(p.valor || 0);
        recebido += recebidoDaParcela(p);
        const resta = faltaDaParcela(p);
        if (resta < 0.005) return;
        if (p.vencimento < hoje) atrasado += resta;
        else aReceber += resta;
      });
    });
    return { faturado, recebido, aReceber, atrasado };
  }, [receitas, hoje]);

  /*
    A BAIXA pinta a tela ANTES de o servidor responder.

    Antes ela esperava a gravação e só então invalidava `['fin']` inteiro — o
    que refaz custos, lançamentos e receitas de uma vez. O botão ficava meio
    segundo parecendo que não tinha registrado o clique, e em lista com vinte
    parcelas isso vira desconfiança: a pessoa clica de novo.

    Aqui o cache é remendado na hora e a gravação segue por trás. Deu erro,
    o estado anterior volta inteiro e o aviso explica — é o único caso em que
    a tela "desfaz sozinha", e ele é raro o bastante para valer a troca.
  */
  /**
   * Roda a gravação com a tela JÁ atualizada, e desfaz se o servidor recusar.
   *
   * `mexer` devolve como as parcelas ficam; é o mesmo remendo aplicado ao
   * cache e depois confirmado pelo banco.
   */
  const otimista = async (
    mexer: (parcelas: Parcela[]) => Parcela[],
    gravar: () => Promise<void>,
    aviso: string,
  ) => {
    const chave = ['fin', 'receitas', empresaId];
    const anterior = qc.getQueryData<Receita[]>(chave);

    qc.setQueryData<Receita[]>(chave, (velho) => (velho ?? []).map((r) => ({
      ...r, parcelas: mexer(r.parcelas ?? []),
    })));

    try {
      await gravar();
      // Em segundo plano: a lista já está certa na tela, e o que ainda depende
      // do servidor são os totais das outras telas do módulo.
      qc.invalidateQueries({ queryKey: ['fin'] });
      toast.success(aviso);
    } catch (e) {
      qc.setQueryData(chave, anterior);
      toast.error((e as Error).message || 'Não foi possível atualizar');
    }
  };

  /*
    A parcela FECHA quando a soma alcança o combinado.

    A mesma regra roda no gatilho do banco; aqui ela existe só para a tela não
    ficar meio segundo mostrando "falta R$ 0,00" numa parcela que já quitou. O
    centavo de folga é o do 3.333,33 × 3, que nunca fecha na conta exata.
  */
  const comHistorico = (p: Parcela, historico: Parcela['recebimentos']): Parcela => {
    const soma = (historico ?? []).reduce((t, r) => t + Number(r.valor || 0), 0);
    const fechou = soma > 0 && soma + 0.005 >= Number(p.valor || 0);
    const ultimo = [...(historico ?? [])].sort((a, b) => a.data.localeCompare(b.data)).pop();
    return {
      ...p,
      recebimentos: historico,
      recebido_em: fechou ? ultimo?.data ?? null : null,
      forma: fechou ? ultimo?.forma ?? null : null,
    };
  };

  const registrar = (p: Parcela, data: string, forma: Parcela['forma'], valor: number) => {
    // Id de mentira só para o React ter chave até a lista voltar do servidor.
    const novo = {
      id: `novo-${p.id}-${(p.recebimentos ?? []).length}`,
      empresa_id: p.empresa_id, parcela_id: p.id, data, valor, forma, observacoes: null,
    };
    return otimista(
      (parcelas) => parcelas.map((x) => (
        x.id === p.id ? comHistorico(x, [...(x.recebimentos ?? []), novo]) : x
      )),
      () => registrarRecebimento(empresaId!, p.id, { data, valor, forma }),
      'Recebimento registrado',
    );
  };

  const apagarEntrada = (p: Parcela, recebimentoId: string) => otimista(
    (parcelas) => parcelas.map((x) => (
      x.id === p.id
        ? comHistorico(x, (x.recebimentos ?? []).filter((r) => r.id !== recebimentoId))
        : x
    )),
    () => excluirRecebimento(recebimentoId),
    'Recebimento removido',
  );

  const limparTudo = (p: Parcela) => otimista(
    (parcelas) => parcelas.map((x) => (x.id === p.id ? comHistorico(x, []) : x)),
    () => limparRecebimentos(p.id),
    'Recebimentos desfeitos',
  );

  /*
    RECEBER abre o histórico; DESFAZER apaga tudo de uma vez.

    O botão gravava a baixa com a data de hoje, a forma em branco e o valor
    cheio. Três coisas que o sistema não tem como saber: o pix cai na sexta e
    alguém confere na segunda, o cliente manda metade agora e o resto na
    semana da festa, e o valor combinado às vezes não é o que entra. Cada uma
    dessas entrava em silêncio, e dois meses depois o caixa do mês estava
    errado sem ninguém saber onde.
  */
  const baixar = (p: Parcela, receber: boolean) => {
    if (receber) { setBaixando(p); return; }
    /*
      DESFAZER com mais de uma entrada pergunta QUAL.

      Com um recebimento só, "desfazer" é sem ambiguidade: apaga aquele. Com
      três, apagar os três porque a pessoa clicou uma vez é destruir dois
      lançamentos que ela não pediu para tirar — e o valor deles não está em
      lugar nenhum para refazer. Nesse caso o botão abre o extrato, onde cada
      linha tem a própria lixeira.
    */
    if ((p.recebimentos ?? []).length > 1) { setBaixando(p); return; }
    limparTudo(p);
  };

  const confirmarExclusao = async () => {
    if (!excluir) return;
    try {
      await excluirReceita(excluir.id);
      qc.invalidateQueries({ queryKey: ['fin'] });
      toast.success('Faturamento excluído');
    } catch (e) {
      toast.error((e as Error).message || 'Erro ao excluir');
    } finally {
      setExcluir(null);
    }
  };

  return (
    <div className="max-w-7xl px-4 pb-6 md:px-8">
      <BarraFixa>
        <div className="flex flex-wrap items-center gap-3">
          {isAdmin && (
            <div className="shrink-0">
              <AdminUserPicker owners={owners} value={adminUserId} onChange={setAdminUserId} />
            </div>
          )}
          {/*
            O filtro de situação recorta PARCELAS, e "mês a mês" não lista
            parcela nenhuma — é um total por mês. Deixá-lo na barra ali seria
            oferecer um controle que não move nada na tela.

            O rótulo é "Todos", e não "Todas as situações": o texto comprido não
            cabia no botão (virava "Todas as situaç…") e ainda repetia a palavra
            que o ícone ao lado e a própria lista já dizem.
          */}
          {visao !== 'meses' && (
            <FiltroDropdown
              opcoes={STATUS_PARCELA.map((s) => ({ value: s.value, label: s.label }))}
              valores={statusFiltro}
              onChange={setStatusFiltro}
              rotuloTodos="Todos"
              multi
              compacto
              icone={Coins}
              className="sm:w-48"
              title="Filtrar pela situação das parcelas"
            />
          )}
          {/*
            A TROCA DE LEITURA encosta na direita, como em Custos Fixos.

            Ela não é um filtro: filtro recorta o que aparece, e esta escolhe
            de que ângulo o mesmo dado é lido. Colada nos dropdowns, virava o
            terceiro de uma fileira de controles parecidos — e mudava de lugar
            conforme o filtro ao lado sumia ou aparecia. No canto ela tem
            endereço fixo, o mesmo das duas telas do módulo.
          */}
          <div className="ml-auto flex shrink-0 items-center rounded-lg border border-border p-0.5">
            {([
              { v: 'faturamentos' as const, rotulo: 'Faturamentos', icone: TrendingUp },
              { v: 'recebimentos' as const, rotulo: 'Recebimentos', icone: Banknote },
              { v: 'meses' as const, rotulo: 'Mês a mês', icone: CalendarRange },
            ]).map(({ v, rotulo, icone: Icone }) => (
              <button
                key={v}
                type="button"
                onClick={() => setVisao(v)}
                title={
                  v === 'faturamentos' ? 'Por evento (competência)'
                    : v === 'recebimentos' ? 'Por parcela, na ordem do vencimento (caixa)'
                    : 'A linha do tempo: quanto foi vendido e quanto entrou em cada mês'
                }
                className={cn(
                  'flex h-9 items-center gap-1.5 rounded-md px-2.5 text-[13px] font-medium transition-colors',
                  visao === v ? 'bg-primary/12 text-primary' : 'text-muted-foreground hover:text-foreground',
                )}
              >
                <Icone className="h-4 w-4" />
                <span className="hidden lg:inline">{rotulo}</span>
              </button>
            ))}
          </div>
          {podeEditar && (
            <div className="ml-auto flex shrink-0 items-center gap-2 lg:hidden">
              {/* O MESMO selo do botão do cabeçalho largo: este é o botão que
                  aparece em tela estreita, e sem o número aqui a pendência
                  ficava invisível justamente no celular. */}
              <Button variant="outline" onClick={() => setAFaturar(true)} className="px-2.5 sm:px-4" title="Eventos a faturar">
                <Layers className="h-4 w-4" />
                <span className="hidden sm:inline">A faturar</span>
                {pendentes > 0 && (
                  <span className="ml-1 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-bold text-primary-foreground">
                    {pendentes}
                  </span>
                )}
              </Button>
              <Button onClick={abrirNova} className="px-2.5 sm:px-4" title="Lançar faturamento manual">
                <Plus className="h-4 w-4" />
                <span className="hidden sm:inline">Novo</span>
              </Button>
            </div>
          )}
        </div>
      </BarraFixa>

      {aviso ? aviso : isLoading || esperando ? (
        <div className="flex min-h-[40vh] items-center justify-center">
          <div className="h-7 w-7 animate-spin rounded-full border-4 border-primary border-t-transparent" />
        </div>
      ) : (
        <div className="space-y-4">
          <div className="grid gap-3 [grid-template-columns:repeat(auto-fit,minmax(170px,1fr))]">
            <CartaoIndicador
              icone={TrendingUp}
              rotulo="Faturado"
              valor={brl(totais.faturado)}
              detalhe="total faturado"
              dica="Soma das parcelas de todos os faturamentos deste buffet. É o quanto foi vendido, não necessariamente o que já entrou. Os três números ao lado fecham com ele: recebido + a receber + atrasado."
            />
            <CartaoIndicador
              icone={Banknote}
              rotulo="Recebido"
              valor={brl(totais.recebido)}
              tom={totais.recebido > 0 ? 'pago' : 'neutro'}
              detalhe="já entrou"
              dica="O dinheiro que efetivamente entrou, somando também as parcelas recebidas pela metade. Cada pagamento conta pelo que foi, não pelo que a parcela deveria ser."
            />
            <CartaoIndicador
              icone={CalendarClock}
              rotulo="A receber"
              valor={brl(totais.aReceber)}
              // Verde, âmbar e vermelho na mesma ordem em que o dinheiro anda:
              // entrou, falta entrar, venceu. É o mesmo semáforo dos selos da
              // aba "Mês a mês" — a cor precisa querer dizer a mesma coisa nas
              // duas telas.
              tom={totais.aReceber > 0 ? 'pendente' : 'neutro'}
              detalhe="ainda no prazo"
              dica="O que falta entrar das parcelas que ainda não venceram. Se a parcela recebeu uma parte, só o restante aparece aqui. O que já entrou está em «Recebido»."
            />
            <CartaoIndicador
              icone={AlertTriangle}
              rotulo="Atrasado"
              valor={brl(totais.atrasado)}
              tom={totais.atrasado > 0 ? 'ruim' : 'neutro'}
              detalhe="venceu e não entrou"
              dica="O que falta entrar das parcelas já vencidas, inclusive das que receberam só uma parte. Realizar evento de cliente inadimplente é prejuízo quase certo; é o alerta que o método pede que esteja sempre à vista."
            />
          </div>

          {receitas.length === 0 ? (
            <Vazio
              icone={CircleDollarSign}
              titulo="Nenhum faturamento lançado"
              descricao="Traga os eventos fechados do módulo Operações com um clique, ou lance à mão uma venda que não passou por lá."
              acao={podeEditar ? (
                <div className="flex flex-wrap justify-center gap-2">
                  <Button onClick={() => setAFaturar(true)}><Layers className="h-4 w-4" /> Eventos a faturar</Button>
                  <Button variant="outline" onClick={abrirNova}><Plus className="h-4 w-4" /> Lançar manual</Button>
                </div>
              ) : undefined}
            />
          ) : visao === 'meses' ? (
            <VisaoMensalFaturamento receitas={receitas} hoje={hoje} />
          ) : visao === 'faturamentos' ? (
            receitasVisiveis.length === 0 ? (
              <Vazio icone={CircleDollarSign} titulo="Nada encontrado" descricao="Nenhum faturamento bate com os filtros escolhidos." />
            ) : (
              /*
                UMA TABELA, com as mesmas células da folha e da linha do tempo:
                cabeçalho sólido, divisórias verticais e a linha que expande.

                Eram cartões empilhados — cada faturamento com a própria
                moldura, o próprio total flutuando à direita e a própria barra
                de progresso. Com trinta lançamentos a tela virava uma pilha de
                caixas em que nenhum número ficava na mesma coluna do de cima,
                e comparar dois faturamentos exigia procurar onde cada valor
                tinha caído.
              */
              <section className="glass overflow-hidden rounded-xl">
                {/*
                  No CELULAR o cabeçalho da tabela não existe (as colunas não
                  cabem), e com ele sumia também a busca, que mora na primeira
                  célula. Esta faixa é a versão de largura inteira das duas
                  únicas coisas do cabeçalho que valem no telefone: buscar e
                  abrir tudo.
                */}
                <div className="flex items-center gap-1 border-b border-border bg-muted md:hidden">
                  <BuscaNaTabela value={busca} onChange={setBusca} className="flex-1 px-3 py-2" />
                  {/* Sem cabeçalho no celular, o menu é quem ordena. */}
                  {ordenarPorMenu}
                  {receitasVisiveis.length > 0 && (
                    <button
                      type="button"
                      onClick={alternarTodos}
                      title={todosRecolhidos ? 'Abrir todos os faturamentos' : 'Fechar todos os faturamentos'}
                      className="mr-2 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-background hover:text-foreground"
                    >
                      {todosRecolhidos
                        ? <ChevronsUpDown className="h-4 w-4" />
                        : <ChevronsDownUp className="h-4 w-4" />}
                    </button>
                  )}
                </div>

                <header className="relative hidden border-b border-border bg-muted md:grid md:grid-cols-[minmax(0,1fr)_116px_136px_200px] md:items-stretch md:gap-0 md:pr-[104px]">
                  {/* A coluna do nome não tem rótulo para clicar (a busca é o
                      rótulo dela) e o próximo vencimento não tem coluna: os
                      dois ordenam pelo menu, que mora colado na busca. */}
                  <div className="flex min-w-0 items-center gap-1 pr-2">
                    <BuscaNaTabela value={busca} onChange={setBusca} className="min-w-0 flex-1 py-2 pl-4" />
                    {ordenarPorMenu}
                  </div>
                  <span className="whitespace-nowrap border-l border-border px-3 py-2 text-center">
                    <OrdenarColuna campo="data" ordem={ordem} onOrdenar={ordenar}>Data</OrdenarColuna>
                  </span>
                  <span className="whitespace-nowrap border-l border-border px-3 py-2 text-center">
                    <OrdenarColuna campo="total" ordem={ordem} onOrdenar={ordenar}>Total</OrdenarColuna>
                  </span>
                  <span className="whitespace-nowrap border-l border-border px-3 py-2 text-center">
                    <OrdenarColuna campo="recebido" ordem={ordem} onOrdenar={ordenar}>Recebido</OrdenarColuna>
                  </span>

                  {/* Em cima da faixa reservada às ações das linhas: é a única
                      largura livre do cabeçalho, e põe o "abrir todos" na mesma
                      coluna das setinhas que ele aciona. */}
                  {receitasVisiveis.length > 0 && (
                    <button
                      type="button"
                      onClick={alternarTodos}
                      title={todosRecolhidos ? 'Abrir todos os faturamentos' : 'Fechar todos os faturamentos'}
                      className="absolute right-2.5 top-1/2 inline-flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-background hover:text-foreground"
                    >
                      {todosRecolhidos
                        ? <ChevronsUpDown className="h-4 w-4" />
                        : <ChevronsDownUp className="h-4 w-4" />}
                    </button>
                  )}
                </header>

                <div className="divide-y divide-border/60 [&>*:nth-child(even)]:bg-muted/35">
                  {receitasVisiveis.map((r) => (
                    <LinhaReceita
                      key={r.id}
                      receita={r}
                      hoje={hoje}
                      aberta={abertas[r.id] ?? false}
                      onAlternar={() => setAbertas((m) => ({ ...m, [r.id]: !(m[r.id] ?? false) }))}
                      podeEditar={podeEditar}
                      onEditar={() => { setInicial(null); setForm(r); }}
                      onExcluir={() => setExcluir(r)}
                      onBaixar={baixar}
                      extratos={extratos}
                      onAlternarExtrato={alternarExtrato}
                      onApagarRecebimento={apagarEntrada}
                    />
                  ))}
                </div>
              </section>
            )
          ) : parcelasVisiveis.length === 0 ? (
            <Vazio icone={Banknote} titulo="Nada encontrado" descricao="Nenhuma parcela bate com os filtros escolhidos." />
          ) : (
            <div className="glass divide-y divide-border/50 overflow-hidden rounded-xl">
              {parcelasVisiveis.map(({ p, r, status }) => (
                <LinhaParcela
                  key={p.id}
                  parcela={p}
                  receita={r}
                  status={status}
                  podeEditar={podeEditar}
                  onBaixar={baixar}
                  onAbrir={() => { setInicial(null); setForm(r); }}
                  extratoAberto={extratos[p.id] ?? false}
                  onAlternarExtrato={() => alternarExtrato(p.id)}
                  onApagarRecebimento={(idRec) => apagarEntrada(p, idRec)}
                />
              ))}
            </div>
          )}
        </div>
      )}

      <ReceitaFormDialog
        open={!!form}
        onOpenChange={(o) => { if (!o) { setForm(null); setInicial(null); } }}
        receita={form === 'nova' ? null : form}
        inicial={inicial}
        empresaId={empresaId}
        podeEditar={podeEditar}
      />

      <AFaturarDialog
        open={aFaturar}
        onOpenChange={setAFaturar}
        operacoes={operacoes}
        acoes={acoes}
        receitas={receitas}
        onEscolher={(base) => { setInicial(base); setForm('nova'); }}
      />

      {/*
        A parcela do diálogo vem SEMPRE da lista, e não do estado: quando o
        recebimento é gravado, é a lista que muda — e o popup precisa mostrar o
        histórico novo sem fechar e abrir de novo.
      */}
      <BaixaDialog
        parcela={baixando && parcelaAtual(receitas, baixando.id)}
        hoje={hoje}
        onFechar={() => setBaixando(null)}
        onRegistrar={(data, forma, valor) => {
          if (baixando) registrar(baixando, data, forma, valor);
        }}
        onApagar={(recebimentoId) => { if (baixando) apagarEntrada(baixando, recebimentoId); }}
      />

      <ConfirmDialog
        open={!!excluir}
        onOpenChange={(o) => { if (!o) setExcluir(null); }}
        title="Excluir faturamento"
        description={`"${excluir?.descricao ?? ''}" e todas as parcelas dele serão excluídos. O evento em Operações não é afetado.`}
        confirmLabel="Excluir"
        onConfirm={confirmarExclusao}
      />
    </div>
  );
}

/**
 * Quantos eventos fechados ainda não viraram faturamento (selo do botão). A
 * regra é a da bandeja (operacoesAFaturar): as operações de degustação não
 * contam, porque não têm o que faturar.
 */
function pendentesDeFaturar(
  operacoes: Pick<Operacao, 'id' | 'tipo_key'>[],
  receitas: Receita[],
): number {
  return operacoesAFaturar(operacoes, receitas).length;
}

// ── Visão por faturamento ──────────────────────────────────────────────────

const CORES_STATUS: Record<StatusParcela, string> = {
  recebido: 'bg-success/15 text-success',
  // Parcial fica no ÂMBAR do sistema (o mesmo do "atenção"), e não no verde:
  // dinheiro pela metade não é dinheiro recebido, e pintar de verde faria a
  // lista parecer mais folgada do que é.
  parcial:  'bg-warning/15 text-warning',
  previsto: 'bg-muted text-muted-foreground',
  atrasado: 'bg-destructive/15 text-destructive',
};

function LinhaReceita({
  receita, hoje, aberta, onAlternar, podeEditar, onEditar, onExcluir, onBaixar,
  extratos, onAlternarExtrato, onApagarRecebimento,
}: {
  receita: Receita;
  hoje: string;
  aberta: boolean;
  onAlternar: () => void;
  podeEditar: boolean;
  onEditar: () => void;
  onExcluir: () => void;
  onBaixar: (p: Parcela, receber: boolean) => void;
  /** Quais parcelas estão com o extrato aberto (id → aberto). */
  extratos: Record<string, boolean>;
  onAlternarExtrato: (parcelaId: string) => void;
  onApagarRecebimento: (p: Parcela, recebimentoId: string) => void;
}) {
  const total = totalDaReceita(receita);
  const recebido = recebidoDaReceita(receita);
  const pct = total > 0 ? Math.round((recebido / total) * 100) : 0;
  const parcelas = receita.parcelas ?? [];
  const temAtraso = parcelas.some((p) => statusDaParcela(p, hoje) === 'atrasado');
  // `fechada`, e não `quitada`: o nome curto é o de uma função importada, e
  // um booleano com o mesmo nome aqui dentro vira armadilha na próxima edição.
  // A folga de meio centavo é a mesma de `quitada()`: parcelamento em três
  // fecha em 3.333,33 × 3 = 9.999,99, e sem ela o faturamento pago aparecia
  // eternamente devendo um centavo que ninguém cobra.
  const fechada = total > 0 && recebido + 0.005 >= total;

  const acao =
    'inline-flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground';

  return (
    <div>
      {/* `relative` só em volta da LINHA: no invólucro de fora ele abraçaria as
          parcelas abertas junto, e as ações (que se posicionam pelo meio da
          altura) iriam parar no meio delas. */}
      <div className="relative">
        <button
          type="button"
          onClick={onAlternar}
          title={aberta ? 'Recolher parcelas' : 'Ver parcelas'}
          className={cn(
            'grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 px-3 py-2 text-left transition-colors hover:!bg-primary/[0.15] sm:px-4',
            // A coluna do NOME é a elástica: dar mais largura ao "recebido"
            // tira dela, e é o certo — o nome do evento tolera corte ("Casamento
            // Rafael e Bruna…"), o valor não. Com 168px o "R$ 29.182,69 · 64%"
            // quebrava em duas linhas e cada faturamento ficava com o dobro da
            // altura, numa tabela que existe para ser varrida com o olho.
            'md:grid-cols-[minmax(0,1fr)_116px_136px_200px] md:items-stretch md:gap-0 md:px-0 md:py-0 md:pr-[104px]',
            // Atraso marca a linha pela BORDA, não por um anel em volta: dentro
            // de uma tabela o anel desenhava uma caixa onde não há caixa.
            temAtraso && 'border-l-[3px] border-destructive bg-destructive/[0.04]',
            /*
              QUITADO SAI DE CENA, em cinza.

              A lista existe para mostrar o que ainda falta receber; o que já
              entrou por inteiro não pede mais nada de ninguém e só disputa
              atenção com o que pede. Ele continua ali, legível e clicável —
              volta à cor cheia com o cursor em cima, para quem foi conferir.
            */
            fechada && 'opacity-55 hover:opacity-100',
          )}
        >
          <span className="flex min-w-0 items-center gap-1.5 md:py-2 md:pl-4 md:pr-3">
            <ChevronRight className={cn('h-4 w-4 shrink-0 text-muted-foreground transition-transform', aberta && 'rotate-90')} />
            <span className="min-w-0 truncate text-[13px] font-medium text-foreground">
              {receita.descricao}
            </span>
            {receita.origem === 'operacao' && (
              <span className="shrink-0 rounded-full bg-primary/10 px-1.5 py-0.5 text-[10px] font-semibold text-primary">
                do evento
              </span>
            )}
            {/* O cliente e o nº de parcelas acompanham o NOME, em qualquer
                largura: é a mesma frase ("casamento de fulano, em 4 vezes"), e
                partir isso em duas colunas obrigava a ir e voltar com o olho. */}
            <span className="min-w-0 truncate text-[11px] text-muted-foreground">
              {receita.cliente_nome ? `· ${receita.cliente_nome}` : ''}
              {` · ${parcelas.length}×`}
            </span>
          </span>

          {/* Só a DATA. O cliente e o número de parcelas moravam numa segunda
              linha aqui embaixo, em cinza claro e centralizados — e é o tipo de
              informação que se lê junto do NOME do evento, não da data dele.
              Foram para a primeira coluna, onde já estavam no celular. */}
          <span className="hidden text-[12.5px] tabular-nums text-muted-foreground md:flex md:items-center md:justify-center md:border-l md:border-border md:px-3 md:py-2">
            {receita.data_evento ? format(parseISO(receita.data_evento), 'dd/MM/yyyy') : ''}
          </span>

          <span className="text-right text-[13.5px] font-bold text-foreground md:flex md:items-center md:justify-end md:border-l md:border-border md:px-3 md:py-2">
            {brl(total)}
          </span>

          <span
            className={cn(
              'col-span-2 text-right text-[11.5px] md:col-span-1 md:flex md:items-center md:justify-end md:gap-2 md:border-l md:border-border md:px-3 md:py-2 md:text-[12px]',
              fechada ? 'text-emerald-600 dark:text-emerald-400' : 'text-muted-foreground',
            )}
          >
            {/* A barra de progresso encolheu para um traço ao lado do número:
                em faixa cheia embaixo da linha ela dobrava a altura de cada
                lançamento, e a informação que dá é a mesma do "72%". */}
            <span className="hidden h-1.5 w-10 shrink-0 overflow-hidden rounded-full bg-muted md:block">
              <span
                className={cn('block h-full rounded-full', fechada ? 'bg-emerald-500' : 'bg-primary')}
                style={{ width: `${Math.min(100, pct)}%` }}
              />
            </span>
            <span className="whitespace-nowrap tabular-nums">
              {brl(recebido)}{total > 0 ? ` · ${pct}%` : ''}
            </span>
          </span>
        </button>

        {/*
          As ações POR CIMA da linha, na faixa reservada pelo `pr`: a linha
          inteira é um botão (clicar em qualquer ponto abre as parcelas), e
          botão dentro de botão é HTML inválido.
        */}
        {podeEditar && (
          <span className="absolute right-1.5 top-1/2 hidden -translate-y-1/2 items-center md:flex">
            {receita.operacao_id && (
              <Link
                to={`/operacoes/${receita.operacao_id}`}
                state={VOLTAR_PARA_FATURAMENTO}
                className={acao}
                title="Abrir a operação de origem"
              >
                <ArrowUpRight className="h-3.5 w-3.5" />
              </Link>
            )}
            <button type="button" className={acao} title="Editar faturamento e parcelas" onClick={onEditar}>
              <Pencil className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              className={cn(acao, 'hover:bg-destructive/10 hover:text-destructive')}
              title="Excluir faturamento"
              onClick={onExcluir}
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </span>
        )}
      </div>

      {aberta && (
        <div className="divide-y divide-border/50 border-t border-border/70 bg-background/40">
          {/* No celular as ações vivem aqui: na linha não há largura para elas
              sem espremer o valor. */}
          {podeEditar && (
            <div className="flex items-center gap-1 px-3 py-1.5 md:hidden">
              {receita.operacao_id && (
                <Link
                  to={`/operacoes/${receita.operacao_id}`}
                  state={VOLTAR_PARA_FATURAMENTO}
                  className={acao}
                  title="Abrir a operação de origem"
                >
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </Link>
              )}
              <button type="button" className={acao} title="Editar faturamento e parcelas" onClick={onEditar}>
                <Pencil className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                className={cn(acao, 'hover:bg-destructive/10 hover:text-destructive')}
                title="Excluir faturamento"
                onClick={onExcluir}
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
          {parcelas.map((p) => (
            <LinhaParcela
              key={p.id}
              parcela={p}
              receita={receita}
              status={statusDaParcela(p, hoje)}
              podeEditar={podeEditar}
              onBaixar={onBaixar}
              extratoAberto={extratos[p.id] ?? false}
              onAlternarExtrato={() => onAlternarExtrato(p.id)}
              onApagarRecebimento={(idRec) => onApagarRecebimento(p, idRec)}
              compacta
            />
          ))}
        </div>
      )}
    </div>
  );
}

/**
 * A busca da tabela — no lugar do rótulo da primeira coluna.
 *
 * Ela morava na barra de cima, longe da lista que recorta, e a coluna gastava
 * uma célula inteira para repetir a palavra "faturamento", que é o assunto da
 * tela. O campo diz as duas coisas: o que a coluna é e o que dá para fazer com
 * ela. Componente porque o cabeçalho do desktop e a faixa do celular são dois
 * lugares, e uma busca que se comporta diferente em cada um é uma busca a mais
 * para aprender.
 */
function BuscaNaTabela({
  value, onChange, className,
}: {
  value: string;
  onChange: (v: string) => void;
  className?: string;
}) {
  return (
    <label className={cn('flex min-w-0 items-center gap-2', className)}>
      <Search className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
      <input
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder="Buscar faturamento…"
        className={cn(
          'w-full min-w-0 border-0 bg-transparent p-0 text-[12px] text-foreground',
          'placeholder:text-[11px] placeholder:uppercase placeholder:tracking-wide placeholder:text-muted-foreground',
          'focus:outline-none [&::-webkit-search-cancel-button]:appearance-none',
        )}
      />
      {value && (
        <button
          type="button"
          aria-label="Limpar busca"
          title="Limpar busca"
          onClick={() => onChange('')}
          className="shrink-0 rounded p-0.5 text-muted-foreground transition-colors hover:bg-background hover:text-foreground"
        >
          <X className="h-3 w-3" />
        </button>
      )}
    </label>
  );
}

/** A mesma parcela, mas na versão que a lista acabou de receber do servidor. */
const parcelaAtual = (receitas: Receita[], id: string): Parcela | null => {
  for (const r of receitas) {
    const achada = (r.parcelas ?? []).find((p) => p.id === id);
    if (achada) return achada;
  }
  return null;
};

/**
 * O extrato de UMA parcela: o que entrou, linha a linha, e o que falta.
 *
 * O mesmo bloco serve ao popup e à linha da lista quando ela expande. São dois
 * lugares que respondem à mesma pergunta ("de onde veio esse valor?"), e vê-la
 * respondida de dois jeitos diferentes é o que faz alguém desconfiar do
 * número.
 */
function ExtratoDaParcela({
  parcela, onApagar,
}: {
  parcela: Parcela;
  /** Ausente = só leitura (quem não pode editar). */
  onApagar?: (recebimentoId: string) => void;
}) {
  const combinado = Number(parcela.valor || 0);
  const entrou = recebidoDaParcela(parcela);
  const falta = faltaDaParcela(parcela);
  const fechada = quitada(parcela);
  const historico = [...(parcela.recebimentos ?? [])].sort((a, b) => a.data.localeCompare(b.data));

  return (
    <div className="overflow-hidden rounded-lg border border-border bg-background/50">
      {historico.length === 0 ? (
        <p className="px-3 py-3 text-center text-[12px] text-muted-foreground">
          Nada recebido ainda nesta parcela.
        </p>
      ) : (
        <ul className="divide-y divide-border/60">
          {historico.map((r, i) => (
            <li key={r.id} className="flex items-center gap-2 px-3 py-1.5 text-[12.5px]">
              <span className="w-5 shrink-0 text-[11px] font-semibold text-muted-foreground">
                {i + 1}
              </span>
              {/* Data e forma na MESMA célula elástica: em coluna separada a
                  forma virava a primeira a ser espremida a zero no celular
                  estreito, e some justamente a informação que distingue duas
                  entradas do mesmo dia. */}
              <span className="min-w-0 flex-1 truncate">
                <span className="tabular-nums text-foreground">
                  {format(parseISO(r.data), 'dd/MM/yyyy')}
                </span>
                {r.forma && (
                  <span className="text-muted-foreground"> · {rotuloForma(r.forma)}</span>
                )}
              </span>
              <span className="shrink-0 font-semibold tabular-nums text-foreground">
                {brl(Number(r.valor))}
              </span>
              {onApagar && (
                <button
                  type="button"
                  onClick={() => onApagar(r.id)}
                  title="Remover este recebimento"
                  className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive"
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}

      {/* O rodapé é a resposta que a pessoa veio buscar: falta quanto? */}
      <div className="flex flex-wrap items-center justify-between gap-x-3 border-t border-border bg-muted/60 px-3 py-2 text-[12.5px]">
        <span className="text-muted-foreground">
          Recebido <strong className="font-semibold text-foreground tabular-nums">{brl(entrou)}</strong>
          {' '}de {brl(combinado)}
        </span>
        {/* VERDE de verdade, e não o `--success` do sistema: aquele é dourado
            (a cor de "concluído" do app) e, ao lado do vermelho do que falta,
            passava por mais um aviso em vez de por uma boa notícia. */}
        <span
          className={cn(
            'font-semibold tabular-nums',
            fechada ? 'text-emerald-600 dark:text-emerald-400' : 'text-destructive',
          )}
        >
          {fechada ? 'Pago' : `Falta ${brl(falta)}`}
        </span>
      </div>
    </div>
  );
}

// ── O popup do recebimento ────────────────────────────────────────────────
//
// A parcela raramente entra de uma vez só: o cliente manda R$ 2.000 no pix
// hoje, mais R$ 1.500 na semana da festa e o resto no dia. Por isso o popup
// não é um formulário de "dar baixa" — é o EXTRATO daquela parcela, com o que
// já entrou em cima e o que falta em destaque, e o registro de mais uma
// entrada embaixo.
//
// O valor nasce preenchido com o que falta, que é o caso comum (o cliente
// está quitando). A borracha esvazia o campo para quem vai digitar outro
// número, e a seta devolve o que falta depois de mexer. Qualquer outro valor é
// digitar por cima.

function BaixaDialog({
  parcela, hoje, onFechar, onRegistrar, onApagar,
}: {
  parcela: Parcela | null;
  hoje: string;
  onFechar: () => void;
  onRegistrar: (data: string, forma: Parcela['forma'], valor: number) => void;
  onApagar: (recebimentoId: string) => void;
}) {
  const [data, setData] = useState(hoje);
  const [forma, setForma] = useState('');
  const [valor, setValor] = useState(0);
  // Só serve para remontar o campo: ele guarda o texto digitado enquanto tem
  // foco, e sem trocar a `key` "limpar" não apagaria nada na tela.
  const [remontar, setRemontar] = useState(0);
  const preencher = (v: number) => { setValor(v); setRemontar((x) => x + 1); };

  const combinado = Number(parcela?.valor ?? 0);
  const falta = parcela ? faltaDaParcela(parcela) : 0;
  const historico = parcela?.recebimentos ?? [];

  // Reabrir com outra parcela recarrega os campos; e o valor volta a "o que
  // falta" a cada entrada gravada, porque é o que se pergunta em seguida.
  const atalho = 'inline-flex h-[38px] w-[38px] shrink-0 items-center justify-center rounded-md '
    + 'border border-border text-muted-foreground transition-colors hover:bg-muted '
    + 'hover:text-foreground disabled:opacity-40';

  // Pedido da dona, 16/10/2026: obrigatório com borda vermelha desde a
  // abertura e o Registrar só libera preenchido.
  const faltaValor = valor <= 0;
  const faltaData = !data;
  const faltaForma = !forma;
  const faltaCampo = faltaValor || faltaData || faltaForma;

  const parcelaId = parcela?.id ?? null;
  useEffect(() => {
    if (!parcelaId) return;
    setData(hoje);
    setForma('');
  }, [parcelaId, hoje]);
  useEffect(() => { preencher(falta); }, [parcelaId, falta]);

  return (
    <Dialog open={!!parcela} onOpenChange={(aberto) => { if (!aberto) onFechar(); }}>
      <DialogContent className="glass-strong sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Recebimentos da parcela</DialogTitle>
        </DialogHeader>

        {parcela && (
          <p className="text-[12.5px] text-muted-foreground">
            Parcela {parcela.num} · combinado{' '}
            <strong className="font-semibold text-foreground">{brl(combinado)}</strong>
            {parcela.vencimento && ` · vencia em ${format(parseISO(parcela.vencimento), 'dd/MM/yyyy')}`}
          </p>
        )}

        {parcela && <ExtratoDaParcela parcela={parcela} onApagar={onApagar} />}

        {/* ── Mais uma entrada ── */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Campo
            label="Valor recebido *"
            falta={faltaValor}
            className="sm:col-span-2"
            dica="Quanto entrou agora, não o total da parcela. Cada entrada vira uma linha no extrato acima, e o que falta se ajusta sozinho."
          >
            <div className="flex flex-wrap items-center gap-2">
              {/* A `key` remonta o campo a cada entrada gravada: ele guarda o
                  texto digitado enquanto tem foco, e sem isto continuaria
                  mostrando o valor da entrada anterior. */}
              <CampoDinheiro
                key={`${historico.length}-${remontar}`}
                valor={valor}
                onChange={setValor}
                title="Valor deste recebimento"
                className="min-w-[120px] flex-1"
              />
              {/*
                Dois ícones, e não botões escritos: os rótulos repetiam o mesmo
                número que o extrato logo acima já mostra ("Falta R$ 12.022,00")
                e comiam a largura do campo no celular. O que eles fazem vive no
                `title`; o quanto continua uma linha acima.

                Houve um terceiro, "trazer o valor cheio da parcela". Ele só
                fazia diferença depois de uma entrada parcial — e nesse caso
                trazia justamente o número ERRADO, o combinado inteiro em vez do
                que ainda falta. Um atalho que quase sempre precisa ser corrigido
                à mão custa mais atenção do que economiza.
              */}
              <button
                type="button"
                onClick={() => preencher(0)}
                disabled={valor <= 0}
                className={atalho}
                title="Limpar o valor para digitar outro"
                aria-label="Limpar o valor"
              >
                <Eraser className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => preencher(falta)}
                disabled={falta <= 0}
                className={atalho}
                title={`Trazer o que falta · ${brl(falta)}`}
                aria-label="Trazer o que falta"
              >
                <ArrowDownToLine className="h-3.5 w-3.5" />
              </button>
            </div>
          </Campo>

          <Campo
            label="Entrou em *"
            falta={faltaData}
            dica="O dia em que o dinheiro caiu de fato. Começa em hoje, mas troque se a entrada é mais antiga. É essa data que joga o valor no mês certo do caixa."
          >
            {/* O botão do dia não é combobox: a borda do Campo não chega nele. */}
            <CampoData valor={data} onChange={setData} compacto={false} title="Data do recebimento"
              className={cn(faltaData && '!border-destructive')} />
          </Campo>

          {/*
            OBRIGATÓRIA, e sem a opção de pular.

            Enquanto dava para "não informar", a entrada sem forma virava a
            linha que ninguém consegue casar com o extrato meses depois — e
            era sempre a mais rápida de escolher, então virava a maioria. São
            oito opções: escolher uma custa menos que a dúvida que ela evita.

            A busca fica ligada porque digitar "pi" é mais rápido que percorrer
            a lista, mesmo ela sendo curta.
          */}
          <Campo label="Forma de pagamento *" falta={faltaForma} dica="Como o dinheiro entrou. É o que permite casar esta linha com o extrato do banco depois. Por isso não dá para pular.">
            <Selecao
              value={forma}
              onChange={setForma}
              options={FORMAS_PAGAMENTO}
              placeholder="Escolher…"
              busca
              title="Forma de pagamento"
            />
          </Campo>
        </div>

        <DialogFooter>
          <Button variant="outline" className="w-full sm:w-auto" onClick={onFechar}>
            Fechar
          </Button>
          <Button
            className="w-full sm:w-auto"
            disabled={faltaCampo}
            title={faltaCampo ? 'Preencha os campos com borda vermelha' : undefined}
            onClick={() => onRegistrar(data, forma as Parcela['forma'], valor)}
          >
            {/* Sem valor o botão não promete um número: "Registrar R$ 0,00"
                soava como uma ação possível, e ele está justamente desligado. */}
            Registrar{valor > 0 ? ` ${brl(valor)}` : ''}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ── Uma parcela (serve às duas visões) ─────────────────────────────────────

function LinhaParcela({
  parcela, receita, status, podeEditar, onBaixar, onAbrir,
  extratoAberto, onAlternarExtrato, onApagarRecebimento, compacta = false,
}: {
  parcela: Parcela;
  receita: Receita;
  status: StatusParcela;
  podeEditar: boolean;
  onBaixar: (p: Parcela, receber: boolean) => void;
  onAbrir?: () => void;
  extratoAberto: boolean;
  onAlternarExtrato: () => void;
  onApagarRecebimento: (recebimentoId: string) => void;
  /** Dentro do cartão do faturamento: não repete a descrição da venda. */
  compacta?: boolean;
}) {
  const rotuloStatus = STATUS_PARCELA.find((s) => s.value === status)?.label ?? '';
  const ultimo = ultimoRecebimento(parcela);
  const fechada = quitada(parcela);
  const entradas = (parcela.recebimentos ?? []).length;

  return (
    <div>
      <div className="flex items-center gap-2 px-3 py-2 sm:gap-3 sm:px-4">
        {/*
          A seta ABRE O EXTRATO da parcela ali mesmo.

          Sem ela, o único jeito de ver de onde vinham "R$ 18.300,00" numa
          parcela paga em três vezes era abrir o popup de registrar — que é
          uma tela de ESCREVER, e ninguém entra nela só para conferir.

          Só a partir de DUAS entradas. Com uma só, a data e a forma que a
          linha já mostra à direita são o extrato inteiro, e abrir servia para
          reler o que estava ali do lado — uma seta que não revela nada ensina
          a não clicar em nenhuma.
        */}
        {entradas > 1 ? (
          <button
            type="button"
            onClick={onAlternarExtrato}
            title={extratoAberto ? 'Recolher os recebimentos' : `Ver ${entradas} recebimento${entradas > 1 ? 's' : ''}`}
            aria-expanded={extratoAberto}
            className="-ml-1 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          >
            <ChevronRight className={cn('h-3.5 w-3.5 transition-transform', extratoAberto && 'rotate-90')} />
          </button>
        ) : (
          <span className="-ml-1 h-5 w-5 shrink-0" aria-hidden />
        )}

        <span className={cn('flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-[11px] font-bold', CORES_STATUS[status])}>
          {parcela.num}
        </span>

        <div className="min-w-0 flex-1">
          {!compacta && (
            <button
              type="button"
              onClick={onAbrir}
              className="block max-w-full truncate text-left text-[13px] font-semibold text-foreground hover:text-primary hover:underline"
              title="Abrir o faturamento"
            >
              {receita.descricao}
            </button>
          )}
          <p className={cn('truncate text-[11.5px] text-muted-foreground', compacta && 'text-[12.5px] text-foreground')}>
            {parcela.descricao || (compacta ? `Parcela ${parcela.num}` : '')}
            {!compacta && receita.cliente_nome && (parcela.descricao ? ' · ' : '') + receita.cliente_nome}
          </p>
        </div>

        <div className="hidden shrink-0 text-right sm:block">
          <p className="text-[12px] text-muted-foreground">
            vence {format(parseISO(parcela.vencimento), 'dd/MM/yyyy')}
          </p>
          {/*
            O último pagamento, sem rótulo nenhum na frente.

            A palavra "recebido" repetia o que a cor e o crachá do número já
            dizem, e roubava o espaço da informação que muda: QUANDO entrou e
            COMO. Numa parcela paga em pedaços é sempre a entrada mais recente
            que aparece aqui — o resto está no extrato do popup.
          */}
          <p className={cn('text-[11.5px]', status === 'recebido' ? 'text-success' : status === 'atrasado' ? 'text-destructive' : status === 'parcial' ? 'text-warning' : 'text-muted-foreground')}>
            {ultimo
              ? `${format(parseISO(ultimo.data), 'dd/MM/yyyy')}${ultimo.forma ? ` · ${rotuloForma(ultimo.forma)}` : ''}`
              : rotuloStatus}
          </p>
        </div>

        <div className="w-[92px] shrink-0 text-right">
          <p className="text-[13.5px] font-bold text-foreground">{brl(Number(parcela.valor))}</p>
          {/*
            Só quando entrou UMA PARTE — e aí a linha mostra o que FALTA, não o
            que entrou: quem varre a lista está atrás do que ainda tem que
            cobrar. Não depende do status porque a parcela vencida pela metade é
            justamente a que mais precisa dizer quanto ficou faltando.
          */}
          {!fechada && recebidoDaParcela(parcela) > 0.005 && (
            <p className="text-[11px] text-warning">
              falta {brl(faltaDaParcela(parcela))}
            </p>
          )}
        </div>

        {podeEditar && (
          fechada ? (
            <button
              type="button"
              onClick={() => onBaixar(parcela, false)}
              title={entradas > 1
              ? `Escolher qual dos ${entradas} recebimentos desfazer`
              : 'Desfazer o recebimento'}
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            >
              <Undo2 className="h-3.5 w-3.5" />
            </button>
          ) : (
            <button
              type="button"
              onClick={() => onBaixar(parcela, true)}
              title="Registrar um recebimento: valor, data e forma"
              className="inline-flex h-8 shrink-0 items-center gap-1 rounded-md bg-success/10 px-2 text-[12px] font-semibold text-success transition-colors hover:bg-success/20"
            >
              <Banknote className="h-3.5 w-3.5" />
              {/* Sempre "Recebi", inclusive na parcela que já teve entrada: o
                verbo é o mesmo ato, e "Mais" obrigava a ler a linha inteira para
                descobrir mais o quê. */}
            <span className="hidden sm:inline">Recebi</span>
            </button>
          )
        )}
      </div>

      {/*
        O EXTRATO pendurado na linha, e não dentro dela: a linha é uma faixa de
        altura fixa, e a lista de recebimentos cresce com o número de entradas.
        O recuo à esquerda no `sm:` alinha o extrato com o texto da parcela,
        para ele ler como um detalhe dela e não como uma linha nova da tabela.
      */}
      {extratoAberto && entradas > 1 && (
        <div className="border-t border-border/50 bg-muted/25 px-3 py-2 sm:pl-14 sm:pr-4">
          <ExtratoDaParcela
            parcela={parcela}
            onApagar={podeEditar ? onApagarRecebimento : undefined}
          />
        </div>
      )}
    </div>
  );
}

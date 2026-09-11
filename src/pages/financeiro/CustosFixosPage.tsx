// Custos fixos — a aba "Custo fixo" da planilha do método, dentro do sistema.
//
// A tela é uma LISTA POR CATEGORIA, e o valor se edita na própria linha: quem
// está passando as contas do mês para cá não quer abrir um popup vinte vezes.
// O popup existe para o custo NOVO (onde a escolha do sub-custo tem busca) e
// para editar nome/categoria/observação.
import { useEffect, useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import {
  CalendarRange, CheckSquare, ChevronRight, ChevronsDownUp, ChevronsUpDown, FilterX, LayoutList,
  ListPlus, Plus, Receipt, Settings2, Trash2,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { useSetHeaderActions } from '@/contexts/HeaderActionsContext';
import {
  useCategorias, useConfigFinanceiro, useCustos, useFinanceiroEscopo, useItensCusto,
  useLancamentos,
} from '@/hooks/use-financeiro';
import { excluirCusto, salvarCusto } from '@/lib/financeiro-store';
import {
  LANCAMENTOS_VAZIO, brl, contaNoMes, despesaFixaDoMes, diaDe, ehParcelado,
  hojeIso, linhaDoMes, mesAno, mesAnterior, mesDe, mesesParaSeletor, parcelamentoDe,
  rotuloCobranca, rotuloMes,
  valorDoMes,
  type CategoriaCusto, type CustoFixo, type Lancamentos, type Periodicidade,
} from '@/lib/financeiro';
import { combinaAlgum } from '@/lib/texto';
import { useEstadoPersistente } from '@/hooks/use-estado-persistente';
import { CORES_SUGERIDAS } from '@/lib/operacoes-store';
import BarraFixa from '@/components/BarraFixa';
import AdminUserPicker from '@/components/AdminUserPicker';
import CampoBusca from '@/components/CampoBusca';
import CampoDinheiro from '@/components/CampoDinheiro';
import FiltroDropdown from '@/components/FiltroDropdown';
import FiltroPeriodo, { PERIODO_VAZIO, type Periodo } from '@/components/FiltroPeriodo';
import Selecao from '@/components/Selecao';
import ConfirmDialog from '@/components/ConfirmDialog';
import InfoDica from '@/components/InfoDica';
import { Button } from '@/components/ui/button';
import { Vazio } from '@/components/crm/Campos';
import CustoFormDialog from '@/components/financeiro/CustoFormDialog';
import GerenciarCustosDialog from '@/components/financeiro/GerenciarCustosDialog';
import { estadoDoBuffet } from '@/components/financeiro/EstadoDoBuffet';
import VisaoMensalCustos from '@/components/financeiro/VisaoMensalCustos';
import LancamentoDoMes from '@/components/financeiro/LancamentoDoMes';

/**
 * O recorte por data.
 *
 * Custo fixo não tem "data do custo" — ele é o que se paga todo mês. O que tem
 * data é o LANÇAMENTO: quando a conta entrou no sistema e quando alguém mexeu
 * nela. É por aí que o filtro corta, e é o que responde às duas perguntas reais
 * de quem administra a lista: "o que eu cadastrei neste mês?" e "o que foi
 * reajustado desde então?".
 */
const noPeriodo = (periodo: Periodo, c: CustoFixo) => {
  if (!periodo.de) return true;
  const ate = periodo.ate || periodo.de;
  const dentro = (ts: string) => {
    const dia = diaDe(ts);
    return dia >= periodo.de && dia <= ate;
  };
  return dentro(c.criado_em) || dentro(c.atualizado_em);
};

const agrupar = (lista: CustoFixo[]) => {
  const mapa = new Map<string, CustoFixo[]>();
  lista.forEach((c) => {
    const atual = mapa.get(c.categoria_id) ?? [];
    atual.push(c);
    mapa.set(c.categoria_id, atual);
  });
  return mapa;
};

export default function CustosFixosPage() {
  const escopo = useFinanceiroEscopo();
  const { isAdmin, empresaId, owners, adminUserId, setAdminUserId, podeEditar, esperando } = escopo;
  // Admin sem buffet escolhido (ou em buffet sem ERP): o aviso substitui a tela.
  const aviso = estadoDoBuffet(escopo);
  const qc = useQueryClient();

  const { data: categorias = [] } = useCategorias(empresaId);
  const { data: itens = [] } = useItensCusto(empresaId);
  const { data: custos = [], isLoading } = useCustos(empresaId);
  const { data: config } = useConfigFinanceiro(empresaId);
  const { data: lanc = LANCAMENTOS_VAZIO, isLoading: carregandoFolha } = useLancamentos(empresaId);

  const [busca, setBusca] = useState('');
  const [catFiltro, setCatFiltro] = useState<string[]>([]);
  const [periodo, setPeriodo] = useState<Periodo>(PERIODO_VAZIO);
  /**
   * 'mes' = a folha do mês (o gesto mais frequente: vim lançar as contas);
   * 'categoria' = a lista da estrutura; 'meses' = a linha do tempo.
   */
  const [visao, setVisao] = useEstadoPersistente<'mes' | 'meses'>('fin.custos.visao', 'mes');
  /** A competência em foco — manda na folha e no "no mês" da faixa de resumo. */
  const [mesRef, setMesRef] = useEstadoPersistente('fin.custos.mes', mesDe(hojeIso()));
  /** Blocos recolhidos, por id de categoria. Ausente = aberto. */
  const [recolhidos, setRecolhidos] = useState<Record<string, boolean>>({});
  const [form, setForm] = useState<'novo' | CustoFixo | null>(null);
  const [categoriaDoNovo, setCategoriaDoNovo] = useState<string | null>(null);
  const [gerenciar, setGerenciar] = useState(false);
  const [excluir, setExcluir] = useState<CustoFixo | null>(null);

  const abrirNovo = (categoriaId?: string) => {
    setCategoriaDoNovo(categoriaId ?? null);
    setForm('novo');
  };

  const limparFiltros = () => {
    setBusca('');
    setCatFiltro([]);
    setPeriodo(PERIODO_VAZIO);
  };

  useSetHeaderActions(
    podeEditar ? (
      <>
        <Button variant="outline" onClick={() => setGerenciar(true)} title="Gerenciar categorias e sub-custos">
          <Settings2 className="h-4 w-4" />
          <span className="hidden sm:inline">Gerenciar</span>
        </Button>
        <Button onClick={() => abrirNovo()} title="Lançar um custo fixo">
          <Plus className="h-4 w-4" />
          <span className="hidden sm:inline">Novo custo</span>
        </Button>
      </>
    ) : null,
    [podeEditar],
  );

  const visiveis = useMemo(
    () => custos.filter((c) =>
      (catFiltro.length === 0 || catFiltro.includes(c.categoria_id)) &&
      noPeriodo(periodo, c) &&
      combinaAlgum([c.nome, c.observacoes], busca)),
    [custos, catFiltro, periodo, busca],
  );

  const filtrando = visiveis.length !== custos.length;

  // Totais SEMPRE do conjunto inteiro, não do filtrado: o número que manda no
  // ponto de equilíbrio não pode mudar porque alguém digitou na busca. Quando
  // há filtro, quem avisa é a contagem "X de Y" acima da lista.
  //
  // `contaNoMes` tira de campo o parcelamento que já acabou (ou que ainda não
  // começou): um curso pago em 7× parou de sair do caixa na 8ª mês.
  const hoje = hojeIso();
  const pesando = useMemo(() => custos.filter((c) => contaNoMes(c, hoje)), [custos, hoje]);
  // O "no mês" segue a FOLHA do mês em foco: enquanto ela não existe, cai no
  // valor de referência e o número é o mesmo de sempre. O "no ano" continua
  // saindo do cadastro — é o contrato anual, não a soma de doze folhas.
  const totalMensal = useMemo(() => despesaFixaDoMes(custos, mesRef, lanc), [custos, mesRef, lanc]);
  const totalAnual = pesando.reduce((s, c) => s + Number(c.valor_anual || 0), 0);
  const diasProdutivos = config?.dias_produtivos ?? 22;

  /** Filtrados por categoria, para renderizar. */
  const porCategoria = useMemo(() => agrupar(visiveis), [visiveis]);
  /** Todos, para o total de cada grupo não encolher junto com a lista. */
  const todosPorCategoria = useMemo(() => agrupar(custos), [custos]);

  /**
   * Os meses que a linha do tempo cobre: até a última parcela em aberto E
   * cobrindo todo mês já lançado — inclusive os do passado, que num buffet sem
   * parcelamento são a única variação que existe para mostrar.
   */
  /*
    A MESMA FAIXA do seletor da folha: doze meses para trás, um para a frente,
    mais os que têm lançamento.

    Antes vinha do horizonte de parcelas, que esticava até a última parcela em
    aberto — a linha do tempo chegava a julho de 2027 com onze meses idênticos
    de R$ 38.946,00, e a informação que ela existe para dar (em que mês o caixa
    alivia) ficava afogada numa lista de repetições.

    Vem em ordem crescente porque é assim que cada linha sabe quanto foi o mês
    anterior a ela; a inversão para exibir acontece na hora de renderizar.
  */
  const meses = useMemo(
    () => [...mesesParaSeletor(hoje, lanc)].reverse(),
    [hoje, lanc],
  );

  /* Com filtro ligado o bloco abre à força: recolhido, o resultado da busca
     ficaria escondido atrás de um cabeçalho e pareceria que não achou nada. */
  const blocoAberto = (id: string) => filtrando || !recolhidos[id];
  const alternarBloco = (id: string) =>
    setRecolhidos((m) => ({ ...m, [id]: !(m[id] ?? false) }));

  const comBloco = categorias.filter((c) => (porCategoria.get(c.id)?.length ?? 0) > 0);
  const todosRecolhidos = comBloco.length > 0 && comBloco.every((c) => recolhidos[c.id]);
  const alternarTodos = () =>
    setRecolhidos(todosRecolhidos ? {} : Object.fromEntries(comBloco.map((c) => [c.id, true])));

  const confirmarExclusao = async () => {
    if (!excluir) return;
    try {
      await excluirCusto(excluir.id);
      qc.invalidateQueries({ queryKey: ['fin', 'custos'] });
      toast.success('Custo excluído');
    } catch (e) {
      toast.error((e as Error).message || 'Erro ao excluir');
    } finally {
      setExcluir(null);
    }
  };

  const semNada = !isLoading && !carregandoFolha && !esperando && custos.length === 0;

  return (
    <div className="mx-auto max-w-7xl px-4 pb-6 md:px-8">
      <BarraFixa>
        <div className="flex flex-wrap items-center gap-3">
          {isAdmin && (
            <div className="shrink-0">
              <AdminUserPicker owners={owners} value={adminUserId} onChange={setAdminUserId} />
            </div>
          )}

          {/*
            AS DUAS VISÕES da mesma conta: a folha do mês, onde se digita o que
            veio, e a linha do tempo, que mostra em que meses cada custo sai.

            Busca e filtros saíram junto com a lista por categoria: nas duas
            telas que sobraram, conta escondida por filtro vira conta
            esquecida — e o número que elas mostram não pode depender do que
            está recortado.
          */}
          <div className="ml-auto flex shrink-0 items-center rounded-lg border border-border p-0.5">
            {[
              { v: 'mes' as const, rotulo: 'Do mês', icone: CheckSquare, dica: 'A folha do mês — lançar o que veio em cada conta' },
              { v: 'meses' as const, rotulo: 'Mês a mês', icone: CalendarRange, dica: 'A linha do tempo — em que meses cada custo sai' },
            ].map(({ v, rotulo, icone: Icone, dica }) => (
              <button
                key={v}
                type="button"
                onClick={() => setVisao(v)}
                title={dica}
                className={cn(
                  'flex h-9 items-center gap-1.5 rounded-md px-2.5 text-[13px] font-medium transition-colors',
                  visao === v ? 'bg-primary/12 text-primary' : 'text-muted-foreground hover:text-foreground',
                )}
              >
                <Icone className="h-4 w-4 shrink-0" />
                <span className="hidden lg:inline">{rotulo}</span>
              </button>
            ))}
          </div>
        </div>
      </BarraFixa>

      {esperando && (
        <Vazio
          icone={Receipt}
          titulo="Escolha um buffet"
          descricao="Selecione o buffet no seletor acima para ver o financeiro dele."
        />
      )}

      {!esperando && (
        <div className="mt-3 space-y-3">
          {/*
            A FAIXA DE RESUMO só fora da folha.

            Na visão "Do mês" ela não aparece: o cabeçalho da folha já dá o
            total daquele mês, com o mês nomeado ao lado. Dois números iguais
            com rótulos diferentes na mesma tela instalam a dúvida sobre qual
            dos dois está certo.
          */}
          {visao !== 'mes' && (
            <div className="glass grid grid-cols-3 divide-x divide-border/60 rounded-xl">
              <ResumoCusto
                rotulo="No mês"
                rotuloLongo={`No mês · ${rotuloMes(mesRef)}`}
                valor={brl(totalMensal)}
                dica="A despesa fixa do mês em foco: a soma do que está preenchido na folha. As contas que mudam de valor todo mês só entram quando o número chega; as estáveis entram pelo valor do mês passado (ou o do cadastro, na falta dele)."
              />
              <ResumoCusto
                rotulo="No ano"
                valor={brl(totalAnual)}
                dica="Quanto a estrutura custa em doze meses, pelo CADASTRO — o contrato de cada conta, não a soma de doze folhas. É o número que entra na margem de despesa fixa do método."
              />
              <ResumoCusto
                rotulo="Por dia"
                rotuloLongo="Por dia produtivo"
                valor={brl(diasProdutivos > 0 ? totalMensal / diasProdutivos : 0)}
                detalhe={`${diasProdutivos} dias/mês`}
                dica="Quanto a estrutura custa por dia trabalhado. É a despesa fixa do mês dividida pelos dias produtivos configurados — o número que mostra o peso de um dia parado."
              />
            </div>
          )}

          {semNada ? (
            <Vazio
              icone={Receipt}
              titulo="Nenhum custo fixo lançado"
              descricao="As categorias e os sub-custos do método já estão prontos. Lance o valor de cada conta que chega todo mês — é isso que faz o sistema calcular seu ponto de equilíbrio."
              acao={podeEditar ? (
                <Button onClick={() => abrirNovo()}><Plus className="h-4 w-4" /> Lançar o primeiro custo</Button>
              ) : undefined}
            />
          ) : (
            /*
              AS DUAS VISÕES FICAM MONTADAS, e a inativa só se esconde.

              Trocar de aba desmontava a tela inteira: as categorias abertas na
              folha, o mês expandido na linha do tempo, a busca digitada, o mês
              destravado — tudo voltava ao zero a cada ida e volta. Numa tela em
              que as duas abas respondem à mesma pergunta por ângulos
              diferentes, ir e voltar é o gesto normal, não a exceção.

              `hidden` como ATRIBUTO, não como classe: é o atributo que o
              `space-y` do container enxerga para não deixar um vão no lugar da
              aba escondida.
            */
            <>
              <div hidden={visao !== 'mes'}>
                {/* A folha ignora busca e categoria pelo mesmo motivo da linha
                    do tempo: ela é a conta do mês, e conta escondida por filtro
                    vira conta esquecida. */}
                <LancamentoDoMes
                  custos={custos}
                  categorias={categorias}
                  lanc={lanc}
                  mes={mesRef}
                  onMes={setMesRef}
                  hoje={hoje}
                  empresaId={empresaId}
                  podeEditar={podeEditar}
                  onNovoCusto={abrirNovo}
                  onGerenciar={() => setGerenciar(true)}
                  onEditarCusto={setForm}
                />
              </div>

              <div hidden={visao !== 'meses'}>
                {/* A linha do tempo ignora busca e categoria de propósito: ela
                    responde "quanto sai em cada mês", e esse número não pode
                    depender do que está filtrado na outra visão. */}
                <VisaoMensalCustos
                  custos={custos}
                  meses={meses}
                  hoje={hoje}
                  lanc={lanc}
                  onLancarMes={(m) => { setMesRef(m); setVisao('mes'); }}
                />
              </div>
            </>
          )}
        </div>
      )}

      {/*
        O número mais recente da conta em edição: o lançado no mês em foco e,
        na falta dele, o do mês anterior. É o mesmo encadeamento que o total da
        folha usa — o formulário abrindo com um valor diferente do que a tela
        atrás dele mostra era a maneira mais rápida de o gestor "corrigir" para
        pior sem perceber.
      */}
      <CustoFormDialog
        valorSugerido={form && form !== 'novo'
          ? linhaDoMes(form.id, mesRef, lanc)?.valor
            ?? linhaDoMes(form.id, mesAnterior(mesRef), lanc)?.valor
            ?? null
          : null}
        open={!!form}
        onOpenChange={(o) => { if (!o) { setForm(null); setCategoriaDoNovo(null); } }}
        custo={form === 'novo' ? null : form}
        empresaId={empresaId}
        categorias={categorias}
        itens={itens}
        custos={custos}
        podeEditar={podeEditar}
        categoriaInicial={categoriaDoNovo}
      />

      <GerenciarCustosDialog
        open={gerenciar}
        onOpenChange={setGerenciar}
        empresaId={empresaId}
        categorias={categorias}
        itens={itens}
        custos={custos}
        podeEditar={podeEditar}
      />

      <ConfirmDialog
        open={!!excluir}
        onOpenChange={(o) => { if (!o) setExcluir(null); }}
        title="Excluir custo fixo"
        description={`"${excluir?.nome ?? ''}" sai da conta da despesa fixa. Deseja continuar?`}
        confirmLabel="Excluir"
        onConfirm={confirmarExclusao}
      />
    </div>
  );
}

// ── Um grupo (categoria) com as linhas dentro ──────────────────────────────

function GrupoDeCustos({
  categoria, custos, todos, hoje, mes, lanc, cor, aberto, onAlternar,
  podeEditar, empresaId, onEditar, onExcluir, onNovo,
}: {
  categoria: CategoriaCusto;
  /** Cor da faixa — dá identidade ao bloco sem depender de ler o título. */
  cor: string;
  aberto: boolean;
  onAlternar: () => void;
  /** O que está na tela depois dos filtros. */
  custos: CustoFixo[];
  /** Todos os custos da categoria — é deles que sai o total do cabeçalho. */
  todos: CustoFixo[];
  hoje: string;
  /** Competência em foco: o "no mês" do cabeçalho segue a folha dela. */
  mes: string;
  lanc: Lancamentos;
  podeEditar: boolean;
  empresaId: string | null;
  onEditar: (c: CustoFixo) => void;
  onExcluir: (c: CustoFixo) => void;
  onNovo: () => void;
}) {
  // Mesma conta da faixa de resumo, recortada na categoria — é o que garante
  // que a soma dos blocos fecha com o total do topo.
  const mensal = despesaFixaDoMes(todos, mes, lanc);
  const anual = todos
    .filter((c) => contaNoMes(c, hoje))
    .reduce((s, c) => s + Number(c.valor_anual || 0), 0);

  return (
    /*
      Cada categoria é um BLOCO com identidade própria: uma faixa de seção
      CLARA que recolhe, com a cor da categoria numa bolinha.
      Antes as quatro categorias eram cartões iguais empilhados, e com vinte e
      oito custos a tela virava uma lista só — dava para rolar meio minuto sem
      saber em que grupo se estava. A faixa cinza resolve isso melhor que a
      barra colorida na lateral, que só marcava a borda e sujava o canto — e
      sem o peso de uma tarja escura por categoria, que empilhava quatro
      blocos pretos numa tela que é uma lista de números.
    */
    <section className="glass overflow-hidden rounded-xl">
      <header className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-border bg-muted/60 px-3 py-2 sm:px-4">
        {/* O "i" é IRMÃO do botão, não filho: botão dentro de botão é HTML
            inválido, e o clique na explicação recolheria a categoria de
            passagem. Por isso o botão deixou de esticar (`flex-1` saiu dele e
            veio para este invólucro) — o alvo de clique passou a ser o nome e
            a seta, que é onde a pessoa mira de qualquer forma. */}
        <div className="flex min-w-0 flex-1 items-center gap-1">
          <button
            type="button"
            onClick={onAlternar}
            title={aberto ? `Recolher ${categoria.nome}` : `Expandir ${categoria.nome}`}
            className="flex min-w-0 items-center gap-2 text-left"
          >
            <ChevronRight
              className={cn(
                'h-4 w-4 shrink-0 text-muted-foreground transition-transform',
                aberto && 'rotate-90',
              )}
            />
            <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: cor }} />
            <h2 className="min-w-0 truncate text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
              {categoria.nome}
            </h2>
            {/* Recolhido, a contagem é o que diz o tamanho do que está escondido. */}
            <span className="shrink-0 text-[11px] text-muted-foreground">
              {todos.length}
            </span>
          </button>
          {categoria.descricao && (
            <InfoDica rotulo={`O que entra em ${categoria.nome}`} className="h-4 w-4">
              {categoria.descricao}
            </InfoDica>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-3 text-right">
          <span className="text-[12px] text-muted-foreground">
            <span className="hidden sm:inline">no mês </span>
            <strong className="text-[12.5px] font-semibold text-foreground">{brl(mensal)}</strong>
          </span>
          {/* No celular só o total do MÊS: com os dois, mais a contagem e o
              botão, não sobrava largura e o nome da categoria — que é o
              assunto do bloco — truncava até sumir. */}
          <span className="hidden text-[12px] text-muted-foreground sm:inline">
            <span className="hidden sm:inline">no ano </span>
            <strong className="text-[12.5px] font-semibold text-foreground">{brl(anual)}</strong>
          </span>
          {podeEditar && (
            <button
              type="button"
              onClick={onNovo}
              title={`Lançar custo em ${categoria.nome}`}
              className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-background hover:text-foreground"
            >
              <ListPlus className="h-4 w-4" />
            </button>
          )}
        </div>
      </header>

      {/*
        LISTRADO + DIVIDIDO. Com vinte e seis contas seguidas o olho perde a
        linha entre o nome e o valor do custo ao lado — e no celular, onde cada
        custo ocupa duas alturas, era fácil ler o valor de um na linha do outro.

        A faixa é em ÂMBAR (a cor da marca), não em cinza: sobre um card branco,
        uma diferença de matiz se enxerga muito melhor que a mesma diferença de
        brilho. O `muted` do tema é 220 14% 95% — cinza quase branco, que some
        no fundo do card por mais opacidade que se dê a ele.
      */}
      {aberto && (
      <div className="divide-y divide-border/60">
        {custos.map((c) => (
          <LinhaCusto
            key={c.id}
            custo={c}
            hoje={hoje}
            mes={mes}
            lanc={lanc}
            podeEditar={podeEditar}
            empresaId={empresaId}
            onEditar={() => onEditar(c)}
            onExcluir={() => onExcluir(c)}
          />
        ))}
      </div>
      )}
    </section>
  );
}

// ── A linha, editável no lugar ─────────────────────────────────────────────

function LinhaCusto({
  custo, hoje, mes, lanc, podeEditar, empresaId, onEditar, onExcluir,
}: {
  custo: CustoFixo;
  hoje: string;
  /** Competência em foco: o "peso no mês" segue a folha dela, como o total. */
  mes: string;
  lanc: Lancamentos;
  podeEditar: boolean;
  empresaId: string | null;
  onEditar: () => void;
  onExcluir: () => void;
}) {
  const qc = useQueryClient();
  const [valor, setValor] = useState(Number(custo.valor));
  const [salvando, setSalvando] = useState(false);

  const janela = parcelamentoDe(custo, hoje);
  const encerrado = janela?.situacao === 'encerrado';
  const aComecar = janela?.situacao === 'a_comecar';

  // O campo tem estado próprio (para não gravar a cada tecla), mas o valor pode
  // mudar por fora — pelo popup de edição, ou por outra pessoa da equipe. Sem
  // esta sincronia a linha continuaria mostrando o número antigo até recarregar
  // a página. Só dispara quando o valor GRAVADO muda, então digitar não é
  // interrompido.
  useEffect(() => { setValor(Number(custo.valor)); }, [custo.valor]);

  /**
   * O único campo que se edita na linha é o VALOR da parcela.
   *
   * O parcelamento (nº de parcelas e 1ª parcela) saiu daqui junto com o
   * dropdown de frequência: os três números se leem juntos — mudar um sem ver
   * os outros é como se acerta a data e se erra o mês em que a despesa acaba.
   */
  const gravar = async (patch: { valor?: number }) => {
    if (!empresaId) return;
    const novoValor = patch.valor ?? valor;
    // Nada mudou: não gasta uma ida ao banco a cada blur.
    if (novoValor === Number(custo.valor)) return;
    setSalvando(true);
    try {
      await salvarCusto(empresaId, {
        id: custo.id,
        categoria_id: custo.categoria_id,
        item_id: custo.item_id,
        nome: custo.nome,
        valor: novoValor,
        periodicidade: custo.periodicidade as Periodicidade,
        parcelas: custo.parcelas,
        primeira_parcela: custo.primeira_parcela,
        observacoes: custo.observacoes,
      });
      qc.invalidateQueries({ queryKey: ['fin', 'custos'] });
    } catch (e) {
      toast.error((e as Error).message || 'Não foi possível salvar');
      setValor(Number(custo.valor));
    } finally {
      setSalvando(false);
    }
  };

  const acao =
    'inline-flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground';

  /*
    Uma LINHA DE TABELA no desktop (nome · valor · frequência · mês · ano · ações)
    e DUAS linhas no celular:

      Aluguel e Condomínio (i)        R$ 4.500,00  ✎ 🗑
      [R$ 4.500,00] [Mensal ▾]         R$ 54.000,00/ano

    Antes eram quatro linhas por custo — nome, campos, mês e ano, cada um no seu
    andar. Com vinte contas lançadas a tela virava rolagem pura.
  */
  return (
    <div
      className={cn(
        // O hover precisa vencer a listra (que já é âmbar) para continuar
        // dizendo "é esta linha que está sob o cursor".
        'px-3 py-1.5 transition-colors hover:!bg-primary/[0.15] sm:px-4',
        'md:grid md:grid-cols-[minmax(0,1fr)_128px_124px_104px_112px_auto] md:items-center md:gap-x-3 md:py-1',
        (!custo.ativo || encerrado) && 'opacity-55',
        salvando && 'animate-pulse',
      )}
    >
      {/* Linha 1 no celular: nome + peso no mês + ações */}
      <div className="flex min-w-0 items-center gap-1.5 md:contents">
        <p
          className="flex min-w-0 flex-1 items-center gap-1 truncate text-[12.5px] font-medium text-foreground"
          title={custo.nome}
        >
          <span className="truncate">{custo.nome}</span>
          {/* A observação vira "i" (padrão do sistema) em vez de uma linha a
              mais debaixo do nome. */}
          {custo.observacoes && (
            <InfoDica rotulo={`Observação: ${custo.nome}`} className="h-4 w-4">
              {custo.observacoes}
            </InfoDica>
          )}
          {/* Parcelamento: o que importa é quantas faltam e quando acaba. */}
          {janela && (
            <span
              title={`${janela.total}× de ${brl(Number(custo.valor))} · total ${brl(janela.valorTotal)} · última em ${mesAno(janela.ultima)}`}
              className={cn(
                'shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-semibold',
                encerrado ? 'bg-muted text-muted-foreground'
                  : aComecar ? 'bg-muted text-muted-foreground'
                  : 'bg-primary/15 text-primary',
              )}
            >
              {encerrado ? 'quitado'
                : aComecar ? `começa ${mesAno(janela.primeira)}`
                : `${janela.pagas}/${janela.total}×`}
            </span>
          )}
        </p>

        {/* No celular o valor MENSAL sobe para esta linha; no desktop ele tem
            coluna própria (ver abaixo) e este some. */}
        <span className="shrink-0 text-[12.5px] font-semibold text-foreground md:hidden" title="Peso no mês">
          {encerrado || aComecar ? '—' : brl(valorDoMes(custo, mes, lanc))}
        </span>

        {podeEditar && (
          <span className="flex shrink-0 items-center md:order-last">
            {/* Não há botão de salvar: sair do campo (ou Enter) já grava —
                ver `onConfirmar` no CampoDinheiro. */}
            <button type="button" className={acao} title="Editar nome, categoria e observações" onClick={onEditar}>
              <Settings2 className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              className={cn(acao, 'hover:bg-destructive/10 hover:text-destructive')}
              title="Excluir custo"
              onClick={onExcluir}
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </span>
        )}
      </div>

      {/* Linha 2 no celular: os campos + o total do ano */}
      <div className="mt-1 flex items-center gap-2 md:contents md:mt-0">
        {podeEditar ? (
          <CampoDinheiro
            valor={valor}
            onChange={setValor}
            onConfirmar={(v) => gravar({ valor: v })}
            compacto
            className="w-[124px] shrink-0 md:w-auto"
            // "de referência" no title de propósito: quem digita aqui muda o
            // ponto de partida de TODO mês, não o valor de fevereiro.
            title={`Valor de referência de ${custo.nome}`}
          />
        ) : (
          <p className="w-[124px] shrink-0 text-right text-[12.5px] font-medium text-foreground md:w-auto">
            {brl(Number(custo.valor))}
          </p>
        )}

        {/*
          A cobrança virou ETIQUETA, não mais um dropdown.

          Com só "Parcelado" e "Única" na tela, editar aqui só sabia fazer
          estrago: escolher "Única" apagaria em silêncio o nº de parcelas do
          custo, e voltar para "Parcelado" não o traria de volta. Quem quer
          mexer no parcelamento abre o lápis ao lado, onde o nº de parcelas, a
          1ª e a última aparecem juntos e dá para conferir antes de salvar.
        */}
        <p
          className="w-[112px] shrink-0 text-[12.5px] text-muted-foreground md:w-auto"
          title={janela
            ? `${janela.total}× de ${brl(Number(custo.valor))} · última em ${mesAno(janela.ultima)}`
            : 'Parcelamento sem data da 1ª parcela'}
        >
          {rotuloCobranca(custo)}
        </p>

        {/* Coluna "no mês" — só no desktop (no celular ela está na linha 1). */}
        <p className="hidden text-right text-[12.5px] font-semibold text-foreground md:block" title="Peso no mês">
          {encerrado || aComecar ? '—' : brl(valorDoMes(custo, mes, lanc))}
        </p>

        <p
          className="min-w-0 flex-1 truncate text-right text-[12.5px] text-muted-foreground md:flex-none"
          title="No ano"
        >
          {janela
            ? <>{brl(janela.valorTotal)}<span className="text-muted-foreground/70"> total</span></>
            : <>{brl(Number(custo.valor_anual))}<span className="text-muted-foreground/70">/ano</span></>}
        </p>
      </div>
    </div>
  );
}

// ── Um número da faixa de resumo ───────────────────────────────────────────

function ResumoCusto({
  rotulo, rotuloLongo, valor, detalhe, dica,
}: {
  rotulo: string;
  /** Versão que só aparece quando há largura (o celular fica com a curta). */
  rotuloLongo?: string;
  valor: string;
  detalhe?: string;
  dica: string;
}) {
  return (
    <div className="min-w-0 px-2.5 py-2 sm:px-3.5 sm:py-2.5">
      <span className="flex items-center gap-1 text-[11.5px] font-semibold uppercase tracking-wide text-muted-foreground">
        <span className="min-w-0 truncate">
          {rotuloLongo ? (
            <>
              <span className="sm:hidden">{rotulo}</span>
              <span className="hidden sm:inline">{rotuloLongo}</span>
            </>
          ) : rotulo}
        </span>
        <InfoDica rotulo={`Sobre: ${rotuloLongo ?? rotulo}`}>{dica}</InfoDica>
      </span>
      <p className="mt-0.5 truncate text-[15px] font-bold leading-tight text-foreground sm:text-[18px]">
        {valor}
      </p>
      {detalhe && <p className="truncate text-[11.5px] text-muted-foreground">{detalhe}</p>}
    </div>
  );
}

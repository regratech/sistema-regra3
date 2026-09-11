// Painel financeiro — a saúde da empresa em uma tela.
//
// É o bloco "MFL — Meta de Faturamento Lucrativo" da planilha do método, agora
// alimentado pelos dados que já estão no sistema: os custos fixos da aba ao
// lado e o faturamento que vem das operações. O gestor deixa de preencher duas
// abas para descobrir o próprio ponto de equilíbrio.
//
// A ordem da tela é a ordem da pergunta que o dono faz:
//   1. como foi o ano?            (realidade)
//   2. quanto custa manter isto?  (estrutura)
//   3. este mês se paga?          (termômetro)
//   4. quanto preciso vender?     (metas)
//   5. e se…?                     (simulação)
//   6. o que pode me derrubar?    (riscos)
import { forwardRef, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import {
  AlertTriangle, Banknote, CalendarClock, Clock, Coins, Gauge, PiggyBank, Receipt,
  Scale, Settings2, Sparkles, Target, TrendingUp, TriangleAlert, Wallet,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { useSetHeaderActions } from '@/contexts/HeaderActionsContext';
import {
  useConfigFinanceiro, useCustos, useFinanceiroEscopo, useLancamentos, useReceitas,
} from '@/hooks/use-financeiro';
import { salvarConfig } from '@/lib/financeiro-store';
import {
  CONFIG_PADRAO, LANCAMENTOS_VAZIO, MESES_CURTOS, brl, brlCurto, calcularPainel, contaNoMes,
  despesaFixaDoMes, hojeIso, mesAberto, num, pct, pendenciasDoMes, rotuloMes,
  faltaDaParcela, recebidoDaParcela, recebidoDaReceita, simular, statusDaParcela,
  type ConfigFinanceiro,
  type Receita,
} from '@/lib/financeiro';
import BarraFixa from '@/components/BarraFixa';
import AdminUserPicker from '@/components/AdminUserPicker';
import Selecao from '@/components/Selecao';
import InfoDica from '@/components/InfoDica';
import CampoDinheiro from '@/components/CampoDinheiro';
import { Button } from '@/components/ui/button';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { Vazio } from '@/components/crm/Campos';
import CartaoIndicador from '@/components/financeiro/CartaoIndicador';
import ParametrosDialog from '@/components/financeiro/ParametrosDialog';
import TrazerTicketReal from '@/components/financeiro/TrazerTicketReal';
import { estadoDoBuffet } from '@/components/financeiro/EstadoDoBuffet';
import { useQueryClient } from '@tanstack/react-query';
import { useEstadoPersistente } from '@/hooks/use-estado-persistente';

/** Competência do faturamento: a data do evento; sem ela, o dia do lançamento. */
const competencia = (r: Receita): string => r.data_evento ?? r.criado_em.slice(0, 10);

export default function PainelPage() {
  const escopo = useFinanceiroEscopo();
  const { isAdmin, empresaId, owners, adminUserId, setAdminUserId, podeEditar, esperando } = escopo;
  const aviso = estadoDoBuffet(escopo);
  const qc = useQueryClient();
  const hoje = hojeIso();
  const anoAtual = Number(hoje.slice(0, 4));
  const mesAtual = Number(hoje.slice(5, 7));

  const { data: custos = [], isLoading: carregandoCustos } = useCustos(empresaId);
  const { data: receitas = [], isLoading: carregandoReceitas } = useReceitas(empresaId);
  const { data: configSalva } = useConfigFinanceiro(empresaId);
  const { data: lanc = LANCAMENTOS_VAZIO, isLoading: carregandoFolha } = useLancamentos(empresaId);

  const [ano, setAno] = useEstadoPersistente('fin.painel.ano', anoAtual);
  const [mes, setMes] = useEstadoPersistente('fin.painel.mes', mesAtual);
  const [parametros, setParametros] = useState(false);

  // Memoizado: sem isto o objeto nasce novo a cada render e todos os cálculos
  // abaixo (que dependem dele) rodariam de novo sem nada ter mudado.
  const config = useMemo<ConfigFinanceiro>(
    () => configSalva ?? { empresa_id: empresaId ?? '', ...CONFIG_PADRAO },
    [configSalva, empresaId],
  );

  useSetHeaderActions(
    <Button variant="outline" onClick={() => setParametros(true)} title="Margem de contribuição, dias produtivos, imposto…">
      <Settings2 className="h-4 w-4" />
      <span className="hidden sm:inline">Parâmetros</span>
    </Button>,
    [],
  );

  // ── Custos fixos ────────────────────────────────────────────────────────
  //
  // O MENSAL segue a folha do mês em foco (aquele mesmo seletor do termômetro):
  // é a conta de luz de dezembro que tem de entrar no ponto de equilíbrio de
  // dezembro. Enquanto o mês não for lançado — ou enquanto uma conta estiver
  // esperando a fatura — o número cai no valor de referência do cadastro, que é
  // exatamente o que este painel mostrava antes da folha existir.
  //
  // O ANUAL continua saindo do cadastro, de propósito: ele é o contrato (o que
  // a estrutura custa por ano), e é dele que sai a margem de despesa fixa e os
  // alertas de 40%/55%. Trocá-lo pela soma de doze folhas moveria esses alertas
  // de nível num buffet que ainda tem um mês lançado.
  const mesRef = `${ano}-${String(mes).padStart(2, '0')}`;
  const ativos = useMemo(() => custos.filter((c) => contaNoMes(c, hoje)), [custos, hoje]);
  const despesaFixaMensal = useMemo(
    () => despesaFixaDoMes(custos, mesRef, lanc), [custos, mesRef, lanc],
  );
  const despesaFixaAnual = useMemo(
    () => ativos.reduce((s, c) => s + Number(c.valor_anual || 0), 0), [ativos],
  );
  /** Contas na folha do mês esperando o valor chegar — o rodapé de honestidade. */
  const pendentes = useMemo(() => pendenciasDoMes(custos, mesRef, lanc), [custos, mesRef, lanc]);
  const mesLancado = mesAberto(mesRef, lanc);

  // ── Faturamento do ano escolhido ────────────────────────────────────────
  const anosComDado = useMemo(() => {
    const set = new Set<number>([anoAtual]);
    receitas.forEach((r) => set.add(Number(competencia(r).slice(0, 4))));
    return [...set].sort((a, b) => b - a);
  }, [receitas, anoAtual]);

  const doAno = useMemo(
    () => receitas.filter((r) => competencia(r).startsWith(String(ano))),
    [receitas, ano],
  );

  const faturamentoBrutoAnual = useMemo(
    () => doAno.reduce((s, r) => s + (r.parcelas ?? []).reduce((x, p) => x + Number(p.valor || 0), 0), 0),
    [doAno],
  );

  /*
    TRÊS LEITURAS do mesmo mês, porque são três perguntas diferentes.

      VENDIDO    — competência: as parcelas dos eventos que acontecem no mês.
                   É o tamanho da venda, não importa quando o dinheiro entra.

      A VENCER   — as parcelas cujo VENCIMENTO cai no mês, pagas ou não. É o
                   que aquele mês tinha para receber. Repartido pela origem:
                   parcela do evento do próprio mês, de evento já realizado
                   (a segunda parcela do casamento de junho) ou de evento que
                   ainda vem (o sinal da festa de dezembro).

      REALIZADO  — as MESMAS parcelas do "a vencer", separadas pelo que
                   aconteceu com elas: entrou, ainda está no prazo, ou venceu
                   e não entrou.

    As duas últimas somam igual de propósito: a terceira é a segunda vista pelo
    outro lado. É isso que faz a comparação valer — a diferença entre as duas
    barras não existe, o que muda é onde o vermelho aparece.
  */
  const porMes = useMemo(() => {
    const zeros = () => Array(12).fill(0) as number[];
    const vendido = zeros();
    const doMes = zeros();
    const deAnteriores = zeros();
    const deFuturos = zeros();
    const recebido = zeros();
    const noPrazo = zeros();
    const atrasado = zeros();

    receitas.forEach((r) => {
      const comp = competencia(r);
      const mesDoEvento = comp.slice(0, 7);

      (r.parcelas ?? []).forEach((p) => {
        const v = Number(p.valor || 0);
        if (comp.startsWith(String(ano))) vendido[Number(comp.slice(5, 7)) - 1] += v;

        // Daqui para baixo o mês é o do VENCIMENTO: é ele que diz em que mês
        // aquele dinheiro era esperado.
        if (!p.vencimento.startsWith(String(ano))) return;
        const i = Number(p.vencimento.slice(5, 7)) - 1;
        const mesDoVencimento = p.vencimento.slice(0, 7);

        if (mesDoEvento === mesDoVencimento) doMes[i] += v;
        else if (mesDoEvento < mesDoVencimento) deAnteriores[i] += v;
        else deFuturos[i] += v;

        // O teto no valor da parcela mantém as duas barras com a mesma altura
        // quando alguém paga um pouco a mais e arredonda para cima.
        const entrou = Math.min(v, recebidoDaParcela(p));
        recebido[i] += entrou;
        const resta = v - entrou;
        if (resta < 0.005) return;
        if (p.vencimento < hoje) atrasado[i] += resta;
        else noPrazo[i] += resta;
      });
    });

    const aVencer = doMes.map((x, i) => x + deAnteriores[i] + deFuturos[i]);
    return { vendido, aVencer, doMes, deAnteriores, deFuturos, recebido, noPrazo, atrasado };
  }, [receitas, ano, hoje]);

  // ── O painel do método (o bloco MFL da planilha) ────────────────────────
  /**
   * Ticket médio REAL do período — a referência de quem não informou um.
   *
   * Fica fora do `calcularPainel` porque o diálogo de parâmetros precisa dele
   * cru, para mostrar "o real do período é X" ao lado do campo em branco.
   */
  const ticketReal = doAno.length > 0 ? faturamentoBrutoAnual / doAno.length : null;

  const painel = useMemo(
    () => calcularPainel({
      despesaFixaMensal,
      despesaFixaAnual,
      faturamentoBrutoAnual,
      eventosNoPeriodo: doAno.length,
      config,
    }),
    [despesaFixaMensal, despesaFixaAnual, faturamentoBrutoAnual, doAno.length, config],
  );

  const faturadoNoMes = porMes.vendido[mes - 1] ?? 0;
  const coberturaPct = painel.pontoEquilibrio > 0
    ? (faturadoNoMes / painel.pontoEquilibrio) * 100
    : null;
  const faltaParaEquilibrio = Math.max(0, painel.pontoEquilibrio - faturadoNoMes);

  /*
    A BARRA DO MÊS repartida: o que paga a ESTRUTURA e o que passa dela.

    Ela dizia só "201% do ponto de equilíbrio", e porcentagem de um número que
    não está na frente não vira decisão. Repartida, a mesma barra responde as
    duas perguntas de quem olha: quanto disto era para manter a casa de pé, e
    quanto sobrou disso.

    E o que sobra NÃO é lucro: acima do equilíbrio cada real entra pela margem
    de contribuição, não inteiro. Com MC de 50%, os R$ 123 mil que passaram do
    equilíbrio viram R$ 55 mil de lucro — mostrar o excedente com nome de lucro
    dobraria o resultado do mês na cabeça de quem lê.

    O IMPOSTO entra antes da margem, e é onde esta linha estava errada.

    Ela fazia `faturado × MC − despesa fixa` e pulava a alíquota, enquanto o
    simulador e a meta de venda faziam `(faturado − imposto) × MC − despesa
    fixa`. As duas telas respondiam a mesma pergunta com números diferentes: o
    mês aparecia R$ 6 mil mais lucrativo aqui do que na simulação ao lado, e não
    havia como saber qual acreditar. O método trata a MC como percentual do
    faturamento LÍQUIDO — é por isso que a meta bruta divide a líquida por
    (1 − alíquota).
  */
  const mc = Number(config.margem_contribuicao_pct) / 100;
  const aliquota = Number(config.aliquota_imposto_pct) / 100;
  const estruturaCoberta = Math.min(faturadoNoMes, painel.pontoEquilibrio);
  const acimaDoEquilibrio = Math.max(0, faturadoNoMes - painel.pontoEquilibrio);
  const impostoDoMes = faturadoNoMes * aliquota;
  const lucroDoMes = (faturadoNoMes - impostoDoMes) * mc - despesaFixaMensal;
  /*
    O FATURADO REPARTIDO NO QUE ELE VIRA — e as quatro fatias fecham 100%.

    A barra mostrava duas partes ("estrutura" e "acima do equilíbrio"), e a
    segunda era faturamento, não dinheiro livre: mais da metade dela já tinha
    ido embora em custo variável e imposto antes de virar lucro. Quem olhava
    via 61% de barra clara e lia sobra.

    Agora cada real vendido aparece onde de fato foi parar: o que o evento
    custou para acontecer, o que o governo levou, o que manteve a casa de pé e
    o que sobrou. O custo variável sai por diferença — é o que a margem de
    contribuição não cobre — e por isso a soma fecha por construção.
  */
  const custoVariavelDoMes = Math.max(0, (faturadoNoMes - impostoDoMes) * (1 - mc));
  const estruturaNaBarra = Math.min(despesaFixaMensal, Math.max(0, faturadoNoMes - impostoDoMes - custoVariavelDoMes));
  const composicao = [
    { nome: 'custo variável', valor: custoVariavelDoMes, classe: 'bg-primary/25', texto: 'text-foreground/70' },
    { nome: 'imposto', valor: impostoDoMes, classe: 'bg-terracota', texto: 'text-white' },
    { nome: 'despesa fixa', valor: estruturaNaBarra, classe: 'bg-petrol', texto: 'text-white' },
    { nome: 'lucro líquido', valor: Math.max(0, lucroDoMes), classe: 'bg-lucro', texto: 'text-white' },
  ];
  const escalaBarra = Math.max(faturadoNoMes, painel.pontoEquilibrio, 1);
  /** Eventos com data no mês em foco — o "quantas festas deram esse número". */
  const eventosNoMes = useMemo(
    () => receitas.filter((r) => competencia(r).startsWith(mesRef)).length,
    [receitas, mesRef],
  );

  // ── Meta de lucro, editada no lugar ─────────────────────────────────────
  const [metaEditada, setMetaEditada] = useState<number | null>(null);
  const metaLucro = metaEditada ?? Number(config.meta_lucro_mensal ?? 0);
  const salvarMeta = async (v: number) => {
    if (!empresaId || !podeEditar || v === Number(config.meta_lucro_mensal ?? 0)) return;
    try {
      await salvarConfig(empresaId, { meta_lucro_mensal: v });
      qc.invalidateQueries({ queryKey: ['fin', 'config'] });
      setMetaEditada(null);
      toast.success('Meta de lucro atualizada');
    } catch (e) {
      toast.error((e as Error).message || 'Não foi possível salvar a meta');
    }
  };
  const comMeta = useMemo(
    () => calcularPainel({
      despesaFixaMensal,
      despesaFixaAnual,
      faturamentoBrutoAnual,
      eventosNoPeriodo: doAno.length,
      config: { ...config, meta_lucro_mensal: metaLucro },
    }),
    [despesaFixaMensal, despesaFixaAnual, faturamentoBrutoAnual, doAno.length, config, metaLucro],
  );

  // ── Riscos ──────────────────────────────────────────────────────────────
  const riscos = useMemo(
    () => avaliarRiscos({ receitas, hoje, painel, custos: ativos.length, config }),
    [receitas, hoje, painel, ativos.length, config],
  );

  // A folha entra no spinner junto com o resto: sem ela, `lanc` é o vazio e
  // TODO mês lançado se apresenta por meio segundo como "estimado pelo
  // cadastro" — um número errado e uma frase falsa, nos cartões que o gestor
  // decorou.
  const carregando = carregandoCustos || carregandoReceitas || carregandoFolha || esperando;
  const semNada = !carregando && ativos.length === 0 && receitas.length === 0;

  return (
    <div className="mx-auto max-w-7xl px-4 pb-8 md:px-8">
      <BarraFixa>
        <div className="flex flex-wrap items-center gap-3">
          {isAdmin && (
            <div className="shrink-0">
              <AdminUserPicker owners={owners} value={adminUserId} onChange={setAdminUserId} />
            </div>
          )}
          <Selecao
            value={String(ano)}
            onChange={(v) => setAno(Number(v))}
            options={anosComDado.map((a) => ({ value: String(a), label: String(a) }))}
            busca={false}
            icone={CalendarClock}
            title="Ano analisado"
            className="w-[128px] shrink-0"
          />
          {/*
            SÓ O MÊS, do mais recente para o mais antigo, e com busca.

            O ano saiu do rótulo: ele está no seletor colado à esquerda, e
            repeti-lo em cada uma das doze opções ("jan/26, fev/26…") só fazia a
            lista pedir mais largura para dizer doze vezes a mesma coisa.

            A ordem inverte porque a lista abre em cima do mês escolhido e quem
            mexe no painel está quase sempre olhando o mês corrente ou o
            seguinte — em ordem crescente eles ficavam no fim, atrás de uma
            rolagem. E a busca entra apesar de serem só doze: digitar "set" é
            mais rápido que percorrer a lista, e não custa nada a quem prefere
            clicar.
          */}
          <Selecao
            value={String(mes)}
            onChange={(v) => setMes(Number(v))}
            options={MESES_CURTOS
              .map((m, i) => ({ value: String(i + 1), label: m }))
              .reverse()}
            busca
            denso
            icone={Gauge}
            title="Mês do termômetro"
            className="w-[108px] shrink-0"
          />
          <Button
            variant="outline"
            onClick={() => setParametros(true)}
            className="ml-auto shrink-0 px-2.5 sm:px-4 lg:hidden"
            title="Parâmetros do painel"
          >
            <Settings2 className="h-4 w-4" />
            <span className="hidden sm:inline">Parâmetros</span>
          </Button>
        </div>
      </BarraFixa>

      {aviso ? aviso : carregando ? (
        <div className="flex min-h-[40vh] items-center justify-center">
          <div className="h-7 w-7 animate-spin rounded-full border-4 border-primary border-t-transparent" />
        </div>
      ) : semNada ? (
        <Vazio
          icone={Gauge}
          titulo="O painel liga com dois cadastros"
          descricao="Lance seus custos fixos e traga os eventos fechados para o faturamento — a cobrança começa antes da festa. Com isso o sistema já calcula ponto de equilíbrio, custo por dia produtivo e a meta de venda do mês."
          acao={(
            <div className="flex flex-wrap justify-center gap-2">
              <Button asChild><Link to="/financeiro/custos"><Receipt className="h-4 w-4" /> Custos fixos</Link></Button>
              <Button variant="outline" asChild><Link to="/financeiro/faturamento"><TrendingUp className="h-4 w-4" /> Faturamento</Link></Button>
            </div>
          )}
        />
      ) : (
        <div className="space-y-6">
          {/* ── 1. A realidade da empresa ─────────────────────────────── */}
          <Secao
            titulo={`A realidade em ${ano}`}
            dica="O retrato do ano: quanto entrou, quanto o imposto levou e quanto da sobra vai só para manter a estrutura de pé."
          >
            <div className="grid gap-3 [grid-template-columns:repeat(auto-fit,minmax(180px,1fr))]">
              <CartaoIndicador
                icone={TrendingUp}
                rotulo="Faturamento bruto"
                valor={brlCurto(painel.faturamentoBrutoAnual)}
                detalhe={`${doAno.length} faturamento(s) · média ${brlCurto(painel.faturamentoBrutoMensalMedio)}/mês`}
                dica="A soma de todas as parcelas dos faturamentos cujo evento caiu neste ano (regime de competência)."
              />
              <CartaoIndicador
                icone={Coins}
                rotulo="Faturamento líquido"
                valor={brlCurto(painel.faturamentoLiquidoAnual)}
                detalhe={`imposto de ${pct(Number(config.aliquota_imposto_pct))} = ${brlCurto(painel.impostoAnual)}`}
                dica="O bruto menos o imposto. É contra este número que a despesa fixa se compara — comparar com o bruto dá uma falsa sensação de folga."
              />
              <CartaoIndicador
                icone={Receipt}
                rotulo="Despesa fixa anual"
                valor={brlCurto(painel.despesaFixaAnual)}
                detalhe={`${ativos.length} custo(s) lançado(s)`}
                dica={(
                  <>
                    Tudo que a empresa paga no ano mesmo sem evento nenhum.
                    <br /><br />
                    Este vem do <strong>cadastro</strong> (o contrato de cada conta), não da
                    soma das folhas mensais: é o compromisso do ano, e é contra ele que a
                    margem de despesa fixa se mede.
                  </>
                )}
              />
              <CartaoIndicador
                icone={Scale}
                rotulo="Margem de despesa fixa"
                valor={pct(painel.margemDespesaFixaPct)}
                tom={tomDaMargem(painel.margemDespesaFixaPct)}
                detalhe="da receita líquida"
                dica="Quanto por cento do que sobra depois do imposto vai embora só para manter a porta aberta. Abaixo de 25% é confortável; acima de 40% a estrutura está pesada para o faturamento atual."
              />
            </div>
          </Secao>

          {/* ── Faturamento mês a mês ─────────────────────────────────── */}
          <Secao
            titulo={`Mês a mês de ${ano}`}
            dica="Três barras por mês, e cada uma responde uma pergunta diferente: o que foi VENDIDO para acontecer no mês, o que tinha A VENCER nele e o que de fato ACONTECEU com essas parcelas. O «i» de cada uma, na legenda embaixo do gráfico, explica em detalhe. Toque numa barra para ver os números. No celular aparecem cinco meses em volta do escolhido — troque o mês no seletor lá em cima para andar pelo ano."
          >
            <GraficoMeses
              meses={porMes}
              pontoEquilibrio={painel.pontoEquilibrio}
              mesDestaque={mes}
              onEscolherMes={setMes}
            />
          </Secao>

          {/* ── 2. O peso da estrutura ────────────────────────────────── */}
          <Secao
            titulo="O peso da estrutura"
            dica="A mesma despesa fixa, vista pelas unidades com que se toma decisão: por mês, por dia de operação e por hora de trabalho."
          >
            <div className="grid gap-3 [grid-template-columns:repeat(auto-fit,minmax(180px,1fr))]">
              <CartaoIndicador
                icone={Wallet}
                rotulo="Despesa fixa mensal"
                valor={brl(painel.despesaFixaMensal)}
                detalhe={rotuloMes(mesRef)}
                dica={(
                  <>
                    A despesa fixa do <strong>mês escolhido acima</strong>, com os custos de
                    outras frequências já convertidos (um seguro semestral de R$ 1.200 entra
                    como R$ 200).
                    <br /><br />
                    Quando a folha daquele mês foi lançada, este número é o que o buffet
                    realmente pagou. Enquanto não foi — ou enquanto uma conta espera a fatura —
                    ele usa o <strong>valor de referência</strong> do cadastro, nunca zero: um
                    mês pela metade não pode derrubar o ponto de equilíbrio.
                  </>
                )}
                rodape={(
                  /* O rodapé da honestidade: de onde saiu este número. Sem ele,
                     um mês estimado e um mês conferido teriam a mesma cara. */
                  <p className="text-[11.5px]">
                    {!mesLancado ? (
                      <Link to="/financeiro/custos" className="font-semibold text-primary hover:underline">
                        estimado pelo cadastro · lançar {rotuloMes(mesRef)} →
                      </Link>
                    ) : pendentes.length > 0 ? (
                      <Link to="/financeiro/custos" className="font-semibold text-amber-700 hover:underline dark:text-amber-400">
                        {pendentes.length} conta(s) ainda sem valor · completar →
                      </Link>
                    ) : (
                      <span className="text-success">folha de {rotuloMes(mesRef)} completa</span>
                    )}
                  </p>
                )}
              />
              <CartaoIndicador
                icone={CalendarClock}
                rotulo="Por dia produtivo"
                valor={brl(painel.custoPorDiaProdutivo)}
                detalhe={`${config.dias_produtivos} dias/mês`}
                dica="Quanto a estrutura consome por dia de operação. Um evento que ocupa dois dias precisa cobrir, no mínimo, dois desses."
              />
              <CartaoIndicador
                icone={Clock}
                rotulo="Por hora produtiva"
                valor={brl(painel.custoPorHoraProdutiva)}
                detalhe={`${config.horas_produtivas} h/dia`}
                dica="O mesmo custo por hora de trabalho — útil para precificar encomendas e serviços curtos."
              />
              <CartaoIndicador
                icone={Target}
                rotulo="Ponto de equilíbrio"
                valor={brl(painel.pontoEquilibrio)}
                tom="destaque"
                detalhe={`margem de contribuição ${pct(Number(config.margem_contribuicao_pct), 0)}`}
                dica="Despesa fixa mensal ÷ margem de contribuição. É o faturamento mínimo do mês para o resultado ficar em zero — abaixo disso o mês fecha no prejuízo, mesmo com caixa positivo."
              />
            </div>
          </Secao>

          {/* ── 3. Este mês se paga? ──────────────────────────────────── */}
          <Secao
            titulo={`${MESES_CURTOS[mes - 1]}/${ano} — o mês se paga?`}
            dica="Compara o que já está faturado no mês com o ponto de equilíbrio. Enquanto a barra não fecha, o mês está sendo pago pelo caixa dos outros. Depois que fecha, a legenda abre o caminho até o lucro: imposto, margem de contribuição e despesa fixa."
          >
            <div className="glass rounded-xl p-4">
              <div className="flex flex-wrap items-end justify-between gap-2">
                <div>
                  <p className="text-[11.5px] font-semibold uppercase tracking-wide text-muted-foreground">
                    Faturado no mês
                  </p>
                  <p className="text-[24px] font-bold leading-tight text-foreground">{brl(faturadoNoMes)}</p>
                </div>
                <div>
                  <p className="text-[11.5px] font-semibold uppercase tracking-wide text-muted-foreground">
                    Eventos no mês
                  </p>
                  <p className="text-[17px] font-bold leading-tight text-foreground">{eventosNoMes}</p>
                </div>
                <div className="text-right">
                  <p className="text-[11.5px] font-semibold uppercase tracking-wide text-muted-foreground">
                    Ponto de equilíbrio
                  </p>
                  <p className="text-[17px] font-bold leading-tight text-foreground">{brl(painel.pontoEquilibrio)}</p>
                </div>
              </div>

              {/*
                ENQUANTO O MÊS NÃO SE PAGA a barra é uma só, na cor da
                severidade: não há composição a mostrar quando o que existe
                ainda não cobre a estrutura, e quatro fatias ali só diriam
                "tudo isto foi embora".
              */}
              {faltaParaEquilibrio > 0 ? (
                <div className="mt-3 flex h-3 w-full overflow-hidden rounded-full bg-muted">
                  <div
                    className={cn(
                      'h-full transition-all',
                      (coberturaPct ?? 0) >= 70 ? 'bg-warning' : 'bg-destructive',
                    )}
                    style={{ width: `${(estruturaCoberta / escalaBarra) * 100}%` }}
                  />
                </div>
              ) : (
                /*
                  O PERCENTUAL VAI DENTRO da fatia, não numa legenda à parte.

                  Fatia estreita não recebe texto: abaixo de uns 7% o número não
                  cabe e sai cortado pela metade, o que é pior que não estar lá.
                  Nesses casos o valor continua no `title` e na legenda embaixo.
                */
                <div className="mt-3 flex h-7 w-full overflow-hidden rounded-lg bg-muted">
                  {composicao.map((p) => {
                    const parte = faturadoNoMes > 0 ? (p.valor / faturadoNoMes) * 100 : 0;
                    if (parte <= 0) return null;
                    return (
                      <div
                        key={p.nome}
                        className={cn(
                          'flex h-full items-center justify-center overflow-hidden transition-all',
                          p.classe,
                        )}
                        style={{ width: `${parte}%` }}
                        title={`${p.nome}: ${brl(p.valor)} (${pct(parte, 0)} do faturado)`}
                      >
                        {parte >= 7 && (
                          <span className={cn('text-[10.5px] font-bold tabular-nums', p.texto)}>
                            {pct(parte, 0)}
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              {/* A leitura das faixas, com o quadradinho de cada cor. */}
              {painel.pontoEquilibrio > 0 && faltaParaEquilibrio <= 0 && (
                <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[12px]">
                  {composicao.slice(0, 3).map((p) => (
                    <span key={p.nome} className="inline-flex items-center gap-1.5 text-muted-foreground">
                      <span className={cn('h-2.5 w-2.5 rounded-sm', p.classe)} />
                      {p.nome}
                      <strong className="tabular-nums text-foreground">{brl(p.valor)}</strong>
                    </span>
                  ))}
                  <span className="inline-flex items-center gap-1.5 text-muted-foreground">
                    <span className="h-2.5 w-2.5 rounded-sm bg-lucro" />
                    lucro líquido
                    <strong className={cn('tabular-nums', lucroDoMes >= 0 ? 'text-success' : 'text-destructive')}>
                      {brl(lucroDoMes)}
                    </strong>
                    <InfoDica rotulo="Sobre: lucro líquido">
                      O caminho inteiro, na ordem em que o dinheiro anda:
                      {' '}
                      <strong>{brl(faturadoNoMes)}</strong> faturados
                      {' '}− <strong>{brl(impostoDoMes)}</strong> de imposto ({pct(Number(config.aliquota_imposto_pct), 0)})
                      {' '}= {brl(faturadoNoMes - impostoDoMes)} líquidos;
                      {' '}× {pct(Number(config.margem_contribuicao_pct), 0)} de margem de contribuição
                      {' '}= {brl((faturadoNoMes - impostoDoMes) * mc)} para pagar a estrutura;
                      {' '}− {brl(despesaFixaMensal)} de despesa fixa
                      {' '}= <strong>{brl(lucroDoMes)}</strong>.
                      {' '}
                      Não confunda com o excedente do equilíbrio ({brl(acimaDoEquilibrio)}): aquilo é
                      faturamento, e mais da metade dele já foi gasta para entregar as festas.
                    </InfoDica>
                  </span>
                </div>
              )}

              <p className="mt-2 text-[13px] text-foreground">
                {painel.pontoEquilibrio <= 0 ? (
                  'Lance seus custos fixos para o sistema calcular o ponto de equilíbrio.'
                ) : faltaParaEquilibrio <= 0 ? (
                  <>
                    <strong className="text-success">Mês pago.</strong> A estrutura está coberta e o mês fechou em
                    {' '}{pct(coberturaPct, 0)} do ponto de equilíbrio
                    {eventosNoMes > 0 && <> com {eventosNoMes} evento(s)</>}. Tudo o que entrar a partir
                    daqui contribui para o lucro.
                  </>
                ) : (
                  <>
                    Faltam <strong>{brl(faltaParaEquilibrio)}</strong> para o mês se pagar
                    {painel.valorMedioEvento ? (
                      <> — cerca de <strong>{num(faltaParaEquilibrio / painel.valorMedioEvento)}</strong> evento(s) do seu ticket médio.</>
                    ) : '.'}
                  </>
                )}
              </p>
            </div>
          </Secao>

          {/* ── 4. Meta de faturamento lucrativo ──────────────────────── */}
          <Secao
            titulo="Meta de faturamento lucrativo"
            dica="O caminho do método: escolha quanto quer LUCRAR por mês e o sistema devolve quanto precisa vender (líquido e bruto) e quantos eventos isso significa."
          >
            <div className="glass space-y-4 rounded-xl p-4">
              <div className="flex flex-wrap items-center gap-3">
                <label className="flex min-w-[190px] flex-1 flex-col gap-1">
                  <span className="flex items-center gap-1 text-[12.5px] font-medium text-muted-foreground">
                    Quanto quero lucrar por mês
                    <InfoDica rotulo="Sobre a meta de lucro">
                      O lucro que deve sobrar DEPOIS de pagar a despesa fixa. É o único número desta seção
                      que você escolhe — todo o resto sai dele.
                    </InfoDica>
                  </span>
                  <CampoDinheiro
                    valor={metaLucro}
                    onChange={setMetaEditada}
                    onConfirmar={salvarMeta}
                    disabled={!podeEditar}
                  />
                </label>
                <div className="flex-1 text-[12.5px] text-muted-foreground">
                  Com {pct(Number(config.margem_contribuicao_pct), 0)} de margem de contribuição e{' '}
                  {pct(Number(config.aliquota_imposto_pct))} de imposto.
                </div>
              </div>

              <div className="grid gap-3 [grid-template-columns:repeat(auto-fit,minmax(180px,1fr))]">
                <CartaoIndicador
                  icone={PiggyBank}
                  rotulo="Resultado a alcançar"
                  valor={brl(comMeta.resultadoAAlcancar)}
                  detalhe="lucro + despesa fixa"
                  dica="A margem de contribuição do mês inteiro precisa cobrir isto: a despesa fixa mais o lucro desejado."
                />
                <CartaoIndicador
                  icone={Banknote}
                  rotulo="Meta de venda (líquida)"
                  valor={brl(comMeta.metaVendaLiquida)}
                  detalhe="já sem imposto"
                  dica="O quanto precisa entrar depois do imposto para a margem de contribuição dar o resultado acima."
                />
                <CartaoIndicador
                  icone={Target}
                  rotulo="Meta de venda (bruta)"
                  valor={brl(comMeta.metaVendaBruta)}
                  tom="destaque"
                  detalhe="é o que você cobra"
                  dica="O valor que precisa ser cobrado dos clientes — é este que se compara com o faturamento do mês."
                />
                <CartaoIndicador
                  icone={Sparkles}
                  rotulo="Eventos no mês"
                  valor={comMeta.eventosParaMeta != null ? num(comMeta.eventosParaMeta) : '—'}
                  detalhe={painel.valorMedioEvento ? `ticket de ${brlCurto(painel.valorMedioEvento)}` : 'informe um ticket médio'}
                  dica="Quantos eventos do seu ticket médio são necessários para bater a meta bruta. Ajuste o ticket em Parâmetros para simular outro patamar de venda."
                />
              </div>
            </div>
          </Secao>

          {/* ── 5. Simulação ──────────────────────────────────────────── */}
          <Secao
            titulo="Simulação"
            dica="Mexer aqui não grava nada: é o rascunho para testar cenários antes de decidir."
          >
            <Simulador
              despesaFixaMensal={painel.despesaFixaMensal}
              margemContribuicaoPct={Number(config.margem_contribuicao_pct)}
              aliquotaPct={Number(config.aliquota_imposto_pct)}
              ticketSugerido={painel.valorMedioEvento ?? 0}
              ticketReal={ticketReal}
              jaFaturadoNoMes={faturadoNoMes}
              rotuloMes={`${MESES_CURTOS[mes - 1]}/${ano}`}
            />
          </Secao>

          {/* ── 6. Riscos ─────────────────────────────────────────────── */}
          <Secao
            titulo="Riscos e alertas"
            dica="O que o método manda olhar antes que vire problema. Cada alerta some sozinho quando a causa é resolvida."
          >
            {riscos.length === 0 ? (
              <p className="rounded-xl border border-success/30 bg-success/[0.05] px-4 py-3 text-[13px] text-foreground">
                Nada acendendo por aqui. Continue lançando custos e faturamentos para o painel seguir enxergando.
              </p>
            ) : (
              <div className="space-y-2">
                {riscos.map((r) => (
                  <div
                    key={r.titulo}
                    className={cn(
                      'flex items-start gap-3 rounded-xl border px-3.5 py-3',
                      r.nivel === 'alto' ? 'border-destructive/30 bg-destructive/[0.05]' : 'border-warning/35 bg-warning/[0.06]',
                    )}
                  >
                    <TriangleAlert className={cn('mt-0.5 h-4 w-4 shrink-0', r.nivel === 'alto' ? 'text-destructive' : 'text-warning')} />
                    <div className="min-w-0 flex-1">
                      <p className="text-[13.5px] font-semibold text-foreground">{r.titulo}</p>
                      <p className="mt-0.5 text-[12.5px] text-muted-foreground">{r.texto}</p>
                    </div>
                    {r.link && (
                      <Link to={r.link.href} className="shrink-0 text-[12.5px] font-semibold text-primary hover:underline">
                        {r.link.rotulo}
                      </Link>
                    )}
                  </div>
                ))}
              </div>
            )}
          </Secao>
        </div>
      )}

      <ParametrosDialog
        open={parametros}
        onOpenChange={setParametros}
        empresaId={empresaId}
        config={configSalva}
        ticketReal={ticketReal}
        podeEditar={podeEditar}
      />
    </div>
  );
}

// ── Peças da tela ──────────────────────────────────────────────────────────

function Secao({
  titulo, dica, children,
}: { titulo: string; dica: string; children: React.ReactNode }) {
  return (
    <section className="space-y-2.5">
      <h2 className="flex items-center gap-1.5 text-[13px] font-bold uppercase tracking-wide text-muted-foreground">
        {titulo}
        <InfoDica rotulo={`Sobre: ${titulo}`}>{dica}</InfoDica>
      </h2>
      {children}
    </section>
  );
}

const tomDaMargem = (v: number | null) =>
  v == null ? 'neutro' as const
  : v <= 25 ? 'bom' as const
  : v <= 40 ? 'atencao' as const
  : 'ruim' as const;

interface MesesDoAno {
  vendido: number[];
  aVencer: number[];
  doMes: number[];
  deAnteriores: number[];
  deFuturos: number[];
  recebido: number[];
  noPrazo: number[];
  atrasado: number[];
}

/** Um pedaço de barra: quanto vale, de que cor é e como se chama no balão. */
interface Pedaco {
  valor: number;
  classe: string;
  nome: string;
}

/*
  Uma barra empilhada, de baixo para cima, na altura recebida.

  `forwardRef` e `...props` não são cerimônia: o balão de ajuda é um
  `TooltipTrigger asChild`, e o Radix precisa pendurar o ref e os eventos
  DIRETO neste span. Sem isso o React avisa que função não recebe ref e o balão
  fica sem âncora — abriria no canto da tela.

  E ela é filha DIRETA da linha de barras, sem invólucro: altura em % só
  resolve contra um pai de altura definida, e a linha é a única que tem uma.
*/
const PilhaBarra = forwardRef<
  HTMLSpanElement,
  { altura: number; total: number; partes: Pedaco[]; className?: string }
  & React.HTMLAttributes<HTMLSpanElement>
>(({ altura, total, partes, className, ...props }, ref) => (
  <span
    ref={ref}
    {...props}
    className={cn('flex flex-col-reverse overflow-hidden rounded-t transition-all', className)}
    style={{ height: `${altura}%` }}
  >
    {partes.map((x) => x.valor > 0 && (
      <span
        key={x.nome}
        className={x.classe}
        style={{ height: `${total > 0 ? (x.valor / total) * 100 : 0}%` }}
      />
    ))}
  </span>
));
PilhaBarra.displayName = 'PilhaBarra';

/*
  O balão de UMA barra: o total em cima, os pedaços embaixo, cada um com o
  quadradinho da própria cor.

  Substitui o `title` do navegador, que era um bloco de nove linhas cinzas para
  o mês inteiro — nele não cabe cor, e sem cor a pessoa tinha de adivinhar qual
  linha correspondia a qual faixa da barra que estava olhando. Aqui cada barra
  explica só a si mesma, e o quadradinho liga o número ao pedaço.
*/
function BalaoDaBarra({
  titulo, total, partes, aberto, onMudar, children,
}: {
  titulo: string;
  total: number;
  partes: Pedaco[];
  /**
   * CONTROLADO de fora: no celular não existe hover, então o balão abre por
   * CLIQUE na barra — e só um de cada vez, o da coluna escolhida. O estado
   * mora no gráfico; aqui só se obedece. No desktop o hover continua
   * funcionando: o Radix pede para abrir/fechar via onMudar.
   */
  aberto: boolean;
  onMudar: (aberto: boolean) => void;
  children: ReactNode;
}) {
  // Pedaço zerado não vira linha: num balão de três, um "R$ 0,00" só ocupa
  // altura para dizer que não há nada ali.
  const comValor = partes.filter((x) => x.valor > 0.005);
  return (
    <Tooltip delayDuration={80} open={aberto} onOpenChange={onMudar}>
      <TooltipTrigger asChild>{children}</TooltipTrigger>
      <TooltipContent side="top" className="px-3 py-2">
        <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
          {titulo}
        </p>
        <p className="mt-0.5 text-[14.5px] font-bold tabular-nums text-foreground">{brl(total)}</p>
        {comValor.length > 0 && (
          <ul className="mt-1.5 space-y-0.5 border-t border-border/70 pt-1.5">
            {comValor.map((x) => (
              <li key={x.nome} className="flex items-center gap-2 text-[12px]">
                <span className={cn('h-2.5 w-2.5 shrink-0 rounded-sm', x.classe)} />
                <span className="text-muted-foreground">{x.nome}</span>
                <span className="ml-auto pl-4 font-medium tabular-nums text-foreground">
                  {brl(x.valor)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </TooltipContent>
    </Tooltip>
  );
}

/*
  Barras mês a mês, em CSS — nenhuma biblioteca de gráfico para doze números.

  TRÊS barras por mês, lado a lado:

    1. o que foi VENDIDO para acontecer no mês;
    2. o que tinha A VENCER no mês, empilhado por origem;
    3. o que de fato ACONTECEU com essas mesmas parcelas.

  As duas últimas têm sempre a mesma altura — a terceira é a segunda vista pelo
  outro lado. Ler as duas juntas responde a pergunta que nenhum total responde
  sozinho: "esperava receber tanto; de onde vinha, e quanto disso entrou?".
*/
function GraficoMeses({
  meses, pontoEquilibrio, mesDestaque, onEscolherMes,
}: {
  meses: MesesDoAno;
  pontoEquilibrio: number;
  mesDestaque: number;
  onEscolherMes: (m: number) => void;
}) {
  const { vendido, aVencer } = meses;

  /*
    O BALÃO ABERTO, um por vez, pela chave da barra ("8-vendido").

    No celular não há hover: tocar numa coluna abre o balão DELA (e só dela);
    tocar de novo fecha, tocar noutra troca. No desktop o hover continua
    mandando — o Radix pede abrir/fechar e o estado obedece.
  */
  const [balao, setBalao] = useState<string | null>(null);
  /*
    O toque decide por uma FOTO do estado tirada no pointerdown: o Radix fecha
    o balão no pointerdown do gatilho, antes do nosso click — sem a foto, o
    segundo toque na mesma coluna via o balão "já fechado" e reabria, e não
    havia como fechar tocando nela.
  */
  const balaoNoToque = useRef<string | null>(null);
  const cliqueNaColuna = (chave: string) =>
    setBalao(balaoNoToque.current === chave ? null : chave);

  /*
    NO CELULAR, cinco meses em volta do escolhido — não os doze.

    Doze meses × três barras dão trinta e seis barras numa tela de 375px: cada
    uma fica com uns três pixels, e três pixels não têm empilhamento visível.
    O ano inteiro virava textura, não gráfico.

    Cinco é a menor janela que ainda deixa comparar: o mês em foco, de onde ele
    veio e para onde vai. Nas pontas do ano ela desliza em vez de encolher —
    janeiro mostra jan–mai, dezembro mostra ago–dez —, porque cinco barras
    grandes valem mais que três centradas com espaço sobrando ao lado.

    O corte é por CSS (`hidden sm:flex`), e não por `slice`: assim o desktop
    continua com os doze sem a tela precisar saber em qual largura está. Mas a
    ESCALA precisa saber (`estreito`, abaixo): medir cinco meses visíveis
    contra o maior mês do ano — que pode estar fora da janela — encolhia as
    barras e pendurava a linha do equilíbrio num teto invisível.
  */
  const inicioJanela = Math.min(Math.max(mesDestaque - 1 - 2, 0), MESES_CURTOS.length - 5);
  const naJanela = (i: number) => i >= inicioJanela && i < inicioJanela + 5;

  // O MESMO corte do `sm:` do Tailwind — escala e CSS têm de concordar sobre
  // quais barras existem.
  const [estreito, setEstreito] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia('(max-width: 639.98px)');
    const sincronizar = () => setEstreito(mq.matches);
    sincronizar();
    mq.addEventListener('change', sincronizar);
    return () => mq.removeEventListener('change', sincronizar);
  }, []);

  const consideradas = estreito
    ? [...vendido, ...aVencer].filter((_, i) => naJanela(i % 12))
    : [...vendido, ...aVencer];
  /*
    8% DE FOLGA no teto: quando o ponto de equilíbrio é o maior valor do
    gráfico, a linha caía exatamente no topo e o selo "equilíbrio" vazava por
    cima do título da seção — pior no celular, onde cobria o cabeçalho. Com a
    folga a linha nunca encosta na borda; e se ainda ficar alta, o selo troca
    de lado e desce para baixo da linha (ver o render).
  */
  const teto = Math.max(...consideradas, pontoEquilibrio, 1) * 1.08;
  const alt = (v: number) => Math.max((v / teto) * 100, v > 0 ? 1.5 : 0);
  const alturaEquilibrio = pontoEquilibrio > 0 ? (pontoEquilibrio / teto) * 100 : null;

  return (
    <div className="glass rounded-xl p-3 sm:p-4">
      <div className="relative flex h-[168px] items-end gap-1.5 sm:gap-2.5">
        {/* A linha do ponto de equilíbrio atravessa o gráfico: uma barra abaixo
            dela é um mês que não se pagou, e isso se vê sem ler número. */}
        {alturaEquilibrio != null && alturaEquilibrio <= 100 && (
          <div
            className="pointer-events-none absolute inset-x-0 z-10 border-t border-dashed border-primary/60"
            style={{ bottom: `${alturaEquilibrio}%` }}
          >
            {/* Linha alta → o selo desce para BAIXO dela: em cima ele saía do
                gráfico e atropelava o título da seção. */}
            <span
              className={cn(
                'absolute right-0 rounded bg-primary/10 px-1 text-[9.5px] font-semibold text-primary',
                alturaEquilibrio > 86 ? 'top-0.5' : '-top-4',
              )}
            >
              equilíbrio
            </span>
          </div>
        )}

        {vendido.map((v, i) => {
          const destaque = mesDestaque === i + 1;
          const previsto = aVencer[i];
          const mesRotulo = MESES_CURTOS[i];
          const origens: Pedaco[] = [
            { valor: meses.doMes[i], classe: 'bg-primary', nome: 'de evento deste mês' },
            { valor: meses.deAnteriores[i], classe: 'bg-terracota', nome: 'de eventos anteriores' },
            { valor: meses.deFuturos[i], classe: 'bg-petrol', nome: 'de eventos futuros' },
          ];
          const situacoes: Pedaco[] = [
            { valor: meses.recebido[i], classe: 'bg-primary', nome: 'recebido' },
            { valor: meses.noPrazo[i], classe: 'bg-muted-foreground/25', nome: 'ainda no prazo' },
            { valor: meses.atrasado[i], classe: 'bg-destructive', nome: 'atrasado' },
          ];
          const vendidoPedaco: Pedaco[] = [
            { valor: v, classe: 'bg-primary/25', nome: 'evento no mês' },
          ];

          return (
            <button
              key={i}
              type="button"
              onClick={() => onEscolherMes(i + 1)}
              className={cn(
                'group relative h-full min-w-0 flex-1 flex-col justify-end',
                naJanela(i) ? 'flex' : 'hidden sm:flex',
              )}
            >
              <span
                className={cn(
                  'flex h-full w-full items-end justify-center gap-[2px] transition-opacity',
                  destaque ? 'opacity-100' : 'opacity-80 group-hover:opacity-100',
                )}
              >
                {/*
                  Cada coluna num invólucro COM o clique: é ele que abre o
                  balão daquela coluna (e só o dela) no celular, onde hover não
                  existe. O invólucro fica FORA do TooltipTrigger de propósito —
                  o Radix fecha o balão no clique do próprio gatilho, e como o
                  nosso handler roda depois (bolha), é a nossa palavra que fica.
                  O clique continua subindo até o botão do mês: tocar numa barra
                  também escolhe o mês, como a dica da seção promete.
                */}
                {/* 1. VENDIDO — a barra de referência, em âmbar apagado. */}
                <span
                  className="flex h-full w-1/3 items-end"
                  onPointerDownCapture={() => { balaoNoToque.current = balao; }}
                  onClick={() => cliqueNaColuna(`${i}-vendido`)}
                >
                  <BalaoDaBarra
                    titulo={`${mesRotulo} · vendido`} total={v} partes={[]}
                    aberto={balao === `${i}-vendido`}
                    onMudar={(ab) => setBalao((atual) => (ab ? `${i}-vendido` : atual === `${i}-vendido` ? null : atual))}
                  >
                    <PilhaBarra
                      className={cn('w-full', destaque && '[&>span]:bg-primary/40')}
                      altura={alt(v)}
                      total={v}
                      partes={vendidoPedaco}
                    />
                  </BalaoDaBarra>
                </span>

                {/* 2. A VENCER, por origem do evento. */}
                <span
                  className="flex h-full w-1/3 items-end"
                  onPointerDownCapture={() => { balaoNoToque.current = balao; }}
                  onClick={() => cliqueNaColuna(`${i}-vencer`)}
                >
                  <BalaoDaBarra
                    titulo={`${mesRotulo} · a vencer`} total={previsto} partes={origens}
                    aberto={balao === `${i}-vencer`}
                    onMudar={(ab) => setBalao((atual) => (ab ? `${i}-vencer` : atual === `${i}-vencer` ? null : atual))}
                  >
                    <PilhaBarra className="w-full" altura={alt(previsto)} total={previsto} partes={origens} />
                  </BalaoDaBarra>
                </span>

                {/* 3. REALIZADO — as mesmas parcelas, pelo que aconteceu. */}
                <span
                  className="flex h-full w-1/3 items-end"
                  onPointerDownCapture={() => { balaoNoToque.current = balao; }}
                  onClick={() => cliqueNaColuna(`${i}-realizado`)}
                >
                  <BalaoDaBarra
                    titulo={`${mesRotulo} · realizado`} total={previsto} partes={situacoes}
                    aberto={balao === `${i}-realizado`}
                    onMudar={(ab) => setBalao((atual) => (ab ? `${i}-realizado` : atual === `${i}-realizado` ? null : atual))}
                  >
                    <PilhaBarra className="w-full" altura={alt(previsto)} total={previsto} partes={situacoes} />
                  </BalaoDaBarra>
                </span>
              </span>
            </button>
          );
        })}
      </div>

      <div className="mt-1.5 flex gap-1.5 sm:gap-2.5">
        {MESES_CURTOS.map((m, i) => (
          <span
            key={m}
            className={cn(
              'min-w-0 flex-1 truncate text-center text-[10px] font-medium',
              naJanela(i) ? 'block' : 'hidden sm:block',
              mesDestaque === i + 1 ? 'text-primary' : 'text-muted-foreground',
            )}
          >
            {m}
          </span>
        ))}
      </div>

      {/*
        A legenda em TRÊS LINHAS, com o rótulo numa coluna fixa e as fichas na
        outra — sempre alinhadas. Na grade de três colunas cada grupo quebrava
        linha na própria largura e as fichas caíam desencontradas ("futuros"
        sozinho embaixo, "atrasado" noutra altura); em linhas, o olho desce
        pelos rótulos e lê as cores de cada barra na horizontal.
        Continua agrupada POR BARRA, e não como sete quadradinhos soltos: o
        âmbar aparece nas três, e é o rótulo que diz o que ele significa ali.
      */}
      <div className="mt-3 space-y-1.5 border-t border-border/60 pt-2.5 text-[11px] text-muted-foreground">
        <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1">
          <span className="inline-flex w-[104px] shrink-0 items-center gap-1 font-semibold uppercase tracking-wide text-foreground/70">
            1. Vendido
            <InfoDica rotulo="Sobre: vendido">
              As parcelas dos eventos que ACONTECEM neste mês, tenha o dinheiro entrado
              ou não. É o tamanho da venda do mês — a competência.
              {' '}
              É esta barra que a linha do ponto de equilíbrio corta: um casamento de
              junho parcelado até outubro paga a estrutura de junho, que é o mês em que
              a equipe trabalhou.
            </InfoDica>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm bg-primary/25" /> evento no mês
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1">
          <span className="inline-flex w-[104px] shrink-0 items-center gap-1 font-semibold uppercase tracking-wide text-foreground/70">
            2. A vencer
            <InfoDica rotulo="Sobre: a vencer">
              As parcelas com VENCIMENTO neste mês, pagas ou não: o que o mês tinha para
              receber. Ela quase nunca é igual à de vendas, porque o combinado se espalha
              em parcelas.
              {' '}
              As cores dizem de onde vinha cada pedaço: do evento do próprio mês, de festa
              que já aconteceu (parcela que ainda estava correndo) ou de festa que ainda
              vem (o sinal cobrado adiantado).
            </InfoDica>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm bg-primary" /> deste mês
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm bg-terracota" /> anteriores
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm bg-petrol" /> futuros
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1">
          <span className="inline-flex w-[104px] shrink-0 items-center gap-1 font-semibold uppercase tracking-wide text-foreground/70">
            3. Realizado
            <InfoDica rotulo="Sobre: realizado">
              As MESMAS parcelas da barra ao lado, separadas pelo que aconteceu com elas:
              entrou, ainda está no prazo, ou venceu e não entrou.
              {' '}
              Por isso as duas têm sempre a mesma altura — a terceira é a segunda vista
              pelo outro lado. O que muda entre elas é o tamanho do vermelho, e é ele que
              diz em que mês a cobrança ficou para trás.
            </InfoDica>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm bg-primary" /> recebido
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm bg-muted-foreground/25" /> no prazo
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm bg-destructive" /> atrasado
          </span>
        </div>
      </div>
    </div>
  );
}

/** "E se…?" — nada aqui é gravado. */
function Simulador({
  despesaFixaMensal, margemContribuicaoPct, aliquotaPct, ticketSugerido, ticketReal,
  jaFaturadoNoMes, rotuloMes,
}: {
  despesaFixaMensal: number;
  margemContribuicaoPct: number;
  aliquotaPct: number;
  ticketSugerido: number;
  /** O ticket REAL do período — a seta ao lado do campo traz este valor. */
  ticketReal: number | null;
  jaFaturadoNoMes: number;
  rotuloMes: string;
}) {
  const [lucro, setLucro] = useState(0);
  const [ticket, setTicket] = useState(ticketSugerido);
  const [eventos, setEventos] = useState(4);

  /*
    QUANTOS EVENTOS ainda faltam para o cenário.

    "Falta R$ 96.965,01" é uma quantia; "faltam 4 festas" é uma agenda — e é em
    agenda que se decide se dá tempo. Arredondado para cima pelo mesmo motivo
    do card ao lado: três festas e meia não existem, e três não chegam lá.

    Sem ticket informado não há como converter, e aí o card fica só no valor —
    inventar um número de eventos a partir de um ticket que ninguém deu seria
    dar precisão a um palpite.
  */
  const r = simular({
    despesaFixaMensal,
    margemContribuicaoPct,
    aliquotaPct,
    lucroDesejado: lucro,
    ticketMedio: ticket,
    eventosPlanejados: eventos,
    jaFaturado: jaFaturadoNoMes,
  });

  const eventosQueFaltam = ticket > 0
    ? Math.ceil(Math.max(0, r.diferencaParaOJaFaturado) / ticket)
    : null;

  return (
    /*
      FUNDO PRÓPRIO, em petróleo — a única cor fria da paleta.

      Todo o resto do painel é medição: números que vieram do que já aconteceu.
      Este bloco é a única coisa da tela que é RASCUNHO — mexer aqui não grava
      nada, e o que ele mostra é um cenário inventado. Com a mesma moldura de
      vidro dos outros, ele se lia como mais uma seção de dados, e um número
      simulado que passa por real é pior do que número nenhum.

      Sem `glass`: aquela classe define o próprio `background` e vem depois das
      utilitárias na folha de estilo, então um `bg-` aqui perderia a disputa —
      seria preciso um `!` para vencer, e é mais honesto não herdar o que não se
      quer.
    */
    <div className="space-y-4 rounded-xl border border-petrol/25 bg-petrol/[0.055] p-4">
      <div className="grid gap-3 sm:grid-cols-3">
        <label className="flex flex-col gap-1">
          <span className="text-[12.5px] font-medium text-muted-foreground">Quero lucrar</span>
          <CampoDinheiro valor={lucro} onChange={setLucro} />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-[12.5px] font-medium text-muted-foreground">Ticket médio do evento</span>
          <div className="flex items-center gap-2">
            <CampoDinheiro valor={ticket} onChange={setTicket} className="min-w-0 flex-1" />
            {/* A seta traz o ticket REAL do período para o campo — o mesmo
                atalho do diálogo de parâmetros. */}
            <TrazerTicketReal valor={ticketReal} valorAtual={ticket} onTrazer={setTicket} />
          </div>
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-[12.5px] font-medium text-muted-foreground">Eventos que consigo fazer</span>
          {/*
            INTEIRO, sempre: não existe meio casamento.

            `min`/`max` no HTML só valem na seta e no submit de formulário — e
            este campo não vive dentro de nenhum `<form>`. Quem digita 64,5 ou
            500 passava direto, e o simulador respondia com o lucro de meio
            evento. A conta é feita no `onChange`, que é o único caminho pelo
            qual o valor entra.
          */}
          <input
            type="number" min={0} max={200} step={1} inputMode="numeric"
            value={eventos}
            onChange={(e) => {
              const n = Math.trunc(Number(e.target.value));
              setEventos(Number.isFinite(n) ? Math.min(200, Math.max(0, n)) : 0);
            }}
            className="glass-input w-full rounded-lg px-3 py-2 text-right text-[13.5px] font-medium text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30"
          />
        </label>
      </div>

      <div className="grid gap-3 [grid-template-columns:repeat(auto-fit,minmax(190px,1fr))]">
        <CartaoIndicador
          icone={Target}
          rotulo="Preciso faturar"
          valor={brl(r.faturamentoNecessario)}
          detalhe="bruto no mês"
          dica="Para pagar a despesa fixa e ainda sobrar o lucro que você pediu."
        />
        {/*
          ARREDONDADO PARA CIMA, e inteiro: "12,7 eventos" não é uma coisa que
          se possa fazer, e 12 não chegam lá. A conta exata continua exata
          dentro de `simular()` — é só a leitura que assume o número que a
          pessoa consegue executar.
        */}
        <CartaoIndicador
          icone={Sparkles}
          rotulo="Eventos necessários"
          valor={r.eventosNecessarios != null ? String(Math.ceil(r.eventosNecessarios)) : '—'}
          detalhe={ticket > 0 ? `a ${brlCurto(ticket)} cada` : 'informe o ticket médio'}
          dica="O número de eventos, no ticket informado, para chegar ao faturamento acima. Arredondado para cima: um evento a menos não fecha a conta."
        />
        <CartaoIndicador
          icone={PiggyBank}
          rotulo={`Lucro com ${eventos} evento(s)`}
          valor={brl(r.lucroNoCenario)}
          tom={r.lucroNoCenario >= 0 ? 'bom' : 'ruim'}
          detalhe={r.lucroNoCenario >= 0 ? 'sobra depois da despesa fixa' : 'prejuízo no cenário'}
          dica="O caminho inverso: se você fizer exatamente esses eventos, é isto que sobra (ou falta) depois de pagar a estrutura."
        />
        <CartaoIndicador
          icone={AlertTriangle}
          rotulo={`Falta em ${rotuloMes}`}
          valor={brl(Math.max(0, r.diferencaParaOJaFaturado))}
          tom={r.diferencaParaOJaFaturado <= 0 ? 'bom' : 'atencao'}
          detalhe={
            r.diferencaParaOJaFaturado <= 0
              ? 'cenário já alcançado'
              : eventosQueFaltam != null
                ? `${eventosQueFaltam} evento(s) · já faturado ${brlCurto(jaFaturadoNoMes)}`
                : `já faturado ${brlCurto(jaFaturadoNoMes)}`
          }
          dica="Descontando o que o mês já tem faturado, quanto ainda precisa entrar para o cenário simulado acontecer — e quantos eventos do ticket informado isso significa."
        />
      </div>
    </div>
  );
}

// ── Riscos ─────────────────────────────────────────────────────────────────

interface Risco {
  titulo: string;
  texto: string;
  nivel: 'alto' | 'medio';
  link?: { href: string; rotulo: string };
}

function avaliarRiscos({
  receitas, hoje, painel, custos, config,
}: {
  receitas: Receita[];
  hoje: string;
  painel: ReturnType<typeof calcularPainel>;
  custos: number;
  config: ConfigFinanceiro;
}): Risco[] {
  const lista: Risco[] = [];

  if (custos === 0) {
    lista.push({
      titulo: 'Nenhum custo fixo lançado',
      texto: 'Sem os custos fixos não há ponto de equilíbrio: o painel não consegue dizer se o mês se paga.',
      nivel: 'alto',
      link: { href: '/financeiro/custos', rotulo: 'Lançar' },
    });
  }

  // Inadimplência: parcelas vencidas sem baixa.
  const atrasadas = receitas.flatMap((r) => (r.parcelas ?? [])
    .filter((p) => statusDaParcela(p, hoje) === 'atrasado')
    .map((p) => ({ r, p })));
  // O que FALTA, não o valor cheio: a parcela vencida que já recebeu metade
  // deve metade, e cobrar o dobro no aviso de risco desmoraliza o aviso.
  const valorAtrasado = atrasadas.reduce((s, x) => s + faltaDaParcela(x.p), 0);
  if (valorAtrasado > 0) {
    lista.push({
      titulo: `${brl(valorAtrasado)} vencidos e não recebidos`,
      texto: `${atrasadas.length} parcela(s) passaram do vencimento sem baixa. Cobrança parada é a forma mais silenciosa de o lucro do mês virar prejuízo.`,
      nivel: valorAtrasado > painel.despesaFixaMensal ? 'alto' : 'medio',
      link: { href: '/financeiro/faturamento', rotulo: 'Ver' },
    });
  }

  // Evento perto de acontecer com pouco recebido — a regra de proteção do método.
  const em30dias = receitas.filter((r) => {
    if (!r.data_evento) return false;
    const dias = diasEntre(hoje, r.data_evento);
    if (dias < 0 || dias > 30) return false;
    const total = (r.parcelas ?? []).reduce((s, p) => s + Number(p.valor || 0), 0);
    const pago = recebidoDaReceita(r);
    return total > 0 && pago / total < 0.5;
  });
  if (em30dias.length > 0) {
    lista.push({
      titulo: `${em30dias.length} evento(s) em 30 dias com menos de 50% pago`,
      texto: `${em30dias.map((r) => r.descricao).slice(0, 3).join(', ')}${em30dias.length > 3 ? '…' : ''}. Realizar evento de cliente inadimplente é prejuízo quase certo — cobre antes da data.`,
      nivel: 'alto',
      link: { href: '/financeiro/faturamento', rotulo: 'Ver' },
    });
  }

  if (painel.margemDespesaFixaPct != null && painel.margemDespesaFixaPct > 40) {
    lista.push({
      titulo: `Estrutura consome ${pct(painel.margemDespesaFixaPct)} da receita líquida`,
      texto: 'Acima de 40% a operação fica sem fôlego: qualquer mês fraco vira prejuízo. Ou o faturamento sobe, ou a estrutura precisa enxugar.',
      nivel: painel.margemDespesaFixaPct > 55 ? 'alto' : 'medio',
    });
  }

  // Concentração: um cliente só respondendo por muito do faturamento.
  const porCliente = new Map<string, number>();
  let totalGeral = 0;
  receitas.forEach((r) => {
    const v = (r.parcelas ?? []).reduce((s, p) => s + Number(p.valor || 0), 0);
    totalGeral += v;
    const chave = r.cliente_nome || r.descricao;
    porCliente.set(chave, (porCliente.get(chave) ?? 0) + v);
  });
  const maior = [...porCliente.entries()].sort((a, b) => b[1] - a[1])[0];
  if (maior && totalGeral > 0 && receitas.length >= 4 && maior[1] / totalGeral > 0.4) {
    lista.push({
      titulo: `${Math.round((maior[1] / totalGeral) * 100)}% do faturamento vem de um cliente só`,
      texto: `“${maior[0]}” responde por boa parte de tudo. Perder um contrato assim derruba o ano inteiro — vale distribuir a carteira.`,
      nivel: 'medio',
    });
  }

  if (painel.valorMedioEvento == null) {
    lista.push({
      titulo: 'Sem ticket médio',
      texto: 'Ainda não há faturamento suficiente para calcular o valor médio de um evento. Informe um em Parâmetros para o painel converter as metas em número de eventos.',
      nivel: 'medio',
    });
  }

  if (Number(config.margem_contribuicao_pct) >= 80) {
    lista.push({
      titulo: 'Margem de contribuição otimista',
      texto: `${pct(Number(config.margem_contribuicao_pct), 0)} significa dizer que quase nada do preço é custo variável do evento. Se o número não veio da sua planilha de custo, o ponto de equilíbrio está sendo subestimado.`,
      nivel: 'medio',
    });
  }

  return lista;
}

/** Dias entre duas datas ISO (positivo quando `ate` é depois de `de`). */
function diasEntre(de: string, ate: string): number {
  const a = new Date(`${de}T00:00:00`);
  const b = new Date(`${ate}T00:00:00`);
  return Math.round((b.getTime() - a.getTime()) / 86400000);
}

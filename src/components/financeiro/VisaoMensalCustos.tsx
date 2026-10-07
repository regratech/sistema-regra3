// Custos fixos MÊS A MÊS — a linha do tempo do que sai do caixa.
//
// A lista por categoria responde "quanto minha estrutura custa". Esta responde
// outra pergunta, que só aparece quando existe parcelamento: "em QUE MESES
// isso sai, e quando alivia?". Um curso em 7× muda a despesa fixa de sete meses
// e some no oitavo — numa tela de total único isso é invisível.
//
// Cada linha é um mês, e o que varia de um para o outro são as PARCELAS: a
// parte recorrente (aluguel, folha, contador) é a mesma todo mês, então ela
// aparece somada, e o detalhe fica para o que muda.
import { useMemo, useState } from 'react';
import { ChevronRight, Search, SquarePen, TrendingDown, TrendingUp } from 'lucide-react';
import { cn } from '@/lib/utils';
import { combinaAlgum } from '@/lib/texto';
import { useEstadoPersistente } from '@/hooks/use-estado-persistente';
import InfoDica from '@/components/InfoDica';
import { BotaoOrdemPadrao, compararPor, type Ordem } from '@/components/ThOrd';
import OrdenarColuna from '@/components/financeiro/OrdenarColuna';
import OrdenarPorMenu from '@/components/OrdenarPorMenu';
import { useOrdemTabela } from '@/hooks/use-ordem-tabela';
import {
  brl, ehParcelado, mesAberto, mesDe, parcelaNoMes, pendenciasDoMes, posicaoNoCiclo, rotuloMes,
  valorDoMes,
  type CustoFixo, type Lancamentos,
} from '@/lib/financeiro';

/*
  A ORDEM DOS MESES (06/10/2026, "fin.custos-mensal"). De partida, do mais novo
  para o mais velho, como sempre foi; ordenar pelo total responde de outro
  jeito a mesma pergunta da tela ("em que mês o caixa aperta?"). Só a exibição
  muda: a variação continua comparando cada mês com o anterior no calendário.
*/
type ColunaDosMeses = 'mes' | 'recorrente' | 'parcelado' | 'total' | 'variacao';
const ORDEM_DOS_MESES: Ordem<ColunaDosMeses> = { campo: 'mes', asc: false };
/** As colunas do cabeçalho, também no menu "Ordenar" do celular (lá o cabeçalho some). */
const COLUNAS_DOS_MESES: Array<{ id: ColunaDosMeses; label: string }> = [
  { id: 'mes', label: 'Mês' },
  { id: 'recorrente', label: 'Recorrente' },
  { id: 'parcelado', label: 'Parcelas' },
  { id: 'total', label: 'Total do mês' },
  { id: 'variacao', label: 'vs. anterior' },
];
const CAMPOS_DOS_MESES = COLUNAS_DOS_MESES.map((c) => c.id);

interface MesDaLinha {
  mes: string;
  recorrente: number;
  parcelado: number;
  total: number;
  /** Os parcelamentos que vencem neste mês, com o número da parcela. */
  parcelas: { custo: CustoFixo; n: number }[];
  /** Diferença para o mês anterior — é ela que mostra quando o caixa alivia. */
  variacao: number;
  /** O mês foi lançado (folha própria) ou ainda é estimativa do cadastro? */
  lancado: boolean;
  /** Contas na folha esperando valor — o mês está lançado pela metade. */
  faltando: number;
}

export default function VisaoMensalCustos({
  custos, meses, hoje, lanc, onLancarMes,
}: {
  custos: CustoFixo[];
  meses: string[];
  hoje: string;
  /** A folha de cada mês: é ela que faz esta tela mostrar variação REAL. */
  lanc: Lancamentos;
  /** Leva para a folha daquele mês — o clique natural em cima de um mês. */
  onLancarMes: (mes: string) => void;
}) {
  const mesAtual = mesDe(hoje);
  const [aberto, setAberto] = useEstadoPersistente<string | null>(
    'fin.meses.expandido', mesAtual,
  );
  /*
    A busca dentro do mês aberto.

    São quase trinta contas: quem abriu dezembro para entender de onde vem a
    diferença não quer rolar a lista até achar "Energia Elétrica". Zera ao
    trocar de mês — a pergunta é daquele mês, não do usuário.
  */
  const [busca, setBusca] = useState('');
  const { ordem, ordenar, personalizada, voltarAoPadrao } = useOrdemTabela<ColunaDosMeses>(
    'fin.custos-mensal', ORDEM_DOS_MESES, { validas: CAMPOS_DOS_MESES },
  );

  const linhas = useMemo<MesDaLinha[]>(() => {
    let anterior: number | null = null;
    let anteriorLancado = false;
    return meses.map((mes) => {
      let recorrente = 0;
      let parcelado = 0;
      const parcelas: { custo: CustoFixo; n: number }[] = [];

      custos.forEach((c) => {
        // `valorDoMes` (e não `custoNoMes`): antes da folha esta coluna só se
        // mexia quando uma parcela vencia. Agora ela mostra a conta de luz de
        // dezembro sendo o dobro da de março — que é o que dá sentido à tela.
        const v = valorDoMes(c, mes, lanc);
        if (v <= 0) return;
        if (ehParcelado(c.periodicidade)) {
          parcelado += v;
          const n = parcelaNoMes(c, mes);
          if (n) parcelas.push({ custo: c, n });
        } else {
          recorrente += v;
        }
      });

      const total = recorrente + parcelado;
      const lancado = mesAberto(mes, lanc);
      /*
        A variação só vale entre meses da MESMA procedência.

        Comparar um mês lançado (a luz que veio: R$ 1.900) com o seguinte, ainda
        estimado pelo cadastro (R$ 700), produzia uma seta verde de −R$ 1.200
        anunciando um alívio que não existe: o número inteiro é o artefato de o
        mês seguinte ainda não ter sido lançado. E ele se desfaria sozinho no
        dia em que a folha fosse feita.
      */
      const comparavel = anterior !== null && lancado === anteriorLancado;
      const variacao = comparavel ? total - (anterior as number) : 0;
      anterior = total;
      anteriorLancado = lancado;
      return {
        mes, recorrente, parcelado, total, parcelas, variacao, lancado,
        /*
          Só até o mês corrente: pendência é fatura que ainda não chegou, e
          nenhuma fatura de novembro deixou de chegar em agosto. Sem este
          corte, os doze meses à frente nasceriam todos com "faltam 7 contas".
        */
        faltando: mes <= mesDe(hoje) ? pendenciasDoMes(custos, mes, lanc).length : 0,
      };
    });
  }, [custos, meses, lanc, hoje]);

  /*
    AS CONTAS DE UM MÊS, para o painel que abre na linha.

    Antes o expandido mostrava só as parcelas e um link "custos recorrentes
    (27) →": para saber POR QUE dezembro pesa mais que novembro era preciso
    sair da tela. Agora ele lista o que está dentro do número, do maior para o
    menor — que é a ordem em que se procura de onde vem a diferença.

    Sem memo: um mês fica aberto de cada vez, e a conta é uma varredura de
    trinta contas.
  */
  /*
    A ORDEM DA EXIBIÇÃO, por cima do cálculo.

    O cálculo vai do passado para o futuro: é assim que cada linha sabe quanto
    foi o mês ANTERIOR a ela, que é de onde sai a coluna de variação. Ordenar
    só reordena as linhas já calculadas; inverter a conta faria a variação
    comparar com o mês seguinte e trocar o sinal de todas.
  */
  /*
    Cada coluna ordena pelo que ela MOSTRA: a célula de parcelas sem parcela e
    a variação zerada (inclusive a do mês sem com quem comparar) aparecem em
    branco, então contam como vazias e vão para o fim nas duas direções. Como
    zero, a variação em branco ficava no meio, entre as quedas e as altas.
  */
  const linhasEmOrdem = useMemo(() => {
    const valor: Record<ColunaDosMeses, (l: MesDaLinha) => string | number | null> = {
      mes: (l) => l.mes,
      recorrente: (l) => l.recorrente,
      parcelado: (l) => (l.parcelado > 0 ? l.parcelado : null),
      total: (l) => l.total,
      variacao: (l) => (l.variacao === 0 ? null : l.variacao),
    };
    return [...linhas].sort(compararPor(valor[ordem.campo], ordem.asc));
  }, [linhas, ordem]);

  const itensDoMes = (m: string) => custos
    .map((c) => ({ custo: c, valor: valorDoMes(c, m, lanc), ciclo: posicaoNoCiclo(c, m) }))
    .filter((i) => i.valor > 0);

  return (
    <div className="space-y-3">
      <section className="glass overflow-hidden rounded-xl">
        {/*
          Cabeçalho de tabela com CÉLULAS de verdade — as mesmas da folha do
          mês: fundo sólido, divisórias verticais chegando às bordas da linha e
          rótulo centrado. As duas telas são a mesma planilha vista de dois
          jeitos, e cada uma com a sua moldura fazia parecerem dois sistemas.
        */}
        {/* `pr-11`: a faixa onde mora o lápis de cada linha. Ela existe no
            cabeçalho também, senão as colunas do cabeçalho e as das linhas
            terminariam em pontos diferentes. */}
        {/* Cada rótulo ordena as linhas por aquela coluna. O "Voltar à ordem
            padrão" mora na célula do mês, que é a única com folga: as outras
            têm a largura contada para o número.
            No CELULAR só a célula do mês fica, com o menu "Ordenar" no lugar
            dos rótulos que somem: a ordem guardada vale lá também, e sem o
            menu e o voltar não haveria como trocá-la nem desfazê-la. */}
        <header className="flex border-b border-border bg-muted md:grid md:grid-cols-[minmax(0,1fr)_124px_124px_136px_116px] md:items-stretch md:gap-0 md:pr-11">
          <span className="flex min-w-0 flex-1 items-center gap-1 px-3 py-1.5 sm:px-4">
            <OrdenarColuna campo="mes" ordem={ordem} onOrdenar={ordenar}>Mês</OrdenarColuna>
            {/* `-my-1.5`: o ícone é maior que a faixa e, sem isso, a engordava. */}
            <span className="-my-1.5 ml-auto shrink-0 md:hidden">
              <OrdenarPorMenu
                colunas={COLUNAS_DOS_MESES}
                ordenacao={{ colunaId: ordem.campo, direcao: ordem.asc ? 'asc' : 'desc' }}
                onOrdenar={(c) => ordenar(c as ColunaDosMeses)}
              />
            </span>
            <BotaoOrdemPadrao visivel={personalizada} onClick={voltarAoPadrao} className="h-6 w-6 md:ml-auto" />
          </span>
          <span className="hidden items-center justify-center gap-1 whitespace-nowrap border-l border-border px-2 py-2 md:flex">
            <OrdenarColuna campo="recorrente" ordem={ordem} onOrdenar={ordenar}>Recorrente</OrdenarColuna>
            <InfoDica rotulo="Sobre: recorrente">
              O que sai todo mês, com as contas de outras frequências já convertidas
              (um IPTU anual de R$ 1.200 entra como R$ 100). Esta parte não muda de
              mês para mês. Por isso ela aparece somada, sem detalhe.
            </InfoDica>
          </span>
          <span className="hidden items-center justify-center gap-1 whitespace-nowrap border-l border-border px-2 py-2 md:flex">
            <OrdenarColuna campo="parcelado" ordem={ordem} onOrdenar={ordenar}>Parcelas</OrdenarColuna>
            <InfoDica rotulo="Sobre: parcelas">
              As parcelas que vencem exatamente neste mês. É esta coluna que faz o
              total subir e descer. Ela zera quando o parcelamento acaba.
            </InfoDica>
          </span>
          <span className="hidden whitespace-nowrap border-l border-border px-3 py-2 text-center md:block">
            <OrdenarColuna campo="total" ordem={ordem} onOrdenar={ordenar}>Total do mês</OrdenarColuna>
          </span>
          <span className="hidden whitespace-nowrap border-l border-border px-3 py-2 text-center md:block">
            <OrdenarColuna campo="variacao" ordem={ordem} onOrdenar={ordenar}>vs. anterior</OrdenarColuna>
          </span>
        </header>

        {/* Zebrado no mesmo tom da folha. Em âmbar (bg-primary/10) ele
            competia com o mês em foco, que também é âmbar — duas ênfases
            iguais para coisas diferentes. */}
        <div className="divide-y divide-border/60 [&>*:nth-child(even)]:bg-muted/35">
          {/*
            De partida, DO MAIS NOVO PARA O MAIS VELHO, como o seletor de mês
            da folha; o cabeçalho troca a ordem (ver `linhasEmOrdem`).
          */}
          {linhasEmOrdem.map((l) => {
            const eHoje = l.mes === mesAtual;
            const passado = l.mes < mesAtual;
            const expandido = aberto === l.mes;

            return (
              <div key={l.mes} className={cn(passado && 'opacity-60')}>
                {/* `relative` aqui e não no invólucro de fora: lá ele abraçaria
                    o painel expandido junto, e o lápis (que se posiciona pelo
                    meio da altura) ia parar no meio da lista de contas. */}
                <div className="relative">
                <button
                  type="button"
                  onClick={() => { setBusca(''); setAberto(expandido ? null : l.mes); }}
                  className={cn(
                    'grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 px-3 py-2 text-left transition-colors hover:!bg-primary/[0.15] sm:px-4',
                    // `items-stretch` e sem padding no md: é o que faz as
                    // divisórias correrem a altura inteira da linha, como na folha.
                    'md:grid-cols-[minmax(0,1fr)_124px_124px_136px_116px] md:items-stretch md:gap-0 md:px-0 md:py-0 md:pr-11',
                    /*
                      O mês corrente em TERRACOTA, não no âmbar da marca.

                      O âmbar já é a cor dos selos, dos links e do valor
                      lançado desta mesma tela — mais um uso dele para dizer
                      "você está aqui" virava um destaque no meio de outros
                      quatro iguais. A terracota (`warning`) é a única outra
                      cor do sistema, e aqui ela não avisa de perigo: marca
                      posição, como a lombada de um livro aberto.
                    */
                    eHoje && 'border-l-[3px] border-warning bg-warning/[0.07]',
                  )}
                >
                  <span className="flex min-w-0 items-center gap-1.5 md:py-2 md:pl-4 md:pr-3">
                    <ChevronRight className={cn('h-4 w-4 shrink-0 text-muted-foreground transition-transform', expandido && 'rotate-90')} />
                    {/* `shrink-0`: o nome do mês é a identidade da linha e não
                        pode ser o primeiro a encolher quando os selos entram. */}
                    <span className="shrink-0 text-[13.5px] font-medium capitalize text-foreground">
                      {rotuloMes(l.mes)}
                    </span>
                    {eHoje && (
                      <span className="shrink-0 rounded-full bg-primary/15 px-1.5 py-0.5 text-[10px] font-semibold text-primary">
                        este mês
                      </span>
                    )}
                    {/* De onde vem o número da linha: da folha daquele mês ou
                        de uma estimativa pelo cadastro. Sem isto, um mês com a
                        luz de dezembro e um mês nunca lançado pareceriam ter a
                        mesma autoridade.
                        Nos meses FUTUROS o selo não aparece: ali estimar é o
                        certo, e marcar doze meses seguidos de "estimado" só
                        empurraria o nome do mês para fora da linha. */}
                    {(l.lancado || l.mes <= mesAtual) && (
                      <span
                        className={cn(
                          'shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-semibold',
                          !l.lancado ? 'bg-muted text-muted-foreground'
                            : l.faltando > 0 ? 'bg-amber-500/15 text-amber-700 dark:text-amber-400'
                            : 'bg-success/15 text-success',
                        )}
                        title={!l.lancado
                          ? 'Estimado pelo cadastro: este mês ainda não foi lançado'
                          : l.faltando > 0
                            ? `${l.faltando} conta(s) na folha ainda sem valor; elas entram pelo valor de referência`
                            : 'Todas as contas da folha têm valor'}
                      >
                        {!l.lancado ? 'estimado' : l.faltando > 0 ? `faltam ${l.faltando}` : 'lançado'}
                      </span>
                    )}
                  </span>

                  <span className="hidden text-right text-[13px] text-muted-foreground md:flex md:items-center md:justify-end md:border-l md:border-border md:px-3 md:py-2">
                    {brl(l.recorrente)}
                  </span>
                  <span className={cn(
                    'hidden text-right text-[13px] md:flex md:items-center md:justify-end md:border-l md:border-border md:px-3 md:py-2',
                    l.parcelado > 0 ? 'font-medium text-foreground' : 'text-muted-foreground/50',
                  )}>
                    {l.parcelado > 0 ? brl(l.parcelado) : ''}
                  </span>

                  <span className="text-right text-[13.5px] font-bold text-foreground md:flex md:items-center md:justify-end md:border-l md:border-border md:px-3 md:py-2">
                    {brl(l.total)}
                  </span>

                  {/* A variação é o ponto da tela: ela avisa em que mês a conta
                      alivia (ou aperta) sem obrigar a comparar dois números. */}
                  <span className="col-span-2 text-right text-[11.5px] md:col-span-1 md:flex md:items-center md:justify-end md:border-l md:border-border md:px-3 md:py-2 md:text-[12px]">
                    {l.variacao === 0 ? (
                      ''
                    ) : l.variacao < 0 ? (
                      /*
                        VERDE quando cai, VERMELHO quando sobe.

                        Os tokens do sistema não servem aqui: o "success" é
                        dourado e o "warning" é terracota — duas cores quentes
                        que, lado a lado numa coluna, não diziam qual delas era
                        a boa notícia. Despesa que sobe é a única leitura
                        universal de vermelho nesta tela.
                      */
                      <span className="inline-flex items-center gap-0.5 font-semibold text-emerald-600 dark:text-emerald-400">
                        <TrendingDown className="h-3.5 w-3.5" />{brl(l.variacao)}
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-0.5 font-semibold text-destructive">
                        <TrendingUp className="h-3.5 w-3.5" />+{brl(l.variacao)}
                      </span>
                    )}
                  </span>
                </button>

                {/*
                  EDITAR A FOLHA daquele mês, fechando a linha.

                  Fora do botão da linha e posicionado por cima dela: a linha
                  inteira é um botão (clicar em qualquer ponto abre e fecha o
                  mês), e botão dentro de botão é HTML inválido — o clique no
                  lápis abriria a folha e recolheria o mês ao mesmo tempo. A
                  faixa de 44px que ele ocupa está reservada no `pr-11` da
                  linha e do cabeçalho, então ele não cobre número nenhum.

                  Só no desktop: no celular a linha é estreita e o lápis
                  cairia em cima do total. Lá ele continua na primeira linha do
                  painel aberto.
                */}
                <button
                  type="button"
                  onClick={() => onLancarMes(l.mes)}
                  title={`Editar a folha de ${rotuloMes(l.mes)}`}
                  className="absolute right-1.5 top-1/2 hidden h-7 w-7 -translate-y-1/2 items-center justify-center rounded-md text-primary transition-colors hover:bg-primary/10 md:inline-flex"
                >
                  <SquarePen className="h-4 w-4" />
                </button>
                </div>

                {expandido && (
                  <div className="space-y-1 border-t border-border/70 bg-background/40 px-4 py-2.5">
                    {/*
                      O painel é de LEITURA: ele responde "de onde vem este
                      número". Editar acontece na folha, e o link leva para
                      lá — um lápis por linha aqui abriria o cadastro de trinta
                      contas numa tela que existe para comparar meses.

                      A lista sai na mesma ordem da folha (o cadastro já vem
                      ordenado por nome): duas telas com as mesmas contas em
                      ordens diferentes obrigam a reprocurar cada uma.
                    */}
                    {/*
                      O atalho para a folha virou ÍCONE, na primeira linha do
                      painel — logo abaixo do nome do mês.

                      Ele não pôde subir para a linha do título: aquela linha
                      inteira é um botão (clicar em qualquer ponto dela abre e
                      fecha o mês), e botão dentro de botão é HTML inválido —
                      o clique no lápis abriria a folha e recolheria o mês ao
                      mesmo tempo.
                    */}
                    {/*
                      UMA LINHA só: o atalho para a folha, a busca e a
                      contagem. Eram duas, e a de cima ficava com um ícone
                      solto de um lado e um número solto do outro — duas
                      informações curtas ocupando uma faixa inteira.
                    */}
                    <label className="flex items-center gap-1.5 border-b border-border/60 pb-1.5">
                      {/* O lápis só no celular: no desktop ele mora no fim da
                          linha do mês, junto das colunas. */}
                      <button
                        type="button"
                        onClick={() => onLancarMes(l.mes)}
                        title={`Editar a folha de ${rotuloMes(l.mes)}`}
                        className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-primary transition-colors hover:bg-primary/10 md:hidden"
                      >
                        <SquarePen className="h-4 w-4" />
                      </button>
                      <Search className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                      <input
                        type="search"
                        value={busca}
                        onChange={(e) => setBusca(e.target.value)}
                        placeholder="Buscar conta…"
                        className={cn(
                          'w-full min-w-0 border-0 bg-transparent p-0 text-[12.5px] text-foreground',
                          'placeholder:text-muted-foreground focus:outline-none',
                          '[&::-webkit-search-cancel-button]:appearance-none',
                        )}
                      />
                      <span className="shrink-0 text-[11.5px] text-muted-foreground">
                        {itensDoMes(l.mes).length} conta(s)
                      </span>
                    </label>

                    {(() => {
                      const todas = itensDoMes(l.mes);
                      if (todas.length === 0) {
                        return (
                          <p className="text-[12.5px] text-muted-foreground">
                            Nenhuma conta pesa neste mês.
                          </p>
                        );
                      }
                      const itens = todas.filter((i) => combinaAlgum([i.custo.nome], busca));
                      if (itens.length === 0) {
                        return (
                          <p className="text-[12.5px] text-muted-foreground">
                            Nenhuma conta com esse nome neste mês.
                          </p>
                        );
                      }
                      return itens.map(({ custo, valor, ciclo }) => (
                        <div
                          key={custo.id}
                          className="flex items-center justify-between gap-3 text-[12.5px]"
                        >
                          <span className="min-w-0 truncate text-foreground">{custo.nome}</span>
                          <span className="flex shrink-0 items-center gap-2">
                            {/* A parcela da vez colada no valor, miúda e
                                apagada: ela explica o número ao lado sem
                                disputar leitura com ele — a mesma marca que a
                                folha usa na linha da conta. */}
                            {ciclo && (
                              <span className="tabular-nums text-[10.5px] font-medium text-muted-foreground/60">
                                {ciclo}
                              </span>
                            )}
                            <strong className="tabular-nums text-foreground">{brl(valor)}</strong>
                          </span>
                        </div>
                      ));
                    })()}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}

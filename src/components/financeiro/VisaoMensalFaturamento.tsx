// Faturamento MÊS A MÊS — a linha do tempo do dinheiro que entra.
//
// A lista por faturamento responde "como está a venda do casamento da Bianca".
// Esta responde outra pergunta, e é a que o dono do buffet faz no fim do mês:
// "vendi mais ou menos que no mês passado, e quanto de fato caiu na conta?".
//
// São três leituras do MESMO dinheiro, e a tela mostra as três lado a lado
// porque elas quase nunca coincidem:
//
//   FATURADO  — competência: parcelas dos eventos que acontecem no mês.
//   RECEBIDO  — caixa: o que entrou no mês, venha da festa que vier.
//   EM ABERTO — o que falta das parcelas que vencem no mês.
//
// Um casamento de junho parcelado até outubro fatura tudo em junho e pinga
// caixa em cinco meses. Numa tela de total único isso é invisível — e é
// exatamente a diferença entre "vendi bem" e "tenho dinheiro".
import { useMemo, useState } from 'react';
import { format, parseISO } from 'date-fns';
import { ChevronRight, Search, TrendingDown, TrendingUp } from 'lucide-react';
import { cn } from '@/lib/utils';
import { combinaAlgum } from '@/lib/texto';
import { useEstadoPersistente } from '@/hooks/use-estado-persistente';
import InfoDica from '@/components/InfoDica';
import {
  Dialog, DialogContent, DialogHeader, DialogTitle,
} from '@/components/ui/dialog';
import { BotaoOrdemPadrao, compararPor, type Ordem } from '@/components/ThOrd';
import OrdenarColuna from '@/components/financeiro/OrdenarColuna';
import OrdenarPorMenu from '@/components/OrdenarPorMenu';
import { useOrdemTabela } from '@/hooks/use-ordem-tabela';
import {
  brl, faltaDaParcela, mesDe, quitada, recebidoDaParcela, recebidoDaReceita, rotuloForma,
  rotuloMes, somarMesesAoMes, totalDaReceita,
  type Parcela, type Receita,
} from '@/lib/financeiro';

/*
  A ORDEM DOS MESES (06/10/2026, "fin.faturamento-mensal"). De partida, do mais
  novo para o mais velho, como sempre foi, e com os meses à frente guardados na
  faixa do topo. Só a exibição muda: a variação continua comparando cada mês
  com o anterior no calendário.
*/
type ColunaDosMeses = 'mes' | 'faturado' | 'recebido' | 'emAberto' | 'variacao';
const ORDEM_DOS_MESES: Ordem<ColunaDosMeses> = { campo: 'mes', asc: false };
/** As colunas do cabeçalho, também no menu "Ordenar" do celular (lá o cabeçalho some). */
const COLUNAS_DOS_MESES: Array<{ id: ColunaDosMeses; label: string }> = [
  { id: 'mes', label: 'Mês' },
  { id: 'faturado', label: 'Faturado' },
  { id: 'recebido', label: 'Recebido' },
  { id: 'emAberto', label: 'Em aberto' },
  { id: 'variacao', label: 'vs. anterior' },
];
const CAMPOS_DOS_MESES = COLUNAS_DOS_MESES.map((c) => c.id);

type Situacao = 'pago' | 'pendente' | 'atrasado';

/**
 * Em que pé está um faturamento.
 *
 * ATRASADO ganha de tudo: basta UMA parcela vencida em aberto para o cliente
 * precisar de cobrança, por mais que o resto já tenha entrado. Depois vem PAGO
 * (não deve nada) e, no meio, PENDENTE — ainda falta dinheiro, mas nenhum
 * prazo estourou.
 */
const situacaoDaReceita = (r: Receita, hoje: string): Situacao => {
  const parcelas = r.parcelas ?? [];
  if (parcelas.some((p) => faltaDaParcela(p) >= 0.005 && p.vencimento < hoje)) return 'atrasado';
  const total = totalDaReceita(r);
  if (total > 0 && recebidoDaReceita(r) + 0.005 >= total) return 'pago';
  return 'pendente';
};

/** O vencimento mais próximo que ainda tem dinheiro para entrar. */
const proximoVencimento = (r: Receita): string | null => {
  const abertas = (r.parcelas ?? []).filter((p) => faltaDaParcela(p) >= 0.005);
  if (abertas.length === 0) return null;
  return abertas.reduce((menor, p) => (p.vencimento < menor ? p.vencimento : menor), abertas[0].vencimento);
};

const CORES_SITUACAO: Record<Situacao, { rotulo: string; pilula: string }> = {
  // Verde/âmbar/vermelho literais, e não os tokens do sistema: o `success`
  // daqui é dourado e o `warning` é terracota — duas cores quentes que, lado a
  // lado numa coluna, não diziam qual era a boa notícia.
  pago: { rotulo: 'Pago', pilula: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400' },
  pendente: { rotulo: 'Pendente', pilula: 'bg-amber-500/15 text-amber-700 dark:text-amber-400' },
  atrasado: { rotulo: 'Atrasado', pilula: 'bg-destructive/15 text-destructive' },
};

interface MesDaLinha {
  mes: string;
  /** Competência: parcelas dos eventos que acontecem neste mês. */
  faturado: number;
  /** Caixa: o que entrou neste mês, de qualquer evento. */
  recebido: number;
  /** O que falta das parcelas que vencem neste mês. */
  emAberto: number;
  /** Parcelas vencidas e ainda em aberto — a cobrança parada deste mês. */
  atrasadas: number;
  /** Diferença de faturamento para o mês anterior. */
  variacao: number;
}

export default function VisaoMensalFaturamento({
  receitas, hoje,
}: {
  receitas: Receita[];
  hoje: string;
}) {
  const mesAtual = mesDe(hoje);
  const [aberto, setAberto] = useEstadoPersistente<string | null>(
    'fin.fat.mesExpandido', mesAtual,
  );
  /*
    A busca dentro do mês aberto.

    Um mês cheio tem dez, quinze faturamentos: quem abriu setembro para
    entender de onde vem o número não quer rolar a lista atrás de um nome. Zera
    ao trocar de mês — a pergunta é daquele mês, não do usuário.
  */
  const [busca, setBusca] = useState('');
  /*
    OS MESES À FRENTE começam recolhidos.

    A tabela vai do primeiro evento da base até o último, e o último costuma
    ser uma festa marcada para daqui a seis meses. Com tudo aberto, "este mês"
    — que é a linha que a pessoa veio ver — nascia no meio da tela, com meia
    dúzia de meses vazios por cima. Recolhidos, o topo da tabela é o presente,
    e o futuro fica a um clique de quem está fechando a agenda do ano.
  */
  const [futuroAberto, setFuturoAberto] = useEstadoPersistente('fin.fat.futuro', false);
  /** Faturamento aberto no resumo. Esta tela é de leitura: o popup também. */
  const [resumo, setResumo] = useState<Receita | null>(null);
  const { ordem, ordenar, personalizada, voltarAoPadrao } = useOrdemTabela<ColunaDosMeses>(
    'fin.faturamento-mensal', ORDEM_DOS_MESES, { validas: CAMPOS_DOS_MESES },
  );

  /*
    OS MESES DA TABELA vêm do próprio dado, e sem buracos.

    O intervalo vai do primeiro sinal de vida (o evento mais antigo, o
    vencimento mais antigo ou o pagamento mais antigo) até o último — e todo
    mês entre os dois entra, tenha movimento ou não. Um mês pulado faria a
    coluna de variação comparar setembro com julho sem avisar.
  */
  const meses = useMemo(() => {
    const datas: string[] = [];
    receitas.forEach((r) => {
      if (r.data_evento) datas.push(r.data_evento);
      (r.parcelas ?? []).forEach((p) => {
        datas.push(p.vencimento);
        (p.recebimentos ?? []).forEach((x) => datas.push(x.data));
      });
    });
    if (datas.length === 0) return [mesAtual];

    const ordenados = datas.map(mesDe).sort();
    // O mês corrente entra sempre: um buffet sem nada marcado para este mês
    // ainda precisa ver que este mês existe e está zerado.
    const inicio = ordenados[0] < mesAtual ? ordenados[0] : mesAtual;
    const fim = ordenados[ordenados.length - 1] > mesAtual ? ordenados[ordenados.length - 1] : mesAtual;

    const lista: string[] = [];
    for (let m = inicio; m <= fim; m = somarMesesAoMes(m, 1)) lista.push(m);
    return lista;
  }, [receitas, mesAtual]);

  const linhas = useMemo<MesDaLinha[]>(() => {
    let anterior: number | null = null;
    return meses.map((mes) => {
      let faturado = 0;
      let recebido = 0;
      let emAberto = 0;
      let atrasadas = 0;

      receitas.forEach((r) => {
        const doMes = r.data_evento ? mesDe(r.data_evento) === mes : false;
        (r.parcelas ?? []).forEach((p) => {
          if (doMes) faturado += Number(p.valor || 0);

          (p.recebimentos ?? []).forEach((x) => {
            if (mesDe(x.data) === mes) recebido += Number(x.valor || 0);
          });
          // Parcela sem histórico mas com baixa antiga (o formulário grava
          // `recebido_em` direto): conta pelo dia da baixa.
          if ((p.recebimentos ?? []).length === 0 && p.recebido_em && mesDe(p.recebido_em) === mes) {
            recebido += recebidoDaParcela(p);
          }

          if (mesDe(p.vencimento) === mes) {
            const resta = faltaDaParcela(p);
            emAberto += resta;
            if (resta >= 0.005 && p.vencimento < hoje) atrasadas += 1;
          }
        });
      });

      /*
        A variação compara FATURAMENTO com faturamento — competência com
        competência. Misturar com o caixa faria a seta subir num mês em que
        nada foi vendido, só porque entrou a parcela de um evento antigo.
      */
      const variacao = anterior === null ? 0 : faturado - anterior;
      anterior = faturado;
      return { mes, faturado, recebido, emAberto, atrasadas, variacao };
    });
  }, [receitas, meses, hoje]);

  const futuras = useMemo(() => linhas.filter((l) => l.mes > mesAtual), [linhas, mesAtual]);
  /*
    A ordem é só da exibição: o cálculo acima vai do passado para o futuro,
    que é como cada linha sabe o faturamento do mês anterior a ela.

    Cada coluna ordena pelo que ela MOSTRA: o valor zerado aparece em branco,
    então conta como vazio e vai para o fim nas duas direções. Como zero, o mês
    sem nada recebido subia para o topo no "Recebido" crescente, e a variação
    em branco ficava no meio, entre as quedas e as altas.
  */
  const visiveis = useMemo(() => {
    const valor: Record<ColunaDosMeses, (l: MesDaLinha) => string | number | null> = {
      mes: (l) => l.mes,
      faturado: (l) => (l.faturado > 0 ? l.faturado : null),
      recebido: (l) => (l.recebido > 0 ? l.recebido : null),
      emAberto: (l) => (l.emAberto > 0 ? l.emAberto : null),
      variacao: (l) => (l.variacao === 0 ? null : l.variacao),
    };
    return linhas
      .filter((l) => futuroAberto || l.mes <= mesAtual)
      .sort(compararPor(valor[ordem.campo], ordem.asc));
  }, [linhas, futuroAberto, mesAtual, ordem]);

  /**
   * Os faturamentos de um mês, para o painel que abre na linha.
   *
   * Em ordem cronológica: dentro de um mês a pergunta é "que festas foram
   * essas", e a agenda é a ordem em que quem trabalha no buffet as lembra.
   */
  const eventosDoMes = (mes: string) => receitas
    .filter((r) => r.data_evento && mesDe(r.data_evento) === mes)
    .sort((a, b) => (a.data_evento ?? '').localeCompare(b.data_evento ?? ''));

  return (
    <section className="glass overflow-hidden rounded-xl">
      {/* Cada rótulo ordena as linhas por aquela coluna. O "Voltar à ordem
          padrão" mora na célula do mês, que é a única com folga.
          No CELULAR só a célula do mês fica, com o menu "Ordenar" no lugar
          dos rótulos que somem: a ordem guardada vale lá também, e sem o menu
          e o voltar não haveria como trocá-la nem desfazê-la. */}
      <header className="flex border-b border-border bg-muted md:grid md:grid-cols-[minmax(0,1fr)_130px_130px_130px_120px] md:items-stretch md:gap-0">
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
          <OrdenarColuna campo="faturado" ordem={ordem} onOrdenar={ordenar}>Faturado</OrdenarColuna>
          <InfoDica rotulo="Sobre: faturado">
            O que foi vendido para acontecer neste mês: a soma das parcelas dos
            faturamentos cujo evento cai aqui, independentemente de quando o dinheiro
            entra. É por esta coluna que a variação ao lado compara os meses.
          </InfoDica>
        </span>
        <span className="hidden items-center justify-center gap-1 whitespace-nowrap border-l border-border px-2 py-2 md:flex">
          <OrdenarColuna campo="recebido" ordem={ordem} onOrdenar={ordenar}>Recebido</OrdenarColuna>
          <InfoDica rotulo="Sobre: recebido">
            O dinheiro que caiu neste mês, venha do evento que vier (inclusive as
            parcelas recebidas pela metade, cada uma pelo que entrou). É o caixa: um
            mês pode faturar alto e receber pouco, e vice-versa.
          </InfoDica>
        </span>
        <span className="hidden items-center justify-center gap-1 whitespace-nowrap border-l border-border px-2 py-2 md:flex">
          <OrdenarColuna campo="emAberto" ordem={ordem} onOrdenar={ordenar}>Em aberto</OrdenarColuna>
          <InfoDica rotulo="Sobre: em aberto">
            O que ainda falta entrar das parcelas que vencem neste mês. Em meses que
            já passaram, este número é cobrança parada. O selo vermelho ao lado do
            mês diz quantas parcelas são.
          </InfoDica>
        </span>
        <span className="hidden whitespace-nowrap border-l border-border px-3 py-2 text-center md:block">
          <OrdenarColuna campo="variacao" ordem={ordem} onOrdenar={ordenar}>vs. anterior</OrdenarColuna>
        </span>
      </header>

      {/*
        A FAIXA DO FUTURO, no topo — onde os meses à frente estariam.

        Ela não é um filtro: os meses continuam calculados (a variação de
        setembro precisa do faturamento de agosto de qualquer jeito). É só a
        exibição que os guarda, e o resumo na própria faixa responde de fora o
        que a maioria vai perguntar: quanto já está vendido para frente.
      */}
      {futuras.length > 0 && (
        <button
          type="button"
          onClick={() => setFuturoAberto(!futuroAberto)}
          className="flex w-full items-center gap-2 border-b border-border/60 bg-muted/40 px-3 py-2 text-left text-[12.5px] transition-colors hover:bg-primary/[0.08] sm:px-4"
        >
          <ChevronRight className={cn('h-4 w-4 shrink-0 text-muted-foreground transition-transform', futuroAberto && 'rotate-90')} />
          <span className="font-medium text-foreground">
            {futuras.length} {futuras.length > 1 ? 'meses' : 'mês'} à frente
          </span>
          <span className="min-w-0 truncate text-muted-foreground">
            · {brl(futuras.reduce((t, l) => t + l.faturado, 0))} já vendidos
          </span>
          <span className="ml-auto shrink-0 text-[11.5px] text-muted-foreground">
            {futuroAberto ? 'recolher' : 'ver'}
          </span>
        </button>
      )}

      <div className="divide-y divide-border/60 [&>*:nth-child(even)]:bg-muted/35">
        {/*
          De partida, DO MAIS NOVO PARA O MAIS VELHO, como a tabela de custos.

          O cálculo continua indo do passado para o futuro: é assim que cada
          linha sabe quanto foi o mês ANTERIOR a ela, que é de onde sai a coluna
          de variação. Só a exibição segue o cabeçalho (ver `visiveis`).
        */}
        {visiveis.map((l) => {
          const eHoje = l.mes === mesAtual;
          const futuro = l.mes > mesAtual;
          const expandido = aberto === l.mes;
          const eventos = eventosDoMes(l.mes);

          return (
            <div key={l.mes} className={cn(futuro && 'opacity-70')}>
              <button
                type="button"
                onClick={() => { setBusca(''); setAberto(expandido ? null : l.mes); }}
                className={cn(
                  'grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 px-3 py-2 text-left transition-colors hover:!bg-primary/[0.15] sm:px-4',
                  'md:grid-cols-[minmax(0,1fr)_130px_130px_130px_120px] md:items-stretch md:gap-0 md:px-0 md:py-0',
                  // O mês corrente em terracota, como na tabela de custos: as
                  // duas telas se leem em sequência, e trocar a marca de "você
                  // está aqui" entre elas obrigaria a reaprender a tabela.
                  eHoje && 'border-l-[3px] border-warning bg-warning/[0.07]',
                )}
              >
                <span className="flex min-w-0 items-center gap-1.5 md:py-2 md:pl-4 md:pr-3">
                  <ChevronRight className={cn('h-4 w-4 shrink-0 text-muted-foreground transition-transform', expandido && 'rotate-90')} />
                  <span className="shrink-0 text-[13.5px] font-medium capitalize text-foreground">
                    {rotuloMes(l.mes)}
                  </span>
                  {eHoje && (
                    <span className="shrink-0 rounded-full bg-primary/15 px-1.5 py-0.5 text-[10px] font-semibold text-primary">
                      este mês
                    </span>
                  )}
                  {/* A cobrança parada do mês, no lugar em que a tabela de
                      custos põe "faltam 6": é a única coisa que se pede AÇÃO
                      olhando esta linha. */}
                  {l.atrasadas > 0 && (
                    <span
                      className="shrink-0 rounded-full bg-destructive/15 px-1.5 py-0.5 text-[10px] font-semibold text-destructive"
                      title={`${l.atrasadas} parcela(s) venceram neste mês e ainda não entraram por inteiro`}
                    >
                      {l.atrasadas} atrasada{l.atrasadas > 1 ? 's' : ''}
                    </span>
                  )}
                  {eventos.length > 0 && (
                    <span className="shrink-0 text-[11px] text-muted-foreground/70">
                      {eventos.length} evento{eventos.length > 1 ? 's' : ''}
                    </span>
                  )}
                </span>

                <span className="text-right text-[13.5px] font-bold text-foreground md:flex md:items-center md:justify-end md:border-l md:border-border md:px-3 md:py-2">
                  {l.faturado > 0 ? brl(l.faturado) : ''}
                </span>

                <span className={cn(
                  'hidden text-right text-[13px] md:flex md:items-center md:justify-end md:border-l md:border-border md:px-3 md:py-2',
                  l.recebido > 0 ? 'font-medium text-emerald-600 dark:text-emerald-400' : 'text-muted-foreground/50',
                )}>
                  {l.recebido > 0 ? brl(l.recebido) : ''}
                </span>

                <span className={cn(
                  'hidden text-right text-[13px] md:flex md:items-center md:justify-end md:border-l md:border-border md:px-3 md:py-2',
                  l.emAberto > 0
                    ? (l.atrasadas > 0 ? 'font-medium text-destructive' : 'text-muted-foreground')
                    : 'text-muted-foreground/50',
                )}>
                  {l.emAberto > 0 ? brl(l.emAberto) : ''}
                </span>

                {/*
                  VERDE quando SOBE, vermelho quando cai — o contrário da tabela
                  de custos, e de propósito: lá o número é despesa, aqui é
                  venda. A cor segue o que é boa notícia, não o sinal da conta.
                */}
                <span className="col-span-2 text-right text-[11.5px] md:col-span-1 md:flex md:items-center md:justify-end md:border-l md:border-border md:px-3 md:py-2 md:text-[12px]">
                  {l.variacao === 0 ? (
                    ''
                  ) : l.variacao > 0 ? (
                    <span className="inline-flex items-center gap-0.5 font-semibold text-emerald-600 dark:text-emerald-400">
                      <TrendingUp className="h-3.5 w-3.5" />+{brl(l.variacao)}
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-0.5 font-semibold text-destructive">
                      <TrendingDown className="h-3.5 w-3.5" />{brl(l.variacao)}
                    </span>
                  )}
                </span>
              </button>

              {expandido && (
                <div className="space-y-1 border-t border-border/70 bg-background/40 px-4 py-2.5">
                  {/* O painel é de LEITURA: ele responde "de onde vem este
                      número". Mexer num faturamento acontece na lista, que é
                      onde estão as parcelas e os botões. */}
                  <label className="flex items-center gap-1.5 border-b border-border/60 pb-1.5">
                    <Search className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                    <input
                      type="search"
                      value={busca}
                      onChange={(e) => setBusca(e.target.value)}
                      placeholder="Buscar faturamento…"
                      className={cn(
                        'w-full min-w-0 border-0 bg-transparent p-0 text-[12.5px] text-foreground',
                        'placeholder:text-muted-foreground focus:outline-none',
                        '[&::-webkit-search-cancel-button]:appearance-none',
                      )}
                    />
                    <span className="shrink-0 text-[11.5px] text-muted-foreground">
                      {eventos.length} faturamento(s)
                    </span>
                  </label>

                  {(() => {
                    if (eventos.length === 0) {
                      return (
                        <p className="text-[12.5px] text-muted-foreground">
                          Nenhum evento acontece neste mês.
                          {l.recebido > 0 && ' O que entrou aqui é parcela de evento de outro mês.'}
                        </p>
                      );
                    }
                    const itens = eventos.filter(
                      (r) => combinaAlgum([r.descricao, r.cliente_nome], busca),
                    );
                    if (itens.length === 0) {
                      return (
                        <p className="text-[12.5px] text-muted-foreground">
                          Nenhum faturamento com esse nome neste mês.
                        </p>
                      );
                    }
                    return itens.map((r) => {
                      const total = totalDaReceita(r);
                      const recebido = recebidoDaReceita(r);
                      const parcelas = r.parcelas ?? [];
                      const pagas = parcelas.filter((p) => quitada(p)).length;
                      const situacao = situacaoDaReceita(r, hoje);
                      const cor = CORES_SITUACAO[situacao];
                      const vence = proximoVencimento(r);
                      return (
                        /*
                          `w-full`: sem ele nada alinhava.

                          Um <button> não estica para preencher o pai — ele
                          encolhe até o conteúdo, mesmo com `display:grid`.
                          Cada linha montava então a própria grade, do tamanho
                          do próprio nome, e as colunas de todas elas caíam em
                          posições diferentes. A grade estava certa; faltava
                          dizer contra o quê medir.

                          UMA COLUNA POR INFORMAÇÃO no desktop: data da festa,
                          nome, situação, vencimento, parcelas e valor. No
                          celular elas não cabem, e aí a linha volta a ser
                          duas: nome em cima, o resto embaixo.
                        */
                        <button
                          key={r.id}
                          type="button"
                          onClick={() => setResumo(r)}
                          title={`Ver o resumo de ${r.descricao}`}
                          className={cn(
                            '-mx-1.5 grid w-full grid-cols-[42px_minmax(0,1fr)_auto] items-center gap-x-2 gap-y-0.5',
                            'rounded-md px-1.5 py-1 text-left text-[12.5px] transition-colors hover:bg-primary/[0.08]',
                            'sm:grid-cols-[46px_minmax(0,1fr)_78px_84px_38px_96px]',
                          )}
                        >
                          {/* 1. DATA DA FESTA. Dentro de um mês é por ela que
                              se procura: "a festa do dia 15" é como a pessoa
                              lembra do evento, não pelo nome do cliente. */}
                          <span className="tabular-nums text-muted-foreground">
                            {r.data_evento ? format(parseISO(r.data_evento), 'dd/MM') : ''}
                          </span>

                          {/* 2. NOME e cliente. */}
                          <span className="flex min-w-0 items-baseline gap-1.5">
                            <span className="min-w-0 truncate text-foreground">{r.descricao}</span>
                            {r.cliente_nome && (
                              <span className="hidden min-w-0 truncate text-[11px] text-muted-foreground sm:inline">
                                · {r.cliente_nome}
                              </span>
                            )}
                          </span>

                          {/*
                            3. SITUAÇÃO — pago, pendente ou atrasado.

                            A porcentagem sozinha dizia o quanto, nunca o quê:
                            "60%" pode ser um cliente em dia com a segunda de
                            cinco parcelas ou um que parou de pagar em março, e
                            os dois pedem contas diferentes.
                          */}
                          <span className="col-start-3 row-start-1 flex justify-end sm:justify-start">
                            <span className={cn('rounded-full px-1.5 py-0.5 text-[10px] font-semibold', cor.pilula)}>
                              {cor.rotulo}
                            </span>
                          </span>

                          {/*
                            4. VENCIMENTO da próxima parcela em aberto.

                            A data da primeira coluna é a da FESTA; esta é a do
                            dinheiro, e são as duas que a pessoa cruza ("o
                            evento é dia 29 e o cliente deve desde o dia 21").
                          */}
                          <span
                            className={cn(
                              'col-start-3 row-start-2 justify-self-end tabular-nums text-[10.5px] font-medium',
                              'sm:col-start-4 sm:row-start-1 sm:justify-self-start',
                              situacao === 'atrasado' ? 'text-destructive' : 'text-muted-foreground',
                            )}
                            title={vence
                              ? `Próxima parcela em aberto vence em ${format(parseISO(vence), 'dd/MM/yyyy')}`
                              : 'Nada em aberto'}
                          >
                            {vence
                              ? `${situacao === 'atrasado' ? 'venceu' : 'vence'} ${format(parseISO(vence), 'dd/MM')}`
                              : ''}
                          </span>

                          {/* 5. PARCELAS quitadas do total. */}
                          <span
                            className="hidden tabular-nums text-[10.5px] font-medium text-muted-foreground/60 sm:block sm:text-center"
                            title={`${pagas} de ${parcelas.length} parcela(s) quitada(s) · ${brl(recebido)} de ${brl(total)} recebido`}
                          >
                            {pagas}/{parcelas.length}
                          </span>

                          {/* 6. VALOR do faturamento. */}
                          <strong className="col-span-2 col-start-2 row-start-2 text-right tabular-nums text-foreground sm:col-span-1 sm:col-start-6 sm:row-start-1">
                            {brl(total)}
                          </strong>
                        </button>
                      );
                    });
                  })()}
                </div>
              )}
            </div>
          );
        })}
      </div>

      <ResumoDialog receita={resumo} hoje={hoje} onFechar={() => setResumo(null)} />
    </section>
  );
}

// ── O resumo de um faturamento ────────────────────────────────────────────
//
// A linha do painel diz "Atrasado 1/4": a pergunta seguinte é sempre "atrasado
// em quê?". Este popup responde sem tirar a pessoa da linha do tempo — a
// parcela que venceu, quanto dela entrou e em que dia.
//
// É de LEITURA, como a tela inteira. Mexer numa parcela acontece na aba
// Faturamentos, onde estão os botões; um popup que às vezes edita e às vezes
// não seria pior que dois popups.

function ResumoDialog({
  receita, hoje, onFechar,
}: {
  receita: Receita | null;
  hoje: string;
  onFechar: () => void;
}) {
  if (!receita) return <Dialog open={false} onOpenChange={onFechar}><DialogContent /></Dialog>;

  const parcelas = [...(receita.parcelas ?? [])].sort((a, b) => a.num - b.num);
  const total = totalDaReceita(receita);
  const recebido = recebidoDaReceita(receita);
  const falta = Math.max(0, total - recebido);
  const pct = total > 0 ? Math.round((recebido / total) * 100) : 0;
  const cor = CORES_SITUACAO[situacaoDaReceita(receita, hoje)];

  /** A situação de UMA parcela, com as mesmas três cores da lista. */
  const situacaoDaParcela = (p: Parcela): Situacao => {
    if (quitada(p)) return 'pago';
    return p.vencimento < hoje ? 'atrasado' : 'pendente';
  };

  return (
    <Dialog open onOpenChange={(aberto) => { if (!aberto) onFechar(); }}>
      <DialogContent className="glass-strong sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="pr-6 text-left text-[15px] leading-snug">
            {receita.descricao}
          </DialogTitle>
        </DialogHeader>

        <p className="-mt-1 text-[12.5px] text-muted-foreground">
          {receita.cliente_nome && <>{receita.cliente_nome} · </>}
          {receita.data_evento
            ? `evento em ${format(parseISO(receita.data_evento), 'dd/MM/yyyy')}`
            : 'sem data de evento'}
        </p>

        {/* Os três números do faturamento, na mesma ordem das colunas da
            tabela: vendido, entrou, falta. */}
        <div className="grid grid-cols-3 gap-px overflow-hidden rounded-lg border border-border bg-border text-center">
          {[
            { rotulo: 'Total', valor: brl(total), classe: 'text-foreground' },
            { rotulo: 'Recebido', valor: `${brl(recebido)} · ${pct}%`, classe: 'text-emerald-600 dark:text-emerald-400' },
            { rotulo: falta > 0.005 ? 'Falta' : 'Quitado', valor: falta > 0.005 ? brl(falta) : '', classe: falta > 0.005 ? 'text-destructive' : 'text-muted-foreground' },
          ].map((c) => (
            <div key={c.rotulo} className="bg-background/60 px-2 py-2">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">{c.rotulo}</p>
              <p className={cn('mt-0.5 text-[13px] font-bold tabular-nums', c.classe)}>{c.valor}</p>
            </div>
          ))}
        </div>

        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
            {parcelas.length} parcela{parcelas.length > 1 ? 's' : ''}
          </span>
          <span className={cn('rounded-full px-2 py-0.5 text-[11px] font-semibold', cor.pilula)}>
            {cor.rotulo}
          </span>
        </div>

        <ul className="max-h-[46vh] divide-y divide-border/60 overflow-y-auto rounded-lg border border-border bg-background/50">
          {parcelas.map((p) => {
            const sit = situacaoDaParcela(p);
            const cores = CORES_SITUACAO[sit];
            const entrou = recebidoDaParcela(p);
            const resta = faltaDaParcela(p);
            const historico = [...(p.recebimentos ?? [])].sort((a, b) => a.data.localeCompare(b.data));

            return (
              <li key={p.id} className="px-3 py-2 text-[12.5px]">
                <div className="flex items-center gap-2">
                  <span className={cn('flex h-5 w-5 shrink-0 items-center justify-center rounded text-[10px] font-bold', cores.pilula)}>
                    {p.num}
                  </span>
                  <span className="min-w-0 flex-1 truncate text-muted-foreground">
                    vence {format(parseISO(p.vencimento), 'dd/MM/yyyy')}
                  </span>
                  <span className={cn('shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-semibold', cores.pilula)}>
                    {cores.rotulo}
                  </span>
                  <span className="w-[86px] shrink-0 text-right font-semibold tabular-nums text-foreground">
                    {brl(Number(p.valor))}
                  </span>
                </div>

                {/* O extrato da parcela, recuado: é o detalhe do que entrou.
                    Some quando não entrou nada — uma lista vazia com título
                    seria mais linha do que informação. */}
                {historico.length > 0 && (
                  <ul className="mt-1 space-y-0.5 pl-7">
                    {historico.map((x) => (
                      <li key={x.id} className="flex items-center gap-2 text-[11.5px] text-muted-foreground">
                        <span className="tabular-nums">{format(parseISO(x.data), 'dd/MM/yyyy')}</span>
                        {x.forma && <span className="min-w-0 truncate">· {rotuloForma(x.forma)}</span>}
                        <span className="ml-auto shrink-0 tabular-nums">{brl(Number(x.valor))}</span>
                      </li>
                    ))}
                  </ul>
                )}

                {resta >= 0.005 && entrou > 0.005 && (
                  <p className="pl-7 pt-0.5 text-[11.5px] font-medium text-destructive">
                    falta {brl(resta)}
                  </p>
                )}
              </li>
            );
          })}
        </ul>
      </DialogContent>
    </Dialog>
  );
}

// A FOLHA DO MÊS — "vim lançar as contas de fevereiro".
//
// As outras duas visões da aba respondem sobre a ESTRUTURA ("quanto custa
// manter isto de pé", "em que meses o caixa alivia"). Esta responde sobre o
// MÊS: quais contas ele tem, quanto veio em cada uma, e o que ainda falta.
//
// O gesto que ela existe para servir é o do dia 5, com as faturas na mão:
// puxar o mês anterior, digitar os valores que chegaram, tirar o que não tem
// este mês e acrescentar o que apareceu. Antes disso, o sistema guardava UM
// valor por conta — e o ponto de equilíbrio de dezembro era calculado com a
// conta de luz de março.
//
// A regra que sustenta a tela inteira: conta na folha SEM valor cai no valor de
// referência, nunca em zero. Um mês pela metade não pode derrubar o ponto de
// equilíbrio e fazer o buffet fechar o mês achando que lucrou.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import {
  CalendarDays, ChevronDown, ChevronLeft, ChevronRight, ChevronsDownUp, ChevronsUpDown,
  CornerLeftDown, Eraser,
  ListPlus, Lock, LockOpen, Pencil, Plus, RotateCcw, Search, Settings2, StickyNote, X,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { combinaAlgum } from '@/lib/texto';
import { useEstadoPersistente } from '@/hooks/use-estado-persistente';
import {
  brl, custoNoMes, despesaFixaDoMes, ehParcelado, lancavel, linhaDoMes,
  mesAberto, mesAnterior, mesDe, mesesEntre, mesesParaSeletor, parcelaNoMes, removidasDoMes,
  rotuloMes,
  rotuloMesLongo, rotuloPeriodicidade, somarMesesAoMes, valorDoMes,
  dentroDaJanela, janelaDe, posicaoNoCiclo, rotuloJanela,
  type CategoriaCusto, type CustoFixo, type Lancamentos,
} from '@/lib/financeiro';
import {
  acrescentarNoMes, limparMes, removerDoMes, salvarCusto, salvarNotaDoMes, salvarValorDoMes,
} from '@/lib/financeiro-store';
import CampoDinheiro from '@/components/CampoDinheiro';
import InfoDica from '@/components/InfoDica';
import ConfirmDialog from '@/components/ConfirmDialog';
import InputDialog from '@/components/InputDialog';
import Selecao from '@/components/Selecao';
import { Button } from '@/components/ui/button';
import { BotaoOrdemPadrao, compararPor, type Ordem } from '@/components/ThOrd';
import OrdenarPorMenu from '@/components/OrdenarPorMenu';
import OrdenarColuna from '@/components/financeiro/OrdenarColuna';
import { useOrdemTabela } from '@/hooks/use-ordem-tabela';

/*
  A ORDEM DAS CONTAS dentro de cada categoria (06/10/2026, "fin.folha-do-mes").

  As categorias continuam na ordem do cadastro: quem ordena mexe nas contas
  DENTRO delas, e as congeladas continuam fechando cada categoria (ordenadas
  entre si pela mesma coluna). De partida, pelo nome, que é a ordem em que o
  cadastro sempre chegou.
*/
type ColunaDaFolha = 'nome' | 'valor' | 'anterior';
const ORDEM_DA_FOLHA: Ordem<ColunaDaFolha> = { campo: 'nome', asc: true };
const COLUNAS_DA_FOLHA: Array<{ id: ColunaDaFolha; label: string }> = [
  { id: 'nome', label: 'Conta' },
  { id: 'valor', label: 'Valor atual' },
  { id: 'anterior', label: 'Mês anterior' },
];
const CAMPOS_DA_FOLHA = COLUNAS_DA_FOLHA.map((c) => c.id);

/**
 * A lista nova na sequência em que ela JÁ estava na tela: quem estava fica onde
 * estava, e quem chegou entra no fim, na ordem nova. É o que segura a folha
 * parada enquanto alguém digita (ver `digitando`).
 */
function manterSequencia(nova: CustoFixo[], vista: string[] | undefined): CustoFixo[] {
  if (!vista) return nova;
  const posicao = new Map(vista.map((id, i) => [id, i]));
  const fim = vista.length;
  return [...nova].sort((a, b) => (posicao.get(a.id) ?? fim) - (posicao.get(b.id) ?? fim));
}

export default function LancamentoDoMes({
  custos, categorias, lanc, mes, onMes, hoje, empresaId, podeEditar,
  onNovoCusto, onGerenciar, onEditarCusto,
}: {
  custos: CustoFixo[];
  categorias: CategoriaCusto[];
  lanc: Lancamentos;
  /** Competência em foco (aaaa-mm). */
  mes: string;
  onMes: (m: string) => void;
  hoje: string;
  empresaId: string | null;
  podeEditar: boolean;
  /**
   * Abre o formulário de custo novo — a conta que ainda não existe no cadastro.
   * Com a categoria, o formulário já nasce nela.
   */
  onNovoCusto: (categoriaId?: string) => void;
  /** Abre o gerenciador de categorias e sub-custos. */
  onGerenciar: () => void;
  /** Abre o cadastro de um custo — é lá que se define a vigência. */
  onEditarCusto: (c: CustoFixo) => void;
}) {
  const qc = useQueryClient();
  /*
    O mês que JÁ PASSOU abre trancado.

    Não é permissão, é proteção contra o dedo: a folha de um mês fechado é
    histórico, e um clique errado no campo de valor reescreveria um número que
    ninguém tem mais como conferir. Destravar é um clique — e vale só enquanto
    a tela ficar naquele mês.
  */
  const [destravado, setDestravado] = useState(false);
  /*
    Até onde a lista de meses vai PARA A FRENTE.

    Um mês além do atual por padrão. Quem está planejando ("e se eu assinar
    isso em novembro?") acrescenta pelo próprio seletor, um de cada vez, e
    remove do mesmo jeito — sempre pela ponta, para a lista nunca ficar com
    buracos no meio.
  */
  const [aFrente, setAFrente] = useEstadoPersistente('fin.folha.aFrente', 1);
  /** Confirmação do "zerar o mês": apagar folha inteira não pede um clique só. */
  const [resetando, setResetando] = useState(false);
  /** Busca por nome, dentro da própria coluna CONTA. */
  const [busca, setBusca] = useState('');
  /**
   * Categorias EXPANDIDAS, por id. Ausente = recolhida.
   *
   * A folha abre fechada de propósito: de saída ela é um resumo de quatro
   * faixas com o total de cada grupo, e quem vem lançar abre o grupo que tem
   * conta na mão. Vinte e seis linhas abertas de uma vez empurram para fora da
   * tela justamente o cabeçalho que diz quanto falta.
   */
  const [abertos, setAbertos] = useEstadoPersistente<Record<string, boolean>>(
    'fin.folha.categorias', {},
  );
  const { ordem, ordenar, personalizada, voltarAoPadrao } = useOrdemTabela<ColunaDaFolha>(
    'fin.folha-do-mes', ORDEM_DA_FOLHA, { validas: CAMPOS_DA_FOLHA },
  );

  const anterior = mesAnterior(mes);
  const ehOMesVigente = mes === mesDe(hoje);
  const anteriorAberto = mesAberto(anterior, lanc);
  /** Mês que já acabou: histórico, e por isso trancado até alguém destravar. */
  const passado = mes < mesDe(hoje);
  /** Este mês aceita digitação agora? */
  const editavel = podeEditar && (!passado || destravado);

  /**
   * As contas que a folha do mês comporta: mensal ativo E dentro da vigência.
   *
   * A janela entra aqui também, não só no cálculo: sem ela, "puxar" criava
   * linha para um aluguel que terminou em julho e a folha de agosto passava a
   * exibir uma conta que não existe mais — com campo para digitar valor nela.
   */
  const daFolha = useMemo(
    () => custos.filter((c) => lancavel(c) && dentroDaJanela(janelaDe(c), mes)),
    [custos, mes],
  );

  /**
   * O que NÃO entra na folha, mas continua pesando: as outras frequências (já
   * amortizadas) e os parcelamentos em curso. Some-los da tela faria o total
   * não bater com o do painel.
   */
  const rateadas = useMemo(
    () => custos
      .filter((c) => c.ativo && !lancavel(c) && custoNoMes(c, mes) > 0)
      .sort((a, b) => a.nome.localeCompare(b.nome)),
    [custos, mes],
  );

  const naFolha = useMemo(
    () => daFolha.filter((c) => linhaDoMes(c.id, mes, lanc)?.incluido !== false),
    [daFolha, mes, lanc],
  );

  const removidas = useMemo(() => removidasDoMes(daFolha, mes, lanc), [daFolha, mes, lanc]);

  const total = useMemo(() => despesaFixaDoMes(custos, mes, lanc), [custos, mes, lanc]);

  // O mês em foco entra na lista sempre: as setas ◀ ▶ andam livremente e, sem
  // isto, dois cliques em ▶ levavam para fora da faixa oferecida — a folha
  // mudava de mês e o seletor, que é o assunto da tela, exibia "Selecionar…".
  /*
    Até onde a lista chega DE FATO.

    O botão "acrescentar" é um dos caminhos; a seta ▶ é o outro, e ela leva
    para onde quiser. Sem contar a distância até o mês em foco, chegar a
    dezembro pela seta punha dezembro na lista e deixava outubro e novembro de
    fora — e o seletor passava a pular meses.
  */
  const alcance = Math.max(aFrente, mesesEntre(`${mesDe(hoje)}-01`, `${mes}-01`));
  const meses = useMemo(() => mesesParaSeletor(hoje, lanc, alcance), [hoje, lanc, alcance]);

  /*
    A PONTA da lista e o mês seguinte a ela.

    Só a ponta é removível, e só quando está vazia: tirar um mês com valores
    lançados o esconderia da tela sem apagar nada — o total do painel
    continuaria contando um mês que ninguém mais consegue abrir. Meses
    passados também não saem: eles são o histórico.
  */
  const pontaDaLista = somarMesesAoMes(mesDe(hoje), alcance);
  const proximoMes = somarMesesAoMes(mesDe(hoje), alcance + 1);
  const podeRemoverPonta = alcance > 1 && !mesAberto(pontaDaLista, lanc);

  const resetarMes = async () => {
    if (!empresaId) return;
    try {
      await limparMes(empresaId, mes);
      /*
        Resetar NÃO tira o mês da lista — quem tira é o "x" do seletor.

        A lista alcança um mês além do atual e mais os que têm valores. Um mês
        futuro que estava lá só por ter valores sumia no instante em que era
        zerado, levando junto a tela onde a pessoa acabou de clicar. Fixar o
        alcance até ele mantém a lista onde estava.
      */
      const distancia = mesesEntre(`${mesDe(hoje)}-01`, `${mes}-01`);
      if (distancia > 0) setAFrente((k) => Math.max(k, distancia));
      await qc.invalidateQueries({ queryKey: ['fin', 'custo-mes'] });
      toast.success(`${rotuloMes(mes)} resetado`, {
        description: 'Os valores digitados neste mês foram apagados. O cadastro continua igual.',
      });
    } catch (e) {
      toast.error((e as Error).message || 'Não foi possível resetar o mês');
    }
  };

  const acrescentarMes = () => setAFrente(Math.min(alcance + 1, 24));
  const removerPonta = () => {
    // Se a tela está justamente no mês que vai sumir, recua junto.
    if (mes === pontaDaLista) onMes(mesAnterior(pontaDaLista));
    setAFrente(Math.max(1, alcance - 1));
  };

  const acrescentar = async (custoId: string) => {
    if (!empresaId) return;
    const c = daFolha.find((x) => x.id === custoId);
    if (!c) return;
    try {
      // Conta que JÁ tem linha neste mês foi tirada daqui — devolvê-la não
      // pode apagar o valor que a pessoa digitou antes de tirar. Só a conta que
      // está entrando agora ganha um valor de partida.
      const jaTemLinha = !!linhaDoMes(c.id, mes, lanc);
      const ant = anteriorAberto ? linhaDoMes(c.id, anterior, lanc) : undefined;
      const partida = c.varia ? null : ant?.valor ?? Number(c.valor || 0);
      await acrescentarNoMes(empresaId, custoId, mes, jaTemLinha ? undefined : partida);
      await qc.invalidateQueries({ queryKey: ['fin', 'custo-mes'] });
      toast.success(`"${c.nome}" entrou em ${rotuloMes(mes)}`);
    } catch (e) {
      toast.error((e as Error).message || 'Não foi possível acrescentar');
    }
  };

  const remover = async (c: CustoFixo) => {
    if (!empresaId) return;
    try {
      await removerDoMes(empresaId, c.id, mes);
      await qc.invalidateQueries({ queryKey: ['fin', 'custo-mes'] });
      // Tirar é reversível: o valor digitado fica guardado na linha.
      toast.success(`"${c.nome}" saiu de ${rotuloMes(mes)}`, {
        // Mais tempo que o padrão: o aviso é o único caminho de volta imediato,
        // e quatro segundos não dão para ler a frase e decidir desfazer.
        duration: 8000,
        description: 'O cadastro e os outros meses não foram tocados.',
        action: { label: 'Desfazer', onClick: () => acrescentar(c.id) },
      });
    } catch (e) {
      toast.error((e as Error).message || 'Não foi possível remover');
    }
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

  /** O que a busca deixou na tela — é só isto que se RENDERIZA. */
  const visiveis = useMemo(
    () => naFolha.filter((c) => combinaAlgum([c.nome], busca)),
    [naFolha, busca],
  );
  const porCategoria = useMemo(() => agrupar(visiveis), [visiveis]);
  /** As congeladas de cada categoria, também recortadas pela busca. */
  const congeladasPorCategoria = useMemo(
    () => agrupar(rateadas.filter((c) => combinaAlgum([c.nome], busca))),
    [rateadas, busca],
  );
  /**
   * Todas as contas de cada categoria, sem a busca — é DELAS que sai o total do
   * cabeçalho. O número que manda no ponto de equilíbrio não pode encolher
   * porque alguém digitou na busca; quem avisa do recorte é a linha "mostrando
   * X de Y" logo abaixo do cabeçalho.
   *
   * Inclui as congeladas: com elas dentro da própria categoria, a soma dos
   * totais das faixas fecha exatamente com o "No mês" do topo — que era o que
   * o bloco solto no rodapé impedia.
   */
  const todasPorCategoria = useMemo(() => agrupar([...naFolha, ...rateadas]), [naFolha, rateadas]);
  const filtrando = visiveis.length !== naFolha.length;

  const comBloco = categorias.filter((c) => (
    (porCategoria.get(c.id)?.length ?? 0) + (congeladasPorCategoria.get(c.id)?.length ?? 0)
  ) > 0);

  /* Com a busca ligada, o bloco abre à força: recolhido, o resultado ficaria
     escondido atrás da faixa e pareceria que a busca não achou nada. */
  const categoriaAberta = (id: string) => filtrando || (abertos[id] ?? false);
  const alternarCategoria = (id: string) =>
    setAbertos((m) => ({ ...m, [id]: !(m[id] ?? false) }));

  /*
    Abrir tudo de uma vez.

    As categorias nascem recolhidas — quatro faixas com o total de cada uma
    cabem numa tela, trinta contas não. Mas quem veio lançar o mês quer as
    trinta abertas, e abrir uma a uma são quatro cliques toda vez que a tela
    carrega. O botão mora na última coluna do cabeçalho, em cima da coluna das
    ações: é a única célula do cabeçalho que não tinha conteúdo, e a seta ali
    fala da tabela inteira, do mesmo jeito que a seta de cada faixa fala
    daquela categoria.
  */
  const todasRecolhidas = comBloco.every((c) => !categoriaAberta(c.id));
  const alternarTodas = () =>
    setAbertos(Object.fromEntries(comBloco.map((c) => [c.id, todasRecolhidas])));
  const podeAcrescentar = removidas;

  /*
    A ORDEM É VIVA, menos enquanto alguém digita.

    Ordenada por "Valor atual", a coluna que manda na ordem é a mesma em que se
    digita: o valor grava ao sair do campo, e a conta pularia de lugar no meio
    do Tab para a próxima, levando a pessoa a digitar na linha errada. É a
    queixa de 15/09/2026 ("linha pulando enquanto digitava"). Com o foco num
    campo da folha, as contas ficam onde estavam; ao sair da folha, a ordem
    se refaz.
  */
  const [digitando, setDigitando] = useState(false);
  /** O invólucro das contas: é dentro dele que o foco segura a ordem. */
  const folhaRef = useRef<HTMLDivElement>(null);
  /*
    Parada só enquanto o foco está DE FATO na folha.

    O `digitando` desliga no blur, e a linha que some com o foco dentro (o X
    "Tirar de outubro" da própria linha) não dispara blur nenhum: a remoção não
    avisa, e o Firefox segue isso à risca. Sem esta conferência depois de cada
    pintura, a folha ficava parada até alguém entrar num campo e sair dele de
    novo. Antes da pintura (layout effect): a ordem velha não chega a piscar.
    Sem lista de dependências de propósito: a linha some numa pintura em que
    o `digitando` não mudou, e só desliga uma vez (não entra em laço).
  */
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useLayoutEffect(() => {
    if (digitando && !folhaRef.current?.contains(document.activeElement)) setDigitando(false);
  });
  /** Um clique para ordenar nunca acontece no meio da digitação. */
  const ordenarFolha = (campo: ColunaDaFolha) => {
    setDigitando(false);
    ordenar(campo);
  };
  /** A sequência que a tela mostrou por último, por categoria. */
  const sequenciaVista = useRef(new Map<string, string[]>());
  /*
    Cada coluna ordena pelo número que ela MOSTRA. A conta que varia e ainda
    não chegou aparece com o campo vazio, então conta como vazia e vai para o
    fim nas duas direções. "Mês anterior" repete a conta da LinhaDoMes (o mês
    passado, senão o cadastro); a congelada mostra o valor amortizado.
  */
  const comparar = useMemo(() => {
    const valor: Record<ColunaDaFolha, (c: CustoFixo) => string | number | null> = {
      nome: (c) => c.nome,
      valor: (c) => (lancavel(c) && c.varia && linhaDoMes(c.id, mes, lanc)?.valor == null
        ? null : valorDoMes(c, mes, lanc)),
      anterior: (c) => {
        if (!lancavel(c)) return valorDoMes(c, anterior, lanc);
        const doAnterior = linhaDoMes(c.id, anterior, lanc);
        return (doAnterior?.incluido ? doAnterior.valor : null) ?? Number(c.valor || 0);
      },
    };
    return compararPor(valor[ordem.campo], ordem.asc);
  }, [ordem, mes, anterior, lanc]);
  const editaveisEmOrdem = new Map<string, CustoFixo[]>();
  comBloco.forEach((cat) => {
    const nova = [...(porCategoria.get(cat.id) ?? [])].sort(comparar);
    editaveisEmOrdem.set(cat.id, digitando ? manterSequencia(nova, sequenciaVista.current.get(cat.id)) : nova);
  });
  useEffect(() => {
    sequenciaVista.current = new Map(
      [...editaveisEmOrdem].map(([cat, lista]) => [cat, lista.map((c) => c.id)]),
    );
  });

  return (
    <div className="space-y-3">
      {/* ── O CABEÇALHO DO MÊS ────────────────────────────────────────────
          Duas faixas claras, sem nada de escuro: a de cima navega e dá o total
          do mês; a de baixo diz de onde ele veio e quanto falta.

          A faixa de resumo genérica da aba (No mês · No ano · Por dia) some
          nesta visão de propósito: ela repetia o "No mês" com outro rótulo, e
          duas versões do mesmo número na mesma tela é como se instala a dúvida
          sobre qual dos dois está certo. */}
      <section className="glass overflow-hidden rounded-xl">
        {/* UMA linha, inclusive no celular: sem , com o seletor
            estreito e o rótulo "no mês" só a partir do sm. Quebrado em duas, o
            cabeçalho comia altura antes da primeira conta. */}
        <div className="flex items-center gap-x-2 border-b border-border px-3 py-2.5 sm:gap-x-3 sm:px-4">
          <div className="flex shrink-0 items-center gap-0.5 sm:gap-1">
            <button
              type="button"
              onClick={() => onMes(mesAnterior(mes))}
              title="Mês anterior"
              className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground sm:h-8 sm:w-8"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <Selecao
              value={mes}
              onChange={onMes}
              /*
                Duas marcas, e "ATUAL" ganha do "lançado" quando as duas caem
                no mesmo mês.

                Numa lista de doze nomes de mês, a pergunta que se faz primeiro
                é "onde eu estou?" — e ela se responde sozinha enquanto o mês
                corrente é o único lançado, que é o caso de todo buffet que
                acabou de começar. Some a coincidência (vira setembro, agosto
                continua lançado) e a lista deixa de dizer onde é hoje.

                O "atual" sai do `hoje` que a página já passa, então ele anda
                sozinho na virada do mês, sem ninguém precisar reconfigurar.

                Sem bolinha: a marca é a palavra na lista, e só ali — no botão
                fechado ela virava um ponto colorido sem legenda ao lado do
                nome do mês.
              */
              options={meses.map((m) => ({
                value: m,
                label: rotuloMesLongo(m),
                detalhe: m === mesDe(hoje) ? 'atual' : mesAberto(m, lanc) ? 'preenchido' : 'vazio',
                // O "x" só na PONTA, e só quando ela está vazia — ver acima.
                ...(m === pontaDaLista && podeRemoverPonta
                  ? {
                      onRemover: removerPonta,
                      removerTitulo: `Tirar ${rotuloMesLongo(m)} da lista`,
                    }
                  : {}),
              }))}
              /*
                Esticar a lista mora DENTRO dela: é ali que a pessoa descobre
                que outubro não está na lista, e é ali que ela quer resolver —
                não num botão fora, que só faria sentido para quem já sabia que
                o problema existia.
              */
              acoes={[{
                rotulo: `Acrescentar ${rotuloMesLongo(proximoMes)}`,
                icone: Plus,
                onSelecionar: acrescentarMes,
              }]}
              title="Mês da folha"
              // Canto de 4px, igual ao dos campos da folha — o seletor faz parte
              // da mesma planilha. `[&>span]:justify-center` centraliza o nome
              // do mês no espaço à esquerda da seta.
              className={cn(
                '!rounded-[4px] px-2 py-1.5 text-center font-semibold [&>span]:justify-center',
                'w-[124px] px-1.5 text-[13px] sm:w-[158px] sm:px-2 sm:text-[14.5px]',
                // Só o mês VIGENTE se destaca — escuro e em negrito. O que já
                // passou fica apagado e o que ainda vem, discreto: sem cor
                // nenhuma, o contraste sozinho diz se o que está na tela é o
                // mês corrente ou história.
                ehOMesVigente ? 'font-bold text-foreground'
                  : mes < mesDe(hoje) ? 'text-muted-foreground/60'
                  : 'text-muted-foreground',
              )}
            />
            <button
              type="button"
              onClick={() => onMes(somarMesesAoMes(mes, 1))}
              title="Próximo mês"
              className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground sm:h-8 sm:w-8"
            >
              <ChevronRight className="h-4 w-4" />
            </button>

            {/*
              A TRAVA DO MÊS ENCERRADO, na mesma linha do mês.

              Era uma faixa própria embaixo do cabeçalho, e faixa é o formato
              de aviso — ela anunciava com três linhas de tela algo que só
              importa quando a pessoa tenta digitar. Aqui o estado mora ao lado
              do mês a que ele pertence, e o "i" guarda a explicação em vez de
              ocupar a tela com ela (padrão do sistema).
            */}
            {/*
              TRAVA E RESETAR, os dois COLADOS na navegação do mês.

              Cheguei a reservar o espaço da trava nos meses em que ela não
              existe, para o resetar nunca mudar de lugar. O preço apareceu na
              tela: no mês corrente sobrava um vão de cento e poucos pixels e o
              botão de resetar ficava sozinho no meio do nada, longe do mês e
              longe do total. Entre um alvo que anda um pouco e um botão órfão
              no vazio, o vazio é pior.
            */}
            {passado && podeEditar && (
              <span className="flex shrink-0 items-center gap-1">
                <button
                  type="button"
                  onClick={() => setDestravado((v) => !v)}
                  title={destravado ? 'Voltar a bloquear este mês' : 'Habilitar a edição deste mês'}
                  className={cn(
                    'inline-flex h-7 shrink-0 items-center gap-1.5 rounded-md border px-2 text-[12px] font-medium transition-colors sm:h-8',
                    destravado
                      ? 'border-primary/40 bg-primary/[0.06] text-primary hover:bg-primary/10'
                      : 'border-border text-muted-foreground hover:bg-muted hover:text-foreground',
                  )}
                >
                  {destravado
                    ? <><LockOpen className="h-3.5 w-3.5" /> <span className="hidden sm:inline">Edição habilitada</span></>
                    : <><Lock className="h-3.5 w-3.5" /> <span className="hidden sm:inline">Habilitar edição</span></>}
                </button>
                <InfoDica rotulo="Sobre: mês encerrado" className="hidden sm:inline-flex">
                  {destravado
                    ? 'A edição deste mês está habilitada: o que você digitar agora sobrescreve os valores já registrados. Clique de novo para bloquear.'
                    : 'Este mês já acabou e os lançamentos dele estão bloqueados para preservar o histórico: um clique errado no campo de valor reescreveria um número que ninguém tem mais como conferir. Habilite a edição para corrigir algo.'}
                </InfoDica>
              </span>
            )}

            {/*
              VOLTAR PARA O MÊS CORRENTE — depois da trava, nunca antes.

              A ordem da faixa é fixa: habilitar à esquerda, resetar à direita.
              Este atalho entrou no meio deles, e não antes, porque a trava é a
              única que precisa estar sempre no mesmo lugar — ela some e volta
              conforme o mês, e um alvo que anda é pior que um alvo distante.

              A seta anda de um em um e a lista alcança treze meses: de
              dezembro de volta para agosto são quatro cliques ou uma parada no
              seletor. Só aparece quando há para onde voltar — no mês corrente
              seria um botão que não faz nada.
            */}
            {!ehOMesVigente && (
              <button
                type="button"
                onClick={() => onMes(mesDe(hoje))}
                title={`Ir para ${rotuloMesLongo(mesDe(hoje))}`}
                className="inline-flex h-7 shrink-0 items-center gap-1.5 rounded-md border border-border px-2 text-[12px] font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground sm:h-8"
              >
                <CalendarDays className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Mês atual</span>
              </button>
            )}

            {/*
              RESETAR O MÊS — o caminho de volta que faltava.

              Só aparece quando há o que apagar, e passa por confirmação:
              é a única ação da tela que joga fora o trabalho de uma sentada
              inteira.
            */}
            {editavel && mesAberto(mes, lanc) && (
              <span className="flex shrink-0 items-center gap-1">
                <button
                  type="button"
                  onClick={() => setResetando(true)}
                  title={`Resetar os lançamentos de ${rotuloMes(mes)}`}
                  className="inline-flex h-7 shrink-0 items-center gap-1.5 rounded-md border border-border px-2 text-[12px] font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground sm:h-8"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Resetar</span>
                </button>
                {/* Sem o "i" no celular: a faixa do mês tem 320px para o
                    seletor, duas setas, dois botões e o total. */}
                <InfoDica rotulo="Sobre: resetar o mês" className="hidden sm:inline-flex">
                  Apaga os valores digitados neste mês e as contas que você tirou
                  dele. Tudo volta ao ponto de partida, como se ninguém tivesse
                  mexido. O cadastro das contas não muda e os outros meses
                  também não. O mês continua na lista: quem o tira de lá é o "x"
                  do seletor.
                </InfoDica>
              </span>
            )}
          </div>

          {/* O total é o maior número da tela, mas por um degrau só: 17px
              contra os 13,5px da lista. Não precisa de fundo nem de caixa
              para ser o primeiro que o olho encontra. */}
          <div className="ml-auto flex shrink-0 items-baseline gap-1.5 text-right sm:gap-2">
            <span className="hidden text-[11.5px] text-muted-foreground sm:inline">
              no mês
            </span>
            <strong className="whitespace-nowrap text-[15px] font-bold leading-none tracking-tight text-foreground sm:text-[17px]">
              {brl(total)}
            </strong>
          </div>
        </div>

      </section>

      {daFolha.length === 0 && (
        <div className="glass rounded-xl px-3.5 py-6 text-center text-[13px] text-muted-foreground">
          Nenhuma conta para lançar neste mês. A folha é feita do que se paga
          <strong> mês a mês</strong>: as contas mensais e as parcelas em curso.
          As de outra frequência entram amortizadas, no bloco de baixo.
        </div>
      )}

      {/* ── A FOLHA ────────────────────────────────────────────────────────
          UMA tabela, com as categorias como faixas de seção dentro dela — e
          não quatro cartões, cada um repetindo o próprio cabeçalho de colunas.
          Quatro molduras para uma lista só era moldura demais para o pouco que
          separavam. */}
      {/* A tabela existe enquanto a FOLHA tem contas — não enquanto a busca
          tem resultado. Amarrada a `comBloco`, uma busca sem acerto derrubava a
          seção inteira junto com o próprio campo de busca, e a pessoa ficava
          sem como desfazer o filtro que ela mesma tinha acabado de digitar. */}
      {naFolha.length > 0 && (
        <section className="glass overflow-hidden rounded-xl">
          {/* O cabeçalho de colunas aparece UMA vez, no topo: sem ele o gestor
              tinha de deduzir pela forma qual é o campo que ele preenche e
              qual é o número que só informa. */}
          <div className="border-b border-border bg-muted md:grid md:grid-cols-[minmax(0,1fr)_168px_200px_104px] md:items-stretch md:gap-0">
            {/*
              A coluna CONTA é o próprio campo de busca. Com vinte e uma linhas,
              achar "gasolina" no meio delas é o gesto mais provável depois de
              digitar valores — e o rótulo "CONTA" não estava dizendo nada que a
              lista abaixo já não dissesse.

              Diferente das outras três células, esta aparece TAMBÉM no celular:
              é lá que rolar até a conta certa custa mais.
            */}
            <span className="flex items-center gap-2 px-3 py-1.5 md:pl-4 md:pr-3">
              <Search className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
              <input
                type="search"
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Escape' && busca) { e.preventDefault(); setBusca(''); } }}
                placeholder="Buscar conta…"
                title="Filtrar as contas desta folha pelo nome"
                className={cn(
                  'w-full min-w-0 border-0 bg-transparent p-0 text-[12px] text-foreground',
                  'placeholder:text-[11px] placeholder:uppercase placeholder:tracking-wide placeholder:text-muted-foreground',
                  'focus:outline-none [&::-webkit-search-cancel-button]:appearance-none',
                )}
              />
              {busca && (
                <button
                  type="button"
                  aria-label="Limpar busca"
                  title="Limpar busca"
                  onClick={() => setBusca('')}
                  className="shrink-0 rounded p-0.5 text-muted-foreground transition-colors hover:bg-background hover:text-foreground"
                >
                  <X className="h-3 w-3" />
                </button>
              )}

              {/*
                ORDENAR, colado na busca e em qualquer largura.

                A coluna CONTA não tem rótulo para clicar (o campo de busca é o
                rótulo dela), e no celular as outras colunas nem aparecem: o
                menu faz o papel dos cabeçalhos, com as mesmas três colunas.
                `-my-1.5`: o ícone é maior que o campo e, sem isso, engordava
                a faixa do cabeçalho.
              */}
              <span className="-my-1.5 shrink-0">
                <OrdenarPorMenu
                  colunas={COLUNAS_DA_FOLHA}
                  ordenacao={{ colunaId: ordem.campo, direcao: ordem.asc ? 'asc' : 'desc' }}
                  onOrdenar={(c) => ordenarFolha(c as ColunaDaFolha)}
                />
              </span>
              <BotaoOrdemPadrao visivel={personalizada} onClick={voltarAoPadrao} className="h-6 w-6" />

              {/*
                EXPANDIR/RECOLHER TODAS no celular.

                No desktop este botão mora na última coluna do cabeçalho, em
                cima da coluna das ações — mas ali é uma célula `hidden md:`,
                que no celular não existe. Aqui ele pega carona na linha da
                busca, que é a única faixa de largura inteira antes das
                categorias, e é onde o polegar já está.
              */}
              {comBloco.length > 0 && (
                <button
                  type="button"
                  onClick={alternarTodas}
                  title={todasRecolhidas ? 'Expandir todas as categorias' : 'Recolher todas as categorias'}
                  className="ml-1 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-background hover:text-foreground md:hidden"
                >
                  {todasRecolhidas
                    ? <ChevronsUpDown className="h-4 w-4" />
                    : <ChevronsDownUp className="h-4 w-4" />}
                </button>
              )}
            </span>
            {/* Rótulos CENTRALIZADOS na célula. O conteúdo abaixo mantém o
                alinhamento que cada tipo pede — dinheiro à direita, para os
                dígitos baterem coluna a coluna — mas o rótulo centrado se lê
                como título da coluna inteira, não como parte da primeira
                linha de dados. */}
            <span className="hidden border-l border-border px-2 py-2 text-center md:block">
              <OrdenarColuna campo="valor" ordem={ordem} onOrdenar={ordenarFolha}>Valor atual</OrdenarColuna>
            </span>
            {/*
              "Mês anterior" e não "referência": pelo contrato da folha, mês que
              ninguém lançou vale o valor de referência do cadastro — então o
              número desta coluna É quanto o mês passado vale, tenha ele folha
              própria ou não. Qual das duas origens está por trás fica no
              `title` de cada linha, para quem quiser conferir.
            */}
            <span className="hidden border-l border-border px-3 py-2 text-center md:block">
              <OrdenarColuna campo="anterior" ordem={ordem} onOrdenar={ordenarFolha}>Mês anterior</OrdenarColuna>
            </span>
            <span className="hidden border-l border-border md:flex md:items-center md:justify-center">
              {comBloco.length > 0 && (
                <button
                  type="button"
                  onClick={alternarTodas}
                  title={todasRecolhidas ? 'Expandir todas as categorias' : 'Recolher todas as categorias'}
                  className="inline-flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-background hover:text-foreground"
                >
                  {todasRecolhidas
                    ? <ChevronsUpDown className="h-4 w-4" />
                    : <ChevronsDownUp className="h-4 w-4" />}
                </button>
              )}
            </span>
          </div>

          {/* Com a busca ligada, a lista encolhe mas os totais NÃO: eles são a
              despesa fixa do mês, não a soma do que está na tela. Esta linha é
              o aviso de que a folha está recortada. */}
          {filtrando && (
            <p className="flex flex-wrap items-center gap-x-2 border-b border-border/70 px-3 py-1.5 text-[11.5px] text-muted-foreground sm:px-4">
              <span>
                Mostrando <strong className="text-foreground">{visiveis.length}</strong> de {naFolha.length} contas.
                Os totais continuam somando todas.
              </span>
              <button type="button" onClick={() => setBusca('')} className="font-semibold text-primary hover:underline">
                Limpar
              </button>
            </p>
          )}

          {filtrando && visiveis.length === 0 && (
            <p className="px-3 py-6 text-center text-[12.5px] text-muted-foreground sm:px-4">
              Nenhuma conta desta folha bate com “{busca}”.
            </p>
          )}

          {/* Quem vigia o foco para a ordem não mexer durante a digitação
              (ver `digitando`). O foco que só passa de um campo da folha para
              outro, ou para um botão da mesma folha, não conta como saída. */}
          <div
            ref={folhaRef}
            onFocus={(e) => { if (e.target instanceof HTMLInputElement) setDigitando(true); }}
            onBlur={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDigitando(false);
            }}
          >
          {comBloco.map((cat) => (
            <div key={cat.id}>
              {/* A categoria é uma faixa de seção discreta, não um título: ela
                  separa e soma, sem competir com os nomes das contas. */}
              {/*
                A faixa da categoria precisa se separar de DUAS coisas ao mesmo
                tempo: das linhas de dados e do cabeçalho de colunas. Antes ela
                dividia o mesmo bg-muted/60 do zebrado — literalmente a mesma
                cor da linha par logo abaixo. Agora ela é a única banda cinza
                cheia da tabela, com o texto ESCURO e em negrito; o zebrado
                recuou para um cinza bem mais claro.
              */}
              <div className="flex items-center gap-x-3 border-y-2 border-border bg-muted px-3 py-2 sm:px-4">
                {/* A faixa inteira alterna a categoria — clicar no nome basta,
                    a seta é só a pista visual de que dá para abrir. */}
                {/* O "i" é IRMÃO do botão: botão dentro de botão é HTML
                    inválido, e o clique na explicação recolheria a categoria. */}
                <div className="flex min-w-0 flex-1 items-center gap-1">
                  <button
                    type="button"
                    onClick={() => alternarCategoria(cat.id)}
                    title={categoriaAberta(cat.id) ? `Recolher ${cat.nome}` : `Expandir ${cat.nome}`}
                    className="min-w-0 truncate text-left"
                  >
                    <h2 className="truncate text-[11px] font-bold uppercase tracking-wider text-foreground">
                      {cat.nome}
                    </h2>
                  </button>
                  {cat.descricao && (
                    <InfoDica rotulo={`O que entra em ${cat.nome}`} className="h-4 w-4">
                      {cat.descricao}
                    </InfoDica>
                  )}
                </div>
                <span className="text-[12px] font-bold text-foreground">
                  {brl((todasPorCategoria.get(cat.id) ?? []).reduce((s, c) => s + valorDoMes(c, mes, lanc), 0))}
                </span>

                {/*
                  As duas ações do CADASTRO, na faixa da própria categoria: a
                  conta que falta quase sempre pertence ao grupo que a pessoa
                  está olhando, e mandá-la ao botão do topo da tela custa achar
                  a categoria de novo dentro do formulário.

                  São os mesmos dois ícones do cabeçalho da página, de
                  propósito: quem já usou "Gerenciar / Novo custo" lá reconhece
                  os mesmos gestos aqui.
                */}
                {podeEditar && (
                  <span className="flex shrink-0 items-center gap-0.5">
                    <button
                      type="button"
                      onClick={() => onGerenciar()}
                      title="Gerenciar categorias e subcustos"
                      className="inline-flex h-6 w-6 items-center justify-center rounded text-muted-foreground transition-colors hover:bg-background hover:text-foreground"
                    >
                      <Settings2 className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onNovoCusto(cat.id)}
                      title={`Lançar um custo fixo novo em ${cat.nome}`}
                      className="inline-flex h-6 w-6 items-center justify-center rounded text-muted-foreground transition-colors hover:bg-background hover:text-primary"
                    >
                      <Plus className="h-4 w-4" />
                    </button>
                  </span>
                )}

                <button
                  type="button"
                  onClick={() => alternarCategoria(cat.id)}
                  title={categoriaAberta(cat.id) ? `Recolher ${cat.nome}` : `Expandir ${cat.nome}`}
                  className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded text-muted-foreground transition-colors hover:bg-background hover:text-foreground"
                >
                  <ChevronDown
                    className={cn('h-4 w-4 transition-transform', !categoriaAberta(cat.id) && '-rotate-90')}
                  />
                </button>
              </div>

              {/*
                As linhas MESCLAM entre duas cores, como numa planilha: branco e
                um cinza bem claro, alternados. Com vinte e seis contas e o nome
                a meia tela do valor, é a faixa alternada que impede o olho de
                ler o número da linha de cima — a divisória sozinha não segura.
              */}
              {categoriaAberta(cat.id) && (
              <div className="divide-y divide-border/60 [&>*:nth-child(even)]:bg-muted/35">
                {(editaveisEmOrdem.get(cat.id) ?? []).map((c) => (
                  <LinhaDoMes
                    key={c.id}
                    custo={c}
                    mes={mes}
                    anterior={anterior}
                    lanc={lanc}
                    editavel={editavel}
                    empresaId={empresaId}
                    podeEditar={podeEditar}
                    onRemover={() => remover(c)}
                    onEditar={() => onEditarCusto(c)}
                  />
                ))}

                {/*
                  As CONGELADAS fecham a categoria: as contas que não chegam
                  todo mês e por isso não têm o que digitar. A de outra
                  frequência entra amortizada (IPTU de R$ 1.200 = R$ 100/mês) e
                  a parcelada entra pela própria janela, com a parcela da vez.

                  Ficam aqui, e não num bloco solto no rodapé, para a soma da
                  faixa fechar com o total do mês — separadas, faltavam sempre
                  alguns milhares entre o que estava à vista e o painel.
                */}
                {[...(congeladasPorCategoria.get(cat.id) ?? [])].sort(comparar).map((c) => {
                  /*
                    A coluna PERÍODO mostra só a JANELA — "mai/2026 → fev/2027".
                    A palavra da frequência ("anual", "semestral") e o número da
                    parcela saíram: com início e fim preenchidos, as duas datas
                    já dizem quando a conta começa e quando acaba, e o resto
                    virava uma segunda etiqueta disputando a mesma célula.

                    A frequência e a parcela da vez continuam no `title`, para
                    quem quiser conferir de onde o valor congelado saiu.
                  */
                  const parcela = parcelaNoMes(c, mes);
                  const ciclo = posicaoNoCiclo(c, mes);
                  const vigencia = rotuloJanela(janelaDe(c));
                  const dica = ehParcelado(c.periodicidade)
                    ? `Parcela ${parcela} de ${Math.max(c.parcelas ?? 1, 1)}. O sistema sabe em que meses ela cai e some sozinha depois da última`
                    : [
                        `Chega uma vez por ${rotuloPeriodicidade(c.periodicidade).toLowerCase()}: entra amortizada, ${brl(Number(c.valor))} divididos pelos meses`,
                        vigencia && `Vigência: ${vigencia}`,
                      ].filter(Boolean).join('. ');
                  return (
                    <div
                      key={c.id}
                      className={cn(
                        // Celular: UMA fileira, como a linha editável. Sem o
                        // `flex`, nome e valor eram dois blocos empilhados e a
                        // linha congelada ficava com o dobro da altura das
                        // outras no meio da mesma tabela.
                        // Mesmo corpo das linhas editáveis: encolhi para 12px ao
                        // achatar a linha e o parcelado passou a destoar do resto
                        // da tabela.
                        'flex items-center gap-2 px-3 py-1 text-[12.5px] sm:px-4',
                        // Desktop: a mesma altura da linha editável, cujo campo
                        // de valor tem borda e padding próprios.
                        'md:min-h-[38px]',
                        'md:grid md:grid-cols-[minmax(0,1fr)_168px_200px_104px] md:items-stretch md:gap-0 md:px-0 md:py-0',
                      )}
                    >
                      <span className="flex min-w-0 flex-1 items-center gap-1.5 md:py-1.5 md:pl-4 md:pr-3">
                        <span className="min-w-0 truncate text-foreground" title={c.nome}>{c.nome}</span>
                        {/* No celular a janela acompanha o nome; no desktop ela
                            tem coluna própria (PERÍODO) e some daqui. */}
                      </span>

                      {/* Valor CONGELADO: quem manda nele é a periodicidade (ou a
                          janela do parcelamento), não o que veio na fatura do
                          mês — por isso não há campo aqui. */}
                      {/* O cadeado, a parcela da vez e o valor, na mesma
                          célula: "5/12" diz de onde aquele número travado saiu,
                          e é ao lado dele que a informação serve. */}
                      <span
                        // Um degrau mais claro que o valor digitável: o número
                        // travado é da mesma família (não é um cinza de linha
                        // desativada), mas recua, porque não é nele que se mexe.
                        className="flex shrink-0 items-center justify-end gap-1.5 font-medium text-foreground/70 md:border-l md:border-border md:px-2 md:py-1.5"
                        title={dica}
                      >
                        {ciclo ? (
                          <span className="text-[10.5px] text-muted-foreground/70">{ciclo}</span>
                        ) : podeEditar && !ehParcelado(c.periodicidade) ? (
                          /* Sem data de início não dá para dizer em que mês do
                             ciclo a conta está — e o espaço vazio não conta isso
                             a ninguém. Aqui ele vira o atalho para preencher. */
                          <button
                            type="button"
                            onClick={() => onEditarCusto(c)}
                            title={`${c.nome} está sem data de início. Sem ela não dá para saber em que mês do ciclo ela está`}
                            className="text-[10.5px] font-semibold text-destructive/70 underline-offset-2 hover:underline"
                          >
                            sem data
                          </button>
                        ) : null}
                        <Lock className="h-3 w-3 shrink-0 text-muted-foreground/60" />
                        <span>{brl(valorDoMes(c, mes, lanc))}</span>
                      </span>

                      <span className="hidden text-[11px] text-muted-foreground/45 md:flex md:items-center md:border-l md:border-border md:px-3 md:py-1.5">
                        {brl(valorDoMes(c, anterior, lanc))}
                      </span>
                      {/*
                        A célula das ações da linha congelada existia vazia. Com
                        ela sem botão, a única porta para o cadastro de um IPTU
                        ou de um seguro — onde se define começa/termina — era
                        sair da folha e ir à visão por categoria.
                      */}
                      <span className="flex shrink-0 items-center justify-end md:border-l md:border-border md:pr-2">
                        {podeEditar && (
                          <button
                            type="button"
                            className="inline-flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                            title={`Editar ${c.nome}: valor, frequência e vigência`}
                            onClick={() => onEditarCusto(c)}
                          >
                            <Settings2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </span>
                    </div>
                  );
                })}

                {/*
                  O "+" REPETIDO no fim da categoria. O da faixa serve a quem já
                  sabe o que quer; este serve a quem acabou de percorrer as
                  contas do grupo e descobriu ali que falta uma — e é onde o
                  olho está nesse momento, sem precisar voltar ao topo do bloco.

                  `!bg-transparent` porque ele é filho do mesmo container do
                  zebrado: sem isso, uma hora nasce listrado e outra não, ao
                  sabor de quantas contas a categoria tem.
                */}
                {podeEditar && (
                  <button
                    type="button"
                    onClick={() => onNovoCusto(cat.id)}
                    title={`Lançar um custo fixo novo em ${cat.nome}`}
                    className={cn(
                      'flex w-full items-center gap-1.5 px-3 py-1.5 text-[12px] font-medium sm:px-4 md:pl-4',
                      '!bg-transparent text-muted-foreground transition-colors',
                      'hover:!bg-primary/[0.06] hover:text-primary',
                    )}
                  >
                    <Plus className="h-3.5 w-3.5 shrink-0" />
                    Acrescentar conta em {cat.nome}
                  </button>
                )}
              </div>
              )}
            </div>
          ))}
          </div>
        </section>
      )}

      {/* ── Devolver à folha o que está fora dela ─────────────────────────────
          Só aparece quando HÁ o que devolver. Com o "+" na faixa de cada
          categoria e o "+ Acrescentar conta" no fim de cada uma, este seletor
          virava, na maior parte do tempo, uma caixa vazia oferecendo
          "Cadastrar conta nova…" — que os dois "+" já fazem, e melhor, porque
          eles já sabem em que categoria a conta entra.

          Ele continua existindo porque é o ÚNICO caminho de volta para a conta
          que foi tirada do mês (depois que o aviso de desfazer some) e para a
          que foi cadastrada depois de o mês ser lançado. */}
      {editavel && podeAcrescentar.length > 0 && (
        <div className="glass flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl px-3 py-2.5">
          <Selecao
            value=""
            onChange={acrescentar}
            placeholder={`Devolver conta a ${rotuloMes(mes)}`}
            options={podeAcrescentar.map((c) => ({
              value: c.id,
              label: c.nome,
              detalhe: 'tirada deste mês',
            }))}
            icone={ListPlus}
            className="w-full px-2.5 py-1.5 sm:w-[280px]"
            title="Devolver à folha uma conta que está fora dela"
          />
        </div>
      )}

      <ConfirmDialog
        open={resetando}
        onOpenChange={setResetando}
        title={`Resetar ${rotuloMesLongo(mes)}?`}
        description={'Tudo o que foi digitado neste mês será apagado e a folha volta ao ponto de partida.\n\nO cadastro das contas e os outros meses não mudam.'}
        confirmLabel="Resetar o mês"
        destrutiva
        onConfirm={resetarMes}
      />
    </div>
  );
}

// ── A linha, digitável no lugar ────────────────────────────────────────────

function LinhaDoMes({
  custo, mes, anterior, lanc, editavel, empresaId, podeEditar, onRemover, onEditar,
}: {
  custo: CustoFixo;
  mes: string;
  anterior: string;
  lanc: Lancamentos;
  /** Este mês aceita digitação? Trancado, a linha vira só leitura. */
  editavel: boolean;
  empresaId: string | null;
  podeEditar: boolean;
  onRemover: () => void;
  /** Abre o cadastro do custo (valor de referência, parcelas, datas). */
  onEditar: () => void;
}) {
  const qc = useQueryClient();
  const linha = linhaDoMes(custo.id, mes, lanc);
  const gravado = linha?.valor ?? null;

  /*
    O MÊS ANTERIOR, calculado antes de tudo: é dele que sai tanto o número da
    coluna ao lado quanto o valor com que o campo nasce.
  */
  const doAnterior = linhaDoMes(custo.id, anterior, lanc);
  const valorAnterior = doAnterior?.incluido ? doAnterior.valor : null;
  const referencia = Number(custo.valor || 0);
  /** O que a linha vale enquanto ninguém informa o mês: ontem, ou o cadastro. */
  const referenciaDoMes = valorAnterior ?? referencia;

  /*
    A ARMADILHA desta tela, e o motivo de existir estado local aqui.

    `CampoDinheiro` recebe `valor: number` — não sabe o que é "vazio" — e chama
    `onConfirmar` ao sair do campo. Sem o `informado`, entrar num campo em
    branco e sair sem digitar gravaria R$ 0,00. E zero gravado não é "ainda não
    chegou": é "a conta veio zero", que derruba o total do mês e, com ele, o
    ponto de equilíbrio.
  */
  /*
    O QUE O CAMPO MOSTRA quando não há valor gravado naquele mês.

    A conta ESTÁVEL nasce com o número: a parcela do forno é R$ 890,00 por
    contrato, não há fatura para esperar, e deixar o campo vazio pedia que o
    gestor redigitasse todo mês um valor que o sistema já sabe. Só a que VARIA
    (água, luz, gás, cartão) nasce em branco, porque nela o número é justamente
    o que ainda não se sabe.

    Nasce PREENCHIDO, não GRAVADO: enquanto ninguém digitar, não há linha no
    banco — e é `valorDoMes` que garante que o total conte a referência dela
    mesmo assim.

    Vive numa constante porque são TRÊS os pontos que precisam do mesmo número
    (o estado inicial, o efeito que ressincroniza e o rollback de erro). Com a
    conta repetida em cada um deles, o efeito zerava o campo logo depois de a
    montagem tê-lo preenchido, e a conta estável aparecia vazia — e sem a borda
    vermelha, porque vermelho é só de quem varia.
  */
  const valorInicial = Number(gravado ?? (custo.varia ? 0 : referenciaDoMes));
  const [valor, setValor] = useState(valorInicial);
  const [informado, setInformado] = useState(gravado != null);
  const [salvando, setSalvando] = useState(false);
  const [nota, setNota] = useState(false);

  // O valor pode mudar por fora (outra pessoa da equipe, ou o "puxar"). Só
  // dispara quando o GRAVADO muda, então digitar não é interrompido.
  //
  // `mes` entra nas dependências porque o componente é reaproveitado ao trocar
  // de competência: com fevereiro e março os dois em branco, `gravado` é null
  // nos dois, o efeito não dispararia, e o campo de março continuaria exibindo
  // o número que a pessoa acabou de digitar em fevereiro — um valor que o total
  // de março não conta.
  useEffect(() => {
    setValor(valorInicial);
    setInformado(gravado != null);
  }, [gravado, valorInicial, mes]);

  /*
    O NÚMERO DE ONTEM, sempre à mão.

    Quem está com a fatura na mão quer saber quanto foi no mês passado — é essa
    comparação que faz a conta alta saltar aos olhos. Quando o mês anterior foi
    lançado, é o valor dele; quando não foi, é a referência do cadastro, que é o
    que aquela conta "costuma ser". Nos dois casos o número é CLICÁVEL: repetir
    é um gesto de um toque, e é o que resolve as contas que não mudaram.
  */
  const temAnterior = valorAnterior != null;
  const fonteRotulo = temAnterior ? rotuloMes(anterior) : 'referência';
  const fonteValor = temAnterior ? valorAnterior : referencia;
  /*
    Igual ao número de ontem? Então não há o que repetir.

    A comparação exigia `informado` — ou seja, só valia depois de alguém
    digitar. A conta estável nasce PREENCHIDA com a referência, então ela abria
    idêntica ao mês passado e mesmo assim oferecia o botão de repetir, aceso em
    âmbar ao lado de dois números iguais. Num mês trancado isso ficava pior
    ainda: pedia habilitar a edição para repetir um valor que já estava lá.
  */
  const igualAFonte = Math.abs(valor - fonteValor) < 0.005;

  const gravarValor = async (novo: number | null, forcar = false) => {
    if (!empresaId || !editavel) return;
    /*
      `forcar` existe para a BORRACHA numa linha que nunca foi digitada.

      Ali o gravado é nulo e o novo também, e sem isto o clique não escrevia
      nada — a linha vazia que diz "este mês não teve esta conta" nunca
      chegava ao banco, e o número pré-preenchido voltava na hora. No blur
      comum a guarda continua valendo: focar um campo e sair não pode gravar
      um vazio que ninguém pediu.
    */
    if (!forcar && novo === gravado) return;
    setSalvando(true);
    try {
      await salvarValorDoMes(empresaId, custo.id, mes, novo);
      if (linha) {
        // Remendo cirúrgico no cache: invalidar a cada blur repintaria a folha
        // inteira no meio da digitação de vinte e seis contas.
        qc.setQueryData(
          ['fin', 'custo-mes', empresaId],
          (antigo: { custo_id: string; mes: string; valor: number | null }[] | undefined) =>
            (antigo ?? []).map((r) =>
              r.custo_id === custo.id && r.mes.slice(0, 7) === mes ? { ...r, valor: novo } : r),
        );
      } else {
        // A conta ainda NÃO tinha linha neste mês (foi cadastrada depois de o
        // mês ser lançado): o `salvarValorDoMes` acabou de INSERIR uma. Um
        // `map` não teria em que casar, o cache continuaria sem a linha e a
        // tela seguiria somando o valor de referência — e o "+ Acrescentar"
        // ainda sobrescreveria o que a pessoa digitou. Aqui vale a releitura:
        // acontece uma vez por conta nova, não a cada tecla.
        await qc.invalidateQueries({ queryKey: ['fin', 'custo-mes'] });
      }
    } catch (e) {
      toast.error((e as Error).message || 'Não foi possível salvar');
      setValor(valorInicial);
      setInformado(gravado != null);
    } finally {
      setSalvando(false);
    }
  };


  const gravarNota = async (texto: string) => {
    if (!empresaId) return;
    try {
      await salvarNotaDoMes(empresaId, custo.id, mes, texto.trim() || null);
      await qc.invalidateQueries({ queryKey: ['fin', 'custo-mes'] });
    } catch (e) {
      toast.error((e as Error).message || 'Não foi possível salvar a nota');
    }
  };

  const acao =
    'inline-flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground';
  /*
    Pendente é a conta que VARIA e ainda não teve o número informado — a mesma
    definição de `pendenciasDoMes`. A estável não fica vermelha: ela não está
    esperando nada, o valor dela é o do contrato.
  */
  const pendente = editavel && gravado == null && custo.varia;
  /*
    A linha aparece VAZIA? Só quando o total também a deixa de fora: conta que
    varia e ainda não teve o número informado. A estável sem número não está
    vazia — ela vale a referência, na tela e no total.
  */
  const emBranco = gravado == null && custo.varia;
  /** Há número na tela para apagar? O digitado e o pré-preenchido contam. */
  const temNumero = informado || valor > 0;
  /** "4/10" — a parcela da vez sobre o total. Vazio em quem não tem janela. */
  const ciclo = posicaoNoCiclo(custo, mes);
  /** Para o `title`: em que mês a última parcela cai. */
  const ultimoMes = janelaDe(custo).ate;

  return (
    <div
      className={cn(
        // Celular: UMA fileira só. O valor mora dentro do campo, então repetir
        // o valor efetivo numa segunda fileira era mostrar a mesma conta duas
        // vezes e dobrar a altura de cada linha — com vinte e uma contas, a
        // metade da rolagem era repetição.
        'group flex items-center gap-1.5 px-3 py-1.5 transition-colors hover:!bg-primary/[0.06] sm:px-4',
        // Desktop: CÉLULAS de verdade, com as divisórias verticais chegando às
        // bordas da linha. `items-stretch` (e não `center`) é o que faz cada
        // linha de grade correr a altura inteira — é ela que dá o parentesco
        // com a planilha de onde essas contas vieram.
        'md:grid md:grid-cols-[minmax(0,1fr)_168px_200px_104px] md:items-stretch md:gap-0 md:px-0 md:py-0',
        // A conta que AINDA NÃO TEM VALOR fica com a linha mais escura. Com o
        // contador de pendências fora do cabeçalho, é ela que responde "o que
        // ainda falta?" — e responde correndo o olho pela coluna, sem ler
        // número nenhum. O `!` porque a listra do zebrado disputa o mesmo
        // fundo.
        pendente && '!bg-muted/70',
        !editavel && 'opacity-60',
        salvando && 'animate-pulse',
      )}
    >
      <p
          className="flex min-w-0 flex-1 items-center gap-1 truncate text-[12.5px] font-medium text-foreground md:py-1.5 md:pl-4 md:pr-3"
          title={custo.nome}
        >
          <span className="truncate">{custo.nome}</span>

          {/*
            A PARCELA DA VEZ, ao lado do nome.

            Ela existia na linha congelada e se perdeu quando a parcela passou
            a ser conta de folha — e é justamente aqui que ela responde à
            pergunta que se faz olhando o boleto: "esse é o quarto de dez ou eu
            já paguei?". Sem ela, vinte contas iguais na tela não dizem qual
            está acabando no mês que vem.

            Texto miúdo e apagado, não etiqueta colorida: com todas as contas
            parceladas, trinta cápsulas âmbar competiriam com os números que a
            tela existe para mostrar.
          */}
          {linha?.observacoes && (
            <InfoDica rotulo={`Nota de ${rotuloMes(mes)} · ${custo.nome}`} className="h-4 w-4">
              {linha.observacoes}
            </InfoDica>
          )}

          {/*
            `ml-auto`: a parcela da vez encosta na BORDA DIREITA da célula do
            nome, colada na coluna do valor.

            Ela vinha logo depois do nome e, com contas de nome curto, ficava
            boiando no meio de um vão de trezentos pixels — longe do número que
            ela explica. Aqui ela é a última coisa que o olho lê antes do
            valor: "quarta de dez, R$ 890,00".

            Ficou na célula do NOME e não na do valor de propósito: a coluna do
            valor tem 168px para um campo, uma borracha e "R$ 13.200,00", e não
            sobra largura para mais nada sem cortar o número.
          */}
          {ciclo && (
            <span
              className="ml-auto shrink-0 pl-2 tabular-nums text-[10.5px] font-medium text-muted-foreground/80"
              title={`Parcela ${ciclo.replace('/', ' de ')}${ultimoMes ? `. A última cai em ${rotuloMes(ultimoMes)}` : ''}`}
            >
              {ciclo}
            </span>
          )}
        </p>

                {/*
          A célula das ações existe SEMPRE, mesmo vazia: é ela que fecha a
          última coluna da grade. Sem isso, a linha de quem só lê (ou de um mês
          não lançado) perdia a divisória e a tabela ficava com o canto aberto.

          O LÁPIS FICA ACESO; a nota e o "tirar do mês" é que aparecem sob o
          cursor. Antes a célula inteira se escondia, e o resultado era uma
          tabela onde só as contas congeladas (que sempre mostraram o lápis
          delas) pareciam configuráveis: as vinte e uma de cima não ofereciam
          porta nenhuma para o cadastro de quem não pensasse em passar o mouse.

          O que motivou esconder continua valendo para as OUTRAS duas: elas são
          ações daquele mês, não da conta, e três ícones fixos × vinte e uma
          linhas competiriam com os números. No celular, sem hover, ficam
          visíveis — e uma nota já escrita mantém o ícone aceso, porque ali ele
          é conteúdo, não ação.
        */}
        <span
          className={cn(
            'flex shrink-0 items-center justify-end',
            // `order-last` (e não só no md:): no DOM as ações vêm logo depois do
            // nome, mas na leitura elas fecham a linha nos dois tamanhos — no
            // celular apareciam ANTES do campo de valor, o que punha o botão de
            // remover no caminho do polegar que ia digitar.
            'order-last md:border-l md:border-border md:py-1.5 md:pr-2',
          )}
        >
          {/*
            A ORDEM: nota e "tirar do mês" primeiro, LÁPIS por último.

            O lápis é o único sempre aceso, e é ele que fecha a linha encostado
            na borda da célula — no mesmo x do lápis das linhas congeladas
            logo abaixo, que é o que faz as duas metades da tabela parecerem a
            mesma tabela.

            Com ele em primeiro, os dois escondidos reservavam espaço à direita
            e o lápis flutuava no meio de uma coluna que parecia vazia. Agora o
            espaço reservado fica à esquerda dele, que é justamente por onde os
            dois entram no hover — sem empurrar nada.
          */}
          {editavel && (
            <span
              className={cn(
                'flex items-center transition-opacity',
                !linha?.observacoes
                  && 'md:opacity-0 md:group-hover:opacity-100 md:focus-within:opacity-100',
              )}
            >
              <button
                type="button"
                className={cn(acao, linha?.observacoes && 'text-primary')}
                title={linha?.observacoes ? `Nota de ${rotuloMes(mes)}: ${linha.observacoes}` : `Anotar algo sobre ${rotuloMes(mes)}`}
                tabIndex={-1}
                onClick={() => setNota(true)}
              >
                <StickyNote className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                className={cn(acao, 'hover:bg-destructive/10 hover:text-destructive')}
                title={`Tirar de ${rotuloMes(mes)} (o cadastro fica)`}
                tabIndex={-1}
                onClick={onRemover}
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </span>
          )}

          {/*
            EDITAR O CADASTRO, a partir da folha.

            Era o caminho que faltava: quem descobre aqui que a parcela está
            errada — o número de vezes, a data da primeira, o valor de
            referência — tinha de sair para a aba "Por categoria", achar a
            conta de novo no meio de trinta e só então abrir o lápis.

            Fora do `aberto` e sem hover, ao contrário dos outros dois: mexer
            no CADASTRO não depende de o mês ter sido lançado, e é a única das
            três que uma pessoa procura sem saber que existe. A nota e o "tirar
            do mês" só existem quando há um mês onde anotar e de onde tirar.
          */}
          {podeEditar && (
            <button
              type="button"
              className={acao}
              title={`Editar ${custo.nome}: valor de referência, nº de parcelas e datas`}
              tabIndex={-1}
              onClick={onEditar}
            >
              <Settings2 className="h-3.5 w-3.5" />
            </button>
          )}
        </span>

      {/* A célula do valor. O campo mora DENTRO dela (e não é ela) porque o
            "R$" do CampoDinheiro é posicionado pela borda do próprio campo —
            dar padding ao campo para afastá-lo da linha de grade descolaria o
            prefixo do número. */}
        <div className="flex w-[132px] shrink-0 items-center gap-1 md:w-auto md:border-l md:border-border md:px-2 md:py-1.5">
          {editavel ? (
            <>
            <CampoDinheiro
              valor={valor}
              onChange={(v) => { setInformado(true); setValor(v); }}
              // Apagar o campo VOLTA a conta para "ainda não chegou" — não grava
              // zero. Zero gravado seria pior que errado: ele soma zero no ponto
              // de equilíbrio, some da contagem "faltam N contas" e ainda aparece
              // na tela como campo vazio, idêntico à conta que não chegou.
              onVaziar={() => { setInformado(false); setValor(0); }}
              onConfirmar={() => gravarValor(informado ? valor : null)}
              compacto
              // "—" e não "0,00": o campo vazio aqui quer dizer "a conta ainda não
              // chegou", e um zero de placeholder convidaria a confirmá-lo.
              placeholder=""
              // Dentro de uma célula de grade, o canto arredondado do campo
              // padrão vira uma cápsula boiando no quadrado. Aqui ele encolhe
              // para 4px e a borda clareia: o campo passa a parecer a célula
              // ativa de uma planilha, não um botão dentro dela.
              className={cn(
                'min-w-0 flex-1 [&_input]:rounded-[4px] [&_input]:py-0.5 [&_input]:text-[12.5px]',
                // Borda VERMELHA e suave no campo que ainda espera valor. Com o
                // contador de pendências fora do cabeçalho, é ela que aponta,
                // campo a campo, onde falta digitar — sem gritar: o vermelho
                // fica em 40% para marcar sem parecer erro, porque não é erro,
                // é uma conta que ainda não chegou.
                pendente ? '[&_input]:border-destructive/40' : '[&_input]:border-border/70',
              )}
              title={`${custo.nome} em ${rotuloMes(mes)}`}
            />

            {/*
              LIMPAR O VALOR — voltar a conta para "ainda não chegou".

              Ao lado do campo, e não escondida no grupo de ações: é a coluna
              onde o olho já está quando se percebe que o número saiu errado.

              O botão existe SEMPRE (só fica invisível quando não há o que
              limpar) para o campo de valor não mudar de largura conforme a
              linha tem ou não valor — a coluna inteira dançaria a cada
              digitação.

              Dava para limpar desde sempre, mas por um truque que ninguém
              descobre: o campo seleciona tudo ao ganhar foco, então Backspace
              apaga e grava o vazio. Quem apagava dígito a dígito parava em
              "0,00", que é outra coisa — zero AFIRMADO soma zero no total e
              some da lista do que falta, em vez de voltar a valer a referência.
            */}
            <button
              type="button"
              /*
                `informado` e não `gravado`: o primeiro vira verdade no
                instante em que a pessoa digita (ou clica no valor do mês
                passado para repetir), o segundo só depois de a gravação
                voltar do servidor. Amarrada ao segundo, a borracha aparecia
                com meio segundo de atraso — tempo suficiente para parecer que
                o clique não fez nada.
              */
              /*
                Aparece em TODA linha com número na tela — digitado ou
                pré-preenchido pela referência. Amarrada só ao digitado, ela
                faltava justamente onde o gestor mais quer apagar: a conta
                estável que este mês não veio.
              */
              disabled={!temNumero}
              className={cn(
                'inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md',
                'text-muted-foreground transition-colors hover:bg-muted hover:text-foreground',
                !temNumero && 'invisible',
              )}
              title={`Limpar o valor de ${rotuloMes(mes)}. A conta volta a esperar a fatura`}
              tabIndex={-1}
              onClick={() => { setInformado(false); setValor(0); gravarValor(null, true); }}
            >
              <Eraser className="h-3.5 w-3.5" />
            </button>
            </>
          ) : (
            /*
              TRANCADO MOSTRA O QUE FOI DIGITADO — e "—" onde não foi.

              Aqui ficava `valorDoMes`, que cai na referência do cadastro
              quando ninguém informou nada. O efeito era a mesma conta aparecer
              vazia no mês aberto e preenchida com R$ 480,00 no mês trancado,
              como se a tela tivesse resolvido o número sozinha. Não tinha: era
              a referência se passando por lançamento.

              O total da categoria continua contando a referência (é o
              comportamento do cálculo, e mudá-lo faria a despesa fixa despencar
              nos meses antigos), então quem quiser saber de onde vem a
              diferença acha no `title`.

              `hidden` no celular: ali o valor já está na linha 1, e repeti-lo
              logo abaixo fazia a mesma conta parecer duas.
            */
            <p
              className={cn(
                'hidden w-full text-right text-[12.5px] md:block',
                emBranco ? 'text-muted-foreground/70' : 'font-medium text-foreground',
              )}
              title={emBranco
                ? `Sem valor informado em ${rotuloMes(mes)}. Não entra no total do mês`
                : `${custo.nome} em ${rotuloMes(mes)}`}
            >
              {/*
                O TRANCADO MOSTRA O QUE O TOTAL CONTA — nem mais, nem menos.

                Aqui ficava "traço para tudo o que não foi digitado", e o
                resultado era dezembro inteiro em traços somando R$ 38.946: as
                contas estáveis entram pela referência, mas a coluna não dizia
                isso. O traço voltou a ser só o que ele significa de verdade —
                conta que varia e ficou sem o número da fatura, a única que o
                total também deixa de fora.
              */}
              {emBranco ? '' : brl(valorDoMes(custo, mes, lanc))}
            </p>
          )}
        </div>

        {/* O mês passado a um clique: quanto foi, e o botão que repete o valor
            nesta conta — sem mexer nas outras. */}
        {/* No CELULAR só o ícone: o número do mês passado não cabe ao lado do
            campo sem espremer o nome da conta, e ali ele é contexto, não a
            informação da linha. Apagado quando o valor confere, aceso (e
            clicável) quando difere — a mesma leitura do desktop, sem o texto. */}
        <div className="shrink-0 text-[11px] md:flex md:flex-none md:items-center md:border-l md:border-border md:px-3 md:py-1.5">
          {!editavel ? (
            /* Prévia de um mês que ainda não existe: aqui não há valor
               digitado, então comparar seria comparar contra zero e anunciar
               uma queda que não vai acontecer. O que ajuda é dizer o que o
               botão vai trazer. */
            valorAnterior != null ? (
              <span className="truncate text-muted-foreground">{brl(valorAnterior)}</span>
            ) : null
          ) : (
            <span className="flex min-w-0 items-center gap-1.5">
              {podeEditar && !igualAFonte ? (
                <button
                  type="button"
                  // Sem isto, clicar aqui com o campo em foco dispara DUAS
                  // gravações na mesma linha (o blur do campo e este clique), e
                  // qual vence depende da rede. Segurar o foco no campo faz só
                  // este clique gravar.
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => { setInformado(true); setValor(fonteValor); gravarValor(fonteValor); }}
                  // Com o rótulo fora da linha, é o `title` que diz DE ONDE vem
                  // o número: da folha do mês passado ou do valor de referência
                  // do cadastro (quando aquele mês nunca foi lançado).
                  title={temAnterior
                    ? `Repetir os ${brl(fonteValor)} de ${rotuloMes(anterior)} em ${rotuloMes(mes)}`
                    : `Repetir o valor de referência (${brl(fonteValor)}) em ${rotuloMes(mes)}`}
                  className={cn(
                    'inline-flex min-w-0 items-center gap-1 truncate font-semibold hover:underline',
                    // DIFERENTE do mês passado: escuro e em negrito. É a linha
                    // que ainda pede alguma coisa — ou digitar o valor que veio,
                    // ou confirmar que se repete. Âmbar só sob o cursor:
                    // repetido em vinte e seis linhas, o âmbar virava textura e
                    // parava de apontar o que é clicável.
                    'text-foreground hover:text-primary',
                  )}
                >
                  {/*
                    Só o ícone e o número. O rótulo ("referência:", "jul/2026:")
                    já está no cabeçalho da coluna, em cima das vinte e uma
                    linhas — repeti-lo em cada uma era escrever a mesma palavra
                    vinte e uma vezes ao lado do número que interessa.
                  */}
                  <CornerLeftDown className="h-3 w-3 shrink-0" />
                  <span className="hidden truncate md:inline">{brl(fonteValor)}</span>
                </button>
              ) : (
                /*
                  IGUAL ao mês passado: sem ícone (não há o que repetir), sem
                  negrito e bem apagado. O contraste com a linha de cima é
                  grande de propósito — escuro-e-negrito contra cinza-fraco lê
                  de longe como "esta ainda pede algo / esta já confere", sem
                  precisar da palavra e sem gastar mais uma cor.
                */
                <span
                  className={cn(
                    'inline-flex min-w-0 items-center gap-1 truncate',
                    igualAFonte ? 'font-normal text-muted-foreground/45' : 'text-muted-foreground',
                  )}
                  title={igualAFonte ? `Igual a ${fonteRotulo}` : fonteRotulo}
                >
                  <CornerLeftDown className={cn('h-3 w-3 shrink-0 md:hidden', igualAFonte && 'opacity-50')} />
                  <span className="hidden truncate md:inline">{brl(fonteValor)}</span>
                </span>
              )}
            </span>
          )}
        </div>

      {/*
        Montado só quando abre, e com `key` da conta+mês: o `InputDialog` lê o
        `defaultValue` uma única vez, na montagem. Mantido sempre montado, ele
        reabria com o texto de outro mês (ou em branco) — e confirmar copiaria a
        nota de fevereiro para março.
      */}
      {nota && (
        <InputDialog
          key={`${custo.id}|${mes}`}
          open
          onOpenChange={setNota}
          title={`Nota de ${rotuloMes(mes)} · ${custo.nome}`}
          placeholder="A luz veio alta por causa do evento do dia 14…"
          defaultValue={linha?.observacoes ?? ''}
          // A nota é opcional e apagar o texto é como se tira a nota do mês
          // (o gravarNota grava NULL): sem isto o InputDialog a pintaria de
          // vermelho e travaria o Confirmar com o campo vazio.
          permitirVazio
          onConfirm={gravarNota}
        />
      )}
    </div>
  );
}

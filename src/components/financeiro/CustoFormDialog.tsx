// Novo custo fixo (e edição) em POPUP — como o resto do sistema.
//
// O sub-custo vem de um dropdown COM BUSCA alimentado pela lista do método
// ("Telefone e Internet", "FGTS (reserva mensal)", "Contabilidade"…). Se o que
// o buffet tem não estiver lá, digitar cria o item na hora e ele passa a ser
// sugestão nas próximas vezes — a lista fechada obrigaria a inventar
// equivalências, e o campo livre puro faria "Energia", "Luz" e "Energia
// Elétrica" virarem três custos diferentes no relatório.
import { useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { CalendarCheck, Check, Loader2, Plus, Settings2, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogFooter, DialogHeader } from '@/components/ui/dialog';
import InfoDica, { TituloComDica } from '@/components/InfoDica';
import { Campo, Grade, AreaTexto, inputCls } from '@/components/crm/Campos';
import Selecao from '@/components/Selecao';
import ComboboxBusca from '@/components/ComboboxBusca';
import CampoDinheiro from '@/components/CampoDinheiro';
import CampoData from '@/components/CampoData';
import {
  COBRANCA_UNICA, OPCOES_COBRANCA, brl, dataBr, ehParcelado, faixaDoMes, hojeIso,
  mesAno, parcelamentoDe, rotuloMes, valorAnualDe, valorMensalDe,
  type CategoriaCusto, type CustoFixo, type ItemCusto, type Periodicidade,
} from '@/lib/financeiro';
import { criarCategoria, garantirItem, salvarCusto } from '@/lib/financeiro-store';
import GerenciarCustosDialog from '@/components/financeiro/GerenciarCustosDialog';
import InputDialog from '@/components/InputDialog';

/** Quantas parcelas um custo NOVO já nasce tendo. */
const PARCELAS_PADRAO = '12';

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Custo em edição; null = criar um novo. */
  custo: CustoFixo | null;
  empresaId: string | null;
  categorias: CategoriaCusto[];
  itens: ItemCusto[];
  /** Custos já lançados — o gerenciador usa para não deixar apagar o que está em uso. */
  custos: CustoFixo[];
  podeEditar: boolean;
  /** Categoria já escolhida (o "+" dentro de um grupo da lista). */
  categoriaInicial?: string | null;
  /**
   * O valor MAIS RECENTE desta conta: o lançado no mês em foco ou, na falta
   * dele, o do mês anterior. `null` = não há nenhum, e vale o do cadastro.
   *
   * Sem isto o formulário abria com um número velho. A água do buffet vem
   * custando R$ 987,65 há meses, mas a referência gravada era R$ 480,00 de
   * quando a conta foi cadastrada — e era esse o número que aparecia para
   * quem viesse ajustar o custo, justamente na tela onde se ajusta.
   */
  valorSugerido?: number | null;
}

export default function CustoFormDialog({
  open, onOpenChange, custo, empresaId, categorias, itens, custos, podeEditar, categoriaInicial,
  valorSugerido,
}: Props) {
  const editando = !!custo;
  const qc = useQueryClient();
  // O gerenciador do catálogo abre POR CIMA deste diálogo (e não no lugar
  // dele): quem percebeu que a lista está errada no meio do lançamento não
  // pode perder o que já preencheu para ir arrumar.
  const [gerenciar, setGerenciar] = useState(false);
  const [novaCategoria, setNovaCategoria] = useState(false);
  /** Nome pré-digitado do custo novo. null = prompt fechado ('' é abrir vazio). */
  const [novoCusto, setNovoCusto] = useState<string | null>(null);

  const [categoriaId, setCategoriaId] = useState('');
  const [nome, setNome] = useState('');
  const [valor, setValor] = useState(0);
  const [periodicidade, setPeriodicidade] = useState<Periodicidade>('mensal');
  const [observacoes, setObservacoes] = useState('');
  const [parcelas, setParcelas] = useState('');
  const [primeiraParcela, setPrimeiraParcela] = useState('');
  const [varia, setVaria] = useState(false);
  /*
    Até quando esta conta existe. É assim que uma conta RECORRENTE acaba: o
    aluguel que o buffet devolveu não tem "última parcela" para esperar.

    É uma DATA e não um interruptor, e a diferença apareceu na prática: com um
    `ativo = false`, desativar o telefone de R$ 50 o apagava de TODOS os meses,
    inclusive daqueles em que ele foi pago de verdade — o histórico sumia
    junto. Gravando o último mês em que ela valeu, o passado fica intacto e só
    o futuro para de contar.
  */
  const [fim, setFim] = useState<string | null>(null);
  /** O último dia do mês corrente: é até aí que a conta desativada hoje vale. */
  const fimDesteMes = (() => {
    const [a, m] = hojeIso().split('-').map(Number);
    return faixaDoMes(a, m).ate;
  })();
  const [salvando, setSalvando] = useState(false);
  /** Cria a categoria e já deixa ela escolhida — é para isso que se cria uma. */
  const criarCategoriaNova = async (nomeCategoria: string, descricao?: string) => {
    if (!empresaId) { toast.error('Escolha o buffet no seletor'); return; }
    try {
      const cat = await criarCategoria(empresaId, nomeCategoria, descricao);
      qc.invalidateQueries({ queryKey: ['fin', 'categorias'] });
      setCategoriaId(cat.id);
      setNome('');
      toast.success(`Categoria "${cat.nome}" criada`);
    } catch (e) {
      toast.error((e as Error).message || 'Não foi possível criar a categoria');
    }
  };

  /*
    `categorias` NÃO entra nas dependências do efeito abaixo, e por isso vive
    numa ref: ela só serve para escolher a categoria padrão na abertura.

    Como o React Query devolve um array novo a cada releitura, tê-la nas
    dependências fazia o formulário se resetar sozinho sempre que a lista era
    recarregada — inclusive logo depois de criar uma categoria daqui de dentro,
    que apagava o valor já digitado e desfazia a escolha recém-feita.
  */
  const categoriasRef = useRef(categorias);
  categoriasRef.current = categorias;

  useEffect(() => {
    if (!open) return;
    setCategoriaId(custo?.categoria_id ?? categoriaInicial ?? categoriasRef.current[0]?.id ?? '');
    setNome(custo?.nome ?? '');
    // Editando, o campo abre com o número mais recente — não com o do
    // cadastro, que pode ser de meses atrás.
    setValor(custo ? Number(valorSugerido ?? custo.valor) : 0);
    // Custo novo nasce MENSAL: é o caso da maioria das contas de um buffet
    // (aluguel, água, luz, salários) e o que menos exige do gestor.
    setPeriodicidade((custo?.periodicidade as Periodicidade) ?? 'mensal');
    setObservacoes(custo?.observacoes ?? '');
    // 12 no custo novo: parcelamento de buffet é quase sempre o ano fechado, e
    // um campo vazio obrigava a digitar o número mais provável toda vez.
    setParcelas(custo?.parcelas != null ? String(custo.parcelas) : PARCELAS_PADRAO);
    setPrimeiraParcela(custo?.primeira_parcela ?? '');
    setVaria(custo?.varia ?? false);
    setFim(custo?.fim ?? null);
  }, [open, custo, categoriaInicial, valorSugerido]);

  // Sugestões: os sub-custos ATIVOS da categoria escolhida.
  const sugestoes = itens
    .filter((i) => i.categoria_id === categoriaId && i.ativo)
    .map((i) => i.nome);

  const parcelado = ehParcelado(periodicidade);
  const nParcelas = Math.max(1, Math.min(120, Math.floor(Number(parcelas)) || 1));
  /*
    "Parcela única" = parcelado com uma parcela só. Lê o campo CRU (e não o
    o nParcelas, que vira 1 quando o campo está vazio): quem apaga o número
    para redigitar não pode ver o formulário trocar de modo debaixo do dedo.
  */
  /*
    RECORRENTE = repete todo mês e não acaba sozinha (a água, o aluguel). No
    banco ela é a periodicidade 'mensal': sem parcelas, sem datas — quem a
    encerra é o gestor, desativando.
  */
  const recorrente = periodicidade === 'mensal';
  /*
    "Única" no dropdown junta as duas cobranças que NÃO são parcelamento: a que
    se repete todo mês e a que acontece uma vez só. O que separa as duas é a
    caixa "Recorrente" ao lado — e não um terceiro item na lista, porque a
    pergunta "isso repete?" se responde melhor com sim/não do que escolhendo
    entre três palavras parecidas.
  */
  const unica = recorrente || (parcelado && parcelas.trim() === '1');
  const mensal = valorMensalDe(valor, periodicidade);
  const anual = valorAnualDe(valor, periodicidade, nParcelas);
  const janela = parcelado
    ? parcelamentoDe(
        { periodicidade, valor, parcelas: nParcelas, primeira_parcela: primeiraParcela || null },
        hojeIso(),
      )
    : null;
  const escolherCobranca = (v: string) => {
    if (v === COBRANCA_UNICA) {
      // Já é única: não desfaz o "Recorrente" de quem só reabriu a lista.
      if (unica) return;
      setPeriodicidade('parcelado');
      setParcelas('1');
      return;
    }
    // Sair de "única" para "parcelado" com 1 no campo seria voltar para única
    // no mesmo instante: devolve o padrão.
    if (Number(parcelas) <= 1) setParcelas(PARCELAS_PADRAO);
    setPeriodicidade('parcelado');
  };

  /** A caixa "Recorrente" é o que troca entre 'mensal' e o pagamento de uma vez. */
  const marcarRecorrente = (marcado: boolean) => {
    if (marcado) { setPeriodicidade('mensal'); return; }
    setPeriodicidade('parcelado');
    setParcelas('1');
  };

  /*
    Pedido da dona, 16/10/2026: obrigatório com borda vermelha desde a
    abertura e o Salvar só libera preenchido. São as mesmas recusas do
    `gravar`, que continuam lá como rede de segurança (o Enter do valor chama
    o gravar direto).
  */
  const faltaCategoria = !categoriaId;
  const faltaNome = !nome.trim();
  const faltaData = !recorrente && !primeiraParcela;
  const faltaCampo = faltaCategoria || faltaNome || faltaData;
  const dicaFalta = faltaCampo ? 'Preencha os campos com borda vermelha' : undefined;

  const gravar = async (continuar: boolean) => {
    if (!empresaId) { toast.error('Escolha o buffet no seletor antes de lançar o custo'); return; }
    if (!categoriaId) { toast.error('Escolha a categoria do custo'); return; }
    if (!nome.trim()) { toast.error('Diga qual é o custo'); return; }
    // A recorrente é a única sem data: ela repete todo mês, desde sempre, até
    // ser desativada. As outras duas precisam saber em que mês caem.
    if (!recorrente && !primeiraParcela) {
      toast.error(unica
        ? 'Informe a data do pagamento'
        : 'Informe o vencimento da 1ª parcela: é ela que diz quando o custo acaba');
      return;
    }
    setSalvando(true);
    try {
      // O nome escolhido (ou digitado) vira/continua sendo item do catálogo.
      const item = await garantirItem(empresaId, categoriaId, nome);
      await salvarCusto(empresaId, {
        id: custo?.id,
        categoria_id: categoriaId,
        item_id: item.id,
        nome: nome.trim(),
        valor,
        periodicidade,
        // O banco exige que só o parcelado tenha estes dois preenchidos.
        parcelas: recorrente ? null : nParcelas,
        primeira_parcela: recorrente ? null : primeiraParcela,
        observacoes: observacoes.trim() || null,
        // Só a recorrente entra em branco na folha: é a única em que existe
        // "a conta deste mês" para chegar diferente da anterior.
        varia: recorrente ? varia : false,
        // Nenhuma das três usa vigência: a recorrente vale desde sempre e a
        // com fim tem a janela das parcelas.
        inicio: null,
        // A recorrente acaba quando o gestor a desativa (vira uma data aqui);
        // a com fim acaba na última parcela, o que vier primeiro.
        fim,
        // `ativo` não é mais mexido por aqui: ele apagaria a conta de todos os
        // meses, e o que se quer é que ela pare de contar DAQUI PARA A FRENTE.
        ativo: custo?.ativo ?? true,
      });
      qc.invalidateQueries({ queryKey: ['fin', 'custos'] });
      qc.invalidateQueries({ queryKey: ['fin', 'itens'] });
      toast.success(editando ? 'Custo atualizado' : 'Custo lançado');
      if (continuar) {
        // Lançar custo fixo é trabalho de lista: a categoria fica, o resto zera.
        setNome('');
        setValor(0);
        setObservacoes('');
        setParcelas(PARCELAS_PADRAO);
        setPrimeiraParcela('');
        setVaria(false);
        setFim(null);
      } else {
        onOpenChange(false);
      }
    } catch (e) {
      toast.error((e as Error).message || 'Erro ao salvar');
    } finally {
      setSalvando(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {/* 3xl: são CINCO campos numa faixa só (valor, frequência, parcelas, 1ª
          e última). Em 2xl o valor ficava com ~92px e "R$ 3.600,00" aparecia
          cortado como "R$ 3." — o número mais importante do formulário,
          ilegível —, e a data virava "08/0…". */}
      <DialogContent className="glass-strong max-h-[92vh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <TituloComDica
            dica="Custo fixo é o que a empresa paga mesmo em um mês sem evento nenhum: aluguel, salários, contador, sistema. Ele é a base do ponto de equilíbrio: o quanto o buffet precisa faturar para não ter prejuízo."
          >
            {editando ? 'Editar custo fixo' : 'Novo custo fixo'}
          </TituloComDica>
        </DialogHeader>

        <div className="space-y-3">
          <Grade>
            <Campo label="Categoria *" className="col-span-2" falta={faltaCategoria}>
              <Selecao
                value={categoriaId}
                onChange={(v) => { setCategoriaId(v); setNome(''); }}
                options={categorias.filter((c) => c.ativo).map((c) => ({ value: c.id, label: c.nome }))}
                placeholder="Escolha a categoria…"
                // Criar e gerenciar também aqui: a pessoa que percebe que falta
                // uma categoria percebe isso ABRINDO a lista, não antes.
                acoes={podeEditar ? [
                  { rotulo: 'Nova categoria', icone: Plus, onSelecionar: () => setNovaCategoria(true) },
                  { rotulo: 'Gerenciar categorias', icone: Settings2, onSelecionar: () => setGerenciar(true) },
                ] : undefined}
              />
            </Campo>

            <Campo
              label="Custo *"
              className="col-span-2"
              falta={faltaNome}
              dica="Escolha da lista do método ou digite o seu. O que você digitar entra no catálogo e vira sugestão da próxima vez."
            >
              <ComboboxBusca
                value={nome}
                onChange={setNome}
                options={sugestoes}
                disabled={!categoriaId}
                // O botão do combobox não é `.glass-input` e a borda do Campo
                // não o alcança: o vermelho vai direto nele.
                className={cn(faltaNome && '!border-destructive')}
                placeholder="Escolha ou digite…"
                searchPlaceholder="Buscar custo…"
                emptyLabel="Digite para criar um custo novo."
                // "Seus custos": a lista é DESTE buffet. Ela nasce com os itens
                // da planilha do método, mas o que cada um cria fica só nele.
                rotuloLista="Seus custos"
                rotuloNovo="Novo custo"
                // Abre um campo de nome em vez de só mover o cursor: clicar em
                // "Novo custo" com a busca vazia parecia não fazer nada.
                onNovo={(texto) => setNovoCusto(texto)}
                acoes={podeEditar ? [{
                  rotulo: 'Gerenciar lista de custos',
                  icone: Settings2,
                  onSelecionar: () => setGerenciar(true),
                }] : undefined}
                maxLength={80}
              />
            </Campo>

            {/*
              Os campos do DINHEIRO numa faixa só: valor, frequência, nº de
              parcelas, 1ª e última. Eles se leem como uma frase única — "R$
              300,00, parcelado, 27×, de 23/05/2025 a 23/07/2027" — e quebrar
              isso em dois andares obrigava a subir e descer o olho para
              conferir a mesma frase.

              No celular voltam a ser dois por linha, que é o que cabe.
            */}
            <div
              className={cn(
                // `items-end`: se algum rótulo quebrar em duas linhas, os campos
                // continuam alinhados pela base em vez de escadinha.
                'col-span-2 grid grid-cols-2 items-end gap-x-3 gap-y-3',
                // Larguras medidas campo a campo: as DATAS mandam (a 1ª precisa
                // de ~146px para "23/07/2027" com ícone e seta, senão vira
                // "08/0…"; a última não tem seta e cabe em menos) e "Parcelas"
                // nunca passa de três dígitos. O que sobra fica com o valor,
                // que é o campo mais usado e o único que cresce sem limite.
                //
                // A recorrente tem menos a dizer: sem parcelas e sem data, ela
                // é só valor e frequência.
                !unica ? 'sm:grid-cols-[1fr_118px_66px_146px_132px]'
                  : recorrente ? 'sm:grid-cols-[1fr_160px]'
                  : 'sm:grid-cols-[1fr_150px_150px]',
              )}
            >
              <Campo
                label={unica ? 'Valor' : 'Valor da parcela'}
                dica={unica
                  ? 'O valor de uma cobrança: o que se paga por mês na recorrente ou o pagamento inteiro na que acontece uma vez só. Ao abrir, o campo já vem com o número mais recente: o deste mês ou o do mês passado. Salvar atualiza a referência do cadastro, que é o ponto de partida de todos os meses.'
                  : 'O valor de uma parcela. O total da compra o sistema calcula. Ao abrir, o campo já vem com o número mais recente: o desta parcela neste mês ou o do mês passado.'}
              >
                <CampoDinheiro valor={valor} onChange={setValor} onEnter={() => gravar(false)} />
              </Campo>

              <Campo
                label="Frequência"
                dica="“Parcelado” é a compra dividida em N vezes, que acaba na última parcela e sai sozinha do ponto de equilíbrio. “Única” é uma cobrança só. Marque “Recorrente” ao lado se ela se repete todo mês (água, aluguel, salários), deixe desmarcado se acontece uma vez só."
              >
                <Selecao
                  // "Única" não vive no banco: é o parcelado de uma parcela, e
                  // é assim que ele volta a aparecer escolhido ao reabrir. Fora
                  // dela quem manda é a periodicidade gravada — fixar
                  // "parcelado" aqui fazia a conta de luz abrir escrito
                  // "Parcelado" mesmo sendo mensal, com os campos de parcela
                  // ausentes ao lado desmentindo o rótulo.
                  value={unica ? COBRANCA_UNICA : periodicidade}
                  onChange={escolherCobranca}
                  options={OPCOES_COBRANCA}
                  className="px-2"
                />
              </Campo>

              {/* "Parcelas" e não "Nº de parcelas": na coluna estreita o rótulo
                  longo quebraria em duas linhas e desalinharia a faixa. */}
              {!unica && (
              <>
              <Campo
                label="Parcelas"
                dica="Em quantas vezes a conta foi dividida. Nasce em 12 (o ano fechado) e você troca. Digitar 1 aqui é o mesmo que escolher “Única” ao lado."
              >
                <input
                  type="number" min={1} max={120}
                  value={parcelas}
                  onChange={(e) => setParcelas(e.target.value)}
                  placeholder="12"
                  // px-2: com as setinhas do campo numérico, o padding padrão
                  // não deixava os dois dígitos aparecerem.
                  className={cn(inputCls, 'px-2 text-right')}
                />
              </Campo>

              <Campo
                label="1ª parcela *"
                falta={faltaData}
                dica="Quando vence a primeira. É por ela que o sistema sabe em que mês a conta começa a pesar e em que mês ela acaba."
              >
                <CampoData
                  valor={primeiraParcela}
                  onChange={setPrimeiraParcela}
                  compacto={false}
                  title="Vencimento da 1ª parcela"
                  placeholder="Escolher"
                  // O CampoData é um botão: a borda do Campo não chega nele.
                  className={cn(faltaData && '!border-destructive')}
                />
              </Campo>

              {/*
                A ÚLTIMA PARCELA, calculada e CONGELADA.

                É a conta que o gestor fazia no dedo antes de salvar ("10× a
                partir de maio… acaba em fevereiro?"), e errar nela é errar o
                mês em que a despesa fixa cai. Aparecer aqui, do lado da
                primeira, é o que deixa conferir antes de gravar em vez de
                descobrir depois na linha do tempo.

                Campo travado de propósito: quem manda são o nº de parcelas e a
                1ª. Um terceiro campo editável seria a terceira versão da mesma
                data, e as três divergiriam no primeiro reajuste.
              */}
              <Campo
                label="Última parcela"
                dica="Calculada: a 1ª parcela mais o número de parcelas. Não se digita: quem manda são os dois campos ao lado. Na cobrança única ela é a própria 1ª."
              >
                {/*
                  Cinza e SEM borda: borda é o convite para clicar, e aqui não
                  há o que clicar. Ao lado do campo branco da 1ª parcela, a
                  diferença de fundo já diz qual dos dois é seu e qual é do
                  sistema — sem precisar de cadeado nem de aviso de "somente
                  leitura".

                  A borda transparente fica para a altura bater com a do campo
                  ao lado, que tem 1px de borda.
                */}
                <div
                  className="flex cursor-default items-center gap-2 rounded-lg border border-transparent bg-muted px-3 py-2 text-[13.5px] text-muted-foreground"
                  title={primeiraParcela && janela
                    ? `${janela.total}×, a última vence em ${dataBr(janela.ultima)}`
                    : 'Escolha a 1ª parcela para o sistema calcular'}
                >
                  <CalendarCheck className="h-4 w-4 shrink-0" />
                  <span className={cn('truncate', primeiraParcela && 'text-foreground')}>
                    {primeiraParcela && janela ? dataBr(janela.ultima) : 'Escolha a 1ª'}
                  </span>
                </div>
              </Campo>
              </>
              )}

              {/*
                A DATA da cobrança que acontece uma vez só.

                A recorrente não tem: ela vale desde sempre e vai até o dia em
                que for desativada. Esta aqui precisa dizer em que mês cai,
                senão o sistema a trataria como perpétua — um pagamento único
                pesando todo mês, para sempre.
              */}
              {unica && !recorrente && (
                <Campo
                  label="Pagamento em *"
                  falta={faltaData}
                  dica="O dia em que essa conta é paga. É o único mês em que ela pesa no ponto de equilíbrio."
                >
                  <CampoData
                    valor={primeiraParcela}
                    onChange={setPrimeiraParcela}
                    compacto={false}
                    title="Data do pagamento"
                    placeholder="Escolher"
                    className={cn(faltaData && '!border-destructive')}
                  />
                </Campo>
              )}

              {/*
                AS DUAS CAIXAS da cobrança única, na ordem em que se pensa:
                "isso repete?" e, só então, "o valor muda?".

                A segunda fica DESABILITADA enquanto a primeira não é marcada,
                em vez de sumir: escondê-la faria a faixa dançar a cada clique,
                e cinza-e-travada já diz "isto depende do de cima" sem precisar
                de frase nenhuma.

                Os "i" FORA dos <label> (e não dentro): assim o clique na
                explicação não marca a caixa de passagem.
              */}
              {unica && (
                <div className="col-span-2 flex flex-wrap items-center gap-x-5 gap-y-1 pb-1 sm:col-span-full">
                  <div className="flex items-center gap-1">
                    <label className="flex cursor-pointer items-center gap-2 text-[12.5px] text-foreground">
                      <input
                        type="checkbox"
                        checked={recorrente}
                        onChange={(e) => marcarRecorrente(e.target.checked)}
                        className="h-4 w-4 shrink-0 accent-primary"
                      />
                      Recorrente
                    </label>
                    <InfoDica rotulo="Sobre: recorrente">
                      A conta se repete todo mês e não acaba sozinha (água,
                      aluguel, salários, contador). Ela não tem data de início
                      nem de término: vale desde sempre e continua valendo até
                      você desativá-la aqui embaixo. Desmarcada, é um pagamento
                      que acontece uma vez só, na data ao lado.
                    </InfoDica>
                  </div>

                  <div className="flex items-center gap-1">
                    <label
                      className={cn(
                        'flex items-center gap-2 text-[12.5px]',
                        recorrente ? 'cursor-pointer text-foreground' : 'cursor-not-allowed text-muted-foreground',
                      )}
                    >
                      <input
                        type="checkbox"
                        checked={recorrente && varia}
                        disabled={!recorrente}
                        onChange={(e) => setVaria(e.target.checked)}
                        className="h-4 w-4 shrink-0 accent-primary disabled:opacity-50"
                      />
                      O valor muda todo mês
                    </label>
                    <InfoDica rotulo="Sobre: o valor muda todo mês">
                      Água, luz, gás, tarifa de cartão: as contas que chegam
                      diferentes toda vez. Marcada, esta conta nasce em branco
                      quando o mês é puxado, esperando a fatura. Desmarcada, ela
                      nasce já repetindo o valor do mês passado, como o aluguel.
                      Só faz sentido em conta recorrente: o que acontece uma vez
                      não tem "mês que vem".
                    </InfoDica>
                  </div>
                </div>
              )}
            </div>
          </Grade>

          {/* O reflexo do que foi digitado, na hora: é o que a planilha fazia na
              coluna "Anual" ao lado do custo mensal. */}
          <div className="space-y-2 rounded-lg border border-border bg-muted/40 px-3 py-2.5">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Peso no mês</p>
                <p className="text-[15px] font-bold text-foreground">{brl(mensal)}</p>
              </div>
              <div className="text-right">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  {parcelado ? 'Sai no ano' : 'No ano'}
                </p>
                <p className="text-[15px] font-bold text-foreground">{brl(anual)}</p>
              </div>
            </div>

            {/* No parcelado o que interessa é o total negociado e o mês em que
                a despesa some — nenhum dos dois cabe nas duas colunas acima. */}
            {parcelado && !unica && janela && (
              <p className="border-t border-border/70 pt-2 text-[12.5px] text-muted-foreground">
                {janela.total}× de <strong className="text-foreground">{brl(valor)}</strong>
                {' = '}<strong className="text-foreground">{brl(janela.valorTotal)}</strong> no total
                {/* A data da última saiu daqui: agora ela é o campo congelado
                    lá em cima, e repetir o mesmo mês em dois lugares é como
                    duas telas do mesmo número começam a divergir. */}
                {janela.situacao === 'encerrado' && ' · já encerrado'}
                {janela.situacao === 'a_comecar' && (
                  <> · começa em <strong className="text-foreground">{mesAno(janela.primeira)}</strong></>
                )}
              </p>
            )}
          </div>

          <Campo label="Observações">
            <AreaTexto
              value={observacoes}
              onChange={(e) => setObservacoes(e.target.value)}
              placeholder="Contrato, vencimento, com quem foi negociado…"
            />
          </Campo>

          {/*
            DESATIVAR — como uma conta recorrente acaba.

            O parcelamento sai sozinho depois da última parcela, mas o aluguel
            da sala que o buffet devolveu não tem última parcela nenhuma: sem
            isto, a única saída era excluir a conta, e excluir leva junto o
            histórico dos meses em que ela existiu de verdade.

            Só na edição: não se cadastra uma conta já desligada.
          */}
          {editando && (
            <div
              className={cn(
                'flex items-center gap-1 rounded-lg border px-3 py-2 transition-colors',
                fim ? 'border-destructive/40 bg-destructive/[0.05]' : 'border-border bg-muted/40',
              )}
            >
              <label className="flex cursor-pointer items-center gap-2 text-[12.5px] text-foreground">
                <input
                  type="checkbox"
                  checked={!!fim}
                  onChange={(e) => setFim(e.target.checked ? fimDesteMes : null)}
                  className="h-4 w-4 shrink-0 accent-destructive"
                />
                Desativar esta conta
                {fim && (
                  <span className="text-muted-foreground">· vale até {rotuloMes(fim)}</span>
                )}
              </label>
              <InfoDica rotulo="Sobre: desativar esta conta">
                A conta vale até o fim do mês em que você desativou e some dos
                meses seguintes. Os meses anteriores ficam intactos, com os
                valores que já foram lançados. É por isso que se desativa em
                vez de excluir. Para trazer de volta, é só desmarcar.
              </InfoDica>
            </div>
          )}
        </div>

        <DialogFooter className="gap-2 sm:gap-2">
          <Button variant="ghost" onClick={() => onOpenChange(false)} disabled={salvando}>
            <X className="h-4 w-4" /> Cancelar
          </Button>
          {!editando && (
            // Ninguém lança um custo fixo só: são vinte de uma sentada.
            <Button
              variant="outline"
              onClick={() => gravar(true)}
              disabled={salvando || faltaCampo}
              title={salvando ? undefined : dicaFalta}
            >
              Salvar e lançar outro
            </Button>
          )}
          <Button onClick={() => gravar(false)} disabled={salvando || faltaCampo} title={salvando ? undefined : dicaFalta}>
            {salvando ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
            Salvar
          </Button>
        </DialogFooter>
      </DialogContent>

      {/* Fora do DialogContent de propósito: o conteúdo do diálogo continua
          montado atrás, então o que já foi preenchido sobrevive à ida e volta
          ao gerenciador. Mesmo desenho do ClientePicker → ClienteForm. */}
      <GerenciarCustosDialog
        open={gerenciar}
        onOpenChange={setGerenciar}
        empresaId={empresaId}
        categorias={categorias}
        itens={itens}
        custos={custos}
        podeEditar={podeEditar}
      />

      <InputDialog
        open={novaCategoria}
        onOpenChange={setNovaCategoria}
        title="Nova categoria de custo"
        placeholder="Marketing, frota, manutenção…"
        // A descrição no MESMO passo do nome: perguntada depois, ela vira uma
        // tarefa que ninguém volta para fazer — e o grupo fica sem o "i" que
        // responde "o que entra aqui?" na hora do lançamento.
        descricao={{
          rotulo: 'O que entra nesta categoria (opcional)',
          placeholder: 'Combustível, manutenção e seguro dos veículos do buffet…',
        }}
        onConfirm={criarCategoriaNova}
      />

      {/* O nome do custo novo. Só entra no catálogo ao SALVAR o lançamento
          (é o `garantirItem` do gravar) — aqui ele apenas preenche o campo,
          para ninguém encher a lista de itens que nunca viraram custo. */}
      <InputDialog
        key={novoCusto ?? ''}
        open={novoCusto !== null}
        onOpenChange={(o) => { if (!o) setNovoCusto(null); }}
        title="Novo custo"
        defaultValue={novoCusto ?? ''}
        placeholder="Seguro do galpão, especialização, alarme…"
        onConfirm={(v) => { setNome(v); setNovoCusto(null); }}
      />
    </Dialog>
  );
}

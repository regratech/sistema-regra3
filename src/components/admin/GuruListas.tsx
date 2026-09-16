// As listas das plataformas de venda: clientes e vendas.
//
// São dados só de leitura, que chegam do Guru e da Kirvano. Nada aqui cria
// conta, libera acesso ou manda e-mail — é a base para enxergar quem comprou o
// quê, e o material do painel de análise.
//
// As duas plataformas aparecem JUNTAS, numa base só, e o filtro de origem
// separa quando alguém precisa. Quem comprou nas duas continua sendo uma linha
// só na lista de clientes, com as duas origens ao lado: a origem é da VENDA, e
// forçar uma resposta única por pessoa seria inventar dado.
//
// TUDO É PAGINADO E ORDENADO NO BANCO, de propósito. São milhares de linhas e a
// API REST do Supabase corta em 1000 por padrão SEM AVISAR: ordenar no
// navegador ordenaria só a página visível e daria a impressão de que "o maior
// valor" é o maior de 50. Foi exatamente o bug que a contagem de produtos teve.
import { Fragment, useState } from 'react';
import { useQuery, keepPreviousData } from '@tanstack/react-query';
import { format, parseISO } from 'date-fns';
import { ChevronLeft, ChevronRight, ChevronsUpDown, ChevronUp, ChevronDown } from 'lucide-react';
import CampoBusca from '@/components/CampoBusca';
import FiltroDropdown from '@/components/FiltroDropdown';
import BotaoBuscarVendas from '@/components/admin/BotaoBuscarVendas';
import {
  listarCompradores, listarVendas, opcoesDeVendas, comprasDoCliente,
  nomeDoStatus, nomeDoMetodo, nomeDaOrigem, OPCOES_ORIGEM,
  type OrdemCliente, type OrdemVenda, type Origem,
} from '@/lib/guru-admin';

const dinheiro = (v: number | null) =>
  v == null ? '' : v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

const dia = (iso: string | null) => {
  if (!iso) return '';
  try { return format(parseISO(iso), 'dd/MM/yy'); } catch { return ''; }
};

const CABECALHO =
  'border-b border-border bg-muted/50 text-center text-[11px] font-semibold uppercase tracking-wider text-muted-foreground';

/**
 * Cabeçalho que ordena a tabela.
 *
 * A seta some quando a coluna não é a ativa, mas o espaço dela fica: sem isso a
 * largura da coluna dança a cada clique.
 */
function Th<T extends string>({
  campo, atual, asc, onOrdenar, children, className = '',
}: {
  campo?: T;
  atual?: T;
  asc?: boolean;
  onOrdenar?: (campo: T) => void;
  children: React.ReactNode;
  className?: string;
}) {
  if (!campo || !onOrdenar) {
    return <th className={`px-2 py-2.5 sm:px-3 ${className}`}>{children}</th>;
  }
  const ativa = atual === campo;
  const Seta = !ativa ? ChevronsUpDown : asc ? ChevronUp : ChevronDown;
  return (
    <th className={`px-2 py-2.5 sm:px-3 ${className}`}>
      <button
        type="button"
        onClick={() => onOrdenar(campo)}
        title={`Ordenar por ${String(children).toLowerCase()}`}
        className={`mx-auto flex items-center gap-1 rounded transition-colors hover:text-foreground ${
          ativa ? 'text-foreground' : ''
        }`}
      >
        {children}
        <Seta className={`h-3 w-3 shrink-0 ${ativa ? 'opacity-100' : 'opacity-35'}`} />
      </button>
    </th>
  );
}

function Paginacao({
  pagina, total, porPagina, onMudar,
}: { pagina: number; total: number; porPagina: number; onMudar: (p: number) => void }) {
  const ultima = Math.max(0, Math.ceil(total / porPagina) - 1);
  if (total <= porPagina) return null;
  return (
    <div className="flex items-center justify-between gap-2 pt-1">
      <span className="text-[12px] tabular-nums text-muted-foreground">
        {pagina * porPagina + 1} a {Math.min((pagina + 1) * porPagina, total)} de {total.toLocaleString('pt-BR')}
      </span>
      <div className="flex gap-1">
        <button type="button" disabled={pagina === 0} onClick={() => onMudar(pagina - 1)}
          className="rounded-md border border-border p-1.5 text-muted-foreground transition-colors hover:bg-muted disabled:opacity-40">
          <ChevronLeft className="h-4 w-4" />
        </button>
        <button type="button" disabled={pagina >= ultima} onClick={() => onMudar(pagina + 1)}
          className="rounded-md border border-border p-1.5 text-muted-foreground transition-colors hover:bg-muted disabled:opacity-40">
          <ChevronRight className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}

/**
 * Clicar na coluna ativa inverte a direção; clicar noutra troca e volta ao
 * padrão dela (dinheiro do maior para o menor, nome de A a Z).
 *
 * O nome começa com `use` porque é exigência do React para hook — o resto do
 * código do projeto é em português, mas essa parte a ferramenta impõe.
 */
function useOrdem<T extends string>(inicial: T) {
  const [campo, setCampo] = useState<T>(inicial);
  const [asc, setAsc] = useState<boolean | undefined>(undefined);
  const ordenar = (novo: T) => {
    if (novo === campo) setAsc((a) => !a);
    else { setCampo(novo); setAsc(undefined); }
  };
  return { campo, asc, ordenar };
}

// ── Clientes ──────────────────────────────────────────────────────────────

/**
 * A ficha de compras de um cliente, aberta debaixo da linha dele.
 *
 * Só busca quando abre: 50 clientes na tela × N compras cada seria a lista
 * inteira de vendas carregada para mostrar nenhuma. E só o que foi pago —
 * tentativa recusada já está contada na coluna "Tentativas".
 */
function ComprasDoCliente({ compradorId }: { compradorId: string }) {
  const { data, isLoading } = useQuery({
    queryKey: ['guru-compras-cliente', compradorId],
    queryFn: () => comprasDoCliente(compradorId),
  });

  if (isLoading) return <p className="py-3 text-[12.5px] text-muted-foreground">Carregando as compras…</p>;
  if (!data?.length) {
    return (
      <p className="py-3 text-[12.5px] text-muted-foreground">
        Nenhuma compra aprovada, só tentativas que não foram pagas.
      </p>
    );
  }

  return (
    <div className="py-1">
      {/* No celular a tabela vira lista: as cinco colunas somam mais de 300px
          só nas larguras fixas (data, pagamento, valor), e numa tela de 360px
          o que sobrava para produto e oferta era uma letra por linha, com os
          títulos das colunas um por cima do outro. */}
      {/* `sticky left-0` com a largura presa à tela: a tabela de fora rola
          para o lado em tela muito estreita, e sem isto metade da ficha ficava
          escondida à direita junto com a coluna Conta. */}
      <ul className="sticky left-0 flex max-w-[calc(100vw-2.75rem)] flex-col gap-2 sm:hidden">
        {data.map((c) => (
          <li key={c.transacao_id} className="rounded-lg border border-border/60 bg-background/60 p-2.5">
            {/* break-words: nome de produto vem com colchetes e caixa alta e
                às vezes não tem espaço onde quebrar. */}
            <p className="break-words text-[12.5px] font-medium text-foreground">{c.produto_nome ?? ''}</p>
            {c.oferta_nome && (
              <p className="break-words text-[11.5px] text-muted-foreground">{c.oferta_nome}</p>
            )}
            <p className="mt-1 flex items-baseline justify-between gap-2 text-[11.5px] text-muted-foreground">
              <span className="min-w-0 truncate tabular-nums">
                {dia(c.criada_em)} · {nomeDoMetodo(c.metodo)}
              </span>
              <span className="whitespace-nowrap font-semibold tabular-nums text-foreground">
                {dinheiro(c.valor)}
              </span>
            </p>
          </li>
        ))}
      </ul>

      {/* `table-fixed` + colgroup: sem isso, um nome de produto comprido
          empurra a tabela de dentro, que empurra a de fora, e a última coluna
          (Conta) sai da tela. Com largura fixa o nome quebra em duas linhas e
          nada estoura. Produto e oferta dividem o espaço que sobra. */}
      <table className="hidden w-full table-fixed text-[12.5px] sm:table">
        <colgroup>
          <col className="w-[68px]" />
          <col className="w-[32%]" />
          <col className="w-[32%]" />
          <col className="w-[124px]" />
          <col className="w-[112px]" />
        </colgroup>
        <thead>
          <tr className="text-left text-[10.5px] font-semibold uppercase tracking-wider text-muted-foreground">
            <th className="px-2 py-1.5 font-semibold">Data</th>
            <th className="px-2 py-1.5 font-semibold">Produto</th>
            <th className="px-2 py-1.5 font-semibold">Oferta</th>
            <th className="px-2 py-1.5 font-semibold">Pagamento</th>
            <th className="px-2 py-1.5 text-right font-semibold">Valor</th>
          </tr>
        </thead>
        <tbody>
          {data.map((c) => (
            <tr key={c.transacao_id} className="border-t border-border/50">
              <td className="whitespace-nowrap px-2 py-1.5 tabular-nums text-muted-foreground">
                {dia(c.criada_em)}
              </td>
              {/* break-words: nome de produto vem com colchetes e caixa alta e
                  às vezes não tem espaço onde quebrar. */}
              <td className="break-words px-2 py-1.5 text-foreground">{c.produto_nome ?? ''}</td>
              <td className="break-words px-2 py-1.5 text-muted-foreground">{c.oferta_nome ?? ''}</td>
              <td className="whitespace-nowrap px-2 py-1.5 text-muted-foreground">
                {nomeDoMetodo(c.metodo)}
              </td>
              {/* Sem coluna de situação: aqui só entra o que foi pago, então
                  ela diria "Aprovada" em todas as linhas. */}
              <td className="whitespace-nowrap px-2 py-1.5 text-right font-semibold tabular-nums text-foreground">
                {dinheiro(c.valor)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function Clientes() {
  const [busca, setBusca] = useState('');
  const [conta, setConta] = useState<string[]>([]);
  // "Tem ao menos uma compra nesta plataforma". Quem veio do cadastro e nunca
  // comprou sai da lista assim que uma plataforma é escolhida, que é o
  // esperado: sem compra não há origem.
  const [origem, setOrigem] = useState<string[]>([]);
  const [pagina, setPagina] = useState(0);
  // Uma ficha aberta por vez: duas abertas empurram a lista para longe e a
  // comparação, que é o motivo de abrir, se perde.
  const [aberto, setAberto] = useState<string | null>(null);
  // Abre pela inscrição mais recente: a lista serve para acompanhar quem está
  // entrando na base, e o topo dela é a última pessoa que chegou.
  const { campo, asc, ordenar } = useOrdem<OrdemCliente>('cadastro');

  const filtro = {
    busca,
    conta: (conta[0] ?? '') as '' | 'sim' | 'nao',
    origem: (origem[0] ?? '') as '' | Origem,
  };

  const { data, isLoading } = useQuery({
    queryKey: ['guru-compradores', filtro, campo, asc, pagina],
    queryFn: () => listarCompradores(filtro, campo, pagina, asc),
    // Segura a lista anterior enquanto a próxima carrega: sem isso a tabela
    // pisca em branco a cada tecla digitada na busca.
    placeholderData: keepPreviousData,
  });

  const linhas = data?.linhas ?? [];
  const mudarOrdem = (c: OrdemCliente) => { ordenar(c); setPagina(0); };

  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-2 gap-2 sm:flex sm:items-center">
        <CampoBusca
          value={busca}
          onChange={(v) => { setBusca(v); setPagina(0); }}
          placeholder="Buscar por nome ou e-mail..."
          className="col-span-2 sm:w-80"
        />
        {/* Não há dropdown de ordenação: todo cabeçalho da tabela ordena no
            clique, e repetir isso num controle à parte só criava duas verdades
            para a mesma coisa. */}
        {/* As mesmas palavras da coluna CONTA: "sim" e "não". */}
        <FiltroDropdown
          opcoes={[
            { value: 'sim', label: 'Sim' },
            { value: 'nao', label: 'Não' },
          ]}
          valores={conta}
          onChange={(v) => { setConta(v.slice(-1)); setPagina(0); }}
          rotuloTodos="Conta"
          title="Filtrar por quem já tem conta no sistema"
          className="sm:w-28"
        />
        {/* As opções são fixas, não saem da base: assim a Kirvano já aparece
            aqui antes da primeira venda dela, e não depois. */}
        <FiltroDropdown
          opcoes={OPCOES_ORIGEM}
          valores={origem}
          onChange={(v) => { setOrigem(v.slice(-1)); setPagina(0); }}
          rotuloTodos="Origem"
          title="Filtrar pela plataforma onde a pessoa comprou"
          className="sm:w-32"
        />
      </div>

      {isLoading && !linhas.length && <p className="py-6 text-sm text-muted-foreground">Carregando…</p>}
      {!isLoading && !linhas.length && (
        <p className="py-6 text-sm text-muted-foreground">
          {busca ? 'Nenhum cliente com esse termo.'
            : conta.length || origem.length ? 'Nenhum cliente com esse filtro.'
            : 'Nenhum cliente importado ainda.'}
        </p>
      )}

      {/* overflow-x-auto: em tela estreita a tabela rola sozinha em vez de
          empurrar a página inteira para o lado. */}
      <div className="overflow-x-auto rounded-xl border border-border">
        <table className="w-full text-sm">
          <thead>
            <tr className={CABECALHO}>
              <Th campo="nome" atual={campo} asc={asc} onOrdenar={mudarOrdem}>Cliente</Th>
              <Th className="hidden lg:table-cell">E-mail</Th>
              <Th campo="cadastro" atual={campo} asc={asc} onOrdenar={mudarOrdem}
                className="hidden whitespace-nowrap md:table-cell">Inscrição</Th>
              <Th campo="valor" atual={campo} asc={asc} onOrdenar={mudarOrdem}>Gastou</Th>
              <Th campo="compras" atual={campo} asc={asc} onOrdenar={mudarOrdem}
                className="hidden sm:table-cell">Compras</Th>
              <Th campo="tentativas" atual={campo} asc={asc} onOrdenar={mudarOrdem}
                className="hidden sm:table-cell">Tentativas</Th>
              <Th campo="primeira" atual={campo} asc={asc} onOrdenar={mudarOrdem}
                className="hidden whitespace-nowrap xl:table-cell">1ª compra</Th>
              <Th campo="recente" atual={campo} asc={asc} onOrdenar={mudarOrdem}
                className="hidden whitespace-nowrap sm:table-cell">Última</Th>
              {/* Origem não ordena, só filtra: é lista, e ordenar por lista não
                  responde pergunta nenhuma. Mesma decisão da coluna Conta. */}
              <Th className="hidden whitespace-nowrap md:table-cell">Origem</Th>
              <Th className="whitespace-nowrap">Conta</Th>
            </tr>
          </thead>
          <tbody className="text-center">
            {linhas.map((c) => (
              <Fragment key={c.comprador_id}>
              <tr
                onClick={() => setAberto((a) => (a === c.comprador_id ? null : c.comprador_id))}
                className={`cursor-pointer border-b border-border/60 transition-colors last:border-0 hover:bg-primary/[0.03] ${
                  aberto === c.comprador_id ? 'bg-primary/[0.04]' : ''
                }`}>
                <td className="px-2 py-2.5 sm:px-3">
                  {/* A linha inteira abre a ficha; a seta é só o sinal de que
                      dá para clicar. */}
                  <span className="flex items-center gap-1.5">
                    <ChevronRight className={`h-3.5 w-3.5 shrink-0 text-muted-foreground transition-transform ${
                      aberto === c.comprador_id ? 'rotate-90' : ''
                    }`} />
                    <span className="min-w-0 flex-1 text-left">
                      <span className="block max-w-[150px] truncate font-medium text-foreground sm:max-w-[220px]">
                        {c.nome || c.email || c.comprador_id}
                      </span>
                      {/* O e-mail entra embaixo do nome quando a coluna dele sai. */}
                      <span className="block max-w-[150px] truncate text-[11.5px] text-muted-foreground sm:max-w-[220px] lg:hidden">
                        {c.email ?? ''}
                      </span>
                    </span>
                  </span>
                </td>
                <td className="hidden px-2 py-2.5 sm:px-3 text-muted-foreground lg:table-cell">
                  <span className="mx-auto block max-w-[240px] truncate">{c.email ?? ''}</span>
                </td>
                {/* Data de cadastro no Guru. Fica "—" enquanto a importação de
                    contatos não roda: melhor vazio do que a data da importação
                    fingindo ser a data de inscrição. */}
                <td className="hidden whitespace-nowrap px-2 py-2.5 sm:px-3 tabular-nums text-muted-foreground md:table-cell">
                  {dia(c.cadastro_guru)}
                </td>
                <td className="whitespace-nowrap px-2 py-2.5 sm:px-3 font-semibold tabular-nums text-foreground">
                  {dinheiro(c.valor_total)}
                </td>
                <td className="hidden px-2 py-2.5 tabular-nums text-foreground sm:table-cell sm:px-3">
                  {c.compras_pagas}
                </td>
                {/* Tentativas separadas das pagas: 17 tentativas com 1 paga é
                    cartão recusado, não cliente fiel. Fica em destaque só
                    quando sobra tentativa — igual é o caso comum e virar tudo
                    escuro esconderia justamente o que interessa. */}
                <td className={`hidden px-2 py-2.5 tabular-nums sm:table-cell sm:px-3 ${
                  c.compras > c.compras_pagas ? 'font-medium text-amber-600 dark:text-amber-400' : 'text-muted-foreground'
                }`}>
                  {c.compras}
                </td>
                <td className="hidden whitespace-nowrap px-2 py-2.5 sm:px-3 tabular-nums text-muted-foreground xl:table-cell">
                  {dia(c.primeira_compra)}
                </td>
                <td className="hidden whitespace-nowrap px-2 py-2.5 tabular-nums text-muted-foreground sm:table-cell sm:px-3">
                  {dia(c.ultima_compra)}
                </td>
                {/* Onde esta pessoa comprou. Quem comprou nas duas plataformas
                    mostra as duas; quem veio do cadastro e nunca comprou fica
                    em branco, que é a verdade do dado. */}
                <td className="hidden whitespace-nowrap px-2 py-2.5 sm:px-3 text-muted-foreground md:table-cell">
                  {c.origens.map(nomeDaOrigem).join(' · ')}
                </td>
                <td className="px-2 py-2.5 sm:px-3">
                  {/* Já virou conta no sistema? Hoje ninguém virou: a
                      importação é só de dado, e promover a usuário é ação
                      explícita e posterior. */}
                  <span className={`rounded-full px-2 py-0.5 text-[10.5px] font-semibold ${
                    c.user_id ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400' : 'bg-muted text-muted-foreground'
                  }`}>
                    {c.user_id ? 'Sim' : 'Não'}
                  </span>
                </td>
              </tr>
              {aberto === c.comprador_id && (
                <tr className="border-b border-border/60 bg-muted/30">
                  {/* Dez, e não nove: a coluna Origem entrou. Este número tem
                      de acompanhar o cabeçalho, senão a ficha aberta empurra a
                      tabela e a última coluna sai da linha. */}
                  <td colSpan={10} className="px-2 pb-3 pt-1 text-left sm:px-4">
                    <ComprasDoCliente compradorId={c.comprador_id} />
                  </td>
                </tr>
              )}
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>

      <Paginacao pagina={pagina} total={data?.total ?? 0} porPagina={50} onMudar={setPagina} />
    </div>
  );
}

// ── Vendas ────────────────────────────────────────────────────────────────

const COR_STATUS: Record<string, string> = {
  approved: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400',
  completed: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400',
  refunded: 'bg-destructive/15 text-destructive',
  chargeback: 'bg-destructive/15 text-destructive',
  dispute: 'bg-amber-500/15 text-amber-700 dark:text-amber-400',
  canceled: 'bg-muted text-muted-foreground',
  expired: 'bg-muted text-muted-foreground',
  waiting_payment: 'bg-sky-500/15 text-sky-700 dark:text-sky-400',
};

export function Vendas() {
  const [busca, setBusca] = useState('');
  const [status, setStatus] = useState<string[]>([]);
  const [produto, setProduto] = useState<string[]>([]);
  const [oferta, setOferta] = useState<string[]>([]);
  const [metodo, setMetodo] = useState<string[]>([]);
  const [origem, setOrigem] = useState<string[]>([]);
  const [pagina, setPagina] = useState(0);
  const { campo, asc, ordenar } = useOrdem<OrdemVenda>('data');

  const filtro = {
    busca,
    status: status[0] ?? '',
    produto: produto[0] ?? '',
    oferta: oferta[0] ?? '',
    metodo: metodo[0] ?? '',
    origem: (origem[0] ?? '') as '' | Origem,
  };

  const { data, isLoading } = useQuery({
    queryKey: ['guru-vendas', filtro, campo, asc, pagina],
    queryFn: () => listarVendas(filtro, pagina, campo, asc),
    placeholderData: keepPreviousData,
  });

  // As opções vêm da base. As ofertas dependem do produto escolhido e as três
  // listas dependem da plataforma — daí os dois entrarem na chave: trocar de
  // produto refaz a lista de ofertas, e trocar de plataforma refaz as três.
  const { data: opcoes } = useQuery({
    queryKey: ['guru-opcoes-vendas', filtro.produto, filtro.origem],
    queryFn: () => opcoesDeVendas(filtro.produto, filtro.origem),
    staleTime: 5 * 60 * 1000,
    placeholderData: keepPreviousData,
  });

  const linhas = data?.linhas ?? [];
  const mudarOrdem = (c: OrdemVenda) => { ordenar(c); setPagina(0); };
  /** Todo filtro volta para a primeira página: a 7ª página do filtro anterior
      quase nunca existe no novo, e a tela apareceria vazia sem motivo. */
  const filtrar = (set: (v: string[]) => void) => (v: string[]) => {
    set(v.slice(-1));
    setPagina(0);
  };
  const lista = (valores: string[] | undefined, nome: (v: string) => string = (v) => v) =>
    (valores ?? []).map((v) => ({ value: v, label: nome(v) }));

  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center">
        <CampoBusca
          value={busca}
          onChange={(v) => { setBusca(v); setPagina(0); }}
          placeholder="Buscar por cliente ou produto..."
          className="col-span-2 sm:w-72"
        />
        <BotaoBuscarVendas />
        {/* A origem vem ANTES dos outros filtros porque ela recorta os três:
            escolher a plataforma e continuar vendo produto que só a outra vende
            seria oferecer um filtro que devolve lista vazia. Por isso trocar de
            plataforma limpa produto, oferta e pagamento. */}
        <FiltroDropdown
          opcoes={OPCOES_ORIGEM}
          valores={origem}
          onChange={(v) => {
            setOrigem(v.slice(-1));
            setProduto([]);
            setOferta([]);
            setMetodo([]);
            setPagina(0);
          }}
          rotuloTodos="Origem"
          title="Filtrar pela plataforma que vendeu"
          className="sm:w-32"
        />
        <FiltroDropdown
          opcoes={lista(opcoes?.produtos)}
          valores={produto}
          onChange={(v) => {
            setProduto(v.slice(-1));
            // A oferta pertence ao produto: mantê-la ao trocar de produto
            // deixaria a lista vazia sem que ninguém entendesse por quê.
            setOferta([]);
            setPagina(0);
          }}
          rotuloTodos="Produto"
          title="Filtrar por produto"
          className="sm:w-40"
          // Nome de produto do Guru é comprido e todos começam igual; no
          // tamanho do botão a lista viraria "Congresso de Ge…" repetido.
          classeMenu="w-[min(420px,90vw)]"
        />
        <FiltroDropdown
          opcoes={lista(opcoes?.ofertas)}
          valores={oferta}
          onChange={filtrar(setOferta)}
          rotuloTodos="Oferta"
          title="Filtrar por oferta"
          className="sm:w-36"
          classeMenu="w-[min(420px,90vw)]"
        />
        <FiltroDropdown
          opcoes={[
            { value: 'pagas', label: 'Só as pagas' },
            { value: 'approved', label: 'Aprovadas' },
            { value: 'refunded', label: 'Reembolsadas' },
            { value: 'chargeback', label: 'Chargeback' },
            { value: 'dispute', label: 'Reembolso solicitado' },
            { value: 'canceled', label: 'Canceladas' },
            { value: 'expired', label: 'Expiradas' },
          ]}
          valores={status}
          onChange={filtrar(setStatus)}
          rotuloTodos="Situação"
          title="Filtrar por situação"
          className="sm:w-40"
        />
        <FiltroDropdown
          opcoes={lista(opcoes?.metodos, nomeDoMetodo)}
          valores={metodo}
          onChange={filtrar(setMetodo)}
          rotuloTodos="Pagamento"
          title="Filtrar por forma de pagamento"
          className="sm:w-40"
        />
      </div>

      {isLoading && !linhas.length && <p className="py-6 text-sm text-muted-foreground">Carregando…</p>}
      {!isLoading && !linhas.length && (
        <p className="py-6 text-sm text-muted-foreground">Nenhuma venda com esse filtro.</p>
      )}

      <div className="overflow-x-auto rounded-xl border border-border">
        <table className="w-full text-sm">
          <thead>
            <tr className={CABECALHO}>
              <Th campo="data" atual={campo} asc={asc} onOrdenar={mudarOrdem}
                className="whitespace-nowrap">Data</Th>
              <Th campo="cliente" atual={campo} asc={asc} onOrdenar={mudarOrdem}>Cliente</Th>
              {/* No celular o produto entra embaixo do cliente, como a oferta
                  já faz embaixo do produto: quatro colunas de texto não cabem
                  em 360px sem a tabela vazar pela direita. */}
              <Th campo="produto" atual={campo} asc={asc} onOrdenar={mudarOrdem}
                className="hidden sm:table-cell">Produto</Th>
              <Th className="hidden xl:table-cell">Oferta</Th>
              <Th campo="status" atual={campo} asc={asc} onOrdenar={mudarOrdem}
                className="hidden sm:table-cell">Situação</Th>
              <Th className="hidden sm:table-cell">Pagamento</Th>
              <Th className="hidden md:table-cell">Origem</Th>
              <Th campo="valor" atual={campo} asc={asc} onOrdenar={mudarOrdem}>Valor</Th>
            </tr>
          </thead>
          <tbody className="text-center">
            {linhas.map((v) => (
              <tr key={v.transacao_id}
                className="border-b border-border/60 transition-colors last:border-0 hover:bg-primary/[0.03]">
                <td className="whitespace-nowrap px-2 py-2.5 sm:px-3 tabular-nums text-muted-foreground">
                  {dia(v.criada_em)}
                </td>
                <td className="px-2 py-2.5 sm:px-3">
                  <span className="mx-auto block max-w-[150px] truncate font-medium text-foreground sm:max-w-[180px]"
                    title={v.comprador_email ?? ''}>
                    {v.comprador_nome || v.comprador_email || ''}
                  </span>
                  {/* O e-mail identifica quando dois clientes têm o mesmo nome,
                      e é por ele que o suporte procura. */}
                  {v.comprador_nome && v.comprador_email && (
                    <span className="mx-auto block max-w-[150px] truncate text-[11px] text-muted-foreground sm:max-w-[180px]">
                      {v.comprador_email}
                    </span>
                  )}
                  {/* Só no celular, onde as colunas Produto e Situação não
                      existem: o que elas diziam entra aqui embaixo do cliente. */}
                  <span className="mx-auto block max-w-[150px] truncate text-[11px] text-muted-foreground sm:hidden"
                    title={v.produto_nome ?? ''}>
                    {v.produto_nome ?? ''}
                  </span>
                  <span className={`mt-0.5 inline-block whitespace-nowrap rounded-full px-1.5 py-0.5 text-[10px] font-semibold sm:hidden ${
                    COR_STATUS[v.status ?? ''] ?? 'bg-muted text-muted-foreground'
                  }`}>
                    {nomeDoStatus(v.status)}
                  </span>
                </td>
                <td className="hidden px-2 py-2.5 sm:px-3 sm:table-cell">
                  <span className="mx-auto block max-w-[230px] truncate text-foreground" title={v.produto_nome ?? ''}>
                    {v.produto_nome ?? ''}
                  </span>
                  {/* A oferta entra embaixo do produto quando a coluna dela sai. */}
                  {v.oferta_nome && (
                    <span className="mx-auto block max-w-[230px] truncate text-[11px] text-muted-foreground xl:hidden">
                      {v.oferta_nome}
                    </span>
                  )}
                </td>
                <td className="hidden px-2 py-2.5 sm:px-3 text-muted-foreground xl:table-cell">
                  <span className="mx-auto block max-w-[160px] truncate">{v.oferta_nome ?? ''}</span>
                </td>
                <td className="hidden px-2 py-2.5 sm:px-3 sm:table-cell">
                  <span className={`whitespace-nowrap rounded-full px-2 py-0.5 text-[10.5px] font-semibold ${
                    COR_STATUS[v.status ?? ''] ?? 'bg-muted text-muted-foreground'
                  }`}>
                    {nomeDoStatus(v.status)}
                  </span>
                </td>
                <td className="hidden whitespace-nowrap px-2 py-2.5 sm:px-3 text-muted-foreground sm:table-cell">
                  {nomeDoMetodo(v.metodo)}
                </td>
                {/* A plataforma que vendeu. Texto simples, sem selo: não é um
                    estado bom ou ruim, é só de onde a venda veio. */}
                <td className="hidden whitespace-nowrap px-2 py-2.5 sm:px-3 text-muted-foreground md:table-cell">
                  {nomeDaOrigem(v.origem)}
                </td>
                {/* Valor de venda não paga sai riscado: somar na cabeça o que
                    não entrou é o erro mais fácil de cometer olhando uma lista. */}
                <td className={`whitespace-nowrap px-2 py-2.5 sm:px-3 tabular-nums ${
                  v.pagou ? 'font-semibold text-foreground' : 'text-muted-foreground line-through'
                }`}>
                  {dinheiro(v.valor)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <Paginacao pagina={pagina} total={data?.total ?? 0} porPagina={50} onMudar={setPagina} />
    </div>
  );
}

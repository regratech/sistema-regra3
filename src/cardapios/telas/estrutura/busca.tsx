import { ChevronRight } from 'lucide-react';
import { useMemo, useState, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { unidadeCompra } from '@/cardapios/nucleo/calculo/item';
import { ideiasSugeridasPorBloco, produtosDasFontes } from '@/cardapios/nucleo/catalogo';
import { categoriasDaSecao, fontesDaSecao, itemDaBase } from '@/cardapios/nucleo/comandos/apoio';
import { tipoDoCardapio } from '@/cardapios/nucleo/formatos';
import type { Ideia, ItemProprio, Produto, SecaoCardapio } from '@/cardapios/nucleo/modelo';
import { formatarDinheiro } from '@/cardapios/nucleo/numeros';
import { capitalizarFrase, dividirNome } from '@/cardapios/nucleo/textos';
import { useItensProprios } from '@/cardapios/lib/consultas';
import { filtrarPorTexto } from '@/cardapios/lib/formato';
import { cn } from '@/lib/utils';
import { useEditor } from '../cardapio/editor';

/** Quantas opções cada grupo mostra antes de pedir para buscar. */
const LIMITE_DA_LISTA = 60;

interface Opcao {
  id: string;
  nome: string;
  detalhe: string;
  /** Texto no lugar do botão (ex.: "Já está nesta parte"). */
  indisponivel?: string;
}

/** Um grupo de opções dentro de uma lista (uma categoria da base, "Seus itens", uma lista do Guia). */
interface GrupoDeOpcoes {
  /** Sem título: as opções ficam soltas na lista. */
  titulo?: string;
  opcoes: Opcao[];
  /** O que o grupo diz quando está vazio (sem isso, o grupo vazio some). */
  vazio?: string;
  /** Grupo que abre e fecha (fechado: só o título e a contagem). Sem isso, sempre aberto. */
  aberto?: boolean;
  aoAlternar?: () => void;
}

function Opcoes(props: { opcoes: Opcao[]; acao: string; aoEscolher: (id: string) => void; vazio?: string }) {
  const visiveis = props.opcoes.slice(0, LIMITE_DA_LISTA);
  return (
    <>
      {visiveis.map((opcao) => (
        <li key={opcao.id} className="flex items-center justify-between gap-3 border-b px-2.5 py-1.5 last:border-b-0">
          <span className="min-w-0">
            <span className="block font-medium">{opcao.nome}</span>
            {opcao.detalhe && <span className="block truncate text-xs text-fraca">{opcao.detalhe}</span>}
          </span>
          {opcao.indisponivel ? (
            <span className="shrink-0 text-xs text-fraca">{opcao.indisponivel}</span>
          ) : (
            <Button variant="outline" size="sm" aria-label={`${props.acao}: ${opcao.nome}`} onClick={() => props.aoEscolher(opcao.id)}>
              {props.acao}
            </Button>
          )}
        </li>
      ))}
      {visiveis.length === 0 && props.vazio && <li className="px-2.5 py-3 text-sm text-fraca">{props.vazio}</li>}
      {props.opcoes.length > visiveis.length && (
        <li className="px-2.5 py-1.5 text-xs text-fraca">
          Mostrando {visiveis.length} de {props.opcoes.length}. Digite para encontrar os outros.
        </li>
      )}
    </>
  );
}

/** Uma coluna do painel: o título com a contagem e a lista, em grupos (ou solta, num grupo sem título). */
function ListaDeOpcoes(props: { titulo: string; grupos: GrupoDeOpcoes[]; acao: string; aoEscolher: (id: string) => void; vazio: string }) {
  const grupos = props.grupos.filter((grupo) => grupo.opcoes.length > 0 || grupo.vazio);
  const total = props.grupos.reduce((soma, grupo) => soma + grupo.opcoes.length, 0);
  return (
    <div className="min-w-0">
      <h3 className="mb-1.5 text-sm font-semibold">
        {props.titulo} <span className="font-normal text-fraca">({total})</span>
      </h3>
      <ul className="max-h-[320px] overflow-auto rounded-md border border-border/80 bg-card" aria-label={props.titulo}>
        {grupos.map((grupo, posicao) => {
          if (grupo.titulo === undefined) return <Opcoes key={posicao} opcoes={grupo.opcoes} acao={props.acao} aoEscolher={props.aoEscolher} vazio={grupo.vazio} />;
          const aberto = grupo.aberto ?? true;
          return (
            <li key={grupo.titulo} className="border-b last:border-b-0">
              {grupo.aberto === undefined ? (
                <p className="bg-muted px-2.5 py-1 text-xs font-semibold text-muted-foreground">
                  {grupo.titulo} <span className="font-normal">({grupo.opcoes.length})</span>
                </p>
              ) : (
                <button
                  type="button"
                  aria-expanded={aberto}
                  onClick={grupo.aoAlternar}
                  className="flex w-full items-center gap-1 bg-muted px-2 py-1.5 text-left text-xs font-semibold text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <ChevronRight className={cn('h-3.5 w-3.5 shrink-0 transition-transform', aberto && 'rotate-90')} aria-hidden />
                  {grupo.titulo} <span className="font-normal">({grupo.opcoes.length})</span>
                </button>
              )}
              {aberto && (
                <ul aria-label={grupo.titulo}>
                  <Opcoes opcoes={grupo.opcoes} acao={props.acao} aoEscolher={props.aoEscolher} vazio={grupo.vazio} />
                </ul>
              )}
            </li>
          );
        })}
        {grupos.length === 0 && <li className="px-2.5 py-3 text-sm text-fraca">{props.vazio}</li>}
      </ul>
    </div>
  );
}

function PainelDeBusca(props: { titulo: string; dica: string; termo: string; aoBuscar: (termo: string) => void; aoFechar: () => void; children: ReactNode }) {
  return (
    <div role="region" aria-label={props.titulo} className="my-2 rounded-md border bg-muted p-3">
      <div className="mb-1 flex items-center gap-2">
        <p className="flex-1 text-sm font-semibold">{props.titulo}</p>
        <Button variant="outline" size="sm" onClick={props.aoFechar}>
          Fechar
        </Button>
      </div>
      <Input
        autoFocus
        className="mb-3"
        placeholder={props.dica}
        aria-label={`Buscar — ${props.titulo}`}
        value={props.termo}
        onChange={(evento) => props.aoBuscar(evento.target.value)}
        onKeyDown={(evento) => evento.key === 'Escape' && props.aoFechar()}
      />
      {props.children}
    </div>
  );
}

/** Preço da base por unidade de compra ("R$ 61,17 / kg"), ou que ele falta. */
export const precoDoProduto = (produto: Produto): string =>
  produto.precoUnitario === null ? 'sem preço na base' : `${formatarDinheiro(produto.precoUnitario)} / ${unidadeCompra(produto)}`;

function detalheDoProduto(produto: Produto): string {
  const { descricao } = dividirNome(produto.nome);
  const preco = precoDoProduto(produto);
  return descricao ? `${preco} · ${descricao}` : preco;
}

const opcaoDoProduto = (produto: Produto, indisponivel?: string): Opcao => ({
  id: produto.id,
  nome: dividirNome(produto.nome).nome,
  detalhe: detalheDoProduto(produto),
  indisponivel,
});

const opcaoDaIdeia = (ideia: Ideia, indisponivel?: string): Opcao => ({
  id: ideia.id,
  nome: ideia.nome,
  detalhe: `${ideia.categoria} · ${capitalizarFrase(ideia.secao)}${ideia.nota ? ` · ${ideia.nota}` : ''}`,
  indisponivel,
});

/** O preço do cadastro do item da equipe ("R$ 40,00 / kg"); '' sem preço. */
function precoDoItemProprio(item: ItemProprio): string {
  if (item.precoUnitario === undefined) return '';
  const unidade = item.medida === 'UND' ? 'un' : item.medida === 'ML' ? 'L' : 'kg';
  return `${formatarDinheiro(item.precoUnitario)} / ${unidade}`;
}

/** Item da equipe: o nome curto e, no detalhe, o preço do cadastro, a categoria e a descrição (o que está entre parênteses). */
function opcaoDoItemProprio(item: ItemProprio, categoria: string, indisponivel?: string): Opcao {
  const { nome, descricao } = dividirNome(item.nome);
  const detalhe = [precoDoItemProprio(item), categoria, descricao].filter((parte) => parte !== '').join(' · ');
  return { id: item.id, nome, detalhe, indisponivel };
}

export type ModoDaBusca = { tipo: 'adicionar' } | { tipo: 'trocar'; itemId: string; nome: string };

/** O que a lista dos itens da equipe diz quando não mostra nenhum. */
function semItensDaEquipe(consulta: { isPending: boolean; isError: boolean }, daParte: number): string {
  if (consulta.isPending) return 'Abrindo os seus itens…';
  if (consulta.isError) return 'Não deu para abrir os seus itens.';
  return daParte === 0 ? 'Nenhum item seu nesta parte. Cadastre no Banco de itens.' : 'Nenhum item seu com esse nome.';
}

/** Chave do grupo de uma ideia na coluna sem preço: a categoria e a lista do Guia. */
const grupoDaIdeia = (ideia: Ideia): string => `${ideia.categoria} › ${ideia.lista}`;

/**
 * "Adicionar item" (seção 8, passo 3), em duas colunas: com preço (os produtos das fontes da parte e os itens da
 * equipe que têm preço no cadastro) e sem preço (os outros itens da equipe das categorias da parte e as ideias do
 * Guia sugeridas, agrupadas pela lista do Guia e fechadas).
 * Numa parte com mais de uma categoria, botões de categoria filtram as duas colunas. Para trocar um item, só a base.
 */
export function BuscaDeItens({ secao, modo, aoFechar }: { secao: SecaoCardapio; modo: ModoDaBusca; aoFechar: () => void }) {
  const { cardapio, indice, executar } = useEditor();
  const consulta = useItensProprios();
  const [termo, setTermo] = useState('');
  const [categoria, setCategoria] = useState<string | null>(null);
  const [abertos, setAbertos] = useState<ReadonlySet<string>>(new Set());
  const tipo = useMemo(() => tipoDoCardapio(cardapio, indice), [cardapio, indice]);
  const produtos = useMemo(() => produtosDasFontes(indice, fontesDaSecao(cardapio, secao, indice)), [cardapio, secao, indice]);
  const ideiasPorBloco = useMemo(
    () => (modo.tipo === 'adicionar' ? ideiasSugeridasPorBloco(indice, secao.origem, tipo) : []),
    [indice, secao.origem, tipo, modo.tipo],
  );
  const categorias = categoriasDaSecao(cardapio, secao, indice);
  const nomeDaCategoria = (blocoId: string) => indice.blocos.get(blocoId)?.nome ?? blocoId;
  const variasCategorias = categorias.length > 1;
  const daCategoria = (blocoId: string | null) => categoria === null || blocoId === categoria;
  const buscando = termo.trim() !== '';

  const produtosNaParte = new Set(secao.itens.filter(itemDaBase).map((item) => item.produtoId));
  const ideiasNaParte = new Set(secao.itens.map((item) => item.ideiaId));
  const seusNaParte = new Set(secao.itens.map((item) => item.itemProprio?.id));
  const jaEsta = 'Já está nesta parte';

  // Com preço: os produtos, por categoria quando a parte tem mais de uma e nenhuma está escolhida
  const opcoesDosProdutos = (lista: Produto[]) =>
    filtrarPorTexto(lista, termo, (produto) => produto.nome).map((produto) => opcaoDoProduto(produto, produtosNaParte.has(produto.id) ? jaEsta : undefined));
  const gruposDaBase: GrupoDeOpcoes[] =
    variasCategorias && categoria === null
      ? categorias.map((blocoId) => ({ titulo: nomeDaCategoria(blocoId), opcoes: opcoesDosProdutos(produtos.filter((produto) => produto.blocoId === blocoId)) }))
      : [{ opcoes: opcoesDosProdutos(produtos.filter((produto) => daCategoria(produto.blocoId))) }];

  // Os itens da equipe: os que têm preço no cadastro vão para a coluna com preço; os outros, para a sem preço
  const todosOsSeus = (consulta.data?.itens ?? []).filter((item) => categorias.includes(item.blocoId) && daCategoria(item.blocoId));
  const opcoesDosSeus = (lista: ItemProprio[]) =>
    filtrarPorTexto(lista, termo, (item) => item.nome).map((item) =>
      opcaoDoItemProprio(item, nomeDaCategoria(item.blocoId), seusNaParte.has(item.id) ? jaEsta : undefined),
    );
  const seusComPreco = modo.tipo === 'adicionar' ? todosOsSeus.filter((item) => item.precoUnitario !== undefined) : [];
  if (seusComPreco.length > 0) gruposDaBase.push({ titulo: 'Seus itens com preço', opcoes: opcoesDosSeus(seusComPreco), vazio: 'Nenhum item seu com esse nome.' });

  // Sem preço: os itens da equipe e, depois, as ideias do Guia agrupadas pela lista do Guia
  const seus = todosOsSeus.filter((item) => !seusComPreco.includes(item));
  const ideias = ideiasPorBloco.filter((grupo) => daCategoria(grupo.blocoId)).flatMap((grupo) => grupo.ideias);
  const listasDoGuia = new Map<string, Ideia[]>();
  for (const ideia of filtrarPorTexto(ideias, termo, (ideia) => `${ideia.nome} ${ideia.categoria} ${ideia.lista}`)) {
    const chave = grupoDaIdeia(ideia);
    listasDoGuia.set(chave, [...(listasDoGuia.get(chave) ?? []), ideia]);
  }
  const alternar = (chave: string) =>
    setAbertos((atuais) => {
      const novos = new Set(atuais);
      if (!novos.delete(chave)) novos.add(chave);
      return novos;
    });
  const gruposSemPreco: GrupoDeOpcoes[] = [
    {
      titulo: 'Seus itens',
      opcoes: opcoesDosSeus(seus),
      vazio: semItensDaEquipe(consulta, seus.length),
    },
    ...[...listasDoGuia].map(([chave, lista]) => ({
      titulo: chave,
      opcoes: lista.map((ideia) => opcaoDaIdeia(ideia, ideiasNaParte.has(ideia.id) ? jaEsta : undefined)),
      aberto: buscando || abertos.has(chave),
      aoAlternar: () => alternar(chave),
    })),
    ...(listasDoGuia.size === 0
      ? [{ titulo: 'Ideias do Guia', opcoes: [], vazio: ideias.length === 0 ? 'O Guia não tem sugestões para esta parte.' : 'Nenhuma ideia com esse nome.' }]
      : []),
  ];

  const escolherProduto = (produtoId: string) => {
    const daEquipe = seusComPreco.find((seu) => seu.id === produtoId);
    if (daEquipe) {
      executar({ tipo: 'adicionarItemProprio', secaoId: secao.id, item: daEquipe });
      return;
    }
    if (modo.tipo === 'trocar') {
      if (executar({ tipo: 'substituirItem', itemId: modo.itemId, produtoId }) === null) aoFechar();
      return;
    }
    executar({ tipo: 'adicionarItem', secaoId: secao.id, produtoId });
  };
  const escolherSemPreco = (id: string) => {
    const item = seus.find((seu) => seu.id === id);
    if (item) executar({ tipo: 'adicionarItemProprio', secaoId: secao.id, item });
    else executar({ tipo: 'adicionarIdeia', secaoId: secao.id, ideiaId: id, produtoId: null });
  };

  const titulo = modo.tipo === 'trocar' ? `Trocar ${modo.nome}` : `Adicionar item em ${secao.titulo}`;
  return (
    <PainelDeBusca titulo={titulo} dica="Buscar pelo nome" termo={termo} aoBuscar={setTermo} aoFechar={aoFechar}>
      {variasCategorias && (
        <div role="group" aria-label="Categoria" className="mb-3 flex flex-wrap gap-1.5">
          {[{ id: null, nome: 'Todas' }, ...categorias.map((blocoId) => ({ id: blocoId, nome: nomeDaCategoria(blocoId) }))].map((opcao) => (
            <button
              key={opcao.id ?? 'todas'}
              type="button"
              aria-pressed={categoria === opcao.id}
              onClick={() => setCategoria(opcao.id)}
              className={cn(
                'rounded-full border px-3 py-1 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                categoria === opcao.id ? 'border-primary bg-accent text-primary-forte' : 'bg-card hover:border-input',
              )}
            >
              {opcao.nome}
            </button>
          ))}
        </div>
      )}
      <div className={cn('grid gap-3', modo.tipo === 'adicionar' && 'lg:grid-cols-2')}>
        <ListaDeOpcoes
          titulo="Com preço (da base)"
          acao={modo.tipo === 'trocar' ? 'Usar este' : 'Adicionar'}
          grupos={gruposDaBase}
          aoEscolher={escolherProduto}
          vazio={produtos.length === 0 ? 'Esta parte não tem produtos na base.' : 'Nenhum produto com esse nome.'}
        />
        {modo.tipo === 'adicionar' && (
          <ListaDeOpcoes titulo="Sem preço (Guia e seus itens)" acao="Adicionar" grupos={gruposSemPreco} aoEscolher={escolherSemPreco} vazio="Nada para mostrar." />
        )}
      </div>
    </PainelDeBusca>
  );
}

/** "Usar o custo de um produto parecido": qualquer produto da base, começando pelos da própria parte. */
export function BuscaDeReferencia(props: { secao: SecaoCardapio; itemId: string; nome: string; produtoAtual: string | null; aoFechar: () => void }) {
  const { cardapio, indice, executar } = useEditor();
  const [termo, setTermo] = useState('');
  const produtos = useMemo(() => {
    const daParte = produtosDasFontes(indice, fontesDaSecao(cardapio, props.secao, indice));
    const ids = new Set(daParte.map((produto) => produto.id));
    return [...daParte, ...indice.catalogo.produtos.filter((produto) => !ids.has(produto.id))];
  }, [cardapio, props.secao, indice]);

  const opcoes = filtrarPorTexto(produtos, termo, (produto) => `${produto.nome} ${indice.blocos.get(produto.blocoId)?.nome ?? ''}`).map(
    (produto): Opcao => {
      const opcao = opcaoDoProduto(produto, produto.id === props.produtoAtual ? 'Em uso' : undefined);
      const bloco = indice.blocos.get(produto.blocoId)?.nome;
      return bloco ? { ...opcao, detalhe: `${bloco} · ${opcao.detalhe}` } : opcao;
    },
  );

  const usar = (produtoId: string) => {
    if (executar({ tipo: 'definirReferencia', itemId: props.itemId, produtoId }) === null) props.aoFechar();
  };

  return (
    <PainelDeBusca
      titulo={`Custo de um produto parecido para ${props.nome}`}
      dica="Buscar produto da base"
      termo={termo}
      aoBuscar={setTermo}
      aoFechar={props.aoFechar}
    >
      <p className="mb-2 text-[13px] text-muted-foreground">
        O item continua com o nome dele; do produto vêm o peso da porção, a embalagem e o preço.
      </p>
      <ListaDeOpcoes titulo="Produtos da base" acao="Usar este" grupos={[{ opcoes }]} aoEscolher={usar} vazio="Nenhum produto com esse nome." />
    </PainelDeBusca>
  );
}

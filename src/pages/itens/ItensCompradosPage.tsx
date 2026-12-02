// Itens comprados (24/11/2026): a tela de Alimentos, Bebidas ou Suprimentos do
// cadastro novo. Ainda fora do menu: só abre pelo endereço (/itens/…).
//
// O escopo é o do módulo Produtos: o admin vê a biblioteca da Regra 3, o
// buffet vê os próprios itens. A coluna do fornecedor mostra o preferido do
// item (a ligação marcada como preferencial), ou o traço.
import { useMemo, useState, type ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';
import { CircleDollarSign, Plus, Tag } from 'lucide-react';
import { Button } from '@/components/ui/button';
import BarraFixa from '@/components/BarraFixa';
import CampoBusca from '@/components/CampoBusca';
import FiltroDropdown from '@/components/FiltroDropdown';
import { useSetHeaderActions } from '@/contexts/HeaderActionsContext';
import { useFornecedores } from '@/hooks/use-crm';
import { useProdutosEscopo } from '@/hooks/use-produtos';
import { cn } from '@/lib/utils';
import { useItens, useLigacoes } from '@/itens/dados/consultas';
import { useCadastroDasFichas } from '@/itens/dados/fichas-consultas';
import type { LigacaoComFornecedor } from '@/itens/dados/store';
import { custoEhDoBuffet, diferencasDoItem } from '@/itens/dominio/biblioteca';
import { usosDoItem } from '@/itens/dominio/fichas';
import {
  categoriasDoTipo, filtrarItens, situacaoDoPreco, type ItemComprado, type SituacaoDoPreco, type TipoDeItem,
} from '@/itens/dominio/itens';
import {
  AcoesDosAtualizados, AtualizacaoDaRegra3, BotaoCopiarDaBiblioteca, EtiquetaDosAtualizados, LinkCopiarDaBiblioteca,
} from '@/itens/telas/atualizacao-da-regra3';
import { rotuloDoCustoDoItem, useAvisosDaRegra3 } from '@/itens/telas/avisos-da-regra3';
import { VoltarAoCadastro } from '@/itens/telas/voltar-ao-cadastro';
import { FornecedoresDoItem } from '@/itens/telas/fornecedores-do-item';
import { FormularioDoItem } from '@/itens/telas/formulario-do-item';
import { ListaDeItens } from '@/itens/telas/lista-de-itens';
import { PainelDoItem } from '@/itens/telas/painel-do-item';

const ROTULO_DO_NOVO: Record<TipoDeItem, string> = {
  alimento: 'Novo alimento', // TEXTO NOVO
  bebida: 'Nova bebida', // TEXTO NOVO
  suprimento: 'Novo suprimento', // TEXTO NOVO
};

const OPCOES_DE_PRECO: { value: SituacaoDoPreco; label: string }[] = [
  { value: 'sem', label: 'Sem preço' }, // TEXTO NOVO
  { value: 'base', label: 'Preço de base' }, // TEXTO NOVO
  { value: 'proprio', label: 'Preço próprio' }, // TEXTO NOVO
];

const comparar = (a: string, b: string) => a.localeCompare(b, 'pt-BR');

type NomeDoPreferido = (itemId: string) => string | null;
const SEM_PREFERIDO: NomeDoPreferido = () => null;

/**
 * Descobre o nome do fornecedor preferido de cada item. Só o buffet monta isto:
 * consultar fornecedores pode criar a empresa de CRM de quem consulta, e o admin
 * (biblioteca) não usa fornecedor.
 */
function ComNomesDosPreferidos({ ligacoes, children }: {
  ligacoes: LigacaoComFornecedor[];
  children: (nomeDoPreferido: NomeDoPreferido) => ReactNode;
}) {
  const { data: fornecedores = [] } = useFornecedores();
  const preferidos = useMemo(() => {
    const nomes = new Map(fornecedores.map((f) => [f.id, f.nome]));
    const porItem = new Map<string, string>();
    for (const l of ligacoes) {
      const nome = l.preferencial ? nomes.get(l.fornecedor_id) : undefined;
      if (nome) porItem.set(l.item_id, nome);
    }
    return porItem;
  }, [ligacoes, fornecedores]);
  return <>{children((id) => preferidos.get(id) ?? null)}</>;
}

export default function ItensCompradosPage({ tipo }: { tipo: TipoDeItem }) {
  const escopo = useProdutosEscopo();
  const { podeEditar, pronto, carregando, isAdmin } = escopo;

  const { data: itens = [], isLoading, error } = useItens(escopo, tipo);
  const { data: ligacoes = [] } = useLigacoes(escopo);
  // As fichas só servem para contar em quantas o item entra; se não carregarem,
  // a tela dos itens segue igual (sem a linha "Usado em…").
  const { cadastro: cadastroDasFichas } = useCadastroDasFichas(escopo);
  const componentes = useMemo(
    () => (cadastroDasFichas ? [...cadastroDasFichas.componentes.values()].flat() : []),
    [cadastroDasFichas],
  );

  const [busca, setBusca] = useState('');
  const [categorias, setCategorias] = useState<string[]>([]);
  const [precos, setPrecos] = useState<SituacaoDoPreco[]>([]);
  const [selecionado, setSelecionado] = useState<string | null>(null);
  // O formulário: fechado (null), ou aberto para um item novo (item null) ou para o item editado.
  const [formulario, setFormulario] = useState<{ item: ItemComprado | null } | null>(null);

  // A Regra 3 mudou o item de que a cópia veio (só o buffet; o admin nunca vê).
  const avisos = useAvisosDaRegra3(escopo);
  const { atualizado: estaAtualizado } = avisos;
  // Todo o buffet vê a etiqueta, a marca e o aviso; só quem pode mexer no cadastro tem os botões (as escolhas gravam).
  const podeAtualizar = avisos.ativo && podeEditar;
  // O aviso da tela Início chega aqui com `?atualizados=1`: a lista já abre só com os atualizados.
  const [params] = useSearchParams();
  const [soAtualizados, setSoAtualizados] = useState(() => params.get('atualizados') === '1');
  const atualizados = useMemo(
    () => new Set(itens.filter((i) => estaAtualizado('item', i)).map((i) => i.id)),
    [itens, estaAtualizado],
  );

  const lista = useMemo(() => {
    const filtrados = filtrarItens(itens, { busca, categorias, precos });
    return soAtualizados ? filtrados.filter((i) => atualizados.has(i.id)) : filtrados;
  }, [itens, busca, categorias, precos, soAtualizados, atualizados]);
  const atualizadosNaLista = lista.filter((i) => atualizados.has(i.id));

  // As categorias do tipo mais as que existem nos itens, e a escolhida mesmo
  // que o último item dela acabe de sair. Item sem categoria aparece no grupo
  // "Sem categoria", mas não vira opção: o filtro compara a categoria gravada.
  const opcoesDeCategoria = useMemo(() => {
    const todas = new Set<string>([...categoriasDoTipo(tipo), ...categorias]);
    itens.forEach((i) => { if (i.categoria.trim()) todas.add(i.categoria); });
    return [...todas].sort(comparar).map((c) => ({ value: c, label: c }));
  }, [tipo, itens, categorias]);

  const semPreco = useMemo(() => itens.filter((i) => situacaoDoPreco(i) === 'sem').length, [itens]);
  const soSemPreco = precos.length === 1 && precos[0] === 'sem';

  const marcado = selecionado ? itens.find((i) => i.id === selecionado) ?? null : null;
  const filtrando = !!busca.trim() || categorias.length > 0 || precos.length > 0 || soAtualizados;
  // Item da biblioteca (sem empresa) só é editável para o admin, nunca para o buffet.
  const podeEditarMarcado = !!marcado && podeEditar && (marcado.empresa_id != null || isAdmin);
  const usosDe = (id: string | undefined) => (id ? usosDoItem(id, componentes) : 0);

  const origemDoMarcado = marcado && atualizados.has(marcado.id) ? avisos.origemDoItem(marcado) : null;
  const aviso = marcado && origemDoMarcado ? (
    <AtualizacaoDaRegra3
      tipo="item"
      diferencas={diferencasDoItem(marcado, origemDoMarcado)}
      custoEhDoBuffet={custoEhDoBuffet(marcado)}
      custoDaRegra3={rotuloDoCustoDoItem(origemDoMarcado)}
      regra3SemPreco={origemDoMarcado.preco_embalagem == null}
      somenteLeitura={!podeAtualizar}
      ocupado={avisos.ocupado}
      onTrazer={() => avisos.trazer('item', marcado.id, false)}
      onUsarCusto={() => avisos.trazer('item', marcado.id, true)}
      onManter={() => avisos.manter('item', [marcado.id])}
    />
  ) : null;

  const corpo = (nomeDoPreferido: NomeDoPreferido) => (
    <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
      <ListaDeItens
        tipo={tipo}
        itens={lista}
        nomeDoPreferido={nomeDoPreferido}
        selecionado={selecionado}
        onSelecionar={setSelecionado}
        atualizado={(id) => atualizados.has(id)}
      />
      {marcado && (
        <PainelDoItem
          item={marcado}
          podeEditar={podeEditarMarcado}
          usos={usosDe(marcado.id)}
          onEditar={() => setFormulario({ item: marcado })}
          onFechar={() => setSelecionado(null)}
          aviso={aviso}
        >
          {!isAdmin && <FornecedoresDoItem item={marcado} podeEditar={podeEditarMarcado} />}
        </PainelDoItem>
      )}
    </div>
  );

  const acoes = podeEditar && pronto ? (
    <>
      {podeAtualizar && <BotaoCopiarDaBiblioteca tipo={tipo} />}
      <Button
        className="shrink-0 px-2.5 sm:px-4"
        title={ROTULO_DO_NOVO[tipo]}
        aria-label={ROTULO_DO_NOVO[tipo]}
        onClick={() => setFormulario({ item: null })}
      >
        <Plus className="h-4 w-4" />
        <span className="hidden sm:inline">{ROTULO_DO_NOVO[tipo]}</span>
      </Button>
    </>
  ) : null;

  // No computador o botão sobe para o cabeçalho do app; no celular fica na barra.
  useSetHeaderActions(acoes, [podeEditar, pronto, tipo, podeAtualizar]);

  return (
    <div className="max-w-7xl px-4 pb-6 md:px-8">
      <BarraFixa className="mb-4">
        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
          <VoltarAoCadastro />
          <CampoBusca
            value={busca}
            onChange={setBusca}
            placeholder="Buscar por nome ou código" // TEXTO NOVO
            className="min-w-[9rem] flex-1 basis-0"
          />
          <FiltroDropdown
            multi
            compacto
            icone={Tag}
            opcoes={opcoesDeCategoria}
            valores={categorias}
            onChange={setCategorias}
            rotuloTodos="Todas as categorias"
            rotuloTodosCurto="Categorias"
            title="Filtrar por categoria"
            className="shrink-0 sm:w-[200px]"
          />
          <FiltroDropdown
            multi
            compacto
            icone={CircleDollarSign}
            opcoes={OPCOES_DE_PRECO}
            valores={precos}
            onChange={(v) => setPrecos(v as SituacaoDoPreco[])}
            // Todo item está numa das três situações: marcar as três é o mesmo que não filtrar.
            tudoEhTodos
            rotuloTodos="Todos os preços" // TEXTO NOVO
            rotuloTodosCurto="Preços" // TEXTO NOVO
            title="Filtrar pela situação do preço" // TEXTO NOVO
            className="shrink-0 sm:w-[170px]"
          />
          {semPreco > 0 && (
            <button
              type="button"
              aria-pressed={soSemPreco}
              title={soSemPreco ? 'Mostrar todos os preços' : 'Mostrar só os itens sem preço' /* TEXTO NOVO */}
              onClick={() => setPrecos(soSemPreco ? [] : ['sem'])}
              className={cn(
                'inline-flex h-6 shrink-0 items-center whitespace-nowrap rounded-md px-2 text-[11.5px] font-medium transition-colors',
                soSemPreco
                  ? 'bg-warning/15 text-warning'
                  : 'bg-muted text-muted-foreground hover:bg-muted/70',
              )}
            >
              {`${semPreco} sem preço` /* TEXTO NOVO */}
            </button>
          )}
          {/* Ligada, a etiqueta fica mesmo com a contagem em zero: senão o filtro prende a lista vazia. */}
          {avisos.ativo && (atualizados.size > 0 || soAtualizados) && (
            <EtiquetaDosAtualizados
              quantos={atualizados.size}
              ligada={soAtualizados}
              onClick={() => setSoAtualizados((v) => !v)}
            />
          )}
          <span className="flex shrink-0 items-center gap-1.5 sm:ml-auto lg:hidden">{acoes}</span>
        </div>
      </BarraFixa>

      {/* A animação fica no conteúdo: `transform` em um ancestral quebra o
          `position: sticky` da faixa acima. */}
      <div className="animate-fade-in">
        {error || escopo.erro ? (
          <p className="rounded-lg border border-destructive/30 bg-destructive/5 px-4 py-3 text-[13px] text-destructive">
            {/* TEXTO NOVO */}
            Não foi possível abrir os itens: {((error || escopo.erro) as Error).message}
          </p>
        ) : carregando || isLoading ? (
          <div className="flex min-h-[40vh] items-center justify-center">
            <div className="h-7 w-7 animate-spin rounded-full border-4 border-primary border-t-transparent" />
          </div>
        ) : lista.length === 0 ? (
          <div className="rounded-lg border border-dashed border-border px-6 py-14 text-center text-[13px] text-muted-foreground">
            <p>
              {filtrando
                ? 'Nenhum item encontrado.' // TEXTO NOVO
                : 'Nenhum item cadastrado.' /* TEXTO NOVO */}
            </p>
            {!filtrando && podeAtualizar && <LinkCopiarDaBiblioteca tipo={tipo} />}
          </div>
        ) : (
          <>
            {soAtualizados && podeAtualizar && (
              <AcoesDosAtualizados
                quantos={atualizadosNaLista.length}
                nomes={{ um: 'item', varios: 'itens' }}
                ficamDeFora={atualizadosNaLista.filter(avisos.custoDoItemFicaDeFora).length}
                ocupado={avisos.ocupado}
                onTrazerTodas={() => avisos.trazerTodas(
                  'item', atualizadosNaLista.filter((i) => !avisos.custoDoItemFicaDeFora(i)).map((i) => i.id),
                )}
                onManterTodas={() => avisos.manter('item', atualizadosNaLista.map((i) => i.id))}
              />
            )}
            {/* Fornecedor é do buffet: o admin, na biblioteca, não consulta nem vê a seção. */}
            {isAdmin ? corpo(SEM_PREFERIDO) : (
              <ComNomesDosPreferidos ligacoes={ligacoes}>{corpo}</ComNomesDosPreferidos>
            )}
          </>
        )}
      </div>

      <FormularioDoItem
        tipo={tipo}
        item={formulario?.item ?? null}
        aberto={formulario != null}
        usos={usosDe(formulario?.item?.id)}
        onFechar={() => setFormulario(null)}
      />
    </div>
  );
}

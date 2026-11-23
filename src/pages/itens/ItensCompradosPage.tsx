// Itens comprados (24/11/2026): a tela de Alimentos, Bebidas ou Suprimentos do
// cadastro novo. Ainda fora do menu: só abre pelo endereço (/itens/…).
//
// O escopo é o do módulo Produtos: o admin vê a biblioteca da Regra 3, o
// buffet vê os próprios itens. A coluna do fornecedor mostra o preferido do
// item (a ligação marcada como preferencial), ou o traço.
import { useMemo, useState } from 'react';
import { CircleDollarSign, Plus, Tag } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import BarraFixa from '@/components/BarraFixa';
import CampoBusca from '@/components/CampoBusca';
import FiltroDropdown from '@/components/FiltroDropdown';
import { useSetHeaderActions } from '@/contexts/HeaderActionsContext';
import { useFornecedores } from '@/hooks/use-crm';
import { useProdutosEscopo } from '@/hooks/use-produtos';
import { cn } from '@/lib/utils';
import { useItens, useLigacoes } from '@/itens/dados/consultas';
import {
  categoriasDoTipo, filtrarItens, situacaoDoPreco, type SituacaoDoPreco, type TipoDeItem,
} from '@/itens/dominio/itens';
import { ListaDeItens } from '@/itens/telas/lista-de-itens';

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

export default function ItensCompradosPage({ tipo }: { tipo: TipoDeItem }) {
  const escopo = useProdutosEscopo();
  const { podeEditar, pronto, carregando } = escopo;

  const { data: itens = [], isLoading, error } = useItens(escopo, tipo);
  const { data: ligacoes = [] } = useLigacoes(escopo);
  const { data: fornecedores = [] } = useFornecedores();

  const [busca, setBusca] = useState('');
  const [categorias, setCategorias] = useState<string[]>([]);
  const [precos, setPrecos] = useState<SituacaoDoPreco[]>([]);
  const [selecionado, setSelecionado] = useState<string | null>(null);

  /** Nome do fornecedor preferido de cada item. */
  const preferidos = useMemo(() => {
    const nomes = new Map(fornecedores.map((f) => [f.id, f.nome]));
    const porItem = new Map<string, string>();
    for (const l of ligacoes) {
      const nome = l.preferencial ? nomes.get(l.fornecedor_id) : undefined;
      if (nome) porItem.set(l.item_id, nome);
    }
    return porItem;
  }, [ligacoes, fornecedores]);

  const lista = useMemo(() => filtrarItens(itens, { busca, categorias, precos }), [itens, busca, categorias, precos]);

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
  const filtrando = !!busca.trim() || categorias.length > 0 || precos.length > 0;

  const acoes = podeEditar && pronto ? (
    <Button
      className="shrink-0 px-2.5 sm:px-4"
      title={ROTULO_DO_NOVO[tipo]}
      aria-label={ROTULO_DO_NOVO[tipo]}
      // O formulário do item entra no próximo passo (Task 6).
      onClick={() => setSelecionado(null)}
    >
      <Plus className="h-4 w-4" />
      <span className="hidden sm:inline">{ROTULO_DO_NOVO[tipo]}</span>
    </Button>
  ) : null;

  // No computador o botão sobe para o cabeçalho do app; no celular fica na barra.
  useSetHeaderActions(acoes, [podeEditar, pronto, tipo]);

  return (
    <div className="max-w-7xl px-4 pb-6 md:px-8">
      <BarraFixa className="mb-4">
        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
          <CampoBusca
            value={busca}
            onChange={setBusca}
            placeholder="Buscar por nome ou código" // TEXTO NOVO
            className="min-w-0 flex-1 sm:basis-0"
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
          <p className="rounded-lg border border-dashed border-border px-6 py-14 text-center text-[13px] text-muted-foreground">
            {filtrando
              ? 'Nenhum item encontrado.' // TEXTO NOVO
              : 'Nenhum item cadastrado.' /* TEXTO NOVO */}
          </p>
        ) : (
          <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
            <ListaDeItens
              tipo={tipo}
              itens={lista}
              nomeDoPreferido={(id) => preferidos.get(id) ?? null}
              selecionado={selecionado}
              onSelecionar={setSelecionado}
            />
            {/* Lugar do painel do item (Task 6): por ora, só o resumo do marcado. */}
            {marcado && (
              <Card className="hidden p-4 shadow-none lg:block">
                <span className="inline-flex h-5 items-center rounded-md bg-secondary px-2 text-[11px] font-medium text-muted-foreground">
                  {marcado.categoria.trim() || 'Sem categoria'}
                </span>
                <p className="mt-1.5 text-[15px] font-semibold text-foreground">{marcado.nome}</p>
                {marcado.codigo && <p className="text-[12px] text-muted-foreground">{marcado.codigo}</p>}
              </Card>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

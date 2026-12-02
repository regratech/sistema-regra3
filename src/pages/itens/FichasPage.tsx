// Fichas técnicas e Preparos (26/11/2026): a lista dos pratos ou dos preparos
// do cadastro novo, com o custo por convidado. Ainda fora do menu: só abre pelo
// endereço (/itens/fichas, /itens/preparos).
//
// O escopo é o do módulo Produtos: o admin vê a biblioteca da Regra 3, o
// buffet vê as próprias fichas. Cada linha abre a ficha (/itens/fichas/:id).
import { useCallback, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { CircleDollarSign, Plus, Tag } from 'lucide-react';
import { Button } from '@/components/ui/button';
import BarraFixa from '@/components/BarraFixa';
import CampoBusca from '@/components/CampoBusca';
import FiltroDropdown from '@/components/FiltroDropdown';
import { useSetHeaderActions } from '@/contexts/HeaderActionsContext';
import { useProdutosEscopo } from '@/hooks/use-produtos';
import { cn } from '@/lib/utils';
import { useCadastroDasFichas } from '@/itens/dados/fichas-consultas';
import {
  calcularFicha, categoriasDaFicha, filtrarFichas,
  type ComponenteDaFicha, type FichaCalculada, type FichaTecnica, type FiltroDeFichas, type TipoDeFicha,
} from '@/itens/dominio/fichas';
import {
  AcoesDosAtualizados, BotaoCopiarDaBiblioteca, EtiquetaDosAtualizados, LinkCopiarDaBiblioteca, type NomesDoTipo,
} from '@/itens/telas/atualizacao-da-regra3';
import { useAvisosDaRegra3 } from '@/itens/telas/avisos-da-regra3';
import { VoltarAoCadastro } from '@/itens/telas/voltar-ao-cadastro';
import { FormularioDaFicha } from '@/itens/telas/formulario-da-ficha';
import { ListaDeFichas } from '@/itens/telas/lista-de-fichas';

type Situacao = FiltroDeFichas['situacao'][number];

const TEXTOS: Record<TipoDeFicha, {
  novo: string; vazio: string; nada: string; nomes: NomesDoTipo; feminino: boolean;
}> = {
  prato: {
    novo: 'Nova ficha', // TEXTO NOVO
    vazio: 'Nenhuma ficha cadastrada.', // TEXTO NOVO
    nada: 'Nenhuma ficha encontrada.', // TEXTO NOVO
    nomes: { um: 'ficha', varios: 'fichas' }, // TEXTO NOVO
    feminino: true,
  },
  preparo: {
    novo: 'Novo preparo', // TEXTO NOVO
    vazio: 'Nenhum preparo cadastrado.', // TEXTO NOVO
    nada: 'Nenhum preparo encontrado.', // TEXTO NOVO
    nomes: { um: 'preparo', varios: 'preparos' }, // TEXTO NOVO
    feminino: false,
  },
};

const OPCOES_DE_SITUACAO: { value: Situacao; label: string }[] = [
  { value: 'estimada', label: 'Estimada' }, // TEXTO NOVO
  { value: 'conferida', label: 'Conferida' }, // TEXTO NOVO
  { value: 'sem-preco', label: 'Sem preço' }, // TEXTO NOVO
];

/** Conta vazia para quando o cadastro ainda não chegou (a lista só aparece com ele). */
const SEM_CONTA: FichaCalculada = {
  linhas: [], total: null, semPreco: 0, custoPorUnidade: null, custoPorConvidado: null, serve: null,
};

const comparar = (a: string, b: string) => a.localeCompare(b, 'pt-BR');

/** A ficha nova não tem linhas. */
const SEM_COMPONENTES: readonly ComponenteDaFicha[] = [];

export default function FichasPage({ tipo }: { tipo: TipoDeFicha }) {
  const navigate = useNavigate();
  const escopo = useProdutosEscopo();
  const { podeEditar, pronto, isAdmin } = escopo;
  const { cadastro, fichas, carregando, erro } = useCadastroDasFichas(escopo);

  const [busca, setBusca] = useState('');
  const [categorias, setCategorias] = useState<string[]>([]);
  const [situacao, setSituacao] = useState<Situacao[]>([]);
  const [novaAberta, setNovaAberta] = useState(false);

  const doTipo = useMemo(() => fichas.filter((f) => f.tipo === tipo), [fichas, tipo]);

  // A conta de cada ficha uma vez por mudança nos dados: o filtro, a etiqueta e
  // as linhas leem daqui (calcularFicha não guarda resultado).
  const calculos = useMemo(() => {
    const porId = new Map<string, FichaCalculada>();
    if (cadastro) doTipo.forEach((f) => porId.set(f.id, calcularFicha(f.id, cadastro)));
    return porId;
  }, [cadastro, doTipo]);
  const calculo = useCallback((id: string): FichaCalculada => calculos.get(id) ?? SEM_CONTA, [calculos]);

  // A Regra 3 mudou a ficha de que a cópia veio (só o buffet; o admin nunca vê).
  const avisos = useAvisosDaRegra3(escopo);
  const { atualizado: estaAtualizado } = avisos;
  // Todo o buffet vê a etiqueta, a marca e o aviso; só quem pode mexer no cadastro tem os botões (as escolhas gravam).
  const podeAtualizar = avisos.ativo && podeEditar;
  // O aviso da tela Início chega aqui com `?atualizados=1`: a lista já abre só com as atualizadas.
  const [params] = useSearchParams();
  const [soAtualizadas, setSoAtualizadas] = useState(() => params.get('atualizados') === '1');
  const atualizadas = useMemo(
    () => new Set(doTipo.filter((f) => estaAtualizado('ficha', f)).map((f) => f.id)),
    [doTipo, estaAtualizado],
  );

  const lista = useMemo(() => {
    const filtradas = filtrarFichas(doTipo, { busca, categorias, situacao }, calculo);
    return soAtualizadas ? filtradas.filter((f) => atualizadas.has(f.id)) : filtradas;
  }, [doTipo, busca, categorias, situacao, calculo, soAtualizadas, atualizadas]);
  const atualizadasNaLista = lista.filter((f) => atualizadas.has(f.id));

  // As categorias do tipo mais as que existem nas fichas, e a escolhida mesmo
  // que a última ficha dela acabe de sair (como na lista dos itens).
  const opcoesDeCategoria = useMemo(() => {
    const todas = new Set<string>([...categoriasDaFicha(tipo), ...categorias]);
    doTipo.forEach((f) => { if (f.categoria.trim()) todas.add(f.categoria); });
    return [...todas].sort(comparar).map((c) => ({ value: c, label: c }));
  }, [tipo, doTipo, categorias]);

  // A mesma regra do filtro "Sem preço", sobre todas as fichas do tipo.
  const semPreco = useMemo(
    () => (cadastro ? filtrarFichas(doTipo, { busca: '', categorias: [], situacao: ['sem-preco'] }, calculo).length : 0),
    [cadastro, doTipo, calculo],
  );
  const soSemPreco = situacao.length === 1 && situacao[0] === 'sem-preco';
  const filtrando = !!busca.trim() || categorias.length > 0 || situacao.length > 0 || soAtualizadas;

  // Ficha da biblioteca (sem empresa) vista pelo buffet: etiqueta e nunca editável.
  const daRegra3 = (f: FichaTecnica) => f.empresa_id == null && !isAdmin;

  const textos = TEXTOS[tipo];
  const acoes = podeEditar && pronto ? (
    <>
      {podeAtualizar && <BotaoCopiarDaBiblioteca tipo={tipo} />}
      <Button
        className="shrink-0 px-2.5 sm:px-4"
        title={textos.novo}
        aria-label={textos.novo}
        onClick={() => setNovaAberta(true)}
      >
        <Plus className="h-4 w-4" />
        <span className="hidden sm:inline">{textos.novo}</span>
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
            placeholder="Buscar ficha" // TEXTO NOVO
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
            opcoes={OPCOES_DE_SITUACAO}
            valores={situacao}
            onChange={(v) => setSituacao(v as Situacao[])}
            // Estimada ou conferida cobre todas: marcar as três é o mesmo que não filtrar.
            tudoEhTodos
            rotuloTodos="Todas as situações" // TEXTO NOVO
            rotuloTodosCurto="Situações" // TEXTO NOVO
            title="Filtrar pela situação da ficha" // TEXTO NOVO
            className="shrink-0 sm:w-[180px]"
          />
          {semPreco > 0 && (
            <button
              type="button"
              aria-pressed={soSemPreco}
              title={soSemPreco ? 'Mostrar todas as fichas' : 'Mostrar só as fichas sem preço' /* TEXTO NOVO */}
              onClick={() => setSituacao(soSemPreco ? [] : ['sem-preco'])}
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
          {avisos.ativo && (atualizadas.size > 0 || soAtualizadas) && (
            <EtiquetaDosAtualizados
              quantos={atualizadas.size}
              ligada={soAtualizadas}
              feminino={textos.feminino}
              onClick={() => setSoAtualizadas((v) => !v)}
            />
          )}
          <span className="flex shrink-0 items-center gap-1.5 sm:ml-auto lg:hidden">{acoes}</span>
        </div>
      </BarraFixa>

      {/* A animação fica no conteúdo: `transform` em um ancestral quebra o
          `position: sticky` da faixa acima. */}
      <div className="animate-fade-in">
        {erro ? (
          <p className="rounded-lg border border-destructive/30 bg-destructive/5 px-4 py-3 text-[13px] text-destructive">
            {/* TEXTO NOVO */}
            Não foi possível abrir as fichas: {(erro as Error).message}
          </p>
        ) : carregando || !cadastro ? (
          <div className="flex min-h-[40vh] items-center justify-center">
            <div className="h-7 w-7 animate-spin rounded-full border-4 border-primary border-t-transparent" />
          </div>
        ) : lista.length === 0 ? (
          <div className="rounded-lg border border-dashed border-border px-6 py-14 text-center text-[13px] text-muted-foreground">
            <p>{filtrando ? textos.nada : textos.vazio}</p>
            {!filtrando && podeAtualizar && <LinkCopiarDaBiblioteca tipo={tipo} />}
          </div>
        ) : (
          <>
            {soAtualizadas && podeAtualizar && (
              <AcoesDosAtualizados
                quantos={atualizadasNaLista.length}
                nomes={textos.nomes}
                ficamDeFora={0}
                ocupado={avisos.ocupado}
                onTrazerTodas={() => avisos.trazerTodas('ficha', atualizadasNaLista.map((f) => f.id))}
                onManterTodas={() => avisos.manter('ficha', atualizadasNaLista.map((f) => f.id))}
              />
            )}
            <ListaDeFichas
              fichas={lista}
              calculo={calculo}
              daRegra3={daRegra3}
              onAbrir={(id) => navigate(`/itens/fichas/${id}`)}
              atualizado={(id) => atualizadas.has(id)}
            />
          </>
        )}
      </div>

      {podeEditar && pronto && (
        <FormularioDaFicha
          tipo={tipo}
          ficha={null}
          componentes={SEM_COMPONENTES}
          aberto={novaAberta}
          onFechar={(salvaId) => {
            setNovaAberta(false);
            // Gravou: abre a ficha criada.
            if (salvaId) navigate(`/itens/fichas/${salvaId}`);
          }}
        />
      )}
    </div>
  );
}


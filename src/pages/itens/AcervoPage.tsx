// Acervo de materiais (27/11/2026): pratos, copos, bandejas, equipamentos e
// tecidos que o buffet aluga, com o preço de locação e a foto opcional. Ainda
// fora do menu: só abre pelo endereço (/itens/acervo).
//
// O escopo é o do módulo Produtos: o admin vê a biblioteca da Regra 3, o buffet
// vê os próprios materiais. Material da biblioteca nunca é editável pelo buffet.
import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Plus, Tag } from 'lucide-react';
import { Button } from '@/components/ui/button';
import BarraFixa from '@/components/BarraFixa';
import CampoBusca from '@/components/CampoBusca';
import FiltroDropdown from '@/components/FiltroDropdown';
import { useSetHeaderActions } from '@/contexts/HeaderActionsContext';
import { useProdutosEscopo } from '@/hooks/use-produtos';
import { cn } from '@/lib/utils';
import { useAcervo, useFotosDoAcervo } from '@/itens/dados/acervo-consultas';
import { SUBCATEGORIAS_ACERVO, filtrarAcervo, type ItemDeAcervo } from '@/itens/dominio/acervo';
import { custoDoAcervoEhDoBuffet, diferencasDoAcervo } from '@/itens/dominio/biblioteca';
import {
  AcoesDosAtualizados, AtualizacaoDaRegra3, BotaoCopiarDaBiblioteca, EtiquetaDosAtualizados, LinkCopiarDaBiblioteca,
} from '@/itens/telas/atualizacao-da-regra3';
import { rotuloDoCustoDoAcervo, useAvisosDaRegra3 } from '@/itens/telas/avisos-da-regra3';
import { VoltarAoCadastro } from '@/itens/telas/voltar-ao-cadastro';
import { FormularioDoAcervo } from '@/itens/telas/formulario-do-acervo';
import { ListaDoAcervo } from '@/itens/telas/lista-do-acervo';
import { PainelDoAcervo } from '@/itens/telas/painel-do-acervo';

const ROTULO_DO_NOVO = 'Novo material'; // TEXTO NOVO

const comparar = (a: string, b: string) => a.localeCompare(b, 'pt-BR');

/** Etiqueta clicável que liga e desliga um filtro ("2 sem foto"). */
function Etiqueta({ ligada, rotulo, titulo, onClick }: {
  ligada: boolean;
  rotulo: string;
  titulo: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={ligada}
      title={titulo}
      onClick={onClick}
      className={cn(
        'inline-flex h-6 shrink-0 items-center whitespace-nowrap rounded-md px-2 text-[11.5px] font-medium transition-colors',
        ligada ? 'bg-warning/15 text-warning' : 'bg-muted text-muted-foreground hover:bg-muted/70',
      )}
    >
      {rotulo}
    </button>
  );
}

export default function AcervoPage() {
  const escopo = useProdutosEscopo();
  const { podeEditar, pronto, carregando, isAdmin } = escopo;

  const { data: itens = [], isLoading, error } = useAcervo(escopo);
  const fotos = useFotosDoAcervo(escopo, itens);

  const [busca, setBusca] = useState('');
  const [subcategorias, setSubcategorias] = useState<string[]>([]);
  const [soSemPreco, setSoSemPreco] = useState(false);
  const [soSemFoto, setSoSemFoto] = useState(false);
  const [selecionado, setSelecionado] = useState<string | null>(null);
  // O formulário: fechado (null), ou aberto para um material novo (item null) ou para o editado.
  const [formulario, setFormulario] = useState<{ item: ItemDeAcervo | null } | null>(null);

  // A Regra 3 mudou o material de que a cópia veio (só o buffet; o admin nunca vê).
  const avisos = useAvisosDaRegra3(escopo);
  const { atualizado: estaAtualizado } = avisos;
  // Todo o buffet vê a etiqueta, a marca e o aviso; só quem pode mexer no cadastro tem os botões (as escolhas gravam).
  const podeAtualizar = avisos.ativo && podeEditar;
  // O aviso da tela Início chega aqui com `?atualizados=1`: a lista já abre só com os atualizados.
  const [params] = useSearchParams();
  const [soAtualizados, setSoAtualizados] = useState(() => params.get('atualizados') === '1');
  const atualizados = useMemo(
    () => new Set(itens.filter((i) => estaAtualizado('acervo', i)).map((i) => i.id)),
    [itens, estaAtualizado],
  );

  const lista = useMemo(() => {
    const filtrados = filtrarAcervo(itens, { busca, subcategorias, semPreco: soSemPreco, semFoto: soSemFoto });
    return soAtualizados ? filtrados.filter((i) => atualizados.has(i.id)) : filtrados;
  }, [itens, busca, subcategorias, soSemPreco, soSemFoto, soAtualizados, atualizados]);
  const atualizadosNaLista = lista.filter((i) => atualizados.has(i.id));

  // As subcategorias da lista mais as livres que existem nos materiais, e a
  // escolhida mesmo que o último material dela acabe de sair.
  const opcoesDeSubcategoria = useMemo(() => {
    const livres = new Set<string>(subcategorias);
    itens.forEach((i) => { if (i.subcategoria.trim()) livres.add(i.subcategoria); });
    const conhecidas = SUBCATEGORIAS_ACERVO as readonly string[];
    const extras = [...livres].filter((c) => !conhecidas.includes(c)).sort(comparar);
    return [...conhecidas, ...extras].map((c) => ({ value: c, label: c }));
  }, [itens, subcategorias]);

  const semPreco = useMemo(() => itens.filter((i) => i.preco_compra == null).length, [itens]);
  const semFoto = useMemo(() => itens.filter((i) => i.foto_caminho == null).length, [itens]);

  const marcado = selecionado ? itens.find((i) => i.id === selecionado) ?? null : null;
  const filtrando = !!busca.trim() || subcategorias.length > 0 || soSemPreco || soSemFoto || soAtualizados;
  // Material da biblioteca (sem empresa) só é editável para o admin, nunca para o buffet.
  const podeEditarMarcado = !!marcado && podeEditar && (marcado.empresa_id != null || isAdmin);
  const fotoDe = (i: ItemDeAcervo | null | undefined) => (i?.foto_caminho ? fotos.get(i.foto_caminho) : undefined);

  const origemDoMarcado = marcado && atualizados.has(marcado.id) ? avisos.origemDoAcervo(marcado) : null;
  const aviso = marcado && origemDoMarcado ? (
    <AtualizacaoDaRegra3
      tipo="acervo"
      diferencas={diferencasDoAcervo(marcado, origemDoMarcado)}
      custoEhDoBuffet={custoDoAcervoEhDoBuffet(marcado)}
      custoDaRegra3={rotuloDoCustoDoAcervo(origemDoMarcado)}
      regra3SemPreco={origemDoMarcado.preco_compra == null}
      somenteLeitura={!podeAtualizar}
      ocupado={avisos.ocupado}
      onTrazer={() => avisos.trazer('acervo', marcado.id, false)}
      onUsarCusto={() => avisos.trazer('acervo', marcado.id, true)}
      onManter={() => avisos.manter('acervo', [marcado.id])}
    />
  ) : null;

  const acoes = podeEditar && pronto ? (
    <>
      {podeAtualizar && <BotaoCopiarDaBiblioteca tipo="acervo" />}
      <Button
        className="shrink-0 px-2.5 sm:px-4"
        title={ROTULO_DO_NOVO}
        aria-label={ROTULO_DO_NOVO}
        onClick={() => setFormulario({ item: null })}
      >
        <Plus className="h-4 w-4" />
        <span className="hidden sm:inline">{ROTULO_DO_NOVO}</span>
      </Button>
    </>
  ) : null;

  // No computador o botão sobe para o cabeçalho do app; no celular fica na barra.
  useSetHeaderActions(acoes, [podeEditar, pronto, podeAtualizar]);

  return (
    <div className="max-w-7xl px-4 pb-6 md:px-8">
      <BarraFixa className="mb-4">
        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
          <VoltarAoCadastro />
          <CampoBusca
            value={busca}
            onChange={setBusca}
            placeholder="Buscar material" // TEXTO NOVO
            className="min-w-[9rem] flex-1 basis-0"
          />
          <FiltroDropdown
            multi
            compacto
            icone={Tag}
            opcoes={opcoesDeSubcategoria}
            valores={subcategorias}
            onChange={setSubcategorias}
            rotuloTodos="Todas as subcategorias" // TEXTO NOVO
            rotuloTodosCurto="Subcategorias" // TEXTO NOVO
            title="Filtrar por subcategoria" // TEXTO NOVO
            className="shrink-0 sm:w-[220px]"
          />
          {/* Ligada, a etiqueta fica mesmo com a contagem em zero: senão o filtro prende a lista vazia. */}
          {(semPreco > 0 || soSemPreco) && (
            <Etiqueta
              ligada={soSemPreco}
              rotulo={`${semPreco} sem preço`} // TEXTO NOVO
              titulo={soSemPreco ? 'Mostrar todos os preços' : 'Mostrar só os materiais sem preço' /* TEXTO NOVO */}
              onClick={() => setSoSemPreco((v) => !v)}
            />
          )}
          {(semFoto > 0 || soSemFoto) && (
            <Etiqueta
              ligada={soSemFoto}
              rotulo={`${semFoto} sem foto`} // TEXTO NOVO
              titulo={soSemFoto ? 'Mostrar todos os materiais' : 'Mostrar só os materiais sem foto' /* TEXTO NOVO */}
              onClick={() => setSoSemFoto((v) => !v)}
            />
          )}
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
            Não foi possível abrir o acervo: {((error || escopo.erro) as Error).message}
          </p>
        ) : carregando || isLoading ? (
          <div className="flex min-h-[40vh] items-center justify-center">
            <div className="h-7 w-7 animate-spin rounded-full border-4 border-primary border-t-transparent" />
          </div>
        ) : lista.length === 0 ? (
          <div className="rounded-lg border border-dashed border-border px-6 py-14 text-center text-[13px] text-muted-foreground">
            <p>
              {filtrando
                ? 'Nenhum material encontrado.' // TEXTO NOVO
                : 'Nenhum material cadastrado.' /* TEXTO NOVO */}
            </p>
            {!filtrando && podeAtualizar && <LinkCopiarDaBiblioteca tipo="acervo" />}
          </div>
        ) : (
          <>
            {soAtualizados && podeAtualizar && (
              <AcoesDosAtualizados
                quantos={atualizadosNaLista.length}
                nomes={{ um: 'material', varios: 'materiais' }}
                ficamDeFora={atualizadosNaLista.filter(avisos.custoDoAcervoFicaDeFora).length}
                ocupado={avisos.ocupado}
                onTrazerTodas={() => avisos.trazerTodas(
                  'acervo', atualizadosNaLista.filter((i) => !avisos.custoDoAcervoFicaDeFora(i)).map((i) => i.id),
                )}
                onManterTodas={() => avisos.manter('acervo', atualizadosNaLista.map((i) => i.id))}
              />
            )}
            <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
              <ListaDoAcervo
                itens={lista}
                fotos={fotos}
                selecionado={selecionado}
                onSelecionar={setSelecionado}
                atualizado={(id) => atualizados.has(id)}
              />
              {marcado && (
                <PainelDoAcervo
                  item={marcado}
                  fotoUrl={fotoDe(marcado)}
                  podeEditar={podeEditarMarcado}
                  onEditar={() => setFormulario({ item: marcado })}
                  onFechar={() => setSelecionado(null)}
                  aviso={aviso}
                />
              )}
            </div>
          </>
        )}
      </div>

      <FormularioDoAcervo
        item={formulario?.item ?? null}
        fotoUrl={fotoDe(formulario?.item)}
        aberto={formulario != null}
        onFechar={() => setFormulario(null)}
      />
    </div>
  );
}

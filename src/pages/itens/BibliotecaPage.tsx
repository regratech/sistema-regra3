// Biblioteca da Regra 3 para o buffet (30/11/2026): as listas de sempre, só leitura, com o que a Regra 3 cadastrou.
// Fora do menu: abre pelo "Copiar da biblioteca" das listas (/itens/biblioteca?tipo=…).
//
// O tipo fica no endereço (`?tipo=alimento|bebida|suprimento|acervo|preparo|prato`, padrão alimento) e a ficha aberta
// também (`&ficha=<id>`), para o link de um preparo abrir o preparo da biblioteca. Cada linha mostra "Já está no seu
// cadastro" (o buffet tem uma cópia com essa origem) ou a caixa de seleção; "Copiar N" copia o que foi escolhido, em
// qualquer tipo. A ficha pergunta antes o que vem junto. Quem só lê vê as marcas, sem seleção. O admin não usa esta
// tela: para ele a biblioteca é o próprio cadastro, e nada é lido aqui.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';
import { ArrowLeft, Copy, Layers, Tag } from 'lucide-react';
import { Button } from '@/components/ui/button';
import BarraFixa from '@/components/BarraFixa';
import CampoBusca from '@/components/CampoBusca';
import ConfirmDialog from '@/components/ConfirmDialog';
import FiltroDropdown from '@/components/FiltroDropdown';
import { useSetHeaderActions } from '@/contexts/HeaderActionsContext';
import { useProdutosEscopo, type ProdutosEscopo } from '@/hooks/use-produtos';
import { useFotosDoAcervo } from '@/itens/dados/acervo-consultas';
import {
  useBibliotecaDaRegra3, useCopiarDaBiblioteca, useOrigensDoBuffet,
} from '@/itens/dados/biblioteca-consultas';
import type { SelecaoDaBiblioteca } from '@/itens/dados/biblioteca-store';
import { filtrarAcervo, type ItemDeAcervo } from '@/itens/dominio/acervo';
import {
  dependenciasQueVemJunto, textoDaCopia, textoDasDependencias, textoDasFotosQueFalharam, textoDosEscolhidos,
  type EscolhidosPorTipo,
} from '@/itens/dominio/biblioteca';
import {
  calcularFicha, filtrarFichas, usosDoItem,
  type CadastroDasFichas, type ComponenteDaFicha, type FichaCalculada,
} from '@/itens/dominio/fichas';
import { filtrarItens, type TipoDeItem } from '@/itens/dominio/itens';
import type { TipoNaBiblioteca } from '@/itens/telas/atualizacao-da-regra3';
import { FichaTecnicaAberta } from '@/itens/telas/ficha-tecnica';
import { ListaDeFichas } from '@/itens/telas/lista-de-fichas';
import { ListaDeItens } from '@/itens/telas/lista-de-itens';
import { ListaDoAcervo } from '@/itens/telas/lista-do-acervo';
import { PainelDoAcervo } from '@/itens/telas/painel-do-acervo';
import { PainelDoItem } from '@/itens/telas/painel-do-item';
import { VoltarAoCadastro } from '@/itens/telas/voltar-ao-cadastro';
import { FaixaDaSelecao, MarcaJaTem, type SelecaoNaLista } from '@/itens/telas/selecao-da-biblioteca';

const TIPOS: { value: TipoNaBiblioteca; label: string }[] = [
  { value: 'alimento', label: 'Alimentos' },
  { value: 'bebida', label: 'Bebidas' },
  { value: 'suprimento', label: 'Suprimentos' },
  { value: 'acervo', label: 'Acervo' },
  { value: 'preparo', label: 'Preparos' },
  { value: 'prato', label: 'Fichas' }, // TEXTO NOVO
];

const tipoDoEndereco = (v: string | null): TipoNaBiblioteca =>
  TIPOS.find((t) => t.value === v)?.value ?? 'alimento';

const ehItem = (t: TipoNaBiblioteca): t is TipoDeItem => t === 'alimento' || t === 'bebida' || t === 'suprimento';
const ehFicha = (t: TipoNaBiblioteca): t is 'preparo' | 'prato' => t === 'preparo' || t === 'prato';

const BUSCA: Record<TipoNaBiblioteca, string> = {
  alimento: 'Buscar por nome ou código',
  bebida: 'Buscar por nome ou código',
  suprimento: 'Buscar por nome ou código',
  acervo: 'Buscar material', // TEXTO NOVO
  preparo: 'Buscar preparo', // TEXTO NOVO
  prato: 'Buscar ficha', // TEXTO NOVO
};

/** As listas do cadastro do admin (o recado "a biblioteca é o seu cadastro"). */
const LISTAS_DO_ADMIN = [
  { para: '/itens/alimentos', rotulo: 'Alimentos' },
  { para: '/itens/bebidas', rotulo: 'Bebidas' },
  { para: '/itens/suprimentos', rotulo: 'Suprimentos' },
  { para: '/itens/acervo', rotulo: 'Acervo' },
  { para: '/itens/preparos', rotulo: 'Preparos' },
  { para: '/itens/fichas', rotulo: 'Fichas técnicas' },
];

const comparar = (a: string, b: string) => a.localeCompare(b, 'pt-BR');
const SEM_PREFERIDO = () => null;
const NADA = () => {};
const SEM_ETIQUETA_DA_REGRA3 = () => false; // aqui tudo é da Regra 3: a etiqueta não diz nada
const SEM_ACERVO: ItemDeAcervo[] = [];
const VAZIO = new Set<string>();
const SEM_CONTA: FichaCalculada = {
  linhas: [], total: null, semPreco: 0, custoPorUnidade: null, custoPorConvidado: null, serve: null,
};
const preparoNaBiblioteca = (id: string) => `/itens/biblioteca?tipo=preparo&ficha=${id}`;

function Carregando() {
  return (
    <div className="flex min-h-[40vh] max-w-7xl items-center justify-center px-4 md:px-8">
      <div className="h-7 w-7 animate-spin rounded-full border-4 border-primary border-t-transparent" />
    </div>
  );
}

function Erro({ erro }: { erro: unknown }) {
  return (
    <p className="rounded-lg border border-destructive/30 bg-destructive/5 px-4 py-3 text-[13px] text-destructive">
      {/* TEXTO NOVO */}
      Não foi possível abrir a biblioteca: {(erro as Error).message}
    </p>
  );
}

export default function BibliotecaPage() {
  const escopo = useProdutosEscopo();
  if (escopo.erro) {
    return <div className="max-w-7xl px-4 py-4 md:px-8 md:py-6"><Erro erro={escopo.erro} /></div>;
  }
  if (!escopo.pronto) return <Carregando />;
  if (escopo.isAdmin) return <ParaOAdmin />;
  return <BibliotecaDoBuffet escopo={escopo} />;
}

/** O admin cuida da biblioteca nas listas de sempre: aqui, só os caminhos para elas. */
function ParaOAdmin() {
  return (
    <div className="max-w-7xl px-4 py-4 md:px-8 md:py-6 animate-fade-in">
      <div className="rounded-lg border border-dashed border-border px-6 py-14 text-center text-[13px] text-muted-foreground">
        <p>A biblioteca é o seu cadastro.{/* TEXTO NOVO */}</p>
        <nav aria-label="Listas do cadastro" /* TEXTO NOVO */ className="mt-3 flex flex-wrap justify-center gap-x-4 gap-y-1.5">
          {LISTAS_DO_ADMIN.map((l) => (
            <Link key={l.para} to={l.para} className="font-medium text-primary hover:underline">{l.rotulo}</Link>
          ))}
        </nav>
      </div>
    </div>
  );
}

function BibliotecaDoBuffet({ escopo }: { escopo: ProdutosEscopo }) {
  const [params, setParams] = useSearchParams();
  const tipo = tipoDoEndereco(params.get('tipo'));
  const idDaFicha = params.get('ficha');

  const biblioteca = useBibliotecaDaRegra3(escopo);
  const doBuffet = useOrigensDoBuffet(escopo);
  const { origens } = doBuffet;
  const { mutateAsync: copiar, isPending: copiando } = useCopiarDaBiblioteca(escopo);
  // Quem só lê (membro sem edição) vê a biblioteca e as marcas, mas não escolhe nem copia.
  const podeCopiar = escopo.podeEditar;
  // Até as listas do buffet chegarem, nada pode parecer "dá para copiar": a tela segue carregando.
  const carregando = biblioteca.carregando || doBuffet.carregando;
  const erro = biblioteca.erro ?? doBuffet.erro;

  const [busca, setBusca] = useState('');
  const [categorias, setCategorias] = useState<string[]>([]);
  const [aberto, setAberto] = useState<string | null>(null);
  const [marcados, setMarcados] = useState<Set<string>>(VAZIO);
  const [pergunta, setPergunta] = useState<{
    sel: SelecaoDaBiblioteca; ids: ReadonlySet<string>; titulo: string;
  } | null>(null);

  const trocarTipo = (novo: string) => {
    setParams({ tipo: novo });
    setCategorias([]);
    setAberto(null);
  };

  const itensPorId = useMemo(() => new Map(biblioteca.itens.map((i) => [i.id, i])), [biblioteca.itens]);
  const fichasPorId = useMemo(() => new Map(biblioteca.fichas.map((f) => [f.id, f])), [biblioteca.fichas]);
  const acervoPorId = useMemo(() => new Map(biblioteca.acervo.map((a) => [a.id, a])), [biblioteca.acervo]);
  const cadastro = useMemo<CadastroDasFichas>(() => {
    const porFicha = new Map<string, ComponenteDaFicha[]>();
    for (const c of biblioteca.componentes) {
      const lista = porFicha.get(c.ficha_id);
      if (lista) lista.push(c);
      else porFicha.set(c.ficha_id, [c]);
    }
    return { itens: itensPorId, fichas: fichasPorId, componentes: porFicha };
  }, [biblioteca.componentes, itensPorId, fichasPorId]);

  // ── O que aparece no tipo escolhido ──
  // O que a Regra 3 aposentou (inativo) não aparece para o buffet. As contas e o que vem junto com a ficha usam a
  // biblioteca inteira (o banco copia a dependência inativa do mesmo jeito).
  const acervoAtivo = useMemo(() => biblioteca.acervo.filter((a) => a.ativo), [biblioteca.acervo]);
  const itensDoTipo = useMemo(
    () => (ehItem(tipo) ? biblioteca.itens.filter((i) => i.ativo && i.tipo === tipo) : []), [biblioteca.itens, tipo],
  );
  const fichasDoTipo = useMemo(
    () => (ehFicha(tipo) ? biblioteca.fichas.filter((f) => f.ativo && f.tipo === tipo) : []), [biblioteca.fichas, tipo],
  );
  const calculos = useMemo(() => {
    const porId = new Map<string, FichaCalculada>();
    fichasDoTipo.forEach((f) => porId.set(f.id, calcularFicha(f.id, cadastro)));
    return porId;
  }, [fichasDoTipo, cadastro]);
  const calculo = useCallback((id: string) => calculos.get(id) ?? SEM_CONTA, [calculos]);
  const fotos = useFotosDoAcervo({ ...escopo, empresaId: null }, tipo === 'acervo' ? acervoAtivo : SEM_ACERVO);

  const itensVisiveis = useMemo(
    () => filtrarItens(itensDoTipo, { busca, categorias, precos: [] }), [itensDoTipo, busca, categorias],
  );
  const fichasVisiveis = useMemo(
    () => filtrarFichas(fichasDoTipo, { busca, categorias, situacao: [] }, calculo),
    [fichasDoTipo, busca, categorias, calculo],
  );
  const acervoVisivel = useMemo(
    () => (tipo === 'acervo'
      ? filtrarAcervo(acervoAtivo, { busca, subcategorias: categorias, semPreco: false, semFoto: false })
      : SEM_ACERVO),
    [tipo, acervoAtivo, busca, categorias],
  );
  const idsVisiveis = useMemo(
    () => (ehItem(tipo) ? itensVisiveis : ehFicha(tipo) ? fichasVisiveis : acervoVisivel).map((r) => r.id),
    [tipo, itensVisiveis, fichasVisiveis, acervoVisivel],
  );

  // As categorias (subcategorias, no acervo) que existem no tipo, mais as escolhidas.
  const opcoesDeCategoria = useMemo(() => {
    const todas = new Set<string>(categorias);
    if (ehItem(tipo)) itensDoTipo.forEach((i) => { if (i.categoria.trim()) todas.add(i.categoria); });
    else if (ehFicha(tipo)) fichasDoTipo.forEach((f) => { if (f.categoria.trim()) todas.add(f.categoria); });
    else acervoAtivo.forEach((a) => { if (a.subcategoria.trim()) todas.add(a.subcategoria); });
    return [...todas].sort(comparar).map((c) => ({ value: c, label: c }));
  }, [tipo, itensDoTipo, fichasDoTipo, acervoAtivo, categorias]);

  // ── A seleção ──
  const jaTem = useCallback((id: string) => origens.has(id), [origens]);
  const podeMarcar = useCallback((id: string) => podeCopiar && !origens.has(id), [podeCopiar, origens]);
  const alternar = useCallback((id: string) => setMarcados((atual) => {
    const novo = new Set(atual);
    if (novo.has(id)) novo.delete(id);
    else novo.add(id);
    return novo;
  }), []);
  const selecao = useMemo<SelecaoNaLista | undefined>(
    () => (podeCopiar ? { marcado: (id) => marcados.has(id), podeMarcar, onAlternar: alternar } : undefined),
    [podeCopiar, marcados, podeMarcar, alternar],
  );
  const marcaveis = useMemo(() => idsVisiveis.filter(podeMarcar), [idsVisiveis, podeMarcar]);
  // O que o buffet passou a ter (o que veio junto com uma ficha copiada, por exemplo) sai da seleção.
  useEffect(() => {
    setMarcados((atual) => {
      if (![...atual].some((id) => origens.has(id))) return atual;
      const resto = [...atual].filter((id) => !origens.has(id));
      return resto.length === 0 ? VAZIO : new Set(resto);
    });
  }, [origens]);

  /** Copia e avisa; deu certo, tira da seleção o que foi copiado (`copiados`). */
  const executar = useCallback(async (sel: SelecaoDaBiblioteca, copiados: ReadonlySet<string>) => {
    try {
      const r = await copiar(sel);
      toast.success(textoDaCopia(r));
      if (r.fotosQueFalharam > 0) toast.warning(textoDasFotosQueFalharam(r.fotosQueFalharam));
      setMarcados((atual) => {
        const resto = [...atual].filter((id) => !copiados.has(id));
        return resto.length === 0 ? VAZIO : new Set(resto);
      });
    } catch (e) {
      toast.error('Não foi possível copiar', { description: (e as Error).message }); // TEXTO NOVO
    }
  }, [copiar]);

  /** Copia os `ids`; com ficha que traz o que o buffet não tem, pergunta antes. */
  const pedirCopiaDe = useCallback((ids: ReadonlySet<string>) => {
    const sel: SelecaoDaBiblioteca = { itens: [], fichas: [], acervo: [] };
    for (const id of ids) {
      if (itensPorId.has(id)) sel.itens.push(id);
      else if (fichasPorId.has(id)) sel.fichas.push(id);
      else if (acervoPorId.has(id)) sel.acervo.push(id);
    }
    const junto = sel.fichas.length > 0
      ? textoDasDependencias(dependenciasQueVemJunto(sel.fichas, biblioteca.componentes, fichasPorId, origens, ids))
      : '';
    if (!junto) {
      void executar(sel, ids);
      return;
    }
    const total = sel.itens.length + sel.fichas.length + sel.acervo.length;
    const oQue = total === 1 ? `"${fichasPorId.get(sel.fichas[0])?.nome ?? ''}"` : `${total} escolhidos`; // TEXTO NOVO
    const quem = sel.fichas.length > 1 ? 'as fichas usam' : total === 1 ? 'ela usa' : 'a ficha usa'; // TEXTO NOVO
    setPergunta({ sel, ids, titulo: `Copiar ${oQue} e mais ${junto} que ${quem}?` }); // TEXTO NOVO
  }, [itensPorId, fichasPorId, acervoPorId, biblioteca.componentes, origens, executar]);
  const pedirCopia = useCallback(() => pedirCopiaDe(marcados), [pedirCopiaDe, marcados]);

  // "2 alimentos, 1 ficha": os escolhidos em todos os tipos.
  const resumoDosEscolhidos = useMemo(() => {
    const porTipo: EscolhidosPorTipo = {};
    const somar = (t: keyof EscolhidosPorTipo) => { porTipo[t] = (porTipo[t] ?? 0) + 1; };
    for (const id of marcados) {
      const i = itensPorId.get(id);
      const f = fichasPorId.get(id);
      if (i) somar(i.tipo);
      else if (f) somar(f.tipo);
      else if (acervoPorId.has(id)) somar('acervo');
    }
    return textoDosEscolhidos(porTipo);
  }, [marcados, itensPorId, fichasPorId, acervoPorId]);

  const quantos = marcados.size;
  const acoes = podeCopiar && !carregando && !erro ? (
    <Button className="shrink-0 px-2.5 sm:px-4" disabled={quantos === 0 || copiando} onClick={pedirCopia}>
      <Copy className="h-4 w-4" />
      {quantos > 0 ? `Copiar ${quantos}` : 'Copiar' /* TEXTO NOVO */}
    </Button>
  ) : null;
  // No computador o botão sobe para o cabeçalho do app; no celular fica na barra.
  useSetHeaderActions(acoes, [podeCopiar, carregando, erro, quantos, copiando, pedirCopia]);

  // ── O que está aberto ──
  const daFicha = ehFicha(tipo) && idDaFicha ? fichasPorId.get(idDaFicha) : undefined;
  const fichaAberta = daFicha?.ativo ? daFicha : null; // a aposentada não abre (volta para a lista)
  const itemAberto = ehItem(tipo) && aberto ? itensPorId.get(aberto) ?? null : null;
  const materialAberto = tipo === 'acervo' && aberto ? acervoPorId.get(aberto) ?? null : null;
  /** No painel ou na ficha aberta: "Já está no seu cadastro", ou "Copiar" só este (quem pode copiar). */
  const copiarOAberto = (id: string, nome: string) => {
    if (origens.has(id)) return <MarcaJaTem />;
    if (!podeCopiar) return undefined;
    return (
      <Button
        size="sm"
        disabled={copiando}
        onClick={() => pedirCopiaDe(new Set([id]))}
        aria-label={`Copiar ${nome}`} // TEXTO NOVO
      >
        <Copy className="h-4 w-4" />
        Copiar{/* TEXTO NOVO */}
      </Button>
    );
  };
  const filtrando = !!busca.trim() || categorias.length > 0;
  const comLista = !erro && !carregando && !fichaAberta && idsVisiveis.length > 0;
  // A faixa: sempre com a lista (e o "Selecionar todos"); fora dela, enquanto houver algo escolhido.
  const comFaixa = podeCopiar && !erro && !carregando && (comLista || marcados.size > 0);
  const rotuloDoTipo = TIPOS.find((t) => t.value === tipo)!.label;
  const doAcervo = tipo === 'acervo';

  function conteudo() {
    if (erro) return <Erro erro={erro} />;
    if (carregando) {
      return (
        <div className="flex min-h-[40vh] items-center justify-center">
          <div className="h-7 w-7 animate-spin rounded-full border-4 border-primary border-t-transparent" />
        </div>
      );
    }
    if (fichaAberta) {
      return (
        <>
          <Link
            to={`/itens/biblioteca?tipo=${tipo}`}
            className="mb-3 flex w-fit items-center gap-1.5 rounded-md px-2 py-1 -ml-2 text-[13px] font-medium text-primary transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden />
            {rotuloDoTipo}
          </Link>
          <FichaTecnicaAberta
            key={fichaAberta.id}
            ficha={fichaAberta}
            calculo={calcularFicha(fichaAberta.id, cadastro)}
            podeEditar={false}
            onEditar={NADA}
            onDuplicar={NADA}
            aviso={copiarOAberto(fichaAberta.id, fichaAberta.nome)}
            linkDoPreparo={preparoNaBiblioteca}
          />
        </>
      );
    }
    if (idsVisiveis.length === 0) {
      return (
        <div className="rounded-lg border border-dashed border-border px-6 py-14 text-center text-[13px] text-muted-foreground">
          {filtrando
            ? 'Nada encontrado na biblioteca.' // TEXTO NOVO
            : 'A biblioteca ainda não tem nada aqui.' /* TEXTO NOVO */}
        </div>
      );
    }
    return (
      <>
        {ehFicha(tipo) ? (
          <ListaDeFichas
            fichas={fichasVisiveis}
            calculo={calculo}
            daRegra3={SEM_ETIQUETA_DA_REGRA3}
            onAbrir={(id) => setParams({ tipo, ficha: id })}
            jaTem={jaTem}
            selecao={selecao}
          />
        ) : (
          <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
            {doAcervo ? (
              <ListaDoAcervo
                itens={acervoVisivel}
                fotos={fotos}
                selecionado={aberto}
                onSelecionar={setAberto}
                jaTem={jaTem}
                selecao={selecao}
              />
            ) : (
              <ListaDeItens
                tipo={tipo as TipoDeItem}
                itens={itensVisiveis}
                nomeDoPreferido={SEM_PREFERIDO}
                selecionado={aberto}
                onSelecionar={setAberto}
                jaTem={jaTem}
                selecao={selecao}
              />
            )}
            {itemAberto && (
              <PainelDoItem
                item={itemAberto}
                podeEditar={false}
                usos={usosDoItem(itemAberto.id, biblioteca.componentes)}
                onEditar={NADA}
                onFechar={() => setAberto(null)}
                aviso={copiarOAberto(itemAberto.id, itemAberto.nome)}
              />
            )}
            {materialAberto && (
              <PainelDoAcervo
                item={materialAberto}
                fotoUrl={materialAberto.foto_caminho ? fotos.get(materialAberto.foto_caminho) : undefined}
                podeEditar={false}
                onEditar={NADA}
                onFechar={() => setAberto(null)}
                aviso={copiarOAberto(materialAberto.id, materialAberto.nome)}
              />
            )}
          </div>
        )}
      </>
    );
  }

  return (
    <div className="max-w-7xl px-4 pb-6 md:px-8">
      <BarraFixa className="mb-4">
        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
          <VoltarAoCadastro />
          <FiltroDropdown
            opcoes={TIPOS}
            valores={[tipo]}
            onChange={(v) => { if (v[0]) trocarTipo(v[0]); }}
            semOpcaoTodos
            manterEscolha
            icone={Layers}
            rotuloTodos="Tipo" // TEXTO NOVO
            title="Escolher o tipo" // TEXTO NOVO
            className="w-[150px] shrink-0 sm:w-[170px]"
          />
          <CampoBusca
            value={busca}
            onChange={setBusca}
            placeholder={BUSCA[tipo]}
            className="min-w-[9rem] flex-1 basis-0"
          />
          <FiltroDropdown
            multi
            compacto
            icone={Tag}
            opcoes={opcoesDeCategoria}
            valores={categorias}
            onChange={setCategorias}
            rotuloTodos={doAcervo ? 'Todas as subcategorias' : 'Todas as categorias' /* TEXTO NOVO */}
            rotuloTodosCurto={doAcervo ? 'Subcategorias' : 'Categorias' /* TEXTO NOVO */}
            title={doAcervo ? 'Filtrar por subcategoria' : 'Filtrar por categoria' /* TEXTO NOVO */}
            className="shrink-0 sm:w-[200px]"
          />
          <span className="flex shrink-0 items-center gap-1.5 sm:ml-auto lg:hidden">{acoes}</span>
        </div>
      </BarraFixa>

      {/* A animação fica no conteúdo: `transform` em um ancestral quebra o `position: sticky` da faixa acima. */}
      <div className="animate-fade-in">
        {comFaixa && (
          <FaixaDaSelecao
            visiveis={comLista ? marcaveis : undefined}
            marcados={marcados}
            resumo={resumoDosEscolhidos}
            onMarcar={(ids) => setMarcados((atual) => new Set([...atual, ...ids]))}
            onDesmarcar={(ids) => setMarcados((atual) => new Set([...atual].filter((id) => !ids.includes(id))))}
            onLimpar={() => setMarcados(VAZIO)}
          />
        )}
        {conteudo()}
      </div>

      <ConfirmDialog
        open={pergunta != null}
        onOpenChange={(aberta) => { if (!aberta) setPergunta(null); }}
        title={pergunta?.titulo ?? ''}
        confirmLabel="Copiar" // TEXTO NOVO
        onConfirm={() => { if (pergunta) void executar(pergunta.sel, pergunta.ids); }}
      />
    </div>
  );
}

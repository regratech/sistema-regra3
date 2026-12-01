import { Check, ChevronRight, FileSpreadsheet, Loader2, Plus, Search } from 'lucide-react';
import { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { useEntradaNasEncomendas } from '@/encomendas/dados/api';
import { usePrecos } from '@/encomendas/dados/consultas-da-producao';
import { useCadastro } from '@/encomendas/dados/consultas-do-estoque';
import { usePapelNasEncomendas } from '@/encomendas/dados/repositorio';
import type { TabelaDePrecos } from '@/encomendas/dominio/custos';
import { formatarReais } from '@/encomendas/dominio/dinheiro';
import type { Cadastro } from '@/encomendas/dominio/fichas';
import type { Receita } from '@/encomendas/dominio/produtos';
import { emFrase } from '@/encomendas/dominio/titulo';
import { cn } from '@/lib/utils';
import { Alerta } from '../pedidos/alerta';
import { AbasDasSecoes } from '../produtos/abas-das-secoes';
import { ehLojaRegra3 } from '../produtos/produtos-regras';
import { BarraDaSelecao, PilulasDeCategoria } from '../produtos/selecao-em-lote';
import { BOTAO_DA_BARRA } from '../produtos/selecao-em-lote-regras';
import { VerEmNossosModelos } from '../produtos/ver-em-nossos-modelos';
import { JanelaExcluirReceitas, JanelaTrocarCategoria } from './receitas-em-lote';
import {
  ABAS_DAS_RECEITAS,
  CAMINHO_DAS_RECEITAS,
  ENDERECO_DA_IMPORTACAO_DE_RECEITAS,
  estaNaAbaDasReceitas,
  ingredientesDe,
  resumoDaReceita,
  SEM_CATEGORIA,
  semAcento,
  type AbaDasReceitas,
} from './receitas-regras';

/** Uma linha da lista: a receita do buffet. */
type Linha = { chave: string; categoria: string; titulo: string; receita: Receita };
const daReceita = (r: Receita): Linha => ({ chave: r.id, categoria: r.categoria, titulo: r.titulo, receita: r });

/**
 * `/encomendas/receitas`: busca por nome ou ingrediente, atalhos de categoria e as receitas agrupadas por categoria, com o
 * custo calculado. As receitas da planilha e as novas (criadas em "Nova receita") ficam na mesma lista. Abas (09/11/2026):
 * "Minhas receitas" (as criadas pelo buffet; a página abre nela) e "Receitas Festa salva" (as copiadas do Regra 3, com
 * `origemNoRegra3`; some no próprio Regra 3, onde todas são "minhas"). A busca e as categorias valem dentro da aba. Desde
 * 10/11/2026: uma caixinha em cada linha e a barra da seleção (como em Produtos), com "Excluir" (as regras da receita
 * sozinha) e "Trocar categoria". Proposta 12 (10/11/2026): copiar do Festa salva fica só em Nossos modelos ("Ver em
 * Nossos modelos"). Quem só lê (papel `leitura`) vê a lista, sem nada que grava.
 *
 * `aoImportar`: o ponto único do "Importar planilha" (a tarefa 8 liga a importação do Regra+ aqui); sem ele, o botão abre a
 * tela do sistema de sempre em outra aba.
 */
export function ListaDeReceitas({ aoImportar }: { aoImportar?(): void }) {
  const podeGravar = usePapelNasEncomendas() === 'adm';
  const { cadastro, carregando, erro } = useCadastro();
  const precos = usePrecos();
  const [busca, setBusca] = useState('');
  const [categoria, setCategoria] = useState<string | null>(null);
  const [aba, setAba] = useState<AbaDasReceitas>('minhas-receitas');
  const [marcados, setMarcados] = useState<ReadonlySet<string>>(new Set());
  const [janela, setJanela] = useState<'excluir' | 'categoria' | null>(null);
  // no Regra+ a loja é a da entrada: a do Regra 3 é a que tem o id dele
  const ehRegra3 = ehLojaRegra3(useEntradaNasEncomendas().data?.loja.id);
  const abas = ehRegra3 ? ABAS_DAS_RECEITAS.filter((a) => a.id !== 'do-regra3') : ABAS_DAS_RECEITAS;
  const excluida = (useLocation().state as { excluida?: boolean } | null)?.excluida === true;

  const linhasDaAba = (cadastro?.receitas ?? []).filter((r) => estaNaAbaDasReceitas(r, aba, ehRegra3)).map(daReceita);
  // as pílulas: as categorias da aba
  const categorias = linhasDaAba.map((l) => l.categoria).filter((c, i, a) => a.indexOf(c) === i);
  const termo = semAcento(busca.trim());
  const visiveis = linhasDaAba.filter(
    (l) =>
      (categoria === null || l.categoria === categoria) &&
      (!termo ||
        semAcento(l.titulo).includes(termo) ||
        (cadastro !== undefined && ingredientesDe(l.receita, cadastro).some((i) => semAcento(i).includes(termo)))),
  );
  const grupos = categorias
    .map((c) => ({ categoria: c, linhas: visiveis.filter((l) => l.categoria === c) }))
    .filter((g) => g.linhas.length > 0);
  // só contam as que estão à vista (a aba, a busca e a categoria)
  const selecionadas = visiveis.filter((l) => marcados.has(l.chave));
  const receitasSelecionadas = selecionadas.map((l) => l.receita);

  function marcar(chave: string, sim: boolean) {
    setMarcados((atual) => {
      const novo = new Set(atual);
      if (sim) novo.add(chave);
      else novo.delete(chave);
      return novo;
    });
  }

  const pronto = !!cadastro && !!precos.data;
  const falhou = erro || precos.isError;

  return (
    <>
      {pronto && (
        <div className="mb-4 flex flex-wrap gap-2">
          {/* grava receitas, então só o ADM vê "Importar planilha" e "Nova receita" */}
          {podeGravar &&
            (aoImportar ? (
              <Button variant="outline" onClick={aoImportar}>
                <FileSpreadsheet aria-hidden />
                Importar planilha
              </Button>
            ) : (
              <Button asChild variant="outline">
                <a href={ENDERECO_DA_IMPORTACAO_DE_RECEITAS} target="_blank" rel="noopener noreferrer">
                  <FileSpreadsheet aria-hidden />
                  Importar planilha
                </a>
              </Button>
            ))}
          {/* "Nova receita" só em "Minhas receitas" (pedido da dona de 11/11/2026) */}
          {podeGravar && aba === 'minhas-receitas' && (
            <Button asChild>
              <Link to={`${CAMINHO_DAS_RECEITAS}/nova`}>
                <Plus aria-hidden />
                Nova receita
              </Link>
            </Button>
          )}
        </div>
      )}
      {excluida && (
        <p role="status" className="mb-4 flex items-center gap-1.5 text-[13px] font-medium text-success">
          <Check className="h-4 w-4" aria-hidden />
          Receita excluída.
        </p>
      )}
      {falhou && <Alerta>Não foi possível carregar as receitas.</Alerta>}
      {(carregando || precos.isLoading) && <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" aria-label="Carregando" />}
      {pronto && (
        <>
          <div className="mb-6">
            <AbasDasSecoes
              rotulo="Receitas"
              deitadas
              ativa={aba}
              aoEscolher={(id) => {
                setAba(id as AbaDasReceitas);
                setCategoria(null);
                setMarcados(new Set());
              }}
              partes={abas}
            />
          </div>
          <div role="tabpanel" id={`painel-${aba}`} aria-labelledby={`aba-${aba}`}>
            {/* proposta 12: copiar outras receitas do Festa salva é em Nossos modelos */}
            {podeGravar && aba === 'do-regra3' && <VerEmNossosModelos aba="receitas" />}
            <div className="relative mb-3">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
              <Input type="search" aria-label="Buscar receita" placeholder="Receita ou ingrediente" className="pl-10" value={busca} onChange={(e) => setBusca(e.target.value)} />
            </div>
            {categorias.length > 0 && <PilulasDeCategoria categorias={categorias} ativa={categoria} aoEscolher={setCategoria} nome={(c) => c || SEM_CATEGORIA} />}
            {podeGravar && visiveis.length > 0 && (
              <BarraDaSelecao
                visiveis={visiveis.length}
                selecionados={selecionadas.length}
                ocupado={false}
                aoMarcarTodos={(sim) => setMarcados(sim ? new Set(visiveis.map((l) => l.chave)) : new Set())}
                aoLimpar={() => setMarcados(new Set())}
              >
                <Button variant="outline" size="sm" className={BOTAO_DA_BARRA} disabled={receitasSelecionadas.length === 0} onClick={() => setJanela('categoria')}>
                  Trocar categoria
                </Button>
                <Button variant="outline" size="sm" className={BOTAO_DA_BARRA} disabled={receitasSelecionadas.length === 0} onClick={() => setJanela('excluir')}>
                  Excluir
                </Button>
              </BarraDaSelecao>
            )}
            {grupos.length === 0 ? (
              <p className="py-10 text-center text-muted-foreground">Nenhuma receita encontrada.</p>
            ) : (
              grupos.map((g) => (
                <Grupo
                  key={g.categoria}
                  categoria={g.categoria || SEM_CATEGORIA}
                  linhas={g.linhas}
                  precos={precos.data!}
                  cadastro={cadastro}
                  podeGravar={podeGravar}
                  marcados={marcados}
                  aoMarcar={marcar}
                />
              ))
            )}
          </div>
        </>
      )}
      {podeGravar && janela === 'excluir' && <JanelaExcluirReceitas receitas={receitasSelecionadas} aoFechar={() => setJanela(null)} aoConcluir={() => setMarcados(new Set())} />}
      {podeGravar && janela === 'categoria' && (
        <JanelaTrocarCategoria
          receitas={receitasSelecionadas}
          aoFechar={() => setJanela(null)}
          aoSalvar={() => {
            setJanela(null);
            setMarcados(new Set());
          }}
        />
      )}
    </>
  );
}

/** Uma categoria: título discreto e as receitas numa folha só, uma por linha (a caixinha, o nome à esquerda e o custo à direita). */
function Grupo({
  categoria,
  linhas,
  precos,
  cadastro,
  podeGravar,
  marcados,
  aoMarcar,
}: {
  categoria: string;
  linhas: Linha[];
  precos: TabelaDePrecos;
  cadastro: Cadastro;
  podeGravar: boolean;
  marcados: ReadonlySet<string>;
  aoMarcar(chave: string, sim: boolean): void;
}) {
  return (
    <section aria-label={categoria} className="mb-8">
      <h2 className="mb-3 flex items-baseline gap-2 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
        {emFrase(categoria)}
        <span className="font-medium tracking-normal tabular-nums">{linhas.length}</span>
      </h2>
      <ul className="overflow-hidden rounded-xl border border-border bg-card">
        {linhas.map((l) => (
          <li key={l.chave} className={cn('flex items-stretch border-t border-border/60 first:border-t-0', marcados.has(l.chave) && 'bg-accent/40')}>
            {podeGravar && (
              <div className="flex shrink-0 items-center pl-4">
                <Checkbox aria-label={`Selecionar ${l.titulo}`} checked={marcados.has(l.chave)} onCheckedChange={(marcado) => aoMarcar(l.chave, marcado === true)} />
              </div>
            )}
            <LinhaDaReceita receita={l.receita} precos={precos} cadastro={cadastro} comCaixa={podeGravar} />
          </li>
        ))}
      </ul>
    </section>
  );
}

function LinhaDaReceita({ receita: r, precos, cadastro, comCaixa }: { receita: Receita; precos: TabelaDePrecos; cadastro: Cadastro; comCaixa: boolean }) {
  const { detalhe, total, porUnidade } = resumoDaReceita(r, precos, cadastro);
  return (
    <Link
      to={`${CAMINHO_DAS_RECEITAS}/${r.id}`}
      className={cn(
        'group flex min-w-0 flex-1 items-center gap-3 py-3.5 pr-4 transition-colors hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring sm:pr-5',
        comCaixa ? 'pl-3' : 'pl-4',
      )}
    >
      <span className="min-w-0 flex-1">
        <span className="block font-medium leading-snug">{emFrase(r.titulo)}</span>
        <span className="mt-0.5 block text-[13px] text-muted-foreground">{detalhe}</span>
      </span>
      <span className="flex shrink-0 flex-col items-end text-right leading-tight tabular-nums">
        {total !== null && <span className="font-semibold">{formatarReais(total)}</span>}
        {porUnidade && <span className="mt-1 text-[12px] text-muted-foreground">{porUnidade}</span>}
      </span>
      <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5" aria-hidden />
    </Link>
  );
}

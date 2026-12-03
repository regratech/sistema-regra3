import { Check, ChevronRight, Search } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import { semAcento } from '../produtos/produtos-regras';
import { ContagemDaSelecao, PilulasDeCategoria } from '../produtos/selecao-em-lote';
import { AVISO_DE_EXCLUIR, porCategoria, type ItemDosModelos } from './modelos-regras';

/**
 * A lista com uma caixinha por item, "Marcar todos" e a marca "Já está na sua loja". "Copiar para a minha loja" leva os
 * marcados que a loja ainda não tem; "Excluir" (só nos produtos, com o aviso antes) tira os marcados que ela já tem.
 * A busca e a pílula de categoria escondem itens: "Marcar todos" e as ações valem só para os que estão à vista.
 * `dentro` (no cartão de um evento): a barra não acompanha a rolagem. Quem só lê (`podeGravar` falso) busca, filtra e abre
 * os itens, sem as caixinhas e sem as ações.
 */
export function ListaParaCopiar({
  rotulo,
  rotuloDaBusca,
  itens,
  podeGravar,
  ocupado,
  aoCopiar,
  aoExcluir,
  aoAbrir,
  dentro = false,
}: {
  rotulo: string;
  rotuloDaBusca: string;
  itens: ItemDosModelos[];
  podeGravar: boolean;
  ocupado: boolean;
  aoCopiar(ids: string[]): Promise<unknown>;
  aoExcluir?(ids: string[]): Promise<unknown>;
  /** Abre o item (a cópia da loja ou a janela só de leitura do Festa salva). */
  aoAbrir(item: ItemDosModelos): void;
  dentro?: boolean;
}) {
  const [busca, setBusca] = useState('');
  const [categoria, setCategoria] = useState<string | null>(null);
  const [marcados, setMarcados] = useState<ReadonlySet<string>>(new Set());
  const [confirmando, setConfirmando] = useState(false);
  const termo = semAcento(busca.trim());
  const categorias = [...new Set(itens.map((i) => i.categoria))];
  const visiveis = itens.filter((i) => (!termo || semAcento(i.nome).includes(termo)) && (categoria === null || i.categoria === categoria));
  const selecionados = visiveis.filter((i) => marcados.has(i.id));
  const paraCopiar = selecionados.filter((i) => !i.noBuffet).map((i) => i.id);
  const paraExcluir = selecionados.filter((i) => i.noBuffet).map((i) => i.id);
  const todos = visiveis.length > 0 && selecionados.length === visiveis.length;
  const Titulo = dentro ? 'h3' : 'h2';

  async function fazer(acao: (ids: string[]) => Promise<unknown>, ids: string[]) {
    try {
      await acao(ids);
      setMarcados(new Set());
      setConfirmando(false);
    } catch {
      // o erro aparece embaixo da lista (o estado da mudança)
    }
  }
  function marcar(id: string, sim: boolean) {
    setMarcados((atual) => {
      const novo = new Set(atual);
      if (sim) novo.add(id);
      else novo.delete(id);
      return novo;
    });
  }

  return (
    <div>
      {/* a barra do alto acompanha a rolagem logo abaixo do cabeçalho do Regra+: a barra da marca no celular (h-14) e o
          TopBar no computador (h-11) */}
      <div className={cn('mb-4', !dentro && 'sticky top-14 z-20 -mx-1 bg-background/95 px-1 py-1 lg:top-11')}>
        <div role="toolbar" aria-label={rotulo} className="grid gap-2 rounded-xl border border-border bg-card p-2">
          <div className="relative min-w-0">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
            <Input type="search" aria-label={rotuloDaBusca} placeholder={rotuloDaBusca} className="pl-10" value={busca} onChange={(e) => setBusca(e.target.value)} />
          </div>
          {podeGravar && (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 px-2 pb-0.5 sm:flex-nowrap">
              <label
                className={cn(
                  'inline-flex select-none items-center gap-2.5 whitespace-nowrap text-[13px] font-medium',
                  ocupado || visiveis.length === 0 ? 'cursor-not-allowed opacity-60' : 'cursor-pointer',
                )}
              >
                <Checkbox
                  checked={todos ? true : selecionados.length > 0 ? 'indeterminate' : false}
                  disabled={ocupado || visiveis.length === 0}
                  onCheckedChange={(marcado) => setMarcados(marcado === true ? new Set(visiveis.map((i) => i.id)) : new Set())}
                />
                Marcar todos
              </label>
              <ContagemDaSelecao quantos={selecionados.length} />
              <div className="ml-auto flex gap-2">
                {aoExcluir && (
                  <Button type="button" variant="outline" size="sm" disabled={ocupado || paraExcluir.length === 0 || confirmando} onClick={() => setConfirmando(true)}>
                    Excluir
                  </Button>
                )}
                <Button type="button" size="sm" disabled={ocupado || paraCopiar.length === 0} onClick={() => void fazer(aoCopiar, paraCopiar)}>
                  Copiar para a minha loja
                </Button>
              </div>
            </div>
          )}
        </div>
        {podeGravar && confirmando && aoExcluir && (
          <div className="mt-2 grid gap-3 rounded-xl border border-border bg-card p-4" role="alertdialog" aria-label="Excluir">
            <p className="text-sm">{AVISO_DE_EXCLUIR}</p>
            <div className="flex flex-wrap justify-end gap-2">
              <Button type="button" variant="outline" size="sm" disabled={ocupado} onClick={() => setConfirmando(false)}>
                Cancelar
              </Button>
              <Button type="button" variant="destructive" size="sm" disabled={ocupado} onClick={() => void fazer(aoExcluir, paraExcluir)}>
                Excluir
              </Button>
            </div>
          </div>
        )}
      </div>
      {categorias.length > 1 && <PilulasDeCategoria categorias={categorias} ativa={categoria} aoEscolher={setCategoria} />}
      <ul aria-label={rotulo}>
        {porCategoria(visiveis).map((g) => (
          <li key={g.categoria}>
            <section aria-label={g.categoria} className="mb-8">
              <Titulo className="mb-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{g.categoria}</Titulo>
              <ul className="overflow-hidden rounded-xl border border-border bg-card">
                {g.itens.map((i) => (
                  <li key={i.id} className={cn('flex flex-wrap items-center border-t border-border/60 first:border-t-0 sm:flex-nowrap', podeGravar && marcados.has(i.id) && 'bg-accent/40')}>
                    <div className="flex min-w-0 flex-1 basis-full items-stretch sm:basis-0">
                      {podeGravar && (
                        <div className="flex shrink-0 items-center pl-4">
                          <Checkbox
                            aria-label={`${i.nome} (${i.categoria})`}
                            checked={marcados.has(i.id)}
                            disabled={ocupado}
                            onCheckedChange={(marcado) => marcar(i.id, marcado === true)}
                          />
                        </div>
                      )}
                      {/* abrir ao clicar (11/11/2026): o nome abre o item; a caixinha só marca */}
                      <button
                        type="button"
                        onClick={() => aoAbrir(i)}
                        className={cn(
                          'flex min-w-0 flex-1 items-center gap-3 py-3 pr-2 text-left transition-colors hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring',
                          podeGravar ? 'pl-3' : 'pl-4',
                        )}
                      >
                        <span className="min-w-0 flex-1 break-words font-medium leading-snug">{i.nome}</span>
                        <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
                      </button>
                    </div>
                    {i.noBuffet && (
                      <div className={cn('flex w-full pb-3 pr-4 sm:w-auto sm:shrink-0 sm:justify-end sm:py-3 sm:pl-4', podeGravar ? 'pl-11' : 'pl-4')}>
                        {/* o `success` do Regra+ é o mesmo laranja do fundo da linha marcada: a cor fica só no ícone */}
                        <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-success/10 px-2.5 py-1 text-[12px] font-medium text-foreground">
                          <Check className="h-3.5 w-3.5 text-success" aria-hidden />
                          Já está na sua loja
                        </span>
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          </li>
        ))}
      </ul>
    </div>
  );
}

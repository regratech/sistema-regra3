import { ChevronDown } from 'lucide-react';
import { useId, useState } from 'react';
import { Button } from '@/components/ui/button';
import type { EventoDosModelosNaTela, ProdutoDosModelos } from '@/encomendas/dados/nossos-modelos';
import { periodoDoEvento } from '@/encomendas/dominio/eventos-dos-modelos';
import { emFrase } from '@/encomendas/dominio/titulo';
import { cn } from '@/lib/utils';
import { IconeDoEvento } from './icone-do-evento';
import { ListaParaCopiar } from './lista-para-copiar';
import { doProduto, type ItemDosModelos } from './modelos-regras';

/**
 * Um evento na loja: o ícone, o nome, quantos itens tem, as datas e a descrição (se houver); copiar todos os do evento que
 * faltam de uma vez ("Adicionar todos à minha loja"), ou escolher na lista. Quem só lê abre a lista, sem copiar.
 */
export function EventoParaCopiar({
  evento,
  produtos,
  podeGravar,
  ocupado,
  aoCopiar,
  aoExcluir,
  aoAbrir,
}: {
  evento: EventoDosModelosNaTela;
  /** Os produtos do evento. */
  produtos: ProdutoDosModelos[];
  podeGravar: boolean;
  ocupado: boolean;
  aoCopiar(ids: string[]): Promise<unknown>;
  aoExcluir(ids: string[]): Promise<unknown>;
  aoAbrir(item: ItemDosModelos): void;
}) {
  const id = useId();
  const [escolhendo, setEscolhendo] = useState(false);
  const faltam = produtos.filter((p) => !p.noBuffet).map((p) => p.id);
  const periodo = periodoDoEvento(evento);
  return (
    <section aria-labelledby={id} className="rounded-xl border border-border bg-card">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3 p-4 sm:p-5">
        <span className="grid size-11 shrink-0 place-items-center rounded-md bg-accent text-accent-foreground">
          <IconeDoEvento evento={evento} className="size-5" />
        </span>
        <div className="min-w-0 flex-1 basis-48">
          <div className="flex items-center gap-2">
            <h2 id={id} className="min-w-0 break-words text-lg font-semibold leading-snug">
              {emFrase(evento.nome)}
            </h2>
            <span className="rounded-full bg-muted px-2 py-0.5 text-[12px] font-semibold tabular-nums text-muted-foreground">{produtos.length}</span>
          </div>
          {periodo && <p className="text-[13px] font-medium tabular-nums text-muted-foreground">{periodo}</p>}
          {evento.descricao && <p className="mt-1 break-words text-sm leading-snug">{evento.descricao}</p>}
        </div>
        <div className="flex w-full flex-col-reverse gap-2 sm:w-auto sm:flex-row">
          <Button type="button" variant="outline" aria-pressed={escolhendo} disabled={produtos.length === 0} onClick={() => setEscolhendo((e) => !e)}>
            Escolher itens
            <ChevronDown aria-hidden className={cn('transition-transform', escolhendo && 'rotate-180')} />
          </Button>
          {podeGravar && (
            <Button type="button" disabled={ocupado || faltam.length === 0} onClick={() => void aoCopiar(faltam).catch(() => undefined)}>
              Adicionar todos à minha loja
            </Button>
          )}
        </div>
      </div>
      {escolhendo && (
        <div className="rounded-b-xl border-t border-border/60 bg-muted/30 p-4 sm:p-5">
          <ListaParaCopiar
            rotulo={emFrase(evento.nome)}
            rotuloDaBusca="Buscar produto"
            itens={produtos.map(doProduto)}
            podeGravar={podeGravar}
            ocupado={ocupado}
            aoCopiar={aoCopiar}
            aoExcluir={aoExcluir}
            aoAbrir={aoAbrir}
            dentro
          />
        </div>
      )}
    </section>
  );
}

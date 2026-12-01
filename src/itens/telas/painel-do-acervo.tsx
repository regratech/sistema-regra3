// O painel do material do acervo, no desenho do painel do item comprado: a foto
// grande (ou "Sem foto"), a etiqueta da subcategoria, o nome, os preços e os
// dados em duas colunas, e "Editar".
//
// No computador (lg) fica na coluna ao lado da lista; no celular sobe de baixo
// num Sheet. Material da biblioteca visto pelo buffet leva "da Regra 3" e nunca
// tem "Editar".
import type { ReactNode } from 'react';
import { Image as IconeDeFoto, Pencil, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Sheet, SheetContent, SheetTitle } from '@/components/ui/sheet';
import { useMedia } from '@/hooks/use-media';
import { cn } from '@/lib/utils';
import { precoDeLocacao, reais, rotuloDaQuantidade, rotuloDoFator, type ItemDeAcervo } from '@/itens/dominio/acervo';

/** A largura em que o painel cabe ao lado da lista (o `lg` do Tailwind). */
const AO_LADO = '(min-width: 1024px)';

const numero = (n: number) => n.toLocaleString('pt-BR', { maximumFractionDigits: 3 });

function Etiqueta({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <span className={cn('inline-flex h-5 items-center rounded-md bg-secondary px-2 text-[11px] font-medium text-muted-foreground', className)}>
      {children}
    </span>
  );
}

function Dado({ rotulo, children }: { rotulo: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <span className="block text-[11.5px] text-muted-foreground">{rotulo}</span>
      <span className="block truncate text-[13px] font-medium text-foreground">{children}</span>
    </div>
  );
}

const SemPreco = () => <span className="text-warning">sem preço</span>; // TEXTO NOVO

export function PainelDoAcervo({
  item, fotoUrl, podeEditar, onEditar, onFechar, aviso,
}: {
  item: ItemDeAcervo;
  /** Link assinado da foto; undefined enquanto carrega ou sem foto. */
  fotoUrl: string | undefined;
  /** Quem olha pode mudar ESTE material (no buffet, o da biblioteca nunca é editável). */
  podeEditar: boolean;
  onEditar: () => void;
  onFechar: () => void;
  /** O aviso "A Regra 3 atualizou este material" (só o buffet, só quando a cópia está atrás). */
  aviso?: ReactNode;
}) {
  const aoLado = useMedia(AO_LADO);
  const locacao = precoDeLocacao(item);
  const daBiblioteca = item.empresa_id == null && !podeEditar;
  const nomeCls = 'mt-1.5 text-[15px] font-semibold leading-snug text-foreground';

  const corpo = (titulo: ReactNode) => (
    <>
      {fotoUrl ? (
        <img
          src={fotoUrl}
          alt={`Foto de ${item.nome}`} // TEXTO NOVO
          className="mb-3 aspect-[4/3] w-full rounded-md border border-border bg-muted object-cover"
        />
      ) : (
        <div className="mb-3 flex aspect-[4/3] w-full flex-col items-center justify-center gap-1.5 rounded-md bg-muted text-[12px] text-muted-foreground">
          <IconeDeFoto className="h-5 w-5 text-muted-foreground/60" aria-hidden />
          {/* Com foto, o quadro fica vazio só enquanto o link carrega. */}
          {!item.foto_caminho && 'Sem foto' /* TEXTO NOVO */}
        </div>
      )}
      <div className="flex flex-wrap items-center gap-1.5 pr-8">
        <Etiqueta>{item.subcategoria.trim() || 'Sem subcategoria' /* TEXTO NOVO */}</Etiqueta>
        {daBiblioteca && <Etiqueta className="bg-primary/10 text-primary">da Regra 3{/* TEXTO NOVO */}</Etiqueta>}
        {!item.ativo && <Etiqueta>Inativo{/* TEXTO NOVO */}</Etiqueta>}
      </div>
      {titulo}
      {item.medidas && <p className="text-[12px] text-muted-foreground">{item.medidas}</p>}
      {aviso && <div className="mt-3">{aviso}</div>}

      <div className="mt-3 grid grid-cols-2 gap-x-3.5 gap-y-2.5">
        <Dado rotulo="Preço de compra">{item.preco_compra == null ? <SemPreco /> : reais(item.preco_compra)}</Dado>
        <Dado rotulo="Fator de locação">{rotuloDoFator(item.fator_locacao_pct)}</Dado>
        <Dado rotulo="Preço para locação">{locacao == null ? <SemPreco /> : reais(locacao)}</Dado>
        <Dado rotulo="Quantidade">{rotuloDaQuantidade(item.quantidade)}</Dado>
        {item.cor && <Dado rotulo="Cor">{item.cor}</Dado>}
        {item.material && <Dado rotulo="Material">{item.material}</Dado>}
        {item.diametro_cm != null && <Dado rotulo="Diâmetro">{`${numero(item.diametro_cm)} cm`}</Dado>}
        {item.volume_l != null && <Dado rotulo="Volume">{`${numero(item.volume_l)} L`}</Dado>}
      </div>

      {item.observacoes && (
        <p className="mt-3 whitespace-pre-line border-t border-border pt-2.5 text-[12.5px] text-muted-foreground">
          {item.observacoes}
        </p>
      )}

      {podeEditar && (
        <Button variant="outline" className="mt-3.5 w-full gap-1.5" onClick={onEditar}>
          <Pencil className="h-3.5 w-3.5" />
          Editar
        </Button>
      )}
    </>
  );

  if (aoLado) {
    return (
      <Card data-painel className="relative p-4 shadow-none">
        <button
          type="button"
          aria-label="Fechar"
          title="Fechar"
          onClick={onFechar}
          className="absolute right-2.5 top-2.5 z-10 inline-flex h-7 w-7 items-center justify-center rounded-md bg-card/80 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
        >
          <X className="h-4 w-4" />
        </button>
        {corpo(<h2 className={nomeCls}>{item.nome}</h2>)}
      </Card>
    );
  }

  return (
    <Sheet open onOpenChange={(aberto) => { if (!aberto) onFechar(); }}>
      <SheetContent
        side="bottom"
        aria-describedby={undefined}
        data-painel
        className="max-h-[85dvh] overflow-y-auto rounded-t-lg p-4 pb-6"
      >
        {corpo(<SheetTitle className={nomeCls}>{item.nome}</SheetTitle>)}
      </SheetContent>
    </Sheet>
  );
}

// O painel do item comprado, como na prévia de 23/11/2026 (parte 2, à direita):
// etiqueta da categoria, nome, código, os campos em duas colunas e "Editar".
//
// No computador (lg) fica na coluna ao lado da lista; no celular sobe de baixo
// num Sheet. O `children` é o lugar dos fornecedores (Task 7). Desde o passo 2
// mostra também em quantas fichas técnicas o item entra.
import type { ReactNode } from 'react';
import { BookOpen, Pencil, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Sheet, SheetContent, SheetTitle } from '@/components/ui/sheet';
import { useMedia } from '@/hooks/use-media';
import { brl } from '@/lib/financeiro';
import { cn } from '@/lib/utils';
import { precoPorUnidade, type ItemComprado } from '@/itens/dominio/itens';

/** A largura em que o painel cabe ao lado da lista (o `lg` do Tailwind). */
const AO_LADO = '(min-width: 1024px)';

/** O Intl põe um espaço sem quebra depois do R$; na tela vale o espaço comum. */
const ESPACO_FIXO = String.fromCharCode(160);

const numero = (n: number, casas = 3) => n.toLocaleString('pt-BR', { maximumFractionDigits: casas });

/** "saco de 20 kg"; sem o tipo da embalagem, só "20 kg". */
function rotuloDaEmbalagem(i: ItemComprado): string {
  const quantidade = `${numero(i.quantidade_embalagem)} ${i.unidade}`;
  return i.tipo_embalagem ? `${i.tipo_embalagem} de ${quantidade}` : quantidade;
}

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

/** "Usado em 2 fichas"; "Usado em 1 ficha". */
const rotuloDosUsos = (n: number) => `Usado em ${n} ${n === 1 ? 'ficha' : 'fichas'}`; // TEXTO NOVO

export function PainelDoItem({
  item, podeEditar, usos = 0, onEditar, onFechar, aviso, children,
}: {
  item: ItemComprado;
  /** Quem olha pode mudar ESTE item (no buffet, item da biblioteca nunca chega aqui como editável). */
  podeEditar: boolean;
  /** Em quantas fichas técnicas o item entra (a linha só aparece com 1 ou mais). */
  usos?: number;
  onEditar: () => void;
  onFechar: () => void;
  /** O aviso "A Regra 3 atualizou este item" (só o buffet, só quando a cópia está atrás). */
  aviso?: ReactNode;
  children?: ReactNode;
}) {
  const aoLado = useMedia(AO_LADO);
  const porUnidade = precoPorUnidade(item);
  const daBiblioteca = item.empresa_id == null && !podeEditar;
  const linhaDoCodigo = [item.codigo, item.subcategoria].filter(Boolean).join(' · ');
  const nomeCls = 'mt-1.5 text-[15px] font-semibold leading-snug text-foreground';

  const corpo = (titulo: ReactNode) => (
    <>
      <div className="flex flex-wrap items-center gap-1.5 pr-8">
        <Etiqueta>{item.categoria.trim() || 'Sem categoria' /* TEXTO NOVO */}</Etiqueta>
        {daBiblioteca && <Etiqueta className="bg-primary/10 text-primary">da Regra 3{/* TEXTO NOVO */}</Etiqueta>}
        {!item.ativo && <Etiqueta>Inativo{/* TEXTO NOVO */}</Etiqueta>}
      </div>
      {titulo}
      {linhaDoCodigo && <p className="text-[12px] text-muted-foreground">{linhaDoCodigo}</p>}
      {aviso && <div className="mt-3">{aviso}</div>}

      <div className="mt-3 grid grid-cols-2 gap-x-3.5 gap-y-2.5">
        <Dado rotulo="Unidade">{item.unidade}</Dado>
        {item.tipo !== 'suprimento' && (
          <Dado rotulo="Fator de correção">
            {item.fc != null ? numero(item.fc, 2) : 'sem FC' /* TEXTO NOVO */}
          </Dado>
        )}
        <Dado rotulo="Embalagem">{rotuloDaEmbalagem(item)}</Dado>
        <Dado rotulo={`Preço por ${item.unidade}` /* TEXTO NOVO */}>
          {porUnidade == null ? (
            <span className="text-warning">sem preço</span>
          ) : (
            <>
              {brl(porUnidade).split(ESPACO_FIXO).join(' ')}
              {item.preco_base_fonte && (
                <span className="block text-[11px] font-normal text-muted-foreground">preço de base</span>
              )}
            </>
          )}
        </Dado>
      </div>

      {usos > 0 && (
        <p className="mt-2.5 flex items-center gap-1.5 text-[12px] text-muted-foreground">
          <BookOpen className="h-3.5 w-3.5 shrink-0" />
          {rotuloDosUsos(usos)}
        </p>
      )}

      {children && <div className="mt-3.5 border-t border-border pt-3">{children}</div>}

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
      <Card className="relative p-4 shadow-none">
        <button
          type="button"
          aria-label="Fechar"
          title="Fechar"
          onClick={onFechar}
          className="absolute right-2.5 top-2.5 inline-flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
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
        className="max-h-[85dvh] overflow-y-auto rounded-t-lg p-4 pb-6"
      >
        {corpo(<SheetTitle className={nomeCls}>{item.nome}</SheetTitle>)}
      </SheetContent>
    </Sheet>
  );
}

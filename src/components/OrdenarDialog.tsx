// "Qual fica onde": a ordem escolhida de uma lista, sem arrastar.
//
// Arrastar é rápido no mouse e não existe no celular — `draggable` do HTML5 não
// dispara no toque. Como a ordem dos blocos e das ações é decisão do
// administrador, e decisão não pode depender do aparelho, ela ganha uma porta
// que funciona em qualquer tela: uma lista com setas.
//
// O mesmo diálogo serve aos dois casos (blocos e ações de um bloco) porque a
// pergunta é a mesma; muda só o que está escrito em cada linha.
import { useEffect, useState } from 'react';
import { ChevronDown, ChevronUp, GripVertical, Lock } from 'lucide-react';
import {
  Dialog, DialogContent, DialogFooter, DialogHeader,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { TituloComDica } from '@/components/InfoDica';
import { moverItem } from '@/lib/acoes-ordem';
import { cn } from '@/lib/utils';

export interface ItemOrdenavel {
  id: string;
  rotulo: string;
  /** Segunda linha, miúda (a data da entrega, o número de ações do bloco…). */
  detalhe?: string;
  /**
   * Não pode ser LEVANTADO — mas pode ser ultrapassado.
   *
   * É o que o buffet vê nas ações do método: ele não remaneja o que é do
   * método, e ainda assim consegue encaixar a ação dele entre duas delas.
   */
  fixo?: boolean;
  /** Por que esta linha está travada (vira o `title` do cadeado). */
  motivoFixo?: string;
}

export default function OrdenarDialog({
  aberto, onFechar, titulo, dica, itens, onSalvar, rotuloSalvar = 'Salvar ordem',
}: {
  aberto: boolean;
  onFechar: () => void;
  titulo: string;
  dica: string;
  itens: ItemOrdenavel[];
  /** Recebe os ids na ordem final. */
  onSalvar: (idsNaOrdem: string[]) => void | Promise<void>;
  rotuloSalvar?: string;
}) {
  const [lista, setLista] = useState<ItemOrdenavel[]>(itens);
  const [arrastado, setArrastado] = useState<string | null>(null);
  const [sobre, setSobre] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);

  // Abrir tira uma FOTO da lista atual. Acompanhar `itens` a cada render
  // desfaria, a cada aviso do Realtime, o remanejo que a pessoa está fazendo.
  useEffect(() => {
    if (!aberto) return;
    setLista(itens);
    setArrastado(null);
    setSobre(null);
    setSalvando(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aberto]);

  const mover = (de: number, para: number) => {
    if (para < 0 || para >= lista.length || lista[de]?.fixo) return;
    setLista((l) => moverItem(l, de, para));
  };

  const soltar = (destinoId: string) => {
    const origemId = arrastado;
    setArrastado(null);
    setSobre(null);
    if (!origemId || origemId === destinoId) return;
    mover(lista.findIndex((i) => i.id === origemId), lista.findIndex((i) => i.id === destinoId));
  };

  const mudou = lista.map((i) => i.id).join('|') !== itens.map((i) => i.id).join('|');

  const salvar = async () => {
    setSalvando(true);
    try {
      await onSalvar(lista.map((i) => i.id));
      onFechar();
    } finally {
      setSalvando(false);
    }
  };

  return (
    <Dialog open={aberto} onOpenChange={(o) => !o && onFechar()}>
      <DialogContent className="glass-strong sm:max-w-lg">
        <DialogHeader>
          <TituloComDica dica={dica}>{titulo}</TituloComDica>
        </DialogHeader>

        <ul className="max-h-[55vh] space-y-1.5 overflow-y-auto py-1">
          {lista.map((item, i) => (
            <li
              key={item.id}
              draggable={!item.fixo}
              onDragStart={() => !item.fixo && setArrastado(item.id)}
              onDragEnd={() => { setArrastado(null); setSobre(null); }}
              onDragOver={(e) => { if (arrastado) { e.preventDefault(); setSobre(item.id); } }}
              onDragLeave={() => setSobre((s) => (s === item.id ? null : s))}
              onDrop={(e) => { e.preventDefault(); soltar(item.id); }}
              className={cn(
                'flex items-center gap-2 rounded-lg border border-border bg-background/60 px-2 py-2 transition-colors',
                !item.fixo && 'cursor-grab active:cursor-grabbing',
                sobre === item.id && arrastado !== item.id && 'ring-2 ring-inset ring-primary',
                arrastado === item.id && 'opacity-40',
                item.fixo && 'bg-muted/40',
              )}
            >
              {/* O número é o que a pessoa veio ver: em que posição isto fica. */}
              <span className="w-6 shrink-0 text-center text-xs font-bold tabular-nums text-muted-foreground">
                {i + 1}
              </span>
              {item.fixo ? (
                <Lock
                  className="h-3.5 w-3.5 shrink-0 text-muted-foreground/60"
                  aria-label={item.motivoFixo ?? 'Item fixo'}
                />
              ) : (
                <GripVertical className="h-4 w-4 shrink-0 text-muted-foreground/50" />
              )}

              <div className="min-w-0 flex-1">
                <p className={cn(
                  'truncate text-sm font-semibold',
                  item.fixo ? 'text-muted-foreground' : 'text-foreground',
                )}>
                  {item.rotulo || <span className="italic text-muted-foreground/60">Sem texto</span>}
                </p>
                {item.detalhe && (
                  <p className="truncate text-[11px] text-muted-foreground">{item.detalhe}</p>
                )}
              </div>

              {/* As setas são a porta do celular — e do teclado. */}
              <div className="flex shrink-0 items-center gap-0.5">
                <button
                  type="button"
                  disabled={item.fixo || i === 0}
                  onClick={() => mover(i, i - 1)}
                  title={item.fixo ? (item.motivoFixo ?? 'Esta linha não pode ser movida') : 'Subir'}
                  aria-label={`Subir ${item.rotulo}`}
                  className="rounded p-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:pointer-events-none disabled:opacity-30"
                >
                  <ChevronUp className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  disabled={item.fixo || i === lista.length - 1}
                  onClick={() => mover(i, i + 1)}
                  title={item.fixo ? (item.motivoFixo ?? 'Esta linha não pode ser movida') : 'Descer'}
                  aria-label={`Descer ${item.rotulo}`}
                  className="rounded p-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:pointer-events-none disabled:opacity-30"
                >
                  <ChevronDown className="h-4 w-4" />
                </button>
              </div>
            </li>
          ))}
          {lista.length === 0 && (
            <li className="px-2 py-6 text-center text-sm text-muted-foreground">Nada para ordenar aqui.</li>
          )}
        </ul>

        <DialogFooter className="flex-row gap-2">
          <Button variant="outline" autoFocus className="flex-1 sm:flex-none" onClick={onFechar}>
            Cancelar
          </Button>
          <Button
            className="flex-1 sm:flex-none"
            disabled={!mudou || salvando}
            onClick={salvar}
          >
            {salvando ? 'Salvando…' : rotuloSalvar}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

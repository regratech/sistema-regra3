import { Beef, Cake, CakeSlice, Candy, Coffee, Cookie, Croissant, Drumstick, Fish, Gift, IceCreamCone, Pizza, Salad, Sandwich, Soup, Wine, type LucideIcon } from 'lucide-react';
import type { IdDoIcone } from '@/encomendas/dominio/icones-das-categorias';
import { cn } from '@/lib/utils';

/** O desenho de cada ícone das categorias (11/11/2026), na mesma ordem de `ICONES_DAS_CATEGORIAS`. */
const DESENHOS: Record<IdDoIcone, LucideIcon> = {
  bolo: Cake,
  'fatia-de-bolo': CakeSlice,
  biscoito: Cookie,
  croissant: Croissant,
  sanduiche: Sandwich,
  salada: Salad,
  sopa: Soup,
  pizza: Pizza,
  carne: Beef,
  frango: Drumstick,
  peixe: Fish,
  sorvete: IceCreamCone,
  doce: Candy,
  cafe: Coffee,
  bebida: Wine,
  presente: Gift,
};

/** O ícone de uma categoria, só decorativo (o nome da categoria vem sempre ao lado). Id desconhecido: nada. */
export function IconeDaCategoria({ id, className }: { id: IdDoIcone | undefined; className?: string }) {
  const Desenho = id ? DESENHOS[id] : undefined;
  if (!Desenho) return null;
  return <Desenho aria-hidden data-testid={`icone-${id}`} strokeWidth={1.75} className={cn('h-4 w-4 shrink-0', className)} />;
}

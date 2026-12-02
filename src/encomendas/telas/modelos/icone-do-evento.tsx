// O desenho de cada ícone dos eventos (componentes/icone-do-evento.tsx da origem); a lista e os nomes ficam no domínio.
import { Baby, Cake, CalendarDays, Coffee, Egg, Flower2, Gift, GraduationCap, Heart, PartyPopper, Rabbit, Snowflake, Star, Sun, TreePine, Wine, type LucideIcon } from 'lucide-react';
import { iconeDoEvento, type IconeDoEvento as IdDoIcone } from '@/encomendas/dominio/eventos-dos-modelos';

const DESENHO_DO_ICONE: Record<IdDoIcone, LucideIcon> = {
  calendario: CalendarDays,
  'arvore-de-natal': TreePine,
  'ovo-de-pascoa': Egg,
  coelho: Rabbit,
  coracao: Heart,
  bolo: Cake,
  presente: Gift,
  estrela: Star,
  flor: Flower2,
  sol: Sun,
  'floco-de-neve': Snowflake,
  festa: PartyPopper,
  cafe: Coffee,
  vinho: Wine,
  bebe: Baby,
  formatura: GraduationCap,
};

/** O ícone de um evento (sem ícone escolhido, o calendário). */
export function IconeDoEvento({ evento, className }: { evento: { icone?: string }; className?: string }) {
  const id = iconeDoEvento(evento);
  const Desenho = DESENHO_DO_ICONE[id];
  return <Desenho className={className} aria-hidden data-icone-do-evento={id} />;
}

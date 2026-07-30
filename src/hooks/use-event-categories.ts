// Categorias/subcategorias de evento vindas do banco (geridas pelo admin na
// aba Gerenciar Eventos). Alimenta também o mapa síncrono de cores/labels
// (getCategoryColor/getCategoryLabel) via setDynamicCategories.
import { useQuery } from '@tanstack/react-query';
import { getEventCategoriesDb } from '@/lib/supabase-store';
import { EVENT_CATEGORIES, setDynamicCategories, type EventCategoryDef } from '@/lib/types';

export function useEventCategories(): Record<string, EventCategoryDef> {
  const { data } = useQuery({
    queryKey: ['event-categories'],
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const { cats, subs } = await getEventCategoriesDb();
      const map: Record<string, EventCategoryDef> = {};
      cats.forEach((c) => {
        map[c.key] = {
          label: c.label,
          shortLabel: c.short_label,
          color: c.color,
          subcategories: subs
            .filter((s) => s.category_key === c.key)
            .sort((a, b) => a.sort_order - b.sort_order)
            .map((s) => s.name),
        };
      });
      setDynamicCategories(map);
      return map;
    },
  });
  return data ?? (EVENT_CATEGORIES as Record<string, EventCategoryDef>);
}

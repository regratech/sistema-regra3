// Categorias/subcategorias de evento vindas do banco (geridas pelo admin na
// aba Gerenciar Eventos). Alimenta também o mapa síncrono de cores/labels
// (getCategoryColor/getCategoryLabel) via setDynamicCategories.
//
// UMA CHAVE DE CACHE SÓ. Antes existiam duas — `['event-categories']` aqui e
// `['event-categories-admin']` dentro da tela de gerenciar — chamando a MESMA
// função. Como `getEventCategoriesDb` já faz duas requisições (categorias +
// subcategorias), eram QUATRO idas ao servidor para trazer 11 linhas, e as
// duas cópias ainda podiam divergir na tela. Agora quem quer o dado cru e quem
// quer o mapa pronto assinam a mesma consulta: o React Query dedupe e faz uma
// requisição só.
import { useQuery } from '@tanstack/react-query';
import { getEventCategoriesDb } from '@/lib/supabase-store';
import { EVENT_CATEGORIES, setDynamicCategories, type EventCategoryDef } from '@/lib/types';

/** As linhas cruas do banco: quem cria, renomeia ou apaga categoria precisa do `id`. */
export function useEventCategoriesDb() {
  return useQuery({
    queryKey: ['event-categories'],
    staleTime: 5 * 60_000,
    queryFn: getEventCategoriesDb,
  });
}

export function useEventCategories(): Record<string, EventCategoryDef> {
  // Mesma chave do hook acima: uma requisição, dois consumidores.
  const { data } = useQuery({
    queryKey: ['event-categories'],
    staleTime: 5 * 60_000,
    queryFn: getEventCategoriesDb,
    select: ({ cats, subs }) => {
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
      // O mapa síncrono (getCategoryColor/getCategoryLabel) acompanha.
      setDynamicCategories(map);
      return map;
    },
  });
  return data ?? (EVENT_CATEGORIES as Record<string, EventCategoryDef>);
}

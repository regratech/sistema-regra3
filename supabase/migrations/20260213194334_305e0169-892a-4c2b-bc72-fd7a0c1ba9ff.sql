-- Fix existing events that weren't propagated: set all seed events to 'comemorativas' / 'Principais'
UPDATE public.events
SET event_category = 'comemorativas', event_subcategory = 'Principais', updated_at = now()
WHERE event_category IS NULL
  AND name IN ('Páscoa', 'Dia do Fico', 'Dia das Mães', 'Festa Junina', 'Dia dos Pais', 'Dia do Cliente / Semana do Consumidor / Mês do Consumidor', 'Black Friday', 'Natal');

-- Also set subcategory for admin events that have category but no subcategory
UPDATE public.events
SET event_subcategory = 'Principais', updated_at = now()
WHERE event_category = 'comemorativas' AND event_subcategory IS NULL;
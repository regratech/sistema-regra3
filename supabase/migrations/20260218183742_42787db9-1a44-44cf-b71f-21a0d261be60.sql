-- One-time fix: sync all event categories to match admin values
UPDATE public.events
SET event_category = 'comemorativas',
    event_subcategory = 'Principais',
    updated_at = now()
WHERE event_category IS DISTINCT FROM 'comemorativas'
   OR event_subcategory IS DISTINCT FROM 'Principais';

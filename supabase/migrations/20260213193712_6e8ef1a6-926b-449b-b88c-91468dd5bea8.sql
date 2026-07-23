
CREATE OR REPLACE FUNCTION public.propagate_category(
  _event_date date,
  _event_name text,
  _category text,
  _subcategory text
)
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  UPDATE public.events
  SET event_category = _category,
      event_subcategory = _subcategory,
      updated_at = now()
  WHERE event_date = _event_date
    AND name = _event_name;
$$;

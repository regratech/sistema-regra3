
CREATE OR REPLACE FUNCTION public.propagate_suggestion(
  _event_name text,
  _event_date date,
  _suggestion text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE public.events
  SET suggestion = _suggestion, updated_at = now()
  WHERE name = _event_name AND event_date = _event_date;
END;
$$;

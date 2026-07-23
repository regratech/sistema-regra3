
CREATE OR REPLACE FUNCTION public.propagate_event_date(_event_name text, _old_date date, _new_date date)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin') THEN
    RAISE EXCEPTION 'Only admins can propagate changes';
  END IF;
  UPDATE public.events
  SET event_date = _new_date, updated_at = now()
  WHERE name = _event_name AND event_date = _old_date;

  -- Recalculate delivery_date for all actions linked to affected events
  UPDATE public.actions a
  SET delivery_date = _new_date - a.days_to_delivery,
      updated_at = now()
  FROM public.events e
  WHERE a.event_id = e.id
    AND e.name = _event_name
    AND e.event_date = _new_date
    AND a.days_to_delivery IS NOT NULL;
END;
$function$;

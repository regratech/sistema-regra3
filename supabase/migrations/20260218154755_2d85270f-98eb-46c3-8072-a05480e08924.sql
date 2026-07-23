
-- Propagate sales_potential
CREATE OR REPLACE FUNCTION public.propagate_sales_potential(
  _event_name text,
  _event_date date,
  _sales_potential text
)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  UPDATE public.events
  SET sales_potential = _sales_potential, updated_at = now()
  WHERE name = _event_name AND event_date = _event_date;
END;
$$;

-- Propagate has_actions
CREATE OR REPLACE FUNCTION public.propagate_has_actions(
  _event_name text,
  _event_date date,
  _has_actions boolean
)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  UPDATE public.events
  SET has_actions = _has_actions, updated_at = now()
  WHERE name = _event_name AND event_date = _event_date;
END;
$$;

-- Propagate event_date change
CREATE OR REPLACE FUNCTION public.propagate_event_date(
  _event_name text,
  _old_date date,
  _new_date date
)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  UPDATE public.events
  SET event_date = _new_date, updated_at = now()
  WHERE name = _event_name AND event_date = _old_date;
END;
$$;

-- Propagate action field updates (match by category_key + what_to_do across all users' copies)
CREATE OR REPLACE FUNCTION public.propagate_action_update(
  _event_name text,
  _event_date date,
  _category_key text,
  _old_what_to_do text,
  _new_what_to_do text,
  _days_to_delivery integer,
  _delivery_date date
)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  UPDATE public.actions a
  SET what_to_do = _new_what_to_do,
      days_to_delivery = _days_to_delivery,
      delivery_date = _delivery_date,
      updated_at = now()
  FROM public.events e
  WHERE a.event_id = e.id
    AND e.name = _event_name
    AND e.event_date = _event_date
    AND a.category_key = _category_key
    AND a.what_to_do = _old_what_to_do;
END;
$$;

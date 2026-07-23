
-- Fix 1: Add admin role verification to ALL propagation functions

CREATE OR REPLACE FUNCTION public.propagate_event_name(_old_name text, _event_date date, _new_name text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin') THEN
    RAISE EXCEPTION 'Only admins can propagate changes';
  END IF;
  IF length(_old_name) > 500 OR length(_new_name) > 500 THEN
    RAISE EXCEPTION 'Event name too long';
  END IF;
  UPDATE public.events
  SET name = _new_name, updated_at = now()
  WHERE name = _old_name AND event_date = _event_date;
END;
$function$;

CREATE OR REPLACE FUNCTION public.propagate_suggestion(_event_name text, _event_date date, _suggestion text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin') THEN
    RAISE EXCEPTION 'Only admins can propagate changes';
  END IF;
  IF length(_suggestion) > 2000 THEN
    RAISE EXCEPTION 'Suggestion too long';
  END IF;
  UPDATE public.events
  SET suggestion = _suggestion, updated_at = now()
  WHERE name = _event_name AND event_date = _event_date;
END;
$function$;

CREATE OR REPLACE FUNCTION public.propagate_sales_potential(_event_name text, _event_date date, _sales_potential text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin') THEN
    RAISE EXCEPTION 'Only admins can propagate changes';
  END IF;
  IF _sales_potential NOT IN ('Baixo', 'Médio', 'Alto') THEN
    RAISE EXCEPTION 'Invalid sales potential value';
  END IF;
  UPDATE public.events
  SET sales_potential = _sales_potential, updated_at = now()
  WHERE name = _event_name AND event_date = _event_date;
END;
$function$;

CREATE OR REPLACE FUNCTION public.propagate_category(_event_date date, _event_name text, _category text, _subcategory text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin') THEN
    RAISE EXCEPTION 'Only admins can propagate changes';
  END IF;
  IF length(_category) > 200 OR length(_subcategory) > 200 THEN
    RAISE EXCEPTION 'Category value too long';
  END IF;
  UPDATE public.events
  SET event_category = _category,
      event_subcategory = _subcategory,
      updated_at = now()
  WHERE event_date = _event_date AND name = _event_name;
END;
$function$;

CREATE OR REPLACE FUNCTION public.propagate_has_actions(_event_name text, _event_date date, _has_actions boolean)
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
  SET has_actions = _has_actions, updated_at = now()
  WHERE name = _event_name AND event_date = _event_date;
END;
$function$;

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
END;
$function$;

CREATE OR REPLACE FUNCTION public.propagate_new_action(_event_name text, _event_date date, _category_key text, _what_to_do text, _days_to_delivery integer)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _evt RECORD;
  _delivery date;
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin') THEN
    RAISE EXCEPTION 'Only admins can propagate changes';
  END IF;
  IF length(_what_to_do) > 1000 OR length(_category_key) > 200 THEN
    RAISE EXCEPTION 'Input too long';
  END IF;
  FOR _evt IN
    SELECT id, user_id, event_date FROM public.events
    WHERE name = _event_name AND event_date = _event_date
  LOOP
    _delivery := _evt.event_date - _days_to_delivery;
    IF NOT EXISTS (
      SELECT 1 FROM public.actions
      WHERE event_id = _evt.id
        AND category_key = _category_key
        AND what_to_do = _what_to_do
    ) THEN
      INSERT INTO public.actions (event_id, user_id, category_key, what_to_do, days_to_delivery, delivery_date, status)
      VALUES (_evt.id, _evt.user_id, _category_key, _what_to_do, _days_to_delivery, _delivery, 'Pendente');
    END IF;
  END LOOP;
END;
$function$;

CREATE OR REPLACE FUNCTION public.propagate_delete_action_category(_event_name text, _event_date date, _category_key text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin') THEN
    RAISE EXCEPTION 'Only admins can propagate changes';
  END IF;
  DELETE FROM public.actions
  WHERE category_key = _category_key
    AND event_id IN (
      SELECT id FROM public.events
      WHERE name = _event_name AND event_date = _event_date
    );
END;
$function$;

CREATE OR REPLACE FUNCTION public.propagate_action_update(_event_name text, _event_date date, _category_key text, _old_what_to_do text, _new_what_to_do text, _days_to_delivery integer, _delivery_date date)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin') THEN
    RAISE EXCEPTION 'Only admins can propagate changes';
  END IF;
  IF length(_new_what_to_do) > 1000 OR length(_category_key) > 200 THEN
    RAISE EXCEPTION 'Input too long';
  END IF;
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
$function$;

-- Fix 2: Add admin-only write policies to action_categories
CREATE POLICY "Admins can insert categories"
  ON public.action_categories FOR INSERT
  TO authenticated
  WITH CHECK (public.has_role(auth.uid(), 'admin'));

CREATE POLICY "Admins can update categories"
  ON public.action_categories FOR UPDATE
  TO authenticated
  USING (public.has_role(auth.uid(), 'admin'));

CREATE POLICY "Admins can delete categories"
  ON public.action_categories FOR DELETE
  TO authenticated
  USING (public.has_role(auth.uid(), 'admin'));

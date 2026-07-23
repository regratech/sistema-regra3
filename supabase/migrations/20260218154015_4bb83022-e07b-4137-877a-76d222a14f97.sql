
-- 1. Propagate event name change from admin to all users
CREATE OR REPLACE FUNCTION public.propagate_event_name(
  _old_name text,
  _event_date date,
  _new_name text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  UPDATE public.events
  SET name = _new_name, updated_at = now()
  WHERE name = _old_name AND event_date = _event_date;
END;
$$;

-- 2. Propagate new action to all users who have the same event
CREATE OR REPLACE FUNCTION public.propagate_new_action(
  _event_name text,
  _event_date date,
  _category_key text,
  _what_to_do text,
  _days_to_delivery integer
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  _evt RECORD;
  _delivery date;
BEGIN
  FOR _evt IN
    SELECT id, user_id, event_date FROM public.events
    WHERE name = _event_name AND event_date = _event_date
  LOOP
    -- Calculate delivery date
    _delivery := _evt.event_date - _days_to_delivery;
    
    -- Only insert if this user doesn't already have this exact action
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
$$;

-- 3. Propagate deletion of action category to all users
CREATE OR REPLACE FUNCTION public.propagate_delete_action_category(
  _event_name text,
  _event_date date,
  _category_key text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  DELETE FROM public.actions
  WHERE category_key = _category_key
    AND event_id IN (
      SELECT id FROM public.events
      WHERE name = _event_name AND event_date = _event_date
    );
END;
$$;

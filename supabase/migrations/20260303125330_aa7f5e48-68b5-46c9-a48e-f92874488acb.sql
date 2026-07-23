
CREATE OR REPLACE FUNCTION public.propagate_new_event(_event_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  _admin_id uuid;
  _evt RECORD;
  _usr RECORD;
  _new_event_id uuid;
  _act RECORD;
BEGIN
  -- Only admins can propagate
  IF NOT public.has_role(auth.uid(), 'admin') THEN
    RAISE EXCEPTION 'Only admins can propagate events';
  END IF;

  -- Get the source event
  SELECT * INTO _evt FROM public.events WHERE id = _event_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Event not found';
  END IF;

  _admin_id := _evt.user_id;

  -- For each user (except the admin who created it)
  FOR _usr IN
    SELECT user_id FROM public.profiles WHERE user_id <> _admin_id
  LOOP
    -- Insert a copy of the event for this user
    INSERT INTO public.events (
      user_id, event_date, name, sales_potential, suggestion,
      has_actions, hidden, event_category, event_subcategory, is_user_created
    ) VALUES (
      _usr.user_id, _evt.event_date, _evt.name, _evt.sales_potential, _evt.suggestion,
      _evt.has_actions, _evt.hidden, _evt.event_category, _evt.event_subcategory, false
    ) RETURNING id INTO _new_event_id;

    -- Copy all actions from the admin's event
    FOR _act IN
      SELECT * FROM public.actions WHERE event_id = _event_id
    LOOP
      INSERT INTO public.actions (
        event_id, user_id, category_key, what_to_do, days_to_delivery,
        delivery_date, status, hidden, is_user_created, responsible, notes
      ) VALUES (
        _new_event_id, _usr.user_id, _act.category_key, _act.what_to_do,
        _act.days_to_delivery, _act.delivery_date, 'Pendente',
        _act.hidden, false, '', ''
      );
    END LOOP;
  END LOOP;
END;
$$;

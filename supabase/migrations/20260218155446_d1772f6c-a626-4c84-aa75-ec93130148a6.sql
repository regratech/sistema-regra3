-- Add is_user_created flag to events to track user-duplicated events
ALTER TABLE public.events ADD COLUMN is_user_created boolean NOT NULL DEFAULT false;

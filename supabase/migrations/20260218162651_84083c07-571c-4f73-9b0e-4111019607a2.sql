
-- Tabela solutions
CREATE TABLE public.solutions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL,
  content text NOT NULL DEFAULT '',
  link_url text,
  image_url text,
  video_url text,
  sort_order integer NOT NULL DEFAULT 0,
  created_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.solutions ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Authenticated can view solutions"
  ON public.solutions FOR SELECT
  TO authenticated USING (true);

CREATE POLICY "Admins can insert solutions"
  ON public.solutions FOR INSERT
  TO authenticated
  WITH CHECK (public.has_role(auth.uid(), 'admin'));

CREATE POLICY "Admins can update solutions"
  ON public.solutions FOR UPDATE
  TO authenticated
  USING (public.has_role(auth.uid(), 'admin'));

CREATE POLICY "Admins can delete solutions"
  ON public.solutions FOR DELETE
  TO authenticated
  USING (public.has_role(auth.uid(), 'admin'));

-- Trigger para updated_at
CREATE TRIGGER update_solutions_updated_at
  BEFORE UPDATE ON public.solutions
  FOR EACH ROW
  EXECUTE FUNCTION public.update_updated_at_column();

-- Storage bucket para imagens
INSERT INTO storage.buckets (id, name, public)
VALUES ('solutions-media', 'solutions-media', true);

CREATE POLICY "Authenticated can view solution media"
  ON storage.objects FOR SELECT
  TO authenticated
  USING (bucket_id = 'solutions-media');

CREATE POLICY "Admins can upload solution media"
  ON storage.objects FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'solutions-media'
    AND public.has_role(auth.uid(), 'admin')
  );

CREATE POLICY "Admins can delete solution media"
  ON storage.objects FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'solutions-media'
    AND public.has_role(auth.uid(), 'admin')
  );

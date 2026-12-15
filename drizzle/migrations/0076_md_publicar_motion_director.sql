-- lovable-cron-fallback-reviewed: owner explicitly requested a 10-minute reconciliation of scheduled Motion Director posts; the job is a no-op SQL check unless a post is past its publish time and unconfirmed
CREATE UNIQUE INDEX IF NOT EXISTS posts_motion_director_ativo
  ON public.posts (workflow_id)
  WHERE source = 'motion_director' AND status IN ('publishing', 'scheduled', 'published');

CREATE UNIQUE INDEX IF NOT EXISTS posts_drafts_motion_director_unico
  ON public.posts_drafts ((origem ->> 'video_id'), (origem ->> 'versao'))
  WHERE (origem ->> 'tipo') = 'motion_director';

-- Private key and address of the reconciliation wake-up. Service role only: RLS on, no policies.
CREATE TABLE IF NOT EXISTS public.md_worker_config (
  id boolean PRIMARY KEY DEFAULT true CHECK (id),
  token text NOT NULL,
  url text NOT NULL,
  ativo boolean NOT NULL DEFAULT false
);
REVOKE ALL ON public.md_worker_config FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.md_worker_config TO service_role;
ALTER TABLE public.md_worker_config ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.md_reconciliar_acordar()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE c public.md_worker_config;
BEGIN
  SELECT * INTO c FROM md_worker_config WHERE id AND ativo;
  IF NOT FOUND THEN RETURN; END IF;
  -- Skip the HTTP call when no Motion Director publication is due for confirmation.
  IF NOT EXISTS (
    SELECT 1 FROM posts
    WHERE source = 'motion_director' AND status IN ('publishing', 'scheduled') AND scheduled_date <= now()
  ) THEN RETURN; END IF;
  PERFORM net.http_post(
    url := c.url,
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-md-worker', c.token),
    body := '{"op":"reconciliar"}'::jsonb,
    timeout_milliseconds := 60000
  );
END $$;
REVOKE ALL ON FUNCTION public.md_reconciliar_acordar() FROM PUBLIC, anon, authenticated;

SELECT cron.schedule('md-reconciliar', '3-59/10 * * * *', 'SELECT public.md_reconciliar_acordar()');
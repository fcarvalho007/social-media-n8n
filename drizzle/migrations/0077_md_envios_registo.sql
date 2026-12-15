CREATE TABLE IF NOT EXISTS public.md_envios (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  workflow_id text NOT NULL,
  estado text NOT NULL DEFAULT 'ativo' CHECK (estado IN ('ativo', 'falhado', 'cancelado')),
  criado_em timestamptz NOT NULL DEFAULT now(),
  fechado_em timestamptz
);
REVOKE ALL ON public.md_envios FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.md_envios TO service_role;
ALTER TABLE public.md_envios ENABLE ROW LEVEL SECURITY;
CREATE UNIQUE INDEX IF NOT EXISTS md_envios_ativo_unico ON public.md_envios (workflow_id) WHERE estado = 'ativo';
CREATE INDEX IF NOT EXISTS md_envios_dono_dia ON public.md_envios (user_id, criado_em);

-- Atomic reservation: one send per video+version while active, and a daily cap that cancellations never refund.
CREATE OR REPLACE FUNCTION public.md_envio_reservar(_user uuid, _workflow text, _desde timestamptz, _limite integer)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('md_envios:' || _user::text));
  IF EXISTS (SELECT 1 FROM md_envios WHERE workflow_id = _workflow AND estado = 'ativo') THEN RETURN 'repetido'; END IF;
  IF (SELECT count(*) FROM md_envios WHERE user_id = _user AND criado_em >= _desde) >= _limite THEN RETURN 'limite'; END IF;
  INSERT INTO md_envios (user_id, workflow_id) VALUES (_user, _workflow);
  RETURN 'ok';
END $$;
REVOKE ALL ON FUNCTION public.md_envio_reservar(uuid, text, timestamptz, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.md_envio_reservar(uuid, text, timestamptz, integer) TO service_role;
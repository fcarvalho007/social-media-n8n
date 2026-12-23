SET LOCAL lock_timeout = '5s';

-- 1. Make both guard functions pass-through, so any trigger that cannot be dropped becomes inert.
CREATE OR REPLACE FUNCTION hub_corte.recusar_escrita()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'pg_catalog'
AS $passagem$
BEGIN
  IF TG_LEVEL = 'STATEMENT' THEN
    RETURN NULL;
  END IF;
  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END
$passagem$;

CREATE OR REPLACE FUNCTION hub_corte.proteger_ficheiros()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'pg_catalog'
AS $passagem$
BEGIN
  IF TG_LEVEL = 'STATEMENT' THEN
    RETURN NULL;
  END IF;
  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END
$passagem$;

-- 2. Drop the guard triggers on public tables (owned by postgres).
DO $levantar_public$
DECLARE
  alvo record;
BEGIN
  FOR alvo IN
    SELECT c.relname, t.tgname
    FROM pg_catalog.pg_trigger t
    JOIN pg_catalog.pg_class c ON c.oid = t.tgrelid
    JOIN pg_catalog.pg_proc p ON p.oid = t.tgfoid
    JOIN pg_catalog.pg_namespace pn ON pn.oid = p.pronamespace
    JOIN pg_catalog.pg_namespace cn ON cn.oid = c.relnamespace
    WHERE NOT t.tgisinternal AND pn.nspname = 'hub_corte' AND cn.nspname = 'public'
    ORDER BY c.relname, t.tgname
  LOOP
    EXECUTE format('DROP TRIGGER %I ON public.%I', alvo.tgname, alvo.relname);
  END LOOP;
END
$levantar_public$;

-- 3. Try to drop the guard triggers on auth/storage tables; tolerate only missing ownership.
DO $levantar_geridos$
DECLARE
  alvo record;
BEGIN
  FOR alvo IN
    SELECT cn.nspname, c.relname, t.tgname
    FROM pg_catalog.pg_trigger t
    JOIN pg_catalog.pg_class c ON c.oid = t.tgrelid
    JOIN pg_catalog.pg_proc p ON p.oid = t.tgfoid
    JOIN pg_catalog.pg_namespace pn ON pn.oid = p.pronamespace
    JOIN pg_catalog.pg_namespace cn ON cn.oid = c.relnamespace
    WHERE NOT t.tgisinternal AND pn.nspname = 'hub_corte' AND cn.nspname IN ('auth', 'storage')
    ORDER BY cn.nspname, c.relname, t.tgname
  LOOP
    BEGIN
      EXECUTE format('DROP TRIGGER %I ON %I.%I', alvo.tgname, alvo.nspname, alvo.relname);
    EXCEPTION WHEN insufficient_privilege THEN
      RAISE NOTICE 'hub_corte: trigger % on %.% left in place (inert)', alvo.tgname, alvo.nspname, alvo.relname;
    END;
  END LOOP;
END
$levantar_geridos$;
SET LOCAL lock_timeout = '5s';
LOCK TABLE
    public.nl_audit_log,
    public.nl_brief_edicoes,
    public.nl_brief_eventos,
    public.nl_brief_versoes,
    public.nl_briefs,
    public.nl_configuracoes,
    public.nl_conteudos_derivados,
    public.nl_conteudos_jobs,
    public.nl_conteudos_versoes,
    public.nl_cronicas,
    public.nl_curadoria_config,
    public.nl_curadoria_ferramentas_config,
    public.nl_curadoria_fila,
    public.nl_curadoria_ocultas_edicao,
    public.nl_definicoes_ia,
    public.nl_edicoes,
    public.nl_egoi_campanhas,
    public.nl_egoi_listas,
    public.nl_egoi_tokens_falhas,
    public.nl_egoi_tokens_sync,
    public.nl_emails_recebidos,
    public.nl_episodios_podcast,
    public.nl_ferramentas_excluidas,
    public.nl_ferramentas_semana,
    public.nl_ferramentas_sugeridas,
    public.nl_fontes_curadoria,
    public.nl_ia_uso,
    public.nl_import_runs,
    public.nl_noticias,
    public.nl_prioridades_editoriais,
    public.nl_revista_edicao,
    public.nl_revista_itens,
    public.nl_secoes_edicao,
    public.nl_subscricao_eventos,
    public.nl_user_mapping,
    public.nl_worker_estado
IN SHARE ROW EXCLUSIVE MODE;

CREATE FUNCTION public.hub_newsletter_corte_20261218()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog
AS $pausa$
DECLARE
    permitido boolean := false;
BEGIN
    IF TG_TABLE_NAME = 'nl_worker_estado' AND TG_LEVEL = 'ROW' AND permitido IS NOT TRUE THEN
        CASE TG_OP
            WHEN 'INSERT' THEN permitido := NEW.nome = 'motor';
            WHEN 'UPDATE' THEN permitido := OLD.nome = 'motor' AND NEW.nome = 'motor';
            WHEN 'DELETE' THEN permitido := OLD.nome = 'motor';
        END CASE;
    END IF;

    IF permitido IS NOT TRUE THEN
        RAISE EXCEPTION 'hub_newsletter_corte_20261218: escrita temporariamente suspensa em %', TG_TABLE_NAME
            USING ERRCODE = '55000';
    END IF;

    IF TG_LEVEL = 'STATEMENT' THEN
        RETURN NULL;
    END IF;
    IF TG_OP = 'DELETE' THEN
        RETURN OLD;
    END IF;
    RETURN NEW;
END;
$pausa$;

REVOKE ALL ON FUNCTION public.hub_newsletter_corte_20261218() FROM PUBLIC;

DO $instalar$
DECLARE
    campo text;
    tabelas constant text[] := ARRAY[
    'nl_audit_log',
    'nl_brief_edicoes',
    'nl_brief_eventos',
    'nl_brief_versoes',
    'nl_briefs',
    'nl_configuracoes',
    'nl_conteudos_derivados',
    'nl_conteudos_jobs',
    'nl_conteudos_versoes',
    'nl_cronicas',
    'nl_curadoria_config',
    'nl_curadoria_ferramentas_config',
    'nl_curadoria_fila',
    'nl_curadoria_ocultas_edicao',
    'nl_definicoes_ia',
    'nl_edicoes',
    'nl_egoi_campanhas',
    'nl_egoi_listas',
    'nl_egoi_tokens_falhas',
    'nl_egoi_tokens_sync',
    'nl_emails_recebidos',
    'nl_episodios_podcast',
    'nl_ferramentas_excluidas',
    'nl_ferramentas_semana',
    'nl_ferramentas_sugeridas',
    'nl_fontes_curadoria',
    'nl_ia_uso',
    'nl_import_runs',
    'nl_noticias',
    'nl_prioridades_editoriais',
    'nl_revista_edicao',
    'nl_revista_itens',
    'nl_secoes_edicao',
    'nl_subscricao_eventos',
    'nl_user_mapping',
    'nl_worker_estado'
    ];
BEGIN
    FOREACH campo IN ARRAY tabelas LOOP
        IF campo = 'nl_worker_estado' THEN
            EXECUTE format('CREATE TRIGGER hub_newsletter_corte_20261218 BEFORE INSERT OR UPDATE OR DELETE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.hub_newsletter_corte_20261218()', campo);
            EXECUTE format('CREATE TRIGGER hub_newsletter_corte_20261218_truncate BEFORE TRUNCATE ON public.%I FOR EACH STATEMENT EXECUTE FUNCTION public.hub_newsletter_corte_20261218()', campo);
            EXECUTE format('ALTER TABLE public.%I ENABLE ALWAYS TRIGGER hub_newsletter_corte_20261218_truncate', campo);
        ELSE
            EXECUTE format('CREATE TRIGGER hub_newsletter_corte_20261218 BEFORE INSERT OR UPDATE OR DELETE OR TRUNCATE ON public.%I FOR EACH STATEMENT EXECUTE FUNCTION public.hub_newsletter_corte_20261218()', campo);
        END IF;
        EXECUTE format('ALTER TABLE public.%I ENABLE ALWAYS TRIGGER hub_newsletter_corte_20261218', campo);
    END LOOP;
END;
$instalar$;
DO $pausar_relogio$
DECLARE alvo bigint;
BEGIN
 SELECT jobid INTO STRICT alvo FROM cron.job WHERE jobname='nl-worker-conteudos-horario' AND active;
 PERFORM cron.alter_job(alvo, active := false);
END;
$pausar_relogio$;
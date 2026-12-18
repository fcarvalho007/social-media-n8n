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

DO $repor$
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
        EXECUTE format('DROP TRIGGER hub_newsletter_corte_20261218 ON public.%I', campo);
    END LOOP;
END;
$repor$;
DROP TRIGGER hub_newsletter_corte_20261218_truncate ON public.nl_worker_estado;
DROP FUNCTION public.hub_newsletter_corte_20261218();
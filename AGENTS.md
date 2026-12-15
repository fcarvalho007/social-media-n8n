- The newsletter engine is vendored in shared edge code; rendering and secrets stay server-side.
- Origin source under migration-reference/ stays as inert .txt files; prevents build/migration tooling from picking it up.
- Login is email-only for two existing accounts via entrar-email (owner decision); allowlist, rate limit and auth_entradas log stay server-side; never creates accounts.
- Newsletter screens and shared engine are generator-owned (edit inert source, not outputs); restricted rich HTML uses the shared sanitizer so editor, email and web stay identical.
- Derived newsletter content lives in nl_conteudos_* behind nl-conteudos; jobs use edition+type+source hash and only advance after real-list E-goi "sent". Confirmation prepares a free editable Story + highlights carousel, preserving existing drafts; AI alternatives require explicit consent. Acceptance/internal tests never trigger real dissemination.
- Studio "Para quem?" and brand ownership are stored in estudio_preferencias / estudio_identidades (backend), never only in localStorage.
- Newsletter/Estudio baseline DDL lives in supabase/schema/nl_baseline.sql (exported from the live catalog by scripts/exportar-esquema-nl.sql); clean checkouts apply social migrations, then the baseline, then drizzle/migrations, because the original nl_ migrations were lost.
- E-goi campaign state is rascunho -> aceite -> enviada; only "sent" reported by E-goi counts as delivered, and editions close/carousel jobs start only after reconciliation.
- "/" is the Estudio; the social dashboard lives at /redes-sociais.
- Public newsletter reads go only through the nl-publico edge function (archive lists sent editions only; an edition whose web destination is published also opens by direct link, marked noindex; token-signed subscription actions); webhooks/cron go through nl-hooks with their own auth; keeps nl-api staff-only.
- Brief readiness blocks sending unless the sender explicitly confirms «Enviar mesmo assim»; then only Brief areas stop blocking, unready Destaques link to the source, only ready Briefs publish, and the override is audited (background sends carry it as a one-shot nl_configuracoes flag). Other hard blocks never yield.
- Public Brief reads require explicit published state, complete editorial content and a public web edition; email delivery controls indexing, not direct-link access. Selective Brief publication uses the existing engine with explicit IDs, preserving historical snapshots and avoiding send side effects.
- Brief role synchronization follows successful editorial saves; editable-edition reconciliation demotes stale highlight associations without deleting content, and full slots return an editorial result rather than an internal error, preventing invisible slot occupation.
- scripts/verificar-grafo-edge.py (run by the generator) walks every edge entrypoint including literal dynamic imports and runs deno check on nl-* functions; tsc/Vite alone miss Deno-only and lazily-loaded failures.
- Send evidence on nl_edicoes (estado enviada, enviada_em, snapshot_envio, fecho_pendente_em) and nl_egoi_campanhas rows are writable only by the service role (trigger + RLS); client sessions can edit content only.
- Social publications, drafts, article drafts and analytics are owner-private after migration 0065. A global team role never bypasses ownership/project RLS. Historic unassigned rows stay unassigned. Reference caches and shared visual identities retain their separate team policies. Server jobs use the service role.
- Updating an existing social draft never rewrites user_id or project_id; project_id is set only on insert from the persisted Studio choice, preserving authorship.
- Social draft lists and Studio counts use the same owner/project RLS (cache keyed by user + project; old drafts without project only under "todos", never auto-assigned).
- DocumentoGrafico v1 stays separate from legacy flows; slide order follows logical ids across narrative and both variants.
- Content engine (mc_*): clients only SELECT; writes via owner+editor RPCs; versions append-only; leases/AI service-role.
- Chunk-load recovery retries each missing asset only once, preventing loops.
- Runtime text AI goes only through DeepSeek direct (_shared/deepseek-direto.ts, thinking disabled); the Lovable AI Gateway is banned at runtime (owner decision), enforced by src/test/lote1-ia.test.ts.
- Framework proposals are hidden child jobs merged only on explicit accept; initial AI creation reserves an Editorial/PAS pair and requires one persisted choice before Composition.
- Carousel visual direction and per-page role/image composition live in the versioned document; the editor previews drafts on an in-memory copy, so preview = editor = export. mc_sistemas_visuais/mc_composicao_paginas are deprecated, read once for legacy migration.
- Brands are rows in projects (owner-scoped RLS) with optional logo_url in the owner public covers folder; logos are never auto-placed on slides.
- AI costs use custos_registos(); every row has custo_origem and unknown costs never enter totals.
- Animated media uses a still+MP4 pair; GIPHY shares it. Paid/redesign AI images are tracked, never auto-applied; redesign returns two text-free images under editable copy.
- Visual system keeps direction, typography (sistema.tipografia) and palette as independent choices; absent tipografia falls back to the style's legacy pair so old documents render unchanged.
- Subdirectories (e.g. supabase/functions/) have their own AGENTS.md; read it before changing files there.
- Hub production may enable its public endpoint only after both native functions deploy successfully; never use local-mode aliases or edit the managed .env.
- Owner instruction, 2026-10-19: develop and test locally on a separate branch until explicitly asked to integrate again. Do not push to the Lovable-synchronised branch, deploy, publish or spend Lovable development credits. Keep the pending integration and validation list current; dependency questions may be investigated when necessary.

- Social external writes use durable social_publicacoes reservations before the provider call; do not expire uncertain attempts, fall back to another transport, or bypass 409 with invisible characters. Getlate owns its schedules; send-scheduled-posts is retired (410). incoming requires the existing N8N server secret plus explicit ownership; callback only records authenticated rejections.

- Newsletter delivery provider is chosen per list (nl_egoi_listas.fornecedor) and routed through newsletter-engine/fornecedor-envio.server; Brevo goes only via the connector gateway server-side and only "sent" counts as delivered, keeping one send pipeline for both services.

- Calendar display state is derived by src/lib/calendario/estadoPublicacao.ts; stored dates never override terminal states or prove pending submissions were scheduled.

- Motion Director sends go only through md-publicar (script secret, owner from a server secret): the posts row, unique while publishing/scheduled/published, is the durable reservation written before the single multi-network Zernio call; an unanswered call is reconciled by externalId and never resent. sync-getlate-posts skips these posts and the calendar cancels them through md-cancelar, never by deleting or moving the row locally.
- Getlate/Zernio account ids live only in supabase/functions/_shared/getlate-contas.ts; one place to update when an account is reconnected.

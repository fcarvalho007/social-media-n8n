CREATE OR REPLACE FUNCTION public.social_publicacao_reservar(_user uuid, _post uuid, _destino text, _fase text, _fingerprint text)
 RETURNS TABLE(reservada boolean, id uuid, token uuid, estado text, resultado jsonb, http_status integer)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE r public.social_publicacoes; p public.posts;
BEGIN
  IF _fase NOT IN ('publicar','aprovar') OR length(_destino) NOT BETWEEN 1 AND 100 OR _fingerprint !~ '^[a-f0-9]{64}$' THEN
    RAISE EXCEPTION 'Pedido inválido' USING ERRCODE='22023';
  END IF;
  IF NOT EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=_user AND role::text IN ('admin','editor')) THEN
    RAISE EXCEPTION 'Sem permissão editorial' USING ERRCODE='42501';
  END IF;
  SELECT * INTO p FROM public.posts WHERE posts.id=_post AND user_id=_user;
  IF NOT FOUND THEN RAISE EXCEPTION 'Publicação inacessível' USING ERRCODE='42501'; END IF;
  IF p.project_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.projects pr WHERE pr.id=p.project_id AND pr.owner_id=_user) THEN
    RAISE EXCEPTION 'Projeto inacessível' USING ERRCODE='42501';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(_user::text||':'||_destino||':'||_fase,0));
  IF _fase='publicar' AND (
    coalesce(p.external_post_ids->>split_part(_destino,':',1),'')<>'' OR
    EXISTS(SELECT 1 FROM public.publication_attempts a WHERE a.post_id=_post AND a.platform=split_part(_destino,':',1) AND a.status='success')
  ) THEN
    RETURN QUERY SELECT false,NULL::uuid,NULL::uuid,'aceite'::text,NULL::jsonb,409; RETURN;
  END IF;
  -- Only rows that are not explicit provider refusals block a new attempt.
  SELECT * INTO r FROM public.social_publicacoes s
   WHERE s.user_id=_user AND s.destino=_destino AND s.fase=_fase AND s.estado<>'recusado'
     AND (s.post_id=_post OR (s.fingerprint=_fingerprint AND s.criado_em>now()-interval '24 hours'))
   ORDER BY s.criado_em LIMIT 1;
  IF FOUND THEN
    RETURN QUERY SELECT false,r.id,r.token,r.estado,r.resultado,r.http_status; RETURN;
  END IF;
  -- Reuse this post's refused row (unique per user+post+destino+fase) with a fresh token.
  UPDATE public.social_publicacoes s SET estado='em_curso', token=gen_random_uuid(), fingerprint=_fingerprint,
         resultado=NULL, http_status=NULL, atualizado_em=now()
   WHERE s.user_id=_user AND s.post_id=_post AND s.destino=_destino AND s.fase=_fase AND s.estado='recusado'
   RETURNING * INTO r;
  IF NOT FOUND THEN
    INSERT INTO public.social_publicacoes(user_id,post_id,destino,fase,fingerprint)
      VALUES(_user,_post,_destino,_fase,_fingerprint) RETURNING * INTO r;
  END IF;
  RETURN QUERY SELECT true,r.id,r.token,r.estado,r.resultado,r.http_status;
END $function$;
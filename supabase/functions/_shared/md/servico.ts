// Motion Director → Hub: operations. Storage/database and Zernio are injected so the rules can be tested.
// The posts row (unique while publishing/scheduled/published) is the durable reservation: it is written
// before the provider call and an unanswered call is never resent, only reconciled against Zernio.
import {
  BUCKET, corpoZernio, emLisboa, Enviar, ErroMd, type EstadoMapeado, exigirCaminho, extensao, FONTE, formatos,
  horaDeSaida, idExterno, inicioDoDiaLisboa, juntarLinks, lerInstante, LIMITE_DIA, mapearEstado, mensagemZod,
  opcoesRede, type PedidoEnviar, type PedidoReferencia, type PedidoUpload, PedirUpload, problemaFicheiro, Referencia,
} from "./nucleo.ts";

export interface PostMd {
  id: string;
  user_id: string;
  workflow_id: string;
  status: string;
  scheduled_date: string | null;
  created_at: string;
  selected_networks: string[] | null;
  external_post_ids: Record<string, unknown> | null;
}

export interface Armazem {
  assinarUpload(caminho: string): Promise<string>;
  urlPublico(caminho: string): string;
  ficheiro(caminho: string): Promise<{ bytes: number; tipo: string } | null>;
  postAtivo(workflow: string): Promise<PostMd | null>;
  postUltimo(workflow: string): Promise<PostMd | null>;
  postPorId(id: string): Promise<PostMd | null>;
  /** Permanent send ledger: survives calendar deletions, so duplicates and the daily cap never depend on posts rows. */
  envioAtivo(workflow: string): Promise<boolean>;
  reservarEnvio(workflow: string, desdeIso: string, limite: number): Promise<"ok" | "repetido" | "limite">;
  fecharEnvio(workflow: string, estado: "falhado" | "cancelado"): Promise<void>;
  /** Returns "repetido" when the unique index refuses the row. */
  inserirPost(linha: Record<string, unknown>): Promise<{ id: string; created_at: string } | "repetido">;
  atualizarPost(id: string, campos: Record<string, unknown>): Promise<void>;
  apagarPost(id: string): Promise<void>;
  postsPorReconciliar(agoraIso: string, limite: number): Promise<PostMd[]>;
  rascunho(videoId: string, versao: string): Promise<{ id: string } | null>;
  inserirRascunho(linha: Record<string, unknown>): Promise<{ id: string } | "repetido">;
  atualizarRascunho(id: string, campos: Record<string, unknown>): Promise<void>;
}

// deno-lint-ignore no-explicit-any
export type RespostaZernio = { status: number | null; dados: any };
export type Zernio = (metodo: "GET" | "POST" | "DELETE", caminho: string, corpo?: unknown, cabecalhos?: Record<string, string>) => Promise<RespostaZernio>;

export interface Deps {
  dono: string;
  armazem: Armazem;
  zernio: Zernio;
  contas: Record<string, string>;
  agora: () => Date;
  uuid: () => string;
  link: (caminho: string) => string | null;
}

export type Resultado = { status: number; corpo: Record<string, unknown> };
const ok = (corpo: Record<string, unknown>, status = 200): Resultado => ({ status, corpo: { ok: true, ...corpo } });

const DEFINITIVOS = new Set([400, 401, 403, 404, 422]);
// Explicit answers that also mean nothing was created.
const NADA_CRIADO = new Set([402, 429]);
const ESPERA_INCERTO_MS = 15 * 60_000;

function textoErro(r: RespostaZernio): string {
  const d = r.dados;
  const t = typeof d === "string" ? d : (d?.error ?? d?.message ?? d?.title);
  return typeof t === "string" && t ? t.slice(0, 800) : `O Zernio respondeu ${r.status ?? "sem resposta"}.`;
}

export function criarServico(d: Deps) {
  const { armazem, zernio } = d;

  // deno-lint-ignore no-explicit-any
  function ler<T>(esquema: { safeParse(v: unknown): any }, corpo: unknown): T {
    const r = esquema.safeParse(corpo);
    if (!r.success) throw new ErroMd(422, "pedido_invalido", mensagemZod(r.error));
    return r.data as T;
  }

  async function pedirUpload(corpo: unknown): Promise<Resultado> {
    const p = ler<PedidoUpload>(PedirUpload, corpo);
    const ficheiros = [];
    for (const f of p.ficheiros) {
      const caminho = `${d.dono}/motion-director/${p.video_id}/${p.versao}-${d.uuid()}.${extensao(f.tipo)}`;
      ficheiros.push({ papel: f.papel, caminho, url_upload: await armazem.assinarUpload(caminho), url_publico: armazem.urlPublico(caminho) });
    }
    return ok({ ficheiros });
  }

  async function exigirFicheiro(caminho: string, papel: "video" | "capa"): Promise<void> {
    exigirCaminho(caminho, d.dono, papel);
    const f = await armazem.ficheiro(caminho);
    if (!f) throw new ErroMd(422, "ficheiro_em_falta", `${papel === "video" ? "O vídeo" : "A capa"} não existe no armazenamento. Carrega o ficheiro antes de enviar.`);
    const problema = problemaFicheiro(papel, f.tipo, f.bytes);
    if (problema) throw new ErroMd(422, "ficheiro_invalido", problema);
  }

  function conflito(p: PostMd): ErroMd {
    return new ErroMd(409, "ja_enviado", "Este vídeo e versão já foram enviados. Usa uma versão nova ou cancela o agendamento.", {
      id: p.id, estado: p.status, quando: p.scheduled_date, redes: p.selected_networks ?? [],
    });
  }

  /** Finds the Zernio post created for this row, if any (externalId is not unique: filter by creation time). */
  async function procurarNoZernio(p: PostMd): Promise<{ encontrado: Record<string, unknown> | null; consultado: boolean }> {
    const r = await zernio("GET", `/v1/posts?externalId=${encodeURIComponent(p.workflow_id)}&limit=20`);
    if (r.status !== 200) return { encontrado: null, consultado: false };
    const lista: Record<string, unknown>[] = Array.isArray(r.dados?.posts) ? r.dados.posts : [];
    const desde = new Date(p.created_at).getTime() - 60_000;
    const candidatos = lista
      .filter((x) => x?.externalId === p.workflow_id && new Date(String(x?.createdAt ?? 0)).getTime() >= desde)
      .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
    return { encontrado: candidatos[0] ?? null, consultado: true };
  }

  async function aplicarEstado(p: PostMd, post: Record<string, unknown>): Promise<EstadoMapeado> {
    const m = mapearEstado(post);
    const campos: Record<string, unknown> = {
      external_post_ids: juntarLinks({ ...(p.external_post_ids ?? {}), getlate: post._id }, m.redes),
    };
    if (m.status === "failed") await armazem.fecharEnvio(p.workflow_id, "falhado");
    if (m.status) {
      campos.status = m.status;
      campos.error_log = m.erro;
      if (m.status === "published") campos.published_at = m.publicadoEm ?? d.agora().toISOString();
      if (m.status === "failed") campos.failed_at = d.agora().toISOString();
    }
    await armazem.atualizarPost(p.id, campos);
    p.status = m.status ?? p.status;
    p.external_post_ids = campos.external_post_ids as Record<string, unknown>;
    return m;
  }

  /** Reads Zernio and updates the row. Returns null when Zernio could not be read. */
  async function sincronizar(p: PostMd): Promise<EstadoMapeado | "desaparecido" | "por_confirmar" | "local" | null> {
    const idZernio = typeof p.external_post_ids?.getlate === "string" ? p.external_post_ids.getlate : null;
    if (idZernio) {
      const r = await zernio("GET", `/v1/posts/${encodeURIComponent(idZernio)}`);
      if (r.status === 404) return "desaparecido";
      if (r.status !== 200 || !r.dados?.post) return null;
      return aplicarEstado(p, r.dados.post);
    }
    if (p.status !== "publishing") return "local"; // never reached Zernio: the Hub row is all there is
    const { encontrado, consultado } = await procurarNoZernio(p);
    if (encontrado) return aplicarEstado(p, encontrado);
    if (!consultado) return null;
    // Zernio answered and has no such post: only then, and only after any in-flight request is over, close it.
    if (d.agora().getTime() - new Date(p.created_at).getTime() >= ESPERA_INCERTO_MS) {
      await armazem.atualizarPost(p.id, { status: "failed", failed_at: d.agora().toISOString(), error_log: "O Zernio não confirmou o envio e não tem nenhuma publicação com esta referência. Nada foi publicado." });
      await armazem.fecharEnvio(p.workflow_id, "falhado");
      p.status = "failed";
    }
    return "por_confirmar";
  }

  async function enviar(corpo: unknown): Promise<Resultado> {
    const p = ler<PedidoEnviar>(Enviar, corpo);
    const agora = d.agora();
    await exigirFicheiro(p.video_caminho, "video");
    await exigirFicheiro(p.capa_caminho, "capa");
    const video = armazem.urlPublico(p.video_caminho);
    const capa = armazem.urlPublico(p.capa_caminho);
    const workflow = idExterno(p.video_id, p.versao);
    const media = [{ url: video, type: "video", mediaType: "video", source: FONTE, name: `${p.video_id}-${p.versao}.mp4`, thumbnail_url: capa }];
    const legendaLinkedin = p.legendas_por_rede.linkedin ?? p.legenda;

    if (p.modo === "rascunho") {
      const quando = p.quando ? lerInstante(p.quando) : null;
      if (p.so_validar) return ok({ validado: true, modo: "rascunho" });
      const fmts = formatos(p.redes);
      const local = quando ? emLisboa(quando) : null;
      const comuns = {
        platform: fmts[0], format: fmts[0], formats: fmts, caption: p.legenda,
        media_urls: [video], media_items: media,
        network_captions: Object.fromEntries(p.redes.map((r) => [r, p.legendas_por_rede[r] ?? p.legenda])),
        use_separate_captions: Object.keys(p.legendas_por_rede).length > 0,
        network_options: opcoesRede(p), publish_immediately: false, status: "draft",
        scheduled_date: local?.data ?? null, scheduled_time: local?.hora ?? null,
        origem: { tipo: FONTE, video_id: p.video_id, versao: p.versao, titulo: p.titulo, capa_url: capa, feito_com_ia: p.feito_com_ia },
      };
      let existente = await armazem.rascunho(p.video_id, p.versao);
      if (!existente) {
        const novo = await armazem.inserirRascunho({ ...comuns, user_id: d.dono });
        if (novo !== "repetido") return ok({ id: novo.id, estado: "rascunho", quando: quando?.toISOString() ?? null, redes: p.redes, url_hub: d.link("/drafts") });
        existente = await armazem.rascunho(p.video_id, p.versao);
        if (!existente) throw new ErroMd(503, "rascunho_por_gravar", "Não foi possível gravar o rascunho. Tenta outra vez.");
      }
      // Never rewrites user_id or project_id of an existing draft.
      await armazem.atualizarRascunho(existente.id, { ...comuns, updated_at: agora.toISOString() });
      return ok({ id: existente.id, estado: "rascunho", atualizado: true, quando: quando?.toISOString() ?? null, redes: p.redes, url_hub: d.link("/drafts") });
    }

    const saida = horaDeSaida(p.modo, p.quando, agora);
    const pedido = corpoZernio(p, { video, capa, contas: d.contas, saida });
    const JA = "Este vídeo e versão já foram enviados. Usa uma versão nova ou cancela o agendamento.";
    const ativo = await armazem.postAtivo(workflow);
    if (ativo) throw conflito(ativo);
    if (await armazem.envioAtivo(workflow)) throw new ErroMd(409, "ja_enviado", JA);

    if (p.so_validar) {
      const r = await zernio("POST", "/v1/tools/validate/post", pedido);
      if (r.status !== 200) throw new ErroMd(502, "validacao_indisponivel", `Não foi possível validar no Zernio: ${textoErro(r)}`);
      return ok({ validado: r.dados?.valid !== false, quando: saida.toISOString(), redes: p.redes, resultado: r.dados });
    }

    const reserva = await armazem.reservarEnvio(workflow, inicioDoDiaLisboa(agora).toISOString(), LIMITE_DIA);
    if (reserva === "limite") throw new ErroMd(429, "limite_diario", `Limite de ${LIMITE_DIA} envios por dia atingido. Tenta amanhã.`);
    if (reserva === "repetido") throw new ErroMd(409, "ja_enviado", JA);

    // Nothing has left the Hub yet: if the row cannot be written, release the reservation.
    const linha = await armazem.inserirPost({
      user_id: d.dono, post_type: "video", origin_mode: "manual", source: FONTE, workflow_id: workflow,
      tema: p.titulo, caption: p.legenda, linkedin_body: legendaLinkedin, selected_networks: p.redes,
      template_a_images: [video], template_b_images: [], cover_image_url: capa, media_items: media,
      network_options: opcoesRede(p), schedule_asap: p.modo === "agora", scheduled_date: saida.toISOString(),
      status: "publishing",
      publish_metadata: { origem: FONTE, video_id: p.video_id, versao: p.versao, modo: p.modo, feito_com_ia: p.feito_com_ia, legendas_por_rede: p.legendas_por_rede, youtube_titulo: p.youtube_titulo ?? null },
    });
    if (linha === "repetido") {
      await armazem.fecharEnvio(workflow, "falhado");
      const outro = await armazem.postAtivo(workflow);
      throw outro ? conflito(outro) : new ErroMd(409, "ja_enviado", "Este vídeo e versão já foram enviados.");
    }
    const post: PostMd = { id: linha.id, user_id: d.dono, workflow_id: workflow, status: "publishing", scheduled_date: saida.toISOString(), created_at: linha.created_at, selected_networks: p.redes, external_post_ids: {} };
    const resposta = { id: post.id, quando: saida.toISOString(), redes: p.redes, url_hub: d.link("/calendar") };

    const r = await zernio("POST", "/v1/posts", pedido, { "Idempotency-Key": post.id });
    const idZernio = r.dados?.post?._id;
    if (r.status !== null && r.status >= 200 && r.status < 300 && typeof idZernio === "string") {
      await armazem.atualizarPost(post.id, { status: "scheduled", external_post_ids: { getlate: idZernio } });
      return ok({ ...resposta, estado: "scheduled", avisos: Array.isArray(r.dados?.warnings) ? r.dados.warnings : [] });
    }
    const falhar = async (): Promise<never> => {
      const erro = textoErro(r);
      await armazem.atualizarPost(post.id, { status: "failed", failed_at: d.agora().toISOString(), error_log: erro });
      await armazem.fecharEnvio(workflow, "falhado");
      throw new ErroMd(r.status && r.status >= 400 && r.status < 500 ? r.status : 502, "zernio_recusou", erro, { id: post.id, detalhe: r.dados ?? null });
    };
    if (r.status !== null && DEFINITIVOS.has(r.status)) await falhar();

    // No clear answer: look for the post before deciding, so nothing is ever published twice.
    const { encontrado } = await procurarNoZernio(post);
    if (encontrado) {
      const m = await aplicarEstado(post, encontrado);
      return ok({ ...resposta, estado: m.status ?? "scheduled", recuperado: true });
    }
    if (r.status !== null && (NADA_CRIADO.has(r.status) || (r.status === 409 && r.dados?.code === "duplicate_content"))) await falhar();
    throw new ErroMd(504, "por_confirmar", "O Zernio não confirmou o envio. Não voltes a enviar: o Hub confirma sozinho nos próximos minutos; consulta o estado.", { id: post.id });
  }

  function resumo(p: PostMd, m: EstadoMapeado | null): Record<string, unknown> {
    const links = Object.fromEntries(Object.entries(p.external_post_ids ?? {}).filter(([k]) => k !== "getlate"));
    return { id: p.id, estado: p.status, estado_zernio: m?.bruto ?? null, quando: p.scheduled_date, redes: m?.redes ?? [], links };
  }

  async function estado(corpo: unknown): Promise<Resultado> {
    const ref = ler<PedidoReferencia>(Referencia, corpo);
    const p = await armazem.postUltimo(idExterno(ref.video_id, ref.versao));
    if (!p) throw new ErroMd(404, "nao_encontrado", "Não há nenhum envio com este vídeo e versão.");
    const s = await sincronizar(p);
    if (s === "desaparecido") return ok({ ...resumo(p, null), aviso: "A publicação já não existe no Zernio." });
    if (s === "por_confirmar") return ok({ ...resumo(p, null), aviso: p.status === "failed" ? "O Zernio não tem esta publicação; o envio foi dado como falhado." : "Envio ainda por confirmar no Zernio." });
    if (s === null) return ok({ ...resumo(p, null), aviso: "Não foi possível ler o Zernio agora; estado guardado no Hub." });
    return ok(resumo(p, s === "local" ? null : s));
  }

  async function cancelarPost(p: PostMd): Promise<Resultado> {
    const s = await sincronizar(p);
    if (p.status === "published") throw new ErroMd(409, "ja_publicado", "Já foi publicado; não pode ser cancelado.", resumo(p, typeof s === "object" ? s : null));
    if (s === "desaparecido" && p.status === "scheduled") {
      await armazem.apagarPost(p.id);
      await armazem.fecharEnvio(p.workflow_id, "cancelado");
      return ok({ id: p.id, cancelado: true, aviso: "Já não existia no Zernio." });
    }
    const idZernio = typeof p.external_post_ids?.getlate === "string" ? p.external_post_ids.getlate : null;
    if (p.status !== "scheduled" || !idZernio) {
      throw new ErroMd(409, "nao_cancelavel", p.status === "publishing" ? "O envio está em curso; tenta dentro de minutos." : "Não há nenhum agendamento por cancelar.", resumo(p, null));
    }
    if (s === null) throw new ErroMd(502, "zernio_indisponivel", "Não foi possível confirmar o estado no Zernio. Nada foi cancelado.");
    const r = await zernio("DELETE", `/v1/posts/${encodeURIComponent(idZernio)}`);
    if (r.status !== 200 && r.status !== 204 && r.status !== 404) {
      const depois = await sincronizar(p);
      // sincronizar() updates p.status in place; the cast undoes the earlier narrowing.
      if ((p.status as string) === "published") throw new ErroMd(409, "ja_publicado", "Já foi publicado; não pode ser cancelado.", resumo(p, typeof depois === "object" ? depois : null));
      throw new ErroMd(502, "cancelamento_falhou", `O Zernio não cancelou: ${textoErro(r)}`);
    }
    await armazem.apagarPost(p.id);
    await armazem.fecharEnvio(p.workflow_id, "cancelado");
    return ok({ id: p.id, cancelado: true });
  }

  async function cancelar(corpo: unknown): Promise<Resultado> {
    const ref = ler<PedidoReferencia>(Referencia, corpo);
    const p = await armazem.postUltimo(idExterno(ref.video_id, ref.versao));
    if (!p) throw new ErroMd(404, "nao_encontrado", "Não há nenhum envio com este vídeo e versão.");
    return cancelarPost(p);
  }

  async function cancelarPorId(id: string): Promise<Resultado> {
    const p = await armazem.postPorId(id);
    if (!p) throw new ErroMd(404, "nao_encontrado", "Publicação não encontrada.");
    return cancelarPost(p);
  }

  async function reconciliar(): Promise<Resultado> {
    const lista = await armazem.postsPorReconciliar(d.agora().toISOString(), 20);
    const tratados = [];
    for (const p of lista) {
      const antes = p.status;
      try {
        await sincronizar(p);
        tratados.push({ id: p.id, antes, depois: p.status });
      } catch {
        tratados.push({ id: p.id, antes, depois: antes, erro: true });
      }
    }
    return ok({ tratados });
  }

  async function tratar(corpo: unknown): Promise<Resultado> {
    const op = (corpo as { op?: unknown } | null)?.op;
    try {
      if (op === "pedir-upload") return await pedirUpload(corpo);
      if (op === "enviar") return await enviar(corpo);
      if (op === "estado") return await estado(corpo);
      if (op === "cancelar") return await cancelar(corpo);
      throw new ErroMd(400, "op_desconhecida", "Operação desconhecida.");
    } catch (e) {
      return erro(e);
    }
  }

  return { tratar, reconciliar: () => reconciliar().catch(erro), cancelarPorId: (id: string) => cancelarPorId(id).catch(erro) };
}

export function erro(e: unknown): Resultado {
  if (e instanceof ErroMd) return { status: e.status, corpo: { ok: false, erro: e.message, codigo: e.codigo, ...e.extra } };
  return { status: 500, corpo: { ok: false, erro: "Erro interno. Consulta o estado antes de repetir.", codigo: "erro_interno" } };
}

// Database, storage and Zernio adapters for the Motion Director service (service role only).
import { BUCKET, FONTE } from "./nucleo.ts";
import type { Armazem, PostMd, RespostaZernio, Zernio } from "./servico.ts";

// deno-lint-ignore no-explicit-any
type Cliente = any;
const COLS = "id,user_id,workflow_id,status,scheduled_date,created_at,selected_networks,external_post_ids";

function exigir<T>(r: { data: T; error: { message: string; code?: string } | null }): T {
  if (r.error) throw new Error(`md armazem: ${r.error.code ?? ""} ${r.error.message}`);
  return r.data;
}

export function criarArmazem(sb: Cliente, dono: string): Armazem {
  // Every read and write is scoped to the configured owner and to Motion Director rows.
  const posts = () => sb.from("posts").select(COLS).eq("source", FONTE).eq("user_id", dono);
  const rascunhos = () => sb.from("posts_drafts").select("id").eq("user_id", dono).eq("origem->>tipo", FONTE);
  return {
    async assinarUpload(caminho) {
      const r = await sb.storage.from(BUCKET).createSignedUploadUrl(caminho);
      if (r.error || !r.data?.signedUrl) throw new Error(`md upload: ${r.error?.message ?? "sem URL"}`);
      return r.data.signedUrl as string;
    },
    urlPublico: (caminho) => sb.storage.from(BUCKET).getPublicUrl(caminho).data.publicUrl as string,
    async ficheiro(caminho) {
      const i = caminho.lastIndexOf("/");
      const nome = caminho.slice(i + 1);
      const lista = exigir(await sb.storage.from(BUCKET).list(caminho.slice(0, i), { search: nome, limit: 20 })) as { name: string; metadata?: { size?: number; mimetype?: string } }[] | null;
      const f = lista?.find((x) => x.name === nome);
      return f ? { bytes: Number(f.metadata?.size ?? 0), tipo: String(f.metadata?.mimetype ?? "") } : null;
    },
    async postAtivo(workflow) {
      return exigir(await posts().eq("workflow_id", workflow).in("status", ["publishing", "scheduled", "published"]).limit(1).maybeSingle()) as PostMd | null;
    },
    async postUltimo(workflow) {
      return exigir(await posts().eq("workflow_id", workflow).order("created_at", { ascending: false }).limit(1).maybeSingle()) as PostMd | null;
    },
    async postPorId(id) {
      return exigir(await posts().eq("id", id).maybeSingle()) as PostMd | null;
    },
    async envioAtivo(workflow) {
      const r = await sb.from("md_envios").select("id", { count: "exact", head: true }).eq("workflow_id", workflow).eq("estado", "ativo");
      if (r.error) throw new Error(`md envios: ${r.error.message}`);
      return (r.count ?? 0) > 0;
    },
    async reservarEnvio(workflow, desdeIso, limite) {
      const r = exigir(await sb.rpc("md_envio_reservar", { _user: dono, _workflow: workflow, _desde: desdeIso, _limite: limite }));
      if (r !== "ok" && r !== "repetido" && r !== "limite") throw new Error("md envios: resposta inesperada");
      return r;
    },
    async fecharEnvio(workflow, estado) {
      exigir(await sb.from("md_envios").update({ estado, fechado_em: new Date().toISOString() }).eq("workflow_id", workflow).eq("estado", "ativo"));
    },
    async inserirPost(linha) {
      const r = await sb.from("posts").insert(linha).select("id,created_at").single();
      if (r.error?.code === "23505") return "repetido";
      return exigir(r) as { id: string; created_at: string };
    },
    async atualizarPost(id, campos) {
      exigir(await sb.from("posts").update(campos).eq("id", id).eq("source", FONTE).eq("user_id", dono));
    },
    async apagarPost(id) {
      exigir(await sb.from("posts").delete().eq("id", id).eq("source", FONTE).eq("user_id", dono));
    },
    async postsPorReconciliar(agoraIso, limite) {
      return (exigir(await posts().in("status", ["publishing", "scheduled"]).lte("scheduled_date", agoraIso).order("scheduled_date", { ascending: true }).limit(limite)) ?? []) as PostMd[];
    },
    async rascunho(videoId, versao) {
      return exigir(await rascunhos().eq("origem->>video_id", videoId).eq("origem->>versao", versao).limit(1).maybeSingle()) as { id: string } | null;
    },
    async inserirRascunho(linha) {
      const r = await sb.from("posts_drafts").insert(linha).select("id").single();
      if (r.error?.code === "23505") return "repetido";
      return exigir(r) as { id: string };
    },
    async atualizarRascunho(id, campos) {
      exigir(await sb.from("posts_drafts").update(campos).eq("id", id).eq("user_id", dono));
    },
  };
}

/** Zernio client. A network failure or timeout is reported as status null, never thrown or retried. */
export function criarZernio(base: string, token: string, limiteMs = 25_000): Zernio {
  return async (metodo, caminho, corpo, cabecalhos): Promise<RespostaZernio> => {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), limiteMs);
    try {
      const r = await fetch(`${base}${caminho}`, {
        method: metodo,
        headers: { Authorization: `Bearer ${token}`, ...(corpo === undefined ? {} : { "Content-Type": "application/json" }), ...cabecalhos },
        body: corpo === undefined ? undefined : JSON.stringify(corpo),
        signal: ctl.signal,
      });
      const texto = await r.text();
      let dados: unknown = texto;
      try { dados = texto ? JSON.parse(texto) : null; } catch { /* keep text */ }
      return { status: r.status, dados };
    } catch {
      return { status: null, dados: null };
    } finally {
      clearTimeout(t);
    }
  };
}

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/** Builds the service from the function environment, or says what is missing (names only). */
export function configuracao(env: (n: string) => string | undefined): { dono: string; token: string } | { falta: string } {
  const dono = env("MD_DONO_USER_ID") ?? "";
  const token = env("GETLATE_API_TOKEN") ?? "";
  if (!UUID.test(dono)) return { falta: "MD_DONO_USER_ID" };
  if (!token) return { falta: "GETLATE_API_TOKEN" };
  return { dono: dono.toLowerCase(), token };
}

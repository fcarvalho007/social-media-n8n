// Motion Director → social networks through the Hub. Called only by a local script (no CORS, no browser).
// Auth: SHA-256(x-md-chave) == CHAVE_SCRIPT_SHA256 (constant time). The internal «reconciliar» operation also
// accepts the x-md-worker key kept in md_worker_config (service role only), used by pg_cron.
// The record owner always comes from MD_DONO_USER_ID; the request never chooses a user.
import { Buffer } from "node:buffer";
import { createHash, timingSafeEqual } from "node:crypto";
import { createClient } from "npm:@supabase/supabase-js@2.98.0";
import { linkApp } from "../_shared/app-publico.ts";
import { GETLATE_ACCOUNTS, getlateBase } from "../_shared/getlate-contas.ts";
import { configuracao, criarArmazem, criarZernio } from "../_shared/md/armazem.ts";
import { criarServico, type Resultado } from "../_shared/md/servico.ts";

const json = (r: Resultado) => new Response(JSON.stringify(r.corpo), { status: r.status, headers: { "Content-Type": "application/json" } });
const NAO = (): Response => json({ status: 401, corpo: { ok: false, erro: "Não autorizado.", codigo: "nao_autorizado" } });
const CHAVE_SCRIPT_SHA256 = "74c2f6029e60a94928a71561194af212abac878b98bfefc7ff50402d7e867b4a";

function igual(a: string, b: string): boolean {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && x.length > 0 && timingSafeEqual(x, y);
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ status: 405, corpo: { ok: false, erro: "Só POST.", codigo: "metodo" } });
  const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });

  const chaveScript = req.headers.get("x-md-chave");
  const resumoScript = chaveScript ? createHash("sha256").update(chaveScript, "utf8").digest("hex") : "";
  const script = igual(resumoScript, CHAVE_SCRIPT_SHA256);
  let worker = false;
  if (!script) {
    const chave = req.headers.get("x-md-worker") ?? "";
    if (chave) {
      const { data } = await sb.from("md_worker_config").select("token").eq("id", true).maybeSingle();
      worker = igual(chave, (data as { token?: string } | null)?.token ?? "");
    }
    if (!worker) return NAO();
  }

  let corpo: unknown;
  try {
    corpo = await req.json();
  } catch {
    return json({ status: 400, corpo: { ok: false, erro: "Pedido JSON inválido.", codigo: "json_invalido" } });
  }
  const op = (corpo as { op?: unknown } | null)?.op;
  if (worker && op !== "reconciliar") return NAO();

  const cfg = configuracao((n) => Deno.env.get(n));
  if ("falta" in cfg) return json({ status: 503, corpo: { ok: false, erro: `Configuração em falta no Hub: ${cfg.falta}.`, codigo: "por_configurar" } });

  const servico = criarServico({
    dono: cfg.dono,
    armazem: criarArmazem(sb, cfg.dono),
    zernio: criarZernio(getlateBase(), cfg.token),
    contas: GETLATE_ACCOUNTS,
    agora: () => new Date(),
    uuid: () => crypto.randomUUID(),
    link: linkApp,
  });
  try {
    return json(op === "reconciliar" ? await servico.reconciliar() : await servico.tratar(corpo));
  } catch (e) {
    console.error("[md-publicar] erro interno:", e instanceof Error ? e.message : "desconhecido");
    return json({ status: 500, corpo: { ok: false, erro: "Erro interno. Consulta o estado antes de repetir.", codigo: "erro_interno" } });
  }
});

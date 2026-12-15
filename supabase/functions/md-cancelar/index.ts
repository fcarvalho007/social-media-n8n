// Calendar → cancel a scheduled Motion Director publication (Zernio first, then the Hub row).
// Auth: signed-in editor session that IS the configured owner; nothing else is accepted.
import { createClient } from "npm:@supabase/supabase-js@2.98.0";
import { linkApp } from "../_shared/app-publico.ts";
import { GETLATE_ACCOUNTS, getlateBase } from "../_shared/getlate-contas.ts";
import { configuracao, criarArmazem, criarZernio } from "../_shared/md/armazem.ts";
import { criarServico } from "../_shared/md/servico.ts";
import { ErroSocial, exigirEditor } from "../_shared/social-seguro.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};
const json = (corpo: unknown, status = 200) => new Response(JSON.stringify(corpo), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ ok: false, erro: "Só POST.", codigo: "metodo" }, 405);
  try {
    const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
    const utilizador = await exigirEditor(req, sb);
    const cfg = configuracao((n) => Deno.env.get(n));
    if ("falta" in cfg) return json({ ok: false, erro: `Configuração em falta no Hub: ${cfg.falta}.`, codigo: "por_configurar" }, 503);
    if (utilizador.toLowerCase() !== cfg.dono) return json({ ok: false, erro: "Só o dono destas publicações as pode cancelar.", codigo: "sem_permissao" }, 403);

    const corpo = await req.json().catch(() => null) as { post_id?: unknown } | null;
    if (typeof corpo?.post_id !== "string" || !UUID.test(corpo.post_id)) return json({ ok: false, erro: "Publicação inválida.", codigo: "pedido_invalido" }, 400);

    const servico = criarServico({
      dono: cfg.dono,
      armazem: criarArmazem(sb, cfg.dono),
      zernio: criarZernio(getlateBase(), cfg.token),
      contas: GETLATE_ACCOUNTS,
      agora: () => new Date(),
      uuid: () => crypto.randomUUID(),
      link: linkApp,
    });
    const r = await servico.cancelarPorId(corpo.post_id);
    return json(r.corpo, r.status);
  } catch (e) {
    if (e instanceof ErroSocial) return json({ ok: false, erro: e.message, codigo: "nao_autorizado" }, e.status);
    console.error("[md-cancelar] erro interno:", e instanceof Error ? e.message : "desconhecido");
    return json({ ok: false, erro: "Erro interno. Nada foi cancelado.", codigo: "erro_interno" }, 500);
  }
});

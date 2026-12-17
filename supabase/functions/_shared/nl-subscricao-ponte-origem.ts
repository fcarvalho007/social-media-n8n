import { createHmac } from "node:crypto";
import type { Accao } from "./nl-app/lib/subscricao.server.ts";

const DESTINO = /^https:\/\/[a-z0-9]{20}\.supabase\.co\/functions\/v1\/nl-publico\/ponte-subscricao$/;
const CHAVE = /^[a-f0-9]{64}$/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

type Pedido = {
  email: string;
  accao: Accao | "estado";
  motivo: string | null;
  origem: "pagina" | "um_clique";
};

export class PonteSubscricaoIndisponivel extends Error {
  constructor() {
    super("A gestão de subscrições está temporariamente indisponível. Tenta novamente mais tarde.");
  }
}

/** Recebe a identidade só depois de a assinatura histórica ter sido verificada na origem. */
export async function encaminharSubscricaoHistorica(pedido: Pedido): Promise<{ ok: boolean } | null> {
  const destino = Deno.env.get("NL_SUBSCRICAO_PONTE_DESTINO");
  if (destino === undefined) {
    if (pedido.accao !== "estado" && Deno.env.get("NL_SUBSCRICOES_SUSPENSAS") === "1") {
      throw new PonteSubscricaoIndisponivel();
    }
    return null;
  }

  try {
    const chave = Deno.env.get("NL_SUBSCRICAO_PONTE_CHAVE") ?? "";
    const origemLocal = new URL(Deno.env.get("SUPABASE_URL") ?? "").origin;
    if (!DESTINO.test(destino) || new URL(destino).origin === origemLocal || !CHAVE.test(chave) ||
      !EMAIL.test(pedido.email) || pedido.email.length > 254) throw new PonteSubscricaoIndisponivel();

    const corpo = JSON.stringify({ id: crypto.randomUUID(), ms: Date.now(), ...pedido });
    const hmac = createHmac("sha256", chave)
      .update(`hub/subscricao/ponte/v1\n${destino}\n${corpo}`).digest("hex");
    const r = await fetch(destino, {
      method: "POST",
      body: corpo,
      headers: { "content-type": "application/json", "x-hub-subscricao-assinatura": hmac },
      redirect: "error",
      signal: AbortSignal.timeout(12_000),
    });
    if (r.ok) {
      const resposta = await r.json();
      if (resposta && typeof resposta.ok === "boolean") return resposta;
    }
  } catch { /* Uma ponte configurada nunca volta a escrever na origem. */ }
  throw new PonteSubscricaoIndisponivel();
}

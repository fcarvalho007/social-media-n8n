// Offline only: fetch is intercepted, keys and hashes are fictitious.
// Run: deno test --no-config --allow-env supabase/functions/_shared/nl-egoi-suspensao_test.ts
import { assert, assertEquals } from "jsr:@std/assert@1";
import * as motor from "./newsletter-engine/egoi.server.ts";
import * as antigo from "./nl-app/edge-shared/egoi.ts";

const FLAG = "NL_NEWSLETTER_EGOI_SUSPENSA";
const CFG = { apiKey: "chave-ficticia" };
const HASH = "hashficticio01";
const CRIAR = { listaId: "1", internalName: "Teste", subject: "Assunto", senderId: "2", html: "<p>Olá</p>" };
const MODULOS = [["newsletter-engine", motor], ["edge-shared", antigo]] as const;

type Pedido = { url: string; method: string; body: string };

/** Replaces fetch for one test; any request is recorded and answered locally. */
async function comFetch<T>(flag: string | undefined, responder: (p: Pedido) => Response, correr: (pedidos: Pedido[]) => Promise<T>): Promise<T> {
  const original = globalThis.fetch;
  const pedidos: Pedido[] = [];
  globalThis.fetch = ((input: string | URL | Request, init?: RequestInit) => {
    const p = { url: String(input), method: init?.method ?? "GET", body: String(init?.body ?? "") };
    pedidos.push(p);
    return Promise.resolve(responder(p));
  }) as typeof fetch;
  if (flag === undefined) Deno.env.delete(FLAG); else Deno.env.set(FLAG, flag);
  try { return await correr(pedidos); } finally { globalThis.fetch = original; Deno.env.delete(FLAG); }
}

const okJson = (v: unknown) => new Response(JSON.stringify(v), { status: 200, headers: { "content-type": "application/json" } });

for (const [nome, m] of MODULOS) {
  Deno.test(`${nome}: suspensa — criar, actualizar e enviar fazem 0 pedidos e devolvem 503`, async () => {
    await comFetch("1", () => okJson({ campaign_hash: HASH }), async (pedidos) => {
      const resultados = [
        await m.criarCampanha(CFG, CRIAR),
        await m.patchCampanha(CFG, HASH, { subject: "Novo", html: "<p>Novo</p>" }),
        // An already-prepared campaign reused by a retry or the scheduler.
        await m.disparaCampanha(CFG, HASH, "1"),
      ];
      assertEquals(pedidos.length, 0);
      for (const r of resultados) {
        assertEquals(r.ok, false);
        if (r.ok) continue;
        assertEquals(r.status, 503);
        assert(r.mensagem.includes("suspenso") && r.mensagem.includes(FLAG));
      }
    });
  });

  Deno.test(`${nome}: sem a variável mantém pedidos e respostas`, async () => {
    await comFetch(undefined, (p) => p.url.endsWith("/actions/send") || p.method === "PATCH" ? okJson({}) : okJson({ campaign_hash: HASH }), async (pedidos) => {
      assertEquals(await m.criarCampanha(CFG, CRIAR), { ok: true, campaign_hash: HASH });
      assertEquals(await m.patchCampanha(CFG, HASH, { subject: "Novo" }), { ok: true });
      assertEquals(await m.disparaCampanha(CFG, HASH, "1"), { ok: true });
      assertEquals(pedidos.map((p) => `${p.method} ${p.url}`), [
        "POST https://api.egoiapp.com/campaigns/email",
        `PATCH https://api.egoiapp.com/campaigns/email/${HASH}`,
        `POST https://api.egoiapp.com/campaigns/email/${HASH}/actions/send`,
      ]);
      assertEquals(JSON.parse(pedidos[0].body).content.body, CRIAR.html);
      assertEquals(JSON.parse(pedidos[1].body), { subject: "Novo" });
      assertEquals(JSON.parse(pedidos[2].body), { list_id: 1, segments: { type: "none" } });
    });
  });

  for (const valor of ["0", "true", " 1", ""]) {
    Deno.test(`${nome}: valor "${valor}" não suspende`, async () => {
      await comFetch(valor, () => okJson({}), async (pedidos) => {
        assertEquals(await m.disparaCampanha(CFG, HASH, "1"), { ok: true });
        assertEquals(pedidos.length, 1);
      });
    });
  }

  Deno.test(`${nome}: sem a variável o erro da E-goi mantém a forma`, async () => {
    await comFetch(undefined, () => new Response(JSON.stringify({ title: "Unauthorized" }), { status: 401 }), async (pedidos) => {
      const r = await m.disparaCampanha(CFG, HASH, "1");
      assertEquals(pedidos.length, 1);
      assert(!r.ok && r.status === 401 && r.mensagem.startsWith("E-goi (envio) [401]: Unauthorized"));
    });
  });

  Deno.test(`${nome}: sem a variável o HTML vazio continua a dar 400 sem pedidos`, async () => {
    await comFetch(undefined, () => okJson({}), async (pedidos) => {
      const r = await m.criarCampanha(CFG, { ...CRIAR, html: " " });
      assert(!r.ok && r.status === 400);
      assertEquals(pedidos.length, 0);
    });
  });
}

Deno.test("newsletter-engine: a consulta de estado (GET) funciona com a suspensão ligada", async () => {
  await comFetch("1", () => okJson({ items: [{ campaign_hash: HASH, channel: "email", status: "sent" }] }), async (pedidos) => {
    assertEquals(await motor.estadoCampanha(CFG, HASH), { ok: true, estado: "enviada", bruto: "sent" });
    assertEquals(pedidos.map((p) => `${p.method} ${p.url}`), [
      `GET https://api.egoiapp.com/campaigns?channel=email&campaign_hash=${HASH}&limit=10`,
    ]);
  });
});

import { describe, expect, it } from "vitest";

const MODULO = "../../supabase/functions/_shared/newsletter-engine/brevo.server.ts";
const { normalizarEstadoBrevo } = await import(/* @vite-ignore */ MODULO);

describe("Brevo: só conta como enviada quando a Brevo confirma", () => {
  it("«sent» passa a enviada", () => {
    expect(normalizarEstadoBrevo("sent")).toBe("enviada");
  });
  it("em fila ou em envio fica por confirmar", () => {
    expect(normalizarEstadoBrevo("queued")).toBe("a_enviar");
    expect(normalizarEstadoBrevo("in_process")).toBe("a_enviar");
  });
  it("rascunho, suspensa ou desconhecida nunca contam como enviada", () => {
    expect(normalizarEstadoBrevo("draft")).toBe("rascunho");
    expect(normalizarEstadoBrevo("suspended")).not.toBe("enviada");
    expect(normalizarEstadoBrevo(undefined)).not.toBe("enviada");
  });
});

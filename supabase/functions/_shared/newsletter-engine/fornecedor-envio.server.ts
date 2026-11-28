// Ponto único que escolhe o serviço de envio (E-goi ou Brevo) pela lista.
// O resto do motor (preparar → disparar → reconciliar) não muda.

import { criarCampanha, patchCampanha, disparaCampanha, estadoCampanha, type EgoiConfig } from "./egoi.server.ts";
import { criarCampanhaBrevo, actualizarCampanhaBrevo, dispararCampanhaBrevo, estadoCampanhaBrevo } from "./brevo.server.ts";

export type Fornecedor = "egoi" | "brevo";

/** Erro comum aos dois serviços. */
export interface ErroFornecedor { ok: false; status: number; mensagem: string; detalhe?: unknown; retriavel?: boolean }
type Criacao = Promise<{ ok: true; campaign_hash: string } | ErroFornecedor>;
type Vazio = Promise<{ ok: true } | ErroFornecedor>;
type Estado = Promise<{ ok: true; estado: "enviada" | "a_enviar" | "rascunho" | "desconhecido"; bruto: string } | ErroFornecedor>;

export function nomeFornecedor(f: Fornecedor | string | null | undefined): string {
  return f === "brevo" ? "Brevo" : "E-goi";
}

export function criarCampanhaFornecedor(fornecedor: Fornecedor, cfg: EgoiConfig, opts: {
  listaId: string; internalName: string; subject: string; senderId: string; html: string; plainText?: string;
}): Criacao {
  return fornecedor === "brevo"
    ? criarCampanhaBrevo({ listaId: opts.listaId, internalName: opts.internalName, subject: opts.subject, html: opts.html })
    : criarCampanha(cfg, opts);
}

export function actualizarCampanhaFornecedor(fornecedor: Fornecedor, cfg: EgoiConfig, hash: string, opts: {
  internalName?: string; subject?: string; senderId?: string; html?: string; plainText?: string;
}): Vazio {
  return fornecedor === "brevo"
    ? actualizarCampanhaBrevo(hash, { internalName: opts.internalName, subject: opts.subject, html: opts.html })
    : patchCampanha(cfg, hash, opts);
}

export function dispararCampanhaFornecedor(fornecedor: Fornecedor, cfg: EgoiConfig, hash: string, listaId: string): Vazio {
  return fornecedor === "brevo" ? dispararCampanhaBrevo(hash) : disparaCampanha(cfg, hash, listaId);
}

export function estadoCampanhaFornecedor(fornecedor: Fornecedor, cfg: EgoiConfig, hash: string): Estado {
  return fornecedor === "brevo" ? estadoCampanhaBrevo(hash) : estadoCampanha(cfg, hash);
}

import process from "node:process";
// Envio de campanhas pela Brevo, através do gateway de ligações.
// Mesma forma de resposta que egoi.server (criar, actualizar, disparar,
// consultar estado) para o resto do motor não depender do fornecedor.
// Só corre no servidor: as chaves nunca chegam ao browser.

const GATEWAY_URL = "https://connector-gateway.lovable.dev/brevo";

interface BrevoErro { ok: false; status: number; mensagem: string; detalhe?: unknown; retriavel?: boolean }
interface OkCriacao { ok: true; campaign_hash: string }
interface OkVoid { ok: true }

export type EstadoBrevo = "enviada" | "a_enviar" | "rascunho" | "desconhecido";

/** Só «sent» conta como entregue; tudo o resto fica por confirmar. */
export function normalizarEstadoBrevo(bruto: string | null | undefined): EstadoBrevo {
  const s = String(bruto ?? "").trim().toLowerCase();
  if (s === "sent") return "enviada";
  if (s === "queued" || s === "in_process" || s === "scheduled") return "a_enviar";
  if (s === "draft") return "rascunho";
  return "desconhecido";
}

function chaves(): { ok: true; lovable: string; brevo: string } | BrevoErro {
  const lovable = process.env.LOVABLE_API_KEY ?? "";
  const brevo = process.env.BREVO_API_KEY ?? "";
  if (!lovable || !brevo) {
    return { ok: false, status: 500, mensagem: "A ligação à Brevo não está configurada no servidor." };
  }
  return { ok: true, lovable, brevo };
}

async function pedido(metodo: string, caminho: string, corpo?: unknown): Promise<{ ok: true; resposta: Response } | BrevoErro> {
  const k = chaves();
  if (!k.ok) return k;
  try {
    const resposta = await fetch(`${GATEWAY_URL}${caminho}`, {
      method: metodo,
      headers: {
        "Authorization": `Bearer ${k.lovable}`,
        "X-Connection-Api-Key": k.brevo,
        "Accept": "application/json",
        "Content-Type": "application/json",
      },
      body: corpo === undefined ? undefined : JSON.stringify(corpo),
    });
    return { ok: true, resposta };
  } catch (e) {
    return { ok: false, status: 0, retriavel: true, mensagem: `Brevo: sem resposta — ${(e as Error).message}` };
  }
}

async function erro(r: Response, prefixo: string): Promise<BrevoErro> {
  const texto = await r.text().catch(() => "");
  let detalhe: unknown = texto;
  let msg = r.statusText || "Erro";
  try {
    const j = JSON.parse(texto) as { message?: string; code?: string };
    detalhe = j;
    msg = j.message ?? j.code ?? msg;
  } catch { /* corpo não-JSON */ }
  console.error(`${prefixo} [${r.status}]: ${texto.slice(0, 500)}`);
  return { ok: false, status: r.status, retriavel: r.status >= 500, mensagem: `${prefixo} [${r.status}]: ${msg}`, detalhe };
}

let remetenteCache: { name: string; email: string } | null = null;

/** Remetente: o configurado no servidor ou, por omissão, o primeiro remetente activo da conta. */
async function remetente(): Promise<{ ok: true; sender: { name: string; email: string } } | BrevoErro> {
  const email = process.env.BREVO_REMETENTE_EMAIL ?? "";
  if (email) return { ok: true, sender: { email, name: process.env.BREVO_REMETENTE_NOME ?? "Frederico Carvalho" } };
  if (remetenteCache) return { ok: true, sender: remetenteCache };
  const p = await pedido("GET", "/senders");
  if (!p.ok) return p;
  if (!p.resposta.ok) return erro(p.resposta, "Brevo (remetentes)");
  const j = await p.resposta.json().catch(() => ({})) as { senders?: Array<{ name: string; email: string; active: boolean }> };
  const s = (j.senders ?? []).find((x) => x.active);
  if (!s) return { ok: false, status: 409, mensagem: "Brevo: não há nenhum remetente verificado na conta." };
  remetenteCache = { name: s.name, email: s.email };
  return { ok: true, sender: remetenteCache };
}

export async function criarCampanhaBrevo(opts: {
  listaId: string; internalName: string; subject: string; html: string;
}): Promise<OkCriacao | BrevoErro> {
  if (!opts.html?.trim()) return { ok: false, status: 400, mensagem: "HTML da newsletter não foi gerado — verifica se a edição tem conteúdo" };
  const lista = Number(opts.listaId);
  if (!Number.isInteger(lista) || lista <= 0) return { ok: false, status: 400, mensagem: "ID da lista Brevo inválido em Definições." };
  const s = await remetente();
  if (!s.ok) return s;
  const p = await pedido("POST", "/emailCampaigns", {
    name: opts.internalName.slice(0, 250),
    subject: opts.subject,
    sender: s.sender,
    htmlContent: opts.html,
    recipients: { listIds: [lista] },
  });
  if (!p.ok) return p;
  if (!p.resposta.ok) return erro(p.resposta, "Brevo (criar campanha)");
  const j = await p.resposta.json().catch(() => ({})) as { id?: number };
  if (!j.id) return { ok: false, status: 502, mensagem: "Brevo: resposta sem identificador da campanha" };
  return { ok: true, campaign_hash: String(j.id) };
}

export async function actualizarCampanhaBrevo(id: string, opts: {
  internalName?: string; subject?: string; html?: string;
}): Promise<OkVoid | BrevoErro> {
  const corpo: Record<string, unknown> = {};
  if (opts.internalName) corpo.name = opts.internalName.slice(0, 250);
  if (opts.subject) corpo.subject = opts.subject;
  if (opts.html !== undefined) {
    if (!opts.html.trim()) return { ok: false, status: 400, mensagem: "HTML da newsletter não foi gerado — verifica se a edição tem conteúdo" };
    corpo.htmlContent = opts.html;
  }
  const p = await pedido("PUT", `/emailCampaigns/${encodeURIComponent(id)}`, corpo);
  if (!p.ok) return p;
  if (!p.resposta.ok) return erro(p.resposta, "Brevo (actualizar campanha)");
  return { ok: true };
}

/** Disparo sem repetição automática: repetir arriscaria enviar duas vezes. */
export async function dispararCampanhaBrevo(id: string): Promise<OkVoid | BrevoErro> {
  const p = await pedido("POST", `/emailCampaigns/${encodeURIComponent(id)}/sendNow`);
  if (!p.ok) return { ...p, retriavel: false, mensagem: `${p.mensagem}. Confirma na Brevo antes de repetir.` };
  if (!p.resposta.ok) return erro(p.resposta, "Brevo (envio)");
  return { ok: true };
}

export async function estadoCampanhaBrevo(id: string): Promise<{ ok: true; estado: EstadoBrevo; bruto: string } | BrevoErro> {
  const p = await pedido("GET", `/emailCampaigns/${encodeURIComponent(id)}`);
  if (!p.ok) return p;
  if (!p.resposta.ok) return erro(p.resposta, "Brevo (estado)");
  const j = await p.resposta.json().catch(() => ({})) as { status?: string };
  return { ok: true, estado: normalizarEstadoBrevo(j.status), bruto: String(j.status ?? "") };
}

/** Número de contactos de uma lista Brevo (mostrado na janela de envio). */
export async function contactosListaBrevo(listaId: string): Promise<{ ok: true; total: number } | BrevoErro> {
  const p = await pedido("GET", `/contacts/lists/${encodeURIComponent(listaId)}`);
  if (!p.ok) return p;
  if (!p.resposta.ok) return erro(p.resposta, "Brevo (lista)");
  const j = await p.resposta.json().catch(() => ({})) as { uniqueSubscribers?: number; totalSubscribers?: number };
  return { ok: true, total: Number(j.uniqueSubscribers ?? j.totalSubscribers ?? 0) };
}

/** Cancelamento: coloca o email em lista negra na Brevo (deixa de receber campanhas). */
export async function cancelarNaBrevo(email: string): Promise<OkVoid | BrevoErro> {
  const p = await pedido("PUT", `/contacts/${encodeURIComponent(email)}`, { emailBlacklisted: true });
  if (!p.ok) return p;
  if (p.resposta.status === 404) return { ok: true };
  if (!p.resposta.ok) return erro(p.resposta, "Brevo (cancelar)");
  return { ok: true };
}

/** Nova subscrição ou reactivação: cria/actualiza o contacto e junta-o às listas Brevo. */
export async function subscreverNaBrevo(email: string, listaIds: number[]): Promise<OkVoid | BrevoErro> {
  const p = await pedido("POST", "/contacts", { email, listIds: listaIds, updateEnabled: true, emailBlacklisted: false });
  if (!p.ok) return p;
  if (!p.resposta.ok) return erro(p.resposta, "Brevo (subscrever)");
  return { ok: true };
}

// Motion Director → Hub: pure rules (validation, Zernio body, state mapping). No I/O here.
import { z } from "npm:zod@3.25.76";

export const REDES = ["instagram", "youtube", "tiktok", "facebook", "linkedin"] as const;
export type Rede = typeof REDES[number];
export const FONTE = "motion_director";
export const BUCKET = "publications";
const MB = 1024 * 1024;
export const MAX_VIDEO = 200 * MB;
export const MAX_CAPA = 8 * MB;
export const LIMITE_DIA = 10;
const TIPOS_CAPA = ["image/jpeg", "image/png"];
const EXT: Record<string, string> = { "video/mp4": "mp4", "image/jpeg": "jpg", "image/png": "png" };

export class ErroMd extends Error {
  constructor(public status: number, public codigo: string, message: string, public extra: Record<string, unknown> = {}) {
    super(message);
  }
}

const slug = z.string().regex(/^[a-z0-9-]{1,80}$/, "Só letras minúsculas, algarismos e hífenes, até 80 caracteres.");
const redeEnum = z.enum(REDES);

export const PedirUpload = z.object({
  op: z.literal("pedir-upload"),
  video_id: slug,
  versao: slug,
  ficheiros: z.array(z.object({
    papel: z.enum(["video", "capa"]),
    tipo: z.string(),
    bytes: z.number().int().positive(),
  })).min(1).max(2),
}).superRefine((v, ctx) => {
  const papeis = v.ficheiros.map((f) => f.papel);
  if (new Set(papeis).size !== papeis.length) ctx.addIssue({ code: "custom", path: ["ficheiros"], message: "Cada papel só pode aparecer uma vez." });
  v.ficheiros.forEach((f, i) => {
    const problema = problemaFicheiro(f.papel, f.tipo, f.bytes);
    if (problema) ctx.addIssue({ code: "custom", path: ["ficheiros", i], message: problema });
  });
});

export function problemaFicheiro(papel: "video" | "capa", tipo: string, bytes: number): string | null {
  if (papel === "video") {
    if (tipo !== "video/mp4") return "O vídeo tem de ser video/mp4.";
    if (bytes > MAX_VIDEO) return "O vídeo passa os 200 MB.";
  } else {
    if (!TIPOS_CAPA.includes(tipo)) return "A capa tem de ser image/jpeg ou image/png.";
    if (bytes > MAX_CAPA) return "A capa passa os 8 MB.";
  }
  return bytes > 0 ? null : "Ficheiro vazio.";
}

export type PedidoUpload = z.infer<typeof PedirUpload>;

export const extensao = (tipo: string): string => EXT[tipo];

export const Enviar = z.object({
  op: z.literal("enviar"),
  modo: z.enum(["agora", "agendar", "rascunho"]),
  quando: z.string().optional(),
  so_validar: z.boolean().default(false),
  video_id: slug,
  versao: slug,
  titulo: z.string().trim().min(1).max(200),
  video_caminho: z.string().min(1).max(400),
  capa_caminho: z.string().min(1).max(400),
  redes: z.array(redeEnum).min(1).max(REDES.length),
  legenda: z.string().trim().min(1).max(5000),
  legendas_por_rede: z.record(redeEnum, z.string().trim().min(1).max(5000)).default({}),
  youtube_titulo: z.string().trim().min(1).max(100).optional(),
  primeiro_comentario: z.record(z.enum(["instagram", "facebook", "youtube", "linkedin"]), z.string().trim().min(1).max(5000)).default({}),
  feito_com_ia: z.boolean().default(false),
}).superRefine((v, ctx) => {
  if (new Set(v.redes).size !== v.redes.length) ctx.addIssue({ code: "custom", path: ["redes"], message: "Redes repetidas." });
  if (v.redes.includes("youtube") && !v.youtube_titulo) ctx.addIssue({ code: "custom", path: ["youtube_titulo"], message: "Obrigatório quando há YouTube (até 100 caracteres)." });
});
export type PedidoEnviar = z.infer<typeof Enviar>;

export const Referencia = z.object({ op: z.enum(["estado", "cancelar"]), video_id: slug, versao: slug });

export type PedidoReferencia = z.infer<typeof Referencia>;

export function mensagemZod(e: z.ZodError): string {
  const i = e.issues[0];
  const campo = i.path.join(".");
  return campo ? `${campo}: ${i.message}` : i.message;
}

const COM_DESVIO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/;

/** Parses an ISO instant that MUST carry an explicit offset. */
export function lerInstante(quando: string | undefined): Date {
  if (!quando || !COM_DESVIO.test(quando)) throw new ErroMd(422, "quando_invalido", "«quando» tem de ser uma data ISO com desvio horário (por exemplo 2026-12-16T19:00:00+00:00).");
  const d = new Date(quando);
  if (Number.isNaN(d.getTime())) throw new ErroMd(422, "quando_invalido", "«quando» não é uma data válida.");
  return d;
}

/** Real departure time: now + 2 minutes for «agora», the validated instant for «agendar». */
export function horaDeSaida(modo: "agora" | "agendar", quando: string | undefined, agora: Date): Date {
  if (modo === "agora") return new Date(agora.getTime() + 2 * 60_000);
  const d = lerInstante(quando);
  const delta = d.getTime() - agora.getTime();
  if (delta < 5 * 60_000) throw new ErroMd(422, "quando_invalido", "«quando» tem de ficar pelo menos 5 minutos no futuro.");
  if (delta > 90 * 24 * 3600_000) throw new ErroMd(422, "quando_invalido", "«quando» não pode ficar a mais de 90 dias.");
  return d;
}

export const pastaDono = (dono: string): string => `${dono}/motion-director/`;

/** Only files this function handed out: <dono>/motion-director/<video_id>/<versao>-<uuid>.<ext>. */
export function exigirCaminho(caminho: string, dono: string, papel: "video" | "capa"): void {
  const ext = papel === "video" ? "mp4" : "(jpg|png)";
  const re = new RegExp(`^[a-z0-9-]{1,80}/[a-z0-9-]{1,80}-[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}\\.${ext}$`);
  const base = pastaDono(dono);
  if (!caminho.startsWith(base) || !re.test(caminho.slice(base.length))) {
    throw new ErroMd(422, "caminho_invalido", `O caminho ${papel === "video" ? "do vídeo" : "da capa"} não pertence à pasta do Motion Director.`);
  }
}

export const idExterno = (videoId: string, versao: string): string => `motion-director:${videoId}:${versao}`;

export function corpoZernio(p: PedidoEnviar, a: { video: string; capa: string; contas: Record<string, string>; saida: Date }) {
  const ia = p.feito_com_ia;
  const especificos: Record<Rede, Record<string, unknown>> = {
    instagram: { isAiGenerated: ia },
    youtube: { title: p.youtube_titulo, visibility: "public", madeForKids: false, containsSyntheticMedia: ia },
    facebook: { contentType: "reel", isAiGenerated: ia },
    tiktok: {
      privacyLevel: "PUBLIC_TO_EVERYONE", allowComment: true, allowDuet: true, allowStitch: true,
      commercialContentType: "none", videoCoverImageUrl: a.capa, videoMadeWithAi: ia,
      contentPreviewConfirmed: true, expressConsentGiven: true,
    },
    linkedin: {},
  };
  const comentarios = p.primeiro_comentario as Partial<Record<Rede, string>>;
  const legendas = p.legendas_por_rede as Partial<Record<Rede, string>>;
  return {
    content: p.legenda,
    platforms: p.redes.map((rede) => {
      const conta = a.contas[rede];
      if (!conta) throw new ErroMd(422, "rede_sem_conta", `A rede ${rede} não tem conta ligada no Hub.`);
      const dados = { ...especificos[rede], ...(comentarios[rede] ? { firstComment: comentarios[rede] } : {}) };
      const propria = legendas[rede];
      return {
        platform: rede,
        accountId: conta,
        ...(propria && propria !== p.legenda ? { customContent: propria } : {}),
        ...(Object.keys(dados).length ? { platformSpecificData: dados } : {}),
      };
    }),
    mediaItems: [{ type: "video", url: a.video, thumbnail: a.capa, instagramThumbnail: a.capa }],
    scheduledFor: a.saida.toISOString(),
    timezone: "Europe/Lisbon",
    externalId: idExterno(p.video_id, p.versao),
  };
}

const FORMATOS: Record<Rede, string> = {
  instagram: "instagram_reel", youtube: "youtube_shorts", tiktok: "tiktok_video", facebook: "facebook_reel", linkedin: "linkedin_post",
};
export const formatos = (redes: readonly Rede[]): string[] => redes.map((r) => FORMATOS[r]);

export function opcoesRede(p: PedidoEnviar): Record<string, Record<string, unknown>> {
  const o: Record<string, Record<string, unknown>> = {};
  for (const [rede, texto] of Object.entries(p.primeiro_comentario)) if (p.redes.includes(rede as Rede)) o[rede] = { firstComment: texto };
  if (p.redes.includes("youtube")) o.youtube = { ...o.youtube, title: p.youtube_titulo, visibility: "public" };
  return o;
}

/** Lisbon wall-clock date and time of an instant (for posts_drafts, which stores local values). */
export function emLisboa(d: Date): { data: string; hora: string } {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/Lisbon", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
  }).formatToParts(d).map((x) => [x.type, x.value]));
  return { data: `${p.year}-${p.month}-${p.day}`, hora: `${p.hour}:${p.minute}:${p.second}` };
}

export function inicioDoDiaLisboa(agora: Date): Date {
  const [h, m, s] = emLisboa(agora).hora.split(":").map(Number);
  return new Date(Math.floor(agora.getTime() / 1000) * 1000 - ((h * 60 + m) * 60 + s) * 1000);
}

export interface EstadoRede { rede: string; status: string; url: string | null; erro: string | null }
export interface EstadoMapeado {
  bruto: string;
  /** Hub status to store, or null when Zernio's state has no Hub equivalent (kept as is). */
  status: "scheduled" | "publishing" | "published" | "failed" | null;
  redes: EstadoRede[];
  erro: string | null;
  publicadoEm: string | null;
}

// deno-lint-ignore no-explicit-any
export function mapearEstado(post: any): EstadoMapeado {
  const bruto = String(post?.status ?? "");
  // deno-lint-ignore no-explicit-any
  const redes: EstadoRede[] = (Array.isArray(post?.platforms) ? post.platforms : []).map((x: any) => ({
    rede: String(x?.platform ?? ""),
    status: String(x?.status ?? ""),
    url: typeof x?.platformPostUrl === "string" && x.platformPostUrl ? x.platformPostUrl : null,
    erro: typeof x?.errorMessage === "string" && x.errorMessage ? x.errorMessage : null,
  }));
  const status = bruto === "partial" ? "published"
    : (["scheduled", "publishing", "published", "failed"] as const).find((s) => s === bruto) ?? null;
  const falhas = redes.filter((r) => r.erro || r.status === "failed");
  const erro = (bruto === "partial" || bruto === "failed") && falhas.length
    ? falhas.map((r) => `${r.rede}: ${r.erro ?? "falhou"}`).join("\n")
    : bruto === "failed" ? "O Zernio marcou a publicação como falhada." : null;
  // deno-lint-ignore no-explicit-any
  const datas = (Array.isArray(post?.platforms) ? post.platforms : []).map((x: any) => x?.publishedAt).filter(Boolean).sort();
  return { bruto, status, redes, erro, publicadoEm: status === "published" ? (datas[datas.length - 1] ?? null) : null };
}

/** Keeps the getlate key and every link already stored; adds/refreshes per-network links. */
export function juntarLinks(atuais: Record<string, unknown> | null | undefined, redes: EstadoRede[]): Record<string, unknown> {
  const r: Record<string, unknown> = { ...(atuais ?? {}) };
  for (const x of redes) if (x.url && x.rede && x.rede !== "getlate") r[x.rede] = x.url;
  return r;
}

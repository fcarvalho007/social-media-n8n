// Modal de envio partilhado. A orquestração vive em `useEnvioNewsletter`;
// aqui só existe UI. O servidor escolhe o renderer certo pelo `template_version`
// da edição, por isso este componente serve Clássico e Revista sem ramificações.
//
// No formato Revista mostra-se ainda o resumo de prontidão (Fase E3): antes de
// confirmar, a pessoa vê numa linguagem simples o que está pronto e o que falta.

import { avisosConfirmaveisDe, bloqueiosRigidosDe, pendentesPorNoticia, rotuloAccaoProntidao, separarRigidos } from "@/newsletter/lib/newsletter-engine/revista/prontidao-rotulos";
import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@/newsletter/shim/start";
import { useNavigate } from "@/newsletter/shim/router";
import { toast } from "sonner";
import {
  AlertTriangle, CalendarClock, CheckCircle2, Circle, FileText,
  Globe, Loader2, Lock, Radio, TestTube2, XCircle,
} from "lucide-react";
import {
  Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { estadoDestinosFn, prontidaoRevistaFn, publicarCronicaFn, publicarArtigoCronicaFn } from "@/newsletter/lib/destinos.functions";
import { baseUrlEdicoesFn } from "@/newsletter/lib/revista-web.functions";
import { PreVisualizarEdicao, type VistaPrevia } from "@/newsletter/features/newsletter/revista/PreVisualizarEdicao";
import { AvisoChecklistModal } from "@/newsletter/features/newsletter/AvisoChecklistModal";
import type { ItemChecklist } from "@/newsletter/features/newsletter/checklist";
import { Button } from "@/components/ui/button";
import { useEnvioNewsletter } from "./useEnvioNewsletter";

export interface EnvioNewsletterProps {
  aberto: boolean;
  onAberto: (v: boolean) => void;
  edicaoId: string;
  numero: number;
  isAdmin: boolean;
  /** Pontos por resolver antes de enviar (avisam, mas não bloqueiam o disparo). */
  problemas: string[];
  /** Formato Revista: activa o resumo de prontidão multicanal. */
  revista?: boolean;
  onEnviado?: () => void;
}

type EstadoVerificacao = "pronto" | "atencao" | "a_verificar" | "bloqueado";

function ItemVerificacao({ estado, titulo, detalhe }: {
  estado: EstadoVerificacao;
  titulo: string;
  detalhe: string;
}) {
  const visual = estado === "pronto"
    ? { cor: "text-estado-pronto", icone: <CheckCircle2 /> }
    : estado === "bloqueado"
      ? { cor: "text-destructive", icone: <XCircle /> }
      : estado === "a_verificar"
        ? { cor: "text-muted-foreground", icone: <Loader2 className="animate-spin" /> }
        : { cor: "text-estado-falta", icone: <AlertTriangle /> };

  // Linha compacta: o detalhe fica num tooltip nativo e numa segunda linha curta.
  return (
    <li className="flex min-w-0 items-start gap-2.5 py-1.5" title={detalhe}>
      <span className={`mt-0.5 shrink-0 [&>svg]:size-4 ${visual.cor}`}>{visual.icone}</span>
      <span className="min-w-0">
        <span className="block text-[13.5px] font-semibold leading-tight text-foreground">{titulo}</span>
        <span className="block truncate text-[12px] text-muted-foreground">{detalhe}</span>
      </span>
    </li>
  );
}

export function EnvioNewsletter({
  aberto, onAberto, edicaoId, numero, isAdmin, problemas, revista, onEnviado,
}: EnvioNewsletterProps) {
  const [confirmNumero, setConfirmNumero] = useState("");
  const [previa, setPrevia] = useState<VistaPrevia | null>(null);
  // A pré-visualização ocupa o ecrã: fecha o modal de envio enquanto está
  // aberta (o overlay do Dialog bloquearia os cliques) e devolve-o ao fechar.
  const abrirPrevia = (v: VistaPrevia) => { setPrevia(v); onAberto(false); };
  const fecharPrevia = () => { setPrevia(null); onAberto(true); };
  const [erro, setErro] = useState<string | null>(null);
  const [resultadoFinal, setResultadoFinal] = useState<string | null>(null);
  const [confirmarPublicacao, setConfirmarPublicacao] = useState(false);
  const [registo, setRegisto] = useState<{ hora: string; texto: string; erro?: boolean }[]>([]);
  const registar = (texto: string, erro?: boolean) =>
    setRegisto((r) => [...r, { hora: new Date().toLocaleTimeString("pt-PT", { timeZone: "Europe/Lisbon" }), texto, erro }]);
  const qc = useQueryClient();
  const publicarCronicaSrv = useServerFn(publicarCronicaFn);
  const publicarArtigoSrv = useServerFn(publicarArtigoCronicaFn);
  const [aPublicarCronica, setAPublicarCronica] = useState(false);

  const envio = useEnvioNewsletter({
    edicaoId,
    numero,
    onDisparoConcluido: (r) => {
      onEnviado?.();
      if (r.segundoPlano) {
        registar("Ordem de envio registada no servidor.");
        setErro(null);
        setResultadoFinal(r.mensagem);
        return;
      }
      for (const item of r.resultados) registar(`Lista ${item.lista_nome}: pedido aceite.`);
      registar(r.falhas > 0 ? `Terminado com ${r.falhas} falha(s): ${r.mensagem}` : "Envio concluído.", r.falhas > 0);
      if (r.falhas > 0) {
        setResultadoFinal(null);
        setErro(r.mensagem);
        return;
      }
      setErro(null);
      setResultadoFinal(r.modo === "teste"
        ? `Teste enviado com sucesso para ${r.resultados.map((item) => item.lista_nome).join(", ")}.`
        : `Edição enviada com sucesso para ${r.resultados.map((item) => item.lista_nome).join(", ")}.`);
      if (r.modo === "teste") {
        const destinos = r.resultados.map((item) => item.lista_nome).join(", ");
        onAberto(false);
        toast.success(`Teste enviado com sucesso para ${destinos}.`);
      }
    },
    onDisparoErro: (msg) => { setResultadoFinal(null); setErro(msg); registar(`Falhou: ${msg}`, true); },
    onRepetirErro: (msg) => setErro(msg),
    onAgendado: () => { setErro(null); onAberto(false); },
    onAgendarErro: setErro,
  });

  const {
    listas, listasSel, setListasSel, progresso, esperaSeg,
    agendarQuando, setAgendarQuando, disparar, repetirLista, agendar, reset,
  } = envio;

  useEffect(() => {
    if (!aberto) {
      reset();
      setResultadoFinal(null);
      setRegisto([]);
    }
  }, [aberto, reset]);

  const [fornecedor, setFornecedor] = useState<"egoi" | "brevo">("egoi");
  const temBrevo = listas.some((l) => l.activa && l.fornecedor === "brevo");
  // Cada envio usa um só serviço: as listas mostradas são as desse serviço.
  const activas = listas.filter((l) => l.activa && (l.fornecedor ?? "egoi") === fornecedor);
  const escolherFornecedor = (f: "egoi" | "brevo") => {
    if (f === fornecedor) return;
    setFornecedor(f);
    setListasSel([]);
  };
  const escolhidas = activas.filter((l) => listasSel.includes(l.id));
  const isReal = escolhidas.some((l) => l.tipo === "real");
  const numOk = !isReal || confirmNumero.trim() === String(numero);
  const bloqueioCurador = isReal && !isAdmin;
  const emCurso = disparar.isPending;
  const indiceAEnviar = progresso.findIndex((p) => p.estado === "a_enviar");
  const indiceEmEspera = progresso.findIndex((p) => p.estado === "espera");
  const aPreparar = progresso.filter((p) => p.estado === "a_preparar");
  const concluidas = progresso.filter((p) => p.estado === "ok").length;
  const actual = indiceAEnviar >= 0
    ? progresso[indiceAEnviar]
    : esperaSeg !== null && indiceEmEspera >= 0
      ? progresso[indiceEmEspera]
      : null;
  const rotuloEnvio = actual
    ? indiceAEnviar >= 0
      ? `A enviar para ${actual.lista_nome}…`
      : `A aguardar para ${actual.lista_nome}…`
    : aPreparar.length > 0
      ? `A preparar ${aPreparar.length === 1 ? aPreparar[0].lista_nome : `${aPreparar.length} listas`}…`
      : isReal ? (revista ? "Enviar edição" : "Aprovar e enviar") : "Enviar teste";

  // Revisão (sempre disponível, mesmo com pontos por resolver): a página web
  // da edição e o artigo da crónica são só leituras — nada publica nem envia.
  const destinosQ = useQuery({
    queryKey: ["revista-destinos", edicaoId],
    queryFn: () => estadoDestinosFn({ data: { edicao_id: edicaoId } }),
    enabled: !!revista && aberto,
    staleTime: 0,
    refetchOnMount: "always",
  });
  const baseQ = useQuery({
    queryKey: ["edicoes-base-url"],
    queryFn: () => baseUrlEdicoesFn(),
    enabled: !!revista && aberto,
    staleTime: 5 * 60_000,
  });
  const webPublica = destinosQ.data?.web.estado === "publica";
  const base = (baseQ.data ?? "").replace(/\/$/, "");
  const urlCronica = (destinosQ.data?.cronica.url ?? "").trim();
  const cronicaPublicada = !!urlCronica && destinosQ.data?.cronica.estado === "publicada";

  // Também se verifica prontidão nos testes: devem provar a experiência pública
  // completa, não apenas a composição da mensagem.
  const prontidaoQ = useQuery({
    queryKey: ["prontidao-revista", edicaoId, [...listasSel].sort().join(",")],
    queryFn: () => prontidaoRevistaFn({ data: { edicao_id: edicaoId, lista_ids: listasSel } }),
    enabled: !!revista && aberto && escolhidas.length > 0,
    staleTime: 0,
    refetchOnMount: "always",
  });
  const prontidao = revista ? prontidaoQ.data ?? null : null;
  // Os bloqueios rígidos (só os dos Briefs e o endereço da edição web) não são
  // confirmáveis: o botão fica inactivo. Tudo o resto avisa e pede a
  // confirmação extra («Enviar mesmo assim»).
  const todosRigidos = prontidao ? bloqueiosRigidosDe(prontidao.areas) : [];
  const { forcaveis, fixos } = separarRigidos(prontidao?.areas ?? []);
  const pendentes = pendentesPorNoticia(prontidao?.areas ?? []);
  const [forcarBriefs, setForcarBriefs] = useState(false);
  const [confirmarForcar, setConfirmarForcar] = useState(false);
  useEffect(() => { if (forcaveis.length === 0) setForcarBriefs(false); }, [forcaveis.length]);
  // Bloqueios que ainda travam: os fixos sempre; os dos Briefs até confirmar.
  const rigidos = forcarBriefs ? fixos : todosRigidos;
  const navegar = useNavigate();
  const irResolver = (noticiaId?: string) => {
    const q = new URLSearchParams({ edicao: edicaoId });
    if (noticiaId) q.set("noticia", noticiaId);
    q.set("voltar", "1");
    onAberto(false);
    // In-app navigation keeps history, so the Briefs page can return here.
    navegar({ to: `/briefs?${q.toString()}` });
  };
  const avisos = [...new Set([...problemas, ...(prontidao ? avisosConfirmaveisDe(prontidao.areas) : [])])];
  const [avisosPendentes, setAvisosPendentes] = useState<null | "disparar" | "agendar">(null);
  const confirmarAvisos = () => {
    const accao = avisosPendentes;
    setAvisosPendentes(null);
    if (accao === "disparar") registar("Avisos confirmados — a iniciar envio…");
    if (accao === "disparar") disparar.mutate({ publicarConteudos: revista === true, forcarBriefs });
    if (accao === "agendar") agendar.mutate();
  };
  const precisaPublicar = !!revista && (!cronicaPublicada || !webPublica);
  const iniciarDisparo = () => {
    if (avisos.length > 0) { registar("A aguardar confirmação dos avisos."); setAvisosPendentes("disparar"); return; }
    registar(revista ? "A publicar crónica e página web; depois segue o envio…" : "A enviar…");
    disparar.mutate({ publicarConteudos: revista === true, forcarBriefs });
  };
  const pedirDisparo = () => {
    setRegisto([]);
    registar(isReal ? "Pedido de envio da edição." : "Pedido de envio de teste.");
    if (precisaPublicar) setConfirmarPublicacao(true); else iniciarDisparo();
  };
  const publicarSoCronica = async () => {
    setAPublicarCronica(true);
    registar("A publicar a crónica em FredericoCarvalho.pt…");
    try {
      const r1 = await publicarCronicaSrv({ data: { edicao_id: edicaoId } }) as { ok?: boolean; mensagem?: string };
      if (r1 && r1.ok === false) throw new Error(r1.mensagem ?? "Não foi possível criar o rascunho.");
      registar("Rascunho criado no site; a tornar público…");
      const r2 = await publicarArtigoSrv({ data: { edicao_id: edicaoId } }) as { ok?: boolean; mensagem?: string };
      if (r2 && r2.ok === false) throw new Error(r2.mensagem ?? "A crónica não ficou pública.");
      await qc.invalidateQueries({ queryKey: ["revista-destinos", edicaoId] });
      registar("Crónica publicada; o endereço ficou gravado.");
      toast.success("Crónica publicada em FredericoCarvalho.pt.");
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Não foi possível publicar a crónica.";
      registar(`Crónica: ${msg}`, true);
      toast.error(msg);
    } finally { setAPublicarCronica(false); }
  };
  const pedirAgendamento = () => (avisos.length > 0 ? setAvisosPendentes("agendar") : agendar.mutate());

  const podeEnviar =
    escolhidas.length > 0 && numOk && !bloqueioCurador && !emCurso &&
    rigidos.length === 0 &&
    !(revista && escolhidas.length > 0 && prontidaoQ.isPending);

  const areaEmail = prontidao?.areas.find((a) => a.chave === "email");
  const areaConteudo = prontidao?.areas.find((a) => a.chave === "editorial");
  const estadoArea = (estado?: string, severidade?: string): EstadoVerificacao => {
    if (prontidaoQ.isPending) return "a_verificar";
    if (estado === "pronta") return "pronto";
    if (estado === "bloqueada" && severidade === "bloqueio") return "bloqueado";
    return "atencao";
  };


  const verificacoes: { estado: EstadoVerificacao; titulo: string; detalhe: string }[] = revista ? [
    {
      estado: estadoArea(areaEmail?.estado, areaEmail?.severidade),
      titulo: "Email montado",
      detalhe: areaEmail?.mensagem ?? (prontidaoQ.isError ? "Não foi possível confirmar o email." : "A confirmar assunto e composição…"),
    },
    {
      estado: prontidaoQ.isPending ? "a_verificar" : cronicaPublicada ? "pronto" : "atencao",
      titulo: "Crónica pública",
      detalhe: cronicaPublicada ? "Publicada com endereço válido." : "Será publicada antes do envio.",
    },
    {
      estado: prontidaoQ.isPending ? "a_verificar" : webPublica && areaConteudo?.estado === "pronta" ? "pronto" : areaConteudo?.severidade === "bloqueio" ? "bloqueado" : "atencao",
      titulo: "Página web da edição",
      detalhe: webPublica && areaConteudo?.estado === "pronta"
        ? "Todo o conteúdo está público."
        : areaConteudo?.estado !== "pronta"
          ? areaConteudo?.mensagem ?? "Há conteúdo editorial por resolver."
          : "Será publicada antes do envio.",
    },
    {
      estado: escolhidas.length > 0 ? "pronto" : "atencao",
      titulo: "Destino",
      detalhe: escolhidas.length > 0 ? `${escolhidas.length} lista${escolhidas.length === 1 ? "" : "s"} escolhida${escolhidas.length === 1 ? "" : "s"}.` : "Escolhe pelo menos uma lista.",
    },
  ] : [];
  const nProntos = verificacoes.filter((v) => v.estado === "pronto").length;
  const [verAgenda, setVerAgenda] = useState(false);
  const rotuloBotao = emCurso
    ? rotuloEnvio
    : isReal
      ? `Enviar a ${escolhidas.length} lista${escolhidas.length === 1 ? "" : "s"} real${escolhidas.length === 1 ? "" : "is"}`
      : "Enviar teste";

  return (
    <Dialog open={aberto} onOpenChange={(v) => { if (!emCurso) onAberto(v); }}>
      <DialogContent className="flex max-h-[90vh] w-[calc(100%-1.5rem)] max-w-[720px] flex-col gap-0 overflow-hidden p-0">
        <DialogHeader className="shrink-0 space-y-1 border-b border-border px-5 py-4 pr-12 sm:px-6">
          <div className="flex flex-wrap items-center gap-2">
            <DialogTitle className="text-[19px]">Enviar a edição #{numero}</DialogTitle>
            <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${
              isReal ? "bg-destructive/10 text-destructive" : "bg-estado-pronto-suave text-estado-pronto"
            }`}>
              {isReal ? "Envio real" : "Teste"}
            </span>
          </div>
          <DialogDescription className="text-[13px]">
            {isReal
              ? "Os subscritores das listas reais escolhidas vão receber o email."
              : "Só listas de teste — nada segue para subscritores."}
          </DialogDescription>
        </DialogHeader>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-4 sm:px-6">

        {revista && (
          <section className="rounded-xl border border-border bg-muted/30 px-3.5 py-2.5">
            <div className="flex items-center justify-between gap-3">
              <p className="text-[12px] font-bold text-muted-foreground">Prontidão</p>
              <span className={`text-[12px] font-semibold ${nProntos === verificacoes.length ? "text-estado-pronto" : "text-muted-foreground"}`}>
                {prontidaoQ.isPending && escolhidas.length > 0 ? "A verificar…" : `${nProntos} de ${verificacoes.length} prontos`}
              </span>
            </div>
            <ul className="mt-1 grid gap-x-4 sm:grid-cols-2">
              {verificacoes.map((v) => <ItemVerificacao key={v.titulo} {...v} />)}
            </ul>
            <div className="mt-2 flex flex-wrap gap-2 border-t border-border pt-2.5">
              <Button variant="outline" size="sm" type="button" onClick={() => abrirPrevia("edicao")}>
                <Globe /> Ver página web
              </Button>
              <Button variant="outline" size="sm" type="button" onClick={() => abrirPrevia("cronica")}>
                <FileText /> Ver crónica
              </Button>
              {!cronicaPublicada && (
                <Button type="button" size="sm" variant="ghost" disabled={aPublicarCronica || emCurso} onClick={publicarSoCronica}>
                  {aPublicarCronica && <Loader2 className="animate-spin" />}
                  {aPublicarCronica ? "A publicar…" : "Publicar só a crónica"}
                </Button>
              )}
            </div>
          </section>
        )}

        {problemas.length > 0 && (
          <div className="rounded-xl border border-estado-falta-borda bg-estado-falta-suave px-3.5 py-2.5">
            <p className="flex items-center gap-2 text-[13px] font-semibold text-estado-falta">
              <AlertTriangle size={15} /> {problemas.length} ponto(s) por rever
            </p>
            <ul className="mt-1 list-disc space-y-0.5 pl-5 text-[12.5px] text-muted-foreground">
              {problemas.map((p) => <li key={p}>{p}</li>)}
            </ul>
          </div>
        )}

        <section>
          <p className="mb-2 text-[12px] font-bold text-muted-foreground">Serviço de envio</p>
          <div role="radiogroup" aria-label="Serviço de envio" className="inline-flex rounded-lg border border-border bg-card p-0.5">
            {(["egoi", "brevo"] as const).map((f) => {
              const indisponivel = f === "brevo" && !temBrevo;
              return (
                <button
                  key={f} type="button" role="radio" aria-checked={fornecedor === f}
                  disabled={emCurso || indisponivel}
                  title={indisponivel ? "Adiciona uma lista Brevo em Definições para a usar" : undefined}
                  onClick={() => escolherFornecedor(f)}
                  className={`rounded-md px-3 py-1.5 text-[13px] font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
                    fornecedor === f ? "bg-foreground text-background" : "text-muted-foreground hover:bg-muted/50"
                  }`}
                >
                  {f === "brevo" ? "Brevo" : "E-goi"}
                </button>
              );
            })}
          </div>
          {!temBrevo && (
            <p className="mt-1 text-[11.5px] text-muted-foreground">A Brevo fica disponível quando houver uma lista Brevo activa em Definições.</p>
          )}
        </section>

        <section>
          <p className="mb-2 text-[12px] font-bold text-muted-foreground">Listas de destino</p>
          {activas.length === 0 && (
            <p className="text-[13px] text-muted-foreground">Não há listas activas {fornecedor === "brevo" ? "da Brevo" : "da E-goi"}. Configura-as em Definições.</p>
          )}
          <div className="grid gap-2 sm:grid-cols-2">
            {activas.map((l) => {
              const real = l.tipo === "real";
              const desactivar = (real && !isAdmin) || emCurso;
              const sel = listasSel.includes(l.id);
              return (
                <button
                  key={l.id} type="button" role="checkbox" aria-checked={sel} disabled={desactivar}
                  onClick={() => setListasSel((p) => p.includes(l.id) ? p.filter((x) => x !== l.id) : [...p, l.id])}
                  className={`flex min-w-0 items-center gap-2.5 rounded-lg border px-3 py-2 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-55 ${
                    sel
                      ? real ? "border-destructive/50 bg-destructive/5" : "border-estado-pronto bg-estado-pronto-suave"
                      : "border-border bg-card hover:bg-muted/40"
                  }`}
                >
                  {sel
                    ? <CheckCircle2 size={17} className={`shrink-0 ${real ? "text-destructive" : "text-estado-pronto"}`} />
                    : <Circle size={17} className="shrink-0 text-muted-foreground" />}
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13.5px] font-semibold text-foreground">{l.nome}</span>
                    <span className="flex items-center gap-1 text-[11px] text-muted-foreground">
                      {real ? <Radio size={11} /> : <TestTube2 size={11} />}
                      {real ? "Subscritores reais" : "Lista de teste"}
                      {real && !isAdmin && <Lock size={11} />}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
        </section>

        {isReal && (
          <label className="flex flex-wrap items-center gap-3 rounded-xl border border-destructive/30 bg-destructive/5 px-3.5 py-2.5">
            <span className="min-w-0 flex-1 text-[13px] font-semibold text-foreground">
              Escreve <span className="tabular-nums">{numero}</span> para confirmar o envio real
            </span>
            <input
              value={confirmNumero} onChange={(e) => setConfirmNumero(e.target.value)}
              inputMode="numeric" placeholder={String(numero)} aria-label="Número da edição"
              className="w-24 rounded-lg border border-input bg-background px-3 py-1.5 text-center text-[15px] tabular-nums"
            />
          </label>
        )}

        {progresso.length > 0 && (
          <section className="space-y-1.5" aria-live="polite">
            <div className="flex items-center justify-between gap-3 text-[12px] font-semibold text-muted-foreground">
              <span>{emCurso ? rotuloEnvio : `${concluidas} de ${progresso.length} listas concluídas`}</span>
              {esperaSeg !== null && <span>Pausa: {esperaSeg}s</span>}
            </div>
            <ul className="divide-y divide-border rounded-lg border border-border">
              {progresso.map((p) => (
                <li key={p.lista_id} className="flex items-center justify-between gap-2 px-3 py-2 text-[13px]">
                  <span className="truncate font-medium text-foreground">{p.lista_nome}</span>
                  <span className="flex shrink-0 items-center gap-2 text-muted-foreground">
                    {p.estado === "ok" && <><CheckCircle2 size={14} className="text-estado-pronto" /> Enviada</>}
                    {p.estado === "a_enviar" && <><Loader2 size={14} className="animate-spin" /> A enviar…</>}
                    {p.estado === "a_preparar" && <><Loader2 size={14} className="animate-spin" /> A preparar…</>}
                    {p.estado === "espera" && "Na fila do servidor"}
                    {p.estado === "erro" && (
                      <>
                        <span className="max-w-[180px] truncate text-destructive" title={p.erro}>{p.erro ?? "Falhou"}</span>
                        <Button type="button" size="sm" variant="outline" onClick={() => repetirLista.mutate(p.lista_id)} disabled={repetirLista.isPending}>
                          Repetir lista
                        </Button>
                      </>
                    )}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        )}

        {resultadoFinal && (
          <p className="rounded-xl border border-estado-pronto-borda bg-estado-pronto-suave px-3.5 py-2.5 text-[13px] font-semibold text-estado-pronto" role="status">
            <CheckCircle2 size={15} className="mr-1.5 inline" />
            {resultadoFinal}
          </p>
        )}
        {erro && <p className="rounded-xl bg-destructive/5 px-3.5 py-2.5 text-[13px] text-destructive" role="alert">{erro}</p>}

        {todosRigidos.length > 0 && (
          <div
            className={`rounded-xl border px-3.5 py-3 text-[13px] ${forcarBriefs && fixos.length === 0 ? "border-border bg-muted/40" : "border-destructive/35 bg-destructive/5"}`}
            role="alert"
          >
            <p className="font-semibold text-foreground">
              {forcarBriefs && fixos.length === 0
                ? (progresso.length > 0
                  ? "Enviada com avisos: estes Destaques ligam à notícia original (não é um erro)"
                  : "Vai enviar com pontos por resolver: estes Destaques vão ligar à notícia original")
                : pendentes.length > 0
                  ? `Falta resolver ${pendentes.reduce((n, g) => n + g.pontos.length, 0)} ${pendentes.reduce((n, g) => n + g.pontos.length, 0) === 1 ? "ponto" : "pontos"} em ${pendentes.length} ${pendentes.length === 1 ? "Destaque" : "Destaques"}`
                  : "Falta resolver antes de enviar"}
            </p>
            {pendentes.length > 0 && (
              <ul className="mt-2 space-y-2">
                {pendentes.map((g) => (
                  <li key={g.noticiaId || g.titulo} className="rounded-lg border border-border bg-card px-3 py-2">
                    <p className="font-semibold text-foreground">«{g.titulo}»</p>
                    <ul className="mt-1 space-y-1">
                      {g.pontos.map((pt) => (
                        <li key={pt.motivo} className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-muted-foreground">{pt.motivo}</span>
                          <Button type="button" size="sm" variant="outline" className="h-7 px-2.5 text-[12px]" onClick={() => irResolver(g.noticiaId)}>
                            {rotuloAccaoProntidao(pt.accao) ?? "Resolver"} →
                          </Button>
                        </li>
                      ))}
                    </ul>
                  </li>
                ))}
              </ul>
            )}
            {pendentes.length === 0 && forcaveis.length > 0 && (
              <ul className="mt-1 list-disc space-y-0.5 pl-5 text-muted-foreground">
                {forcaveis.map((m) => <li key={m}>{m}</li>)}
              </ul>
            )}
            {fixos.length > 0 && (
              <>
                <p className="mt-2 font-semibold text-destructive">Isto impede sempre o envio:</p>
                <ul className="mt-1 list-disc space-y-0.5 pl-5 text-destructive">
                  {fixos.map((m) => <li key={m}>{m}</li>)}
                </ul>
              </>
            )}
            {forcaveis.length > 0 && (
              <p className="mt-2 text-[12.5px] text-muted-foreground">
                Porque importa: um Destaque sem Brief pronto não tem página própria no site.
              </p>
            )}
            {forcaveis.length > 0 && (
              <div className="mt-2.5 flex flex-wrap items-center gap-2">
                {pendentes.length > 0 && (
                  <Button type="button" size="sm" variant="outline" onClick={() => irResolver(pendentes[0].noticiaId)}>
                    Abrir os Briefs da edição
                  </Button>
                )}
                {forcarBriefs ? (
                  <Button type="button" size="sm" variant="ghost" onClick={() => { setForcarBriefs(false); registar("Envio com pontos por resolver anulado."); }}>
                    Anular «enviar mesmo assim»
                  </Button>
                ) : (
                  <Button type="button" size="sm" variant="ghost" className="text-destructive hover:text-destructive" disabled={emCurso} onClick={() => setConfirmarForcar(true)}>
                    Enviar mesmo assim…
                  </Button>
                )}
              </div>
            )}
          </div>
        )}

        {registo.length > 0 && (
          <details className="rounded-lg border border-border bg-muted/30 px-3 py-2 text-[12.5px]">
            <summary className="cursor-pointer font-semibold text-muted-foreground">Registo do envio ({registo.length})</summary>
            <ul className="mt-1.5 max-h-32 space-y-0.5 overflow-y-auto" aria-live="polite">
              {registo.map((l, i) => (
                <li key={i} className={l.erro ? "text-destructive" : "text-foreground"}>
                  <span className="mr-2 tabular-nums text-muted-foreground">{l.hora}</span>{l.texto}
                </li>
              ))}
            </ul>
          </details>
        )}

        {verAgenda && (
          <div className="flex flex-wrap items-center gap-2 rounded-xl border border-border px-3.5 py-2.5">
            <CalendarClock size={15} className="text-muted-foreground" />
            <input
              type="datetime-local" value={agendarQuando} onChange={(e) => setAgendarQuando(e.target.value)}
              aria-label="Data e hora do envio"
              className="rounded-lg border border-input bg-background px-2.5 py-1.5 text-[13.5px]"
            />
            <Button
              type="button" size="sm" variant="outline"
              disabled={agendar.isPending || !agendarQuando || escolhidas.length === 0 || !numOk || bloqueioCurador}
              onClick={pedirAgendamento}
            >
              {agendar.isPending ? "A agendar…" : "Confirmar agendamento"}
            </Button>
          </div>
        )}
        </div>

        <div className="shrink-0 space-y-2 border-t border-border bg-card px-5 py-3.5 sm:px-6">
          {bloqueioCurador && (
            <p className="text-[12px] text-muted-foreground">Só um administrador pode fazer envios reais.</p>
          )}
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" variant="ghost" size="sm" onClick={() => setVerAgenda((v) => !v)} disabled={emCurso}>
              <CalendarClock /> {verAgenda ? "Esconder agenda" : "Agendar"}
            </Button>
            <div className="ml-auto flex gap-2">
              <Button type="button" variant="outline" disabled={emCurso} onClick={() => onAberto(false)}>Cancelar</Button>
              <Button
                type="button" disabled={!podeEnviar} onClick={pedirDisparo}
                variant={isReal ? "destructive" : "default"}
                className="min-w-[160px]"
              >
                {emCurso && <Loader2 className="animate-spin" />}
                {rotuloBotao}
              </Button>
            </div>
          </div>
          {emCurso && isReal && (
            <p className="text-[12px] text-muted-foreground">Podes fechar esta página — o servidor continua o envio.</p>
          )}
        </div>
        {avisosPendentes && (
          <AvisoChecklistModal
            itensEmFalta={avisos.map((a, i) => ({
              // chave única só para o React; o modal usa apenas o rótulo
              chave: `aviso-${i}` as ItemChecklist["chave"],
              verde: false,
              nivel: "ambar" as const,
              rotulo: a,
              destino: "",
            }))}
            onConfirmar={confirmarAvisos}
            onCancelar={() => setAvisosPendentes(null)}
          />
        )}
      {confirmarForcar && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-foreground/45 px-4" onClick={() => setConfirmarForcar(false)}>
          <div role="alertdialog" aria-modal="true" aria-label="Enviar mesmo assim" className="w-full max-w-lg rounded-xl border border-border bg-card p-6 shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <p className="text-[18px] font-semibold text-foreground">Enviar com Briefs por resolver?</p>
            <p className="mt-2 text-[14px] leading-relaxed text-muted-foreground">
              Os Destaques sem Brief pronto vão ligar diretamente à notícia original, como o Radar. Nada é publicado no site para eles. Os Briefs prontos seguem como habitualmente. Fica registado no histórico que enviou assim.
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setConfirmarForcar(false)}>Cancelar</Button>
              <Button type="button" variant="destructive" onClick={() => {
                setConfirmarForcar(false); setForcarBriefs(true);
                registar("Confirmado: enviar com Briefs por resolver (os Destaques afetados ligam à fonte).");
              }}>Sim, enviar mesmo assim</Button>
            </div>
          </div>
        </div>
      )}
      {confirmarPublicacao && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-foreground/45 px-4" onClick={() => setConfirmarPublicacao(false)}>
          <div role="alertdialog" aria-modal="true" className="w-full max-w-lg rounded-xl border border-border bg-card p-6 shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <p className="text-[18px] font-semibold text-foreground">Preparar e publicar antes do envio?</p>
            <p className="mt-2 text-[14px] leading-relaxed text-muted-foreground">
              A crónica será publicada ou atualizada e a página completa da edição ficará pública, mas fora dos motores de busca. Só depois de ambas responderem {isReal ? "será enviada a edição" : "será enviado o teste"}.
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => { setConfirmarPublicacao(false); registar("Cancelado antes de publicar."); }}>Cancelar</Button>
              <Button type="button" onClick={() => { setConfirmarPublicacao(false); registar("Publicação confirmada."); iniciarDisparo(); }}>Preparar e continuar</Button>
            </div>
          </div>
        </div>
      )}
      </DialogContent>
      {previa && (
        <PreVisualizarEdicao
          edicaoId={edicaoId}
          numero={numero}
          vistaInicial={previa}
          urlPublica={webPublica && base ? `${base}/edicoes/${numero}` : undefined}
          urlCronica={urlCronica || undefined}
          cronicaRascunho={!!urlCronica && !cronicaPublicada}
          onClose={fecharPrevia}
        />
      )}
    </Dialog>
  );
}

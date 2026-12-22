"use client";
import type Anthropic from "@anthropic-ai/sdk";
import { ArrowUp, Map as MapIcon, RotateCcw, Sparkle, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Directions } from "@/components/Directions";
import { PlaceRow } from "@/components/PlaceCard";
import { Spinner, toast } from "@/components/ui";
import { answer, type Answer } from "@/lib/answers";
import { currencyOf } from "@/lib/currency";
import { handoff } from "@/lib/handoff";
import { parseIntent } from "@/lib/intents";
import { describe, read, snapshot, write, WRITES } from "@/lib/copilot-tools";
import { getTrip, undoTrip } from "@/lib/store";
import { applyRoute, routeFit } from "@/lib/tripops";
import type { Trip } from "@/lib/types";

type Msg = Anthropic.Beta.BetaMessageParam;
type Call = Anthropic.Beta.BetaToolUseBlock;
interface Line { who: "user" | "ai" | "error" | "done"; text: string; undo?: number; data?: Answer }
const DOING: Record<string, string> = { get_trip: "Revisando tu viaje", find_ideas: "Buscando lugares", find_nearby: "Mirando qué hay cerca", search_place: "Buscando el lugar", get_weather: "Consultando el tiempo", get_routes: "Comparando rutas", convert_currency: "Consultando el cambio", get_transport_cost: "Sumando trayectos" };
const SMART = ["No quiero caminar tanto", "Quiero una tarde libre"];

export function Copilot({ trip, day }: { trip: Trip; day: number }) {
  const [open, setOpen] = useState(false), [lines, setLines] = useState<Line[]>([]), [busy, setBusy] = useState(""), [text, setText] = useState(""), [config, setConfig] = useState(false);
  const [ask, setAsk] = useState<{ items: string[]; answer: (ok: boolean) => void }>();
  const history = useRef<Msg[]>([]), log = useRef<HTMLDivElement>(null), input = useRef<HTMLInputElement>(null), run = useRef(0), primed = useRef(false);
  const add = (l: Line) => setLines((x) => [...x, l]);
  useEffect(() => { log.current?.scrollTo({ top: 1e9, behavior: "smooth" }); }, [lines, ask, busy]);
  useEffect(() => { if (open) input.current?.focus(); }, [open]);

  const reset = () => { run.current++; ask?.answer(false); history.current = []; primed.current = false; setLines([]); setAsk(undefined); setBusy(""); setConfig(false); };

  const execute = async (calls: Call[], mine: number): Promise<Anthropic.Beta.BetaToolResultBlockParam[]> => {
    const out = new Map<string, Anthropic.Beta.BetaToolResultBlockParam>();
    const put = (c: Call, v: unknown, bad = false) => out.set(c.id, { type: "tool_result", tool_use_id: c.id, content: typeof v === "string" ? v : JSON.stringify(v), is_error: bad });
    await Promise.all(calls.filter((c) => !WRITES.has(c.name)).map(async (c) => { setBusy(DOING[c.name] ?? "Consultando"); try { put(c, await read(trip.id, c.name, c.input as Record<string, unknown>)); } catch (e) { put(c, (e as Error).message, true); } }));
    const valid: { c: Call; t: string }[] = [];
    for (const c of calls) if (WRITES.has(c.name)) try { valid.push({ c, t: describe(trip.id, c.name, c.input as Record<string, unknown>) }); } catch (e) { put(c, (e as Error).message, true); }
    if (valid.length) {
      setBusy("");
      const ok = await new Promise<boolean>((answer) => setAsk({ items: valid.map((v) => v.t), answer }));
      setAsk(undefined);
      if (mine !== run.current) return [];
      let n = 0;
      for (const { c } of valid) if (!ok) put(c, "La persona ha descartado este cambio.", true); else try { put(c, write(trip.id, c.name, c.input as Record<string, unknown>)); n++; } catch (e) { put(c, (e as Error).message, true); }
      add({ who: "done", text: ok ? `${n} ${n === 1 ? "cambio aplicado" : "cambios aplicados"}` : "Propuesta descartada", undo: n || undefined });
    }
    return calls.map((c) => out.get(c.id)!);
  };

  const send = async (q: string) => {
    const t = q.trim();
    if (!t || busy || ask) return;
    const mine = ++run.current;
    setText(""); setConfig(false); add({ who: "user", text: t }); setBusy("Pensando");
    // Cambio, rutas, billetes y gasto se responden con datos, sin modelo ni credencial.
    const now = getTrip(trip.id)!, intent = parseIntent(t, currencyOf(now.brief.stops[now.days[day].stop].city.cc));
    if (intent) {
      try { const a = await answer(now, day, intent); if (mine !== run.current) return; add({ who: "ai", text: a.text, data: a }); history.current = [...history.current, { role: "user", content: t }, { role: "assistant", content: a.text }]; }
      catch (e) { if (mine === run.current) add({ who: "error", text: (e as Error).message }); }
      if (mine === run.current) setBusy("");
      return;
    }
    // El historial solo crece: si algo falla a medias, se conserva el último estado completo.
    const first = !primed.current, work: Msg[] = [...history.current, { role: "user", content: first ? `<viaje>${JSON.stringify(snapshot(getTrip(trip.id)!))}</viaje>\nLa persona está viendo el día ${day}.\n\n${t}` : `(Viendo el día ${day}; el viaje puede haber cambiado, consúltalo si importa.)\n\n${t}` }];
    try {
      for (let i = 0; ; i++) {
        if (i === 12) throw new Error("La petición necesita demasiados pasos. Divídela en partes.");
        const r = await fetch("/api/copilot", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ messages: work }) }).catch(() => { throw new Error("Sin conexión. El copiloto necesita red."); });
        const d = (await r.json().catch(() => ({ error: "Respuesta no válida." }))) as { content: Anthropic.Beta.BetaContentBlock[]; stop_reason: string; error?: string; code?: string };
        if (mine !== run.current) return;
        if (d.code === "config") { setConfig(true); setBusy(""); return; }
        if (!r.ok) throw new Error(d.error);
        const said = d.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("").trim();
        if (d.stop_reason === "tool_use") {
          if (said) add({ who: "ai", text: said });
          const results = await execute(d.content.filter((b): b is Call => b.type === "tool_use"), mine);
          if (mine !== run.current) return;
          work.push({ role: "assistant", content: d.content as Anthropic.Beta.BetaContentBlockParam[] }, { role: "user", content: results });
          setBusy("Pensando");
          continue;
        }
        if (d.stop_reason !== "end_turn") throw new Error(d.stop_reason === "refusal" ? "No puedo ayudar con esa petición." : "La respuesta ha quedado incompleta. Inténtalo de nuevo.");
        work.push({ role: "assistant", content: d.content as Anthropic.Beta.BetaContentBlockParam[] });
        history.current = work; primed.current = true;
        add({ who: "ai", text: said || "Hecho." });
        break;
      }
    } catch (e) { if (mine === run.current) add({ who: "error", text: (e as Error).message }); }
    if (mine === run.current) setBusy("");
  };

  const cur = trip.brief.currency, local = currencyOf(trip.brief.stops[trip.days[day].stop].city.cc), next = trip.days[day].items.find((i) => i.place && !i.done);
  const ideas = [...(next ? [`¿Cómo llego a ${next.title}?`] : []), "¿Cuánto gastaré en transporte?", ...(local && local !== cur ? [`¿Cuánto son 10 ${local} en ${cur}?`] : []), ...SMART];
  if (!open) return <button className="fab no-print" aria-label="Copiloto" title="Copiloto" onClick={() => setOpen(true)}><Sparkle size={22} strokeWidth={1.8} /></button>;
  return (
    <section className="copilot no-print" aria-label="Copiloto de viaje" onKeyDown={(e) => e.key === "Escape" && setOpen(false)}>
      <div className="row between" style={{ padding: "12px 10px 4px 20px" }}><h2 style={{ fontSize: "1.1rem" }}>Copiloto</h2><div className="row" style={{ gap: 0 }}><button className="icon-btn" aria-label="Nueva conversación" onClick={reset}><RotateCcw size={17} /></button><button className="icon-btn" aria-label="Cerrar" onClick={() => setOpen(false)}><X size={19} /></button></div></div>
      <div className="log" ref={log} aria-live="polite">
        {!lines.length && <><p className="muted">Nada cambia sin tu permiso.</p><div className="stack" style={{ gap: 8, justifyItems: "start" }}>{ideas.map((i) => <button key={i} className="chip" style={{ whiteSpace: "normal" }} onClick={() => void send(i)}>{i}</button>)}</div></>}
        {lines.map((l, i) => l.who === "done" ? <p key={i} className="row between small muted"><span className={l.undo ? "tag ok" : "tag"}>{l.text}</span>{l.undo && i === lines.findLastIndex((x) => x.undo) && <button className="link" onClick={() => { for (let k = 0; k < l.undo!; k++) undoTrip(trip.id); setLines((x) => x.map((y, j) => (j === i ? { ...y, undo: undefined, text: "Cambios deshechos" } : y))); toast("Cambios deshechos"); }}>Deshacer</button>}</p> : <div key={i} className={l.who === "error" ? "note bad" : `msg ${l.who}`}>{l.text}{l.data?.places?.map((p) => <PlaceRow key={p.id} p={p} near={l.data!.near} />)}{l.data?.route && <RouteCard trip={trip} r={l.data.route} />}</div>)}
        {config && <div className="note warn stack"><b>La IA no está activada</b><span>Puedo responder sin ella a rutas, cambio de moneda, billetes, abonos y gasto en transporte.</span>{["localhost", "127.0.0.1"].includes(location.hostname) && <span>Para lo demás, en el equipo que ejecuta Loxo, inicia sesión con <code>ant auth login</code>, o crea un archivo <code>.env.local</code> con <code>ANTHROPIC_API_KEY=…</code>. Después, reinicia el servidor.</span>}</div>}
        {ask && <div className="proposal"><b>¿Aplico estos cambios?</b><ul style={{ paddingLeft: 18 }}>{ask.items.map((t, i) => <li key={i}>{t}</li>)}</ul><div className="row"><button className="btn primary sm" autoFocus onClick={() => ask.answer(true)}>Aplicar</button><button className="btn sm" onClick={() => ask.answer(false)}>Descartar</button></div></div>}
        {busy && <p className="row small muted" role="status"><Spinner size={16} /> {busy}</p>}
      </div>
      <form className="row" style={{ padding: 14, gap: 8 }} onSubmit={(e) => { e.preventDefault(); void send(text); }}><input ref={input} className="input" aria-label="Mensaje para el copiloto" placeholder="Pregunta o pide un cambio" value={text} maxLength={2000} onChange={(e) => setText(e.target.value)} /><button className="btn primary" style={{ padding: 0, width: 46, flex: "none", minHeight: 46 }} aria-label="Enviar" disabled={!text.trim() || !!busy || !!ask}><ArrowUp size={20} /></button></form>
    </section>
  );
}

/** Rutas comparadas dentro de la conversación. Guardarlas en el viaje siempre es decisión de la persona. */
function RouteCard({ trip, r }: { trip: Trip; r: NonNullable<Answer["route"]> }) {
  const router = useRouter(), [done, setDone] = useState(false), fit = routeFit(trip, r.day, r.from, r.to), d = trip.days[r.day];
  return (
    <div style={{ marginTop: 12, whiteSpace: "normal" }}>
      <Directions from={r.from} to={r.to} date={d.date} minutes={r.minutes} tz={trip.brief.stops[d.stop].city.tz} order={r.sort} first={r.mode}
        action={fit && !done ? { label: fit === "nuevo" ? "Añadir al viaje" : "Usar en el itinerario", run: (leg) => { applyRoute(trip.id, r.day, r.from, r.to, leg); setDone(true); toast("Ruta en tu itinerario", { label: "Deshacer", run: () => { undoTrip(trip.id); setDone(false); } }); } } : undefined} />
      <button className="btn plain" onClick={() => { handoff.place = r.to; handoff.route = true; router.push(`/mapa?lat=${r.to.lat.toFixed(5)}&lon=${r.to.lon.toFixed(5)}`); }}><MapIcon size={17} strokeWidth={1.8} /> Ver en el mapa</button>
    </div>
  );
}

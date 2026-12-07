"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Activity, AlertTriangle, ArrowUpRight, CheckCircle2, ClipboardList, Layers3, RefreshCw, Search, Shield } from "lucide-react";
import { useAppStore } from "@/store/appStore";
import type { FounderQueueState, FounderSnapshot } from "@/lib/founder-dashboard/types";

const STATE_ORDER = ["queued", "running", "blocked", "completed"] as const;
const QUEUE_STATE = {
  queued: { label: "In wachtrij", color: "bg-slate-400/10 text-slate-300" },
  running: { label: "Loopt", color: "bg-sky-400/10 text-sky-300" },
  blocked: { label: "Geblokkeerd", color: "bg-amber-400/10 text-amber-300" },
  completed: { label: "Afgerond", color: "bg-emerald-400/10 text-emerald-300" },
} satisfies Record<FounderQueueState, { label: string; color: string }>;
const DIVISION_STATUS = { active: "Actief", paused: "Gepauzeerd", inactive: "Inactief", unconfigured: "Niet ingericht" } as const;
const RUNTIME_STATUS = { online: "Online", stale: "Verouderd signaal", offline: "Offline" } as const;
const STOP_STATUS = { running: "Uit", paused: "Actief", unverified: "Niet bevestigd" } as const;
const PRIORITIES: Record<string, string> = { low: "Laag", medium: "Normaal", normal: "Normaal", high: "Hoog", critical: "Kritiek", urgent: "Dringend" };
const inputClass = "min-h-10 w-full rounded-lg border border-white/[0.12] bg-surface-2 px-3 text-sm text-text-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent-cyan";
const actionClass = "inline-flex min-h-10 items-center justify-center gap-2 rounded-lg border border-white/[0.12] px-3 text-sm font-medium text-text-primary hover:bg-white/[0.06] focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent-cyan disabled:opacity-50";
const panelClass = "rounded-xl border border-white/[0.08] bg-surface-1 p-4 sm:p-5";
const dateFormatter = new Intl.DateTimeFormat("nl-NL", { dateStyle: "short", timeStyle: "short", timeZone: "Europe/Amsterdam" });

function dateLabel(value: string) {
  const timestamp = new Date(value);
  return Number.isNaN(timestamp.getTime()) ? "Onbekend" : dateFormatter.format(timestamp);
}

function StateBadge({ state }: { state: FounderQueueState }) {
  const { label, color } = QUEUE_STATE[state];
  return <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-medium ${color}`}>{label}</span>;
}

export function FounderOperations() {
  const setActiveView = useAppStore((store) => store.setActiveView);
  const [snapshot, setSnapshot] = useState<FounderSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [status, setStatus] = useState<FounderQueueState | "all">("all");
  const [division, setDivision] = useState("all");
  const [search, setSearch] = useState("");
  const request = useRef<AbortController | null>(null);

  const refresh = useCallback(async () => {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setLoading(true);
    setError(false);
    try {
      const response = await fetch("/api/company/command-center", { cache: "no-store", signal: controller.signal });
      if (!response.ok) throw new Error("Status niet beschikbaar");
      const data = await response.json() as FounderSnapshot;
      if (!controller.signal.aborted) setSnapshot(data);
    } catch {
      if (!controller.signal.aborted) setError(true);
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") void refresh();
    }, 30_000);
    return () => {
      window.clearInterval(timer);
      request.current?.abort();
    };
  }, [refresh]);

  const queueItems = useMemo(() => {
    const query = search.trim().toLocaleLowerCase("nl");
    return (snapshot?.queue.items ?? []).filter((item) =>
      (status === "all" || item.state === status) &&
      (division === "all" || (division === "unassigned" ? item.division === null : item.division === division)) &&
      (!query || [item.title, item.team, item.divisionName ?? "", item.reason ?? ""].some((text) => text.toLocaleLowerCase("nl").includes(query))),
    );
  }, [snapshot, status, division, search]);

  const divisions = snapshot?.divisions ?? [];
  const selectedDivision = divisions.find((item) => item.slug === division);
  const counts = selectedDivision?.counts ?? snapshot?.queue.counts;
  const total = counts ? STATE_ORDER.reduce((sum, state) => sum + counts[state], 0) : 0;
  const queueTotal = snapshot?.queue.total ?? 0;
  const filtersActive = status !== "all" || division !== "all" || search.trim() !== "";

  function selectDivision(slug: string) {
    setDivision(slug);
    setStatus("all");
    setSearch("");
    document.getElementById("founder-queue-heading")?.focus();
  }

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-6xl space-y-5 px-4 py-6 md:px-8">
        <header className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-widest text-accent-cyan">MioOS · Operaties</p>
            <h1 className="mt-1 text-2xl font-semibold tracking-tight text-text-primary sm:text-3xl">Founder-dashboard</h1>
            <p className="mt-1 text-sm text-text-secondary">Wat wacht op jou, wat loopt en wat zit vast.</p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            {snapshot && <span className="text-xs text-text-secondary">Bijgewerkt: {dateLabel(snapshot.generatedAt)}</span>}
            <button type="button" onClick={() => void refresh()} disabled={loading} className={actionClass}>
              <RefreshCw aria-hidden="true" size={15} className={loading ? "motion-safe:animate-spin" : ""} />
              {loading ? "Vernieuwen…" : "Vernieuwen"}
            </button>
          </div>
        </header>

        {error && <p role="alert" className="rounded-lg border border-amber-400/20 bg-amber-400/10 px-4 py-3 text-sm text-amber-200">
          {snapshot ? "Vernieuwen mislukt. Je ziet de laatst geladen gegevens." : "Het dashboard kon niet worden geladen. Probeer opnieuw met Vernieuwen."}
        </p>}
        {loading && !snapshot && <p className={`${panelClass} text-sm text-text-secondary`} role="status">Dashboard wordt geladen…</p>}

        {snapshot && <>
          <section aria-labelledby="founder-decisions-heading" className={panelClass}>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 id="founder-decisions-heading" className="flex items-center gap-2.5 text-lg font-semibold text-text-primary">
                  <ClipboardList aria-hidden="true" className="text-accent-cyan" size={18} />
                  Vandaag beslissen
                  <span className="rounded-full bg-cyan-400/10 px-2 py-0.5 text-xs font-semibold text-cyan-300">{snapshot.approvals.total}</span>
                </h2>
                <p className="mt-1 text-sm text-text-secondary">Werk dat pas verder mag na jouw akkoord.</p>
              </div>
              <button type="button" className={actionClass} onClick={() => setActiveView("decide")}>
                Open beslissingen <ArrowUpRight aria-hidden="true" size={14} />
              </button>
            </div>
            {snapshot.approvals.items.length > 0 ? (
              <ul className="mt-3 divide-y divide-white/[0.06]">
                {snapshot.approvals.items.map((item) => (
                  <li key={item.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-3">
                    <div className="min-w-0">
                      <p className="break-words text-sm font-medium text-text-primary">{item.title}</p>
                      <p className="mt-1 text-xs text-text-secondary">
                        {[divisions.find((entry) => entry.slug === item.division)?.name ?? item.division ?? "Geen divisie", item.team, dateLabel(item.createdAt)].filter(Boolean).join(" · ")}
                      </p>
                    </div>
                    <span className="rounded-full bg-white/[0.07] px-2.5 py-1 text-xs text-text-secondary">
                      Prioriteit: {PRIORITIES[item.priority] ?? item.priority}
                    </span>
                  </li>
                ))}
              </ul>
            ) : <p className="mt-4 flex items-center gap-2 text-sm text-text-secondary"><CheckCircle2 size={16} aria-hidden="true" /> Geen open beslissingen.</p>}
            {snapshot.approvals.total > snapshot.approvals.items.length && <p className="mt-2 text-xs text-text-secondary">
              {snapshot.approvals.items.length} van {snapshot.approvals.total} beslissingen getoond. Open Beslissingen voor de rest.
            </p>}
          </section>

          <section aria-labelledby="founder-status-heading" className={panelClass}>
            <h2 id="founder-status-heading" className="flex items-center gap-2.5 text-lg font-semibold text-text-primary">
              <Activity aria-hidden="true" className="text-accent-cyan" size={18} /> Systeemstatus
            </h2>
            <dl className="mt-4 grid gap-3 sm:grid-cols-2">
              <div className="rounded-lg border border-white/[0.06] bg-surface px-3 py-3">
                <dt className="flex items-center gap-2 text-sm text-text-secondary"><Shield size={15} aria-hidden="true" /> Noodstop</dt>
                <dd className={`mt-1 text-sm font-semibold ${snapshot.stopState === "running" ? "text-text-primary" : "text-amber-300"}`}>{STOP_STATUS[snapshot.stopState]}</dd>
              </div>
              <div className="rounded-lg border border-white/[0.06] bg-surface px-3 py-3">
                <dt className="flex items-center gap-2 text-sm text-text-secondary"><Activity size={15} aria-hidden="true" /> Worker</dt>
                <dd className={`mt-1 text-sm font-semibold ${snapshot.runtime.state === "online" ? "text-emerald-300" : "text-amber-300"}`}>{RUNTIME_STATUS[snapshot.runtime.state]}</dd>
                {snapshot.runtime.lastHeartbeat && <dd className="mt-1 text-xs text-text-secondary">Laatste signaal: {dateLabel(snapshot.runtime.lastHeartbeat)}</dd>}
              </div>
            </dl>
          </section>

          <section aria-labelledby="founder-divisions-heading" className={panelClass}>
            <h2 id="founder-divisions-heading" className="flex items-center gap-2.5 text-lg font-semibold text-text-primary">
              <Layers3 aria-hidden="true" className="text-accent-cyan" size={18} /> Divisies
            </h2>
            <p className="mt-1 text-sm text-text-secondary">Kies een divisie om alleen haar wachtrij te bekijken.</p>
            <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {divisions.map((item) => (
                <button key={item.slug} type="button" aria-pressed={division === item.slug} onClick={() => selectDivision(item.slug)}
                  className={`min-w-0 rounded-lg border px-3 py-3 text-left hover:bg-white/[0.06] focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent-cyan ${division === item.slug ? "border-cyan-400/40 bg-cyan-400/[0.06]" : "border-white/[0.06] bg-surface"}`}>
                  <p className="break-words text-sm font-semibold text-text-primary">{item.name}</p>
                  <p className="mt-1 text-xs text-text-secondary">{DIVISION_STATUS[item.status]}</p>
                  <p className="mt-3 text-xs leading-relaxed text-text-secondary">{item.counts.running} loopt · {item.counts.queued} wacht · {item.counts.blocked} vast</p>
                </button>
              ))}
            </div>
          </section>

          <section aria-labelledby="founder-queue-heading" className={panelClass}>
            <h2 tabIndex={-1} id="founder-queue-heading" className="flex scroll-m-4 items-center gap-2.5 text-lg font-semibold text-text-primary">
              <Layers3 aria-hidden="true" className="text-accent-cyan" size={18} /> Wachtrij
            </h2>
            <p className="mt-1 text-sm text-text-secondary">Bekijk werk per status, divisie en team.</p>
            <div role="group" aria-label="Filter op werkstatus" className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-5">
              {(["all", ...STATE_ORDER] as const).map((state) => {
                const label = state === "all" ? "Alles" : QUEUE_STATE[state].label;
                const count = state === "all" ? total : counts?.[state] ?? 0;
                return <button key={state} type="button" aria-pressed={status === state} onClick={() => setStatus(state)}
                  className={`rounded-lg border p-2.5 text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent-cyan ${status === state ? "border-cyan-400/40 bg-cyan-400/[0.06]" : "border-white/[0.06] bg-surface hover:bg-white/[0.06]"}`}>
                  <span className="block text-xs text-text-secondary">{label}</span>
                  {division !== "unassigned" && <span className="mt-1 block text-lg font-semibold tabular-nums text-text-primary">{count}</span>}
                </button>;
              })}
            </div>
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <label className="grid gap-1.5 text-xs font-medium text-text-secondary">
                Divisie
                <select value={division} onChange={(event) => setDivision(event.target.value)} className={inputClass}>
                  <option value="all">Alle divisies</option>
                  {divisions.map((item) => <option key={item.slug} value={item.slug}>{item.name}</option>)}
                  <option value="unassigned">Niet toegewezen</option>
                </select>
              </label>
              <label className="grid gap-1.5 text-xs font-medium text-text-secondary">
                Zoek taak, team of blokkade
                <span className="relative">
                  <Search aria-hidden="true" size={16} className="pointer-events-none absolute left-3 top-3 text-text-secondary" />
                  <input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Bijv. Discovery" className={`${inputClass} pl-9`} />
                </span>
              </label>
            </div>
            <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
              <p role="status" className="text-xs text-text-secondary">{queueItems.length} getoond{!filtersActive ? ` van ${queueTotal}` : ""}</p>
              {filtersActive && <button type="button" className="text-xs text-cyan-300 underline underline-offset-2" onClick={() => {setDivision("all"); setStatus("all"); setSearch("");}}>Wis filters</button>}
            </div>
            {queueTotal > snapshot.queue.items.length && <p className="mt-2 text-xs text-text-secondary">Tellingen per status en filters gebruiken de {snapshot.queue.items.length} geladen taken van in totaal {queueTotal}.</p>}
            {queueItems.length > 0 ? <ul className="mt-2 divide-y divide-white/[0.06]">
              {queueItems.map((item) => (
                <li key={item.id} className="flex flex-wrap items-start justify-between gap-2 py-3">
                  <div className="min-w-0 flex-1 basis-52">
                    <p className="break-words text-sm font-medium text-text-primary">{item.title}</p>
                    <p className="mt-1 text-xs text-text-secondary">{[item.divisionName ?? "Niet toegewezen", item.team, dateLabel(item.updatedAt)].filter(Boolean).join(" · ")}</p>
                    {item.reason && <p className="mt-1.5 flex items-start gap-1.5 break-words text-xs text-amber-300"><AlertTriangle aria-hidden="true" size={13} className="mt-0.5 shrink-0" /><span className="min-w-0">{item.reason}</span></p>}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {item.priority && item.priority !== "medium" && item.priority !== "normal" &&
                      <span className="text-xs text-text-secondary">{PRIORITIES[item.priority] ?? item.priority}</span>}
                    <StateBadge state={item.state} />
                  </div>
                </li>
              ))}
            </ul> : <p className="mt-4 rounded-lg border border-dashed border-white/[0.10] px-3 py-4 text-sm text-text-secondary">
              {filtersActive ? "Geen taken die bij deze filters passen." : "Er staan nog geen taken in de wachtrij."}
            </p>}
          </section>
        </>}
      </div>
    </div>
  );
}

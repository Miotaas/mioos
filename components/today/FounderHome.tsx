"use client";

import {useState} from "react";
import {Activity,AlertTriangle,ArrowUpRight,CheckCheck,ChevronRight,Clock3,Layers3,NotebookText,RefreshCw,Shield} from "lucide-react";
import {useAppStore} from "@/store/appStore";
import {useFounderSnapshot} from "@/components/company/useFounderSnapshot";
import {TodayView} from "./TodayView";
import type {FounderQueueState,FounderSnapshot} from "@/lib/founder-dashboard/types";

const panel="min-w-0 rounded-2xl border border-white/[0.09] bg-surface-1";
const button="inline-flex min-h-9 items-center justify-center gap-1.5 rounded-lg border border-white/[0.12] px-3 text-xs font-medium text-text-secondary hover:bg-white/[0.08] hover:text-text-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent-cyan";
const detail="inline-flex min-h-9 items-center gap-1 rounded px-1 text-xs font-semibold text-cyan-300 hover:text-cyan-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent-cyan";
const clock=new Intl.DateTimeFormat("nl-NL",{hour:"2-digit",minute:"2-digit",timeZone:"Europe/Amsterdam"});
const tone={
  queued:"text-slate-300 bg-slate-400/10",running:"text-cyan-200 bg-cyan-400/10",
  blocked:"text-amber-200 bg-amber-400/10",completed:"text-emerald-200 bg-emerald-400/10",
};
const label:Record<FounderQueueState,string>={queued:"Wacht",running:"Loopt",blocked:"Geblokkeerd",completed:"Afgerond"};
const divisionLabels={active:"Actief",paused:"Gepauzeerd",inactive:"Inactief",unconfigured:"Niet ingericht"};
const riskLabels:Record<string,string>={critical:"Kritiek",high:"Hoog",medium:"Normaal",low:"Laag"};

function SystemLine({data}:{data:FounderSnapshot}) {
  const stop=data.stopState==="running"?"Noodstop uit":data.stopState==="paused"?"Noodstop actief":"Noodstop niet bevestigd";
  const worker=data.runtime.state==="online"?"Worker online":data.runtime.state==="stale"?"Laatste signaal verouderd":"Worker offline";
  const attention=data.stopState!=="running"||data.runtime.state!=="online";
  return <div className={`mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs ${attention?"text-amber-200":"text-emerald-200"}`}>
    <span className="inline-flex items-center gap-1.5"><Shield size={14} aria-hidden="true"/>{stop}</span>
    <span className="inline-flex items-center gap-1.5"><Activity size={14} aria-hidden="true"/>{worker}</span>
  </div>;
}

export function FounderHome() {
  const {snapshot,loading,error,refresh}=useFounderSnapshot();
  const setActiveView=useAppStore(s=>s.setActiveView);
  const [briefing,setBriefing]=useState(false);
  if(briefing)return <div className="flex h-full flex-col overflow-hidden">
    <div className="shrink-0 border-b border-white/[0.08] px-4 py-2"><button type="button" className={button} onClick={()=>setBriefing(false)}>Terug naar Start</button></div>
    <div className="min-h-0 flex-1"><TodayView/></div>
  </div>;

  const queue=snapshot?.queue;
  const counts=queue?.counts;
  const visibleJobs=queue?.items.filter(task=>task.state!=="completed").slice(0,3)??[];
  const totalsArePartial=queue?queue.total>queue.items.length:false;
  const notices=[
    {name:"Jouw akkoord",value:snapshot?.approvals.total,tint:"text-amber-200",view:"decide" as const},
    {name:"Geblokkeerd",value:counts?.blocked,tint:"text-amber-200",view:"company" as const},
    {name:"Loopt nu",value:counts?.running,tint:"text-cyan-200",view:"company" as const},
    {name:"In wachtrij",value:counts?.queued,tint:"text-text-primary",view:"company" as const},
  ];
  return <div className="h-full overflow-y-auto">
    <div className="mx-auto max-w-[1400px] space-y-3 px-3 py-3 sm:px-6 sm:py-5">
      <header className={`${panel} relative overflow-hidden px-4 py-3 sm:px-5 sm:py-4`}>
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top_right,rgba(56,189,248,0.12),transparent_60%)]"/>
        <div className="relative flex flex-wrap items-start justify-between gap-2">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-cyan-300">MioOS · Operaties</p>
            <h1 className="mt-0.5 text-2xl font-semibold tracking-tight text-text-primary sm:text-3xl">Start</h1>
            {snapshot?<SystemLine data={snapshot}/>:<p className="mt-2 text-xs text-text-secondary">Systeemstatus nog niet beschikbaar</p>}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {snapshot&&<span className="hidden text-[11px] text-text-secondary md:inline">{error?"Laatst geladen":"Bijgewerkt"} {clock.format(new Date(snapshot.generatedAt))}</span>}
            <button type="button" className={button} onClick={()=>setBriefing(true)}><NotebookText size={14} aria-hidden="true"/> Briefing</button>
            <button type="button" className={button} disabled={loading} onClick={()=>void refresh()} aria-label="Startscherm vernieuwen" title="Vernieuwen"><RefreshCw size={14} aria-hidden="true"/></button>
          </div>
        </div>
      </header>

      {error&&<p role="alert" className="rounded-lg border border-amber-400/20 bg-amber-400/10 px-3 py-2 text-xs text-amber-200">
        {snapshot?"Vernieuwen lukt niet. Je ziet de laatst geladen stand.":"Start kon niet worden geladen. Gebruik Vernieuwen om het opnieuw te proberen."}
      </p>}
      <section aria-label="Kerncijfers" className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {notices.map(metric=><button type="button" key={metric.name} onClick={()=>setActiveView(metric.view)}
          className={`${panel} flex min-h-16 items-center justify-between gap-2 px-3 py-2 text-left hover:bg-white/[0.06] focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent-cyan sm:px-4`}>
          <span><span className={`block text-xl font-semibold leading-none tabular-nums ${metric.value?metric.tint:"text-text-primary"}`}>{metric.value??"–"}</span><span className="mt-1 block text-xs text-text-secondary">{metric.name}</span></span><ChevronRight size={14} aria-hidden="true" className="shrink-0 text-text-secondary"/>
        </button>)}
      </section>

      <div className="grid gap-3 lg:grid-cols-2">
        <section className={panel} aria-labelledby="home-decisions">
          <div className="flex items-center justify-between gap-2 border-b border-white/[0.07] px-3 py-2.5 sm:px-4">
            <h2 id="home-decisions" className="flex items-center gap-1.5 text-sm font-semibold text-text-primary"><CheckCheck aria-hidden="true" className="text-amber-200" size={16}/> Jij beslist</h2>
            <button type="button" className={detail} onClick={()=>setActiveView("decide")}>Alle beslissingen <ArrowUpRight size={13} aria-hidden="true"/></button>
          </div>
          {snapshot?.approvals.items.length ? <ul className="divide-y divide-white/[0.06] px-3 sm:px-4">
            {snapshot.approvals.items.slice(0,3).map(item=><li key={item.id} className="flex min-h-[50px] items-center justify-between gap-2 py-2">
              <div className="min-w-0">
                <p title={item.title} className="truncate text-sm font-medium text-text-primary">{item.title}</p>
                <p className="truncate text-xs text-text-secondary">{[item.division??"Geen divisie",item.team].filter(Boolean).join(" · ")}</p>
              </div>
              <span className={`shrink-0 rounded-full px-2 py-1 text-[11px] ${item.riskLevel==="critical"||item.riskLevel==="high"?"bg-amber-400/10 text-amber-200":"bg-white/[0.07] text-text-secondary"}`}>{riskLabels[item.riskLevel]??item.riskLevel}</span>
            </li>)}
          </ul>:<p className="px-3 py-4 text-sm text-text-secondary sm:px-4">{snapshot?"Geen open beslissingen.":loading?"Beslissingen laden…":"Beslissingen niet beschikbaar."}</p>}
        </section>

        <section className={panel} aria-labelledby="home-queue">
          <div className="flex items-center justify-between gap-2 border-b border-white/[0.07] px-3 py-2.5 sm:px-4">
            <h2 id="home-queue" className="flex items-center gap-1.5 text-sm font-semibold text-text-primary"><Clock3 aria-hidden="true" className="text-cyan-200" size={16}/> Werk in de pijplijn</h2>
            <button type="button" className={detail} onClick={()=>setActiveView("company")}>Hele wachtrij <ArrowUpRight size={13} aria-hidden="true"/></button>
          </div>
          {visibleJobs.length?<ul className="divide-y divide-white/[0.06] px-3 sm:px-4">
            {visibleJobs.map(item=><li key={item.id} className="flex min-h-[50px] items-center justify-between gap-2 py-2">
              <div className="min-w-0">
                <p title={item.title} className="truncate text-sm font-medium text-text-primary">{item.title}</p>
                <p title={item.reason??item.team} className={`truncate text-xs ${item.state==="blocked"?"text-amber-200":"text-text-secondary"}`}>{item.reason??[item.divisionName??"Niet toegewezen",item.team].join(" · ")}</p>
              </div>
              <span className={`shrink-0 rounded-full px-2 py-1 text-[11px] ${tone[item.state]}`}>{label[item.state]}</span>
            </li>)}
          </ul>:<p className="px-3 py-4 text-sm text-text-secondary sm:px-4">{snapshot?"Geen open of geblokkeerde taken.":loading?"Wachtrij laden…":"Wachtrij niet beschikbaar."}</p>}
        </section>
      </div>

      <section aria-labelledby="home-divisions" className={`${panel} px-3 py-3 sm:px-4`}>
        <div className="flex items-center justify-between gap-2">
          <h2 id="home-divisions" className="flex items-center gap-1.5 text-sm font-semibold text-text-primary"><Layers3 size={16} aria-hidden="true" className="text-cyan-200"/> Divisies</h2>
          <button type="button" className={detail} onClick={()=>setActiveView("company")}>Bedrijfsoverzicht <ArrowUpRight size={13} aria-hidden="true"/></button>
        </div>
        {snapshot?<ul className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {snapshot.divisions.map(d=><li key={d.slug} className="min-w-0 rounded-xl border border-white/[0.07] bg-surface px-2.5 py-2">
            <p className="text-xs font-semibold text-text-primary">{d.name}</p>
            <p className={`mt-0.5 text-[11px] ${d.status==="active"?"text-emerald-200":"text-text-secondary"}`}>{divisionLabels[d.status]}</p>
            <p className="mt-1 text-[11px] leading-relaxed tabular-nums text-text-secondary">{d.counts.running} loopt · {d.counts.queued} wacht · {d.counts.blocked} vast</p>
          </li>)}
        </ul>:<p className="mt-2 text-xs text-text-secondary">Divisiestatus nog niet beschikbaar.</p>}
      </section>
      {totalsArePartial&&<p className="flex items-center gap-1.5 text-[11px] text-text-secondary"><AlertTriangle size={13} aria-hidden="true"/> Wachtrijstanden gaan over {queue?.items.length} geladen taken van in totaal {queue?.total}.</p>}
    </div>
  </div>;
}

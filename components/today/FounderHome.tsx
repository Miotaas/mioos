"use client";

import {useState} from "react";
import {Activity,AlertTriangle,ArrowUpRight,NotebookText,RefreshCw,Shield} from "lucide-react";
import {useAppStore} from "@/store/appStore";
import {useFounderSnapshot} from "@/components/company/useFounderSnapshot";
import {PilotRehearsal} from "./PilotRehearsal";
import {SolutionsScout} from "./SolutionsScout";
import {SolutionsWorkbench,type WorkbenchTarget} from "./SolutionsWorkbench";
import {HoldingOpportunities} from "./HoldingOpportunities";
import {usePilotOpportunities} from "./usePilotOpportunities";
import {oldestFirst,pilotBlockerTarget,pilotDivisionLabels,pilotDossierId,pilotReviewTarget} from "@/lib/divisions/holding-opportunities";
import {TodayView} from "./TodayView";
import type {FounderSnapshot} from "@/lib/founder-dashboard/types";

const border="border-studio-line";
const muted="text-text-secondary";
const panel=`min-w-0 rounded-lg border ${border} bg-surface-1`;
const focus="focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#315843]";
const button=`inline-flex min-h-9 items-center justify-center gap-1.5 rounded-md border ${border} px-3 text-xs font-semibold text-[#315843] hover:bg-[#e8edde] disabled:opacity-50 ${focus}`;
const link=`inline-flex min-h-9 shrink-0 items-center gap-1 rounded px-1 text-xs font-semibold text-[#315843] hover:underline ${focus}`;
const pill="shrink-0 rounded-full px-2 py-1 text-[11px] font-semibold";
const sage="bg-[#e3ebdd] text-[#315843]";
const clay="bg-[#f3e2d9] text-[#8d402d]";
const quiet="bg-[#ecece3] text-text-secondary";
const divisionLabels={active:"Actief",paused:"Gepauzeerd",inactive:"Inactief",unconfigured:"Niet ingericht"};
const clock=new Intl.DateTimeFormat("nl-NL",{hour:"2-digit",minute:"2-digit",timeZone:"Europe/Amsterdam"});

function SystemLine({data}:{data:FounderSnapshot}) {
  const stop=data.stopState==="running"?"Noodstop: uit":data.stopState==="paused"?"Noodstop actief":"Noodstop niet bevestigd";
  const worker=data.runtime.state==="online"?"Worker online":data.runtime.state==="stale"?"Laatste signaal verouderd":"Worker offline";
  return <div className="flex flex-wrap gap-1.5">
    <span className={`${pill} inline-flex items-center gap-1 ${data.runtime.state==="online"?sage:clay}`}><Activity size={13} aria-hidden="true"/>{worker}</span>
    <span className={`${pill} inline-flex items-center gap-1 ${data.stopState==="running"?quiet:clay}`}><Shield size={13} aria-hidden="true"/>{stop}</span>
  </div>;
}

export function FounderHome() {
  const [caseRefresh,setCaseRefresh]=useState(0);
  const [pilotRefresh,setPilotRefresh]=useState(0);
  const [reviewTarget,setReviewTarget]=useState<WorkbenchTarget|null>(null);
  const pilot=usePilotOpportunities(pilotRefresh);
  const {snapshot,loading,error,refresh}=useFounderSnapshot();
  const setActiveView=useAppStore(s=>s.setActiveView);
  const [briefing,setBriefing]=useState(false);
  if(briefing)return <div className="flex h-full flex-col overflow-hidden">
    <div className="shrink-0 border-b border-studio-line px-4 py-2"><button type="button" className="min-h-9 rounded-md bg-[#e3ebdd] px-3 text-xs font-semibold text-[#315843] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2" onClick={()=>setBriefing(false)}>Terug naar Start</button></div>
    <div className="min-h-0 flex-1"><TodayView/></div>
  </div>;

  const pilotDecisions=pilot.snapshot?.items.flatMap(item=>{const target=pilotReviewTarget(item);return target?[{item,target}]:[];})??[];
  const pilotBlockers=pilot.snapshot?.items.filter(item=>item.phase==="blocked").sort(oldestFirst)??[];
  function refreshAll(){void refresh();setPilotRefresh(n=>n+1);}
  const queue=snapshot?.queue;
  const approvals=snapshot?.approvals.items??[];
  const blocked=queue?.items.filter(task=>task.state==="blocked")??[];
  const work=queue?.items.filter(task=>task.state==="running"||task.state==="queued")??[];
  const preview=[...work.filter(task=>task.state==="running").slice(0,work.some(task=>task.state==="queued")?1:2),...work.filter(task=>task.state==="queued")].slice(0,2);
  const visibleApprovals=approvals.slice(0,blocked.length?2:3);
  const visibleBlocked=blocked.slice(0,3-visibleApprovals.length);
  const partial=queue?queue.total>queue.items.length:false;
  const unavailable=loading?"Bezig met laden…":"Stand niet beschikbaar.";

  return <div className="h-full overflow-y-auto bg-void text-text-primary">
    <div className="mx-auto max-w-[1360px] px-3 py-4 sm:px-7 sm:py-6 lg:px-9">
      <header className="mb-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          {snapshot?<SystemLine data={snapshot}/>:<p className={`text-xs ${muted}`}>Systeemstatus nog niet beschikbaar</p>}
          <div className="flex flex-wrap items-center gap-2">
            {snapshot&&<span className={`hidden text-[11px] md:inline ${muted}`}>{error?"Laatst geladen":"Bijgewerkt"} {clock.format(new Date(snapshot.generatedAt))}</span>}
            <button type="button" className={button} onClick={()=>setBriefing(true)}><NotebookText size={14} aria-hidden="true"/> Briefing</button>
            <button type="button" className={button} disabled={loading} onClick={refreshAll} aria-label="Startscherm vernieuwen" title="Vernieuwen"><RefreshCw size={14} aria-hidden="true"/></button>
          </div>
        </div>
        <h1 className="mt-4 font-serif text-4xl leading-none tracking-tight sm:text-5xl">Het bedrijf vandaag</h1>
        <p className={`mt-2 text-sm ${muted}`}>Eerst wat aandacht vraagt. De rest blijft in beeld.</p>
      </header>

      {error&&<p role="alert" className={`mb-4 rounded-md px-3 py-2 text-sm ${clay}`}>
        {snapshot?"Vernieuwen lukt niet. Je ziet de laatst geladen stand.":"Start kon niet worden geladen. Gebruik Vernieuwen om het opnieuw te proberen."}
      </p>}

      <div className="grid gap-3 lg:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]">
        <section className={`${panel} px-3 py-3 sm:px-4`} aria-labelledby="home-attention">
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
            <h2 id="home-attention" className="font-serif text-2xl">Aandacht nodig</h2>
            {snapshot&&<div className="flex flex-wrap gap-1.5">
              <button type="button" className={`${pill} ${sage} ${focus} hover:underline`} onClick={()=>setActiveView("decide")}>{snapshot.approvals.total} voor akkoord</button>
              <button type="button" className={`${pill} ${queue?.counts.blocked?clay:quiet} ${focus} hover:underline`} onClick={()=>setActiveView("company")}>{queue?.counts.blocked??0} geblokkeerd</button>
            </div>}
          </div>
          {pilot.available!==false&&<div className={`mt-2 border-t ${border} py-2`} aria-label="Pilotbesluiten">
            <h3 className="text-sm font-semibold">Pilotbesluiten{!pilot.stale&&pilot.snapshot?` · ${pilot.snapshot.decisions}`:""}</h3>
            {pilot.stale?<p role="status" className={`text-xs ${muted}`}>Pilotbesluiten en blokkades tijdelijk niet beschikbaar.</p>:!pilot.snapshot?<p className={`text-xs ${muted}`}>Pilotbesluiten laden…</p>:
              pilotDecisions.length>0?<><ul>
                {pilotDecisions.slice(0,3).map(({item,target})=><li key={item.key}>
                  <button type="button" className={`flex min-h-10 w-full items-center justify-between gap-2 rounded text-left text-sm hover:bg-[#f2f2e8] ${focus}`} onClick={()=>setReviewTarget({...target})}>
                    <span className="min-w-0 truncate">Solutions · {item.label}</span>
                    <ArrowUpRight size={15} aria-hidden="true" className="shrink-0 text-[#315843]"/>
                  </button>
                </li>)}
              </ul>{pilotDecisions.length>3&&<a href="#holding-opportunities-heading" className={link}>Meer pilotbesluiten <ArrowUpRight size={13} aria-hidden="true"/></a>}</>:null}
          </div>}
          {!pilot.stale&&!!pilot.snapshot?.blocked&&<div className={`mt-2 border-t ${border} py-2`} aria-label="Pilotblokkades">
            <h3 className="text-sm font-semibold">Pilotblokkades · {pilot.snapshot.blocked}</h3>
            <ul>{pilotBlockers.slice(0,3).map(item=>{
              const target=pilotBlockerTarget(item);
              const rowClass=`flex min-h-11 w-full items-center justify-between gap-2 rounded py-1 text-left hover:bg-[#f2f2e8] ${focus}`;
              const body=<><span className="min-w-0"><span className="block truncate text-sm font-semibold">{pilotDivisionLabels[item.division]} · {item.label}</span><span className="block text-xs text-[#8d402d]">{item.next}</span></span><ArrowUpRight size={15} aria-hidden="true" className="shrink-0 text-[#315843]"/></>;
              return <li key={item.key}>{target?<button type="button" className={rowClass} onClick={()=>setReviewTarget({...target})}>{body}</button>:
                <a className={rowClass} href={"#"+pilotDossierId(item)}>{body}</a>}</li>;
            })}</ul>
            {pilot.snapshot.blocked>3&&<a href="#holding-opportunities-heading" className={link}>Meer pilotblokkades <ArrowUpRight size={13} aria-hidden="true"/></a>}
          </div>}
          {visibleApprovals.length||visibleBlocked.length?<ul className="mt-2">
            {visibleApprovals.map(item=><li key={`approval:${item.id}`} className={`border-t ${border}`}>
              <button type="button" className={`flex min-h-[52px] w-full items-center justify-between gap-2 rounded py-2 text-left hover:bg-[#f2f2e8] ${focus}`} onClick={()=>setActiveView("decide")}>
                <span className="min-w-0"><span title={item.title} className="block truncate text-sm font-semibold">{item.title}</span><span className={`block truncate text-xs ${muted}`}>{[item.division??"Geen divisie",item.team,"Wacht op akkoord"].filter(Boolean).join(" · ")}</span></span>
                <ArrowUpRight size={15} aria-hidden="true" className="shrink-0 text-[#315843]"/>
              </button>
            </li>)}
            {visibleBlocked.map(item=><li key={`blocked:${item.id}`} className={`border-t ${border}`}>
              <button type="button" className={`flex min-h-[52px] w-full items-center justify-between gap-2 rounded py-2 text-left hover:bg-[#f2f2e8] ${focus}`} onClick={()=>setActiveView("company")}>
                <span className="min-w-0"><span title={item.title} className="block truncate text-sm font-semibold">{item.title}</span><span title={item.reason??undefined} className="block truncate text-xs text-[#8d402d]">{item.reason??[item.divisionName??"Niet toegewezen","Geblokkeerd"].join(" · ")}</span></span>
                <ArrowUpRight size={15} aria-hidden="true" className="shrink-0 text-[#315843]"/>
              </button>
            </li>)}
          </ul>:<p className={`mt-3 border-t ${border} pt-3 text-sm ${muted}`}>{snapshot?"Geen operationele akkoorden of blokkades.":unavailable}</p>}
        </section>

        <section className={`min-w-0 rounded-lg border ${border} bg-surface-2 px-3 py-3 sm:px-4`} aria-labelledby="home-queue">
          <div className="flex flex-wrap items-center justify-between gap-x-2">
            <h2 id="home-queue" className="font-serif text-2xl">Het werk loopt</h2>
            <button type="button" className={link} onClick={()=>setActiveView("company")}>Hele wachtrij <ArrowUpRight size={13} aria-hidden="true"/></button>
          </div>
          <dl className={`mb-2 grid grid-cols-2 gap-3 border-b ${border} pb-2`}>
            {[["Loopt nu",queue?.counts.running],["In wachtrij",queue?.counts.queued]].map(([name,value])=><div key={name} className="flex flex-col-reverse">
              <dt className={`text-xs ${muted}`}>{name}</dt><dd className="text-2xl font-semibold leading-tight tabular-nums">{value??"–"}</dd>
            </div>)}
          </dl>
          {preview.length?<ul className={`divide-y divide-studio-line`}>
            {preview.map(item=><li key={item.id} className="flex items-center justify-between gap-2 py-2">
              <div className="min-w-0"><p className="truncate text-sm font-semibold" title={item.title}>{item.title}</p><p className={`truncate text-xs ${muted}`}>{item.divisionName??"Niet toegewezen"} · {item.team}</p></div>
              <span className={`${pill} ${item.state==="running"?sage:quiet}`}>{item.state==="running"?"Loopt":"Wacht"}</span>
            </li>)}
          </ul>:<p className={`py-2 text-sm ${muted}`}>{snapshot?"Geen lopende of wachtende taken.":unavailable}</p>}
        </section>
      </div>

      <section aria-labelledby="home-divisions" className="mt-4">
        <div className="mb-1.5 flex flex-wrap items-center justify-between gap-x-3">
          <h2 id="home-divisions" className="font-serif text-2xl">Divisies</h2>
          <button type="button" className={link} onClick={()=>setActiveView("company")}>Naar het bedrijfsoverzicht <ArrowUpRight size={13} aria-hidden="true"/></button>
        </div>
        {snapshot?<ul className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {snapshot.divisions.map(d=><li key={d.slug} className={`${panel} px-2.5 py-2.5 sm:px-3`}>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1"><p className="text-sm font-semibold">{d.name}</p><span className={`${pill} ${d.status==="active"?sage:d.status==="paused"?clay:quiet}`}>{divisionLabels[d.status]}</span></div>
            <p className={`mt-1.5 text-[11px] tabular-nums ${muted}`}>{d.counts.running} loopt · {d.counts.queued} wacht · {d.counts.blocked} vast</p>
          </li>)}
        </ul>:<p className={`text-xs ${muted}`}>Divisiestatus nog niet beschikbaar.</p>}
      </section>
      <SolutionsScout onHandoff={()=>setCaseRefresh(n=>n+1)} onOpenCase={id=>setReviewTarget({id,kind:"case"})}/>
      <SolutionsWorkbench reload={caseRefresh} reviewTarget={reviewTarget} onChanged={()=>setPilotRefresh(n=>n+1)}/>
      <HoldingOpportunities snapshot={pilot.available===false?null:pilot.snapshot} stale={pilot.stale} onReview={setReviewTarget}/>
      <PilotRehearsal onFinished={()=>void refresh()}/>
      {partial&&<p className={`mt-3 flex items-center gap-1.5 text-[11px] ${muted}`}><AlertTriangle size={13} aria-hidden="true"/> Wachtrijstanden gaan over {queue?.items.length} geladen taken van in totaal {queue?.total}.</p>}
    </div>
  </div>;
}

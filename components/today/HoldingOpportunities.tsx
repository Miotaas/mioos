"use client";
import {useEffect,useState} from "react";
import type {Opportunity} from "@/lib/divisions/holding-opportunities";

type Snapshot={items:Opportunity[];decisions:number;blocked:number};
const labels:Record<Opportunity["division"],string>={"mio-solutions":"Solutions","mio-media":"Media","mio-commerce":"Commerce","mio-capital":"Capital Lab"};
const euro=(amount:number)=>new Intl.NumberFormat("nl-NL",{style:"currency",currency:"EUR"}).format(amount/100);

export function HoldingOpportunities(){
  const [snapshot,setSnapshot]=useState<Snapshot|null>(null),[stale,setStale]=useState(false);
  useEffect(()=>{
    const abort=new AbortController();
    let timer:ReturnType<typeof setTimeout>;
    async function refresh(){
      try{
        const r=await fetch("/api/pilot/opportunities",{cache:"no-store",signal:abort.signal});
        if(r.status===404||abort.signal.aborted)return;
        if(!r.ok)throw new Error();
        const data=await r.json();
        if(!abort.signal.aborted){setSnapshot(data);setStale(false);}
      }catch{if(!abort.signal.aborted)setStale(true);}
      if(!abort.signal.aborted)timer=setTimeout(()=>void refresh(),8000);
    }
    void refresh();
    return ()=>{abort.abort();clearTimeout(timer);};
  },[]);
  if(!snapshot&&!stale)return null;
  const show=(items:Opportunity[])=>items.map(item=><li key={item.key} className="rounded border border-studio-line bg-surface px-3 py-2">
    <p className="font-semibold">{labels[item.division]} · {item.label}</p>
    <p className="text-text-secondary">{item.owner} · {item.next}</p>
    <details className="mt-1">
      <summary className="cursor-pointer">Kansendossier</summary>
      <dl className="mt-1 space-y-1">
        <div><dt className="font-semibold">Interne bron</dt><dd>{item.source.reference||"Nog niet vastgelegd."}</dd></div>
        <div><dt className="font-semibold">Waarneming</dt><dd>{item.source.observation||"Nog geen waarneming."}</dd></div>
        {item.proposedApproach&&<div><dt className="font-semibold">Voorgestelde aanpak</dt><dd>{item.proposedApproach}</dd></div>}
        {item.reportedResult&&<div><dt className="font-semibold">Gemeld testresultaat</dt><dd>{item.reportedResult}</dd></div>}
        {item.indicativePriceCents!==null&&<div><dt className="font-semibold">Interne prijsraming (geen omzet)</dt><dd>{euro(item.indicativePriceCents)}</dd></div>}
      </dl>
      {item.division==="mio-solutions"&&<a href={"#solutions-case-"+item.reference} className="mt-1 inline-block font-semibold text-accent-cyan">Naar deze klantcase</a>}
    </details>
  </li>);
  return <section aria-labelledby="holding-opportunities-heading" className="mt-4 rounded-lg border border-studio-line bg-surface-1 p-4 text-sm">
    <h2 id="holding-opportunities-heading" className="font-serif text-2xl">Kansen in de holding</h2>
    <p className="text-text-secondary">Interne pilot. Deze dossiers zijn geen bevestigde verkopen.</p>
    {stale?<p role="status" className="text-accent-amber">Kansendossiers tijdelijk niet beschikbaar.</p>:snapshot&&<>
      <p className="mt-2 font-semibold">{snapshot.decisions} {snapshot.decisions===1?"besluit":"besluiten"} voor jou · {snapshot.blocked} {snapshot.blocked===1?"blokkade":"blokkades"}</p>
      <ul className="mt-2 space-y-2">{show(snapshot.items.filter(i=>i.needsFounder||i.phase==="blocked"))}</ul>
      {snapshot.items.some(i=>!i.needsFounder&&i.phase!=="blocked")&&<details className="mt-2">
        <summary className="cursor-pointer">Overige dossiers</summary>
        <ul className="mt-2 space-y-2">{show(snapshot.items.filter(i=>!i.needsFounder&&i.phase!=="blocked"))}</ul>
      </details>}
    </>}
  </section>;
}

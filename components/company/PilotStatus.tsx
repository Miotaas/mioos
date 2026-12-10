"use client";
import {useEffect,useState} from "react";
import type {PilotDivision} from "@/lib/divisions/pilot-readiness-types";

const names={model_missing:"Lokaal model niet ingesteld",off:"Automatisch proefwerk uit",worker_missing:"Geen recent werkersignaal",ready:"Werker bereikbaar"};
export function PilotStatus(){
  const [divisions,setDivisions]=useState<PilotDivision[]|null>(null),[stale,setStale]=useState(false);
  useEffect(()=>{
    const abort=new AbortController();
    let timer:ReturnType<typeof setTimeout>;
    async function refresh(){
      try{
        const r=await fetch("/api/pilot/readiness",{cache:"no-store",signal:abort.signal});
        if(r.status===404||abort.signal.aborted)return;
        if(!r.ok)throw new Error();
        const data=await r.json();
        if(!abort.signal.aborted){setDivisions(data.divisions);setStale(false);}
      }catch{if(!abort.signal.aborted)setStale(true);}
      if(!abort.signal.aborted)timer=setTimeout(()=>void refresh(),5000);
    }
    void refresh();
    return ()=>{abort.abort();clearTimeout(timer);};
  },[]);
  if(!divisions&&!stale)return null;
  return <details className="space-y-2 rounded-xl border border-studio-line bg-surface-1 p-4">
    <summary className="cursor-pointer font-semibold">Technische pilotstatus{divisions?.some(item=>item.counts.blocked||item.state==="worker_missing")?" · aandacht nodig":""}</summary>
    <p className="text-sm text-text-secondary">Dit toont alleen lokaal proefwerk. Een bereikbare werker is geen livegang of afgeronde klanttest.</p>
    {stale?<p role="status" className="text-sm text-accent-amber">Pilotstatus tijdelijk niet beschikbaar.</p>:
      <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">{divisions?.map(item=><li key={item.id} className="rounded border border-studio-line bg-surface p-3 text-sm">
        <p className="font-semibold">{item.name}</p>
        <p>{names[item.state]}</p>
        <p className={item.counts.blocked?"mt-1 text-accent-amber":"mt-1 text-text-secondary"}>{item.counts.queued} wacht · {item.counts.running} loopt · {item.counts.blocked} geblokkeerd · {item.counts.ready} plan klaar</p>
      </li>)}</ul>}
  </details>;
}

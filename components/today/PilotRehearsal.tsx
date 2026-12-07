"use client";
import {useEffect,useState} from "react";
import {FlaskConical} from "lucide-react";

import type {CaseSolution} from "@/lib/divisions/solutions-case";

type Result={selected:string;solution?:CaseSolution;checks:{fixtures:number;expectedConflicts:number;foundConflicts:number;passed:boolean};steps:Array<{title:string;content:string}>};
const url="/api/pilot/solutions-rehearsal";

export function PilotRehearsal({onFinished}:{onFinished:()=>void}) {
  const [pilot,setPilot]=useState(false);
  const [result,setResult]=useState<Result|null>(null);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  useEffect(()=>{
    const controller=new AbortController();
    fetch(url,{cache:"no-store",signal:controller.signal}).then(async response=>{
      if(!response.ok||controller.signal.aborted)return;
      const data=await response.json();
      if(!controller.signal.aborted){setResult(data.result);setPilot(true);}
    }).catch(()=>{});
    return ()=>controller.abort();
  },[]);
  if(!pilot) return null;
  async function run(){
    if(busy||result)return;
    setBusy(true);setError("");
    try{
      const response=await fetch(url,{method:"POST",headers:{"X-MioOS-Pilot-Action":"solutions-rehearsal"}});
      const data=await response.json();
      if(!response.ok||!data.result)throw new Error(data.error);
      setResult(data.result);
      onFinished();
    }catch{setError("De proef kon niet worden afgerond. Probeer het opnieuw.");}
    finally{setBusy(false);}
  }
  return <details className="mt-4">
    <summary className="cursor-pointer text-sm text-text-secondary">Bekijk een interne testdemo</summary>
    <section aria-labelledby="pilot-rehearsal-title" className="mt-4 rounded-lg border border-studio-line bg-surface-1 px-3 py-3 sm:px-4">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 id="pilot-rehearsal-title" className="flex items-center gap-2 font-serif text-2xl"><FlaskConical size={18} aria-hidden="true" className="text-accent-cyan"/> Solutions-proefronde</h2>
      {!result&&<button type="button" disabled={busy} onClick={()=>void run()} className="min-h-10 rounded-md bg-accent-cyan px-3 text-sm font-semibold text-white hover:bg-accent-cyan/90 disabled:opacity-70">{busy?"Proef loopt…":"Start fictieve proef"}</button>}
    </div>
    {!result&&<p className="mt-1 text-sm text-text-secondary" role="status">{busy?"MioOS voert de vaste testcase uit.":"Van fictief klantgesprek naar een geteste oplossing. Er wordt niets verstuurd."}</p>}
    {error&&<p role="alert" className="mt-2 text-sm text-accent-red">{error}</p>}
    {result&&<div className="mt-2 text-sm">
      <p role="status" className="font-semibold">{result.selected} · {result.checks.foundConflicts} van {result.checks.expectedConflicts} verwachte overlap gevonden in {result.checks.fixtures} testboekingen.</p>
      {result.solution && <div className="my-3 grid gap-3 lg:grid-cols-2">
        <div className="space-y-3 rounded-md border border-studio-line bg-surface-2 p-3">
          <div><h3 className="font-serif text-lg">Klantvraag</h3><p>{result.solution.problem}</p></div>
          <div><h3 className="font-serif text-lg">Voorgestelde oplossing</h3><p className="font-semibold">{result.solution.title}</p>
            <ol className="mt-1 list-decimal space-y-1 pl-5">{result.solution.workflow.map(step=><li key={step}>{step}</li>)}</ol>
          </div>
          <p><strong>Voorbeeld:</strong> {result.solution.example}</p>
        </div>
        <div className="space-y-3 rounded-md border border-studio-line bg-surface p-3">
          <div><h3 className="font-serif text-lg">Gebouwd en getest</h3><p>{result.solution.built}</p></div>
          <div><h3 className="font-serif text-lg">Nog niet gebouwd</h3><p>{result.solution.notBuilt}</p></div>
          <div><h3 className="font-serif text-lg">Jouw beslissing</h3><p>{result.solution.decision}</p></div>
        </div>
      </div>}
      <p className="mt-1 text-text-secondary">De interne beoordeling staat ook bij Aandacht nodig.</p>
      <details className="mt-2 rounded-md border border-studio-line bg-surface px-3 py-2">
        <summary className="cursor-pointer font-semibold text-accent-cyan">Bekijk de 5 stappen</summary>
        <ol className="mt-2 list-decimal space-y-3 pl-5">
          {result.steps.map(step=><li key={step.title}><p className="font-semibold">{step.title}</p><p className="mt-1 whitespace-pre-wrap text-text-secondary">{step.content}</p></li>)}
        </ol>
      </details>
    </div>}
    </section>
  </details>;
}

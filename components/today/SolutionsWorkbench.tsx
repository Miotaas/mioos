"use client";
import {useEffect,useState} from "react";
import type {Stage} from "@/lib/divisions/solutions-workbench";

const url="/api/pilot/solutions-workbench";
type Result={finishedAt:string;stages:Stage[]};

export function SolutionsWorkbench(){
  const [pilot,setPilot]=useState(false);
  const [enabled,setEnabled]=useState(false);
  const [story,setStory]=useState("");
  const [result,setResult]=useState<Result|null>(null);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  useEffect(()=>{
    const controller=new AbortController();
    fetch(url,{cache:"no-store",signal:controller.signal}).then(async res=>{
      if(!res.ok)return;
      const data=await res.json();
      if(!controller.signal.aborted){setPilot(true);setEnabled(data.enabled);setResult(data.result);}
    }).catch(()=>{});
    return ()=>controller.abort();
  },[]);
  async function run(){
    if(!enabled||busy||story.trim().length<40)return;
    setError("");setBusy(true);
    try{
      const res=await fetch(url,{method:"POST",headers:{"content-type":"application/json","X-MioOS-Pilot-Action":"solutions-workbench"},
        body:JSON.stringify({story})});
      const data=await res.json();
      if(!res.ok){setError(data.error??"De proef is niet afgerond.");return;}
      setResult(data.result);
    }catch{setError("De proef is niet afgerond. Probeer het opnieuw.");}
    finally{setBusy(false);}
  }
  if(!pilot)return null;
  return <section aria-labelledby="solutions-workbench-title" className="mt-4 rounded-lg border border-studio-line bg-surface-1 p-4">
    <h2 id="solutions-workbench-title" className="font-serif text-2xl">Nieuwe Solutions-case</h2>
    <p className="mt-1 text-sm text-text-secondary">De werkers maken een voorstel, geen werkend product. Ze sturen niets naar klanten.</p>
    {!enabled?<p className="mt-3 text-sm font-semibold">Wacht op een lokaal AI-model.</p>:<form className="mt-3 space-y-2" onSubmit={event=>{event.preventDefault();void run();}}>
      <label htmlFor="solutions-story" className="block text-sm font-semibold">Fictief klantverhaal</label>
      <p className="text-sm text-text-secondary" id="solutions-note">Gebruik geen echte persoonsgegevens, inloggegevens of klantinformatie.</p>
      <textarea id="solutions-story" aria-describedby="solutions-note" value={story} maxLength={2400} rows={4} onChange={event=>setStory(event.target.value)} className="w-full rounded-md border border-studio-line bg-surface px-3 py-2 text-sm" required/>
      <button disabled={busy||story.trim().length<40} className="min-h-10 rounded-md bg-accent-cyan px-3 text-sm font-semibold text-white disabled:opacity-70">{busy?"Werkers zijn bezig…":"Laat de werkers dit uitwerken"}</button>
    </form>}
    {error&&<p role="alert" className="mt-3 text-sm text-accent-red">{error}</p>}
    {result&&<div className="mt-4 space-y-3">
      <h3 className="font-serif text-xl">Laatste voorstel</h3>
      <div className="grid gap-3 lg:grid-cols-2">
        {[result.stages.at(-1),...result.stages.slice(0,-1)].map(stage=>stage&&<div key={stage.title} className="rounded-md border border-studio-line bg-surface p-3 break-words">
          <h4 className="font-serif text-lg">{stage.title}</h4>
          <dl className="space-y-2 text-sm">{Object.entries(stage.fields).map(([label,value])=><div key={label}>
            <dt className="font-semibold">{label}</dt><dd className="whitespace-pre-wrap">{value}</dd>
          </div>)}</dl>
        </div>)}
      </div>
    </div>}
  </section>;
}

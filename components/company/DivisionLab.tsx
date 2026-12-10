"use client";
import {useEffect,useState} from "react";
import {LABS,type LabDivision,type LabJob} from "@/lib/divisions/division-lab";

const statuses={queued:"In wachtrij",running:"Lokaal onderzoek loopt",blocked:"Geblokkeerd",ready:"Intern plan klaar"};
const field="mt-1 block w-full rounded-md border border-studio-line bg-surface px-2 py-2 text-sm";
export function DivisionLab({division}:{division:LabDivision}){
  const [present,setPresent]=useState(false),[enabled,setEnabled]=useState(false),[jobs,setJobs]=useState<LabJob[]>([]);
  const [source,setSource]=useState(""),[signal,setSignal]=useState(""),[busy,setBusy]=useState(false),[error,setError]=useState("");
  const endpoint="/api/pilot/division-lab?division="+encodeURIComponent(division);
  useEffect(()=>{
    const abort=new AbortController();
    let timer:ReturnType<typeof setTimeout>;
    async function refresh(){
      try{
        const r=await fetch(endpoint,{cache:"no-store",signal:abort.signal});
        if(!r.ok||abort.signal.aborted)return;
        const data=await r.json();
        if(abort.signal.aborted)return;
        setPresent(true);setEnabled(data.enabled);setJobs(data.jobs);
        if(data.enabled)timer=setTimeout(()=>void refresh(),3500);
      }catch{if(!abort.signal.aborted)timer=setTimeout(()=>void refresh(),5000);}
    }
    void refresh();
    return ()=>{abort.abort();clearTimeout(timer);};
  },[endpoint]);
  async function submit(){
    if(!enabled||busy||!source.trim()||signal.trim().length<30)return;
    setBusy(true);setError("");
    try{
      const response=await fetch(endpoint,{method:"POST",
        headers:{"content-type":"application/json","X-MioOS-Pilot-Action":"division-lab"},body:JSON.stringify({source,signal,synthetic:true})});
      const data=await response.json();
      if(!response.ok){setError(data.error??"Signaal niet opgeslagen.");return;}
      setJobs(previous=>[data.job,...previous.filter(other=>other.id!==data.job.id)]);setSource("");setSignal("");
    }catch{setError("Signaal niet opgeslagen.");}finally{setBusy(false);}
  }
  if(!present)return null;
  const name=LABS[division].name;
  return <section aria-label={name+" pilotwachtrij"} className="space-y-3 rounded-xl border border-studio-line bg-surface-1 p-4">
    <h2 className="font-serif text-xl">{name} · pilotwachtrij</h2>
    <p className="text-sm text-text-secondary">Gebruik alleen fictieve input. Een intern plan is geen uitvoering, publicatie of order.</p>
    {enabled?<form onSubmit={event=>{event.preventDefault();void submit();}} className="space-y-2">
      <label className="block text-sm font-semibold">Interne bron<input className={field} maxLength={160} value={source} onChange={event=>setSource(event.target.value)}/></label>
      <label className="block text-sm font-semibold">{LABS[division].input}<textarea className={field} rows={3} maxLength={1800} value={signal} onChange={event=>setSignal(event.target.value)}/></label>
      <button disabled={busy||!source.trim()||signal.trim().length<30} className="min-h-10 rounded-md border border-studio-line px-3 text-sm font-semibold disabled:opacity-70">{busy?"Opslaan…":"Geef signaal aan divisie"}</button>
    </form>:<p className="text-sm text-text-secondary">Deze divisie is niet ingeschakeld voor automatische proefruns.</p>}
    {error&&<p role="alert" className="text-sm text-accent-red">{error}</p>}
    {jobs.length>0&&<ul className="space-y-2">{jobs.map(job=><li key={job.id} className="rounded border border-studio-line p-2 text-sm">
      <p className="font-semibold">{statuses[job.status]} · {job.source}</p>
      {job.result&&<dl className="mt-1 space-y-1">{Object.entries(job.result).map(([field,value])=><div key={field}>
        <dt className="font-semibold">{field}</dt><dd className="break-words">{value}</dd>
      </div>)}</dl>}
    </li>)}</ul>}
  </section>;
}

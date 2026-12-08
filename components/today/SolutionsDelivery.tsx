"use client";
import {useState} from "react";
import type {DiscoveryCase} from "@/lib/divisions/solutions-discovery";

type Props={item:DiscoveryCase;disabled:boolean;onSaved:(item:DiscoveryCase)=>void};
const entry="mt-1 block w-full rounded-md border border-studio-line bg-surface px-2 py-2 text-sm";
export function SolutionsDelivery({item,disabled,onSaved}:Props){
  const [artifactRef,setArtifact]=useState(""),[evidenceRef,setEvidence]=useState(""),[observation,setObservation]=useState("");
  const [outcome,setOutcome]=useState(""),[testPerformed,setPerformed]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState("");
  const attempt=item.deliveryAttempts?.at(-1);
  const testing=attempt&&!attempt.result;
  const passed=attempt?.result?.outcome==="pass";
  const valid=testing?outcome&&testPerformed&&evidenceRef.trim().length>=6&&observation.trim().length>=25:artifactRef.trim().length>=6;
  async function save(){
    if(!valid||disabled||busy||passed)return;
    const payload=testing?{action:"record-test",attemptId:attempt.id,evidenceRef,observation,outcome,testPerformed}:{action:"submit-build",artifactRef};
    setBusy(true);setError("");
    try{
      const response=await fetch("/api/pilot/solutions-workbench",{method:"POST",
        headers:{"content-type":"application/json","X-MioOS-Pilot-Action":"solutions-workbench"},
        body:JSON.stringify({id:item.id,revision:item.revision,...payload})});
      const data=await response.json();
      if(!response.ok){setError(data.error??"Niet opgeslagen.");return;}
      onSaved(data.case as DiscoveryCase);
    }catch{setError("Niet opgeslagen. Probeer het opnieuw.");}
    finally{setBusy(false);}
  }
  if(!item.order?.acceptanceReview)return null;
  return <section className="space-y-2 rounded-md border border-studio-line bg-surface p-3 text-sm">
    <h4 className="font-serif text-lg">Engineering en Delivery</h4>
    <p className="text-text-secondary">Noteer een testversie en het resultaat van een uitgevoerde test. MioOS opent of controleert referenties niet.</p>
    {item.deliveryAttempts?.length?<details open className="space-y-2">
      <summary className="cursor-pointer font-semibold">Testgeschiedenis</summary>
      <ol className="space-y-2">{item.deliveryAttempts.map(record=><li key={record.id} className="rounded border border-studio-line p-2 break-words">
        <p><strong>{record.artifactRef}</strong> · {record.result?.outcome==="pass"?"geslaagd gemeld":record.result?.outcome==="fail"?"mislukt gemeld":"wacht op testresultaat"}</p>
        {record.result&&<p>{record.result.observation} · Bewijs: {record.result.evidenceRef}</p>}
      </li>)}</ol>
    </details>:null}
    {!passed&&<form onSubmit={event=>{event.preventDefault();void save();}}>
      <fieldset disabled={disabled||busy} className="space-y-2">
        {testing?<div className="space-y-2">
          <label className="block font-semibold">Uitkomst<select className={entry} value={outcome} onChange={event=>{setOutcome(event.target.value);setPerformed(false);}}>
            <option value="">Kies de uitkomst</option><option value="pass">Geslaagd</option><option value="fail">Mislukt</option>
          </select></label>
          <label className="block font-semibold">Wat heb je gemeten?
            <textarea rows={2} maxLength={1000} value={observation} className={entry} onChange={event=>{setObservation(event.target.value);setPerformed(false);}}/>
          </label>
          <label className="block font-semibold">Testbewijsreferentie
            <input maxLength={180} value={evidenceRef} className={entry} onChange={event=>{setEvidence(event.target.value);setPerformed(false);}}/>
          </label>
          <label className="flex items-start gap-2"><input type="checkbox" className="mt-1" checked={testPerformed}
            onChange={event=>setPerformed(event.target.checked)}/>Ik heb deze versie tegen het bevestigde klantdoel getest.</label>
        </div>:<label className="block font-semibold">Testversie of buildreferentie
          <input maxLength={180} className={entry} placeholder="Bijv. interne buildcode of commit" value={artifactRef} onChange={event=>setArtifact(event.target.value)}/>
        </label>}
        <button disabled={!valid} className="min-h-10 rounded-md border border-studio-line px-3 font-semibold disabled:opacity-70">
          {busy?"Opslaan…":testing?"Testresultaat vastleggen":"Testversie overdragen"}
        </button>
      </fieldset>
    </form>}
    {error&&<p role="alert" className="text-accent-red">{error}</p>}
  </section>;
}

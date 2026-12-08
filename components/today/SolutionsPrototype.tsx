"use client";
import {useState} from "react";
import type {DiscoveryCase} from "@/lib/divisions/solutions-discovery";
import {assessLeadTimes,readLeadTimeSpec} from "@/lib/divisions/solutions-prototype";

const field="mt-1 block w-full rounded-md border border-studio-line bg-surface px-2 py-2 text-sm";
export function SolutionsPrototype({item,disabled,onSaved}:{item:DiscoveryCase;disabled:boolean;onSaved:(item:DiscoveryCase)=>void}){
  const [values,setValues]=useState({maxMinutes:"",sampleSize:"",minOnTime:""}),[checked,setChecked]=useState(false);
  const [sample,setSample]=useState(""),[trial,setTrial]=useState<ReturnType<typeof assessLeadTimes>|null>(null);
  const [busy,setBusy]=useState(false),[error,setError]=useState("");
  const spec=readLeadTimeSpec(Object.fromEntries(Object.entries(values).map(([key,v])=>[key,/^\d+$/.test(v)?Number(v):null])));
  const prototype=item.sandboxPrototype;
  const fields=[["maxMinutes","Maximale doorlooptijd in minuten"],["sampleSize","Aantal testaanvragen"],["minOnTime","Minimaal op tijd"]] as const;
  async function run(){
    if(!spec||!checked||busy||disabled)return;
    setBusy(true);setError("");
    try{
      const response=await fetch("/api/pilot/solutions-workbench",{method:"POST",
        headers:{"content-type":"application/json","X-MioOS-Pilot-Action":"solutions-workbench"},
        body:JSON.stringify({action:"run-sandbox-prototype",id:item.id,revision:item.revision,spec,matchesCustomerGoal:checked})});
      const result=await response.json();
      if(!response.ok){setError(result.error??"Proef niet uitgevoerd.");return;}
      onSaved(result.case as DiscoveryCase);
    }catch{setError("Proef niet uitgevoerd.");}finally{setBusy(false);}
  }
  function evaluate(){
    if(!prototype?.evidence.passed)return;
    setTrial(null);setError("");
    const rows=sample.trim().split(/[\s,;]+/);
    try{
      if(!rows.every(row=>/^\d+$/.test(row)))throw new Error();
      setTrial(assessLeadTimes(prototype.spec,rows.map(Number)));
    }catch{setError("Geef precies "+prototype.spec.sampleSize+" fictieve doorlooptijden in hele minuten op.");}
  }
  if(!item.order?.acceptanceReview||(!prototype&&item.deliveryAttempts?.length))return null;
  return <section className="space-y-2 rounded-md border border-studio-line bg-surface p-3 text-sm">
    <h4 className="font-serif text-lg">MioOS-bouwproef · doorlooptijd</h4>
    <p className="text-text-secondary">Alleen voor klantdoelen die met een tijdsgrens en een steekproef te meten zijn. Geen koppeling of uitrol.</p>
    {!prototype?<form onSubmit={event=>{event.preventDefault();void run();}}>
      <fieldset disabled={disabled||busy} className="space-y-2">
        <p><strong>Klantdoel:</strong> {item.notes.success}</p>
        <div className="grid gap-2 sm:grid-cols-3">{fields.map(([id,label])=><label key={id} className="block font-semibold">{label}
          <input inputMode="numeric" maxLength={5} value={values[id]} className={field} onChange={event=>{setValues({...values,[id]:event.target.value});setChecked(false);}}/>
        </label>)}</div>
        <p className="text-text-secondary">Voer de al berekende minuten in. Dit hulpmiddel berekent geen werkdagen uit kalenderdatums.</p>
        <label className="flex items-start gap-2"><input type="checkbox" className="mt-1" checked={checked}
          onChange={event=>setChecked(event.target.checked)}/>Deze meetgrens komt overeen met het bevestigde klantdoel.</label>
        <button disabled={!checked||!spec} className="min-h-10 rounded-md border border-studio-line px-3 font-semibold disabled:opacity-70">
          {busy?"Bouwen en testen…":"Maak en test het hulpmiddel"}
        </button>
      </fieldset>
    </form>:<div className="space-y-2">
      <p><strong>{prototype.evidence.passed?"Interne bouwproef geslaagd":"Interne bouwproef mislukt"}.</strong> {prototype.spec.minOnTime} van {prototype.spec.sampleSize} binnen {prototype.spec.maxMinutes} minuten.</p>
      <p>Op fictieve data: {prototype.evidence.expectedPassCount} op tijd slaagt, {prototype.evidence.expectedFailCount} op tijd faalt.
        {prototype.evidence.emptySampleRejected?" Lege invoer wordt geweigerd.":""} Dit is geen Delivery- of klantakkoord.</p>
      {prototype.evidence.passed&&<form className="space-y-2" onSubmit={event=>{event.preventDefault();evaluate();}}>
        <label className="block font-semibold">Probeer het opgebouwde hulpmiddel met fictieve doorlooptijden
          <textarea maxLength={1600} rows={2} className={field} value={sample} onChange={event=>{setSample(event.target.value);setTrial(null);setError("");}}/>
        </label>
        <button className="min-h-10 rounded-md border border-studio-line px-3 font-semibold">Meet de proefreeks</button>
        {trial&&<p role="status">{trial.onTime} van {trial.total} op tijd · {trial.metTarget?"meetdoel gehaald":"meetdoel niet gehaald"}.</p>}
      </form>}
    </div>}
    {error&&<p role="alert" className="text-accent-red">{error}</p>}
  </section>;
}

"use client";
import {useState} from "react";
import type {DiscoveryCase} from "@/lib/divisions/solutions-discovery";
import {estimateCase,parseEuroInput} from "@/lib/divisions/solutions-economics";

const initial=(cents:number|undefined)=>cents===undefined?"":(cents/100).toFixed(2).replace(".",",");
const euro=(cents:number)=>new Intl.NumberFormat("nl-NL",{style:"currency",currency:"EUR"}).format(cents/100);
const pct=(value:number)=>new Intl.NumberFormat("nl-NL",{maximumFractionDigits:1}).format(value)+"%";
const field="mt-1 block w-full rounded-md border border-studio-line bg-surface px-2 py-2 text-sm";

export function SolutionsEstimate({item,disabled,onSaved}:{item:DiscoveryCase;disabled:boolean;onSaved:(value:DiscoveryCase)=>void}){
  const [price,setPrice]=useState(initial(item.estimate?.priceCents));
  const [cost,setCost]=useState(initial(item.estimate?.costCents));
  const [busy,setBusy]=useState(false),[error,setError]=useState(""),[status,setStatus]=useState("");
  const priceCents=parseEuroInput(price),costCents=parseEuroInput(cost);
  const preview=estimateCase(priceCents,costCents,"");
  async function save(){
    if(!preview||busy||disabled)return;
    setBusy(true);setError("");setStatus("");
    try{
      const response=await fetch("/api/pilot/solutions-workbench",{method:"POST",
        headers:{"content-type":"application/json","X-MioOS-Pilot-Action":"solutions-workbench"},
        body:JSON.stringify({action:"estimate",id:item.id,revision:item.revision,priceCents,costCents})});
      const data=await response.json();
      if(!response.ok){setError(data.error??"Raming niet opgeslagen.");return;}
      onSaved(data.case as DiscoveryCase);
      setStatus("Interne raming opgeslagen.");
    }catch{setError("Raming niet opgeslagen. Probeer het opnieuw.");}
    finally{setBusy(false);}
  }
  return <form className="space-y-2 rounded-md border border-studio-line bg-surface p-3" onSubmit={event=>{event.preventDefault();void save();}}>
    <h4 className="font-serif text-lg">Prijs en marge · interne raming</h4>
    <p className="text-sm text-text-secondary">Vergelijk verkoopprijs met uren, software en overige directe uitvoeringskosten. Bedragen zijn excl. btw en nog geen omzet.</p>
    <fieldset disabled={disabled||busy} className="space-y-2">
      <div className="grid gap-2 sm:grid-cols-2">
        <label className="text-sm font-semibold">Beoogde verkoopprijs (€)
          <input required inputMode="decimal" maxLength={10} value={price} onChange={event=>{setPrice(event.target.value);setStatus("");}} className={field}/>
        </label>
        <label className="text-sm font-semibold">Geschatte directe kosten (€)
          <input required inputMode="decimal" maxLength={10} value={cost} onChange={event=>{setCost(event.target.value);setStatus("");}} className={field}/>
        </label>
      </div>
      {preview&&<p className={"text-sm font-semibold "+(preview.contributionCents<=0?"text-accent-amber":"")}>
        {preview.contributionCents<0?"Verwacht verlies op directe kosten":"Verwachte brutobijdrage"}: {euro(preview.contributionCents)}
        {preview.ratePercent!==null?" · "+pct(preview.ratePercent):" · geen margepercentage bij €0 verkoopprijs"}
      </p>}
      <button disabled={!preview} className="min-h-10 rounded-md border border-studio-line px-3 text-sm font-semibold disabled:opacity-70">{busy?"Opslaan…":"Interne raming opslaan"}</button>
    </fieldset>
    {error&&<p role="alert" className="text-sm text-accent-red">{error}</p>}
    {status&&<p role="status" className="text-sm">{status}</p>}
  </form>;
}

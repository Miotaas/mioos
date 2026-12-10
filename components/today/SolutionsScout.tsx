"use client";
import {useEffect,useState,type FormEvent} from "react";
import type {Scout,discussionBrief} from "@/lib/divisions/solutions-scout";

import type {DirectoryCandidate} from "@/lib/divisions/solutions-directory";

import type {SiteCheck} from "@/lib/divisions/solutions-site-check";

type Item=Scout&{brief:ReturnType<typeof discussionBrief>};
type Directory={status:"pending"|"ok"|"unavailable";lastSuccessAt:string|null;siteChecking:boolean;candidates:(DirectoryCandidate&{brief:Item["brief"];siteCheck?:SiteCheck})[]};
const url="/api/pilot/solutions-scout";
const headers={"content-type":"application/json","X-MioOS-Pilot-Action":"solutions-scout"};
const control="mt-1 block w-full rounded-md border border-studio-line bg-surface px-2 py-2";
const button="rounded-md border border-studio-line px-3 py-2 font-semibold disabled:opacity-60";
const fields=[
  ["conversation","Wanneer en hoe is het gesprek gevoerd? (geen namen)",12,220],
  ["problem","Wat gaf het bedrijf zelf aan als knelpunt?",12,700],
  ["example","Welk concreet voorbeeld gaf het?",15,900],
  ["impact","Wat is volgens het bedrijf het gevolg?",5,450],
  ["success","Wanneer is het voor het bedrijf aantoonbaar beter? (indien besproken)",0,450],
] as const;

function SiteEvidence({check}:{check:SiteCheck}){
  if(!check.fact)return <p className="text-xs text-text-secondary">{check.status==="blocked"?"Websitecontrole niet toegestaan.":check.status==="no_signal"?"Geen concrete proceslink herkend.":"Websitecontrole niet gelukt."} Geen conclusie over het bedrijf.</p>;
  return <p className="text-xs text-text-secondary"><a className="underline" href={check.url} target="_blank" rel="noopener noreferrer">Op de website gezien</a>: ‘{check.fact.label}’ · <time dateTime={check.checkedAt}>{new Date(check.checkedAt).toLocaleDateString("nl-NL")}</time>. Geen bevestigd probleem.</p>;
}

export function SolutionsScout({onHandoff,onOpenCase}:{onHandoff:()=>void;onOpenCase:(id:string)=>void}){
  const [items,setItems]=useState<Item[]|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState(""),[status,setStatus]=useState("");
  const [directory,setDirectory]=useState<Directory|null>(null);
  useEffect(()=>{
    const abort=new AbortController();
    let timer:ReturnType<typeof setTimeout>;
    async function refresh(){
      try{
        const r=await fetch(url,{cache:"no-store",signal:abort.signal});
        if(r.status===404||abort.signal.aborted)return;
        if(!r.ok)throw new Error();
        const data=await r.json();
        if(abort.signal.aborted)return;
        setItems(data.items);setDirectory(data.directory??null);
        if(data.directory)timer=setTimeout(()=>void refresh(),data.directory.status==="pending"?4000:30000);
      }catch{if(!abort.signal.aborted)setError("De bedrijfsverkenningen konden niet worden geladen.");}
    }
    void refresh();
    return ()=>{abort.abort();clearTimeout(timer);};
  },[]);
  async function submit(event:FormEvent<HTMLFormElement>,action:"save"|"handoff"|"from-directory",domain?:string){
    event.preventDefault();
    if(busy)return;
    const form=event.currentTarget,data=new FormData(form);
    setBusy(true);setError("");setStatus("");
    try{
      const payload={...Object.fromEntries(data),action,domain,conversationHappened:data.get("conversationHappened")==="on"};
      const r=await fetch(url,{method:"POST",headers,body:JSON.stringify(payload)});
      const result=await r.json();
      if(!r.ok){setError(result.error??"Niet opgeslagen.");return;}
      const item=result.item as Item;
      setItems(previous=>[item,...(previous??[]).filter(old=>old.id!==item.id)]);
      setDirectory(previous=>previous?{...previous,candidates:previous.candidates.filter(candidate=>candidate.signal.domain!==item.signal.domain)}:null);
      form.reset();
      if(action==="handoff"){onHandoff();setStatus("Conceptcase opgeslagen. De klantvraag is nog niet bevestigd.");}
      else setStatus(r.status===201?"Gespreksbriefing voorbereid. Er is niets verstuurd.":"Voor dit domein bestaat al een verkenning.");
    }catch{setError("Niet opgeslagen. Probeer het opnieuw.");}
    finally{setBusy(false);}
  }
  if(!items&&!error)return null;
  const handoffs=items?.filter(i=>i.handoff).length??0;
  return <section aria-labelledby="solutions-scout" className="mt-4 rounded-lg border border-studio-line bg-surface-1 p-4 text-sm">
    <h2 id="solutions-scout" className="font-serif text-2xl">Solutions · eerste gesprekken</h2>
    <p className="text-text-secondary">{items?.length??0} bedrijfsverkenningen · {handoffs} gesprekken vastgelegd. Dit zijn geen klanten of opdrachten.</p>
    {error&&<p role="alert" className="mt-2 text-accent-amber">{error}</p>}
    {status&&<p role="status" className="mt-2 font-semibold">{status}</p>}
    {directory&&<details className="mt-2 rounded border border-studio-line p-3" open={directory.status==="pending"?true:undefined}>
      <summary className="cursor-pointer font-semibold">Automatisch gevonden rond Hoorn · {directory.candidates.length} bedrijven</summary>
      <p className="text-text-secondary">Kaartvermeldingen, geen gekwalificeerde leads. Websitebewijs staat apart; de fit moet nog worden gecontroleerd. Bron: <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer" className="underline">© OpenStreetMap-bijdragers</a>.</p>
      {directory.status==="pending"&&<p role="status">Eerste zoekronde loopt.</p>}
      {directory.status==="unavailable"&&<p role="status">OpenStreetMap is tijdelijk niet bereikbaar. Alleen eventuele bewaarde resultaten worden getoond.</p>}
      {directory.status==="ok"&&!directory.candidates.length&&<p>Geen nieuwe bedrijven in de laatste zoekronde.</p>}
      {directory.lastSuccessAt&&<p className="text-xs text-text-secondary">Laatst opgehaald: <time dateTime={directory.lastSuccessAt}>{new Date(directory.lastSuccessAt).toLocaleString("nl-NL")}</time></p>}
      <ul className="mt-2 space-y-2">{directory.candidates.map(item=><li key={item.signal.domain} className="rounded border border-studio-line px-2 py-2">
        <p className="font-semibold">{item.signal.company} · {item.category}</p>
        {item.siteCheck?<SiteEvidence check={item.siteCheck}/>:directory.siteChecking&&<p className="text-xs text-text-secondary">Nog geen bevinding van de website.</p>}
        <p className="text-text-secondary">{item.brief.questions[0]}</p>
        <div className="mt-1 flex flex-wrap items-center gap-2">
          <a href={item.mapUrl} target="_blank" rel="noopener noreferrer" className="underline">Kaartbron</a>
          <a href={item.signal.sourceUrl} target="_blank" rel="noopener noreferrer" className="underline">Vermelde website</a>
          <form onSubmit={event=>void submit(event,"from-directory",item.signal.domain)}><button disabled={busy} className={button}>Zet gespreksbriefing klaar</button></form>
        </div>
      </li>)}</ul>
    </details>}
    {items&&<details className="mt-2">
      <summary className="cursor-pointer font-semibold">Bedrijf verkennen</summary>
      <form className="mt-2" onSubmit={event=>void submit(event,"save")}>
        <fieldset className="grid gap-3 md:grid-cols-2" disabled={busy}>
          <label>Bedrijfsnaam<input name="company" required minLength={2} maxLength={100} className={control}/></label>
          <label>Openbare bron (HTTPS)<input name="sourceUrl" type="url" required maxLength={500} placeholder="https://" className={control}/></label>
          <label className="md:col-span-2">Wat kun je letterlijk uit de bron afleiden?<textarea name="observation" required minLength={15} maxLength={700} rows={2} className={control}/></label>
          <button className={button+" justify-self-start"}>Maak interne gespreksbriefing</button>
        </fieldset>
      </form>
    </details>}
    {items&&items.length>0&&<ul className="mt-2 space-y-2">
      {items.map(item=><li key={item.id} className="rounded border border-studio-line bg-surface p-3">
        <details>
          <summary className="cursor-pointer font-semibold">{item.signal.company} · {item.handoff?"Conceptcase":"Gesprek voorbereiden"}</summary>
          <p className="mt-2"><a href={item.signal.sourceUrl} target="_blank" rel="noopener noreferrer" className="font-semibold underline">{item.mapUrl?"Vermelde website":"Openbare bron"}: {item.signal.domain}</a></p>
          {item.mapUrl&&<a href={item.mapUrl} target="_blank" rel="noopener noreferrer" className="underline">Kaartvermelding</a>}
          {item.siteCheck&&<SiteEvidence check={item.siteCheck}/>}
          <p className="mt-1">{item.brief.observation}</p>
          <p className="text-text-secondary">{item.brief.assumption}</p>
          <ol className="ml-4 mt-2 list-decimal space-y-1">{item.brief.questions.map(question=><li key={question}>{question}</li>)}</ol>
          {item.handoff?<button type="button" onClick={()=>{if(item.handoff)onOpenCase(item.handoff.caseId);}} className="mt-2 inline-block font-semibold underline">Open klantcase</button>:
            <details className="mt-3 border-t border-studio-line pt-2">
              <summary className="cursor-pointer font-semibold">Gevoerd gesprek vastleggen</summary>
              <form className="mt-2" onSubmit={event=>void submit(event,"handoff",item.signal.domain)}>
                <fieldset disabled={busy} className="space-y-2">
                  <p className="text-text-secondary">Alleen wat het bedrijf zelf zei. Geen persoonsgegevens of contactgegevens.</p>
                  <div className="grid gap-2 md:grid-cols-2">{fields.map(([id,label,min,max])=><label key={id}>{label}<textarea name={id} minLength={min} maxLength={max} required={min>0} rows={2} className={control}/></label>)}</div>
                  <label className="flex items-start gap-2"><input className="mt-1" type="checkbox" name="conversationHappened" required/>Dit gesprek is gevoerd. Deze notities komen uit dat gesprek.</label>
                  <button className={button}>Zet over als onbevestigde conceptcase</button>
                </fieldset>
              </form>
            </details>}
        </details>
      </li>)}
    </ul>}
  </section>;
}

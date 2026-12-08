"use client";
import {useEffect,useState,type FormEvent} from "react";
import type {Scout,discussionBrief} from "@/lib/divisions/solutions-scout";

type Item=Scout&{brief:ReturnType<typeof discussionBrief>};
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

export function SolutionsScout({onHandoff}:{onHandoff:()=>void}){
  const [items,setItems]=useState<Item[]|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState(""),[status,setStatus]=useState("");
  useEffect(()=>{
    const abort=new AbortController();
    (async()=>{
      try{
        const r=await fetch(url,{cache:"no-store",signal:abort.signal});
        if(r.status===404||abort.signal.aborted)return;
        if(!r.ok)throw new Error();
        const data=await r.json();
        if(!abort.signal.aborted)setItems(data.items);
      }catch{if(!abort.signal.aborted)setError("De bedrijfsverkenningen konden niet worden geladen.");}
    })();
    return ()=>abort.abort();
  },[]);
  async function submit(event:FormEvent<HTMLFormElement>,action:"save"|"handoff",domain?:string){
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
          <p className="mt-2"><a href={item.signal.sourceUrl} target="_blank" rel="noopener noreferrer" className="font-semibold underline">Openbare bron: {item.signal.domain}</a></p>
          <p className="mt-1">{item.brief.observation}</p>
          <p className="text-text-secondary">{item.brief.assumption}</p>
          <ol className="ml-4 mt-2 list-decimal space-y-1">{item.brief.questions.map(question=><li key={question}>{question}</li>)}</ol>
          {item.handoff?<a href={"#solutions-case-"+item.handoff.caseId} className="mt-2 inline-block font-semibold underline">Naar conceptcase</a>:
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

"use client";
import {useEffect,useState} from "react";
import {discoveryFields,emptyNotes,readyForReview,type DiscoveryCase,type Notes} from "@/lib/divisions/solutions-discovery";

const url="/api/pilot/solutions-workbench";
const headers={"content-type":"application/json","X-MioOS-Pilot-Action":"solutions-workbench"};
const button="min-h-10 rounded-md border border-studio-line px-3 text-sm font-semibold disabled:opacity-70";
const primary=button+" border-transparent bg-accent-cyan text-white";

export function SolutionsWorkbench(){
  const [pilot,setPilot]=useState(false),[enabled,setEnabled]=useState(false);
  const [cases,setCases]=useState<DiscoveryCase[]>([]),[selected,setSelected]=useState<DiscoveryCase|null>(null);
  const [notes,setNotes]=useState<Notes>(emptyNotes),[confirmed,setConfirmed]=useState(false),[dirty,setDirty]=useState(false);
  const [scope,setScope]=useState(""),[approved,setApproved]=useState(false);
  const [busy,setBusy]=useState<"save"|"propose"|"approve-build"|null>(null),[error,setError]=useState(""),[status,setStatus]=useState("");
  useEffect(()=>{
    const controller=new AbortController();
    fetch(url,{cache:"no-store",signal:controller.signal}).then(async res=>{
      if(!res.ok)return;
      const data=await res.json();
      if(!controller.signal.aborted){setPilot(true);setEnabled(data.enabled);setCases(data.cases);}
    }).catch(()=>{});
    return ()=>controller.abort();
  },[]);
  function select(item:DiscoveryCase|null){
    setSelected(item);setNotes(item?.notes??emptyNotes);setConfirmed(item?.confirmed??false);
    setScope("");setApproved(false);setDirty(false);setError("");setStatus("");
  }
  async function submit(action:"save"|"propose"|"approve-build"){
    if(busy)return;
    if(action==="propose"&&(!enabled||!selected?.confirmed||dirty))return;
    if(action==="approve-build"&&(!selected?.proposal||dirty||!approved||scope.trim().length<15))return;
    setError("");setStatus("");setBusy(action);
    try{
      const data=action==="save"?{action,id:selected?.id,revision:selected?.revision,notes,confirmed}
        :{action,id:selected?.id,revision:selected?.revision,...(action==="approve-build"?{scope,approved}:{})};
      const response=await fetch(url,{method:"POST",headers,body:JSON.stringify(data)});
      const payload=await response.json();
      if(!response.ok){setError(payload.error??"Deze stap is niet afgerond.");return;}
      const item=payload.case as DiscoveryCase;
      setCases(previous=>[item,...previous.filter(other=>other.id!==item.id)]);
      select(item);
      setStatus(action==="approve-build"?"Bouwopdracht klaargezet voor Engineering.":action==="propose"?"Voorstel toegevoegd aan deze case.":item.confirmed?"Klantvraag bevestigd.":"Gespreksnotities opgeslagen.");
    }catch{setError("Deze stap is niet afgerond. Probeer het opnieuw.");}
    finally{setBusy(null);}
  }
  if(!pilot)return null;
  const proposal=!dirty?selected?.proposal:null;
  return <section aria-labelledby="solutions-workbench-title" className="mt-4 rounded-lg border border-studio-line bg-surface-1 p-4">
    <h2 id="solutions-workbench-title" className="font-serif text-2xl">Solutions · klantcases</h2>
    <p className="mt-1 text-sm text-text-secondary">Begin bij wat de klant vertelde. De werkers mogen pas een oplossing voorstellen als probleem en succescriterium bevestigd zijn.</p>
    <form className="mt-3 space-y-3" onSubmit={event=>{event.preventDefault();void submit("save");}}>
      <fieldset disabled={busy!==null} className="space-y-3">
        <label className="block text-sm font-semibold">Open klantcase
          <select className="mt-1 block w-full rounded-md border border-studio-line bg-surface px-2 py-2" value={selected?.id??""}
            onChange={event=>select(cases.find(item=>item.id===event.target.value)??null)} disabled={dirty}>
            <option value="">Nieuwe klantcase</option>
            {cases.map(item=><option key={item.id} value={item.id}>{item.notes.label} · {item.order?"wacht op Engineering":item.proposal?"voorstel":item.confirmed?"bevestigd":"discovery"}</option>)}
          </select>
        </label>
        <p className="text-sm text-text-secondary">Gebruik een interne casecode en geanonimiseerde notities. Geen namen, contactgegevens of inloggegevens.</p>
        <div className="grid gap-3 md:grid-cols-2">
          {discoveryFields.map(([key,label,limit])=><label key={key} className="block text-sm font-semibold">{label}
            <textarea required={key==="label"} rows={key==="label"||key==="source"?1:2} maxLength={limit} value={notes[key]} onChange={event=>{
              setNotes({...notes,[key]:event.target.value});setConfirmed(false);setDirty(true);setStatus("");
            }} className="mt-1 block w-full rounded-md border border-studio-line bg-surface px-2 py-2 text-sm"/>
            {key==="questions"&&<span className="mt-1 block font-normal text-text-secondary">Vul alleen vragen in die het ontwerp blokkeren. Laat dit leeg zodra ze zijn beantwoord.</span>}
          </label>)}
        </div>
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" className="mt-1" checked={confirmed} disabled={!readyForReview(notes)} onChange={event=>{setConfirmed(event.target.checked);setDirty(true);setStatus("");}}/>
          De klant heeft het probleem en het succescriterium bevestigd.
        </label>
        <div className="flex flex-wrap gap-2">
          <button className={primary} disabled={!notes.label.trim()||!dirty}>{busy==="save"?"Opslaan…":"Klantcase opslaan"}</button>
          {dirty&&<button type="button" className={button} onClick={()=>select(selected)}>Wijzigingen verwerpen</button>}
          {enabled&&selected?.confirmed&&!proposal&&<button type="button" disabled={dirty} className={button} onClick={()=>void submit("propose")}>{busy==="propose"?"Werkers zijn bezig…":"Maak intern voorstel"}</button>}
        </div>
      </fieldset>
    </form>
    {!enabled&&<p className="mt-3 text-sm text-text-secondary">Discovery werkt al. Voorstellen starten zodra een lokaal AI-model is ingesteld.</p>}
    {error&&<p role="alert" className="mt-3 text-sm text-accent-red">{error}</p>}
    {status&&<p role="status" className="mt-3 text-sm">{status}</p>}
    {proposal&&<div className="mt-4 space-y-3">
      <h3 className="font-serif text-xl">Intern voorstel</h3>
      <p className="text-sm text-text-secondary">Nog niet gebouwd of getest. Er is niets naar de klant verstuurd.</p>
      <div className="grid gap-3 lg:grid-cols-2">
        {[proposal.stages.at(-1),...proposal.stages.slice(0,-1)].map(stage=>stage&&<div key={stage.title} className="rounded-md border border-studio-line bg-surface p-3 break-words">
          <h4 className="font-serif text-lg">{stage.title}</h4>
          <dl className="space-y-2 text-sm">{Object.entries(stage.fields).map(([label,value])=><div key={label}>
            <dt className="font-semibold">{label}</dt><dd className="whitespace-pre-wrap">{value}</dd>
          </div>)}</dl>
        </div>)}
      </div>
      {selected?.order?<div className="rounded-md border border-studio-line bg-surface p-3 text-sm">
        <h4 className="font-serif text-lg">Wacht op Engineering</h4>
        <p><strong>Afbakening:</strong> {selected.order.scope}</p>
        <p><strong>Succes voor deze klant:</strong> {selected.order.success}</p>
        <p><strong>Geplande acceptatietests:</strong> {selected.order.acceptanceTests}</p>
        <p className="mt-1 text-text-secondary">De opdracht staat bij deze case. Er is nog geen uitvoering gestart.</p>
      </div>:<form className="space-y-2 rounded-md border border-studio-line bg-surface p-3" onSubmit={event=>{event.preventDefault();void submit("approve-build");}}>
        <h4 className="font-serif text-lg">Klaarzetten voor Engineering</h4>
        <p className="text-sm text-text-secondary">Kies wat het eerste prototype wél en niet moet doen. De opdracht gebruikt deze versie van de klantcase en start geen uitvoering.</p>
        <label className="block text-sm font-semibold">Afbakening
          <textarea rows={2} maxLength={1000} value={scope} onChange={event=>{setScope(event.target.value);setApproved(false);}} className="mt-1 block w-full rounded-md border border-studio-line bg-surface px-2 py-2 text-sm"/>
        </label>
        <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1" checked={approved} onChange={event=>setApproved(event.target.checked)}/>Ik keur deze opdracht goed voor de testomgeving.</label>
        <button className={primary} disabled={busy!==null||!approved||scope.trim().length<15}>Bouwopdracht klaarzetten</button>
      </form>}
    </div>}
  </section>;
}

"use client";
import {useEffect,useEffectEvent,useRef,useState} from "react";
import {currentPilotReview,type PilotReviewTarget} from "@/lib/divisions/holding-opportunities";
import {discoveryFields,emptyNotes,readyForReview,type DiscoveryCase,type Notes} from "@/lib/divisions/solutions-discovery";

import {SolutionsPrototype} from "./SolutionsPrototype";
import {SolutionsDelivery} from "./SolutionsDelivery";
import {SolutionsEstimate} from "./SolutionsEstimate";
import {caseStage,companyQueue,departments} from "@/lib/divisions/solutions-pipeline";

const url="/api/pilot/solutions-workbench";
const headers={"content-type":"application/json","X-MioOS-Pilot-Action":"solutions-workbench"};
const button="min-h-10 rounded-md border border-studio-line px-3 text-sm font-semibold disabled:opacity-70";
const primary=button+" border-transparent bg-accent-cyan text-white";

type CaseCursor={beforeAt:string;beforeId:string};
type CasePage={enabled:boolean;autoResearch:boolean;cases:DiscoveryCase[];next:CaseCursor|null};
export type WorkbenchTarget=PilotReviewTarget|{id:string;kind:"case"};

export function SolutionsWorkbench({reload=0,reviewTarget,onChanged,onClose}:{reload?:number;reviewTarget?:WorkbenchTarget|null;onChanged?:()=>void;onClose?:()=>void}={}){
  const detail=useRef<HTMLDivElement>(null),notice=useRef<HTMLDivElement>(null);
  const [focusReview,setFocusReview]=useState(0);
  const [targetNotice,setTargetNotice]=useState("");
  const [open,setOpen]=useState(false);
  const [pilot,setPilot]=useState(false),[enabled,setEnabled]=useState(false),[autoResearch,setAutoResearch]=useState(false);
  const [cases,setCases]=useState<DiscoveryCase[]>([]),[selected,setSelected]=useState<DiscoveryCase|null>(null);
  const [firstCursor,setFirstCursor]=useState<CaseCursor|null>(null),[olderCursor,setOlderCursor]=useState<CaseCursor|null|undefined>();
  const [olderCases,setOlderCases]=useState<DiscoveryCase[]>([]),[loadingOlder,setLoadingOlder]=useState(false),[olderError,setOlderError]=useState("");
  const [notes,setNotes]=useState<Notes>(emptyNotes),[confirmed,setConfirmed]=useState(false),[dirty,setDirty]=useState(false);
  const [testMethod,setTestMethod]=useState(""),[testEvidence,setTestEvidence]=useState("");
  const [scope,setScope]=useState(""),[approved,setApproved]=useState(false);
  const [busy,setBusy]=useState<"save"|"propose"|"approve-build"|null>(null),[error,setError]=useState(""),[status,setStatus]=useState("");
  useEffect(()=>{
    const controller=new AbortController();
    let timer:ReturnType<typeof setTimeout>;
    async function refresh(){
      try{
        const res=await fetch(url,{cache:"no-store",signal:controller.signal});
        if(!res.ok||controller.signal.aborted)return;
        const data=await res.json() as CasePage;
        if(controller.signal.aborted)return;
        setPilot(true);setEnabled(data.enabled);setAutoResearch(data.autoResearch);setCases(data.cases);setFirstCursor(data.next);
        setSelected(previous=>{
          const item=data.cases.find(c=>c.id===previous?.id&&c.revision===previous.revision);
          return previous&&item&&(previous.researchJob?.status!==item.researchJob?.status||previous.researchJob?.retryAt!==item.researchJob?.retryAt||previous.proposal!==null&&item.proposal===null||!previous.proposal&&item.proposal)
            ?item:previous;
        });
        if(data.autoResearch)timer=setTimeout(()=>void refresh(),3500);
      }catch{if(!controller.signal.aborted)timer=setTimeout(()=>void refresh(),5000);}
    }
    void refresh();
    return ()=>{controller.abort();clearTimeout(timer);};
  },[reload]);
  function select(item:DiscoveryCase|null){
    setSelected(item);setNotes(item?.notes??emptyNotes);setConfirmed(item?.confirmed??false);
    setTestMethod(item?.proposal?.acceptancePlan?.draftMethod??"");setTestEvidence("");
    setScope("");setApproved(false);setDirty(false);setError("");setStatus("");
  }
  const openReviewedCase=useEffectEvent((current:DiscoveryCase[],target:WorkbenchTarget)=>{
    if(dirty||busy||scope||testEvidence||approved||
      (selected&&testMethod!==(selected.proposal?.acceptancePlan?.draftMethod??""))){
      setTargetNotice("Rond je huidige casebewerking af voordat je een ander dossier opent.");
      return;
    }
    const item=target.kind==="case"?current.find(row=>row.id===target.id):currentPilotReview(current,target);
    if(!item){
      setTargetNotice("Dit dossier is intussen gewijzigd of niet meer open. Vernieuw het overzicht.");
      return;
    }
    setTargetNotice("");select(item);setOpen(true);
    setFocusReview(n=>n+1);
  });
  const [localTarget,setLocalTarget]=useState<WorkbenchTarget|null>(null);
  const targetRequest=localTarget??reviewTarget;
  useEffect(()=>{
    if(!targetRequest)return;
    const controller=new AbortController();
    const target=targetRequest;
    async function open(){
      try{
        const params=new URLSearchParams(target.kind==="case"?{caseId:target.id}:{[target.kind==="blocker"?"blockerId":"reviewId"]:target.id,revision:String(target.revision)});
        const res=await fetch(url+"?"+params,{cache:"no-store",signal:controller.signal});
        if(controller.signal.aborted)return;
        if(res.status===404||res.status===409){openReviewedCase([],target);return;}
        if(!res.ok)throw new Error();
        const data=await res.json() as {case:DiscoveryCase;enabled:boolean;autoResearch:boolean};
        if(!controller.signal.aborted){
          setPilot(true);setEnabled(data.enabled);setAutoResearch(data.autoResearch);
          openReviewedCase([data.case],target);
        }
      }catch{if(!controller.signal.aborted)setTargetNotice("Dit dossier kon niet worden geladen. Probeer het opnieuw.");}
    }
    void open();
    return ()=>controller.abort();
  // Effect events read the current form state without restarting the request.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  },[targetRequest]);
  useEffect(()=>{if(reviewTarget)setLocalTarget(null);},[reviewTarget]);
  useEffect(()=>{
    if(focusReview===0)return;
    detail.current?.scrollIntoView({block:"start"});
    detail.current?.focus({preventScroll:true});
  },[focusReview]);
  useEffect(()=>{if(targetNotice){notice.current?.scrollIntoView({block:"nearest"});notice.current?.focus({preventScroll:true});}},[targetNotice]);
  async function submit(action:"save"|"propose"|"approve-build"){
    if(busy)return;
    if(action==="propose"&&(!enabled||!selected?.confirmed||dirty))return;
    if(action==="approve-build"&&(!selected?.proposal||dirty||!approved||scope.trim().length<15||testMethod.trim().length<30||testEvidence.trim().length<15))return;
    setError("");setStatus("");setBusy(action);
    try{
      const data=action==="save"?{action,id:selected?.id,revision:selected?.revision,notes,confirmed}
        :{action,id:selected?.id,revision:selected?.revision,...(action==="approve-build"?{scope,approved,testPlanReviewed:approved,testMethod,testEvidence}:{})};
      const response=await fetch(url,{method:"POST",headers,body:JSON.stringify(data)});
      const payload=await response.json();
      if(!response.ok){setError(payload.error??"Deze stap is niet afgerond.");return;}
      const item=payload.case as DiscoveryCase;
      setCases(previous=>[item,...previous.filter(other=>other.id!==item.id)]);
      select(item);
      onChanged?.();
      setStatus(action==="approve-build"?"Bouwopdracht klaargezet voor Engineering.":action==="propose"?(item.proposal?"Voorstel toegevoegd aan deze case.":"Onderzoek klaargezet."):item.confirmed?(item.researchJob?"Klantvraag bevestigd. Het onderzoek start vanzelf.":"Klantvraag bevestigd."):"Gespreksnotities opgeslagen.");
    }catch{setError("Deze stap is niet afgerond. Probeer het opnieuw.");}
    finally{setBusy(null);}
  }
  if(!pilot&&!targetNotice)return null;
  const proposal=!dirty?selected?.proposal:null;
  const nextCursor=olderCursor===undefined?firstCursor:olderCursor;
  async function loadOlderCases(){
    if(!nextCursor||loadingOlder)return;
    setLoadingOlder(true);setOlderError("");
    try{
      const response=await fetch(url+"?"+new URLSearchParams(nextCursor),{cache:"no-store"});
      if(!response.ok)throw new Error();
      const page=await response.json() as CasePage;
      setOlderCases(previous=>[...previous,...page.cases.filter(item=>!previous.some(old=>old.id===item.id))]);
      setOlderCursor(page.next);
    }catch{setOlderError("Oudere klantcases konden niet worden geladen. Probeer het opnieuw.");}
    finally{setLoadingOlder(false);}
  }
  const queue=companyQueue([...cases,...olderCases.filter(item=>!cases.some(recent=>recent.id===item.id))]);
  const reviewCount=queue.filter(item=>caseStage(item)==="review").length;
  const stage=selected?departments[caseStage(selected)]:departments.discovery;
  function openCase(item:DiscoveryCase|null){select(item);setOpen(true);}
  function closeCase(){select(null);setOpen(false);onClose?.();}
  return <section aria-labelledby="solutions-workbench-title" className="mt-4 rounded-lg border border-studio-line bg-surface-1 p-4">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 id="solutions-workbench-title" className="font-serif text-2xl">Solutions · klantcases</h2>
      <button type="button" className={primary} disabled={dirty||busy!==null} onClick={()=>openCase(null)}>Nieuwe klantcase</button>
    </div>
    {targetNotice&&<div ref={notice} tabIndex={-1} role="status" className="mt-2 rounded border border-studio-line p-2 text-sm text-accent-amber">
      {targetNotice} <button type="button" className={button} onClick={()=>{setTargetNotice("");if(!open)onClose?.();}}>Sluiten</button>
    </div>}
    <p className="mt-1 text-sm text-text-secondary">Head of Solutions bewaakt de overdracht. Iedere case heeft één eigenaar voor de volgende stap.</p>
    {queue.length>0?<div className="mt-3">
      <p className="text-sm font-semibold">{queue.length} {queue.length===1?"klantcase":"klantcases"} · {reviewCount} wacht{reviewCount===1?"":"en"} op jouw besluit in deze lijst</p>
      <ul className="mt-2 max-h-72 space-y-1.5 overflow-auto">
        {queue.map(item=>{
          const state=caseStage(item),phase=departments[state];
          return <li key={item.id}><button id={"solutions-case-"+item.id} type="button" onClick={()=>cases.some(row=>row.id===item.id)?openCase(item):setLocalTarget({id:item.id,kind:"case"})} aria-expanded={open&&selected?.id===item.id}
            aria-controls="solutions-case-detail" disabled={dirty||busy!==null} className={button+" w-full py-2 text-left"}>
            <span className="flex flex-wrap justify-between gap-x-3"><span>{item.notes.label}</span>
            <span className={state==="review"?"text-accent-amber":"text-text-secondary"}>{phase.label}</span></span>
            <span className="block text-xs font-normal text-text-secondary">{phase.owner} · {item.researchJob?.status==="blocked"?"Onderzoek geblokkeerd. Bekijk de case.":item.researchJob?.status==="queued"?(item.researchJob.retryAt?"Tijdelijke modelstoring. MioOS probeert het zelf opnieuw.":"Onderzoek wacht op de lokale werker."):item.researchJob?.status==="running"?"Lokaal onderzoek loopt.":state==="design"&&!enabled?"Lokaal AI-model ontbreekt.":phase.next}</span>
          </button></li>;
        })}
      </ul>
      {nextCursor&&<button type="button" className={button+" mt-2"} disabled={loadingOlder} onClick={()=>void loadOlderCases()}>{loadingOlder?"Laden…":"Toon oudere klantcases"}</button>}
      {olderError&&<p role="status" className="text-sm text-accent-amber">{olderError}</p>}
    </div>:<p className="mt-3 text-sm text-text-secondary">Nog geen cases. Begin met een gesprek en leg vast wat voor de klant als succes telt.</p>}
    <div ref={detail} tabIndex={-1} id="solutions-case-detail" hidden={!open} className="mt-4 border-t border-studio-line pt-3">
    {open&&<>
    <div className="flex flex-wrap items-start justify-between gap-2">
      <div><h3 className="font-serif text-xl">{selected?.notes.label??"Nieuwe klantcase"}</h3>
      <p className="text-sm text-text-secondary">{stage.owner} · {stage.label}</p></div>
      <button type="button" className={button} disabled={dirty||busy!==null} onClick={closeCase}>Sluit case</button>
    </div>
    {selected?.confirmed&&!proposal?.acceptancePlan&&!selected.order&&<div className="mt-3">
      {autoResearch&&selected.researchJob?.status&&selected.researchJob.status!=="blocked"?
        <p role="status" className="text-sm text-text-secondary">{selected.researchJob.status==="running"?"Onderzoek loopt automatisch.":selected.researchJob.retryAt?"Tijdelijke modelstoring. MioOS probeert het één keer automatisch opnieuw.":"Onderzoek staat in de wachtrij."}</p>:enabled?<button type="button" disabled={dirty||busy!==null} className={primary} onClick={()=>void submit("propose")}>{busy==="propose"?"Werkers zijn bezig…":proposal?"Werk acceptatietestplan bij":selected.researchJob?.status==="blocked"?"Probeer onderzoek opnieuw":autoResearch?"Zet onderzoek klaar":"Maak intern voorstel"}</button>
      :<p className="text-sm text-text-secondary">Voor dit voorstel is een lokaal AI-model nodig.</p>}
    </div>}
    <details key={selected?.id??"new"} open={!selected?.confirmed||dirty?true:undefined} className="mt-3 rounded-md border border-studio-line p-3">
      <summary className="cursor-pointer text-sm font-semibold">Klantvraag en gespreksnotities</summary>
      <form className="mt-3 space-y-3" onSubmit={event=>{event.preventDefault();void submit("save");}}>
      <fieldset disabled={busy!==null} className="space-y-3">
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
        </div>
      </fieldset>
    </form>
    </details>
    {error&&<p role="alert" className="mt-3 text-sm text-accent-red">{error}</p>}
    {status&&<p role="status" className="mt-3 text-sm">{status}</p>}
    {proposal&&<div className="mt-4 space-y-3">
      <h3 className="font-serif text-xl">Intern voorstel</h3>
      {proposal.acceptancePlan&&<p className="rounded-md border border-studio-line bg-surface p-3 text-sm">
        <strong>Letterlijk bevestigd door de klant:</strong> {proposal.acceptancePlan.criterion}
      </p>}
      <p className="text-sm text-text-secondary">Nog niet gebouwd of getest. Er is niets naar de klant verstuurd.</p>
      <div className="grid gap-3 lg:grid-cols-2">
        {[proposal.stages.at(-1),...proposal.stages.slice(0,-1)].map(stage=>stage&&<div key={stage.title} className="rounded-md border border-studio-line bg-surface p-3 break-words">
          <h4 className="font-serif text-lg">{stage.title}</h4>
          <dl className="space-y-2 text-sm">{Object.entries(stage.fields).map(([label,value])=><div key={label}>
            <dt className="font-semibold">{label}</dt><dd className="whitespace-pre-wrap">{value}</dd>
          </div>)}</dl>
        </div>)}
      </div>
      {selected&&<SolutionsEstimate key={selected.id+":"+selected.revision} item={selected} disabled={busy!==null} onSaved={item=>{
        setCases(previous=>previous.map(other=>other.id===item.id?{...other,estimate:item.estimate}:other));
        setSelected(current=>current?.id===item.id&&current.revision===item.revision?{...current,estimate:item.estimate}:current);
      }}/>}
      {selected?.order?<div className="rounded-md border border-studio-line bg-surface p-3 text-sm">
        <h4 className="font-serif text-lg">Bouwopdracht</h4>
        <p><strong>Afbakening:</strong> {selected.order.scope}</p>
        <p><strong>Succes voor deze klant:</strong> {selected.order.success}</p>
        <p><strong>Geplande acceptatietests:</strong> {selected.order.acceptanceTests}</p>
        {selected.order.acceptanceReview&&<p><strong>Vereist testbewijs:</strong> {selected.order.acceptanceReview.evidence}</p>}
        <p className="mt-1 text-text-secondary">Deze opdracht start geen automatische uitvoering.</p>
      </div>:proposal.acceptancePlan?<form className="space-y-2 rounded-md border border-studio-line bg-surface p-3" onSubmit={event=>{event.preventDefault();void submit("approve-build");}}>
        <h4 className="font-serif text-lg">Klaarzetten voor Engineering</h4>
        <p className="text-sm text-text-secondary">Kies wat het eerste prototype wél en niet moet doen. De opdracht gebruikt deze versie van de klantcase en start geen uitvoering.</p>
        <label className="block text-sm font-semibold">Afbakening
          <textarea rows={2} maxLength={1000} value={scope} onChange={event=>{setScope(event.target.value);setApproved(false);}} className="mt-1 block w-full rounded-md border border-studio-line bg-surface px-2 py-2 text-sm"/>
        </label>
        <label className="block text-sm font-semibold">Hoe meet Delivery het bevestigde klantdoel?
          <textarea rows={3} maxLength={1200} value={testMethod} onChange={event=>{setTestMethod(event.target.value);setApproved(false);}}
            className="mt-1 block w-full rounded-md border border-studio-line bg-surface px-2 py-2 text-sm"/>
        </label>
        <label className="block text-sm font-semibold">Welk testbewijs verwacht je?
          <textarea rows={2} maxLength={700} value={testEvidence} onChange={event=>{setTestEvidence(event.target.value);setApproved(false);}}
            className="mt-1 block w-full rounded-md border border-studio-line bg-surface px-2 py-2 text-sm"/>
        </label>
        <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1" checked={approved} onChange={event=>setApproved(event.target.checked)}/>Ik heb de meetmethode met het klantdoel vergeleken en keur deze opdracht voor de testomgeving goed.</label>
        <button className={primary} disabled={busy!==null||!approved||scope.trim().length<15||testMethod.trim().length<30||testEvidence.trim().length<15}>Bouwopdracht klaarzetten</button>
      </form>:<p className="text-sm text-text-secondary">Werk eerst het acceptatietestplan bij.</p>}
      {selected?.order&&<SolutionsPrototype key={selected.id+":"+selected.revision} item={selected} disabled={busy!==null} onSaved={item=>{
        setCases(previous=>previous.map(other=>other.id===item.id&&other.revision===item.revision?{...other,sandboxPrototype:item.sandboxPrototype}:other));
        setSelected(current=>current?.id===item.id&&current.revision===item.revision?{...current,sandboxPrototype:item.sandboxPrototype}:current);
      }}/>}
      {selected?.order&&<SolutionsDelivery key={selected.id+":"+selected.revision+":"+(selected.deliveryAttempts?.at(-1)?.id??"")+":"+(selected.deliveryAttempts?.at(-1)?.result?.outcome??"")}
        item={selected} disabled={busy!==null} onSaved={item=>{
          setCases(previous=>previous.map(other=>other.id===item.id&&other.revision===item.revision?{...other,deliveryAttempts:item.deliveryAttempts}:other));
          setSelected(current=>current?.id===item.id&&current.revision===item.revision?{...current,deliveryAttempts:item.deliveryAttempts}:current);
        }}/>}
    </div>}
    </>}
    </div>
  </section>;
}

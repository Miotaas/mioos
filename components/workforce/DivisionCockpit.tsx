"use client";
import {useEffect,useRef,useState} from "react";
import {ArrowRight,RefreshCw,Search} from "lucide-react";
import {DIVISIONS,type DivisionSlug} from "@/lib/divisions/organization";
import {MANDATES} from "@/lib/divisions/mandates";
import {cockpitRows,type CockpitRow} from "@/lib/divisions/division-cockpit";
import {pilotReviewTarget,type Opportunity,type PilotReviewTarget} from "@/lib/divisions/holding-opportunities";
import {SolutionsWorkbench} from "@/components/today/SolutionsWorkbench";
import type {Scout} from "@/lib/divisions/solutions-scout";
import {WorkforceView} from "./WorkforceView";
type Tab="Overzicht"|"Kansen"|"Projecten"|"Team"|"Resultaten";
const tabs:Tab[]=["Overzicht","Kansen","Projecten","Team","Resultaten"];
const panel="rounded-xl border border-studio-line bg-surface-1 p-4";
const button="rounded-lg border border-studio-line px-3 py-2 text-sm hover:bg-[#e3ebdd] focus-visible:outline focus-visible:outline-2";
const muted="text-text-secondary";
export function DivisionCockpit(){
  const [division,setDivision]=useState<DivisionSlug>("mio-solutions");
  const [tab,setTab]=useState<Tab>("Overzicht");
  const [data,setData]=useState<{items:Opportunity[];scouts:Scout[];decisions:number}|null>(null);
  const [legacy,setLegacy]=useState(false);
  const [error,setError]=useState(false);
  const [loading,setLoading]=useState(true);
  const [refresh,setRefresh]=useState(0);
  const [search,setSearch]=useState("");
  const [page,setPage]=useState(0);
  const [status,setStatus]=useState("");
  const [review,setReview]=useState<PilotReviewTarget|null>(null);
  const reviewOrigin=useRef<HTMLButtonElement|null>(null);
  useEffect(()=>{
    const controller=new AbortController();
    async function load(){
      setLoading(true);setError(false);
      try{
        const opts={cache:"no-store" as const,signal:controller.signal};
        const res=await fetch("/api/pilot/opportunities",opts);
        if(res.status===404){setLegacy(true);return;}
        if(!res.ok)throw Error();
        const scout=await fetch("/api/pilot/solutions-scout",opts);
        if(!scout.ok)throw Error();
        const [a,b]=await Promise.all([res.json(),scout.json()]);
        if(!Array.isArray(a.items)||!Array.isArray(b.items)||!Number.isSafeInteger(a.decisions))throw Error();
        if(!controller.signal.aborted)setData({items:a.items,scouts:b.items,decisions:a.decisions});
      }catch{if(!controller.signal.aborted)setError(true);}
      finally{if(!controller.signal.aborted)setLoading(false);}
    }
    void load();return()=>controller.abort();
  },[refresh]);
  if(legacy)return <WorkforceView/>;
  const rows=data?cockpitRows(division,data.items,data.scouts):[];
  const reviewTargets=new Map((data?.items??[]).flatMap(item=>{
    const target=pilotReviewTarget(item);
    return target?[[item.key,target] as const]:[];
  }));
  function renderTitle(row:CockpitRow){
    const target=reviewTargets.get(row.id);
    return target?<button type="button" className="text-left font-semibold text-[#315843] hover:underline"
      onClick={event=>{reviewOrigin.current=event.currentTarget;setReview({...target});}}>{row.title} <ArrowRight size={12} className="inline" aria-hidden="true"/></button>
      :<p className="font-medium">{row.title}</p>;
  }
  const counts=(kind:CockpitRow["kind"])=>data?rows.filter(r=>r.kind===kind).length:null;
  const choose=(t:Tab)=>{setTab(t);setPage(0);setSearch("");setStatus("");};
  const cards=[{label:"Kansen & verkenningen",value:counts("opportunity"),tab:"Kansen" as Tab},{label:"Lopende bouw & test",value:counts("project"),tab:"Projecten" as Tab},{label:"Gerapporteerde resultaten",value:counts("result"),tab:"Resultaten" as Tab},{label:"Besluiten nodig",value:data?(division==="mio-solutions"?data.decisions:rows.filter(r=>r.decision).length):null,tab:"Kansen" as Tab}];
  const scoped=rows.filter(r=>tab==="Kansen"?r.kind==="opportunity":tab==="Projecten"?r.kind==="project":tab==="Resultaten"?r.kind==="result":true);
  const filtered=scoped.filter(r=>(!status||r.status===status)&&[r.title,r.owner,r.next].join(" ").toLowerCase().includes(search.toLowerCase()));
  const maxPage=Math.max(0,Math.ceil(filtered.length/10)-1);
  const currentPage=Math.min(page,maxPage);
  const display=tab==="Overzicht"?rows.slice(0,5):filtered.slice(currentPage*10,currentPage*10+10);
  return <div className="h-full overflow-y-auto bg-void text-text-primary"><div className="mx-auto max-w-[1360px] px-4 py-6 sm:px-8">
    <header className="mb-5 flex flex-wrap items-center justify-between gap-3"><div><p className="text-xs font-semibold uppercase tracking-widest text-[#315843]">MioOS · Teams</p><h1 className="text-2xl font-semibold">Divisieoverzicht</h1></div><button className={button} disabled={loading} onClick={()=>setRefresh(x=>x+1)}><RefreshCw size={15} className="inline"/> Vernieuwen</button></header>
    <div className="grid gap-2 sm:grid-cols-4">{(Object.keys(DIVISIONS) as DivisionSlug[]).map(id=><button key={id} onClick={()=>{setDivision(id);choose("Overzicht");}} className={button+" text-left "+(id===division?"bg-[#e3ebdd] text-[#315843] font-semibold":"")} aria-pressed={id===division}>{DIVISIONS[id].label}</button>)}</div>
    <div className="my-5"><h2 className="text-xl font-semibold">{DIVISIONS[division].label}</h2><p className={muted+" mt-1 text-sm"}>{MANDATES[division].mission}</p><p className="mt-2 text-xs text-text-secondary">Interne pilot · geen live bedrijfsacties op dit scherm.</p></div>
    {error&&<p role="alert" className="mb-3 rounded-lg bg-[#f7e5df] p-3 text-[#913f32]">De gegevens konden niet worden vernieuwd. {data?"Laatst geladen gegevens zichtbaar.":"Nog geen betrouwbare cijfers."}</p>}
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">{cards.map((c,i)=><button key={c.label} className={panel+" text-left hover:border-[#759580]"} onClick={()=>{choose(c.tab);if(i===3)setStatus("Besluit nodig");}}><p className="text-xs text-text-secondary">{c.label}</p><p className="my-2 text-3xl font-semibold tabular-nums">{c.value??"–"}</p><span className="text-xs text-[#315843]">Bekijk lijst <ArrowRight size={12} className="inline"/></span></button>)}</div>
    <p className="mt-2 text-xs text-text-secondary">Beschikbare pilotdossiers (50 recente Solutions-cases plus maximaal 50 oudere open besluiten, 30 verkenningen en 20 labdossiers per divisie); openbare signalen zijn geen klanten. Gerealiseerde omzet: niet gemeten.</p>
    <nav aria-label="Divisieonderdelen" className="my-5 flex flex-wrap gap-2 border-b border-studio-line pb-3">{tabs.map(t=><button key={t} className={button+(t===tab?" bg-[#e3ebdd] font-semibold text-[#315843]":"")} onClick={()=>choose(t)} aria-current={t===tab?"page":undefined}>{t}</button>)}</nav>
    {(tab==="Overzicht"||tab==="Team")&&<div className="mb-4 grid gap-3 lg:grid-cols-2"><section className={panel}><h3 className="mb-3 font-semibold">Afdelingen</h3>{DIVISIONS[division].roles.map(r=><div key={r.key} className="border-b border-studio-line py-2 text-sm last:border-0">{r.label}</div>)}</section><section className={panel}><h3 className="mb-3 font-semibold">{tab==="Team"?"Opdracht & grenzen":"Besluiten en uitzonderingen"}</h3>{tab==="Team"?<><p className="text-sm">{MANDATES[division].independentWork}</p><p className="mt-3 text-xs text-text-secondary">{MANDATES[division].boundary}</p></>:!data?<p className="text-sm text-text-secondary">Niet beschikbaar</p>:rows.filter(r=>r.decision||r.status==="Geblokkeerd").length===0?<p className="text-sm text-text-secondary">Geen besluiten of blokkades in de geladen dossiers.</p>:rows.filter(r=>r.decision||r.status==="Geblokkeerd").slice(0,4).map(r=><div className="border-b border-studio-line py-2 text-sm" key={r.id}>{renderTitle(r)}<p className="text-xs text-text-secondary">{r.next}</p></div>)}</section></div>}
    {tab!=="Team"&&<section className={panel}><div className="mb-3 flex flex-wrap items-center justify-between gap-2"><h3 className="font-semibold">{tab==="Overzicht"?"Actueel werk":tab}</h3>{tab==="Overzicht"?<button className={button} onClick={()=>choose("Kansen")}>Alle kansen</button>:<div className="flex flex-wrap gap-2"><label className="flex items-center gap-2 rounded-lg border border-studio-line px-2"><Search size={16}/><input aria-label="Zoeken" value={search} onChange={e=>{setSearch(e.target.value);setPage(0);}} placeholder="Zoek dossier" className="bg-transparent py-2 text-sm"/></label><select aria-label="Status" value={status} onChange={e=>{setStatus(e.target.value);setPage(0);}} className={button}><option value="">Alle statussen</option>{Array.from(new Set([...scoped.map(r=>r.status),...(status?[status]:[])])).map(s=><option key={s}>{s}</option>)}</select></div>}</div>
    {!data?<p className="py-6 text-sm text-text-secondary">{loading?"Gegevens laden…":"Geen gegevens beschikbaar."}</p>:display.length===0?<p className="py-6 text-sm text-text-secondary">Geen dossiers in deze weergave.</p>:<div className="divide-y divide-studio-line">{display.map(r=><article key={r.id} className="grid gap-1 py-3 sm:grid-cols-[1fr_auto]"><div>{renderTitle(r)}<p className="text-xs text-text-secondary">{r.owner} · {r.next}</p></div><span className="self-start rounded-md bg-[#e3ebdd] px-2 py-1 text-xs text-[#315843]">{r.status}</span></article>)}</div>}
    {tab!=="Overzicht"&&data&&<div className="mt-3 flex items-center justify-between"><span className="text-xs text-text-secondary">{filtered.length} dossiers · pagina {currentPage+1} van {maxPage+1}</span><div className="flex gap-2"><button className={button} disabled={currentPage===0} onClick={()=>setPage(currentPage-1)}>Vorige</button><button className={button} disabled={currentPage===maxPage} onClick={()=>setPage(currentPage+1)}>Volgende</button></div></div>}</section>}
    {review&&<SolutionsWorkbench reviewTarget={review} onChanged={()=>setRefresh(x=>x+1)} onClose={()=>{
      setReview(null);requestAnimationFrame(()=>reviewOrigin.current?.focus());
    }}/>}
  </div></div>;
}

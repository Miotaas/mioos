"use client";
import {useEffect,useState} from "react";
import {exportHeader,maxExportLength,type inspectReservation} from "@/lib/divisions/reservation-check";

const url="/api/pilot/reservation-check";
const blank={calendarA:"",calendarB:"",resource:"",start:"",end:""};
const example={
  calendarA:exportHeader+"\nB104,aanhanger-1,2027-01-15T09:00+01:00,2027-01-15T11:00+01:00,bevestigd",
  calendarB:exportHeader+"\nP205,aanhanger-1,2027-01-15T12:00+01:00,2027-01-15T13:00+01:00,bevestigd",
  resource:"aanhanger-1",start:"2027-01-15T10:00+01:00",end:"2027-01-15T12:00+01:00",
};
type Result=ReturnType<typeof inspectReservation>;
const fields=[["resource","Materieelcode","aanhanger-1"],["start","Begintijd met tijdzone","2027-01-15T10:00+01:00"],["end","Eindtijd met tijdzone","2027-01-15T12:00+01:00"]] as const;
const entry="mt-1 w-full rounded-md border border-studio-line bg-surface px-2 py-2 text-sm";
const time=(x:string)=>new Intl.DateTimeFormat("nl-NL",{timeZone:"Europe/Amsterdam",dateStyle:"short",timeStyle:"short"}).format(new Date(x));

export function ReservationCheck(){
  const [visible,setVisible]=useState(false),[busy,setBusy]=useState(false),[input,setInput]=useState(blank);
  const [result,setResult]=useState<Result|null>(null),[error,setError]=useState("");
  useEffect(()=>{
    const controller=new AbortController();
    fetch(url,{cache:"no-store",signal:controller.signal}).then(response=>{
      if(response.ok&&!controller.signal.aborted)setVisible(true);
    }).catch(()=>{});
    return ()=>controller.abort();
  },[]);
  function update(value:typeof blank){setInput(value);setResult(null);setError("");}
  async function check(){
    setBusy(true);setResult(null);setError("");
    try{
      const response=await fetch(url,{method:"POST",headers:{"content-type":"application/json","X-MioOS-Pilot-Action":"reservation-check"},body:JSON.stringify(input)});
      const data=await response.json();
      if(!response.ok){setError(data.error??"Controle mislukt.");return;}
      setResult(data.result);
    }catch{setError("Controle mislukt. Probeer het opnieuw.");}
    finally{setBusy(false);}
  }
  if(!visible)return null;
  return <section aria-labelledby="reservation-check-title" className="mt-4 rounded-lg border border-studio-line bg-surface-1 p-4">
    <h2 id="reservation-check-title" className="font-serif text-2xl">Werkend prototype: reserveringscheck</h2>
    <p className="mt-1 text-sm text-text-secondary">Vergelijk twee agenda-exports met één nieuwe aanvraag. Gebruik alleen reserverings- en materieelcodes, geen klantgegevens. Niets wordt opgeslagen of geboekt.</p>
    <form className="mt-3" onSubmit={event=>{event.preventDefault();if(!busy)void check();}}>
      <fieldset disabled={busy} className="space-y-3">
        <button type="button" className="min-h-10 rounded-md border border-studio-line px-3 text-sm font-semibold" onClick={()=>update(example)}>Vul voorbeeld in</button>
        <div className="grid gap-3 md:grid-cols-2">
          {([["calendarA","CSV agenda Balie"],["calendarB","CSV agenda Planning"]] as const).map(([field,label])=><label key={field} className="block text-sm font-semibold">{label}
            <textarea required rows={3} className={entry} placeholder={exportHeader} maxLength={maxExportLength} value={input[field]} onChange={event=>update({...input,[field]:event.target.value})}/>
          </label>)}
        </div>
        <div className="grid gap-3 md:grid-cols-3">
          {fields.map(([field,label,placeholder])=><label key={field} className="block text-sm font-semibold">{label}
            <input required className={entry} placeholder={placeholder} maxLength={50} value={input[field]} onChange={event=>update({...input,[field]:event.target.value})}/>
          </label>)}
        </div>
        <button className="min-h-10 rounded-md bg-accent-cyan px-3 text-sm font-semibold text-white disabled:opacity-70">{busy?"Controleren…":"Controleer reservering"}</button>
      </fieldset>
    </form>
    {error&&<p role="alert" className="mt-3 text-sm text-accent-red">{error}</p>}
    {result&&<div role="status" className="mt-4 rounded-md border border-studio-line bg-surface p-3 text-sm">
      <p className="font-semibold">{result.conflicts.length?result.conflicts.length+" conflicterende reservering(en)":"Geen overlap in de ingevoerde exports"}</p>
      <ul className="mt-2 space-y-1">
        {result.conflicts.map(row=><li key={row.source+":"+row.ref}>{row.source} · {row.ref} · {time(row.start)} tot {time(row.end)} (NL-tijd)</li>)}
      </ul>
      <p className="mt-2 text-text-secondary">Gecontroleerd: {result.checked.balie} rijen bij Balie, {result.checked.planning} bij Planning. Geen uitspraak over latere wijzigingen in de agenda’s.</p>
    </div>}
  </section>;
}

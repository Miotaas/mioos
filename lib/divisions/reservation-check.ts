import {bookingConflicts,type Booking} from "./booking-prototype";

export const exportHeader="reservering,materieel,start,einde,status";
export const maxExportLength=10000;
type Input={calendarA:string;calendarB:string;resource:string;start:string;end:string};
type Entry=Booking&{source:"Balie"|"Planning";ref:string};

function timestamp(value:string){
  const m=/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(Z|[+-]\d{2}:\d{2})$/.exec(value);
  if(!m)throw new Error("Gebruik datum en tijd mét tijdzone, bijvoorbeeld 2027-01-15T10:00+01:00.");
  const year=Number(m[1]), month=Number(m[2]), day=Number(m[3]), hour=Number(m[4]), minute=Number(m[5]);
  if(year<2000||year>2100||month<1||month>12||day<1||day>new Date(Date.UTC(year,month,0)).getUTCDate()||hour>23||minute>59)
    throw new Error("Datum of tijd bestaat niet.");
  const time=Date.parse(value);
  if(!Number.isFinite(time))throw new Error("Ongeldige tijdzone.");
  return time;
}
const code=(value:string)=>/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,49}$/.test(value);

function readExport(value:string,source:Entry["source"]):Entry[]{
  if(value.length>maxExportLength)throw new Error(source+": maximaal 10.000 tekens.");
  const [header,...lines]=value.trim().split(/\r?\n/);
  if(header?.trim()!==exportHeader)throw new Error(source+": ongeldige CSV-kop.");
  if(lines.length>100)throw new Error(source+": maximaal 100 reserveringen.");
  const refs=new Set<string>();
  return lines.map((row,index)=>{
    const parts=row.split(",").map(x=>x.trim());
    const [ref,resource,begin,finish,state]=parts;
    try{
      if(parts.length!==5||!code(ref)||!code(resource)||(state!=="bevestigd"&&state!=="geannuleerd"))throw new Error("Ongeldige rij.");
      if(refs.has(ref))throw new Error("Dubbel reserveringsnummer in dezelfde agenda.");
      refs.add(ref);
      const start=timestamp(begin),end=timestamp(finish);
      if(end<=start)throw new Error("Eindtijd moet na de begintijd liggen.");
      return {id:source+":"+ref,ref,resource:resource.toLowerCase(),start,end,source,status:state==="bevestigd"?"confirmed":"cancelled"};
    }catch(error){throw new Error(source+" rij "+(index+2)+": "+(error instanceof Error?error.message:"ongeldige rij"));}
  });
}

export function inspectReservation(input:unknown) {
  if(!input||typeof input!=="object"||Object.keys(input).length!==5)throw new Error("Vul beide agenda's, materieel en tijden in.");
  const {calendarA,calendarB,resource,start,end}=input as Input;
  if([calendarA,calendarB,resource,start,end].some(x=>typeof x!=="string"))throw new Error("Vul beide agenda's, materieel en tijden in.");
  if(!code(resource.trim()))throw new Error("Gebruik een materieelcode, bijvoorbeeld aanhanger-1.");
  const begin=timestamp(start.trim()),finish=timestamp(end.trim());
  if(finish<=begin)throw new Error("Eindtijd moet na de begintijd liggen.");
  const a=readExport(calendarA,"Balie"),b=readExport(calendarB,"Planning");
  const bookings=[...a,...b];
  const candidate:Booking={id:"new",resource:resource.trim().toLowerCase(),start:begin,end:finish,status:"confirmed"};
  const matching=bookings.filter(item=>item.resource===candidate.resource&&bookingConflicts([candidate,item]).length>0);
  return {checked:{balie:a.length,planning:b.length},conflicts:matching.map(item=>({source:item.source,ref:item.ref,start:new Date(item.start).toISOString(),end:new Date(item.end).toISOString()}))};
}

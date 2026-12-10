const endpoint="https://api.ted.europa.eu/v3/notices/search";
export const marketSnapshotKey="pilot:market:mio-solutions:ted:v1";
const limit=8;
const query="(classification-cpv = 72230000 OR classification-cpv = 72262000) AND form-type = competition SORT BY publication-date DESC";
const maxBytes=256*1024;
export const marketPollMs=6*60*60*1000;
const maxAgeMs=36*60*60*1000;
const dayMs=24*60*60*1000;
export type MarketSignal={id:string;title:string;published:string;description?:string;lastDeadline?:string};
export type MarketSnapshot={checkedAt:string;lastSuccessAt:string|null;status:"ok"|"unavailable";signals:MarketSignal[]};

export function marketSourceEnabled(env:Record<string,string|undefined>=process.env){
  return env.MIOOS_PILOT==="true"&&env.MIOOS_PILOT_TED==="true";
}
export function tedNoticeUrl(id:string){
  return /^\d{1,8}-20\d{2}$/.test(id)?`https://ted.europa.eu/nl/notice/-/detail/${id}`:null;
}
function dateOnly(value:unknown){
  if(typeof value!=="string"||!/^\d{4}-\d{2}-\d{2}(?:Z|[+-]\d{2}:\d{2})?$/.test(value))return null;
  const day=value.slice(0,10),ms=Date.parse(day);
  return Number.isFinite(ms)&&new Date(ms).toISOString().slice(0,10)===day?day:null;
}
function cleanText(value:unknown,limit:number){
  if(typeof value!=="string")return null;
  return value.replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g," ").replace(/\s+/g," ").trim().slice(0,limit)||null;
}
function object(value:unknown):Record<string,unknown>{
  return value&&typeof value==="object"&&!Array.isArray(value)?value as Record<string,unknown>:{};
}
export function readTedNotices(body:unknown,now:Date):MarketSignal[]{
  const {notices,timedOut}=object(body);
  if(!Array.isArray(notices)||timedOut===true)throw new Error("Incomplete TED response");
  const signals=new Map<string,MarketSignal>();
  let valid=0;
  const today=Date.parse(now.toISOString().slice(0,10));
  for(const entry of notices.slice(0,limit)){
    const row=object(entry),id=row["publication-number"];
    const published=dateOnly(row["publication-date"]);
    const titles=object(row["notice-title"]);
    const localized=(fields:Record<string,unknown>,limit:number)=>
      [fields.nld,fields.eng,...Object.values(fields)].map(value=>cleanText(value,limit)).find(Boolean);
    const name=localized(titles,320);
    const description=localized(object(row["BT-24-Procedure"]),1200)?.replace(/https?:\/\/[^\s]+|[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}/gi,"[verborgen]");
    const deadlines=row["deadline-receipt-tender-date-lot"];
    const lastDeadline=Array.isArray(deadlines)?deadlines.slice(0,50).map(dateOnly).filter((x):x is string=>x!==null).sort().at(-1):undefined;
    if(typeof id!=="string"||!tedNoticeUrl(id)||!published||!name)continue;
    valid++;
    const age=today-Date.parse(published);
    if(age<0||age>30*dayMs||signals.has(id))continue;
    signals.set(id,{id,title:name,published,...(description?{description}:{}),...(lastDeadline?{lastDeadline}:{})});
  }
  if(notices.length&&!valid)throw new Error("Unrecognized TED response");
  return [...signals.values()];
}
export async function fetchTedSignals(now:Date,request:typeof fetch=fetch){
  const res=await request(endpoint,{method:"POST",redirect:"error",cache:"no-store",
    headers:{"content-type":"application/json","accept":"application/json"},
    signal:AbortSignal.timeout(15000),body:JSON.stringify({query,fields:["publication-number","notice-title","publication-date","BT-24-Procedure","deadline-receipt-tender-date-lot"],page:1,limit,scope:"ACTIVE",paginationMode:"PAGE_NUMBER"})});
  if(!res.ok||!res.body)throw new Error("TED request failed");
  const reader=res.body.getReader(),decoder=new TextDecoder();
  let bytes=0,json="";
  try{
    for(;;){
      const {done,value}=await reader.read();
      if(done)break;
      bytes+=value.byteLength;
      if(bytes>maxBytes){void reader.cancel().catch(()=>{});throw new Error("TED response exceeds limit");}
      json+=decoder.decode(value,{stream:true});
    }
    return readTedNotices(JSON.parse(json+decoder.decode()),now);
  }finally{reader.releaseLock();}
}
export async function scanMarket(previous:MarketSnapshot|null,now:Date,read=fetchTedSignals):Promise<MarketSnapshot>{
  const checkedAt=now.toISOString();
  try{return {checkedAt,lastSuccessAt:checkedAt,status:"ok",signals:await read(now)};}
  catch{return {checkedAt,lastSuccessAt:previous?.lastSuccessAt??null,status:"unavailable",signals:previous?.signals??[]};}
}
export function visibleMarketSignals(snapshot:MarketSnapshot|null,now:number){
  const age=snapshot?.lastSuccessAt?now-Date.parse(snapshot.lastSuccessAt):Infinity;
  return snapshot&&age>=0&&age<=maxAgeMs?snapshot.signals:[];
}

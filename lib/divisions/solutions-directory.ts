import {readScoutSignal,type ScoutSignal} from "./solutions-scout";

export const directoryKey="pilot:solutions-directory:osm-hoorn:v1";
export const directoryInterval=24*60*60*1000;
const maxAge=3*directoryInterval;
const endpoint="https://ovp.dresel.systems/api/interpreter";
const bbox="(52.622,5.035,52.687,5.135)";
const filters={
  office:{company:"Bedrijf",logistics:"Logistiek",estate_agent:"Makelaardij",architect:"Architectuur",employment_agency:"Arbeidsbemiddeling"},
  shop:{copyshop:"Printservice",print:"Drukwerk",car_repair:"Autowerkplaats",furniture:"Meubilair",electrical:"Elektra",florist:"Bloemenwinkel"},
  craft:{printer:"Drukkerij",carpenter:"Timmerbedrijf",electrician:"Elektrotechniek",plumber:"Installatie",metal_construction:"Metaalbouw",hvac:"Klimaattechniek"},
} as const;
const groups=Object.keys(filters) as Array<keyof typeof filters>;
const query=`[out:json][timeout:12];(${groups.map(group=>
  `nwr["${group}"~"^(${Object.keys(filters[group]).join("|")})$"]["name"]["website"]${bbox};`).join("")});convert entry ::id=id(), origin=type(), name=t["name"],website=t["website"], office=t["office"],shop=t["shop"],craft=t["craft"];out tags 36;`;

export type DirectoryCandidate={signal:ScoutSignal;category:string;mapUrl:string};
export type DirectorySnapshot={status:"ok"|"unavailable";checkedAt:string;lastSuccessAt:string|null;candidates:DirectoryCandidate[]};
export function directoryEnabled(env:Record<string,string|undefined>=process.env){
  return env.MIOOS_PILOT==="true"&&env.MIOOS_PILOT_OSM==="true";
}
function record(input:unknown):Record<string,unknown>{
  return input&&typeof input==="object"&&!Array.isArray(input)?input as Record<string,unknown>:{};
}
function clean(value:unknown){
  if(typeof value!=="string")return null;
  const output=value.replace(/[\p{Cc}\p{Cf}]/gu," ").replace(/\s+/g," ").trim();
  return output||null;
}
function listedHomepage(value:unknown){
  const href=clean(value);
  if(!href||href.length>500||/\s|;/.test(href))return null;
  try{
    const url=new URL(/^[\w+.-]+:\/\//.test(href)?href:"https://"+href);
    if(!/^https?:$/.test(url.protocol)||url.username||url.password||url.port||
       /(^|\.)(facebook\.com|instagram\.com|linkedin\.com|linktr\.ee|google\.com|google\.nl|bit\.ly|tiktok\.com|wixsite\.com|business\.site|openstreetmap\.org)$/.test(url.hostname))return null;
    // We only show a listed homepage URL; we never fetch it or follow redirects.
    return "https://"+url.hostname+"/";
  }catch{return null;}
}
export function readDirectory(body:unknown,exclude:ReadonlySet<string>=new Set()):DirectoryCandidate[]{
  const {elements,remark}=record(body);
  if(!Array.isArray(elements)||typeof remark==="string")throw new Error("Incomplete Overpass response");
  const pool=Object.fromEntries(groups.map(group=>[group,[]])) as unknown as Record<(typeof groups)[number],DirectoryCandidate[]>;
  const known=new Set<string>();
  for(const entry of elements.slice(0,36)){
    const row=record(entry),tags=record(row.tags);
    const origin=tags.origin,id=row.id,company=clean(tags.name),sourceUrl=listedHomepage(tags.website);
    if(row.type!=="entry"||!["node","way","relation"].includes(String(origin))||typeof id!=="number"||
      !Number.isSafeInteger(id)||id<1||!company||!sourceUrl)continue;
    const group=groups.find(group=>typeof tags[group]==="string"&&Object.prototype.hasOwnProperty.call(filters[group],String(tags[group])));
    if(!group)continue;
    const category=(filters[group] as Record<string,string>)[String(tags[group])];
    const signal=readScoutSignal({company:company.slice(0,100),sourceUrl,
      observation:`OpenStreetMap vermeldt dit bedrijf in de categorie ${category} en noemt een website. Controleer de bedrijfswebsite; we weten nog niets over de interne werkwijze.`});
    if(!signal||known.has(signal.domain)||exclude.has(signal.domain))continue;
    known.add(signal.domain);
    pool[group].push({signal,category,mapUrl:`https://www.openstreetmap.org/${origin}/${id}`});
  }
  const picked:DirectoryCandidate[]=[];
  // Round-robin across Office, Shop and Craft rather than take all from one sector group.
  for(let i=0;i<9&&picked.length<9;i++){
    for(const group of groups){
      const item=pool[group][i];
      if(item&&picked.length<9)picked.push(item);
    }
  }
  return picked;
}
export async function fetchDirectory(request:typeof fetch=fetch,stop?:AbortSignal,exclude?:ReadonlySet<string>){
  const deadline=AbortSignal.timeout(20000);
  const res=await request(endpoint,{method:"POST",redirect:"error",cache:"no-store",
    headers:{"accept":"application/json","user-agent":"MioOS-private-pilot/0.1"},
    body:new URLSearchParams({data:query}),signal:stop?AbortSignal.any([stop,deadline]):deadline});
  if(!res.ok||!res.body)throw new Error("Overpass unavailable");
  const reader=res.body.getReader(),decoder=new TextDecoder();
  let bytes=0,json="";
  try{
    for(;;){
      const {done,value}=await reader.read();
      if(done)break;
      bytes+=value.byteLength;
      if(bytes>131072){void reader.cancel().catch(()=>{});throw new Error("Overpass response exceeds limit");}
      json+=decoder.decode(value,{stream:true});
    }
    return readDirectory(JSON.parse(json+decoder.decode()),exclude);
  }finally{reader.releaseLock();}
}
export function visibleDirectory(snapshot:DirectorySnapshot|null,now:number){
  const age=snapshot?.lastSuccessAt?now-Date.parse(snapshot.lastSuccessAt):Infinity;
  return snapshot&&age>=0&&age<=maxAge?snapshot.candidates:[];
}
export async function refreshDirectory(previous:DirectorySnapshot|null,now:Date,fetchResults:()=>Promise<DirectoryCandidate[]>):Promise<DirectorySnapshot>{
  const checkedAt=now.toISOString();
  try{return {status:"ok",checkedAt,lastSuccessAt:checkedAt,candidates:await fetchResults()};}
  catch{return {status:"unavailable",checkedAt,lastSuccessAt:previous?.lastSuccessAt??null,candidates:previous?.candidates??[]};}
}

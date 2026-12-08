import {lookup} from "node:dns/promises";
import {request} from "node:https";
import {BlockList,isIP} from "node:net";
import {checkServerIdentity} from "node:tls";
import {parse,type DefaultTreeAdapterTypes} from "parse5";
import type {DirectoryCandidate,DirectorySnapshot} from "./solutions-directory";

export const siteCheckKey="pilot:solutions-site-status:v1";
const agent="MioOSPilot/0.1 (public page research)";
const pageLimit=512*1024;
const robotsLimit=512*1024;
const reserved=new BlockList();
// IPv4 only in this pilot. Refuse all non-public and special-use networks.
for(const [ip,bits] of [["0.0.0.0",8],["10.0.0.0",8],["100.64.0.0",10],["127.0.0.0",8],["169.254.0.0",16],["172.16.0.0",12],["192.0.0.0",24],["192.0.2.0",24],["192.88.99.0",24],["192.168.0.0",16],["198.18.0.0",15],["198.51.100.0",24],["203.0.113.0",24],["224.0.0.0",3]] as const)reserved.addSubnet(ip,bits,"ipv4");
export const siteCheckEnabled=(env:Record<string,string|undefined>=process.env)=>env.MIOOS_PILOT==="true"&&env.MIOOS_PILOT_OSM==="true"&&env.MIOOS_PILOT_SITE_CHECK==="true";
export const publicIpv4=(ip:string)=>isIP(ip)===4&&!reserved.check(ip,"ipv4");
const domains=(host:string)=>host.toLowerCase().replace(/^www\./,"");
export function siteOrigin(candidate:DirectoryCandidate){
  try{
    const url=new URL(candidate.signal.sourceUrl);
    const host=url.hostname;
    if(url.protocol!=="https:"||url.username||url.password||url.port||!/^([a-z0-9][a-z0-9-]*\.)+[a-z][a-z0-9-]+$/.test(host)
        ||isIP(host)||domains(host)!==candidate.signal.domain)return null;
    return new URL("/",url);
  }catch{return null;}
}

export type PageFact={label:string;question:string};
export type SiteCheck={url:string;checkedAt:string;status:"observed"|"no_signal"|"blocked"|"unavailable";fact?:PageFact};
export type SiteSnapshot={scan:string;reviews:Record<string,SiteCheck>};
const recipes=[
  [/\b(?:bestanden|documenten) aanleveren\b/i,"Wat gebeurt er tussen de aanlevering en de eerste controle? Wanneer moet iemand terug naar de afzender?"],
  [/\b(?:offerte aanvragen|vraag een offerte aan|offerteaanvraag)\b/i,"Hoe loopt een nieuwe aanvraag van binnenkomst tot reactie, en welk deel vraagt soms extra werk?"],
  [/\b(?:afspraak maken|maak een afspraak|plan een afspraak|afspraak inplannen)\b/i,"Hoe komen nieuwe afspraken in de planning en hoe verwerken jullie wijzigingen?"],
  [/\b(?:bestelling plaatsen|online bestellen|bestel online)\b/i,"Welke stappen doorloopt een bestelling nadat die binnenkomt, en wanneer moet iemand handmatig ingrijpen?"],
  [/\b(?:retour aanmelden|retouraanvraag)\b/i,"Hoe loopt een retourmelding van aanvraag tot terugkoppeling?"],
  [/\b(?:storing melden|meld een storing)\b/i,"Hoe komt een storingsmelding bij de juiste persoon terecht en wat gebeurt er daarna?"],
] as const;
type Node=DefaultTreeAdapterTypes.Node;
const elements=new Set(["a","button","h1","h2","h3","h4","summary"]);
const ignored=new Set(["script","style","template","noscript","head","svg","iframe","dialog"]);
function hidden(n:Node){
  return "tagName" in n&&(ignored.has(n.tagName)||n.attrs.some(a=>a.name==="hidden"||a.name==="aria-hidden"&&a.value.toLowerCase()==="true"||a.name==="style"&&/display\s*:\s*none|visibility\s*:\s*hidden/i.test(a.value)));
}
function collect(n:Node){
  const pending:Node[]=[n];let out="",steps=0;
  while(pending.length&&steps++<64&&out.length<160){
    const node=pending.pop()!;
    if(hidden(node))continue;
    if("value" in node&&node.nodeName==="#text")out+=" "+node.value.slice(0,160);
    if("childNodes" in node)pending.push(...node.childNodes.slice(0,32).reverse());
  }
  return out.replace(/\s+/gu," ").trim().slice(0,160);
}
export function findSiteFact(html:string):PageFact|undefined{
  const stack:Node[]=[parse(html,{scriptingEnabled:false})];
  let steps=0,best:number=recipes.length,found:PageFact|undefined;
  while(stack.length&&steps++<12000){
    const part=stack.pop()!;
    if(hidden(part))continue;
    if("tagName" in part&&elements.has(part.tagName)){
      const rendered=collect(part);
      for(let i=0;i<best;i++){
        const match=recipes[i][0].exec(rendered);
        if(match){best=i;found={label:match[0],question:recipes[i][1]};break;}
      }
      if(best===0)return found;
    }
    if("childNodes" in part)for(let i=part.childNodes.length-1;i>=0;i--)stack.push(part.childNodes[i]);
  }
  return found;
}

export function robotsPermitHome(robots:string){
  // Conservative root-only rule: treat every Disallow that could match "/" as a stop.
  // Does not try to override a Disallow with a more specific Allow/User-agent group.
  for(const raw of robots.split(/\r?\n/)){
    const line=raw.split("#")[0].trim();
    const rule=/^disallow\s*:\s*(.+)$/i.exec(line)?.[1]?.trim();
    if(rule===undefined)continue;
    if(/^\**\/\**\$?$|^\*+\$?$/.test(rule)||/%|[^\x20-\x7e]/.test(rule))return false;
  }
  return true;
}
type Page={status:number;contentType:string;body:string};
type Read=(url:URL,ip:string,limit:number,stop:AbortSignal)=>Promise<Page>;

async function readPublic(url:URL,ip:string,limit:number,stop:AbortSignal):Promise<Page>{
  // No proxy or redirects; pin the accepted address for both requests while TLS verifies the hostname.
  return new Promise((resolve,reject)=>{
    const req=request({hostname:ip,port:443,path:url.pathname,method:"GET",family:4,agent:false,servername:url.hostname,rejectUnauthorized:true,
      checkServerIdentity:(_host,cert)=>checkServerIdentity(url.hostname,cert),signal:stop,
      headers:{Host:url.hostname,"User-Agent":agent,Accept:url.pathname==="/"?"text/html":"text/plain","Accept-Encoding":"identity"}},res=>{
      const status=res.statusCode??0,contentType=res.headers["content-type"]??"";
      if(status!==200){res.destroy();resolve({status,contentType,body:""});return;}
      if(res.headers["content-encoding"]&&res.headers["content-encoding"]!=="identity"){res.destroy();reject(new Error("Unsupported encoding"));return;}
      let size=0;const chunks:Buffer[]=[];
      res.on("data",(chunk:Buffer)=>{
        size+=chunk.length;
        if(size>limit){res.destroy(new Error("Page too large"));return;}
        chunks.push(chunk);
      });
      res.once("error",reject);
      res.once("aborted",()=>reject(new Error("Read aborted")));
      res.once("end",()=>resolve({status,contentType,body:Buffer.concat(chunks).toString("utf8")}));
    });
    req.once("error",reject);
    req.end();
  });
}

export async function inspectSite(candidate:DirectoryCandidate,now:Date,stop:AbortSignal,
  network:{addresses?:(host:string)=>Promise<string[]>;read?:Read}={}):Promise<SiteCheck>{
  const base={url:candidate.signal.sourceUrl,checkedAt:now.toISOString()};
  const origin=siteOrigin(candidate);
  if(!origin)return {...base,status:"blocked"};
  const timeout=AbortSignal.any([stop,AbortSignal.timeout(10000)]);
  const addresses=network.addresses??(async host=>(await lookup(host,{all:true,family:4})).map(x=>x.address));
  const read=network.read??readPublic;
  try{
    const abort=()=>new Promise<never>((_,reject)=>{
      if(timeout.aborted){reject(timeout.reason);return;}
      timeout.addEventListener("abort",()=>reject(timeout.reason),{once:true});
    });
    const ips=await Promise.race([addresses(origin.hostname),abort()]);
    if(!ips.length||!ips.every(publicIpv4))return {...base,status:"blocked"};
    const ip=ips[0],robots=await read(new URL("/robots.txt",origin),ip,robotsLimit,timeout);
    if(robots.status!==404&&(robots.status!==200||!/^text\/plain(?:;|$)/i.test(robots.contentType)||!robotsPermitHome(robots.body)))
      return {...base,status:robots.status>=500?"unavailable":"blocked"};
    const page=await read(origin,ip,pageLimit,timeout);
    if(page.status!==200||!/^text\/html(?:;|$)/i.test(page.contentType))return {...base,status:page.status===401||page.status===403||page.status===429?"blocked":"unavailable"};
    const fact=findSiteFact(page.body);
    return fact?{...base,status:"observed",fact}:{...base,status:"no_signal"};
  }catch{return {...base,status:"unavailable"};}
}

export function currentSiteCheck(directory:DirectorySnapshot|null,site:SiteSnapshot|null,candidate:DirectoryCandidate){
  if(!directory?.lastSuccessAt||site?.scan!==directory.lastSuccessAt)return undefined;
  const review=site.reviews[candidate.signal.domain];
  return review?.url===candidate.signal.sourceUrl?review:undefined;
}

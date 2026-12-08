import {randomUUID} from "node:crypto";
import {prisma} from "@/lib/db";
import {casePrefix} from "@/lib/divisions/solutions-research";
import {discussionBrief,firstCase,readScoutSignal,scoutPrefix,type Scout} from "@/lib/divisions/solutions-scout";

export const dynamic="force-dynamic";
export const runtime="nodejs";
const json=(value:unknown,status=200)=>Response.json(value,{status,headers:{"Cache-Control":"no-store"}});
const pilot=()=>process.env.MIOOS_PILOT==="true";
const view=(item:Scout)=>({...item,brief:discussionBrief(item.signal)});
const cap=30;
async function body(req:Request):Promise<Record<string,unknown>|null>{
  if(req.headers.get("content-type")?.split(";")[0]!=="application/json"||!req.body)return null;
  const reader=req.body.getReader(),decoder=new TextDecoder("utf-8",{fatal:true});
  let bytes=0,raw="";
  try{
    for(;;){
      const {done,value}=await reader.read();
      if(done)break;
      bytes+=value.byteLength;
      if(bytes>12000){await reader.cancel();return null;}
      raw+=decoder.decode(value,{stream:true});
    }
    const input=JSON.parse(raw+decoder.decode());
    return input&&typeof input==="object"&&!Array.isArray(input)?input:null;
  }catch{return null;}
}
export async function GET(){
  if(!pilot())return json({},404);
  try{
    const rows=await prisma.systemConfig.findMany({where:{key:{startsWith:scoutPrefix}},take:cap,orderBy:{updatedAt:"desc"}});
    return json({items:rows.map(row=>view(JSON.parse(row.value) as Scout))});
  }catch{return json({error:"Bedrijfsverkenningen zijn tijdelijk niet beschikbaar."},503);}
}

export async function POST(request:Request){
  if(!pilot())return json({},404);
  if(request.headers.get("sec-fetch-site")!=="same-origin"||request.headers.get("x-mioos-pilot-action")!=="solutions-scout")return json({error:"Ongeldige aanvraag."},403);
  const input=await body(request);
  if(!input)return json({error:"De aanvraag ontbreekt of is te lang."},400);
  const now=new Date().toISOString();
  try{
    if(input.action==="save"){
      const signal=readScoutSignal(input);
      if(!signal)return json({error:"Vul een bedrijfsnaam, openbare HTTPS-bron en concrete waarneming in."},422);
      const key=scoutPrefix+signal.domain;
      const result=await prisma.$transaction(async tx=>{
        const row=await tx.systemConfig.findUnique({where:{key}});
        if(row)return {item:JSON.parse(row.value) as Scout,created:false};
        if(await tx.systemConfig.count({where:{key:{startsWith:scoutPrefix}}})>=cap)return null;
        const item:Scout={id:randomUUID(),signal,createdAt:now,handoff:null};
        await tx.systemConfig.create({data:{key,value:JSON.stringify(item)}});
        return {item,created:true};
      });
      return result?json({item:view(result.item)},result.created?201:200):json({error:"De pilot ondersteunt maximaal 30 bedrijfsverkenningen."},409);
    }
    if(input.action==="handoff"){
      if(typeof input.domain!=="string"||input.domain.length>253||!/^[-a-z0-9.]+$/.test(input.domain))return json({error:"Ongeldig bedrijf."},400);
      const key=scoutPrefix+input.domain;
      const result=await prisma.$transaction(async tx=>{
        const row=await tx.systemConfig.findUnique({where:{key}});
        if(!row)return {error:"Bedrijfsverkenning niet gevonden.",status:404};
        const item=JSON.parse(row.value) as Scout;
        if(item.handoff)return {item,status:200};
        const draft=firstCase(item,input,now);
        if(!draft)return {error:"Leg eerst vast wanneer het gesprek plaatsvond, wat het bedrijf zei, een concreet voorbeeld en het gevolg.",status:422};
        if(await tx.systemConfig.count({where:{key:{startsWith:casePrefix}}})>=50)return {error:"Er is geen ruimte voor een extra conceptcase.",status:409};
        const next:Scout={...item,handoff:{caseId:draft.id,recordedAt:now}};
        const saved=await tx.systemConfig.updateMany({where:{key,value:row.value},data:{value:JSON.stringify(next)}});
        if(!saved.count)return {error:"Het dossier is intussen gewijzigd. Vernieuw de pagina.",status:409};
        await tx.systemConfig.create({data:{key:casePrefix+draft.id,value:JSON.stringify(draft)}});
        return {item:next,status:201};
      });
      return "item" in result&&result.item?json({item:view(result.item)},result.status):json({error:result.error},result.status);
    }
    return json({error:"Alleen intern opslaan en een gevoerd gesprek overdragen zijn mogelijk."},400);
  }catch{
    return json({error:"Niet opgeslagen. Bestaande dossiers blijven bewaard."},503);
  }
}

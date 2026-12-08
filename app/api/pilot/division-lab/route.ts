import {randomUUID} from "node:crypto";
import {prisma} from "@/lib/db";
import {enabledLabs,isLabDivision,labPrefix,makeLabJob,type LabJob} from "@/lib/divisions/division-lab";
import {getLocalModel} from "@/lib/divisions/solutions-research";

export const dynamic="force-dynamic";
const json=(value:unknown,status=200)=>Response.json(value,{status,headers:{"Cache-Control":"no-store"}});
const pilot=()=>process.env.MIOOS_PILOT==="true";
const available=()=>getLocalModel()?enabledLabs():[];
const divisionOf=(request:Request)=>new URL(request.url).searchParams.get("division");
export async function GET(request:Request){
  if(!pilot())return json({},404);
  const division=divisionOf(request);
  if(!isLabDivision(division))return json({error:"Onbekende divisie."},404);
  try{
    const rows=await prisma.systemConfig.findMany({where:{key:{startsWith:labPrefix(division)}},orderBy:{updatedAt:"desc"},take:20});
    return json({enabled:available().includes(division),jobs:rows.map(row=>JSON.parse(row.value) as LabJob).filter(job=>job.division===division)});
  }catch{return json({error:"Divisiewachtrij niet beschikbaar."},503);}
}

export async function POST(request:Request){
  if(!pilot())return json({},404);
  if(request.headers.get("sec-fetch-site")!=="same-origin"||request.headers.get("x-mioos-pilot-action")!=="division-lab")
    return json({error:"Ongeldige proefaanvraag."},403);
  const division=divisionOf(request);
  if(!isLabDivision(division))return json({error:"Onbekende divisie."},404);
  if(!available().includes(division))return json({error:"Deze divisie staat niet aan in de lokale testomgeving."},409);
  if(request.headers.get("content-type")?.split(";")[0]!=="application/json"||!request.body)return json({error:"Ongeldige invoer."},422);
  try{
    const reader=request.body.getReader(),decoder=new TextDecoder("utf-8",{fatal:true});
    let raw="",size=0;
    for(;;){
      const {done,value}=await reader.read();
      if(done)break;
      size+=value.byteLength;
      if(size>9500){await reader.cancel();return json({error:"Signaal is te groot."},413);}
      raw+=decoder.decode(value,{stream:true});
    }
    let input;
    try{input=JSON.parse(raw+decoder.decode());}catch{return json({error:"Ongeldige signaalinvoer."},422);}
    if(!input||input.synthetic!==true)return json({error:"Gebruik uitsluitend fictieve gegevens."},422);
    const job=makeLabJob(division,input.source,input.signal,randomUUID(),new Date().toISOString());
    if(!job)return json({error:"Geef een bron en minimaal 30 tekens signaal op."},422);
    const decision=await prisma.$transaction(async tx=>{
      const rows=await tx.systemConfig.findMany({where:{key:{startsWith:labPrefix(division)}},take:20});
      const jobs=rows.map(row=>JSON.parse(row.value) as LabJob);
      const duplicate=jobs.find(other=>other.source===job.source&&other.signal===job.signal&&other.status!=="blocked");
      if(duplicate)return {job:duplicate,status:200};
      if(rows.length>=20||jobs.some(other=>other.status==="queued"||other.status==="running"))return {job:null,status:409};
      await tx.systemConfig.create({data:{key:labPrefix(division)+job.id,value:JSON.stringify(job)}});
      return {job,status:201};
    });
    return decision.job?json({job:decision.job},decision.status):json({error:"De wachtrij heeft al werk of bereikt de pilotlimiet."},409);
  }catch{return json({error:"Het signaal is niet opgeslagen."},503);}
}

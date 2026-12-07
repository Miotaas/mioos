import {createHash} from "node:crypto";
import {prisma} from "@/lib/db";
import {planSolutions,validStory} from "@/lib/divisions/solutions-workbench";

export const dynamic="force-dynamic";
export const runtime="nodejs";
const key="pilot:solutions-workbench:latest:v1";
const json=(value:unknown,status=200)=>Response.json(value,{status,headers:{"Cache-Control":"no-store"}});
const pilot=()=>process.env.MIOOS_PILOT==="true";
const model=()=>process.env.MIOOS_PILOT_LOCAL_MODEL?.match(/^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,80}$/)?.[0];
let running=false;
async function latest(){
  const item=await prisma.systemConfig.findUnique({where:{key}});
  return item?JSON.parse(item.value) as {fingerprint:string; result:{finishedAt:string;stages:Awaited<ReturnType<typeof planSolutions>>}}:null;
}
export async function GET(){
  if(!pilot()) return json({error:"Niet beschikbaar."},404);
  try{return json({enabled:!!model(),result:(await latest())?.result??null});}
  catch{return json({error:"De laatste case kon niet worden geladen."},503);}
}
export async function POST(request:Request){
  if(!pilot())return json({error:"Niet beschikbaar."},404);
  if(request.headers.get("sec-fetch-site")!=="same-origin"||request.headers.get("x-mioos-pilot-action")!=="solutions-workbench")
    return json({error:"Ongeldige proefaanvraag."},403);
  const localModel=model();
  if(!localModel)return json({error:"Er is geen lokaal AI-model ingesteld."},503);
  // Only a bounded JSON text body. Never collect URLs, credentials or integration settings.
  if(!request.headers.get("content-type")?.startsWith("application/json")||!request.body)
    return json({error:"Gebruik het caseformulier."},400);
  let story:string;
  try{
    const reader=request.body.getReader();
    const decoder=new TextDecoder("utf-8",{fatal:true});
    let size=0,raw="";
    for(;;){
      const {done,value}=await reader.read();
      if(done)break;
      size+=value.byteLength;
      if(size>8192){await reader.cancel();return json({error:"De proefcase is te lang."},413);}
      raw+=decoder.decode(value,{stream:true});
    }
    const input=JSON.parse(raw+decoder.decode());
    if(!input||Object.keys(input).length!==1||!validStory(input.story))
      return json({error:"Gebruik een fictief verhaal van 40 tot 2.400 tekens."},400);
    story=input.story.trim();
  }catch{return json({error:"Ongeldige proefcase."},400);}
  if(running)return json({error:"Er loopt al een proefcase."},409);
  running=true;
  try{
    const fingerprint=createHash("sha256").update(localModel+"\n"+story).digest("hex");
    const saved=await latest();
    if(saved?.fingerprint===fingerprint)return json({result:saved.result});
    const deadline=AbortSignal.timeout(90000);
    const stages=await planSolutions(story,async(system,prompt)=>{
      const response=await fetch("http://127.0.0.1:11434/api/chat",{
        method:"POST",redirect:"error",cache:"no-store",signal:deadline,
        headers:{"content-type":"application/json"},
        body:JSON.stringify({model:localModel,stream:false,format:"json",options:{num_predict:850},
          messages:[{role:"system",content:system},{role:"user",content:prompt}]}),
      });
      if(!response.ok)throw new Error("Local model unavailable");
      const data=await response.json();
      if(typeof data.message?.content!=="string"||data.message.content.length>10000) throw new Error("Invalid local response");
      return data.message.content;
    });
    const result={finishedAt:new Date().toISOString(),stages};
    const value=JSON.stringify({fingerprint,result});
    await prisma.systemConfig.upsert({where:{key},create:{key,value},update:{value}});
    return json({result},201);
  }catch{
    return json({error:"Het lokale AI-model gaf geen bruikbaar resultaat. Je vorige case blijft bewaard."},503);
  }finally{running=false;}
}

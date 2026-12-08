import type {PrismaClient} from "@prisma/client";
import {type DiscoveryCase,type Proposal,buildAcceptancePlan,discoveryStory,readyForReview} from "./solutions-discovery";
import {planSolutions,solutionsMandate} from "./solutions-workbench";

export const casePrefix="pilot:solutions-case:v1:";
export const getLocalModel=()=>process.env.MIOOS_PILOT_LOCAL_MODEL?.match(/^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,80}$/)?.[0];
export const autoResearchEnabled=()=>process.env.MIOOS_PILOT==="true"&&process.env.MIOOS_PILOT_AUTORESEARCH==="true"&&!!getLocalModel();
export async function researchLocally(item:DiscoveryCase,model:string):Promise<Proposal>{
  const deadline=AbortSignal.timeout(90000);
  const stages=await planSolutions(discoveryStory(item.notes),async(system,prompt,format)=>{
    const response=await fetch("http://127.0.0.1:11434/api/chat",{
      method:"POST",redirect:"error",cache:"no-store",signal:deadline,
      headers:{"content-type":"application/json"},
      body:JSON.stringify({model,stream:false,format,options:{num_predict:850,temperature:0.1},
        messages:[{role:"system",content:system},{role:"user",content:prompt}]}),
    });
    if(!response.ok)throw new Error("Local model unavailable");
    const data=await response.json();
    if(typeof data.message?.content!=="string"||data.message.content.length>10000)throw new Error("Invalid local response");
    return data.message.content;
  });
  return {finishedAt:new Date().toISOString(),stages,mandateVersion:solutionsMandate.version,acceptancePlan:buildAcceptancePlan(item.notes,stages)};
}

export async function tickSolutionsResearch(db:PrismaClient,generate:(item:DiscoveryCase)=>Promise<Proposal>,now=new Date()){
  // Scan all case pages; old completed cases must not hide newer queued work.
  let after:string|undefined;
  for(;;){
    const rows=await db.systemConfig.findMany({where:{key:{startsWith:casePrefix,...(after?{gt:after}:{})}},orderBy:{key:"asc"},take:50});
    if(!rows.length)return false;
    after=rows[rows.length-1].key;
    for(const row of rows){
    const item=JSON.parse(row.value) as DiscoveryCase;
    const job=item.researchJob;
    if(row.key!==casePrefix+item.id||!item.confirmed||!readyForReview(item.notes)||item.proposal||job?.revision!==item.revision)continue;
    if(job.status==="running"&&now.getTime()-Date.parse(job.changedAt)>120000){
      await db.systemConfig.updateMany({where:{key:row.key,value:row.value},data:{value:JSON.stringify({...item,
        researchJob:{...job,status:"blocked",changedAt:now.toISOString()}})}});
      continue;
    }
    if(job.status!=="queued")continue;
    const claim=JSON.stringify({...item,researchJob:{...job,status:"running",changedAt:now.toISOString()}});
    if(!(await db.systemConfig.updateMany({where:{key:row.key,value:row.value},data:{value:claim}})).count)return false;
    let next:DiscoveryCase;
    try{next={...item,proposal:await generate(item),researchJob:null};}
    catch{next={...item,researchJob:{...job,status:"blocked",changedAt:new Date().toISOString()}};}
    // A changed case cannot receive the old revision's research output.
    await db.systemConfig.updateMany({where:{key:row.key,value:claim},data:{value:JSON.stringify(next)}});
    return true;
    }
  }
}

import type {PrismaClient} from "@prisma/client";
import {type DiscoveryCase,type Proposal,buildAcceptancePlan,discoveryStory,readyForReview} from "./solutions-discovery";
import {planSolutions,solutionsMandate} from "./solutions-workbench";

export const casePrefix="pilot:solutions-case:v1:";
export const getLocalModel=()=>process.env.MIOOS_PILOT_LOCAL_MODEL?.match(/^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,80}$/)?.[0];
export const autoResearchEnabled=()=>process.env.MIOOS_PILOT==="true"&&process.env.MIOOS_PILOT_AUTORESEARCH==="true"&&!!getLocalModel();
export const solutionsRetryDelay=60_000;
export class TemporaryLocalModelError extends Error {}

export async function researchLocally(item:DiscoveryCase,model:string,stop?:AbortSignal):Promise<Proposal>{
  const timeout=AbortSignal.timeout(90000);
  const deadline=stop?AbortSignal.any([timeout,stop]):timeout;
  const stages=await planSolutions(discoveryStory(item.notes),async(system,prompt,format)=>{
    let response:Response;
    try{response=await fetch("http://127.0.0.1:11434/api/chat",{
      method:"POST",redirect:"error",cache:"no-store",signal:deadline,
      headers:{"content-type":"application/json"},
      body:JSON.stringify({model,stream:false,format,options:{num_predict:850,temperature:0.1},
        messages:[{role:"system",content:system},{role:"user",content:prompt}]}),
    });}catch(error){
      if(stop?.aborted)throw error;
      if(error instanceof TypeError||deadline.aborted)throw new TemporaryLocalModelError("Local model not reachable");
      throw error;
    }
    if([408,429,502,503,504].includes(response.status))throw new TemporaryLocalModelError("Local model temporarily unavailable");
    if(!response.ok)throw new Error("Local model unavailable");
    let data;
    try{data=await response.json();}
    catch(error){
      if(!stop?.aborted&&(deadline.aborted||error instanceof TypeError))throw new TemporaryLocalModelError("Local model response interrupted");
      throw error;
    }
    if(typeof data.message?.content!=="string"||data.message.content.length>10000)throw new Error("Invalid local response");
    return data.message.content;
  });
  return {finishedAt:new Date().toISOString(),stages,mandateVersion:solutionsMandate.version,acceptancePlan:buildAcceptancePlan(item.notes,stages)};
}

export async function tickSolutionsResearch(db:PrismaClient,generate:(item:DiscoveryCase)=>Promise<Proposal>,now=new Date(),stop?:AbortSignal){
  // Scan all case pages; old completed cases must not hide newer queued work.
  let after:string|undefined;
  while(!stop?.aborted){
    const rows=await db.systemConfig.findMany({where:{key:{startsWith:casePrefix,...(after?{gt:after}:{})}},orderBy:{key:"asc"},take:50});
    if(!rows.length)return false;
    after=rows[rows.length-1].key;
    for(const row of rows){
      if(stop?.aborted)return false;
      const item=JSON.parse(row.value) as DiscoveryCase;
      const job=item.researchJob;
      if(row.key!==casePrefix+item.id||!item.confirmed||!readyForReview(item.notes)||item.proposal||job?.revision!==item.revision)continue;
      if(job.status==="running"&&now.getTime()-Date.parse(job.changedAt)>120000){
        await db.systemConfig.updateMany({where:{key:row.key,value:row.value},data:{value:JSON.stringify({...item,
          researchJob:{...job,status:"blocked",changedAt:now.toISOString()}})}});
        continue;
      }
      if(job.status!=="queued"||(job.retryAt&&now.getTime()<Date.parse(job.retryAt)))continue;
      const claim=JSON.stringify({...item,researchJob:{...job,status:"running",changedAt:now.toISOString()}});
      if(!(await db.systemConfig.updateMany({where:{key:row.key,value:row.value},data:{value:claim}})).count)return false;
      let next:DiscoveryCase;
      try{next=stop?.aborted?item:{...item,proposal:await generate(item),researchJob:null};}
      catch(error){
        const failedAt=new Date();
        const retryAt=error instanceof TemporaryLocalModelError&&!job.retryAt
          ?new Date(failedAt.getTime()+solutionsRetryDelay).toISOString():undefined;
        next={...item,researchJob:{revision:job.revision,status:retryAt?"queued":"blocked",changedAt:failedAt.toISOString(),...(retryAt?{retryAt}:{})}};
      }
      if(stop?.aborted)next=item; // Retry the same revision after a graceful restart.
      // A changed case cannot receive the old revision's research output.
      await db.systemConfig.updateMany({where:{key:row.key,value:claim},data:{value:JSON.stringify(next)}});
      return true;
    }
  }
  return false;
}

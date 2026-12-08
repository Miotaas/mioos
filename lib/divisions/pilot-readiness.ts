import type {PrismaClient} from "@prisma/client";
import {CASE_DIVISIONS,type PilotDivision} from "./pilot-readiness-types";
import {enabledLabs,labPrefix,type LabJob} from "./division-lab";
import {autoResearchEnabled,casePrefix,getLocalModel} from "./solutions-research";
import type {DiscoveryCase} from "./solutions-discovery";

export const pilotHeartbeatKey="pilot:division-worker:heartbeat:v1";
const boot=()=>process.env.MIOOS_PILOT_BOOT_ID;
export async function publishPilotHeartbeat(db:PrismaClient,now=new Date()){
  const bootId=boot();
  if(!bootId||process.env.MIOOS_PILOT!=="true")return;
  const value=JSON.stringify({bootId,at:now.toISOString()});
  await db.systemConfig.upsert({where:{key:pilotHeartbeatKey},update:{value},create:{key:pilotHeartbeatKey,value}});
}
function decode<T>(value:string|undefined):T|null{
  if(!value)return null;
  try{const item=JSON.parse(value);return item&&typeof item==="object"&&!Array.isArray(item)?item as T:null;}catch{return null;}
}

export async function pilotReadiness(db:PrismaClient,now=new Date()):Promise<PilotDivision[]>{
  const localModel=!!getLocalModel();
  const configured=new Set<string>(enabledLabs());
  if(autoResearchEnabled())configured.add("mio-solutions");
  const heartbeat=decode<{bootId:string;at:string}>((await db.systemConfig.findUnique({where:{key:pilotHeartbeatKey}}))?.value);
  const age=now.getTime()-Date.parse(heartbeat?.at??"");
  const healthy=!!boot()&&heartbeat?.bootId===boot()&&age>=0&&age<20000;
  return Promise.all(CASE_DIVISIONS.map(async ([id,name])=>{
    const rows=await db.systemConfig.findMany({where:{key:{startsWith:id==="mio-solutions"?casePrefix:labPrefix(id)}},select:{value:true},take:50});
    const counts={queued:0,running:0,blocked:0,ready:0};
    for(const row of rows){
      const record=decode<DiscoveryCase|LabJob>(row.value);
      let status:keyof typeof counts|undefined;
      if(record&&id==="mio-solutions"&&"notes" in record)
        status=record.proposal?"ready":record.researchJob?.status;
      if(record&&"division" in record&&record.division===id)status=record.status;
      if(status==="queued"||status==="running"||status==="blocked"||status==="ready")counts[status]++;
    }
    const state=!localModel?"model_missing":!configured.has(id)?"off":!healthy?"worker_missing":"ready";
    return {id,name,state,counts};
  }));
}

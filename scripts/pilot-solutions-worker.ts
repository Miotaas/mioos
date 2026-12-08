import {setTimeout as delay} from "node:timers/promises";
import {prisma} from "../lib/db";
import {autoResearchEnabled,getLocalModel,researchLocally,tickSolutionsResearch} from "../lib/divisions/solutions-research";

import {publishPilotHeartbeat} from "../lib/divisions/pilot-readiness";
import {enabledLabs} from "../lib/divisions/division-lab";
import {planLabLocally,tickDivisionLab} from "../lib/divisions/division-lab-worker";

async function main(){
  const localModel=getLocalModel();
  const labs=enabledLabs();
  if(process.env.MIOOS_PILOT!=="true"||!localModel||(!autoResearchEnabled()&&!labs.length))throw new Error("Pilot worker requires opt-in and a local model.");
  let stop=false;
  process.once("SIGINT",()=>{stop=true;});
  process.once("SIGTERM",()=>{stop=true;});
  let heartbeatRunning=false;
  async function heartbeat(){
    if(heartbeatRunning)return;
    heartbeatRunning=true;
    try{await publishPilotHeartbeat(prisma);}
    catch{console.error("The pilot worker heartbeat could not be saved.");}
    finally{heartbeatRunning=false;}
  }
  await heartbeat();
  const timer=setInterval(()=>{if(!stop)void heartbeat();},5000);
  while(!stop){
    try{
      if(autoResearchEnabled())await tickSolutionsResearch(prisma,item=>researchLocally(item,localModel));
      for(const division of labs){
        if(stop)break;
        await tickDivisionLab(prisma,division,item=>planLabLocally(item,localModel));
      }
    }
    catch{console.error("The local Solutions research queue is temporarily unavailable.");}
    if(!stop)await delay(2500);
  }
  clearInterval(timer);
  await prisma.$disconnect();
}
main().catch(()=>{console.error("Solutions research worker did not start.");process.exitCode=1;});

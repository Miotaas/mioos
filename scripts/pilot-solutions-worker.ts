import {setTimeout as delay} from "node:timers/promises";
import {prisma} from "../lib/db";
import {autoResearchEnabled,getLocalModel,researchLocally,tickSolutionsResearch} from "../lib/divisions/solutions-research";

async function main(){
  const localModel=getLocalModel();
  if(!autoResearchEnabled()||!localModel)throw new Error("Pilot research worker requires opt-in and a local model.");
  let stop=false;
  process.once("SIGINT",()=>{stop=true;});
  process.once("SIGTERM",()=>{stop=true;});
  while(!stop){
    try{await tickSolutionsResearch(prisma,item=>researchLocally(item,localModel));}
    catch{console.error("The local Solutions research queue is temporarily unavailable.");}
    if(!stop)await delay(2500);
  }
  await prisma.$disconnect();
}
main().catch(()=>{console.error("Solutions research worker did not start.");process.exitCode=1;});

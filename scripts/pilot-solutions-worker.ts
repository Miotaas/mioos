import {prisma} from "../lib/db";
import {autoResearchEnabled,getLocalModel,researchLocally,tickSolutionsResearch} from "../lib/divisions/solutions-research";
import {publishPilotHeartbeat} from "../lib/divisions/pilot-readiness";
import {enabledLabs} from "../lib/divisions/division-lab";
import {planLabLocally,tickDivisionLab} from "../lib/divisions/division-lab-worker";
import {runPilotLanes,type PilotLane} from "../lib/divisions/pilot-lanes";

async function main(){
  const localModel=getLocalModel();
  const solutions=autoResearchEnabled(),labs=enabledLabs();
  if(process.env.MIOOS_PILOT!=="true"||!localModel||(!solutions&&!labs.length))throw new Error("Pilot worker requires opt-in and a local model.");
  const stop=new AbortController();
  for(const signal of ["SIGINT","SIGTERM"] as const)process.once(signal,()=>stop.abort());
  const lanes:PilotLane[]=labs.map(division=>({id:division,
    tick:signal=>tickDivisionLab(prisma,division,item=>planLabLocally(item,localModel,signal),undefined,signal),
  }));
  if(solutions)lanes.unshift({id:"mio-solutions",
    tick:signal=>tickSolutionsResearch(prisma,item=>researchLocally(item,localModel,signal),undefined,signal),
  });

  let heartbeatInFlight:Promise<void>|undefined;
  function heartbeat(){
    if(!heartbeatInFlight&&!stop.signal.aborted){
      heartbeatInFlight=publishPilotHeartbeat(prisma).catch(()=>{
        console.error("The pilot worker heartbeat could not be saved.");
      }).finally(()=>{heartbeatInFlight=undefined;});
    }
    return heartbeatInFlight;
  }

  await heartbeat();
  const timer=setInterval(()=>{void heartbeat();},5000);
  try{
    await runPilotLanes(lanes,stop.signal,id=>console.error(`The pilot queue for ${id} is temporarily unavailable.`));
  }finally{
    stop.abort();
    clearInterval(timer);
    await heartbeatInFlight;
    await prisma.$disconnect();
  }
}
main().catch(()=>{console.error("The local division worker did not start.");process.exitCode=1;});

import {setTimeout as delay} from "node:timers/promises";
import {prisma} from "../lib/db";
import {marketPollMs,marketSnapshotKey,marketSourceEnabled,scanMarket,type MarketSnapshot} from "../lib/divisions/solutions-market-signals";

async function main(){
  if(!marketSourceEnabled())throw new Error("Solutions public market source is disabled.");
  const stop=new AbortController();
  for(const signal of ["SIGINT","SIGTERM"] as const)process.once(signal,()=>stop.abort());
  try{
    while(!stop.signal.aborted){
      let wait:number=marketPollMs;
      try{
        const row=await prisma.systemConfig.findUnique({where:{key:marketSnapshotKey}});
        const previous=row?JSON.parse(row.value) as MarketSnapshot:null;
        const now=new Date();
        const age=previous?now.getTime()-Date.parse(previous.checkedAt):Infinity;
        if(age>=0&&age<marketPollMs)wait=marketPollMs-age;
        else{
          const value=JSON.stringify(await scanMarket(previous,now));
          if(stop.signal.aborted)break;
          await prisma.systemConfig.upsert({where:{key:marketSnapshotKey},create:{key:marketSnapshotKey,value},update:{value}});
        }
      }catch{console.error("The Solutions market scan could not be saved.");wait=60000;}
      if(!stop.signal.aborted)await delay(wait,undefined,{signal:stop.signal}).catch(error=>{if(!stop.signal.aborted)throw error;});
    }
  }finally{await prisma.$disconnect();}
}
main().catch(()=>{console.error("The Solutions market source could not start.");process.exitCode=1;});

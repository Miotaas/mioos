import {setTimeout as delay} from "node:timers/promises";
import {prisma} from "../lib/db";
import {directoryEnabled,directoryInterval,directoryKey,fetchDirectory,refreshDirectory,type DirectorySnapshot} from "../lib/divisions/solutions-directory";

import {scoutPrefix} from "../lib/divisions/solutions-scout";

async function main(){
  if(!directoryEnabled())throw new Error("Company directory is disabled.");
  const stop=new AbortController();
  for(const signal of ["SIGINT","SIGTERM"] as const)process.once(signal,()=>stop.abort());
  try{
    while(!stop.signal.aborted){
      let wait=directoryInterval;
      try{
        const row=await prisma.systemConfig.findUnique({where:{key:directoryKey}});
        const previous=row?JSON.parse(row.value) as DirectorySnapshot:null;
        const now=new Date(),age=previous?now.getTime()-Date.parse(previous.checkedAt):Infinity;
        if(age>=0&&age<directoryInterval)wait=directoryInterval-age;
        else{
          const saved=await prisma.systemConfig.findMany({where:{key:{startsWith:scoutPrefix}},select:{key:true},take:30});
          const exclude=new Set(saved.map(item=>item.key.slice(scoutPrefix.length)));
          const value=JSON.stringify(await refreshDirectory(previous,now,()=>fetchDirectory(fetch,stop.signal,exclude)));
          if(stop.signal.aborted)break;
          await prisma.systemConfig.upsert({where:{key:directoryKey},create:{key:directoryKey,value},update:{value}});
        }
      }catch{console.error("The directory snapshot could not be recorded.");}
      if(!stop.signal.aborted)await delay(wait,undefined,{signal:stop.signal}).catch(error=>{if(!stop.signal.aborted)throw error;});
    }
  }finally{await prisma.$disconnect();}
}
main().catch(()=>{console.error("The Solutions company directory did not start.");process.exitCode=1;});

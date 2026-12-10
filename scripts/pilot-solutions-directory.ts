import {setTimeout as delay} from "node:timers/promises";
import {prisma} from "../lib/db";
import {directoryEnabled,directoryInterval,directoryKey,fetchDirectory,refreshDirectory,visibleDirectory,type DirectorySnapshot} from "../lib/divisions/solutions-directory";

import {scoutPrefix} from "../lib/divisions/solutions-scout";

import {currentSiteCheck,inspectSite,siteCheckEnabled,siteCheckKey,type SiteSnapshot} from "../lib/divisions/solutions-site-check";

async function checkCompanySites(snapshot:DirectorySnapshot|null,stop:AbortSignal){
  if(!siteCheckEnabled()||!snapshot?.lastSuccessAt)return;
  const candidates=visibleDirectory(snapshot,Date.now()).slice(0,3);
  if(!candidates.length)return;
  const saved=await prisma.systemConfig.findUnique({where:{key:siteCheckKey}});
  const existing=saved?JSON.parse(saved.value) as SiteSnapshot:null;
  const result:SiteSnapshot=existing?.scan===snapshot.lastSuccessAt?existing:{scan:snapshot.lastSuccessAt,reviews:{}};
  for(const candidate of candidates){
    if(stop.aborted)return;
    if(currentSiteCheck(snapshot,result,candidate))continue;
    const review=await inspectSite(candidate,new Date(),stop);
    if(stop.aborted)return;
    result.reviews[candidate.signal.domain]=review;
    const value=JSON.stringify(result);
    await prisma.systemConfig.upsert({where:{key:siteCheckKey},create:{key:siteCheckKey,value},update:{value}});
  }
}

async function main(){
  if(!directoryEnabled())throw new Error("Company directory is disabled.");
  const stop=new AbortController();
  for(const signal of ["SIGINT","SIGTERM"] as const)process.once(signal,()=>stop.abort());
  try{
    while(!stop.signal.aborted){
      let wait=directoryInterval;
      try{
        const row=await prisma.systemConfig.findUnique({where:{key:directoryKey}});
        let snapshot=row?JSON.parse(row.value) as DirectorySnapshot:null;
        const now=new Date(),age=snapshot?now.getTime()-Date.parse(snapshot.checkedAt):Infinity;
        if(age>=0&&age<directoryInterval)wait=directoryInterval-age;
        else{
          const saved=await prisma.systemConfig.findMany({where:{key:{startsWith:scoutPrefix}},select:{key:true},take:30});
          const exclude=new Set(saved.map(item=>item.key.slice(scoutPrefix.length)));
          snapshot=await refreshDirectory(snapshot,now,()=>fetchDirectory(fetch,stop.signal,exclude));
          const value=JSON.stringify(snapshot);
          if(stop.signal.aborted)break;
          await prisma.systemConfig.upsert({where:{key:directoryKey},create:{key:directoryKey,value},update:{value}});
        }
        if(!stop.signal.aborted)await checkCompanySites(snapshot,stop.signal);
      }catch{console.error("The directory snapshot could not be recorded.");}
      if(!stop.signal.aborted)await delay(wait,undefined,{signal:stop.signal}).catch(error=>{if(!stop.signal.aborted)throw error;});
    }
  }finally{await prisma.$disconnect();}
}
main().catch(()=>{console.error("The Solutions company directory did not start.");process.exitCode=1;});

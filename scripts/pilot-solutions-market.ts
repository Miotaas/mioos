import {setTimeout as delay} from "node:timers/promises";
import {prisma} from "../lib/db";
import {marketPollMs,marketSnapshotKey,marketSourceEnabled,scanMarket,type MarketSnapshot} from "../lib/divisions/solutions-market-signals";

import {visibleMarketSignals} from "../lib/divisions/solutions-market-signals";
import {judgeMarketLocally,marketFingerprint,marketReviewKey,qualificationModel,qualifyMarketSignal,type MarketReview} from "../lib/divisions/solutions-market-qualification";

async function reviewSnapshot(snapshot:MarketSnapshot|null,model:string,stop:AbortSignal,refresh:boolean){
  const now=new Date(),today=now.toISOString().slice(0,10);
  const items=visibleMarketSignals(snapshot,now.getTime());
  const row=await prisma.systemConfig.findUnique({where:{key:marketReviewKey}});
  const previous=row?JSON.parse(row.value) as Record<string,MarketReview>:{};
  const save=async(reviews:Record<string,MarketReview>)=>{
    const value=JSON.stringify(reviews);
    await prisma.systemConfig.upsert({where:{key:marketReviewKey},create:{key:marketReviewKey,value},update:{value}});
  };
  const reviews=Object.fromEntries(items.flatMap(signal=>{
    const review=previous[signal.id];
    return review?.fingerprint===marketFingerprint(signal)&&!(refresh&&review.method==="source-rule"&&!review.evidence&&signal.description&&signal.description.length>=60)?[[signal.id,review]]:[];
  }));
  if(Object.keys(reviews).length!==Object.keys(previous).length)await save(reviews);
  for(const signal of items){
    if(stop.aborted)return;
    const existing=reviews[signal.id];
    // Retry an unavailable model on the next source scan, not on every restart.
    if(existing)continue;
    reviews[signal.id]=await qualifyMarketSignal(signal,today,input=>judgeMarketLocally(input,model,stop));
    if(stop.aborted)return;
    await save(reviews);
  }
}

async function main(){
  if(!marketSourceEnabled())throw new Error("Solutions public market source is disabled.");
  const model=qualificationModel();
  const stop=new AbortController();
  for(const signal of ["SIGINT","SIGTERM"] as const)process.once(signal,()=>stop.abort());
  try{
    while(!stop.signal.aborted){
      let wait:number=marketPollMs;
      try{
        const row=await prisma.systemConfig.findUnique({where:{key:marketSnapshotKey}});
        let snapshot=row?JSON.parse(row.value) as MarketSnapshot:null;
        const now=new Date();
        const age=snapshot?now.getTime()-Date.parse(snapshot.checkedAt):Infinity;
        if(age>=0&&age<marketPollMs)wait=marketPollMs-age;
        else{
          snapshot=await scanMarket(snapshot,now);
          const value=JSON.stringify(snapshot);
          if(stop.signal.aborted)break;
          await prisma.systemConfig.upsert({where:{key:marketSnapshotKey},create:{key:marketSnapshotKey,value},update:{value}});
        }
        if(model&&!stop.signal.aborted)await reviewSnapshot(snapshot,model,stop.signal,age<0||age>=marketPollMs);
      }catch{console.error("The Solutions market scan could not be saved.");wait=60000;}
      if(!stop.signal.aborted)await delay(wait,undefined,{signal:stop.signal}).catch(error=>{if(!stop.signal.aborted)throw error;});
    }
  }finally{await prisma.$disconnect();}
}
main().catch(()=>{console.error("The Solutions market source could not start.");process.exitCode=1;});

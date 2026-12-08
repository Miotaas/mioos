import {prisma} from "@/lib/db";
import {casePrefix} from "@/lib/divisions/solutions-research";
import {LABS,labPrefix,type LabDivision,type LabJob} from "@/lib/divisions/division-lab";
import {founderOrder,labOpportunity,marketOpportunity,solutionsOpportunity} from "@/lib/divisions/holding-opportunities";
import type {DiscoveryCase} from "@/lib/divisions/solutions-discovery";

import {marketSnapshotKey,marketSourceEnabled,visibleMarketSignals,type MarketSnapshot} from "@/lib/divisions/solutions-market-signals";

export const dynamic="force-dynamic";
export async function GET(){
  const headers={"Cache-Control":"no-store"};
  if(process.env.MIOOS_PILOT!=="true")return Response.json({},{status:404,headers});
  try{
    // One source of truth: the latest saved case revision or its own in-division signal.
    const read=(prefix:string,take:number)=>prisma.systemConfig.findMany({where:{key:{startsWith:prefix}},orderBy:{updatedAt:"desc"},take});
    const [solutions,...groups]=await Promise.all([read(casePrefix,50),...(Object.keys(LABS) as LabDivision[]).map(id=>read(labPrefix(id),20))]);
    const cases=solutions.flatMap(row=>{
      const item=JSON.parse(row.value) as DiscoveryCase;
      return row.key===casePrefix+item.id?[solutionsOpportunity(item)]:[];
    });
    const jobs=groups.flat().flatMap(row=>{
      const job=JSON.parse(row.value) as LabJob;
      return Object.prototype.hasOwnProperty.call(LABS,job.division)&&row.key===labPrefix(job.division)+job.id?[labOpportunity(job)]:[];
    });
    const marketEnabled=marketSourceEnabled();
    const row=marketEnabled?await prisma.systemConfig.findUnique({where:{key:marketSnapshotKey}}):null;
    const market=row?JSON.parse(row.value) as MarketSnapshot:null;
    const signals=visibleMarketSignals(market,Date.now()).map(marketOpportunity);
    const items=founderOrder([...cases,...jobs,...signals]);
    return Response.json({items,market:marketEnabled?{status:market?.status??"pending",lastSuccessAt:market?.lastSuccessAt??null,count:signals.length}:null,decisions:items.filter(i=>i.needsFounder).length,blocked:items.filter(i=>i.phase==="blocked").length},{headers});
  }catch{return Response.json({error:"Kansendossiers tijdelijk niet beschikbaar."},{status:503,headers});}
}

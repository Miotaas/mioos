import {prisma} from "@/lib/db";
import {casePrefix} from "@/lib/divisions/solutions-research";
import {LABS,labPrefix,type LabDivision,type LabJob} from "@/lib/divisions/division-lab";
import {founderOrder,labOpportunity,marketOpportunity,oldestFirst,solutionsOpportunity} from "@/lib/divisions/holding-opportunities";
import type {DiscoveryCase} from "@/lib/divisions/solutions-discovery";

import {marketSnapshotKey,marketSourceEnabled,visibleMarketSignals,type MarketSnapshot} from "@/lib/divisions/solutions-market-signals";

import {marketReviewKey,qualificationModel,reviewForSignal,type MarketReview} from "@/lib/divisions/solutions-market-qualification";

const recentLimit=50;
const extraReviewLimit=50;
const scanPage=100;

function readCase(row:{key:string;value:string}){
  const item=JSON.parse(row.value) as DiscoveryCase;
  return row.key===casePrefix+item.id?solutionsOpportunity(item):null;
}

async function olderAttention(recentKeys:Set<string>){
  let after:string|undefined;
  let count=0,blockedCount=0;
  let items:ReturnType<typeof solutionsOpportunity>[]=[],blockers:typeof items=[];
  for(;;){
    const rows:{key:string;value:string}[]=await prisma.systemConfig.findMany({
      where:{key:{startsWith:casePrefix,...(after?{gt:after}:{})}},
      orderBy:{key:"asc"},
      select:{key:true,value:true},
      take:scanPage,
    });
    for(const row of rows){
      if(recentKeys.has(row.key))continue;
      const item=readCase(row);
      if(item?.needsFounder){count++;items.push(item);}
      else if(item?.phase==="blocked"){blockedCount++;blockers.push(item);}
    }
    // A fixed response budget; keep the longest-waiting older decisions.
    items=items.sort(oldestFirst).slice(0,extraReviewLimit);
    blockers=blockers.sort(oldestFirst).slice(0,extraReviewLimit);
    if(rows.length<scanPage)break;
    after=rows.at(-1)!.key;
  }
  return {count,items,blockedCount,blockers};
}

export const dynamic="force-dynamic";
export async function GET(){
  const headers={"Cache-Control":"no-store"};
  if(process.env.MIOOS_PILOT!=="true")return Response.json({},{status:404,headers});
  try{
    // One source of truth: the latest saved case revision or its own in-division signal.
    const read=(prefix:string,take:number)=>prisma.systemConfig.findMany({where:{key:{startsWith:prefix}},orderBy:{updatedAt:"desc"},take});
    const [solutions,...groups]=await Promise.all([read(casePrefix,recentLimit),...(Object.keys(LABS) as LabDivision[]).map(id=>read(labPrefix(id),20))]);
    const cases=solutions.map(readCase).filter(item=>item!==null);
    const older=solutions.length===recentLimit
      ?await olderAttention(new Set(solutions.map(row=>row.key)))
      :{count:0,items:[],blockedCount:0,blockers:[]};
    const jobs=groups.flat().flatMap(row=>{
      const job=JSON.parse(row.value) as LabJob;
      return Object.prototype.hasOwnProperty.call(LABS,job.division)&&row.key===labPrefix(job.division)+job.id?[labOpportunity(job)]:[];
    });
    const marketEnabled=marketSourceEnabled();
    const row=marketEnabled?await prisma.systemConfig.findUnique({where:{key:marketSnapshotKey}}):null;
    const market=row?JSON.parse(row.value) as MarketSnapshot:null;
    const qualification=!!qualificationModel();
    const reviewRow=qualification?await prisma.systemConfig.findUnique({where:{key:marketReviewKey}}):null;
    const reviews=reviewRow?JSON.parse(reviewRow.value) as Record<string,MarketReview>:{};
    const now=new Date();
    const signals=visibleMarketSignals(market,now.getTime()).map(signal=>marketOpportunity(signal,qualification?
      reviewForSignal(signal,reviews[signal.id],now.toISOString().slice(0,10)):undefined));
    const items=founderOrder([...cases,...older.items,...older.blockers,...jobs,...signals]);
    return Response.json({items,market:marketEnabled?{status:market?.status??"pending",lastSuccessAt:market?.lastSuccessAt??null,count:signals.length,qualifying:qualification,reviewed:signals.filter(signal=>signal.marketReview).length,research:signals.filter(signal=>signal.marketReview?.verdict==="investigate").length}:null,decisions:cases.filter(i=>i.needsFounder).length+older.count,blocked:cases.filter(i=>i.phase==="blocked").length+jobs.filter(i=>i.phase==="blocked").length+older.blockedCount},{headers});
  }catch{return Response.json({error:"Kansendossiers tijdelijk niet beschikbaar."},{status:503,headers});}
}

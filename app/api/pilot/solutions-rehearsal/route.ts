import {Prisma} from "@prisma/client";
import {prisma} from "@/lib/db";
import {runSolutionsRehearsal} from "@/lib/divisions/solutions-rehearsal";
import {RESERVATION_CASE_NAME, RESERVATION_CASE_SOLUTION} from "@/lib/divisions/solutions-case";

export const dynamic="force-dynamic";
const KEY="pilot:solutions-rehearsal:v1";
const json=(value:unknown,status=200)=>Response.json(value,{status,headers:{"Cache-Control":"no-store"}});
// This fixed-fiction scenario must never create records in the real pilot.
const enabled=()=>process.env.MIOOS_PILOT==="true"&&process.env.MIOOS_PILOT_FIXTURE==="true";

async function savedResult() {
  const marker=await prisma.systemConfig.findUnique({where:{key:KEY}});
  if(!marker)return null;
  const result=JSON.parse(marker.value) as Omit<Awaited<ReturnType<typeof runSolutionsRehearsal>>,"solution"> & Partial<Pick<Awaited<ReturnType<typeof runSolutionsRehearsal>>,"solution">>;
  // Older stored results concern the same fixed case; enrich without rerunning it.
  if(!result.solution && result.selected===RESERVATION_CASE_NAME && result.founderReviewId){
    return {...result,solution:RESERVATION_CASE_SOLUTION};
  }
  return result;
}

export async function GET() {
  if(!enabled()) return json({error:"Niet beschikbaar."},404);
  try { return json({result:await savedResult()}); }
  catch { return json({error:"Proefstatus niet beschikbaar."},503); }
}

export async function POST(request:Request) {
  if(!enabled()) return json({error:"Niet beschikbaar."},404);
  // Only an authenticated same-origin browser can use the offline action.
  // The protected route accepts no external target or user-supplied case data.
  if(request.headers.get("sec-fetch-site")!=="same-origin"||
     request.headers.get("x-mioos-pilot-action")!=="solutions-rehearsal") return json({error:"Ongeldige proefaanvraag."},403);
  try {
    const saved=await savedResult();
    if(saved) return json({result:saved});
    const result=await prisma.$transaction(async tx=>{
      // First statement owns the run. All records and the result commit together;
      // a failed attempt leaves no marker or partial approvals behind.
      await tx.systemConfig.create({data:{key:KEY,value:"{}"}});
      const completed={...await runSolutionsRehearsal(tx),finishedAt:new Date().toISOString()};
      await tx.systemConfig.update({where:{key:KEY},data:{value:JSON.stringify(completed)}});
      return completed;
    },{timeout:10000});
    return json({result},201);
  } catch (error) {
    // Concurrent POSTs return the committed result, or a retryable failure.
    if(error instanceof Prisma.PrismaClientKnownRequestError&&error.code==="P2002"){
      try {const saved=await savedResult();if(saved)return json({result:saved});}
      catch { /* The same read can be retried from Start. */ }
    }
    return json({error:"De proef kon niet worden afgerond. Probeer het opnieuw."},503);
  }
}

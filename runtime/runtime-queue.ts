import type { PrismaClient } from "@prisma/client";
// Load the worker client only for the worker entry points; injected queue tests own their client.
import { isAutonomyPaused } from "../lib/governance/emergency-stop";
import { assignmentScope, checkQueueDispatch, QUEUE_SCOPE_ERRORS, type Scope } from "../lib/divisions/queue-scope";

export async function enqueueItem(opts:{
  teamId:string; assignmentId?:string|null; title:string; description?:string|null; priority?:string; source?:string;
}):Promise<string> {
  const { prisma } = await import("./db");
  const item=await prisma.runtimeQueue.create({data:{
    teamId:opts.teamId,assignmentId:opts.assignmentId??null,title:opts.title,description:opts.description??null,
    priority:opts.priority??"medium",source:opts.source??"runtime",status:"queued",
  }});
  return item.id;
}

type Execute = (db:PrismaClient,id:string,scope:Scope)=>Promise<void>;
export async function drainDivisionQueue(db:PrismaClient, execute:Execute, limit=2) {
  const result={processed:0,failed:0,blocked:0};
  const max=Number.isFinite(limit)?Math.max(0,Math.min(50,Math.trunc(limit))):2;
  for(let i=0;i<max;i++){
    if(await isAutonomyPaused()) break;
    const job=await db.$transaction(async tx=>{
      const queued=await tx.runtimeQueue.findFirst({where:{status:"queued",lockedAt:null},orderBy:[{createdAt:"asc"},{id:"asc"}],include:{team:true}});
      if(!queued) return null;
      const {assignment,unit}=queued.assignmentId?await assignmentScope(tx,queued.assignmentId):{assignment:null,unit:null};
      const {scope,reason}=checkQueueDispatch(queued.team,assignment,unit);
      const where={id:queued.id,status:"queued",lockedAt:null,teamId:queued.teamId,assignmentId:queued.assignmentId};
      if(!scope||!assignment){
        const blocked=await tx.runtimeQueue.updateMany({where,data:{status:"blocked",error:reason??QUEUE_SCOPE_ERRORS.unknownDivision}});
        return {kind:blocked.count===1?"blocked":"lost"} as const;
      }
      const claim=await tx.runtimeQueue.updateMany({where,data:{status:"running",lockedAt:new Date(),startedAt:new Date(),attempts:{increment:1},error:null}});
      return claim.count===1?{kind:"claimed",id:queued.id,assignmentId:assignment.id,scope} as const:{kind:"lost"} as const;
    });
    if(!job)break;
    if(job.kind==="blocked"){result.blocked++;continue;}
    if(job.kind!=="claimed") continue;
    try{
      await execute(db,job.assignmentId,job.scope);
      await db.runtimeQueue.updateMany({where:{id:job.id,status:"running"},data:{status:"completed",completedAt:new Date(),lockedAt:null,error:null}});
      result.processed++;
    }catch{
      // Do not automatically replay an admitted draft that may have consumed an LLM call.
      await db.runtimeQueue.updateMany({where:{id:job.id,status:"running"},data:{status:"failed",lockedAt:null,error:QUEUE_SCOPE_ERRORS.failed}});
      result.failed++;
    }
  }
  return result;
}

export async function processQueue() {
  const { prisma } = await import("./db");
  const {executeDivisionQueueAssignment}=await import("../lib/divisions/execute-queued");
  return drainDivisionQueue(prisma,executeDivisionQueueAssignment,Number(process.env.RUNTIME_MAX_QUEUE_PER_TICK??"2"));
}

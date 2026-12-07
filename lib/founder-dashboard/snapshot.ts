import type { PrismaClient } from "@prisma/client";
import { DIVISIONS } from "@/lib/divisions/organization";
import { checkQueueDispatch, identifyQueueOwner, QUEUE_SCOPE_ERRORS } from "@/lib/divisions/queue-scope";
import { prisma } from "@/lib/db";
import type { FounderCounts, FounderQueueState, FounderSnapshot } from "./types";

export const emptyCounts = (): FounderCounts => ({queued:0,running:0,blocked:0,completed:0});

export async function founderSnapshot(db:PrismaClient=prisma, now=new Date()):Promise<FounderSnapshot> {
  const [stop,heartbeat,units,pending,pendingTotal,open,finished,total]=await Promise.all([
    db.systemConfig.findUnique({where:{key:"autonomy_paused"}}).catch(()=>null),
    db.runtimeState.findUnique({where:{key:"runtime:heartbeat"}}),
    db.businessUnit.findMany(),
    db.approval.findMany({where:{status:"pending"},orderBy:[{riskLevel:"asc"},{createdAt:"asc"}],take:40,include:{sourceTeam:{select:{name:true}}}}),
    db.approval.count({where:{status:"pending"}}),
    db.runtimeQueue.findMany({where:{status:{not:"completed"}},orderBy:{updatedAt:"desc"},take:200,include:{team:true}}),
    db.runtimeQueue.findMany({where:{status:"completed"},orderBy:{updatedAt:"desc"},take:50,include:{team:true}}),
    db.runtimeQueue.count(),
  ]);
  const safeReasons=new Set<string>(Object.values(QUEUE_SCOPE_ERRORS));
  const unitById=new Map(units.map(u=>[u.id,u]));
  const all=[...open,...finished];
  const ids=[...new Set(all.flatMap(q=>q.assignmentId?[q.assignmentId]:[]))];
  const assignments=ids.length?await db.assignment.findMany({where:{id:{in:ids}},select:{id:true,teamId:true,businessUnitId:true,status:true}}):[];
  const byId=new Map(assignments.map(a=>[a.id,a]));
  const counts=emptyCounts();
  const divisions=Object.entries(DIVISIONS).map(([slug,division])=>{
    const unit=units.find(u=>u.slug===slug);
    const status:FounderSnapshot["divisions"][number]["status"]=!unit?"unconfigured":
      unit.status==="active"&&unit.autonomyLevel!=="off"&&slug==="mio-solutions"?"active":
        unit.status==="inactive"?"inactive":"paused";
    return {slug,name:division.label,status,counts:emptyCounts()};
  });
  const bySlug=new Map(divisions.map(d=>[d.slug,d]));
  const items=all.map(item=>{
    const row=item.assignmentId?byId.get(item.assignmentId)??null:null;
    const unit=row?.businessUnitId?unitById.get(row.businessUnitId)??null:null;
    const owner=identifyQueueOwner(item.team,row,unit);
    const dispatch=item.status==="queued"?checkQueueDispatch(item.team,row,unit):null;
    const stale=item.status==="running"&&now.getTime()-(item.lockedAt??item.updatedAt).getTime()>=15*60_000;
    const blockedReason=(stale?QUEUE_SCOPE_ERRORS.interrupted:null)??dispatch?.reason??owner.reason;
    const state:FounderQueueState=item.status==="completed"?"completed":
      (item.status==="queued"||item.status==="running")&&!blockedReason?item.status:"blocked";
    const reason=state==="blocked"?blockedReason??
      (item.error&&safeReasons.has(item.error)?item.error:QUEUE_SCOPE_ERRORS.failed):null;
    const division=owner.scope?bySlug.get(owner.scope.division):null;
    counts[state]++;
    if(division) division.counts[state]++;
    return {
      id:item.id,title:item.title,state,priority:item.priority,division:division?.slug??null,divisionName:division?.name??null,
      team:item.team.name,createdAt:item.createdAt.toISOString(),updatedAt:item.updatedAt.toISOString(),
      assignmentId:owner.scope?item.assignmentId:null,reason,assignmentState:owner.scope?row?.status??null:null,
    };
  });
  const attention={blocked:0,running:1,queued:2,completed:3} as const;
  items.sort((a,b)=>attention[a.state]-attention[b.state]||b.updatedAt.localeCompare(a.updatedAt));

  const since=heartbeat?.value?now.getTime()-Date.parse(heartbeat.value):Infinity;
  const state=since>=0&&since<120_000?"online":since>=0&&since<600_000?"stale":"offline";
  return {
    generatedAt:now.toISOString(),stopState:stop?.value==="true"?"paused":stop?.value==="false"?"running":"unverified",
    runtime:{state,lastHeartbeat:heartbeat?.value&&Number.isFinite(since)?heartbeat.value:null},
    divisions,approvals:{total:pendingTotal,items:pending.map(a=>{
      const unit=a.businessUnitId?unitById.get(a.businessUnitId):null;
      return {id:a.id,title:a.title,priority:a.priority,riskLevel:a.riskLevel,division:unit?.name??null,team:a.sourceTeam?.name??null,createdAt:a.createdAt.toISOString()};
    })},queue:{counts,total,items},
  };
}

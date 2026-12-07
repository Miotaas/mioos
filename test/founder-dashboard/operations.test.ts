import { beforeEach,expect,it,vi } from "vitest";
import { prisma } from "@/lib/db";
import { seedRehearsalOrganization } from "@/lib/divisions/organization";
import { founderSnapshot } from "@/lib/founder-dashboard/snapshot";
import { drainDivisionQueue } from "@/runtime/runtime-queue";
import { executeDivisionQueueAssignment } from "@/lib/divisions/execute-queued";
import { setAutonomyPaused } from "@/lib/autonomy";
import { fakeHttp,fakeJson } from "../fakes/http";

beforeEach(async()=>{
  await prisma.runtimeQueue.deleteMany();
  await prisma.approval.deleteMany();
  await prisma.workforceOutput.deleteMany();
  await prisma.assignment.deleteMany();
  await prisma.workforceTeam.deleteMany();
  await prisma.businessUnit.deleteMany();
  await prisma.runtimeState.deleteMany();
  await prisma.systemConfig.deleteMany({where:{key:"founder_context"}});
  await setAutonomyPaused(false);
  await seedRehearsalOrganization(prisma);
});
async function createJob(title:string, teamSlug:string, unitSlug:string, queueTeam?:string){
  const [team,unit]=await Promise.all([
    prisma.workforceTeam.findUniqueOrThrow({where:{slug:teamSlug}}),
    prisma.businessUnit.findUniqueOrThrow({where:{slug:unitSlug}}),
  ]);
  const assignment=await prisma.assignment.create({data:{title,teamId:team.id,businessUnitId:unit.id}});
  const target=queueTeam?await prisma.workforceTeam.findUniqueOrThrow({where:{slug:queueTeam}}):team;
  const job=await prisma.runtimeQueue.create({data:{title,teamId:target.id,assignmentId:assignment.id}});
  return {assignment,job,team,unit};
}

it("blocks cross-owner, missing assignment and dormant work instead of dispatching it",async()=>{
  const ok=await createJob("Solutions", "mio-solutions-engineering","mio-solutions");
  const cross=await createJob("Wrong BU","mio-solutions-engineering","mio-media");
  await createJob("Wrong queue team","mio-solutions-engineering","mio-solutions","mio-media-production");
  await createJob("Dormant","mio-media-production","mio-media");
  await prisma.runtimeQueue.create({data:{title:"Legacy without owner",teamId:ok.team.id}});
  const execute=vi.fn().mockResolvedValue(undefined);
  expect(await drainDivisionQueue(prisma,execute,8)).toEqual({processed:1,failed:0,blocked:4});
  expect(execute).toHaveBeenCalledTimes(1);
  const [, id, scope]=execute.mock.calls[0];
  expect(id).toBe(ok.assignment.id);
  expect(scope).toEqual({division:"mio-solutions",unitId:ok.unit.id,teamId:ok.team.id});
  expect(await prisma.runtimeQueue.findUnique({where:{id:cross.job.id}})).toMatchObject({status:"blocked",attempts:0});
  expect(await prisma.runtimeQueue.count({where:{status:"blocked",attempts:0}})).toBe(4);
});

it("pauses without consuming queued work, then saves a scoped draft and holds it for founder review",async()=>{
  vi.stubEnv("AI_PROVIDER","claude");vi.stubEnv("ANTHROPIC_API_KEY",undefined);
  const item=await createJob("Prototype checklist","mio-solutions-engineering","mio-solutions");
  await setAutonomyPaused(true);
  expect(await drainDivisionQueue(prisma,executeDivisionQueueAssignment)).toEqual({processed:0,failed:0,blocked:0});
  expect(await prisma.runtimeQueue.findUnique({where:{id:item.job.id}})).toMatchObject({status:"queued",attempts:0});
  await setAutonomyPaused(false);
  expect(await drainDivisionQueue(prisma,executeDivisionQueueAssignment)).toEqual({processed:1,failed:0,blocked:0});
  expect(await prisma.assignment.findUnique({where:{id:item.assignment.id}})).toMatchObject({status:"review"});
  expect(await prisma.workforceOutput.findFirst()).toMatchObject({status:"in_review",businessUnitId:item.unit.id,ownerTeamId:item.team.id});
  expect(await prisma.approval.findFirst()).toMatchObject({status:"pending",businessUnitId:item.unit.id,sourceTeamId:item.team.id});
  expect(await prisma.teamHandoff.count()).toBe(0);
});

it("reports live queue facts, decisions, stop and stale worker without exposing raw errors",async()=>{
  const ok=await createJob("Ready", "mio-solutions-engineering","mio-solutions");
  const bad=await createJob("Needs correction","mio-solutions-engineering","mio-media");
  await prisma.runtimeQueue.update({where:{id:bad.job.id},data:{status:"failed",error:"a-sensitive-provider-error"}});
  await prisma.approval.create({data:{title:"Needs founder",status:"pending",businessUnitId:ok.unit.id,sourceTeamId:ok.team.id}});
  const now=new Date("2026-12-07T08:00:00Z");
  await prisma.runtimeState.create({data:{key:"runtime:heartbeat",value:"2026-12-07T07:56:00Z"}});
  await setAutonomyPaused(true);
  const s=await founderSnapshot(prisma,now);
  expect(s.stopState).toBe("paused");
  expect(s.runtime.state).toBe("stale");
  expect(s.queue.counts).toEqual({queued:1,running:0,blocked:1,completed:0});
  expect(s.queue.items[0]).toMatchObject({id:bad.job.id,division:null,assignmentId:null,state:"blocked"});
  expect(JSON.stringify(s)).not.toContain("a-sensitive-provider-error");
  expect(s.approvals).toMatchObject({total:1,items:[{title:"Needs founder",division:"Mio Solutions",team:"Solutions & Engineering"}]});
  expect(s.divisions.find(d=>d.slug==="mio-media")?.status).toBe("paused");
});


it("does not inject company-wide context into an admitted division draft",async()=>{
  vi.stubEnv("AI_PROVIDER","claude");vi.stubEnv("ANTHROPIC_API_KEY","fixture-not-a-provider-key");
  const marker="GLOBAL_OTHER_DIVISION_ONLY";
  await prisma.systemConfig.create({data:{key:"founder_context",value:JSON.stringify({companyName:marker,mission:marker,ventures:[],priorities:[]})}});
  await createJob("Solutions scoped assignment","mio-solutions-engineering","mio-solutions");
  const calls=fakeHttp([["POST","https://api.anthropic.com/v1/messages",()=>fakeJson({content:[{type:"text",text:"A review-only fixture draft."}]})]]);
  expect(await drainDivisionQueue(prisma,executeDivisionQueueAssignment)).toMatchObject({processed:1,failed:0});
  expect(calls).toHaveLength(1);
  expect(calls[0].body).toContain("Solutions scoped assignment");
  expect(calls[0].body).not.toContain(marker);
});

it("shows stale running work as blocked without mutating its claim",async()=>{
  const item=await createJob("Interrupted work","mio-solutions-engineering","mio-solutions");
  await prisma.runtimeQueue.update({where:{id:item.job.id},data:{status:"running",lockedAt:new Date("2026-12-07T07:40:00Z")}});
  const s=await founderSnapshot(prisma,new Date("2026-12-07T08:00:00Z"));
  expect(s.queue.items[0]).toMatchObject({id:item.job.id,state:"blocked",division:"mio-solutions"});
  expect(await prisma.runtimeQueue.findUnique({where:{id:item.job.id}})).toMatchObject({status:"running"});
});

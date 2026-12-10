import {expect,it,vi} from "vitest";
import {prisma} from "@/lib/db";
import {emptyNotes,type DiscoveryCase} from "@/lib/divisions/solutions-discovery";
import {casePrefix,tickSolutionsResearch} from "@/lib/divisions/solutions-research";

it("queues only confirmed revisions, claims once and rejects stale output",async()=>{
  vi.stubEnv("MIOOS_PILOT","true");vi.stubEnv("MIOOS_PILOT_AUTORESEARCH","true");vi.stubEnv("MIOOS_PILOT_LOCAL_MODEL","local-test");
  const {POST}=await import("@/app/api/pilot/solutions-workbench/route");
  const notes={...emptyNotes,label:"Test",source:"Fictief gesprek",problem:"Trage triage",impact:"Meer terugbelverzoeken",evidence:"Zes van twintig te laat",success:"19 van de 20 op tijd"};
  const save=(data:unknown)=>POST(new Request("http://127.0.0.1/api/pilot/solutions-workbench",{method:"POST",
    headers:{"sec-fetch-site":"same-origin","X-MioOS-Pilot-Action":"solutions-workbench","content-type":"application/json"},body:JSON.stringify(data)}));
  const pending=(await (await save({action:"save",notes,confirmed:false})).json()).case as DiscoveryCase;
  expect(pending.researchJob).toBeNull();
  const item=(await (await save({action:"save",id:pending.id,revision:pending.revision,notes,confirmed:true})).json()).case as DiscoveryCase;
  expect(item.researchJob).toMatchObject({revision:item.revision,status:"queued"});
  const proposal={finishedAt:new Date().toISOString(),stages:[]};
  const generate=vi.fn(async()=>proposal);
  await Promise.all([tickSolutionsResearch(prisma,generate),tickSolutionsResearch(prisma,generate)]);
  expect(generate).toHaveBeenCalledTimes(1);
  const read=async()=>JSON.parse((await prisma.systemConfig.findUniqueOrThrow({where:{key:casePrefix+item.id}})).value) as DiscoveryCase;
  expect((await read()).proposal).toEqual(proposal);
  const fresh=(await (await save({action:"save",id:item.id,revision:item.revision,notes:{...notes,success:"Alle aanvragen op tijd"},confirmed:true})).json()).case;
  await tickSolutionsResearch(prisma,async()=>{
    await save({action:"save",id:item.id,revision:fresh.revision,notes:{...notes,questions:"Nieuwe open vraag"},confirmed:false});
    return proposal;
  });
  expect((await read()).proposal).toBeNull();
  const current=await read();
  await save({action:"save",id:item.id,revision:current.revision,notes,confirmed:true});
  await tickSolutionsResearch(prisma,async()=>{throw new Error();});
  expect((await read()).researchJob?.status).toBe("blocked");
  expect(await tickSolutionsResearch(prisma,generate)).toBe(false);
});

it("processes queued work beyond a page of old inactive cases",async()=>{
  const notes={...emptyNotes,label:"Test",source:"Fictief gesprek",problem:"Trage triage",impact:"Meer terugbelverzoeken",evidence:"Zes van twintig te laat",success:"19 van de 20 op tijd"};
  const time=new Date().toISOString();
  const inactive=Array.from({length:51},(_,i)=>({id:"a-"+String(i).padStart(3,"0"),revision:1,notes,confirmed:false,updatedAt:time,proposal:null}));
  const queued={id:"z-queued",revision:1,notes,confirmed:true,updatedAt:time,proposal:null,researchJob:{revision:1,status:"queued",changedAt:time}};
  await prisma.systemConfig.createMany({data:[...inactive,queued].map(item=>({key:casePrefix+item.id,value:JSON.stringify(item)}))});
  const generate=vi.fn(async()=>({finishedAt:time,stages:[]}));
  expect(await tickSolutionsResearch(prisma,generate)).toBe(true);
  expect(generate).toHaveBeenCalledTimes(1);
  expect(generate.mock.calls).toHaveLength(1);
  expect(JSON.parse((await prisma.systemConfig.findUniqueOrThrow({where:{key:casePrefix+queued.id}})).value).proposal).not.toBeNull();
});

it("waits a minute through a local outage and gives the same revision one durable retry",async()=>{
  const {researchLocally,TemporaryLocalModelError,solutionsRetryDelay}=await import("@/lib/divisions/solutions-research");
  const now=new Date();
  const item:DiscoveryCase={id:"temporary-model-outage",revision:4,confirmed:true,updatedAt:now.toISOString(),proposal:null,
    notes:{...emptyNotes,label:"Test",source:"Fictief gesprek",problem:"Trage triage",impact:"Meer terugbelverzoeken",evidence:"Zes van twintig te laat",success:"19 van de 20 op tijd"},
    researchJob:{revision:4,status:"queued",changedAt:now.toISOString()}};
  const key=casePrefix+item.id;
  await prisma.systemConfig.create({data:{key,value:JSON.stringify(item)}});
  const read=async()=>JSON.parse((await prisma.systemConfig.findUniqueOrThrow({where:{key}})).value) as DiscoveryCase;
  const provider=vi.fn(async()=>new Response("",{status:503}));
  vi.stubGlobal("fetch",provider);
  await expect(researchLocally(item,"test")).rejects.toBeInstanceOf(TemporaryLocalModelError);
  provider.mockClear();
  const generate=(value:DiscoveryCase)=>researchLocally(value,"test");
  expect(await tickSolutionsResearch(prisma,generate,now)).toBe(true);
  const queued=(await read()).researchJob!;
  expect(queued).toMatchObject({revision:4,status:"queued"});
  const retry=Date.parse(queued.retryAt!);
  expect(retry-Date.parse(queued.changedAt)).toBe(solutionsRetryDelay);
  expect(await tickSolutionsResearch(prisma,generate,new Date(retry-1))).toBe(false);
  expect(provider).toHaveBeenCalledTimes(1);
  // A fresh worker tick reads the retry deadline from SQLite; concurrent ticks still claim once.
  await Promise.all([tickSolutionsResearch(prisma,generate,new Date(retry)),tickSolutionsResearch(prisma,generate,new Date(retry))]);
  expect(provider).toHaveBeenCalledTimes(2);
  expect((await read()).researchJob).toMatchObject({revision:4,status:"blocked"});
  expect(await tickSolutionsResearch(prisma,generate,new Date(retry+solutionsRetryDelay))).toBe(false);
  expect(provider).toHaveBeenCalledTimes(2);
});

it("continues an interrupted case automatically when the local model recovers",async()=>{
  const {TemporaryLocalModelError}=await import("@/lib/divisions/solutions-research");
  const now=new Date();
  const item:DiscoveryCase={id:"recovered-model-outage",revision:2,confirmed:true,updatedAt:now.toISOString(),proposal:null,
    notes:{...emptyNotes,label:"Test",source:"Fictief gesprek",problem:"Trage triage",impact:"Meer terugbelverzoeken",evidence:"Zes van twintig te laat",success:"19 van de 20 op tijd"},
    researchJob:{revision:2,status:"queued",changedAt:now.toISOString()}};
  const key=casePrefix+item.id;
  await prisma.systemConfig.create({data:{key,value:JSON.stringify(item)}});
  const read=async()=>JSON.parse((await prisma.systemConfig.findUniqueOrThrow({where:{key}})).value) as DiscoveryCase;
  await tickSolutionsResearch(prisma,async()=>{throw new TemporaryLocalModelError("test outage");});
  const {researchJob}=await read();
  const proposal={finishedAt:researchJob!.retryAt!,stages:[],acceptancePlan:{criterion:item.notes.success,draftMethod:"Test met twintig fictieve cases."}};
  const recovered=vi.fn(async()=>proposal);
  expect(await tickSolutionsResearch(prisma,recovered,new Date(researchJob!.retryAt!))).toBe(true);
  expect(await read()).toMatchObject({revision:2,notes:item.notes,researchJob:null,proposal});
  expect(await tickSolutionsResearch(prisma,recovered,new Date(researchJob!.retryAt!))).toBe(false);
  expect(recovered).toHaveBeenCalledTimes(1);
});

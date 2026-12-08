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

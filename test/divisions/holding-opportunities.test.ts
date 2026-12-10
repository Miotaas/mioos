import {expect,it,vi} from "vitest";
import {prisma} from "@/lib/db";
import {emptyNotes,type DiscoveryCase} from "@/lib/divisions/solutions-discovery";
import {currentPilotReview,founderOrder,labOpportunity,marketOpportunity,pilotReviewTarget,solutionsOpportunity} from "@/lib/divisions/holding-opportunities";
import {labPrefix,type LabJob} from "@/lib/divisions/division-lab";
import {casePrefix} from "@/lib/divisions/solutions-research";

const updatedAt="2026-12-08T07:00:00Z";
const notes={...emptyNotes,label:"Testcase",source:"Proefgesprek",evidence:"Waarneming die in de case is vastgelegd.",success:"Doel vastgelegd"};
const confirmed:DiscoveryCase={id:"test-case",revision:1,updatedAt,notes,confirmed:true,proposal:null};
const ready:DiscoveryCase={...confirmed,proposal:{finishedAt:updatedAt,stages:[{title:"Engineering",fields:{Oplossing:"Ontwerp, geen bouwbewijs"}}],
  acceptancePlan:{criterion:notes.success,draftMethod:"Testmethode"}},estimate:{priceCents:150_000,costCents:100_000,contributionCents:50000,ratePercent:33.3,updatedAt}};
const media:LabJob={id:"media-test",division:"mio-media",source:"Publiekssignaal",signal:"Een signaal voor onderzoek.",status:"ready",changedAt:updatedAt,mandateVersion:1,result:{Contentproef:"Een concept."}};

it("separates evidence, proposal and unconfirmed price, and prioritizes actual founder decisions",()=>{
  const plan=solutionsOpportunity(ready);
  expect(plan.needsFounder).toBe(true);
  expect(plan.source.observation).toBe(notes.evidence);
  expect(plan.proposedApproach).toBe("Ontwerp, geen bouwbewijs");
  expect(plan.indicativePriceCents).toBe(150_000);
  expect(plan.receivedPaymentCents).toBeNull();
  const changed=solutionsOpportunity({...ready,revision:2,notes:{...notes,success:"Ander doel"}});
  expect(changed.needsFounder).toBe(false);
  expect(changed.key).not.toBe(plan.key);
  const items=founderOrder([labOpportunity(media),labOpportunity({...media,status:"blocked"}),plan]);
  expect(items.map(i=>i.phase)).toEqual(["founder_decision","blocked","plan_ready"]);
});
it("reads only valid dossier references from the private pilot",async()=>{
  vi.stubEnv("MIOOS_PILOT","true");
  await prisma.systemConfig.createMany({data:[
    {key:casePrefix+ready.id,value:JSON.stringify(ready)},
    {key:labPrefix(media.division)+media.id,value:JSON.stringify(media)},
    {key:labPrefix("mio-capital")+media.id,value:JSON.stringify(media)},
  ]});
  const {GET}=await import("@/app/api/pilot/opportunities/route");
  const response=await GET();
  expect(response.status).toBe(200);
  const data=await response.json();
  expect(data.decisions).toBe(1);
  expect(data.items.map((item:{division:string})=>item.division)).toEqual(["mio-solutions","mio-media"]);
});

it("opens only the exact current Solutions decision and never a public signal or lab plan",()=>{
  const plan=solutionsOpportunity(ready);
  const target=pilotReviewTarget(plan);
  expect(target).toEqual({id:ready.id,revision:1});
  expect(pilotReviewTarget(solutionsOpportunity(confirmed))).toBeNull();
  expect(pilotReviewTarget(labOpportunity(media))).toBeNull();
  expect(pilotReviewTarget(marketOpportunity({id:"123456-2026",title:"Openbare vraag",published:updatedAt}))).toBeNull();
  expect(currentPilotReview([ready],target!)).toEqual(ready);
  expect(currentPilotReview([{...ready,revision:2}],target!)).toBeNull();
  expect(currentPilotReview([confirmed],target!)).toBeNull();
});

it("reads the exact decision beyond the recent-case list and refuses a superseded revision",async()=>{
  vi.stubEnv("MIOOS_PILOT","true");
  const id="ffffffff-0000-0000-0000-000000000001";
  const item={...ready,id};
  const key=casePrefix+id;
  await prisma.systemConfig.createMany({data:[
    {key,value:JSON.stringify(item),updatedAt:new Date("2026-12-01")},
    ...Array.from({length:101},(_,index)=>{
      const draft={...confirmed,id:"case-draft-"+String(index).padStart(3,"0"),confirmed:false};
      return {key:casePrefix+draft.id,value:JSON.stringify(draft),updatedAt:new Date("2026-12-08")};
    }),
  ]});
  const {GET}=await import("@/app/api/pilot/solutions-workbench/route");
  const {GET:opportunities}=await import("@/app/api/pilot/opportunities/route");
  const inbox=await (await opportunities()).json();
  expect(inbox.items.filter((entry:{reference:string})=>entry.reference===id)).toHaveLength(1);
  expect(inbox.items.find((entry:{reference:string})=>entry.reference===id)).toMatchObject({needsFounder:true,revision:1});
  const list=await (await GET()).json();
  expect(list.cases).toHaveLength(50);
  expect(list.cases.some((entry:DiscoveryCase)=>entry.id===id)).toBe(false);
  const review=(revision:string)=>GET(new Request("http://localhost/api/pilot/solutions-workbench?reviewId="+id+"&revision="+revision));
  const result=await review("1");
  expect(result.status).toBe(200);
  expect(await result.json()).toMatchObject({case:{id,revision:1,notes:{label:ready.notes.label}}});
  expect((await review("01")).status).toBe(400);
  await prisma.systemConfig.update({where:{key},data:{value:JSON.stringify({...confirmed,id,revision:2})}});
  expect((await review("1")).status).toBe(409);
  expect((await review("2")).status).toBe(409);
});

it("keeps a bounded older-review list and reports the total separately",async()=>{
  vi.stubEnv("MIOOS_PILOT","true");
  await prisma.systemConfig.deleteMany({where:{key:{startsWith:casePrefix}}});
  const entries=Array.from({length:55},(_,index)=>{
    const id="older-"+String(index).padStart(3,"0");
    const updatedAt=new Date(Date.UTC(2026,10,1+index)).toISOString();
    return {key:casePrefix+id,value:JSON.stringify({...ready,id,updatedAt}),updatedAt};
  });
  const drafts=Array.from({length:51},(_,index)=>{
    const id="fresh-"+index;
    return {key:casePrefix+id,value:JSON.stringify({...confirmed,id,confirmed:false}),updatedAt:new Date("2026-12-30")};
  });
  await prisma.systemConfig.createMany({data:[...entries,...drafts]});
  const {GET}=await import("@/app/api/pilot/opportunities/route");
  const response=await GET();
  expect(response.status).toBe(200);
  const data=await response.json();
  expect(data.decisions).toBe(55);
  const shown=data.items.filter((item:{needsFounder:boolean})=>item.needsFounder);
  expect(shown).toHaveLength(50);
  expect(shown.some((item:{reference:string})=>item.reference==="older-000")).toBe(true);
  expect(shown.some((item:{reference:string})=>item.reference==="older-054")).toBe(false);
});

it("counts older blocked Solutions work separately, links the current case, and keeps lab outcomes independent",async()=>{
  vi.stubEnv("MIOOS_PILOT","true");
  await prisma.systemConfig.deleteMany({where:{key:{startsWith:casePrefix}}});
  const id="ffffffff-0000-0000-0000-000000000003";
  const key=casePrefix+id;
  const blocked:DiscoveryCase={...confirmed,id,researchJob:{revision:1,status:"blocked",changedAt:"2026-12-01T10:00:00.000Z"}};
  const mediaBlocked={...media,id:"blocked-media",status:"blocked",qualityIssue:"Geen meetbaar doel gevonden."};
  const commerceReady={...media,id:"commerce-ready",division:"mio-commerce"};
  const newer=Array.from({length:51},(_,index)=>{
    const draft={...confirmed,id:"blocker-test-draft-"+index,confirmed:false};
    return {key:casePrefix+draft.id,value:JSON.stringify(draft),updatedAt:new Date("2026-12-09")};
  });
  const queued={...blocked,id:"auto-retry-waits",researchJob:{...blocked.researchJob!,status:"queued",retryAt:updatedAt}};
  await prisma.systemConfig.createMany({data:[
    {key,value:JSON.stringify(blocked),updatedAt:new Date("2026-12-01")},
    {key:casePrefix+queued.id,value:JSON.stringify(queued)},
    {key:labPrefix(media.division)+mediaBlocked.id,value:JSON.stringify(mediaBlocked)},
    {key:labPrefix("mio-commerce")+commerceReady.id,value:JSON.stringify(commerceReady)},
    ...newer,
  ]});
  const {GET}=await import("@/app/api/pilot/opportunities/route");
  const {GET:workbench}=await import("@/app/api/pilot/solutions-workbench/route");
  const {oldestFirst,pilotBlockerTarget}=await import("@/lib/divisions/holding-opportunities");
  const data=await (await GET()).json();
  expect(data.blocked).toBe(2);
  expect(data.decisions).toBe(0);
  const old=data.items.find((item:{reference:string})=>item.reference===id);
  expect(pilotBlockerTarget(old)).toEqual({id,revision:1,kind:"blocker"});
  const blockers=data.items.filter((item:{phase:string})=>item.phase==="blocked").sort(oldestFirst);
  expect(blockers.map((item:{reference:string})=>item.reference)).toEqual([id,mediaBlocked.id]);
  expect(blockers[1].next).toBe("Geen meetbaar doel gevonden.");
  expect(data.items.find((item:{reference:string})=>item.reference===commerceReady.id).phase).toBe("plan_ready");
  const url="http://localhost/api/pilot/solutions-workbench?";
  expect((await workbench(new Request(url+"reviewId="+id+"&revision=1"))).status).toBe(409);
  expect((await workbench(new Request(url+"blockerId="+id+"&reviewId="+id+"&revision=1"))).status).toBe(400);
  const open=()=>workbench(new Request(url+"blockerId="+id+"&revision=1"));
  expect(await (await open()).json()).toMatchObject({case:{id,revision:1,researchJob:{status:"blocked"}}});
  await prisma.systemConfig.update({where:{key},data:{value:JSON.stringify({...confirmed,id,revision:2})}});
  expect((await open()).status).toBe(409);
  expect((await (await GET()).json()).blocked).toBe(1);
});

import {expect,it,vi} from "vitest";
import {prisma} from "@/lib/db";
import type {DiscoveryCase} from "@/lib/divisions/solutions-discovery";
import {researchLocally,tickSolutionsResearch} from "@/lib/divisions/solutions-research";

const endpoint="http://localhost/api/pilot/";
const goal="Minstens 19 van de 20 aanvragen binnen één werkdag beoordeeld.";
const answers=[
  {"Klantvraag":"Binnen één werkdag beoordelen.","Bevestigde signalen":"Vier van twintig aanvragen bleven een dag liggen.","Open vragen":"Wie bewaakt de gedeelde wachtrij?"},
  {"Route A":"Voer vaste controlemomenten voor een gedeelde werkbak in.","Route B":"Gebruik een lokale export met automatische waarschuwing voor overschrijding.","Afweging":"Een vaste routine is snel te toetsen. Een export vraagt betrouwbare tijdstempels."},
  {"Oplossing":"Een controle op doorlooptijden.","Werkwijze":"Vergelijk per aanvraag de gemeten doorlooptijd met de grens.","Afhankelijkheden":"Fictieve aanvragen met bekende tijdstempels en resultaten."},
  {"Acceptatietests":"Vergelijk 19 en 18 tijdige beoordelingen uit twee sets van twintig cases.","Risico’s":"Werkdagen en invoerregels moeten expliciet worden afgesproken."},
  {"Advies":"Voer eerst een lokale vergelijking met fictieve aanvragen uit.","Jouw beslissing":"Beoordeel meetmethode en afbakening."},
];

it("rehearses the automatic customer loop through a model outage, decision, test handoff and revision",async()=>{
  vi.stubEnv("MIOOS_PILOT","true");vi.stubEnv("MIOOS_PILOT_AUTORESEARCH","true");vi.stubEnv("MIOOS_PILOT_LOCAL_MODEL","release-fixture");
  const {POST:scout}=await import("@/app/api/pilot/solutions-scout/route");
  const {POST:workbench,GET:read}=await import("@/app/api/pilot/solutions-workbench/route");
  const {GET:inbox}=await import("@/app/api/pilot/opportunities/route");
  const request=(name:string,body:unknown)=>new Request(endpoint+name,{method:"POST",
    headers:{"sec-fetch-site":"same-origin","X-MioOS-Pilot-Action":name,"content-type":"application/json"},body:JSON.stringify(body)});
  const send=(body:unknown)=>workbench(request("solutions-workbench",body));
  const snapshot=async()=>await (await inbox()).json();
  const customer=async(id:string)=>(await (await read(new Request(endpoint+"solutions-workbench?caseId="+id))).json()).case as DiscoveryCase;
  const capture=await scout(request("solutions-scout",{action:"save",company:"Fictieve Werkplaats",sourceUrl:"https://example.org/aanvragen",
    observation:"De openbare bron vermeldt een aanvraagformulier."}));
  expect(capture.status).toBe(201);
  const handedOff=await scout(request("solutions-scout",{action:"handoff",domain:"example.org",conversationHappened:true,
    conversation:"Interne oefening met gesimuleerde klantinvoer.",problem:"Aanvragen blijven te lang onbeoordeeld.",
    example:"Vier van twintig aanvragen bleven een dag liggen.",impact:"Handmatige opvolging is nodig.",success:goal}));
  expect(handedOff.status).toBe(201);
  const {caseId:id}=(await handedOff.json()).item.handoff;
  const draft=await customer(id);
  expect(draft.confirmed).toBe(false);
  expect(draft.researchJob).toBeNull();
  const modelCall=vi.fn(async(target:RequestInfo|URL,init?:RequestInit)=>{
    expect(target).toBe("http://127.0.0.1:11434/api/chat");
    const payload=JSON.parse(String(init?.body));
    expect(payload.model).toBe("release-fixture");
    expect(payload.tools).toBeUndefined();
    expect(payload.messages[1].content).toContain(goal);
    expect(payload.messages[1].content).not.toContain("Fictieve Werkplaats");
    if(modelCall.mock.calls.length===1)return new Response("",{status:503});
    const answer=answers[modelCall.mock.calls.length-2];
    expect(payload.format.required).toEqual(Object.keys(answer));
    return Response.json({message:{content:JSON.stringify(answer)}});
  });
  vi.stubGlobal("fetch",modelCall);
  const tick=(now?:Date)=>tickSolutionsResearch(prisma,item=>researchLocally(item,"release-fixture"),now);
  expect(await tick()).toBe(false);
  expect(modelCall).not.toHaveBeenCalled();
  expect((await send({action:"save",id,revision:draft.revision,notes:draft.notes,confirmed:true})).status).toBe(422);
  const confirmed=await send({action:"save",id,revision:draft.revision,notes:{...draft.notes,questions:""},confirmed:true});
  const item:DiscoveryCase=(await confirmed.json()).case;
  expect(item.researchJob?.status).toBe("queued");
  expect(await tick()).toBe(true);
  const delayed=(await customer(id)).researchJob;
  expect(delayed).toMatchObject({status:"queued",revision:item.revision});
  expect(await snapshot()).toMatchObject({blocked:0,decisions:0});
  expect(await tick(new Date(Date.parse(delayed!.retryAt!)-1))).toBe(false);
  const due=new Date(delayed!.retryAt!);
  await Promise.all([tick(due),tick(due)]);
  expect(modelCall).toHaveBeenCalledTimes(6);
  expect((await customer(id)).proposal?.acceptancePlan?.criterion).toBe(goal);
  expect(await snapshot()).toMatchObject({blocked:0,decisions:1});
  const reviewUrl=endpoint+"solutions-workbench?"+new URLSearchParams({reviewId:id,revision:String(item.revision)});
  expect((await read(new Request(reviewUrl))).status).toBe(200);

  const same={id,revision:item.revision};
  const approve={...same,action:"approve-build",scope:"Alleen één controle met fictieve aanvragen; geen live systeem.",
    approved:true,testPlanReviewed:true,testMethod:"Meet twintig aanvragen en tel de beoordelingen binnen één werkdag.",
    testEvidence:"Bewaar de gemeten tijd en uitkomst naast de casecode."};
  const approvals=await Promise.all([send(approve),send(approve)]);
  expect(approvals.map(result=>result.status).sort()).toEqual([200,201]);
  const attempt=await send({...same,action:"submit-build",artifactRef:"interne-proef-versie-01"});
  expect(attempt.status).toBe(201);
  const attemptId=(await attempt.json()).case.deliveryAttempts[0].id;
  expect((await send({...same,action:"record-test",attemptId,outcome:"pass",testPerformed:true,
    observation:"19 van de 20 fictieve aanvragen op tijd beoordeeld.",evidenceRef:"interne-proef-bewijs-01"})).status).toBe(201);
  const reported=await snapshot();
  expect(reported.items.find((row:{reference:string})=>row.reference===id)).toMatchObject({phase:"test_reported",receivedPaymentCents:null});
  const revised=await send({...same,action:"save",notes:{...item.notes,questions:"Succescriterium opnieuw afstemmen."},confirmed:false});
  expect(revised.status).toBe(200);
  expect((await read(new Request(reviewUrl))).status).toBe(409);
  expect((await send(approve)).status).toBe(409);
  expect(await prisma.runtimeQueue.count()).toBe(0);
  expect(await prisma.emailDraft.count()).toBe(0);
});

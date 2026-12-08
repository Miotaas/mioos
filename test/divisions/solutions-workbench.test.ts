import {describe,expect,it,vi} from "vitest";
import {reviewAcceptance,type DiscoveryCase} from "@/lib/divisions/solutions-discovery";
import {planSolutions} from "@/lib/divisions/solutions-workbench";

const story="De fictieve reparatiewinkel ontdekt pas bij afhalen dat onderdelen ontbreken.";
const responses=[
  {"Klantvraag":"Onverwachte ontbrekende onderdelen","Bevestigde signalen":"Ontdekking bij het afhalen","Open vragen":"Wie reserveert onderdelen?"},
  {"Route A":"Voer een handmatige voorraadtelling in.","Route B":"Automatiseer de onderdelencheck met een export.","Afweging":"Een export kan vaak sneller; controleer eerst of de voorraad klopt."},
  {"Oplossing":"Voorraadcheck","Werkwijze":"Controleer onderdelen bij aanmelding","Afhankelijkheden":"Toegang tot artikellijst"},
  {"Acceptatietests":"Simuleer een ontbrekend onderdeel","Risico’s":"Voorraad kan verouderd zijn"},
  {"Advies":"Start met een fictieve export","Jouw beslissing":"Goedkeuren van een afgebakende proef"},
];
describe("Solutions workbench",()=>{
  it("passes structured results to the next role and completes founder review",async()=>{
    let n=0;
    const model=vi.fn(async(_system:string,_prompt:string)=>JSON.stringify(responses[n++]));
    const result=await planSolutions(story,model);
    expect(result.map(x=>x.title)).toEqual(["Sales & Discovery","Oplossingsverkenning","Engineering","Delivery","Head of Solutions"]);
    expect(JSON.parse(model.mock.calls[3][1]).overdrachten[2].fields.Oplossing).toBe("Voorraadcheck");
    expect(result[4].fields["Jouw beslissing"]).toContain("proef");
    expect(model.mock.calls[0][0]).toContain("Vaste divisieopdracht (v1)");
    expect(model.mock.calls[1][0]).not.toContain("short- en long-form");
  });
  it("does not run subsequent stages when a handoff is broken",async()=>{
    const model=vi.fn(async()=>JSON.stringify({...responses[0],unexpected:"bad"}));
    await expect(planSolutions(story,model)).rejects.toThrow("Invalid model handoff");
    expect(model).toHaveBeenCalledTimes(1);
  });
  it("does not accept an Engineering handoff with two identical routes",async()=>{
    const model=vi.fn().mockResolvedValueOnce(JSON.stringify(responses[0]))
      .mockResolvedValueOnce(JSON.stringify({...responses[1],"Route B":"VOER EEN HANDMATIGE VOORRAADTELLING IN."}));
    await expect(planSolutions(story,model)).rejects.toThrow("Two distinct solution routes");
    expect(model).toHaveBeenCalledTimes(2);
  });
  it("does not invoke a model for malformed stories",async()=>{
    const model=vi.fn();
    await expect(planSolutions("kort",model)).rejects.toThrow("Invalid story");
    expect(model).not.toHaveBeenCalled();
  });
});

describe("customer-led pilot API",()=>{
  it("blocks design until customer confirmation, isolates cases and invalidates stale proposals",async()=>{
    vi.stubEnv("MIOOS_PILOT","true");
    vi.stubEnv("MIOOS_PILOT_LOCAL_MODEL","test-model");
    const {GET,POST}=await import("@/app/api/pilot/solutions-workbench/route");
    let i=0;
    const fetcher=vi.fn(async(url:RequestInfo|URL,init?:RequestInit)=>{
      expect(url).toBe("http://127.0.0.1:11434/api/chat");
      const body=JSON.parse(String(init?.body));
      expect(body.model).toBe("test-model");
      expect(body.tools).toBeUndefined();
      expect(body.format.type).toBe("object");
      expect(body.format.additionalProperties).toBe(false);
      if(i<responses.length)expect(body.format.required).toEqual(Object.keys(responses[i]));
      expect(body.messages[1].content).toContain("Minder dan één gemiste reservering");
      expect(body.messages[1].content).not.toContain("Interne casecode-A");
      return i<5?Response.json({message:{content:JSON.stringify(responses[i++])}}):new Response("",{status:503});
    });
    vi.stubGlobal("fetch",fetcher);
    const send=(input:unknown)=>POST(new Request("http://localhost/api/pilot/solutions-workbench",{
      method:"POST",headers:{"sec-fetch-site":"same-origin","X-MioOS-Pilot-Action":"solutions-workbench","content-type":"application/json"},
      body:JSON.stringify(input),
    }));
    const notes={label:"Interne casecode-A",source:"Gesprek, 7 december",problem:story,evidence:"Onderdeel bleek afwezig op vrijdag.",
      impact:"Klant moest terugkomen.",success:"Minder dan één gemiste reservering door ontbrekende onderdelen.",questions:"Wie beheert de voorraad?"};
    const body=await (await send({action:"save",notes,confirmed:false})).json();
    const draft=body.case;
    expect((await send({action:"propose",id:draft.id,revision:draft.revision})).status).toBe(409);
    expect((await send({action:"save",id:draft.id,revision:draft.revision,notes,confirmed:true})).status).toBe(422);
    expect(fetcher).not.toHaveBeenCalled();
    const settled={...notes,questions:""};
    const verified=(await (await send({action:"save",id:draft.id,revision:draft.revision,notes:settled,confirmed:true})).json()).case;
    expect(verified.confirmed).toBe(true);
    expect((await send({action:"propose",id:draft.id,revision:draft.revision})).status).toBe(409);
    const release={action:"approve-build",id:verified.id,revision:verified.revision,scope:"Bouw één voorraadcheck met lokale testdata, zonder integraties.",approved:true,testPlanReviewed:true,
      testMethod:"Speel de hele proefreeks af. Tel de gemiste reserveringen door ontbrekende onderdelen en vergelijk met het klantdoel.",
      testEvidence:"Tabel met aanvragen, uitkomsten en reden per gemiste reservering."};
    expect((await send(release)).status).toBe(409);
    const quote={action:"estimate",id:verified.id,revision:verified.revision,priceCents:150000,costCents:100000};
    expect((await send(quote)).status).toBe(409);
    const proposal=await send({action:"propose",id:verified.id,revision:verified.revision});
    expect(proposal.status).toBe(201);
    const proposed=(await proposal.json()).case as DiscoveryCase;
    expect(proposed.proposal?.stages).toHaveLength(5);
    expect(proposed.proposal?.mandateVersion).toBe(1);
    expect(proposed.proposal?.acceptancePlan).toEqual({criterion:notes.success,draftMethod:responses[3].Acceptatietests});
    expect(reviewAcceptance({...proposed,notes:{...proposed.notes,success:"Gewijzigd doel."}},release.testMethod,release.testEvidence,"")).toBeNull();
    expect((await send({...quote,costCents:-1})).status).toBe(422);
    const estimateResponse=await send(quote);
    expect(estimateResponse.status).toBe(200);
    expect((await estimateResponse.json()).case.estimate).toMatchObject({contributionCents:50000,ratePercent:33.3});
    expect(fetcher).toHaveBeenCalledTimes(5);
    expect((await send({...release,approved:false})).status).toBe(400);
    expect((await send({...release,testPlanReviewed:false})).status).toBe(422);
    expect((await send({...release,testEvidence:""})).status).toBe(422);
    expect((await send({...release,scope:"kort"})).status).toBe(422);
    const approvals=await Promise.all([send(release),send(release)]);
    expect(approvals.map(item=>item.status).sort()).toEqual([200,201]);
    const [orderA,orderB]=await Promise.all(approvals.map(async item=>(await item.json()).case.order));
    expect(orderA).toEqual(orderB);
    expect(orderA).toMatchObject({caseId:verified.id,revision:verified.revision,owner:"Solutions · Engineering",
      status:"waiting_for_engineering",success:notes.success,acceptanceTests:release.testMethod,
      acceptanceReview:{criterion:notes.success,method:release.testMethod,evidence:release.testEvidence}});
    expect((await send({...release,scope:"Een tweede, gewijzigde afbakening."})).status).toBe(409);
    expect(fetcher).toHaveBeenCalledTimes(5);
    const {prisma}=await import("@/lib/db");
    expect(await prisma.runtimeQueue.count()).toBe(0);
    expect(await prisma.emailDraft.count()).toBe(0);
    const delivery={id:verified.id,revision:verified.revision};
    const sandbox={...delivery,action:"run-sandbox-prototype",spec:{maxMinutes:480,sampleSize:20,minOnTime:19},matchesCustomerGoal:true};
    expect((await send({...sandbox,matchesCustomerGoal:false})).status).toBe(422);
    const built=await send(sandbox);
    expect(built.status).toBe(201);
    const builtCase=(await built.json()).case;
    expect(builtCase.sandboxPrototype).toMatchObject({criterion:notes.success,evidence:{passed:true,expectedPassCount:19,expectedFailCount:18}});
    expect(builtCase.deliveryAttempts).toBeUndefined();
    expect((await send(sandbox)).status).toBe(200);
    expect((await send({...delivery,action:"submit-build",artifactRef:builtCase.sandboxPrototype.reference})).status).toBe(409);
    const result={...delivery,action:"record-test",outcome:"pass",testPerformed:true,
      observation:"Gemeten in de complete set met de voorgeschreven invoer.",evidenceRef:"testrapport-01"};
    expect((await send({...result,attemptId:"does-not-exist"})).status).toBe(409);
    const handoff1=await send({...delivery,action:"submit-build",artifactRef:"interne-build-01"});
    expect(handoff1.status).toBe(201);
    const attempt1=(await handoff1.json()).case.deliveryAttempts[0];
    expect((await send({...result,attemptId:attempt1.id,evidenceRef:""})).status).toBe(422);
    expect((await send({...result,attemptId:attempt1.id,outcome:"fail"})).status).toBe(201);
    const handoff2=await send({...delivery,action:"submit-build",artifactRef:"interne-build-02"});
    const attempt2=(await handoff2.json()).case.deliveryAttempts[1];
    expect((await send({...result,attemptId:attempt1.id})).status).toBe(409);
    const passed=await send({...result,attemptId:attempt2.id,evidenceRef:"testrapport-02"});
    expect(passed.status).toBe(201);
    expect((await passed.json()).case.deliveryAttempts.map((attempt:{result:{outcome:string}})=>attempt.result.outcome)).toEqual(["fail","pass"]);
    expect((await send({...delivery,action:"submit-build",artifactRef:"interne-build-03"})).status).toBe(409);
    const other=(await (await send({action:"save",notes:{...notes,label:"Case B"},confirmed:false})).json()).case;
    expect(other.id).not.toBe(draft.id);
    expect(other.proposal).toBeNull();
    const edited=(await (await send({action:"save",id:verified.id,revision:verified.revision,notes:{...settled,success:"Ander doel."},confirmed:false})).json()).case;
    expect(edited.proposal).toBeNull();
    expect(edited.order).toBeNull();
    expect(edited.estimate).toBeNull();
    expect(edited.deliveryAttempts).toBeUndefined();
    expect(edited.sandboxPrototype).toBeUndefined();
    expect((await send(quote)).status).toBe(409);
    expect((await send(release)).status).toBe(409);
    expect((await send({action:"propose",id:edited.id,revision:edited.revision})).status).toBe(409);
    expect((await (await GET()).json()).cases).toHaveLength(2);
  });
});

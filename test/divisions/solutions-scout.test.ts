import {describe,expect,it} from "vitest";
import {discussionBrief,firstCase,readScoutSignal,type Scout} from "../../lib/divisions/solutions-scout";
import {readyForReview} from "../../lib/divisions/solutions-discovery";

const raw={company:"Fictief Bedrijf",sourceUrl:"https://www.example.org/aanvragen?token=private#anchor",
  observation:"De website toont een openbaar aanvraagformulier."};
const now="2026-12-08T08:13:00Z";
const scout:Scout={id:"prospect-id",signal:readScoutSignal(raw)!,createdAt:now,handoff:null};
const notes={conversation:"Telefonische test op 8 december.",problem:"Aanvragen staan verdeeld over twee bakken.",
  example:"Bij twee aanvragen is de verkeerde versie verwerkt.",impact:"Dubbel werk voor planning."};
describe("Solutions first conversation",()=>{
  it("uses a canonical public domain and never stores source tokens",()=>{
    expect(readScoutSignal(raw)).toMatchObject({domain:"example.org",sourceUrl:"https://www.example.org/aanvragen"});
    for(const sourceUrl of ["http://example.org","https://fake@example.org","https://127.0.0.1/x","https://foo.internal/a","javascript:alert(1)","https://example.org:8443"]){
      expect(readScoutSignal({...raw,sourceUrl})).toBeNull();
    }
  });
  it("turns an observation into a relevant question, not a purported problem",()=>{
    const draft=discussionBrief(scout.signal);
    expect(draft.observation).toBe(raw.observation);
    expect(draft.assumption).toMatch(/bewijst niet/);
    expect(draft.questions[0]).toMatch(/zodra een aanvraag/);
    expect(firstCase(scout,notes,now)).toBeNull();
    expect(firstCase(scout,{...notes,example:"",conversationHappened:true},now)).toBeNull();
  });
  it("makes only a held draft from a conversation, without importing public assumptions",()=>{
    const draft=firstCase(scout,{...notes,conversationHappened:true,success:"Eén gevalideerde aanvraag per dossier"},now)!;
    expect(draft).toMatchObject({id:scout.id,confirmed:false,proposal:null,researchJob:null,notes:{source:notes.conversation,problem:notes.problem,evidence:notes.example}});
    expect(readyForReview(draft.notes)).toBe(false);
  });
});

it("continues intake after 50 cases and reopens older customer conversations without growing the first page",async()=>{
  const {prisma}=await import("@/lib/db");
  const {casePrefix}=await import("@/lib/divisions/solutions-research");
  const {emptyNotes}=await import("@/lib/divisions/solutions-discovery");
  const {vi}=await import("vitest");
  vi.stubEnv("MIOOS_PILOT","true");vi.stubEnv("MIOOS_PILOT_AUTORESEARCH","true");vi.stubEnv("MIOOS_PILOT_LOCAL_MODEL","local-test");
  const {POST:scoutPost}=await import("@/app/api/pilot/solutions-scout/route");
  const {POST:casePost,GET}=await import("@/app/api/pilot/solutions-workbench/route");
  const wb="http://localhost/api/pilot/solutions-workbench";
  const request=(endpoint:string,value:unknown)=>new Request("http://localhost/api/pilot/"+endpoint,{
    method:"POST",headers:{"sec-fetch-site":"same-origin","X-MioOS-Pilot-Action":endpoint,"content-type":"application/json"},body:JSON.stringify(value),
  });
  const seed=Array.from({length:51},(_,i)=>{
    const id="00000000-0000-0000-0000-"+String(i).padStart(12,"0");
    const updatedAt=new Date("2026-12-01T10:00:00.000Z");
    return {key:casePrefix+id,value:JSON.stringify({id,revision:1,notes:{...emptyNotes,label:"Historie "+i},confirmed:false,updatedAt:updatedAt.toISOString(),proposal:null}),updatedAt};
  });
  await prisma.systemConfig.createMany({data:seed});
  expect((await casePost(request("solutions-workbench",{action:"save",notes:{...emptyNotes,label:"Extra intake"},confirmed:false}))).status).toBe(201);
  expect((await scoutPost(request("solutions-scout",{action:"save",...raw}))).status).toBe(201);
  const transfer=()=>scoutPost(request("solutions-scout",{action:"handoff",domain:scout.signal.domain,conversationHappened:true,...notes}));
  const handedOff=await transfer();
  expect(handedOff.status).toBe(201);
  const id=(await handedOff.json()).item.handoff.caseId;
  expect((await transfer()).status).toBe(200);
  expect(await prisma.systemConfig.count({where:{key:{startsWith:casePrefix}}})).toBe(53);
  await prisma.systemConfig.update({where:{key:casePrefix+id},data:{updatedAt:new Date("2026-11-30")}});
  const first=await (await GET()).json();
  expect(first.cases).toHaveLength(50);
  expect(first.cases.some((item:{id:string})=>item.id===id)).toBe(false);
  const second=await (await GET(new Request(wb+"?"+new URLSearchParams(first.next)))).json();
  expect(second.cases).toHaveLength(3);
  expect(second.next).toBeNull();
  expect(new Set([...first.cases,...second.cases].map(item=>item.id)).size).toBe(53);
  const read=await GET(new Request(wb+"?caseId="+id));
  expect(await read.json()).toMatchObject({case:{id,confirmed:false,proposal:null,researchJob:null,notes:{problem:notes.problem}}});
  expect((await GET(new Request(wb+"?caseId="+id+"&revision=1"))).status).toBe(400);
  expect((await GET(new Request(wb+"?beforeAt=invalid"))).status).toBe(400);
});

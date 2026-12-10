import {expect,it,vi} from "vitest";
import {prisma} from "@/lib/db";
import {LABS,labPrefix,checkLabPlan,type LabDivision} from "@/lib/divisions/division-lab";
import {planLabLocally,tickDivisionLab} from "@/lib/divisions/division-lab-worker";

const media="mio-media",commerce="mio-commerce",capital="mio-capital";
it("runs isolated, scoped jobs without contacting or trading for each division",async()=>{
  vi.stubEnv("MIOOS_PILOT","true");vi.stubEnv("MIOOS_PILOT_LOCAL_MODEL","probe");vi.stubEnv("MIOOS_PILOT_LAB_DIVISIONS",[media,commerce,capital].join(","));
  const {GET,POST}=await import("@/app/api/pilot/division-lab/route");
  const url=(id:string)=>"http://127.0.0.1/api/pilot/division-lab?division="+id;
  const create=(id:string,marker:string,synthetic=true)=>POST(new Request(url(id),{
    method:"POST",headers:{"sec-fetch-site":"same-origin","X-MioOS-Pilot-Action":"division-lab","content-type":"application/json"},
    body:JSON.stringify({source:"Fixture match "+marker,signal:"Een verzonnen proefsignaal voor "+marker+" zonder echte personen.",synthetic}),
  }));
  expect((await create(media,"MEDIA",false)).status).toBe(422);
  expect((await create("mio-solutions","SOLUTIONS")).status).toBe(404);
  expect((await create(media,"MEDIA")).status).toBe(201);
  expect((await create(media,"MEDIA")).status).toBe(200);
  expect((await create(media,"MEDIA-ANDER")).status).toBe(409);
  expect((await create(commerce,"COMMERCE")).status).toBe(201);
  expect((await create(capital,"CAPITAL")).status).toBe(201);
  const names:Record<LabDivision,string>={[media]:"MEDIA",[commerce]:"COMMERCE",[capital]:"CAPITAL"};
  for(const division of [media,commerce,capital] as const){
    const fetcher=vi.fn(async(target:RequestInfo|URL,init?:RequestInit)=>{
      expect(target).toBe("http://127.0.0.1:11434/api/chat");
      const body=JSON.parse(String(init?.body));
      expect(body.tools).toBeUndefined();
      expect(body.messages[1].content).toContain(names[division]);
      for(const other of Object.values(names).filter(x=>x!==names[division]))expect(body.messages[1].content).not.toContain(other);
      if(division===capital)expect(body.messages[0].content).toContain("nooit echte orders");
      if(division===commerce)return new Response("",{status:503});
      return Response.json({message:{content:JSON.stringify(Object.fromEntries(LABS[division].fields.map((f,i)=>[f,i===2?"Stop als minder dan 10 metingen beschikbaar zijn.":i===1?"Vergelijk twee afgebakende varianten in de proef.":"Onderzoek het beschreven signaal in de eigen divisie."])))}});
    });
    vi.stubGlobal("fetch",fetcher);
    await Promise.all([tickDivisionLab(prisma,division,item=>planLabLocally(item,"probe")),tickDivisionLab(prisma,division,item=>planLabLocally(item,"probe"))]);
    expect(fetcher).toHaveBeenCalledTimes(1);
    const list=await (await GET(new Request(url(division)))).json();
    expect(list.jobs).toHaveLength(1);
    expect(list.jobs[0].division).toBe(division);
    expect(list.jobs[0].status).toBe(division===commerce?"blocked":"ready");
  }
  expect(await prisma.systemConfig.count({where:{key:{startsWith:labPrefix(media)}}})).toBe(1);
  expect(await prisma.emailDraft.count()).toBe(0);
  expect(await prisma.runtimeQueue.count()).toBe(0);
});


it("rejects vague, duplicated and nonmeasurable lab outputs",()=>{
  expect(checkLabPlan(media,{Invalshoek:"Een intern testplan.",Contentproef:"Een intern testplan.",Meetpunt:"Een intern testplan."})).not.toBeNull();
  const valid={Invalshoek:"Onderzoek de vraag naar korte uitlegvideo’s.",Contentproef:"Vergelijk twee verschillende videoformats.",Meetpunt:"Stop als minder dan 10 kijkers terugkeren."};
  expect(checkLabPlan(media,valid)).toBeNull();
  expect(checkLabPlan(media,{...valid,Meetpunt:"Meet of de bezoekers tevreden terugkomen."})).not.toBeNull();
  expect(checkLabPlan(media,{...valid,Contentproef:valid.Invalshoek})).not.toBeNull();
});

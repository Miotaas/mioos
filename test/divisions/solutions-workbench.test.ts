import {describe,expect,it,vi} from "vitest";
import {planSolutions} from "@/lib/divisions/solutions-workbench";

const story="De fictieve reparatiewinkel ontdekt pas bij afhalen dat onderdelen ontbreken.";
const responses=[
  {"Klantvraag":"Onverwachte ontbrekende onderdelen","Bevestigde signalen":"Ontdekking bij het afhalen","Open vragen":"Wie reserveert onderdelen?"},
  {"Oplossing":"Voorraadcheck","Werkwijze":"Controleer onderdelen bij aanmelding","Afhankelijkheden":"Toegang tot artikellijst"},
  {"Acceptatietests":"Simuleer een ontbrekend onderdeel","Risico’s":"Voorraad kan verouderd zijn"},
  {"Advies":"Start met een fictieve export","Jouw beslissing":"Goedkeuren van een afgebakende proef"},
];
describe("Solutions workbench",()=>{
  it("passes structured results to the next role and completes founder review",async()=>{
    let n=0;
    const model=vi.fn(async(_system:string,_prompt:string)=>JSON.stringify(responses[n++]));
    const result=await planSolutions(story,model);
    expect(result.map(x=>x.title)).toEqual(["Sales & Discovery","Engineering","Delivery","Head of Solutions"]);
    expect(JSON.parse(model.mock.calls[2][1]).overdrachten[1].fields.Oplossing).toBe("Voorraadcheck");
    expect(result[3].fields["Jouw beslissing"]).toContain("proef");
  });
  it("does not run subsequent stages when a handoff is broken",async()=>{
    const model=vi.fn(async()=>JSON.stringify({...responses[0],unexpected:"bad"}));
    await expect(planSolutions(story,model)).rejects.toThrow("Invalid model handoff");
    expect(model).toHaveBeenCalledTimes(1);
  });
  it("does not invoke a model for malformed stories",async()=>{
    const model=vi.fn();
    await expect(planSolutions("kort",model)).rejects.toThrow("Invalid story");
    expect(model).not.toHaveBeenCalled();
  });
});

describe("pilot workbench API with an isolated model substitute",()=>{
  it("uses only the local endpoint, persists a finished handoff, and retains it on failure",async()=>{
    vi.stubEnv("MIOOS_PILOT","true");
    vi.stubEnv("MIOOS_PILOT_LOCAL_MODEL","test-model");
    const {GET,POST}=await import("@/app/api/pilot/solutions-workbench/route");
    let i=0;
    const fetcher=vi.fn(async(url:RequestInfo|URL,init?:RequestInit)=>{
      expect(url).toBe("http://127.0.0.1:11434/api/chat");
      expect(init?.redirect).toBe("error");
      const body=JSON.parse(String(init?.body));
      expect(body.model).toBe("test-model");
      expect(body.tools).toBeUndefined();
      return i<4?Response.json({message:{content:JSON.stringify(responses[i++])}}):new Response("",{status:503});
    });
    vi.stubGlobal("fetch",fetcher);
    const request=(value:string)=>new Request("http://localhost/api/pilot/solutions-workbench",{
      method:"POST",headers:{"sec-fetch-site":"same-origin","X-MioOS-Pilot-Action":"solutions-workbench","content-type":"application/json"},
      body:JSON.stringify({story:value}),
    });
    const first=await POST(request(story));
    expect(first.status).toBe(201);
    const data=await first.json();
    expect(data.result.stages).toHaveLength(4);
    expect(fetcher).toHaveBeenCalledTimes(4);
    expect(await (await POST(request(story))).json()).toEqual(data);
    expect(fetcher).toHaveBeenCalledTimes(4);
    expect((await POST(request(story+" Dit is een andere case."))).status).toBe(503);
    expect(await (await GET()).json()).toEqual({enabled:true,...data});
  });
});

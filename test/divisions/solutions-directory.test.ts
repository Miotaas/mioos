import {describe,expect,it,vi} from "vitest";
import {directoryEnabled,fetchDirectory,readDirectory,refreshDirectory,visibleDirectory} from "../../lib/divisions/solutions-directory";

const now=new Date("2026-12-08T08:20:00Z");
const hit=(id:number,website:string,group="office",kind="company")=>({type:"entry",id,
  tags:{origin:"node",name:`Fictief Bedrijf ${id}`,website,[group]:kind,email:"priv@example.org",phone:"+31 12345678"}});
const elements=[hit(1,"http://www.example.org/page?token=drop"),hit(7,"example.org/andere-pagina"),hit(2,"voorbeeld.nl","shop","copyshop"),
  hit(3,"https://andervoorbeeld.nl","craft","printer"),hit(4,"https://facebook.com/voorbeeld"),hit(5,"https://192.168.0.2"),hit(6,"https://name@example.net")];

describe("Solutions company directory",()=>{
  it("only enables an explicit private pilot",()=>{
    expect(directoryEnabled({MIOOS_PILOT_OSM:"true"})).toBe(false);
    expect(directoryEnabled({MIOOS_PILOT:"true"})).toBe(false);
    expect(directoryEnabled({MIOOS_PILOT:"true",MIOOS_PILOT_OSM:"true"})).toBe(true);
  });
  it("keeps an attributed shortlist across groups and drops duplicates, social and unsafe links",()=>{
    const list=readDirectory({elements});
    expect(list.map(i=>i.category)).toEqual(["Bedrijf","Printservice","Drukkerij"]);
    expect(list[0]).toMatchObject({mapUrl:"https://www.openstreetmap.org/node/1",signal:{domain:"example.org",sourceUrl:"https://www.example.org/"}});
    expect(JSON.stringify(list)).not.toMatch(/priv@example|12345678|token=|name@/);
    expect(list[0].signal.observation).toMatch(/weten nog niets/);
    expect(readDirectory({elements},new Set(["example.org"])).map(i=>i.category)).toEqual(["Printservice","Drukkerij"]);
    expect(readDirectory({elements:Array.from({length:36},(_,i)=>hit(i+1,`shop-${i}.example.org`))})).toHaveLength(9);
    expect(()=>readDirectory({elements,remark:"timeout"})).toThrow();
  });
  it("uses a fixed endpoint with selected fields and no redirects",async()=>{
    const fake=vi.fn<typeof fetch>().mockResolvedValue(new Response(JSON.stringify({elements})));
    expect(await fetchDirectory(fake)).toHaveLength(3);
    const [url,opts]=fake.mock.calls[0];
    expect(url).toBe("https://ovp.dresel.systems/api/interpreter");
    expect(opts).toMatchObject({method:"POST",redirect:"error"});
    const q=(opts?.body as URLSearchParams).get("data");
    expect(q).toContain("convert entry");
    expect(q).toMatch(/out tags 36;/);
    expect(q).not.toMatch(/email|phone|addr:/);
    fake.mockResolvedValue(new Response("x".repeat(131073)));
    await expect(fetchDirectory(fake)).rejects.toThrow("exceeds limit");
  });
  it("keeps a failed snapshot briefly, then hides it",async()=>{
    const good=await refreshDirectory(null,now,async()=>readDirectory({elements}));
    const later=new Date(now.getTime()+60000);
    const failed=await refreshDirectory(good,later,async()=>{throw new Error("offline");});
    expect(failed.status).toBe("unavailable");
    expect(failed.lastSuccessAt).toBe(now.toISOString());
    expect(visibleDirectory(failed,later.getTime())).toHaveLength(3);
    expect(visibleDirectory(failed,now.getTime()+73*3600000)).toEqual([]);
  });
});

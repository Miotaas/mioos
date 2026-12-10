import {describe,expect,it,vi} from "vitest";
import {currentSiteCheck,findSiteFact,inspectSite,publicIpv4,robotsPermitHome,siteCheckEnabled,siteOrigin} from "../../lib/divisions/solutions-site-check";
import type {DirectoryCandidate,DirectorySnapshot} from "../../lib/divisions/solutions-directory";

const candidate:DirectoryCandidate={signal:{company:"Fictieve Werkplaats",sourceUrl:"https://werkplaats.example.org/",domain:"werkplaats.example.org",observation:"Alleen fictieve brondata."},
 category:"Bedrijf",mapUrl:"https://www.openstreetmap.org/node/1"};
const now=new Date("2026-12-08T08:50:00Z");
const stop=new AbortController().signal;
const addresses=async()=>["93.184.216.34"];
const input='<a href="/offerte">Offerte &nbsp; aanvragen</a>';
const page=async(url:URL)=>url.pathname==="/robots.txt"
 ?{status:404,contentType:"text/plain",body:""}
 :{status:200,contentType:"text/html; charset=UTF-8",body:input};

describe("Solutions public website facts",()=>{
  it("only enables all three pilot options and validates the expected origin",()=>{
    expect(siteCheckEnabled({MIOOS_PILOT:"true",MIOOS_PILOT_OSM:"true"})).toBe(false);
    expect(siteCheckEnabled({MIOOS_PILOT:"true",MIOOS_PILOT_OSM:"true",MIOOS_PILOT_SITE_CHECK:"true"})).toBe(true);
    expect(siteOrigin(candidate)?.href).toBe("https://werkplaats.example.org/");
    expect(siteOrigin({...candidate,signal:{...candidate.signal,sourceUrl:"https://other.example.org/"}})).toBeNull();
  });
  it("does not fetch an origin with non-public addresses",async()=>{
    expect(["127.0.0.1","10.1.1.1","169.254.1.1","100.64.0.2","::1","224.1.2.3","192.0.2.1"].every(ip=>!publicIpv4(ip))).toBe(true);
    const read=vi.fn(page);
    const result=await inspectSite(candidate,now,stop,{addresses:async()=>["93.184.216.34","127.0.0.1"],read});
    expect(result.status).toBe("blocked");
    expect(read).not.toHaveBeenCalled();
  });
  it("stops after denied or unclear robots and does not treat redirects as pages",async()=>{
    expect(robotsPermitHome("User-agent: *\nDisallow: /$")).toBe(false);
    expect(robotsPermitHome("User-agent: *\nDisallow: /private/\nDisallow: /*?*")).toBe(true);
    expect(robotsPermitHome("User-agent: *\nDisallow: /*")).toBe(false);
    for(const robots of [{status:403,contentType:"text/plain",body:""},{status:200,contentType:"text/plain",body:"Disallow: /"},
      {status:301,contentType:"text/plain",body:""},{status:503,contentType:"text/plain",body:""}]){
      const read=vi.fn(async()=>robots);
      expect((await inspectSite(candidate,now,stop,{addresses,read})).status).toMatch(/blocked|unavailable/);
      expect(read).toHaveBeenCalledTimes(1);
    }
    const redirect=vi.fn(async(url:URL)=>url.pathname==="/robots.txt"?await page(url):{status:302,contentType:"text/html",body:""});
    expect((await inspectSite(candidate,now,stop,{addresses,read:redirect})).status).toBe("unavailable");
    expect(redirect).toHaveBeenCalledTimes(2);
  });
  it("checks only robots then home on one validated address, and stores a visible process label rather than a diagnosis",async()=>{
    const read=vi.fn<(url:URL,ip:string)=>ReturnType<typeof page>>((url)=>page(url));
    const review=await inspectSite(candidate,now,stop,{addresses,read});
    expect(read.mock.calls.map(([url,ip])=>[url.pathname,ip])).toEqual([["/robots.txt","93.184.216.34"],["/","93.184.216.34"]]);
    expect(review).toMatchObject({status:"observed",url:candidate.signal.sourceUrl,
      fact:{label:"Offerte aanvragen",question:expect.stringMatching(/aanvraag.*reactie/)}});
    expect(findSiteFact('<script>Afspraak maken</script><div hidden><a>Offerte aanvragen</a></div><p>Geen procesactie zichtbaar.</p>')).toBeUndefined();
  });
  it("rejects evidence from a changed discovery scan or a changed website",async()=>{
    const review=await inspectSite(candidate,now,stop,{addresses,read:page});
    const directory:DirectorySnapshot={status:"ok",checkedAt:now.toISOString(),lastSuccessAt:now.toISOString(),candidates:[candidate]};
    const site={scan:now.toISOString(),reviews:{[candidate.signal.domain]:review}};
    expect(currentSiteCheck(directory,site,candidate)).toEqual(review);
    expect(currentSiteCheck({...directory,lastSuccessAt:"old"},site,candidate)).toBeUndefined();
    expect(currentSiteCheck(directory,site,{...candidate,signal:{...candidate.signal,sourceUrl:"https://www.werkplaats.example.org/"}})).toBeUndefined();
  });
});

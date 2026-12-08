import {describe,expect,it,vi} from "vitest";
import {fetchTedSignals,marketSourceEnabled,readTedNotices,scanMarket,tedNoticeUrl,visibleMarketSignals} from "../../lib/divisions/solutions-market-signals";
import {marketOpportunity} from "../../lib/divisions/holding-opportunities";

const now=new Date("2026-12-08T10:00:00Z");
const hit={"publication-number":"1234-2026","notice-title":{nld:"  Nieuw   systeem ",eng:"New system"},"publication-date":"2026-12-07+01:00",links:{html:{NLD:"https://not-ted.invalid"}}};
const signals=[{id:"1234-2026",title:"Nieuw systeem",published:"2026-12-07"}];
describe("Solutions public market",()=>{
  it("requires explicit pilot opt-in",()=>{
    expect(marketSourceEnabled({MIOOS_PILOT_TED:"true"})).toBe(false);
    expect(marketSourceEnabled({MIOOS_PILOT:"true"})).toBe(false);
    expect(marketSourceEnabled({MIOOS_PILOT:"true",MIOOS_PILOT_TED:"true"})).toBe(true);
  });
  it("deduplicates, validates dates and identifiers, discards links and caps intake",()=>{
    expect(readTedNotices({notices:[hit,hit,{...hit,"publication-date":"2026-01-01"},{...hit,"publication-number":"//evil"},{...hit,"publication-date":"2026-11-31"}]},now)).toEqual(signals);
    expect(readTedNotices({notices:Array.from({length:10},(_,i)=>({...hit,"publication-number":`${i+1}-2026`}))},now)).toHaveLength(8);
    expect(tedNoticeUrl("//evil")).toBeNull();
    expect(()=>readTedNotices({notices:[],timedOut:true},now)).toThrow();
    expect(()=>readTedNotices({notices:[{}]},now)).toThrow();
  });
  it("uses the procedure description and the latest valid published lot deadline",()=>{
    const notice={...hit,"BT-24-Procedure":{nld:"Stukken via https://example.invalid of persoon@example.invalid."},
      "deadline-receipt-tender-date-lot":["2026-12-19+01:00","2026-12-32","2026-12-23+01:00"]};
    expect(readTedNotices({notices:[notice]},now)).toEqual([{...signals[0],description:"Stukken via [verborgen] of [verborgen].",lastDeadline:"2026-12-23"}]);
  });
  it("uses only the official bounded read endpoint with no redirects",async()=>{
    const request=vi.fn<typeof fetch>().mockResolvedValue(new Response(JSON.stringify({notices:[hit]})));
    expect(await fetchTedSignals(now,request)).toEqual(signals);
    const [url,opts]=request.mock.calls[0];
    expect(url).toBe("https://api.ted.europa.eu/v3/notices/search");
    expect(opts).toMatchObject({redirect:"error",method:"POST"});
    expect(JSON.parse(String(opts?.body))).toMatchObject({scope:"ACTIVE",limit:8,fields:["publication-number","notice-title","publication-date","BT-24-Procedure","deadline-receipt-tender-date-lot"]});
    request.mockResolvedValue(new Response("x".repeat(262145)));
    await expect(fetchTedSignals(now,request)).rejects.toThrow("exceeds limit");
  });
  it("retains the last good scan on failure and hides expired snapshots",async()=>{
    const first=await scanMarket(null,now,async()=>signals);
    const next=new Date(now.getTime()+3600000);
    const second=await scanMarket(first,next,async()=>{throw new Error("offline");});
    expect(second).toEqual({status:"unavailable",lastSuccessAt:now.toISOString(),checkedAt:next.toISOString(),signals});
    expect(visibleMarketSignals(second,next.getTime())).toEqual(signals);
    expect(visibleMarketSignals(second,next.getTime()+36*3600000)).toEqual([]);
    const recovered=await scanMarket(second,next,async()=>[]);
    expect(recovered).toMatchObject({status:"ok",lastSuccessAt:next.toISOString(),signals:[]});
  });
  it("never promotes tender metadata to a customer case, sale, or founder approval",()=>{
    const item=marketOpportunity(signals[0]);
    expect(item).toMatchObject({phase:"discovery",division:"mio-solutions",revision:null,needsFounder:false,
      proposedApproach:null,receivedPaymentCents:null,indicativePriceCents:null,source:{scope:"public-market",url:"https://ted.europa.eu/nl/notice/-/detail/1234-2026"}});
  });
});

import {describe,expect,it,vi} from "vitest";
import {qualificationModel,qualifyMarketSignal,reviewForSignal} from "../../lib/divisions/solutions-market-qualification";
import {founderOrder,marketOpportunity} from "../../lib/divisions/holding-opportunities";

const now="2026-12-08";
const first="Medewerkers nemen meerdere reserveringen over uit e-mail in verschillende systemen.";
const second="De organisatie onderzoekt het automatisch samenvoegen en controleren van de invoer.";
const signal={id:"1234-2026",title:"Invoerproces",description:first+" "+second,published:now,lastDeadline:"2026-12-31"};
const assessment={verdict:"investigate",reference:2,reason:"De beschreven controle past bij afgebakende automatisering.",question:"Welke systemen ontvangen de invoer nu?"};
describe("Solutions public signal qualification",()=>{
  it("requires a separate pilot flag, TED opt-in, and a valid local model",()=>{
    vi.stubEnv("MIOOS_PILOT","true");vi.stubEnv("MIOOS_PILOT_TED","true");vi.stubEnv("MIOOS_PILOT_LOCAL_MODEL","qwen2.5:1.5b");
    try{
      vi.stubEnv("MIOOS_PILOT_TED_QUALIFY","false");expect(qualificationModel()).toBeUndefined();
      vi.stubEnv("MIOOS_PILOT_TED_QUALIFY","true");expect(qualificationModel()).toBe("qwen2.5:1.5b");
      vi.stubEnv("MIOOS_PILOT_LOCAL_MODEL","http://external.invalid");expect(qualificationModel()).toBeUndefined();
    }finally{vi.unstubAllEnvs();}
  });
  it("does not call the model on an expired tender or title-only metadata",async()=>{
    const judge=vi.fn();
    expect((await qualifyMarketSignal({...signal,lastDeadline:"2026-12-07"},now,judge)).verdict).toBe("dismiss");
    expect((await qualifyMarketSignal({...signal,description:undefined},now,judge)).verdict).toBe("hold");
    expect(judge).not.toHaveBeenCalled();
  });
  it("does not mistake a full ERP rollout for a scoped pilot",async()=>{
    const judge=vi.fn().mockResolvedValue(assessment);
    const big={...signal,description:"De publicatie vraagt om een ERP-implementatie met volledige migratie van stamdata, opleiding en meerjarig onderhoud."};
    expect(await qualifyMarketSignal(big,now,judge)).toMatchObject({verdict:"dismiss",method:"source-rule",evidence:big.description});
    expect(judge).not.toHaveBeenCalled();
  });
  it("selects only the stored source passage and never promotes it to a sale or case",async()=>{
    const judge=vi.fn().mockResolvedValue({...assessment,evidence:"Vervalst bronbewijs"});
    const result=await qualifyMarketSignal(signal,now,judge);
    expect(judge.mock.calls[0][0].evidence).toEqual([first,second]);
    expect(result).toMatchObject({verdict:"investigate",evidence:second,method:"local-model"});
    expect(marketOpportunity(signal,result)).toMatchObject({phase:"discovery",needsFounder:false,revision:null,proposedApproach:null,
      indicativePriceCents:null,receivedPaymentCents:null,marketReview:{verdict:"investigate"}});
  });
  it("holds rather than invents evidence if the result is invalid or unavailable",async()=>{
    for(const run of [async()=>({...assessment,reference:9}),async()=>({...assessment,question:"Geen vraag"}),async()=>{throw new Error("offline");}]){
      expect(await qualifyMarketSignal(signal,now,run)).toMatchObject({verdict:"hold",evidence:null,method:"source-rule"});
    }
  });
  it("invalidates old reviews on edited source data and overrides cached verdicts when a deadline expires",async()=>{
    const result=await qualifyMarketSignal(signal,now,async()=>assessment);
    expect(reviewForSignal({...signal,description:signal.description+" Uitgebreid."},result,now)).toBeUndefined();
    expect(reviewForSignal(signal,result,"2026-12-31")).toBe(result);
    expect(reviewForSignal(signal,result,"2027-01-01")?.verdict).toBe("dismiss");
    const postponed=await qualifyMarketSignal({...signal,id:"777-2026"},now,async()=>({...assessment,verdict:"dismiss"}));
    const firstItem=marketOpportunity(signal,result);
    const laterItem=marketOpportunity({...signal,id:"777-2026"},postponed);
    expect(founderOrder([laterItem,firstItem])[0]).toBe(firstItem);
  });
});

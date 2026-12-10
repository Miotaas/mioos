import {describe,it,expect} from "vitest";
import {cockpitRows} from "../../lib/divisions/division-cockpit";
import type {Opportunity} from "../../lib/divisions/holding-opportunities";
import type {Scout} from "../../lib/divisions/solutions-scout";
const base:Opportunity={key:"case:1",reference:"1",division:"mio-solutions",label:"Test",revision:1,updatedAt:"2026-01-01",phase:"founder_decision",next:"Review",owner:"Oprichter",needsFounder:true,source:{reference:"test",observation:"test",scope:"internal-pilot"},proposedApproach:null,reportedResult:null,indicativePriceCents:125000,receivedPaymentCents:null};
const scout:Scout={id:"s",signal:{company:"Testbedrijf",sourceUrl:"https://example.com",domain:"example.com",observation:"test"},createdAt:"2026-01-01",handoff:null};
describe("division cockpit",()=>{
  it("isolates divisions and never counts a handoff twice",()=>{
    const rows=cockpitRows("mio-solutions",[base,{...base,key:"media",division:"mio-media",phase:"plan_ready"}],[{...scout,handoff:{caseId:"1",recordedAt:"2026-01-01"}}]);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({kind:"opportunity",decision:true});
    expect(cockpitRows("mio-media",[base],[scout])).toEqual([]);
  });
  it("keeps public signals and unconfirmed scouts distinct from projects",()=>{
    const rows=cockpitRows("mio-solutions",[{...base,phase:"discovery",needsFounder:false,source:{...base.source,scope:"public-market"}}],[scout]);
    expect(rows.map(r=>r.status)).toEqual(["Openbaar signaal","Bedrijfsverkenning"]);
    expect(rows.every(r=>r.kind==="opportunity"&&!r.decision)).toBe(true);
  });
  it("distinguishes build and reported tests from sales",()=>{
    expect(cockpitRows("mio-solutions",[{...base,phase:"build",needsFounder:false},{...base,key:"case:2",phase:"test_reported",needsFounder:false}],[]).map(r=>r.kind)).toEqual(["project","result"]);
  });
});

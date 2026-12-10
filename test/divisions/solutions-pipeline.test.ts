import {expect,it} from "vitest";
import {caseStage,companyQueue,departments} from "@/lib/divisions/solutions-pipeline";
import {buildLeadTimePrototype} from "@/lib/divisions/solutions-prototype";
import {emptyNotes,type DiscoveryCase} from "@/lib/divisions/solutions-discovery";

const draft:DiscoveryCase={id:"draft",notes:{...emptyNotes,label:"Draft"},updatedAt:"2026-12-07T10:00:00Z",revision:1,confirmed:false,proposal:null};
const confirmed={...draft,id:"design",confirmed:true};
const review={...confirmed,id:"review",proposal:{finishedAt:draft.updatedAt,stages:[]}};
const order:DiscoveryCase={...review,id:"order",order:{caseId:"order",approvedAt:draft.updatedAt,revision:1,
  owner:"Solutions · Engineering",status:"waiting_for_engineering",scope:"Sandbox",problem:"Problem",success:"Success",design:"Design",dependencies:"None",acceptanceTests:"Tests"}};

it("only shows a founder decision after discovery and a proposal, and never labels a queued build started",()=>{
  expect([draft,confirmed,review,order].map(caseStage)).toEqual(["discovery","design","review","engineering"]);
  expect(departments[caseStage(review)].owner).toBe("Oprichter");
  expect(departments[caseStage(order)].label).toBe("Wacht op uitvoering");
});
it("puts decisions first without mutating case order",()=>{
  const existing=[order,confirmed,draft,review];
  expect(companyQueue(existing).map(i=>i.id)).toEqual(["review","draft","design","order"]);
  expect(existing[0]).toBe(order);
});

it("returns a failed test to Engineering and does not treat an internal pass as a customer release",()=>{
  const artifact={id:"test-1",artifactRef:"commit-1",handedOffAt:draft.updatedAt};
  const item:DiscoveryCase={...order,deliveryAttempts:[{...artifact,result:null}]};
  expect(caseStage(item)).toBe("delivery");
  const result={observation:"Measured",evidenceRef:"report",recordedAt:draft.updatedAt};
  expect(caseStage({...item,deliveryAttempts:[{...artifact,result:{...result,outcome:"fail"}}]})).toBe("rework");
  const passed=caseStage({...item,deliveryAttempts:[{...artifact,result:{...result,outcome:"pass"}}]});
  expect(departments[passed].next).toContain("Geen klantakkoord of livegang.");
});

it("labels a sandbox build as internal, not independently tested",()=>{
  const sandboxPrototype=buildLeadTimePrototype({maxMinutes:480,sampleSize:20,minOnTime:19},"Testdoel","test-ref",draft.updatedAt);
  const stage=caseStage({...order,sandboxPrototype});
  expect(stage).toBe("sandbox");
  expect(departments[stage].next).toContain("Delivery-test staat nog open");
});

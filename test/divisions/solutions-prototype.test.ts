import {expect,it} from "vitest";
import {assessLeadTimes,buildLeadTimePrototype,readLeadTimeSpec} from "@/lib/divisions/solutions-prototype";

const spec={maxMinutes:480,sampleSize:20,minOnTime:19};
it("tests the generated workflow exactly at the time and count boundaries",()=>{
  const artifact=buildLeadTimePrototype(spec,"19 van 20 binnen 480 minuten","fixture","");
  expect(artifact.evidence).toEqual({expectedPassCount:19,expectedFailCount:18,boundaryIncluded:true,emptySampleRejected:true,passed:true});
  expect(assessLeadTimes(spec,[...Array(19).fill(10),500])).toEqual({onTime:19,total:20,metTarget:true});
  expect(assessLeadTimes(spec,[...Array(18).fill(10),500,600]).metTarget).toBe(false);
});
it("refuses invalid criteria and incomplete or invalid data",()=>{
  expect(readLeadTimeSpec({...spec,minOnTime:21})).toBeNull();
  expect(readLeadTimeSpec({...spec,maxMinutes:"480"})).toBeNull();
  expect(()=>assessLeadTimes(spec,[...Array(19).fill(480),-1])).toThrow();
  expect(()=>assessLeadTimes(spec,Array(19).fill(480))).toThrow();
});

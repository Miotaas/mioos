import {expect,it} from "vitest";
import {estimateCase,parseEuroInput} from "@/lib/divisions/solutions-economics";

it("parses euro cents without rounding, grouping, exponents or negative amounts",()=>{
  expect(["1450,25","12.5","0","0,01"].map(parseEuroInput)).toEqual([145025,1250,0,1]);
  expect(["1e3","-1","1.000,00","13,999","","1000000,01"].map(parseEuroInput)).toEqual(Array(6).fill(null));
});
it("distinguishes contribution, loss and a free pilot",()=>{
  expect(estimateCase(150000,100000,"")?.ratePercent).toBe(33.3);
  expect(estimateCase(100000,120000,"")?.contributionCents).toBe(-20000);
  expect(estimateCase(0,120000,"")?.ratePercent).toBeNull();
  expect(estimateCase("100",25,"")).toBeNull();
  expect(estimateCase(100,25.9,"")).toBeNull();
});

import {expect,it} from "vitest";
import {getMandate,MANDATES} from "@/lib/divisions/mandates";
import {DIVISIONS} from "@/lib/divisions/organization";

it("defines an owned, separate, versioned job and boundaries for each division",()=>{
  expect(Object.keys(MANDATES)).toEqual(Object.keys(DIVISIONS));
  expect(new Set(Object.values(MANDATES).map(x=>x.mission)).size).toBe(4);
  for(const item of Object.values(MANDATES)){
    expect(item.version).toBe(1);
    expect(item.trigger).not.toBe("");
    expect(item.measures).not.toBe("");
    expect(item.boundary).not.toBe("");
  }
  expect(getMandate("constructor")).toBeUndefined();
  expect(getMandate("mio-capital")?.boundary).toContain("nooit echte orders");
});

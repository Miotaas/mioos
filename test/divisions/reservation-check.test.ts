import {describe,it,expect} from "vitest";
import {exportHeader,inspectReservation} from "@/lib/divisions/reservation-check";

const entry=(ref:string,resource:string,start:string,end:string,status="bevestigd")=>[ref,resource,start,end,status].join(",");
const at=(hh:string)=>"2027-01-15T"+hh+"+01:00";
const request={
  calendarA:[exportHeader,entry("B1","aanhanger-1",at("09:00"),at("11:00"))].join("\n"),
  calendarB:[exportHeader,
    entry("P1","aanhanger-1",at("12:00"),at("13:00")),
    entry("P2","aanhanger-1",at("10:30"),at("10:45"),"geannuleerd"),
    entry("P3","aanhanger-2",at("10:00"),at("11:00")),
    entry("P4","aanhanger-1","2027-01-15T09:30Z","2027-01-15T09:45Z"),
  ].join("\n"),
  resource:"AANHANGER-1",start:at("10:00"),end:at("12:00"),
};

describe("reservation checker",()=>{
  it("finds real overlaps across both supplied exports; normalizes offsets and ignores boundary touches",()=>{
    const result=inspectReservation(request);
    expect(result.checked).toEqual({balie:1,planning:4});
    expect(result.conflicts.map(({source,ref})=>[source,ref])).toEqual([["Balie","B1"],["Planning","P4"]]);
  });
  it("returns no conflict for a different date",()=>{
    expect(inspectReservation({...request,start:"2027-01-16T10:00+01:00",end:"2027-01-16T12:00+01:00"}).conflicts).toEqual([]);
  });
  it("fails closed on a broken export instead of claiming no overlap",()=>{
    expect(()=>inspectReservation({...request,calendarA:""})).toThrow("CSV-kop");
    expect(()=>inspectReservation({...request,calendarA:request.calendarA.replace("2027-01-15","2027-02-31")})).toThrow("bestaat niet");
    expect(()=>inspectReservation({...request,calendarA:request.calendarA.replace("bevestigd","ongekend")})).toThrow("Balie rij 2");
    expect(()=>inspectReservation({...request,calendarB:[request.calendarB,request.calendarB.split("\n")[1]].join("\n")})).toThrow("Dubbel reserveringsnummer");
    expect(()=>inspectReservation({...request,end:request.start})).toThrow("na de begintijd");
  });
});

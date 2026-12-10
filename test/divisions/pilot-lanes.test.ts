import {expect,it,vi} from "vitest";
import {runPilotLanes} from "@/lib/divisions/pilot-lanes";
import {prisma} from "@/lib/db";
import {emptyNotes,type DiscoveryCase} from "@/lib/divisions/solutions-discovery";
import {casePrefix,tickSolutionsResearch} from "@/lib/divisions/solutions-research";
import {LABS,labPrefix,type LabJob} from "@/lib/divisions/division-lab";
import {tickDivisionLab} from "@/lib/divisions/division-lab-worker";

it("keeps polling healthy divisional queues while another is busy or failing",async()=>{
  const controller=new AbortController();
  const slow=vi.fn((signal:AbortSignal)=>new Promise<void>(resolve=>{
    signal.addEventListener("abort",()=>resolve(),{once:true});
  }));
  const onError=vi.fn();
  const commerce=vi.fn(async()=>{if(commerce.mock.calls.length===2)controller.abort();});
  const runs=runPilotLanes([
    {id:"mio-solutions",tick:slow},
    {id:"mio-media",tick:async()=>{throw new Error("offline");}},
    {id:"mio-commerce",tick:commerce},
  ],controller.signal,onError,5);
  const timeout=setTimeout(()=>controller.abort(),1000);
  try{
    await runs;
    expect(slow).toHaveBeenCalledTimes(1);
    expect(commerce).toHaveBeenCalledTimes(2);
    expect(onError).toHaveBeenCalledWith("mio-media");
  }finally{clearTimeout(timeout);controller.abort();}
});

it("finishes independent pilot work and requeues an interrupted job without changing its case",async()=>{
  const now=new Date(),date=now.toISOString(),division="mio-media";
  const solutions:DiscoveryCase={id:"lanes-discovery",revision:1,confirmed:true,updatedAt:date,proposal:null,
    notes:{...emptyNotes,label:"Test",source:"Fictief gesprek",problem:"Trage triage",impact:"Meer terugbelverzoeken",evidence:"Zes van twintig te laat",success:"19 van de 20 op tijd"},
    researchJob:{revision:1,status:"queued",changedAt:date}};
  const media:LabJob={id:"lanes-media",division,source:"Fictieve bron",signal:"Een verzonnen proefsignaal",status:"queued",changedAt:date,mandateVersion:1};
  const solutionKey=casePrefix+solutions.id,mediaKey=labPrefix(division)+media.id;
  await prisma.systemConfig.createMany({data:[
    {key:solutionKey,value:JSON.stringify(solutions)},
    {key:mediaKey,value:JSON.stringify(media)},
  ]});
  const stop=new AbortController(),timeout=setTimeout(()=>stop.abort(),3000);
  const read=async(key:string)=>JSON.parse((await prisma.systemConfig.findUniqueOrThrow({where:{key}})).value);
  let mediaFinishedWhileSolutionRunning=false;
  try{
    await runPilotLanes([
      {id:"mio-solutions",tick:signal=>tickSolutionsResearch(prisma,()=>new Promise((_,reject)=>{
        if(signal.aborted)reject(signal.reason);
        else signal.addEventListener("abort",()=>reject(signal.reason),{once:true});
      }),now,signal)},
      {id:division,tick:async signal=>{
        await tickDivisionLab(prisma,division,async()=>Object.fromEntries(LABS[division].fields.map((field,i)=>[field,[
          "Onderzoek de vraag naar korte uitlegvideo’s.","Vergelijk twee verschillende videoformats.","Stop als minder dan 10 kijkers terugkeren.",
        ][i]])),now,signal);
        if((await read(mediaKey)).status==="ready"&&(await read(solutionKey)).researchJob.status==="running"){
          mediaFinishedWhileSolutionRunning=true;
          stop.abort();
        }
      }},
    ],stop.signal,()=>{},5);
    expect(mediaFinishedWhileSolutionRunning).toBe(true);
    expect(await read(solutionKey)).toEqual(solutions);
    expect((await read(mediaKey)).status).toBe("ready");
    expect(await tickSolutionsResearch(prisma,async()=>({finishedAt:date,stages:[]}))).toBe(true);
    expect((await read(solutionKey)).researchJob).toBeNull();
  }finally{clearTimeout(timeout);stop.abort();}
});

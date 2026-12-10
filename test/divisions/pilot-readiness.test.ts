import {expect,it,vi} from "vitest";
import {prisma} from "@/lib/db";
import {pilotReadiness,publishPilotHeartbeat} from "@/lib/divisions/pilot-readiness";
import {labPrefix} from "@/lib/divisions/division-lab";

it("requires a fresh worker signal for the current launch and keeps queues separate",async()=>{
  vi.stubEnv("MIOOS_PILOT","true");vi.stubEnv("MIOOS_PILOT_BOOT_ID","pilot-now");
  vi.stubEnv("MIOOS_PILOT_AUTORESEARCH","true");vi.stubEnv("MIOOS_PILOT_LOCAL_MODEL","probe");vi.stubEnv("MIOOS_PILOT_LAB_DIVISIONS","mio-media,mio-capital");
  const now=new Date("2026-12-08T07:00:00Z");
  const read=async(at=now)=>Object.fromEntries((await pilotReadiness(prisma,at)).map(item=>[item.id,item]));
  expect((await read())["mio-solutions"].state).toBe("worker_missing");
  await prisma.systemConfig.createMany({data:[
    {key:labPrefix("mio-media")+"queued",value:JSON.stringify({division:"mio-media",status:"queued"})},
    {key:labPrefix("mio-capital")+"blocked",value:JSON.stringify({division:"mio-capital",status:"blocked"})},
    {key:labPrefix("mio-capital")+"other",value:JSON.stringify({division:"mio-commerce",status:"ready"})},
  ]});
  await publishPilotHeartbeat(prisma,now);
  const good=await read();
  expect(good["mio-solutions"].state).toBe("ready");
  expect(good["mio-commerce"].state).toBe("off");
  expect(good["mio-media"].counts).toEqual({queued:1,running:0,blocked:0,ready:0});
  expect(good["mio-capital"].counts).toEqual({queued:0,running:0,blocked:1,ready:0});
  expect((await read(new Date(now.getTime()+21000)))["mio-media"].state).toBe("worker_missing");
  vi.stubEnv("MIOOS_PILOT_BOOT_ID","next-launch");
  expect((await read())["mio-media"].state).toBe("worker_missing");
  vi.stubEnv("MIOOS_PILOT_LOCAL_MODEL","");
  expect((await read())["mio-media"].state).toBe("model_missing");
});

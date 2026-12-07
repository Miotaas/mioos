import { beforeEach, expect, it } from "vitest";
import { prisma } from "@/lib/db";
import { createDivisionDesk, seedRehearsalOrganization } from "@/lib/divisions/organization";
import { runSolutionsRehearsal } from "@/lib/divisions/solutions-rehearsal";

beforeEach(async () => {
  await prisma.approval.deleteMany();
  await prisma.workforceOutput.deleteMany();
  await prisma.assignment.deleteMany();
  await prisma.workforceTeam.deleteMany();
  await prisma.businessUnit.deleteMany();
});

it("uses the registered owning team, not another division's identical department type", async () => {
  await seedRehearsalOrganization(prisma);
  const desk = await createDivisionDesk(prisma, "mio-solutions");
  const media = await prisma.businessUnit.findUniqueOrThrow({where:{slug:"mio-media"}});
  const mediaSales = await prisma.workforceTeam.create({data:{name:"Other sales",slug:"media-sales-lookalike",departmentType:"sales"}});
  const other = await prisma.workforceOutput.create({data:{title:"Other division output",content:"Other division only",teamId:mediaSales.id,businessUnitId:media.id}});
  expect(await desk.readOutput(other.id)).toBeNull();
  await expect(desk.handoffFrom("engineering",other.id,{title:"Not ours", content:"must not be written", outputType:"mvp"})).rejects.toThrow("same division");
  expect(await prisma.workforceOutput.count({where:{businessUnitId:media.id}})).toBe(1);

  const local = await desk.write("sales-discovery",{title:"Discovery",content:"A Solutions finding",outputType:"prospect"});
  expect(local.teamId).not.toBe(mediaSales.id);
  const forged = await prisma.workforceOutput.create({data:{title:"Forged owner",teamId:mediaSales.id,businessUnitId:local.businessUnitId}});
  expect(await desk.readOutput(forged.id)).toBeNull();
});

it("leaves dormant units untouched and refuses missing or paused teams", async () => {
  await seedRehearsalOrganization(prisma);
  await expect(createDivisionDesk(prisma, "mio-media")).rejects.toThrow("rehearsal");
  const desk = await createDivisionDesk(prisma, "mio-solutions");
  await prisma.workforceTeam.update({where:{slug:"mio-solutions-engineering"},data:{status:"paused"}});
  await expect(desk.write("engineering",{title:"Do not write",content:"Not permitted",outputType:"mvp"})).rejects.toThrow("not active");
  await prisma.businessUnit.update({where:{slug:"mio-solutions"},data:{status:"paused"}});
  await expect(desk.write("sales-discovery",{title:"Do not write",content:"Not permitted",outputType:"prospect"})).rejects.toThrow("not active");
  expect(await prisma.assignment.count()).toBe(0);
});

it("runs the lead-worker handoffs in MioOS records and tests a concrete prototype, without network", async () => {
  await seedRehearsalOrganization(prisma);
  const result = await runSolutionsRehearsal(prisma);
  const unit = await prisma.businessUnit.findUniqueOrThrow({where:{slug:"mio-solutions"}});
  expect(result.selected).toBe("Rivieren Materieel (fictief)");
  expect(result.checks).toEqual({fixtures:4,expectedConflicts:1,foundConflicts:1,passed:true});
  expect(result.approval).toBe("pending");
  const worked = await prisma.assignment.findMany({include:{team:true}});
  expect(new Set(worked.map(x=>x.team.slug))).toEqual(new Set(["mio-solutions-head","mio-solutions-sales-discovery","mio-solutions-engineering","mio-solutions-delivery"]));
  expect(worked.every(x=>x.businessUnitId===unit.id)).toBe(true);
  expect(await prisma.workforceOutput.count({where:{businessUnitId:unit.id}})).toBe(5);
  expect(await prisma.approval.count({where:{businessUnitId:unit.id,status:"pending"}})).toBe(1);
  expect(await prisma.runtimeQueue.count()).toBe(0);
  expect(await prisma.emailDraft.count()).toBe(0);
  expect(await prisma.businessUnit.count({where:{slug:{not:"mio-solutions"},status:"active"}})).toBe(0);
});

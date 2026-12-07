import {PrismaClient} from "@prisma/client";
import {seedRehearsalOrganization} from "../lib/divisions/organization";

const db=new PrismaClient();
async function main() {
  if(process.env.MIOOS_PILOT!=="true") throw new Error("Pilot only");
  await db.systemConfig.upsert({where:{key:"autonomy_paused"},create:{key:"autonomy_paused",value:"true"},update:{value:"true"}});
  if(await db.businessUnit.count()===0) await seedRehearsalOrganization(db);
  if(process.env.MIOOS_PILOT_FIXTURE!=="true") return;
  await db.$transaction(async tx=>{
    const existing=await tx.approval.findFirst({where:{title:"Pilot smoke: interne beoordeling"}});
    if(existing) return;
    const unit=await tx.businessUnit.findUniqueOrThrow({where:{slug:"mio-solutions"}});
    const team=await tx.workforceTeam.findUniqueOrThrow({where:{slug:"mio-solutions-engineering"}});
    await tx.approval.create({data:{title:"Pilot smoke: interne beoordeling",status:"pending",businessUnitId:unit.id,sourceTeamId:team.id}});
    const title="Pilot smoke: opdracht blijft in wachtrij";
    const assignment=await tx.assignment.create({data:{title,teamId:team.id,businessUnitId:unit.id}});
    await tx.runtimeQueue.create({data:{title,teamId:team.id,assignmentId:assignment.id}});
  });
}
main().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>db.$disconnect());

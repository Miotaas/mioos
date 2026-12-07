import type { PrismaClient } from "@prisma/client";
import { assertNotStopped } from "@/lib/governance/emergency-stop";
import { generateOutputContent, resolveOutputType } from "@/lib/workforce/output-generator";
import { assignmentScope, checkQueueDispatch, identifyQueueOwner, type Scope } from "./queue-scope";

function matches(a:Scope|null,b:Scope) { return a?.unitId===b.unitId&&a.teamId===b.teamId&&a.division===b.division; }

/** Internal drafts only. Never invoke legacy global handoffs, pipeline advancement or broad internal-context prompts. */
export async function executeDivisionQueueAssignment(db:PrismaClient, assignmentId:string, scope:Scope) {
  await assertNotStopped();
  const assignment=await db.$transaction(async tx=>{
    const {assignment:a,unit}=await assignmentScope(tx,assignmentId);
    if(!a||!matches(checkQueueDispatch(a.team,a,unit).scope,scope)) throw new Error("Assignment scope changed before execution.");
    const claim=await tx.assignment.updateMany({where:{id:assignmentId,teamId:scope.teamId,businessUnitId:scope.unitId,status:"pending"},
      data:{status:"active",startedAt:new Date()}});
    if(claim.count!==1) throw new Error("Assignment was already claimed.");
    return a;
  });
  const departmentType=assignment.team.departmentType;
  const outputType=resolveOutputType(departmentType);
  const text=await generateOutputContent({
    title:assignment.title,description:assignment.description,priority:assignment.priority,
    departmentType,teamName:assignment.team.name,divisionScoped:true,
  });
  await assertNotStopped();
  await db.$transaction(async tx=>{
    const {assignment:a,unit}=await assignmentScope(tx,assignmentId);
    if(!a||a.status!=="active"||unit?.status!=="active"||unit.autonomyLevel==="off"||a.team.status!=="active"||
      !matches(identifyQueueOwner(a.team,a,unit).scope,scope)) throw new Error("Assignment scope changed during execution.");
    const output=await tx.workforceOutput.create({data:{
      teamId:scope.teamId,ownerTeamId:scope.teamId,businessUnitId:scope.unitId,
      title:a.title,description:text.slice(0,300),content:text,outputType,status:"in_review",
    }});
    // A scoped draft gets a founder review; no legacy rule may advance or send it.
    await tx.approval.create({data:{
      title:`Review: ${a.title}`,status:"pending",riskLevel:"high",decisionType:"founder_decision",
      businessUnitId:scope.unitId,sourceTeamId:scope.teamId,relatedOutputId:output.id,
    }});
    const updated=await tx.assignment.updateMany({where:{id:a.id,status:"active",teamId:scope.teamId,businessUnitId:scope.unitId},data:{status:"review"}});
    if(updated.count!==1) throw new Error("Assignment changed before saving.");
    await tx.assignmentMessage.create({data:{assignmentId:a.id,senderType:"system",content:`Division draft ready for review: ${output.id}.`}});
  });
}

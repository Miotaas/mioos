import type { Prisma } from "@prisma/client";
import { DIVISIONS } from "./organization";
import type { DivisionSlug } from "./organization";

export const QUEUE_SCOPE_ERRORS = {
  noAssignment: "Geen gekoppelde opdracht.",
  differentTeam: "De wachtrij en opdracht wijzen verschillende teams aan.",
  unknownDivision: "Geen herleidbare divisie.",
  wrongTeam: "Het team hoort niet bij deze divisie of rol.",
  dormant: "Deze divisie mag nog geen opdrachten uitvoeren.",
  paused: "De divisie of het team staat niet actief.",
  finished: "De gekoppelde opdracht is niet meer in afwachting.",
  interrupted: "Geen voortgang sinds minstens 15 minuten. Controleer het werk voordat je het opnieuw inplant.",
  failed: "Uitvoering stopte met een fout. Controleer de opdracht voordat je die opnieuw inplant.",
} as const;

export type QueueTeam = { id:string; slug:string; departmentType:string; status:string };
export type QueueAssignment = { teamId:string; businessUnitId:string|null; status:string };
export type QueueUnit = { id:string; slug:string; name:string; status:string; autonomyLevel:string };
export type Scope = { division:DivisionSlug; unitId:string; teamId:string };
export type ScopeCheck = { scope:Scope|null; reason:string|null };

export function registeredDivision(slug: string): slug is DivisionSlug {
  return Object.prototype.hasOwnProperty.call(DIVISIONS,slug);
}
export function identifyQueueOwner(team: QueueTeam, assignment: QueueAssignment|null, unit: QueueUnit|null): ScopeCheck {
  if(!assignment) return {scope:null,reason:QUEUE_SCOPE_ERRORS.noAssignment};
  if(team.id!==assignment.teamId) return {scope:null,reason:QUEUE_SCOPE_ERRORS.differentTeam};
  if(!unit||unit.id!==assignment.businessUnitId||!registeredDivision(unit.slug)) return {scope:null,reason:QUEUE_SCOPE_ERRORS.unknownDivision};
  const match=DIVISIONS[unit.slug].roles.find(role=>team.slug===`${unit.slug}-${role.key}`&&team.departmentType===role.type);
  if(!match) return {scope:null,reason:QUEUE_SCOPE_ERRORS.wrongTeam};
  return {scope:{division:unit.slug,unitId:unit.id,teamId:team.id},reason:null};
}

export function checkQueueDispatch(team: QueueTeam, assignment: QueueAssignment|null, unit: QueueUnit|null): ScopeCheck {
  const identity=identifyQueueOwner(team,assignment,unit);
  if(!identity.scope) return identity;
  // Only Solutions is operational under current founder governance.
  if(identity.scope.division!=="mio-solutions") return {scope:null,reason:QUEUE_SCOPE_ERRORS.dormant};
  if(unit?.status!=="active"||unit.autonomyLevel==="off"||team.status!=="active")
    return {scope:null,reason:QUEUE_SCOPE_ERRORS.paused};
  if(assignment?.status!=="pending") return {scope:null,reason:QUEUE_SCOPE_ERRORS.finished};
  return identity;
}

export async function assignmentScope(tx: Prisma.TransactionClient, assignmentId:string) {
  const assignment=await tx.assignment.findUnique({where:{id:assignmentId},include:{team:true}});
  const unit=assignment?.businessUnitId ? await tx.businessUnit.findUnique({where:{id:assignment.businessUnitId}}) : null;
  return {assignment,unit};
}

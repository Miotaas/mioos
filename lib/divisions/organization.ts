import type { Prisma, PrismaClient } from "@prisma/client";

type Role = { key: string; label: string; type: string };
type Division = { label: string; kind: string; roles: readonly Role[] };

export const DIVISIONS = {
  "mio-solutions": {label:"Mio Solutions",kind:"services",roles:[
    {key:"head",label:"Head of Solutions",type:"executive"},
    {key:"sales-discovery",label:"Sales & Discovery",type:"sales"},
    {key:"engineering",label:"Solutions & Engineering",type:"development"},
    {key:"delivery",label:"Delivery & Support",type:"support"},
  ]},
  "mio-media": {label:"Mio Media",kind:"media",roles:[
    {key:"head",label:"Head of Media",type:"executive"},
    {key:"editorial",label:"Research & Editorial",type:"research"},
    {key:"production",label:"Content Production",type:"content"},
    {key:"distribution",label:"Distribution & Analytics",type:"marketing"},
  ]},
  "mio-commerce": {label:"Mio Commerce",kind:"commerce",roles:[
    {key:"head",label:"Head of Commerce",type:"executive"},
    {key:"market-research",label:"Market Research",type:"research"},
    {key:"product",label:"Product Development",type:"development"},
    {key:"sales-support",label:"Sales & Customer Support",type:"sales"},
  ]},
  "mio-capital": {label:"Mio Capital Lab",kind:"capital",roles:[
    {key:"head",label:"Head of Capital Lab",type:"executive"},
    {key:"research",label:"Research",type:"research"},
    {key:"backtesting",label:"Backtesting & Simulation",type:"development"},
    {key:"risk-review",label:"Risk Review",type:"operations"},
  ]},
} as const satisfies Record<string, Division>;

export type DivisionSlug = keyof typeof DIVISIONS;
type Output = { title: string; content: string; outputType: string; review?: boolean };
const teamSlug = (division: DivisionSlug, role: string) => `${division}-${role}`;
const enabledForRehearsal: ReadonlySet<DivisionSlug> = new Set(["mio-solutions"]);

/** Only the scratch CLI and fixtures use this; it does not migrate or reseed a live database. */
export async function seedRehearsalOrganization(db: PrismaClient) {
  await db.$transaction(async tx => {
    for (const [slug, division] of Object.entries(DIVISIONS) as [DivisionSlug, Division][]) {
      const active = enabledForRehearsal.has(slug);
      await tx.businessUnit.create({data:{
        slug,name:division.label,kind:division.kind,status:active?"active":"paused",autonomyLevel:active?"conservative":"off",budgetCents:0,
      }});
      await tx.workforceTeam.createMany({data:division.roles.map(role=>({
        slug:teamSlug(slug,role.key),name:role.label,departmentType:role.type,status:active?"active":"paused",
      }))});
    }
  });
}

/** Divisional data boundary for the rehearsal. No unscoped department lookup. */
export async function createDivisionDesk(db: PrismaClient | Prisma.TransactionClient, slug: DivisionSlug) {
  if (!enabledForRehearsal.has(slug)) throw new Error("This division is not enabled for rehearsal.");
  const inTransaction = <T>(fn: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> =>
    "$transaction" in db ? db.$transaction(fn) : fn(db);
  const organization: Division = DIVISIONS[slug];
  const ownedSlugs = organization.roles.map(role=>teamSlug(slug,role.key));

  async function requireUnit(tx: Prisma.TransactionClient) {
    const unit = await tx.businessUnit.findUnique({where:{slug}});
    if (!unit || unit.status!=="active" || unit.autonomyLevel==="off") throw new Error("The owning division is not active.");
    return unit;
  }
  async function requireTeam(tx: Prisma.TransactionClient, roleKey: string) {
    const role = organization.roles.find(row=>row.key===roleKey);
    if(!role) throw new Error("Worker role does not belong to this division.");
    const team = await tx.workforceTeam.findUnique({where:{slug:teamSlug(slug,role.key)}});
    if(!team || team.status!=="active" || team.departmentType!==role.type) throw new Error("The assigned team is not active or registered for this role.");
    return team;
  }
  async function ownOutput(tx: Prisma.TransactionClient, unitId: string, id: string) {
    const output = await tx.workforceOutput.findFirst({
      where:{id,businessUnitId:unitId,team:{slug:{in:ownedSlugs},status:"active"}},
      include:{team:{select:{slug:true,departmentType:true}}},
    });
    if(!output || (output.ownerTeamId!==null&&output.ownerTeamId!==output.teamId)) return null;
    const role=organization.roles.find(r=>teamSlug(slug,r.key)===output.team.slug);
    return role?.type===output.team.departmentType ? output : null;
  }

  await requireUnit(db);
  async function writeInternal(role: string, data: Output, inputId?: string) {
    return inTransaction(async tx=>{
      const unit=await requireUnit(tx);
      const team=await requireTeam(tx,role);
      if(inputId && !(await ownOutput(tx,unit.id,inputId))) throw new Error("Handoffs require output from the same division.");
      const assignment=await tx.assignment.create({data:{
        title:data.title,description:"Isolated Solutions rehearsal. No live activity.",teamId:team.id,businessUnitId:unit.id,
        status:data.review?"review":"completed",completedAt:data.review?null:new Date(),
      }});
      const output=await tx.workforceOutput.create({data:{
        title:data.title,content:data.content,outputType:data.outputType,status:data.review?"in_review":"completed",
        teamId:team.id,ownerTeamId:team.id,businessUnitId:unit.id,
      }});
      await tx.assignmentMessage.create({data:{
        assignmentId:assignment.id,senderType:"system",
        content:(inputId?`Input from same division: ${inputId}. `:"")+`Output: ${output.id}.`,
      }});
      return output;
    });
  }

  return {
    readOutput:(id:string)=>inTransaction(async tx=>ownOutput(tx,(await requireUnit(tx)).id,id)),
    write:(role:string,data:Output)=>writeInternal(role,data),
    handoffFrom:(role:string,inputId:string,data:Output)=>writeInternal(role,data,inputId),
    requestFounderReview:(outputId:string)=>inTransaction(async tx=>{
      const unit=await requireUnit(tx);
      const head=await requireTeam(tx,"head");
      const output=await ownOutput(tx,unit.id,outputId);
      if(!output||output.teamId!==head.id||output.status!=="in_review") throw new Error("Founder review must come from this division's head.");
      return tx.approval.create({data:{
        title:"Review fictitious Solutions prototype",description:"Internal rehearsal only. No outbound action or deployment.",
        decisionType:"review_rehearsal_prototype",riskLevel:"high",status:"pending",sourceTeamId:head.id,
        businessUnitId:unit.id,relatedOutputId:output.id,
      }});
    }),
  };
}

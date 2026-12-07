import type {CaseEstimate} from "./solutions-economics";
import type {Stage} from "./solutions-workbench";

export const discoveryFields=[
  ["label","Naam of code van de case",100],
  ["source","Waar en wanneer vertelde de klant dit?",220],
  ["problem","Wat loopt er mis in het huidige werk?",700],
  ["evidence","Welk concreet voorbeeld gaf de klant?",900],
  ["impact","Wat is het gevolg voor de klant?",450],
  ["success","Wanneer is een oplossing voor de klant geslaagd?",450],
  ["questions","Welke belangrijke vragen staan nog open?",700],
] as const;
export type Notes=Record<(typeof discoveryFields)[number][0],string>;
export type Proposal={finishedAt:string;stages:Stage[]};
export type EngineeringOrder={
  caseId:string;revision:number;approvedAt:string;owner:"Solutions · Engineering";
  status:"waiting_for_engineering";scope:string;problem:string;success:string;
  design:string;dependencies:string;acceptanceTests:string;
};
export type DiscoveryCase={
  id:string;revision:number;notes:Notes;confirmed:boolean;updatedAt:string;proposal:Proposal|null;order?:EngineeringOrder|null;estimate?:CaseEstimate|null;
};
export const emptyNotes:Notes={label:"",source:"",problem:"",evidence:"",impact:"",success:"",questions:""};
export const idPattern=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export function getNotes(raw:unknown):Notes|null{
  if(!raw||typeof raw!=="object"||Object.keys(raw).length!==discoveryFields.length)return null;
  const notes={...emptyNotes};
  for(const [key,,limit] of discoveryFields){
    const value=(raw as Record<string,unknown>)[key];
    if(typeof value!=="string"||value.length>limit)return null;
    notes[key]=value.trim();
  }
  return notes.label?notes:null;
}
export function readyForReview(notes:Notes):boolean{
  return [notes.source,notes.problem,notes.evidence,notes.impact,notes.success].every(value=>value.trim().length>0)&&!notes.questions.trim();
}
export function discoveryStory(notes:Notes):string{
  return discoveryFields.filter(([id])=>id!=="label"&&id!=="questions").map(([id,label])=>label+": "+notes[id]).join("\n");
}


export function makeEngineeringOrder(item:DiscoveryCase,scope:unknown,approvedAt:string):EngineeringOrder|null{
  if(!item.confirmed||!readyForReview(item.notes)||!item.proposal||typeof scope!=="string"||scope.length>1000||scope.trim().length<15)return null;
  const engineering=item.proposal.stages.find(stage=>stage.title==="Engineering")?.fields;
  const delivery=item.proposal.stages.find(stage=>stage.title==="Delivery")?.fields;
  if(!engineering?.Oplossing||!engineering.Werkwijze||!engineering.Afhankelijkheden||!delivery?.Acceptatietests)return null;
  return {caseId:item.id,revision:item.revision,approvedAt,owner:"Solutions · Engineering",status:"waiting_for_engineering",scope:scope.trim(),
    problem:item.notes.problem,success:item.notes.success,design:engineering.Oplossing+"\n"+engineering.Werkwijze,
    dependencies:engineering.Afhankelijkheden,acceptanceTests:delivery.Acceptatietests};
}

import type {DiscoveryCase} from "./solutions-discovery";

export type CaseStage="discovery"|"design"|"review"|"engineering";
export function caseStage(item:DiscoveryCase):CaseStage{
  if(!item.confirmed)return "discovery";
  if(!item.proposal)return "design";
  return item.order?"engineering":"review";
}
export const departments:Record<CaseStage,{label:string;owner:string;next:string}>={
  discovery:{label:"Klantvraag onderzoeken",owner:"Sales & Discovery",next:"Open vragen beantwoorden en het klantdoel laten bevestigen."},
  design:{label:"Voorstel uitwerken",owner:"Head of Solutions",next:"Laat het team een intern voorstel maken vanuit de bevestigde vraag."},
  review:{label:"Jouw beslissing",owner:"Oprichter",next:"Kies wat Engineering in de testomgeving mag bouwen."},
  engineering:{label:"Wacht op uitvoering",owner:"Solutions & Engineering",next:"De bouwopdracht staat klaar. Er is nog geen uitvoering gestart."},
};
const priority:Record<CaseStage,number>={review:0,discovery:1,design:2,engineering:3};
export function companyQueue(items:readonly DiscoveryCase[]){
  return [...items].sort((a,b)=>priority[caseStage(a)]-priority[caseStage(b)]||b.updatedAt.localeCompare(a.updatedAt));
}

import type {DiscoveryCase} from "./solutions-discovery";

export type CaseStage="discovery"|"design"|"review"|"engineering"|"sandbox"|"rework"|"delivery"|"tested";
export function caseStage(item:DiscoveryCase):CaseStage{
  if(!item.confirmed)return "discovery";
  if(!item.proposal)return "design";
  if(!item.order)return "review";
  const current=item.deliveryAttempts?.at(-1);
  if(!current)return item.sandboxPrototype?"sandbox":"engineering";
  return current.result?.outcome==="pass"?"tested":current.result?.outcome==="fail"?"rework":"delivery";
}
export const departments:Record<CaseStage,{label:string;owner:string;next:string}>={
  discovery:{label:"Klantvraag onderzoeken",owner:"Sales & Discovery",next:"Open vragen beantwoorden en het klantdoel laten bevestigen."},
  design:{label:"Voorstel uitwerken",owner:"Head of Solutions",next:"Laat het team een intern voorstel maken vanuit de bevestigde vraag."},
  review:{label:"Jouw beslissing",owner:"Oprichter",next:"Kies wat Engineering in de testomgeving mag bouwen."},
  rework:{label:"Terug naar Engineering",owner:"Solutions & Engineering",next:"Verbeter de testversie op basis van het vastgelegde resultaat."},
  delivery:{label:"Wacht op testresultaat",owner:"Delivery & Support",next:"Test deze versie en leg gemeten resultaat en bewijsreferentie vast."},
  tested:{label:"Test geslaagd gemeld",owner:"Head of Solutions",next:"Controleer het testbewijs. Geen klantakkoord of livegang."},
  sandbox:{label:"Interne bouwproef uitgevoerd",owner:"Solutions & Engineering",next:"Bekijk de synthetische testresultaten; een echte Delivery-test staat nog open."},
  engineering:{label:"Wacht op uitvoering",owner:"Solutions & Engineering",next:"De bouwopdracht staat klaar. Er is nog geen uitvoering gestart."},
};
const priority:Record<CaseStage,number>={review:0,rework:1,delivery:2,discovery:3,design:4,engineering:5,sandbox:6,tested:7};
export function companyQueue(items:readonly DiscoveryCase[]){
  return [...items].sort((a,b)=>priority[caseStage(a)]-priority[caseStage(b)]||b.updatedAt.localeCompare(a.updatedAt));
}

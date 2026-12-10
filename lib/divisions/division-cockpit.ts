import type {Opportunity} from "./holding-opportunities";
import type {DivisionSlug} from "./organization";
import type {Scout} from "./solutions-scout";

export type CockpitRow={id:string;title:string;status:string;owner:string;next:string;kind:"opportunity"|"project"|"result";decision:boolean};
export function cockpitRows(division:DivisionSlug,opportunities:Opportunity[],scouts:Scout[]):CockpitRow[]{
  const rows=opportunities.filter(o=>o.division===division).map((o):CockpitRow=>({
    id:o.key,title:o.label,status:o.source.scope==="public-market"?"Openbaar signaal":({
      discovery:"Verkenning",research:"Onderzoek",blocked:"Geblokkeerd",founder_decision:"Besluit nodig",build:"Bouw",delivery:"Test",test_reported:"Test gemeld",plan_ready:"Proefplan klaar"
    }[o.phase]),owner:o.owner,next:o.next,decision:o.needsFounder,
    kind:o.phase==="test_reported"||o.phase==="plan_ready"?"result":o.phase==="build"||o.phase==="delivery"?"project":"opportunity",
  }));
  if(division==="mio-solutions") for(const scout of scouts) if(!scout.handoff)
    rows.push({id:"scout:"+scout.id,title:scout.signal.company,status:"Bedrijfsverkenning",owner:"Sales & Discovery",next:"Onderzoek de vraag; nog geen klantgesprek.",kind:"opportunity",decision:false});
  return rows.sort((a,b)=>Number(b.decision)-Number(a.decision));
}

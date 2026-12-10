import type {DiscoveryCase} from "./solutions-discovery";
import type {LabDivision,LabJob} from "./division-lab";

import {tedNoticeUrl,type MarketSignal} from "./solutions-market-signals";

import type {MarketReview} from "./solutions-market-qualification";

type Division=LabDivision|"mio-solutions";
export type Opportunity={
  key:string;reference:string;division:Division;label:string;revision:number|null;updatedAt:string;
  phase:"discovery"|"research"|"blocked"|"founder_decision"|"build"|"delivery"|"test_reported"|"plan_ready";
  next:string;owner:string;needsFounder:boolean;blockedAt?:string;
  source:{reference:string;observation:string;scope:"internal-pilot"|"public-market";url?:string};
  marketReview?:Omit<MarketReview,"fingerprint">;
  proposedApproach:string|null;reportedResult:string|null;
  indicativePriceCents:number|null;receivedPaymentCents:null;
};

export function solutionsOpportunity(item:DiscoveryCase):Opportunity{
  const result=item.deliveryAttempts?.at(-1)?.result;
  const hasReviewedPlan=!!item.proposal?.acceptancePlan&&item.proposal.acceptancePlan.criterion===item.notes.success;
  let phase:Opportunity["phase"]="discovery",owner="Sales & Discovery",next="Onderzoek de vraag en laat het succescriterium bevestigen.";
  if(item.confirmed){
    phase="research";owner="Head of Solutions";next="Verken alternatieven en bereid een intern voorstel voor.";
    if(item.researchJob?.status==="blocked"){phase="blocked";next="Controleer waarom het onderzoek is gestopt.";}
    else if(item.order){
      phase="build";owner="Engineering";next="Lever een testversie voor de goedgekeurde opdracht.";
      if(result?.outcome==="fail"){next="Verbeter de testversie op basis van het gemelde resultaat.";}
      else if(result?.outcome==="pass"){phase="test_reported";owner="Head of Solutions";next="Controleer het gemelde bewijs; dit is nog geen klantakkoord.";}
      else if(item.deliveryAttempts?.length){phase="delivery";owner="Delivery";next="Test de overgedragen versie tegen het bevestigde klantdoel.";}
      else if(item.sandboxPrototype){next="Interne bouwproef uitgevoerd. Bereid een aparte Delivery-test voor.";}
    }else if(hasReviewedPlan){
      phase="founder_decision";owner="Oprichter";next="Beoordeel het voorstel en bepaal de grens voor de testopdracht.";
    }
  }
  return {key:"mio-solutions:"+item.id+":"+item.revision,reference:item.id,division:"mio-solutions",label:item.notes.label,revision:item.revision,
    updatedAt:item.updatedAt,phase,owner,next,...(phase==="blocked"?{blockedAt:item.researchJob?.changedAt??item.updatedAt}:{}),needsFounder:phase==="founder_decision",
    source:{reference:item.notes.source,observation:item.notes.evidence,scope:"internal-pilot"},
    proposedApproach:item.proposal?.stages.find(stage=>stage.title==="Engineering")?.fields.Oplossing??null,
    reportedResult:result?.observation??null,indicativePriceCents:item.estimate?.priceCents??null,receivedPaymentCents:null};
}

const labNext:Record<LabDivision,string>={
  "mio-media":"Toets of de contentproef aansluit bij het publiekssignaal.",
  "mio-commerce":"Toets de vraag met een omkeerbare validatieproef.",
  "mio-capital":"Beoordeel de opzet van de simulatie en risico’s; geen echte orders.",
};
const labField:Record<LabDivision,string>={
  "mio-media":"Contentproef","mio-commerce":"Validatieproef","mio-capital":"Simulatieplan",
};

export function labOpportunity(job:LabJob):Opportunity{
  const phase=job.status==="ready"?"plan_ready":job.status==="blocked"?"blocked":"research";
  return {key:job.division+":"+job.id,reference:job.id,division:job.division,label:job.source,revision:null,updatedAt:job.changedAt,
    phase,...(phase==="blocked"?{blockedAt:job.changedAt}:{}),owner:job.division==="mio-media"?"Media":job.division==="mio-commerce"?"Commerce":"Capital Lab",
    next:phase==="plan_ready"?labNext[job.division]:phase==="blocked"?(job.qualityIssue??"Bekijk het vastgelopen onderzoek."):"Werk het fictieve signaal uit tot een interne proef.",
    needsFounder:false,source:{reference:job.source,observation:job.signal,scope:"internal-pilot"},
    proposedApproach:job.result?.[labField[job.division]]??null,reportedResult:null,indicativePriceCents:null,receivedPaymentCents:null};
}

export function marketOpportunity(signal:MarketSignal,review?:MarketReview):Opportunity{
  const url=tedNoticeUrl(signal.id);
  const assessment=review?{verdict:review.verdict,reason:review.reason,question:review.question,evidence:review.evidence,method:review.method}:undefined;
  const next=review?.verdict==="investigate"?"Onderzoek of een afgebakende taak bij Solutions past.":review?.verdict==="dismiss"?"Geen vervolgonderzoek voorgesteld.":
    review?"Parkeer totdat de ontbrekende informatie is opgehelderd.":"Nog geen beoordeling; geen gekwalificeerde lead.";
  return {key:"mio-solutions:ted:"+signal.id,reference:signal.id,division:"mio-solutions",label:signal.title,
    revision:null,updatedAt:signal.published,phase:"discovery",owner:"Sales & Discovery",
    next,...(assessment?{marketReview:assessment}:{}),
    needsFounder:false,source:{reference:"EU TED "+signal.id,observation:"Openbare inkoopvraag gepubliceerd op "+signal.published+". Geen bevestigd klantgesprek of koopintentie richting MioOS.",scope:"public-market",...(url?{url}:{})},
    proposedApproach:null,reportedResult:null,indicativePriceCents:null,receivedPaymentCents:null};
}

export const pilotDivisionLabels:Record<Division,string>={"mio-solutions":"Solutions","mio-media":"Media","mio-commerce":"Commerce","mio-capital":"Capital Lab"};
export const pilotDossierId=(item:Opportunity)=>"pilot-dossier-"+item.key;
export function oldestFirst(a:Opportunity,b:Opportunity){
  return (a.blockedAt??a.updatedAt).localeCompare(b.blockedAt??b.updatedAt)||a.key.localeCompare(b.key);
}

export type PilotReviewTarget={id:string;revision:number;kind?:"blocker"};
export function pilotBlockerTarget(item:Opportunity):PilotReviewTarget|null{
  return item.division==="mio-solutions"&&item.source.scope==="internal-pilot"&&
    item.phase==="blocked"&&item.revision!==null
    ?{id:item.reference,revision:item.revision,kind:"blocker"}:null;
}
export function pilotReviewTarget(item:Opportunity):PilotReviewTarget|null{
  return item.division==="mio-solutions"&&item.source.scope==="internal-pilot"&&
    item.phase==="founder_decision"&&item.needsFounder&&item.revision!==null
    ?{id:item.reference,revision:item.revision}:null;
}
export function currentPilotReview(cases:readonly DiscoveryCase[],target:PilotReviewTarget){
  const item=cases.find(row=>row.id===target.id&&row.revision===target.revision);
  if(!item)return null;
  const opportunity=solutionsOpportunity(item);
  return (target.kind==="blocker"?!!pilotBlockerTarget(opportunity):opportunity.needsFounder)?item:null;
}

export function founderOrder(items:readonly Opportunity[]){
  const rank=(item:Opportunity)=>item.needsFounder?0:item.phase==="blocked"?1:item.marketReview?.verdict==="investigate"?2:item.marketReview?.verdict==="dismiss"?4:3;
  return [...items].sort((a,b)=>rank(a)-rank(b)||b.updatedAt.localeCompare(a.updatedAt));
}

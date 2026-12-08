import type {DiscoveryCase} from "./solutions-discovery";

export type DeliveryAttempt={
  id:string;artifactRef:string;handedOffAt:string;
  result:{outcome:"pass"|"fail";observation:string;evidenceRef:string;recordedAt:string}|null;
};
const bounded=(value:unknown,min:number,max:number)=>typeof value==="string"&&value.length<=max&&value.trim().length>=min?value.trim():null;

export function recordDelivery(item:DiscoveryCase,input:Record<string,unknown>,now:string,newId:string){
  const review=item.order?.acceptanceReview;
  if(!item.confirmed||!review||review.criterion!==item.notes.success)return {error:"Keur eerst een bouwopdracht met testplan goed.",status:409} as const;
  const attempts=item.deliveryAttempts??[],current=attempts.at(-1);
  if(input.action==="submit-build"){
    const ref=bounded(input.artifactRef,6,180);
    if(!ref)return {error:"Geef een herkenbare versie- of buildreferentie op.",status:422} as const;
    if(current?.artifactRef===ref)return {case:item,status:200} as const;
    if(current&&current.result?.outcome!=="fail")return {error:"Deze case wacht op Delivery of heeft al een geslaagde test.",status:409} as const;
    if(attempts.length>=10||attempts.some(attempt=>attempt.artifactRef===ref))return {error:"Gebruik een nieuwe referentie. Maximaal tien testversies per caseversie.",status:409} as const;
    const next:DeliveryAttempt={id:newId,artifactRef:ref,handedOffAt:now,result:null};
    return {case:{...item,deliveryAttempts:[...attempts,next]},status:201} as const;
  }

  if(!current||current.id!==input.attemptId)return {error:"Geen passende testversie. Open de huidige case opnieuw.",status:409} as const;
  const {outcome,testPerformed}=input;
  const observation=bounded(input.observation,25,1000),evidenceRef=bounded(input.evidenceRef,6,180);
  if(testPerformed!==true||(outcome!=="pass"&&outcome!=="fail")||!observation||!evidenceRef)
    return {error:"Leg het gemeten resultaat en de bewijsreferentie van de uitgevoerde test vast.",status:422} as const;
  if(current.result){
    const same=current.result.outcome===outcome&&current.result.observation===observation&&current.result.evidenceRef===evidenceRef;
    return same?{case:item,status:200} as const:{error:"Dit resultaat is al vastgelegd.",status:409} as const;
  }
  const next:DeliveryAttempt={...current,result:{outcome,observation,evidenceRef,recordedAt:now}};
  return {case:{...item,deliveryAttempts:[...attempts.slice(0,-1),next]},status:201} as const;
}

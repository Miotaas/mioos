import {emptyNotes, type DiscoveryCase} from "./solutions-discovery";

import type {SiteCheck} from "./solutions-site-check";

export const scoutPrefix="pilot:solutions-scout:v1:";
export type ScoutSignal={company:string;sourceUrl:string;domain:string;observation:string};
export type Scout={id:string;signal:ScoutSignal;mapUrl?:string;siteCheck?:SiteCheck;createdAt:string;handoff:null|{caseId:string;recordedAt:string}};

function text(value:unknown,min:number,max:number){
  return typeof value==="string"&&value.length<=max&&value.trim().length>=min?value.trim():null;
}
function object(input:unknown):Record<string,unknown>{
  return input&&typeof input==="object"&&!Array.isArray(input)?input as Record<string,unknown>:{};
}
export function readScoutSignal(input:unknown):ScoutSignal|null{
  const raw=object(input);
  const company=text(raw.company,2,100),observation=text(raw.observation,15,700),url=text(raw.sourceUrl,9,500);
  if(!company||!observation||!url)return null;
  try{
    const source=new URL(url);
    const domain=source.hostname.replace(/^www\./,"");
    if(source.protocol!=="https:"||source.username||source.password||source.port||!domain.includes(".")||
      !/^[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?\.[a-z][a-z0-9-]+$/.test(domain)||
      /\.(?:local|localhost|test|internal|onion|invalid)$/.test(domain))return null;
    source.search="";source.hash="";
    return {company,observation,sourceUrl:source.href,domain};
  }catch{return null;}
}

export function discussionBrief(signal:ScoutSignal){
  const fact=signal.observation.toLowerCase();
  const opener=/\b(offertes?|aanvraag(?:formulier(?:en)?)?|aanvragen|intake|bestellen|bestelling)\b/.test(fact)
    ?"Wat gebeurt er intern zodra een aanvraag of bestelling binnenkomt, en wie pakt die op?"
    :/\b(afspraak|afspraken|planning|inplannen|reservering)\b/.test(fact)
      ?"Hoe plannen jullie dit werk en hoe geef je last-minute wijzigingen door?"
      :/\b(aanleveren|kwaliteitscontrole|bestanden|documenten)\b/.test(fact)
        ?"Wat gebeurt er tussen de aanlevering en de eerste controle, en wanneer moet iemand terug naar de afzender?"
        :"Hoe loopt het werk achter dit proces vandaag, van binnenkomst tot afronding?";
  return {
    observation:signal.observation,
    assumption:"Dit is wat openbaar zichtbaar is. Het bewijst niet dat het bedrijf een probleem heeft of hulp wil.",
    questions:[
      opener,
      "Kun je de laatste keer noemen dat het werk vastliep, dubbel ging of onnodig tijd kostte? Als dat niet voorkomt, hoeft er niets gebouwd te worden.",
      "Wat was het gevolg, wanneer zou het aantoonbaar beter gaan en zijn er gegevens waarmee we dat mogen toetsen?",
    ],
  };
}

export function firstCase(scout:Scout,input:unknown,now:string):DiscoveryCase|null{
  const raw=object(input);
  const source=text(raw.conversation,12,220),problem=text(raw.problem,12,700),evidence=text(raw.example,15,900),impact=text(raw.impact,5,450);
  const success=raw.success===undefined||raw.success===""?"":text(raw.success,1,450);
  if(raw.conversationHappened!==true||!source||!problem||!evidence||!impact||success===null)return null;
  return {id:scout.id,revision:1,notes:{...emptyNotes,label:scout.signal.company,source,problem,evidence,impact,success,
    questions:success?"Controleer met het bedrijf of dit succescriterium klopt.":"Vraag het bedrijf wanneer een verbetering aantoonbaar geslaagd is."},
    confirmed:false,updatedAt:now,proposal:null,order:null,estimate:null,researchJob:null};
}

import {MANDATES} from "./mandates";

export const LABS={
  "mio-media":{name:"Media",input:"Publiekssignaal of fictieve prestaties",fields:["Invalshoek","Contentproef","Meetpunt"]},
  "mio-commerce":{name:"Commerce",input:"Fictief vraagsignaal of kostenscenario",fields:["Vraagsignaal","Validatieproef","Stopcriterium"]},
  "mio-capital":{name:"Capital Lab",input:"Onderzoekshypothese voor paper trading",fields:["Hypothese","Simulatieplan","Risicocontrole"]},
} as const;
export type LabDivision=keyof typeof LABS;
export type LabJob={
  id:string;division:LabDivision;source:string;signal:string;status:"queued"|"running"|"blocked"|"ready";
  changedAt:string;mandateVersion:number;result?:Record<string,string>;
};
export const labPrefix=(division:LabDivision)=>"pilot:division-lab:v1:"+division+":";
export function isLabDivision(value:unknown):value is LabDivision{
  return typeof value==="string"&&Object.prototype.hasOwnProperty.call(LABS,value);
}
export function enabledLabs(value=process.env.MIOOS_PILOT_LAB_DIVISIONS):LabDivision[]{
  return [...new Set((value??"").split(",").map(x=>x.trim()).filter(isLabDivision))];
}
export function makeLabJob(division:LabDivision,source:unknown,signal:unknown,id:string,now:string):LabJob|null{
  if(typeof source!=="string"||source.length>160||!source.trim()||typeof signal!=="string"||signal.length>1800||signal.trim().length<30)return null;
  return {id,division,source:source.trim(),signal:signal.trim(),status:"queued",changedAt:now,mandateVersion:MANDATES[division].version};
}

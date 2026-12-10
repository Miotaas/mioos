import {MANDATES} from "./mandates";

export const LABS={
  "mio-media":{name:"Media",input:"Publiekssignaal of fictieve prestaties",fields:["Invalshoek","Contentproef","Meetpunt"]},
  "mio-commerce":{name:"Commerce",input:"Fictief vraagsignaal of kostenscenario",fields:["Vraagsignaal","Validatieproef","Stopcriterium"]},
  "mio-capital":{name:"Capital Lab",input:"Onderzoekshypothese voor paper trading",fields:["Hypothese","Simulatieplan","Risicocontrole"]},
} as const;
export type LabDivision=keyof typeof LABS;
export type LabJob={
  id:string;division:LabDivision;source:string;signal:string;status:"queued"|"running"|"blocked"|"ready";
  changedAt:string;mandateVersion:number;result?:Record<string,string>;qualityIssue?:string;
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


// Structural checks only: passing is not independent proof of market demand or performance.
export function checkLabPlan(division:LabDivision,output:Record<string,string>):string|null{
  const fields=LABS[division].fields;
  if(Object.keys(output).length!==fields.length||fields.some(key=>typeof output[key]!=="string"||output[key].trim().length<24||output[key].length>500))return "Niet alle velden bevatten een concreet plan.";
  const values=fields.map(key=>output[key].toLowerCase().replace(/[^\p{L}\p{N}]+/gu," ").trim());
  if(new Set(values).size!==values.length)return "De planvelden herhalen elkaar.";
  const metric=output[fields[2]];
  if(!/\d/.test(metric))return "De meet- of risicogrens bevat geen getal.";
  if(!/\b(?:als|bij|binnen|na|minstens|maximaal|minimaal|onder|boven|meer|minder|ten minste|ten hoogste)\b/i.test(metric))return "De meet- of risicogrens mist een expliciete voorwaarde.";
  return null;
}

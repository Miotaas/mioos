export type LeadTimeSpec={maxMinutes:number;sampleSize:number;minOnTime:number};
export type SandboxPrototype={
  kind:"lead-time-v1";reference:string;criterion:string;builtAt:string;spec:LeadTimeSpec;
  evidence:{expectedPassCount:number;expectedFailCount:number;boundaryIncluded:boolean;emptySampleRejected:boolean;passed:boolean};
};
const whole=(v:unknown,min:number,max:number):v is number=>typeof v==="number"&&Number.isInteger(v)&&v>=min&&v<=max;

export function readLeadTimeSpec(input:unknown):LeadTimeSpec|null{
  if(!input||typeof input!=="object")return null;
  const {maxMinutes,sampleSize,minOnTime}=input as Record<string,unknown>;
  return whole(maxMinutes,1,10080)&&whole(sampleSize,2,200)&&whole(minOnTime,1,sampleSize)?{maxMinutes,sampleSize,minOnTime}:null;
}
export function assessLeadTimes(spec:LeadTimeSpec,minutes:readonly number[]){
  if(minutes.length!==spec.sampleSize||minutes.some(value=>!whole(value,0,525600)))throw new Error("Onjuiste steekproef.");
  const onTime=minutes.filter(value=>value<=spec.maxMinutes).length;
  return {onTime,total:minutes.length,metTarget:onTime>=spec.minOnTime};
}
export function buildLeadTimePrototype(spec:LeadTimeSpec,criterion:string,reference:string,builtAt:string):SandboxPrototype{
  const fixture=(count:number)=>Array.from({length:spec.sampleSize},(_,i)=>i<count?spec.maxMinutes:spec.maxMinutes+1);
  const pass=assessLeadTimes(spec,fixture(spec.minOnTime));
  const fail=assessLeadTimes(spec,fixture(spec.minOnTime-1));
  let emptySampleRejected=false;
  try{assessLeadTimes(spec,[]);}catch{emptySampleRejected=true;}
  const boundaryIncluded=pass.onTime===spec.minOnTime;
  return {kind:"lead-time-v1",reference,criterion,builtAt,spec,evidence:{
    expectedPassCount:pass.onTime,expectedFailCount:fail.onTime,boundaryIncluded,emptySampleRejected,
    passed:pass.metTarget&&!fail.metTarget&&boundaryIncluded&&emptySampleRejected,
  }};
}

export type CaseEstimate={priceCents:number;costCents:number;contributionCents:number;ratePercent:number|null;updatedAt:string};
const MAX_CENTS=100_000_000;

export function parseEuroInput(value:string):number|null{
  const match=/^(\d{1,7})(?:[,.](\d{1,2}))?$/.exec(value.trim());
  if(!match)return null;
  const cents=Number(match[1])*100+Number((match[2]??"").padEnd(2,"0"));
  return cents<=MAX_CENTS?cents:null;
}
export function estimateCase(price:unknown,cost:unknown,updatedAt:string):CaseEstimate|null{
  const valid=(value:unknown):value is number=>typeof value==="number"&&Number.isInteger(value)&&value>=0&&value<=MAX_CENTS;
  if(!valid(price)||!valid(cost))return null;
  const contributionCents=price-cost;
  return {priceCents:price,costCents:cost,contributionCents,ratePercent:price===0?null:Math.round(contributionCents*1000/price)/10,updatedAt};
}

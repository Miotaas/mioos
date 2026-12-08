import {randomUUID} from "node:crypto";
import {prisma} from "@/lib/db";
import {planSolutions,solutionsMandate} from "@/lib/divisions/solutions-workbench";
import {type DiscoveryCase,buildAcceptancePlan,discoveryStory,getNotes,idPattern,makeEngineeringOrder,readyForReview,reviewAcceptance} from "@/lib/divisions/solutions-discovery";

import {buildLeadTimePrototype,readLeadTimeSpec} from "@/lib/divisions/solutions-prototype";
import {recordDelivery} from "@/lib/divisions/solutions-delivery";
import {estimateCase} from "@/lib/divisions/solutions-economics";

export const dynamic="force-dynamic";
export const runtime="nodejs";
const prefix="pilot:solutions-case:v1:";
const json=(value:unknown,status=200)=>Response.json(value,{status,headers:{"Cache-Control":"no-store"}});
const pilot=()=>process.env.MIOOS_PILOT==="true";
const model=()=>process.env.MIOOS_PILOT_LOCAL_MODEL?.match(/^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,80}$/)?.[0];
let running=false;
const validRevision=(value:unknown)=>typeof value==="number"&&Number.isSafeInteger(value)&&value>=1;

export async function GET(){
  if(!pilot()) return json({error:"Niet beschikbaar."},404);
  try{
    const rows=await prisma.systemConfig.findMany({where:{key:{startsWith:prefix}},orderBy:{updatedAt:"desc"},take:50});
    return json({enabled:!!model(),cases:rows.map(row=>JSON.parse(row.value) as DiscoveryCase)});
  }catch{return json({error:"De klantcases konden niet worden geladen."},503);}
}

export async function POST(request:Request){
  if(!pilot())return json({error:"Niet beschikbaar."},404);
  if(request.headers.get("sec-fetch-site")!=="same-origin"||request.headers.get("x-mioos-pilot-action")!=="solutions-workbench")
    return json({error:"Ongeldige aanvraag."},403);
  if(request.headers.get("content-type")?.split(";")[0]!=="application/json"||!request.body)
    return json({error:"Gebruik het caseformulier."},400);
  let input:Record<string,unknown>;
  try{
    const reader=request.body.getReader();
    const decoder=new TextDecoder("utf-8",{fatal:true});
    let size=0,raw="";
    for(;;){
      const {done,value}=await reader.read();
      if(done)break;
      size+=value.byteLength;
      if(size>18000){await reader.cancel();return json({error:"De klantcase is te lang."},413);}
      raw+=decoder.decode(value,{stream:true});
    }
    input=JSON.parse(raw+decoder.decode());
    if(!input||typeof input!=="object"||Array.isArray(input))throw new Error();
  }catch{return json({error:"Ongeldige klantcase."},400);}
  const {action,id,revision}=input;
  if(action!=="save"&&action!=="propose"&&action!=="approve-build"&&action!=="estimate"&&action!=="submit-build"&&action!=="record-test"&&action!=="run-sandbox-prototype")return json({error:"Ongeldige stap."},400);
  if(id!==undefined&&(typeof id!=="string"||!idPattern.test(id)||!validRevision(revision)))
    return json({error:"Ongeldige caseversie."},400);
  if(id===undefined&&(action!=="save"||revision!==undefined))return json({error:"Sla eerst de klantcase op."},400);
  const caseId=typeof id==="string"?id:randomUUID();
  const key=prefix+caseId;
  try{
    const row=typeof id==="string"?await prisma.systemConfig.findUnique({where:{key}}):null;
    const saved=row?JSON.parse(row.value) as DiscoveryCase:null;
    if(id!==undefined&&!saved)return json({error:"Klantcase niet gevonden."},404);
    if(saved&&saved.revision!==revision)return json({error:"De case is gewijzigd. Vernieuw de pagina."},409);

    if(action==="save"){
      const notes=getNotes(input.notes);
      if(!notes||typeof input.confirmed!=="boolean")return json({error:"Geef de case een naam en controleer de velden."},400);
      if(input.confirmed&&!readyForReview(notes))return json({error:"Leg eerst bron, voorbeeld, gevolgen en succescriterium vast. Los de blokkerende vragen op."},422);
      if(saved&&saved.confirmed===input.confirmed&&JSON.stringify(saved.notes)===JSON.stringify(notes))return json({case:saved});
      const next:DiscoveryCase={id:caseId,revision:(saved?.revision??0)+1,notes,confirmed:input.confirmed,updatedAt:new Date().toISOString(),proposal:null,order:null,estimate:null};
      const value=JSON.stringify(next);
      if(row){
        if(!(await prisma.systemConfig.updateMany({where:{key,value:row.value},data:{value}})).count)
          return json({error:"De case is gewijzigd. Vernieuw de pagina."},409);
      }else{
        const created=await prisma.$transaction(async tx=>{
          const count=await tx.systemConfig.count({where:{key:{startsWith:prefix}}});
          if(count>=50)return false;
          await tx.systemConfig.create({data:{key,value}});return true;
        });
        if(!created)return json({error:"De pilot ondersteunt maximaal 50 klantcases."},409);
      }
      return json({case:next},saved?200:201);
    }

    if(!row||!saved?.confirmed||!readyForReview(saved.notes))return json({error:"Bevestig eerst de klantvraag en het succescriterium."},409);
    if(action==="run-sandbox-prototype"){
      if(saved.order?.acceptanceReview?.criterion!==saved.notes.success||saved.deliveryAttempts?.length)
        return json({error:"Deze proef vraagt een goedgekeurde opdracht, zonder bestaande Delivery-pogingen."},409);
      const spec=readLeadTimeSpec(input.spec);
      if(!spec||input.matchesCustomerGoal!==true)
        return json({error:"Vul de meetgrens en steekproef in en vergelijk ze met het bevestigde klantdoel."},422);
      if(saved.sandboxPrototype){
        if(JSON.stringify(saved.sandboxPrototype.spec)===JSON.stringify(spec))return json({case:saved});
        return json({error:"Deze caseversie heeft al een opgebouwde en geteste proef."},409);
      }
      // Only a reviewed, allowlisted recipe runs. Never execute model output or user-provided code.
      const sandboxPrototype=buildLeadTimePrototype(spec,saved.notes.success,"sandbox-"+randomUUID(),new Date().toISOString());
      const next={...saved,sandboxPrototype};
      if(!(await prisma.systemConfig.updateMany({where:{key,value:row.value},data:{value:JSON.stringify(next)}})).count)
        return json({error:"De case is intussen gewijzigd. Vernieuw de pagina."},409);
      return json({case:next},201);
    }
    if(action==="submit-build"||action==="record-test"){
      if(saved.sandboxPrototype&&input.artifactRef===saved.sandboxPrototype.reference)
        return json({error:"Dit is intern testbewijs op fictieve data, geen Delivery-testversie."},409);
      const result=recordDelivery(saved,input,new Date().toISOString(),randomUUID());
      if("error" in result)return json({error:result.error},result.status);
      if(result.status===201&&!(await prisma.systemConfig.updateMany({where:{key,value:row.value},data:{value:JSON.stringify(result.case)}})).count)
        return json({error:"De case is intussen gewijzigd. Vernieuw de pagina."},409);
      return json({case:result.case},result.status);
    }
    if(action==="estimate"){
      if(!saved.proposal)return json({error:"Maak eerst een intern voorstel voor deze klantcase."},409);
      const estimate=estimateCase(input.priceCents,input.costCents,new Date().toISOString());
      if(!estimate)return json({error:"Geef geldige eurobedragen op voor prijs en kosten."},422);
      const next={...saved,estimate};
      const updated=await prisma.systemConfig.updateMany({where:{key,value:row.value},data:{value:JSON.stringify(next)}});
      if(!updated.count)return json({error:"De case is intussen gewijzigd. Vernieuw de pagina."},409);
      return json({case:next});
    }
    if(action==="approve-build"){
      if(!saved.proposal)return json({error:"Maak en beoordeel eerst het voorstel."},409);
      if(input.approved!==true)return json({error:"Bevestig eerst de afbakening voor de testomgeving."},400);
      const now=new Date().toISOString();
      const review=input.testPlanReviewed===true?reviewAcceptance(saved,input.testMethod,input.testEvidence,now):null;
      if(!review)return json({error:"Leg eerst vast hoe je het klantdoel meet en welk bewijs Delivery moet opleveren."},422);
      const order=makeEngineeringOrder(saved,input.scope,now,review);
      if(!order)return json({error:"Geef een afbakening van 15 tot 1.000 tekens en controleer het voorstel."},422);
      const matches=(other:typeof order|null|undefined)=>other?.scope===order.scope&&
        other.acceptanceReview?.method===review.method&&other.acceptanceReview?.evidence===review.evidence;
      if(saved.order){
        if(matches(saved.order))return json({case:saved});
        return json({error:"Deze versie heeft al een bouwopdracht. Bewerk en bevestig de case voor een nieuw voorstel."},409);
      }
      const next={...saved,order};
      const updated=await prisma.systemConfig.updateMany({where:{key,value:row.value},data:{value:JSON.stringify(next)}});
      if(!updated.count){
        const fresh=await prisma.systemConfig.findUnique({where:{key}});
        const item=fresh?JSON.parse(fresh.value) as DiscoveryCase:null;
        if(item?.revision===saved.revision&&matches(item.order))return json({case:item});
        return json({error:"De case is intussen gewijzigd. Vernieuw de pagina."},409);
      }
      return json({case:next},201);
    }
    if(saved.proposal?.acceptancePlan||saved.order)return json({case:saved});
    const localModel=model();
    if(!localModel)return json({error:"Er is geen lokaal AI-model ingesteld."},503);
    if(running)return json({error:"Er loopt al een voorstelronde."},409);
    running=true;
    try{
      const deadline=AbortSignal.timeout(90000);
      const stages=await planSolutions(discoveryStory(saved.notes),async(system,prompt,format)=>{
        const response=await fetch("http://127.0.0.1:11434/api/chat",{
          method:"POST",redirect:"error",cache:"no-store",signal:deadline,
          headers:{"content-type":"application/json"},
          body:JSON.stringify({model:localModel,stream:false,format,options:{num_predict:850,temperature:0.1},
            messages:[{role:"system",content:system},{role:"user",content:prompt}]}),
        });
        if(!response.ok)throw new Error("Local model unavailable");
        const data=await response.json();
        if(typeof data.message?.content!=="string"||data.message.content.length>10000)throw new Error("Invalid local response");
        return data.message.content;
      });
      const next={...saved,proposal:{finishedAt:new Date().toISOString(),stages,mandateVersion:solutionsMandate.version,acceptancePlan:buildAcceptancePlan(saved.notes,stages)}};
      const updated=await prisma.systemConfig.updateMany({where:{key,value:row.value},data:{value:JSON.stringify(next)}});
      if(!updated.count)return json({error:"De case is intussen gewijzigd. Bevestig de nieuwe versie."},409);
      return json({case:next},201);
    }finally{running=false;}
  }catch{
    return json({error:"Kon deze stap niet afronden. Bestaande klantcases blijven bewaard."},503);
  }
}

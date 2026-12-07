import {inspectReservation} from "@/lib/divisions/reservation-check";

export const dynamic="force-dynamic";
const json=(value:unknown,status=200)=>Response.json(value,{status,headers:{"Cache-Control":"no-store"}});
const pilot=()=>process.env.MIOOS_PILOT==="true";
export function GET(){return pilot()?json({enabled:true}):json({error:"Niet beschikbaar."},404);}
export async function POST(request:Request){
  if(!pilot())return json({error:"Niet beschikbaar."},404);
  if(request.headers.get("sec-fetch-site")!=="same-origin"||request.headers.get("x-mioos-pilot-action")!=="reservation-check")
    return json({error:"Ongeldige proefaanvraag."},403);
  if(!request.body||request.headers.get("content-type")?.split(";")[0]!=="application/json")
    return json({error:"Gebruik het reserveringsformulier."},400);
  const reader=request.body.getReader(),decoder=new TextDecoder("utf-8",{fatal:true});
  let bytes=0,raw="";
  try{
    for(;;){
      const {done,value}=await reader.read();
      if(done)break;
      bytes+=value.byteLength;
      if(bytes>44000){await reader.cancel();return json({error:"De invoer is te groot."},413);}
      raw+=decoder.decode(value,{stream:true});
    }
    const input=JSON.parse(raw+decoder.decode());
    return json({result:inspectReservation(input)});
  }catch(error){
    return json({error:error instanceof SyntaxError?"Ongeldige formulierinvoer.":error instanceof Error?error.message:"Ongeldige invoer."},422);
  }
}

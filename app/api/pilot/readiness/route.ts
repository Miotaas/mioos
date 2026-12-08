import {prisma} from "@/lib/db";
import {pilotReadiness} from "@/lib/divisions/pilot-readiness";

export const dynamic="force-dynamic";
export async function GET(){
  const headers={"Cache-Control":"no-store"};
  if(process.env.MIOOS_PILOT!=="true")return Response.json({},{status:404,headers});
  try{return Response.json({divisions:await pilotReadiness(prisma)},{headers});}
  catch{return Response.json({error:"Pilotstatus niet beschikbaar."},{status:503,headers});}
}

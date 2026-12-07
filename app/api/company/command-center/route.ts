import { founderSnapshot } from "@/lib/founder-dashboard/snapshot";

export const dynamic = "force-dynamic";
export async function GET() {
  const headers={"Cache-Control":"no-store"};
  try {
    return Response.json(await founderSnapshot(),{headers});
  } catch {
    return Response.json({error:"Het overzicht is tijdelijk niet beschikbaar."},{status:503,headers});
  }
}

import { NextRequest, NextResponse } from "next/server";
import { getEmergencyStopState, setAutonomyPaused } from "@/lib/governance/emergency-stop";
import { auditLog } from "@/lib/auditLog";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const state = await getEmergencyStopState();
    return NextResponse.json({ paused: state !== "running", state });
  } catch {
    return NextResponse.json({ error: "Failed to read autonomy status" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const body: unknown = await req.json().catch(() => null);
    if (!body || typeof body !== "object" || !("paused" in body) || typeof body.paused !== "boolean") {
      return NextResponse.json({ error: "paused must be an explicit boolean" }, { status: 400 });
    }
    const { paused } = body;
    await setAutonomyPaused(paused);
    await auditLog("system", "autonomy", paused ? "autonomy_paused" : "autonomy_resumed", {
      timestamp: new Date().toISOString(),
    });
    return NextResponse.json({ paused });
  } catch {
    return NextResponse.json({ error: "Failed to update autonomy status" }, { status: 500 });
  }
}

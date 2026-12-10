export const dynamic = "force-dynamic";

import { prisma } from "@/lib/db";
import { getEmergencyStopState } from "@/lib/governance/emergency-stop";

export async function GET() {
  // Database connectivity
  let dbOk = false;
  try {
    await prisma.$queryRaw`SELECT 1`;
    dbOk = true;
  } catch {
    dbOk = false;
  }

  // Auth configuration (all three required secrets present)
  const authConfigured =
    Boolean(process.env.MIOOS_USERNAME) &&
    Boolean(process.env.MIOOS_PASSWORD) &&
    Boolean(process.env.SESSION_SECRET);

  // Scheduler: active in production or when explicitly enabled
  const schedulerEnabled =
    process.env.MIOOS_PILOT !== "true" && (
      process.env.NODE_ENV === "production" ||
      process.env.ENABLE_SCHEDULE_RUNNER === "true"
    );

  const autonomyState = dbOk ? await getEmergencyStopState() : "unverified";

  // Agent runtime: count active agents
  let activeAgents = 0;
  if (dbOk) {
    try {
      activeAgents = await prisma.agent.count({ where: { status: "active" } });
    } catch {
      activeAgents = 0;
    }
  }

  const overallStatus = dbOk ? "ok" : "degraded";

  return Response.json({
    status: overallStatus,
    version: process.env.npm_package_version ?? "0.1.0",
    timestamp: new Date().toISOString(),
    db: { ok: dbOk },
    auth: { configured: authConfigured },
    scheduler: { enabled: schedulerEnabled },
    autonomy: { paused: autonomyState !== "running", state: autonomyState },
    agents: { active: activeAgents },
  });
}

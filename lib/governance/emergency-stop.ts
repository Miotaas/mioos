import { prisma } from "@/lib/db";

const KEY = "autonomy_paused";
export type StopState = "running" | "paused" | "unverified";

export class EmergencyStopError extends Error {
  constructor(readonly state: Exclude<StopState, "running">) {
    super(state === "paused" ? "Emergency Stop is active." : "Emergency Stop state could not be verified.");
    this.name = "EmergencyStopError";
  }
}

/** Only explicit false permits business traffic. Never cache this read. */
export async function getEmergencyStopState(): Promise<StopState> {
  if (process.env.MIOOS_PILOT === "true") return "paused";
  try {
    const config = await prisma.systemConfig.findUnique({ where: { key: KEY } });
    if (config?.value === "true") return "paused";
    if (config?.value === "false") return "running";
    return "unverified";
  } catch {
    return "unverified";
  }
}

export async function setAutonomyPaused(paused: boolean): Promise<void> {
  await prisma.systemConfig.upsert({
    where: { key: KEY }, update: { value: String(paused) }, create: { key: KEY, value: String(paused) },
  });
}

export async function isAutonomyPaused(): Promise<boolean> {
  return (await getEmergencyStopState()) !== "running";
}

export async function assertNotStopped(): Promise<void> {
  const state = await getEmergencyStopState();
  if (state !== "running") throw new EmergencyStopError(state);
}

/** Business transport boundary, including paid and authenticated reads. */
export async function businessFetch(...args: Parameters<typeof fetch>): Promise<Response> {
  await assertNotStopped();
  return fetch(...args);
}

export async function emergencyStopRefusal(): Promise<Response | null> {
  const state = await getEmergencyStopState();
  if (state === "running") return null;
  return Response.json({ error: new EmergencyStopError(state).message, code: "EMERGENCY_STOP", state }, { status: 423 });
}

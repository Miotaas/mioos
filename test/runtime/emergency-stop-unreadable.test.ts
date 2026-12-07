import { expect, it, vi } from "vitest";
import { prisma } from "@/lib/db";
import { getEmergencyStopState } from "@/lib/governance/emergency-stop";
import { getAIProvider } from "@/lib/ai/provider";
import { getPaymentProvider } from "@/lib/providers";

// Isolated in its own Vitest worker: Prisma delegates are proxies.
it("blocks business tools and a full worker tick when the stop read fails", async () => {
  vi.stubEnv("AI_PROVIDER", "claude");
  vi.stubEnv("ANTHROPIC_API_KEY", "fixture");
  vi.stubEnv("SERPER_API_KEY", "fixture");
  vi.stubEnv("STRIPE_SECRET_KEY", "fixture");
  vi.stubEnv("EMAIL_IMAP_HOST", undefined);
  vi.stubEnv("MIOOS_SAFETY_DISCORD_WEBHOOK", undefined);
  vi.stubEnv("MIOOS_SAFETY_NTFY_URL", undefined);
  vi.spyOn(prisma.systemConfig, "findUnique").mockRejectedValue(new Error("fixture DB read failure"));

  expect(await getEmergencyStopState()).toBe("unverified");
  await expect(getPaymentProvider().getPaymentStatus("invoice", "in_fixture")).rejects.toMatchObject({name: "EmergencyStopError", state: "unverified"});
  await expect(getAIProvider().generate("fixture")).rejects.toMatchObject({name: "EmergencyStopError", state: "unverified"});

  const { runRuntimeLoop } = await import("../../runtime/runtime-loop");
  const { prisma: runtimeDb } = await import("../../runtime/db");
  try {
    await runRuntimeLoop();
    expect(await prisma.runtimeState.findUnique({where: {key: "runtime:loopCount"}})).toMatchObject({value: "1"});
    expect(await prisma.searchResearch.count()).toBe(0);
  } finally {
    await runtimeDb.$disconnect();
  }
});

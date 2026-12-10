import { prisma } from "@/lib/db";

export class StripeModeBlockedError extends Error {
  constructor() {
    super("Stripe is not set to approval_required");
    this.name = "StripeModeBlockedError";
  }
}

/** Missing, unknown or unreadable configuration never authorizes a send. */
export async function allowsApprovedStripe(): Promise<boolean> {
  try {
    const config = await prisma.connectorConfig.findUnique({
      where: { slug: "stripe" },
      select: { mode: true },
    });
    return config?.mode === "approval_required";
  } catch {
    return false;
  }
}

export async function assertApprovedStripeMode(): Promise<void> {
  if (!(await allowsApprovedStripe())) throw new StripeModeBlockedError();
}

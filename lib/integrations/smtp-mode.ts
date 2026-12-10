import { prisma } from "@/lib/db";

export class SmtpModeBlockedError extends Error {
  constructor() {
    super("SMTP is not set to approval_required");
    this.name = "SmtpModeBlockedError";
  }
}

/** Missing, unknown or unreadable configuration never authorizes a send. */
export async function allowsApprovedSmtp(): Promise<boolean> {
  try {
    const config = await prisma.connectorConfig.findUnique({
      where: { slug: "smtp" },
      select: { mode: true },
    });
    return config?.mode === "approval_required";
  } catch {
    return false;
  }
}

export async function assertApprovedSmtpMode(): Promise<void> {
  if (!(await allowsApprovedSmtp())) throw new SmtpModeBlockedError();
}

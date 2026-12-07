import { afterEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/db";
import { scheduleFollowups } from "@/lib/actions/followup-scheduler";

describe("follow-up scheduler (drafting only)", () => {
  afterEach(async () => {
    await prisma.emailDraft.deleteMany();
    await prisma.approval.deleteMany();
    vi.useRealTimers();
  });

  async function draft(email: string, ageDays: number, status = "sent") {
    return prisma.emailDraft.create({
      data: {
        title: "Test", subject: "Test", body: "Test", recipientEmail: email, status,
        updatedAt: new Date(Date.now() - ageDays * 86_400_000),
      },
    });
  }

  it("only queues stale outreach and makes a separate pending approval", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const recent = await draft("recent@example.test", 2);
    const stale = await draft("stale@example.test", 4);
    expect(await scheduleFollowups()).toEqual({ scanned: 1, queued: 1, closed: 0 });
    const created = await prisma.emailDraft.findFirstOrThrow({ where: { status: "draft" } });
    expect(created.recipientEmail).toBe("stale@example.test");
    expect(await prisma.approval.findUnique({ where: { id: created.sourceApprovalId! } }))
      .toMatchObject({ status: "pending", decisionType: "approve_outreach" });
    expect(await prisma.emailDraft.findUnique({ where: { id: recent.id } })).toMatchObject({ status: "sent" });
    expect(await prisma.emailDraft.findUnique({ where: { id: stale.id } })).toMatchObject({ status: "followed_up" });
    expect((await scheduleFollowups()).queued).toBe(0);
  });

  it("closes outreach after the initial send and two prior follow-ups", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const email = "capped@example.test";
    await draft(email, 9, "followed_up");
    await draft(email, 6, "followed_up");
    const last = await draft(email, 4);
    expect(await scheduleFollowups()).toEqual({ scanned: 1, queued: 0, closed: 1 });
    expect(await prisma.emailDraft.findUnique({ where: { id: last.id } })).toMatchObject({ status: "closed_no_reply" });
    expect(await prisma.approval.count()).toBe(0);
  });
});

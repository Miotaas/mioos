/**
 * Phase 0 item 1 — pinning tests for processOutboundEmail (lib/actions/executor.ts).
 *
 * These pin the approval gate and the send-once claim as they behave today.
 * They must not be weakened to make them pass: a failure here is a
 * production defect, not a test problem.
 */
import { beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db";
import { PATCH } from "@/app/api/drafts/[id]/route";
import { processOutboundEmail } from "@/lib/actions/executor";
import { setEmailProviderForTesting } from "@/lib/providers";
import { FakeEmailProvider } from "../fakes/fake-email-provider";

type ApprovalStatus = "pending" | "approved" | "rejected" | "auto_approved";

async function seedOutreach(status: ApprovalStatus, recipientEmail: string) {
  const approval = await prisma.approval.create({
    data: {
      title: `Outreach to ${recipientEmail}`,
      status,
      decisionType: "approve_outreach",
      approvedAt: status === "approved" ? new Date() : null,
    },
  });
  const draft = await prisma.emailDraft.create({
    data: {
      title: `Draft for ${recipientEmail}`,
      subject: "Your website lead flow",
      body: "Hello — test body.",
      recipientEmail,
      status: "draft",
      sourceApprovalId: approval.id,
    },
  });
  return { approval, draft };
}

async function resetTables() {
  await prisma.actionResult.deleteMany();
  await prisma.executionHistory.deleteMany();
  await prisma.emailDraft.deleteMany();
  await prisma.approval.deleteMany();
  await prisma.connectorConfig.upsert({ where: {slug: "smtp"}, create: {slug: "smtp", mode: "approval_required"}, update: {mode: "approval_required"} });
}

describe("processOutboundEmail — approval gate", () => {
  let email: FakeEmailProvider;

  beforeEach(async () => {
    await resetTables();
    email = new FakeEmailProvider();
    setEmailProviderForTesting(email);
  });

  it.each([null, "disabled", "draft_only", "autonomous_limited", "unknown"])(
    "keeps approved mail pending when SMTP mode is %s",
    async mode => {
      const { draft } = await seedOutreach("approved", "mode@example.test");
      if (mode === null) await prisma.connectorConfig.delete({ where: { slug: "smtp" } });
      else await prisma.connectorConfig.update({ where: { slug: "smtp" }, data: { mode } });

      expect(await processOutboundEmail()).toMatchObject({ sent: 0, failed: 0 });
      expect(email.sends).toHaveLength(0);
      expect(await prisma.executionHistory.count()).toBe(0);
      expect(await prisma.emailDraft.findUniqueOrThrow({ where: { id: draft.id } })).toMatchObject({ status: "draft" });

      await prisma.connectorConfig.upsert({ where: { slug: "smtp" }, create: { slug: "smtp", mode: "approval_required" }, update: { mode: "approval_required" } });
      expect((await processOutboundEmail()).sent).toBe(1);
    }
  );

  it("leaves the next approved draft pending when SMTP is disabled mid-batch", async () => {
    const first = await seedOutreach("approved", "first@example.test");
    const second = await seedOutreach("approved", "second@example.test");
    await prisma.emailDraft.update({ where: { id: first.draft.id }, data: { createdAt: new Date(0) } });
    setEmailProviderForTesting({
      id: "fixture",
      isConfigured: () => true,
      send: async msg => {
        const result = await email.send(msg);
        await prisma.connectorConfig.update({ where: { slug: "smtp" }, data: { mode: "disabled" } });
        return result;
      },
    });

    expect(await processOutboundEmail()).toMatchObject({ sent: 1, failed: 0 });
    expect(email.sends.map(msg => msg.to)).toEqual(["first@example.test"]);
    expect(await prisma.emailDraft.findUniqueOrThrow({ where: { id: second.draft.id } })).toMatchObject({ status: "draft" });
  });

  it("sends a draft whose approval is approved", async () => {
    const { approval, draft } = await seedOutreach("approved", "approved@example.test");

    const summary = await processOutboundEmail();

    expect(summary.sent).toBe(1);
    expect(email.sends).toHaveLength(1);
    expect(email.sends[0]).toMatchObject({
      to: "approved@example.test",
      subject: "Your website lead flow",
      text: "Hello — test body.",
    });
    expect((await prisma.emailDraft.findUniqueOrThrow({ where: { id: draft.id } })).status).toBe("sent");
    const result = await prisma.actionResult.findUniqueOrThrow({ where: { approvalId: approval.id } });
    expect(result.status).toBe("sent");
    const history = await prisma.executionHistory.findMany({ where: { approvalId: approval.id } });
    expect(history).toHaveLength(1);
    expect(history[0].status).toBe("executed");
  });

  it.each<ApprovalStatus>(["pending", "rejected", "auto_approved"])(
    "does not send a draft whose approval is %s",
    async (status) => {
      const { approval, draft } = await seedOutreach(status, `${status}@example.test`);

      const summary = await processOutboundEmail();

      expect(summary.sent).toBe(0);
      expect(summary.scanned).toBe(0);
      expect(email.sends).toHaveLength(0);
      expect((await prisma.emailDraft.findUniqueOrThrow({ where: { id: draft.id } })).status).toBe("draft");
      expect(await prisma.executionHistory.count({ where: { approvalId: approval.id } })).toBe(0);
      expect(await prisma.actionResult.count({ where: { approvalId: approval.id } })).toBe(0);
    },
  );

  it("does not send an email linked to an unrelated approval", async () => {
    const { approval } = await seedOutreach("approved", "wrong-type@example.test");
    await prisma.approval.update({ where: { id: approval.id }, data: { decisionType: "approve_invoice" } });
    expect((await processOutboundEmail()).sent).toBe(0);
    expect(email.sends).toHaveLength(0);
  });

  it("holds an ambiguous provider failure and refuses to requeue it", async () => {
    const { draft } = await seedOutreach("approved", "ambiguous@example.test");
    let attempts = 0;
    setEmailProviderForTesting({
      id: "ambiguous-fixture",
      isConfigured: () => true,
      send: async () => { attempts++; throw new Error("Connection lost after send"); },
    });
    expect((await processOutboundEmail()).failed).toBe(1);
    expect((await processOutboundEmail()).sent).toBe(0);
    const response = await PATCH(new Request("https://example.test", { method: "PATCH", body: JSON.stringify({ draftType: "email", status: "draft" }) }) as never, { params: Promise.resolve({ id: draft.id }) });
    expect(response.status).toBe(409);
    expect(attempts).toBe(1);
  });

  it("does not allow altering approved draft content", async () => {
    const { draft } = await seedOutreach("approved", "approved-edit@example.test");
    const result = await PATCH(new Request("https://example.test", { method: "PATCH", body: JSON.stringify({ draftType: "email", content: "Changed after approval" }) }) as never, { params: Promise.resolve({ id: draft.id }) });
    expect(result.status).toBe(409);
    expect((await prisma.emailDraft.findUniqueOrThrow({ where: { id: draft.id } })).body).toBe(draft.body);
  });

  it("drains approved mail behind more pending drafts than fit in a batch", async () => {
    for (let i = 0; i < 101; i++) {
      await seedOutreach("pending", `waiting-${i}@example.test`);
    }
    await seedOutreach("approved", "eligible@example.test");

    expect(await processOutboundEmail()).toEqual({ scanned: 1, sent: 1, skipped: 0, failed: 0 });
    expect(email.sends.map((s) => s.to)).toEqual(["eligible@example.test"]);
    expect(await prisma.emailDraft.count({ where: { status: "draft" } })).toBe(101);
  });

  it("sends only the approved draft when approved and unapproved drafts are mixed", async () => {
    await seedOutreach("pending", "pending-mix@example.test");
    await seedOutreach("approved", "approved-mix@example.test");
    await seedOutreach("rejected", "rejected-mix@example.test");
    await seedOutreach("auto_approved", "auto-mix@example.test");

    await processOutboundEmail();

    expect(email.sends.map((s) => s.to)).toEqual(["approved-mix@example.test"]);
  });
});

describe("processOutboundEmail — send-once under concurrency", () => {
  it("two concurrent invocations send each approved draft exactly once", async () => {
    await resetTables();
    // A small send delay makes the two invocations interleave: both read the
    // same candidate drafts before either has finished sending.
    const email = new FakeEmailProvider({ sendDelayMs: 20 });
    setEmailProviderForTesting(email);

    const recipients = Array.from({ length: 5 }, (_, i) => `concurrent-${i}@example.test`);
    const seeded = [];
    for (const r of recipients) seeded.push(await seedOutreach("approved", r));

    const [a, b] = await Promise.all([processOutboundEmail(), processOutboundEmail()]);

    // Exactly one real send per draft.
    for (const r of recipients) {
      expect(email.sendsTo(r), `sends to ${r}`).toHaveLength(1);
    }
    expect(email.sends).toHaveLength(recipients.length);
    expect(a.sent + b.sent).toBe(recipients.length);

    // Exactly one execution attempt and one result per approval; every draft ends sent.
    for (const { approval, draft } of seeded) {
      expect(await prisma.executionHistory.count({ where: { approvalId: approval.id } })).toBe(1);
      expect(await prisma.actionResult.count({ where: { approvalId: approval.id } })).toBe(1);
      expect((await prisma.emailDraft.findUniqueOrThrow({ where: { id: draft.id } })).status).toBe("sent");
    }
  });
});

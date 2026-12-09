import { afterEach, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { prisma } from "@/lib/db";
import { isAutonomyPaused, setAutonomyPaused } from "@/lib/autonomy";
import { processOutboundEmail } from "@/lib/actions/executor";
import { processApprovedInvoices, raiseInvoiceApproval } from "@/lib/actions/invoice-executor";
import { processApprovedSubscriptions, raiseSubscriptionApproval } from "@/lib/actions/subscription-executor";
import { setEmailProviderForTesting } from "@/lib/providers";
import { FakeEmailProvider } from "../fakes/fake-email-provider";
import { fakeHttp, fakeJson } from "../fakes/http";

const imap = vi.hoisted(() => ({ read: vi.fn() }));
vi.mock("imapflow", () => ({
  ImapFlow: class {
    async connect() { imap.read(); }
    async getMailboxLock() { return { release() {} }; }
    async search() { return []; }
    async logout() {}
  },
}));

afterEach(async () => {
  vi.restoreAllMocks();
  imap.read.mockReset();
  await prisma.executionHistory.deleteMany();
  await prisma.actionResult.deleteMany();
  await prisma.emailDraft.deleteMany();
  await prisma.connectorConfig.deleteMany({where: {slug: {in: ["smtp", "stripe"]}}});
  await prisma.approval.deleteMany();
  await prisma.revenueEntry.deleteMany();
  await prisma.prospect.deleteMany();
  await prisma.workforceOutput.deleteMany();
  await prisma.workforceTeam.deleteMany();
  await prisma.alertLog.deleteMany();
  await prisma.runtimeState.deleteMany();
  await setAutonomyPaused(false);
});

async function newDraft(n: number, status: "draft" | "sent" = "draft") {
  const approval = await prisma.approval.create({data: {title: `Approval ${n}`, decisionType: "approve_outreach", status: "approved"}});
  return prisma.emailDraft.create({data: {
    title: `Draft ${n}`, body: "Fixture only", recipientEmail: `fixture-${n}@example.test`, sourceApprovalId: approval.id,
    status, createdAt: new Date(n * 1000),
  }});
}

it("fails closed on missing or invalid state, not merely when explicitly paused", async () => {
  await prisma.systemConfig.deleteMany({where: {key: "autonomy_paused"}});
  expect(await isAutonomyPaused()).toBe(true);
  await prisma.systemConfig.create({data: {key: "autonomy_paused", value: "invalid"}});
  expect(await isAutonomyPaused()).toBe(true);
  await setAutonomyPaused(false);
  expect(await isAutonomyPaused()).toBe(false);

});

it("keeps only reply checks and dedicated founder alerts on a paused runtime tick", async () => {
  const legacy = "https://ntfy.sh/phase0-legacy";
  const dedicated = "https://ntfy.sh/phase0-dedicated";
  vi.stubEnv("AI_PROVIDER", "claude");
  vi.stubEnv("ANTHROPIC_API_KEY", "test-placeholder");
  vi.stubEnv("SERPER_API_KEY", "test-placeholder");
  vi.stubEnv("STRIPE_SECRET_KEY", "test-placeholder");
  vi.stubEnv("ALERT_NTFY_SERVER", "https://ntfy.sh");
  vi.stubEnv("ALERT_NTFY_TOPIC", "phase0-legacy");
  vi.stubEnv("ALERT_DISCORD_WEBHOOK", undefined);
  vi.stubEnv("MIOOS_SAFETY_NTFY_URL", legacy); // Reuse is not safety-only.
  vi.stubEnv("EMAIL_IMAP_HOST", "imap.example.test");
  vi.stubEnv("EMAIL_IMAP_USER", "fixture");
  vi.stubEnv("EMAIL_IMAP_PASS", "fixture");
  const fakeEmail = new FakeEmailProvider();
  setEmailProviderForTesting(fakeEmail);
  const calls = fakeHttp([
    ["POST", legacy, () => new Response(null, {status: 200})],
    ["POST", dedicated, () => new Response(null, {status: 200})],
  ]);
  await prisma.connectorConfig.create({data: {slug: "smtp", mode: "approval_required"}});
  const pending = await newDraft(1);
  await newDraft(2, "sent");
  await prisma.approval.create({data: {title: "Safety fixture", riskLevel: "critical", status: "pending"}});
  await setAutonomyPaused(true);
  const { runRuntimeLoop } = await import("../../runtime/runtime-loop");
  const { prisma: runtimeDb } = await import("../../runtime/db");
  try {
    await runRuntimeLoop();
    expect(calls).toHaveLength(0);
    vi.stubEnv("MIOOS_SAFETY_NTFY_URL", dedicated);
    await runRuntimeLoop();
    expect(calls.map(c => c.url)).toEqual([dedicated]);
    expect(imap.read).toHaveBeenCalledTimes(2);
    expect(fakeEmail.sends).toHaveLength(0);
    expect(await prisma.emailDraft.findUnique({where: {id: pending.id}})).toMatchObject({status: "draft"});
    expect(await prisma.runtimeState.findUnique({where: {key: "runtime:loopCount"}})).toMatchObject({value: "2"});
  } finally {
    await runtimeDb.$disconnect();
  }
});

it("does not send the second approved draft after the first send activates the stop", async () => {
  const fakeEmail = new FakeEmailProvider();
  const original = fakeEmail.send.bind(fakeEmail);
  vi.spyOn(fakeEmail, "send").mockImplementation(async msg => {
    const result = await original(msg);
    await setAutonomyPaused(true);
    return result;
  });
  setEmailProviderForTesting(fakeEmail);
  await prisma.connectorConfig.create({data: {slug: "smtp", mode: "approval_required"}});
  const first = await newDraft(1);
  const second = await newDraft(2);
  expect(await processOutboundEmail()).toMatchObject({sent: 1, failed: 0});
  expect(fakeEmail.sends).toHaveLength(1);
  expect(await prisma.emailDraft.findUnique({where: {id: first.id}})).toMatchObject({status: "sent"});
  expect(await prisma.emailDraft.findUnique({where: {id: second.id}})).toMatchObject({status: "draft"});
});

it("stops between Stripe steps, preserves an audit hold, and does not auto-retry on resume", async () => {
  await prisma.connectorConfig.create({data: {slug: "stripe", mode: "approval_required"}});
  const base = "https://api.stripe.com/v1";
  vi.stubEnv("STRIPE_SECRET_KEY", "test-placeholder");
  await prisma.workforceTeam.create({data: {name: "Sales Fixture", slug: "sales", departmentType: "sales"}});
  const p = await prisma.prospect.create({data: {companyName: "Fixture", email: "billing@example.test"}});
  const inv = (await raiseInvoiceApproval(p.id, {amountCents: 12500}))!;
  await prisma.approval.update({where: {id: inv.approvalId}, data: {status: "approved"}});
  const calls = fakeHttp([
    ["POST", `${base}/customers`, () => fakeJson({id: "cus_fixture"})],
    ["POST", `${base}/invoiceitems`, () => fakeJson({id: "item_fixture"})],
  ]);
  // Simulate an operator pressing the stop after the invoice-item provider call.
  const transport = globalThis.fetch;
  vi.stubGlobal("fetch", (async (input, init) => {
    const result = await transport(input, init);
    if (String(input).endsWith("/invoiceitems")) await setAutonomyPaused(true);
    return result;
  }) satisfies typeof fetch);
  expect(await processApprovedInvoices()).toMatchObject({invoiced: 0, failed: 0});
  expect(calls.map(c => c.url)).toEqual([`${base}/customers`, `${base}/invoiceitems`]);
  expect(await prisma.executionHistory.findFirst()).toMatchObject({status: "stopped"});
  expect(await prisma.revenueEntry.findUnique({where: {id: inv.revenueEntryId}})).toMatchObject({externalRef: `pending:${inv.approvalId}`});
  await setAutonomyPaused(false);
  expect((await processApprovedInvoices()).skipped).toBe(1);
  expect(calls).toHaveLength(2);
});

it("does not swallow a stop before Stripe subscription invoice finalization", async () => {
  await prisma.connectorConfig.create({data: {slug: "stripe", mode: "approval_required"}});
  const base = "https://api.stripe.com/v1";
  vi.stubEnv("STRIPE_SECRET_KEY", "test-placeholder");
  await prisma.workforceTeam.create({data: {name: "Sales Fixture", slug: "sales", departmentType: "sales"}});
  const p = await prisma.prospect.create({data: {companyName: "Fixture", email: "billing@example.test"}});
  const sub = (await raiseSubscriptionApproval(p.id, {priceId: "price_fixture", monthlyCents: 10000}))!;
  await prisma.approval.update({where: {id: sub.approvalId}, data: {status: "approved"}});
  const calls = fakeHttp([
    ["POST", `${base}/customers`, () => fakeJson({id: "cus_fixture"})],
    ["POST", `${base}/subscriptions`, () => fakeJson({id: "sub_fixture", status: "active", latest_invoice: "in_fixture"})],
  ]);
  const transport = globalThis.fetch;
  vi.stubGlobal("fetch", (async (input, init) => {
    const result = await transport(input, init);
    if (String(input).endsWith("/subscriptions")) await setAutonomyPaused(true);
    return result;
  }) satisfies typeof fetch);
  expect(await processApprovedSubscriptions()).toMatchObject({started: 0, failed: 0});
  expect(calls.map(c => c.url)).toEqual([`${base}/customers`, `${base}/subscriptions`]);
  expect(await prisma.executionHistory.findFirst()).toMatchObject({status: "stopped"});
  await setAutonomyPaused(false);
  expect((await processApprovedSubscriptions()).skipped).toBe(1);
  expect(calls).toHaveLength(2);
});

it("refuses manual triggers and requires explicit boolean to change stop state", async () => {
  await setAutonomyPaused(true);
  const request = new NextRequest("http://localhost/fixture", {method: "POST", body: "{}"});
  const { POST: runtime } = await import("@/app/api/runtime/trigger/route");
  const { POST: schedule } = await import("@/app/api/agents/schedule/tick/route");
  const { POST: executive } = await import("@/app/api/executive-loop/run/route");
  const { POST: assignment } = await import("@/app/api/assignments/[id]/execute/route");
  const { POST: toggle } = await import("@/app/api/autonomy/status/route");
  const { POST: agent } = await import("@/app/api/agents/run/route");
  const { POST: chat } = await import("@/app/api/ai/route");
  const { POST: aiTest } = await import("@/app/api/ai/test/route");
  const { POST: search } = await import("@/app/api/connectors/web-search/route");
  const { POST: analyze } = await import("@/app/api/ai-ventures/prospects/[id]/analyze/route");
  for (const response of [await runtime(), await schedule(), await executive(request), await assignment(request, {params: Promise.resolve({id: "fixture"})}), await agent(request), await chat(request), await aiTest(), await search(request), await analyze(request, {params: Promise.resolve({id: "fixture"})})]) {
    expect(response.status).toBe(423);
  }
  expect((await toggle(request)).status).toBe(400);
  expect(await isAutonomyPaused()).toBe(true);
});

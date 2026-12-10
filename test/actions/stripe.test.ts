import { createHmac } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/db";
import { processApprovedInvoices, raiseInvoiceApproval } from "@/lib/actions/invoice-executor";
import { processApprovedSubscriptions, processApprovedCancellations, raiseSubscriptionApproval, raiseCancelApproval } from "@/lib/actions/subscription-executor";
import { POST } from "@/app/api/webhooks/stripe/route";
import { fakeHttp, fakeJson } from "../fakes/http";

const stripe = "https://api.stripe.com/v1";
const secret = "local-fixture-signing-secret";

function signedInvoice(signature: "valid" | "invalid" | "missing" = "valid") {
  const body = JSON.stringify({ id: "evt_fixture", type: "invoice.paid", data: { object: { id: "in_fixture", amount_paid: 12500 } } });
  const timestamp = Math.floor(Date.now() / 1000);
  const mac = createHmac("sha256", secret).update(`${timestamp}.${body}`).digest("hex");
  return new Request("https://mioos.example.test/api/webhooks/stripe", {
    method: "POST",
    body,
    headers: signature === "missing" ? {} : { "stripe-signature": `t=${timestamp},v1=${signature === "valid" ? mac : "0".repeat(64)}` },
  });
}

describe("Stripe boundary (no provider traffic)", () => {
  beforeEach(async () => {
    vi.stubEnv("STRIPE_SECRET_KEY", "fixture-not-a-provider-key");
    vi.stubEnv("STRIPE_WEBHOOK_SECRET", secret);
    await prisma.connectorConfig.create({ data: { slug: "stripe", mode: "approval_required" } });
    await prisma.workforceTeam.create({ data: { name: "Sales fixture", slug: "sales", departmentType: "sales" } });
  });

  afterEach(async () => {
    await prisma.connectorConfig.deleteMany({ where: { slug: "stripe" } });
    await prisma.executionHistory.deleteMany();
    await prisma.actionResult.deleteMany();
    await prisma.approval.deleteMany();
    await prisma.workforceOutput.deleteMany();
    await prisma.workforceTeam.deleteMany();
    await prisma.revenueEntry.deleteMany();
    await prisma.prospect.deleteMany();
  });

  async function prospect() {
    return prisma.prospect.create({ data: { companyName: "Example Fixture", email: "billing@example.test" } });
  }

  async function approve(id: string) {
    await prisma.approval.update({ where: { id }, data: { status: "approved" } });
  }

  it.each(["pending", "rejected", "auto_approved"])("does not execute financial actions for %s approval", async (status) => {
    const p = await prospect();
    const inv = (await raiseInvoiceApproval(p.id, { amountCents: 12500 }))!;
    const sub = (await raiseSubscriptionApproval(p.id, { priceId: "price_fixture", monthlyCents: 4000 }))!;
    await prisma.revenueEntry.update({ where: { id: sub.subRevenueEntryId }, data: { stripeSubscriptionId: "sub_fixture" } });
    const cancel = (await raiseCancelApproval(sub.subRevenueEntryId))!;
    await prisma.approval.updateMany({ where: { id: { in: [inv.approvalId, sub.approvalId, cancel.approvalId] } }, data: { status } });
    expect((await processApprovedInvoices()).scanned).toBe(0);
    expect((await processApprovedSubscriptions()).scanned).toBe(0);
    expect((await processApprovedCancellations()).scanned).toBe(0);
  });

  it.each([null, "disabled", "draft_only", "autonomous_limited", "unknown"])(
    "keeps approved financial actions pending when Stripe mode is %s",
    async mode => {
      if (mode === null) await prisma.connectorConfig.delete({ where: { slug: "stripe" } });
      else await prisma.connectorConfig.update({ where: { slug: "stripe" }, data: { mode } });
      const p = await prospect();
      const inv = (await raiseInvoiceApproval(p.id, { amountCents: 12500 }))!;
      const sub = (await raiseSubscriptionApproval(p.id, { priceId: "price_fixture", monthlyCents: 4000 }))!;
      const active = await prisma.revenueEntry.create({ data: {
        title: "Active subscription fixture", amount: 40, stripeSubscriptionId: "sub_fixture",
        billingType: "subscription", subscriptionStatus: "active",
      } });
      const cancel = (await raiseCancelApproval(active.id))!;
      for (const id of [inv.approvalId, sub.approvalId, cancel.approvalId]) await approve(id);
      const calls = fakeHttp([]);

      expect((await processApprovedInvoices()).scanned).toBe(0);
      expect((await processApprovedSubscriptions()).scanned).toBe(0);
      expect((await processApprovedCancellations()).scanned).toBe(0);
      expect(calls).toEqual([]);
      expect(await prisma.executionHistory.count()).toBe(0);
      expect(await prisma.approval.count({ where: { status: "approved" } })).toBe(3);
      expect(await prisma.revenueEntry.findUniqueOrThrow({ where: { id: inv.revenueEntryId } })).toMatchObject({ externalRef: null });
      expect(await prisma.revenueEntry.findUniqueOrThrow({ where: { id: sub.subRevenueEntryId } })).toMatchObject({ stripeSubscriptionId: null });
      expect(await prisma.revenueEntry.findUniqueOrThrow({ where: { id: active.id } })).toMatchObject({ subscriptionStatus: "active" });
    }
  );

  it("holds a partially started invoice when Stripe is turned off mid-flight", async () => {
    const p = await prospect();
    const inv = (await raiseInvoiceApproval(p.id, { amountCents: 12500 }))!;
    await approve(inv.approvalId);
    const calls = fakeHttp([["POST", `${stripe}/customers`, () => fakeJson({ id: "cus_fixture" })]]);
    const transport = globalThis.fetch;
    vi.stubGlobal("fetch", (async (input, init) => {
      const result = await transport(input, init);
      await prisma.connectorConfig.update({ where: { slug: "stripe" }, data: { mode: "disabled" } });
      return result;
    }) satisfies typeof fetch);

    expect(await processApprovedInvoices()).toMatchObject({ invoiced: 0, skipped: 1 });
    expect((await prisma.revenueEntry.findUniqueOrThrow({ where: { id: inv.revenueEntryId } })).externalRef).toBe(`pending:${inv.approvalId}`);
    expect(await prisma.executionHistory.findFirstOrThrow({ where: { approvalId: inv.approvalId } })).toMatchObject({ status: "stopped" });
    await prisma.connectorConfig.update({ where: { slug: "stripe" }, data: { mode: "approval_required" } });
    expect(await processApprovedInvoices()).toMatchObject({ invoiced: 0, skipped: 1 });
    expect(calls).toHaveLength(1);
  });

  it("creates and finalizes an approved invoice once; does not recognize it before payment", async () => {
    const calls = fakeHttp([
      ["POST", `${stripe}/customers`, () => fakeJson({ id: "cus_fixture" })],
      ["POST", `${stripe}/invoiceitems`, () => fakeJson({ id: "ii_fixture" })],
      ["POST", `${stripe}/invoices`, () => fakeJson({ id: "in_fixture" })],
      ["POST", `${stripe}/invoices/in_fixture/finalize`, () => fakeJson({ id: "in_fixture", status: "open" })],
    ]);
    const inv = (await raiseInvoiceApproval((await prospect()).id, { amountCents: 12500 }))!;
    await approve(inv.approvalId);
    expect((await processApprovedInvoices()).invoiced).toBe(1);
    expect((await processApprovedInvoices()).skipped).toBe(1);
    expect(calls.map(c => new URL(c.url).pathname)).toEqual(["/v1/customers", "/v1/invoiceitems", "/v1/invoices", "/v1/invoices/in_fixture/finalize"]);
    expect(new URLSearchParams(calls[1].body).get("amount")).toBe("12500");
    expect(await prisma.revenueEntry.findUnique({ where: { id: inv.revenueEntryId } }))
      .toMatchObject({ externalRef: "in_fixture", revenueType: "potential", paidAt: null });
  });

  it("creates an approved subscription and only cancels it after separate approval", async () => {
    const calls = fakeHttp([
      ["POST", `${stripe}/customers`, () => fakeJson({ id: "cus_fixture" })],
      ["POST", `${stripe}/subscriptions`, () => fakeJson({ id: "sub_fixture", status: "active", latest_invoice: "in_fixture" })],
      ["POST", `${stripe}/invoices/in_fixture/finalize`, () => fakeJson({ id: "in_fixture" })],
      ["DELETE", `${stripe}/subscriptions/sub_fixture`, () => fakeJson({ status: "canceled" })],
    ]);
    const sub = (await raiseSubscriptionApproval((await prospect()).id, { priceId: "price_fixture", monthlyCents: 4000, setupCents: 2500 }))!;
    await approve(sub.approvalId);
    expect((await processApprovedSubscriptions()).started).toBe(1);
    expect((await processApprovedSubscriptions()).skipped).toBe(1);
    expect(new URLSearchParams(calls[1].body).get("items[0][price]")).toBe("price_fixture");
    expect(await prisma.revenueEntry.count({ where: { stripeSubscriptionId: "sub_fixture" } })).toBe(2);

    const cancel = (await raiseCancelApproval(sub.subRevenueEntryId))!;
    expect((await processApprovedCancellations()).canceled).toBe(0);
    await approve(cancel.approvalId);
    expect((await processApprovedCancellations()).canceled).toBe(1);
    expect((await processApprovedCancellations()).canceled).toBe(0);
    expect(calls.map(c => c.method)).toEqual(["POST", "POST", "POST", "DELETE"]);
    expect(await prisma.revenueEntry.findUnique({ where: { id: sub.subRevenueEntryId } }))
      .toMatchObject({ subscriptionStatus: "canceled" });
  });

  it("rejects unsigned/invalid events; the signed paid invoice updates the ledger", async () => {
    const row = await prisma.revenueEntry.create({ data: { title: "Fixture", amount: 1, externalRef: "in_fixture" } });
    expect((await POST(signedInvoice("missing"))).status).toBe(400);
    expect((await POST(signedInvoice("invalid"))).status).toBe(400);
    expect((await prisma.revenueEntry.findUniqueOrThrow({ where: { id: row.id } })).paidAt).toBeNull();
    const response = await POST(signedInvoice());
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ received: true, handled: true });
    expect(await prisma.revenueEntry.findUnique({ where: { id: row.id } }))
      .toMatchObject({ revenueType: "live", status: "closed_won", amount: 125 });
  });

  it("holds an ambiguous invoice attempt for reconciliation rather than duplicating a customer", async () => {
    let customers = 0;
    let items = 0;
    fakeHttp([
      ["POST", `${stripe}/customers`, () => fakeJson({ id: `cus_fixture_${++customers}` })],
      ["POST", `${stripe}/invoiceitems`, () => ++items === 1 ? fakeJson({ error: { message: "fixture failure" } }, 503) : fakeJson({ id: "ii_fixture" })],
      ["POST", `${stripe}/invoices`, () => fakeJson({ id: "in_fixture" })],
      ["POST", `${stripe}/invoices/in_fixture/finalize`, () => fakeJson({ id: "in_fixture", status: "open" })],
    ]);
    const inv = (await raiseInvoiceApproval((await prospect()).id, { amountCents: 12500 }))!;
    await approve(inv.approvalId);
    const first = await processApprovedInvoices();
    const second = await processApprovedInvoices();
    expect(first.failed).toBe(1);
    expect(second.skipped).toBe(1);
    expect(second.invoiced).toBe(0);
    expect((await prisma.revenueEntry.findUniqueOrThrow({ where: { id: inv.revenueEntryId } })).externalRef).toBe(`pending:${inv.approvalId}`);
    expect(customers).toBe(1);
  });

  it("duplicate signed event does not rewrite paidAt", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const row = await prisma.revenueEntry.create({ data: { title: "Fixture", amount: 1, externalRef: "in_fixture" } });
    const event = signedInvoice();
    const firstResponse = await POST(event.clone());
    const first = (await prisma.revenueEntry.findUniqueOrThrow({ where: { id: row.id } })).paidAt;
    vi.setSystemTime(new Date(Date.now() + 1000));
    const retry = await POST(event);
    const second = (await prisma.revenueEntry.findUniqueOrThrow({ where: { id: row.id } })).paidAt;
    expect(firstResponse.status).toBe(200);
    expect(retry.status).toBe(200);
    expect(first).not.toBeNull();
    expect(second).not.toBeNull();
    expect(second!.toISOString()).toBe(first!.toISOString());
    vi.useRealTimers();
  });
});

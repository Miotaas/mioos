import { expect, it, vi } from "vitest";
import { prisma } from "@/lib/db";
import { setEmailProviderForTesting } from "@/lib/providers";
import { FakeEmailProvider } from "../fakes/fake-email-provider";
import { fakeHttp, fakeJson } from "../fakes/http";
import { blockedAttempts } from "../helpers/network-guard";

const mail = vi.hoisted(() => ({ reads: 0 }));
vi.mock("imapflow", () => ({
  ImapFlow: class {
    async connect() { mail.reads++; }
    async getMailboxLock() { return { release() {} }; }
    async search() { return []; }
    async logout() {}
  },
}));

const serper = "https://google.serper.dev/search";
const anthropic = "https://api.anthropic.com/v1/messages";
const alert = "https://ntfy.example.test/phase-0";
const calendar = "https://calendar.example.test/phase-0.ics";
const companyUrls = Array.from({ length: 4 }, (_, n) => `https://workshop-${n + 1}.example.test/`);
const phase = "2026-11-09T08:00:00Z";
const ticks = 1_440;
const price = { inputPerMillionUsd: 1, outputPerMillionUsd: 5, searchPerQueryUsd: 0.001 };

it("runs a complete day of actual runtime ticks against SQLite and offline fixtures", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(phase));
  const env = {
    AI_PROVIDER: "claude",
    AI_MODEL: "claude-haiku-4-5-20251001",
    ANTHROPIC_API_KEY: "fixture-not-a-provider-key",
    SERPER_API_KEY: "fixture-not-a-provider-key",
    TAVILY_API_KEY: undefined,
    STRIPE_SECRET_KEY: undefined,
    CALENDAR_ICAL_URL: calendar,
    ALERT_DISCORD_WEBHOOK: undefined,
    ALERT_NTFY_SERVER: "https://ntfy.example.test",
    ALERT_NTFY_TOPIC: "phase-0",
    EMAIL_IMAP_HOST: "imap.example.test",
    EMAIL_IMAP_USER: "mock",
    EMAIL_IMAP_PASS: "fixture-not-a-provider-password",
    WEB_SEARCH_INTERVAL_HOURS: "6",
    WEB_SEARCH_MAX_QUERIES: "4",
    DISCOVERY_INTERVAL_H: "6",
    DISCOVERY_MAX_NEW: "5",
    DISCOVERY_MAX_ANALYZE: "3",
    EMAIL_INTERVAL_HOURS: "1",
    CALENDAR_INTERVAL_HOURS: "4",
  };
  for (const [k, v] of Object.entries(env)) vi.stubEnv(k, v);

  const fakeEmail = new FakeEmailProvider();
  setEmailProviderForTesting(fakeEmail);
  let discoverySearches = 0;
  let inputTokenEstimate = 0;
  let outputTokenLimit = 0;
  const calls = fakeHttp([
    ["POST", serper, call => {
      const { q } = JSON.parse(call.body) as { q: string };
      if (q !== "synthetic workshop discovery") return fakeJson({ organic: [] });
      const url = companyUrls[discoverySearches++];
      return fakeJson({ organic: url ? [{ link: url, title: `Fixture Workshop ${discoverySearches}`, snippet: "Synthetic website" }] : [] });
    }],
    ["POST", anthropic, call => {
      const req = JSON.parse(call.body) as { system?: string; messages: Array<{ content: string }>; max_tokens: number };
      // Rough planning conversion, not the vendor's tokenizer. The output
      // allowance is the actual max on the serialized request, not generated usage.
      inputTokenEstimate += Math.ceil(([req.system ?? "", ...req.messages.map(m => m.content)].join("\n")).length / 4);
      outputTokenLimit += req.max_tokens;
      return fakeJson({ content: [{ type: "text", text: JSON.stringify({ email: "Fixture draft", linkedin: "Fixture note", followup: "Fixture follow-up" }) }] });
    }],
    ["POST", alert, () => new Response(null, { status: 200 })],
    ["GET", calendar, () => new Response("BEGIN:VCALENDAR\r\nVERSION:2.0\r\nEND:VCALENDAR\r\n")],
    ...companyUrls.map(url => ["GET", url, () =>
      new Response(`<html><title>Synthetic fixture</title><body>Contact: hello@${new URL(url).hostname} ${"Sample content ".repeat(20)}</body></html>`),
    ] as const),
  ]);

  await prisma.systemConfig.create({ data: { key: "icp_queries", value: JSON.stringify(["synthetic workshop discovery"]) } });
  await prisma.goal.create({ data: { title: "Website Agency Fixture", goalType: "business", status: "active", progress: 50 } });
  await prisma.approval.create({ data: { title: "Synthetic alert fixture", riskLevel: "critical", status: "pending" } });

  const failLogs = vi.spyOn(console, "error").mockImplementation(() => {});
  const infoLogs = vi.spyOn(console, "log").mockImplementation(() => {});
  const { runRuntimeLoop } = await import("../../runtime/runtime-loop");
  const { prisma: runtimeDb } = await import("../../runtime/db");
  try {
    await runRuntimeLoop();
    expect(calls.map(c => c.url)).toEqual([serper, calendar, serper, companyUrls[0], anthropic, alert]);
    expect(mail.reads).toBe(1);
    expect(blockedAttempts()).toEqual([]);
    expect(fakeEmail.sends).toHaveLength(0);
    expect(await prisma.emailDraft.count({ where: { status: "draft" } })).toBe(1);

    for (let tick = 1; tick < ticks; tick++) {
      vi.setSystemTime(new Date(Date.parse(phase) + tick * 60_000));
      await runRuntimeLoop();
    }

    expect(failLogs.mock.calls).toEqual([]);
    expect(blockedAttempts()).toEqual([]);
    expect(await prisma.runtimeState.findUnique({ where: { key: "runtime:loopCount" } })).toMatchObject({ value: String(ticks) });
    expect(await prisma.prospect.count()).toBe(4);
    expect(await prisma.emailDraft.count({ where: { status: "draft" } })).toBe(4);
    expect(await prisma.approval.count({ where: { decisionType: "approve_outreach", status: "pending" } })).toBe(4);
    expect(fakeEmail.sends).toHaveLength(0);

    const searches = calls.filter(c => c.url === serper).length;
    const llmCalls = calls.filter(c => c.url === anthropic).length;
    const websiteFetches = calls.filter(c => companyUrls.includes(c.url)).length;
    expect({ searches, llmCalls, websiteFetches, inputTokenEstimate, outputTokenLimit })
      .toMatchObject({ searches: 8, llmCalls: 4, websiteFetches: 4, outputTokenLimit: 16_384 });
    expect(inputTokenEstimate).toBeGreaterThan(0);

    const daily = (inputTokenEstimate * price.inputPerMillionUsd + outputTokenLimit * price.outputPerMillionUsd) / 1e6
      + searches * price.searchPerQueryUsd;
    const round = (n: number) => Number(n.toFixed(4));
    infoLogs.mockRestore();
    console.log("Phase 0 estimate (USD, synthetic workload; assumes full output allowance):", {
      ticks, searches, llmCalls, websiteFetches, inputTokenEstimate, outputTokenLimit,
      day: round(daily), thirtyDays: round(daily * 30),
    });
  } finally {
    failLogs.mockRestore();
    infoLogs.mockRestore();
    await runtimeDb.$disconnect();
  }
}, 120_000);

import { expect, it, vi } from "vitest";
import { sendAlert } from "@/lib/alerting/alert-manager";
import { fakeHttp } from "../fakes/http";

it("records local alerts without a configured endpoint and sends only to the selected fake channel", async () => {
  const discord = "https://discord.example.test/phase-0";
  const ntfy = "https://ntfy.example.test/phase-0";
  vi.stubEnv("ALERT_DISCORD_WEBHOOK", undefined);
  vi.stubEnv("ALERT_NTFY_TOPIC", undefined);
  vi.stubEnv("ALERT_NTFY_SERVER", "https://ntfy.example.test");
  const calls = fakeHttp([
    ["POST", discord, () => new Response(null, { status: 204 })],
    ["POST", ntfy, () => new Response(null, { status: 200 })],
  ]);
  const alert = { type: "api_failure", severity: "warning", message: "Synthetic alert" } as const;

  expect(await sendAlert({ ...alert, dedupKey: "local-only" })).toBe(true);
  expect(calls).toHaveLength(0);

  vi.stubEnv("ALERT_NTFY_TOPIC", "phase-0");
  expect(await sendAlert({ ...alert, dedupKey: "ntfy" })).toBe(true);
  expect(await sendAlert({ ...alert, dedupKey: "ntfy" })).toBe(false);
  expect(calls.map(c => c.url)).toEqual([ntfy]);
  expect(calls[0].body).toBe(alert.message);

  vi.stubEnv("ALERT_DISCORD_WEBHOOK", discord);
  expect(await sendAlert({ ...alert, dedupKey: "discord" })).toBe(true);
  expect(calls.map(c => c.url)).toEqual([ntfy, discord]);
  expect(JSON.parse(calls[1].body).embeds[0].description).toBe(alert.message);
});

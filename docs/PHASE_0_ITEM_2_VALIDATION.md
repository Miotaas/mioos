# Phase 0 item 2 — Emergency Stop

The global stop is a prerequisite for per-division autonomy, not a substitute
for it. The existing signed-in Settings toggle writes the same database key
as before. An absent, malformed or unreadable value blocks business egress.
Only an explicit founder Resume writes a running state. Status endpoints
report uncertainty as paused; the settings UI does not assume a failed write worked.

## Tested boundaries

- The runtime reloads the stop at the beginning of each tick. When stopped it
  skips business work. Local health records and read-only IMAP reply checks
  can still run.
- Protected egress includes SMTP, every outbound Stripe REST request, LLM
  requests (including the direct chat and legacy agent paths), web search,
  website analysis, calendar fetching and authenticated integration probes.
  The guard re-reads the stop before each call; manual worker triggers refuse
  with HTTP 423. No new provider call is permitted on an unverified state.
  A request already handed to a transport cannot be recalled.
- A stop between outbound messages prevents the next send. A stop between
  Stripe steps records a stopped execution and keeps the financial claim,
  so Resume does not retry a partly-created invoice or subscription. Reconcile
  with provider records before ever reissuing it.
- Valid inbound Stripe webhooks remain evidence of provider activity that
  already happened; they update local state without starting a provider call.
  De-duplication and ingress hardening remain separate work.
- Legacy alert endpoints are blocked during the stop. The separate,
  founder-owned safety channel can still send. Use a dedicated Discord webhook
  or dedicated ntfy.sh topic (publish-only safety account if using a token);
  never reuse a business credential or legacy alert endpoint. Supported
  settings: `MIOOS_SAFETY_DISCORD_WEBHOOK`, `MIOOS_SAFETY_NTFY_URL`,
  and optional `MIOOS_SAFETY_NTFY_TOKEN`. These settings are not enabled by
  this change. External liveness and off-server backup delivery are still
  the later items 3 and 5A/15, not implemented here.

Validation uses scratch SQLite, provider fakes and a network guard. No
production login, credentials, schema changes, real messages or payments.

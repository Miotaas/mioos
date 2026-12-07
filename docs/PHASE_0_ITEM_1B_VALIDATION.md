# Phase 0 item 1B — offline validation and FD-F estimate

This changes tests and CI only. No credentials, deployment, migrations, live outreach,
or payments. The existing per-file SQLite harness and SMTP fake remain in use.
The transport fake runs the real HTTP adapter code against exact method/URL matches;
unmatched HTTP requests and real TCP/TLS sockets still fail the test. The runtime
fixture uses an empty read-only IMAP mailbox and an empty calendar.

## What is characterized

- Pending, rejected and auto-approved financial actions do not call Stripe.
- Approved invoice, subscription and cancellation paths, including the recorded
  provider refs and a separate approval to cancel. A sequential replay after
  success does not reissue the action.
- Webhook handler rejects absent or invalid signatures; a locally signed payment
  updates a scratch ledger. This is a direct route-handler test, not a deployed
  ingress/middleware test.
- Partial Stripe success followed by retry can create another customer; repeated
  signed webhook delivery rewrites the paid timestamp. These two explicit
  `it.fails` cases belong to item 9. They are **not fixed** here.
- Configured alert POSTs, cooldown suppression, follow-up draft and approval
  creation, full worker tick, and a 24-hour run without real provider traffic.
  CI explicitly type-checks the runtime worker separately from the Next build.

## FD-F: what the fixture measured

Run `npm test -- test/runtime/phase0-workload.test.ts` to reproduce. The real worker
loop runs 1,440 one-minute ticks against scratch SQLite, with a business goal,
one discovery query, four unique fictional websites and a pending alert.
The fixture has no approved external execution. It does not model a busy
research queue, long prompts, retries, or real vendor response lengths.

| Measure | 24 simulated hours |
| --- | ---: |
| Claude Haiku 4.5 calls | 4 |
| Estimated input tokens (roughly 4 characters/token) | 384 |
| Output token allowance in the serialized requests | 16,384 |
| Serper queries | 8 |
| Direct website fetches | 4 |
| Estimated provider usage cost | US$0.0903 |
| 30 days at the same activity | US$2.71 |

Rates checked 2026-12-07: [Claude Haiku 4.5 list prices](https://www-cdn.anthropic.com/files/4zrzovbb/website/3684c2faafb97418665782cea0001f439f74b1d2.pdf#page=2) are US$1 per million input tokens and US$5 per million output tokens.
[Serper Starter](https://serper.dev/#pricing) lists US$50 prepaid for 50,000
queries, equivalent to US$0.001 per query before taxes (not a US$2.71 invoice).
Direct fetches have no per-call API fee in this scenario; hosting, network,
tax, top-up minimums, and expired credit are excluded. This assumes the full
output allowance is consumed; it is a simulation, not production spend.

## Suggested pilot caps for founder review only

| Provider / tool | Daily suggestion | Rolling 30-day suggestion |
| --- | ---: | ---: |
| LLM | US$0.50 | US$10 |
| Serper | 25 queries | 500 queries |
| Direct website fetches | 15 requests | 300 requests |

Treat these as provisional pilot ceilings, not expected consumption.
For provider-side controls use the smallest available spend/credit limits
and no auto top-up. Reassess with measured usage before enabling paid
execution. No limits are configured by these tests and the founder decision
remains open. **Emergency Stop enforcement is the next separate item.**

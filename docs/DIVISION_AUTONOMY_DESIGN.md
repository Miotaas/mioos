# Division autonomy — implementation brief

Design only. This is not a governance amendment or permission to activate
dormant divisions, publish, contact customers, spend money or deploy.

All divisions use one loop: observe evidence, choose a small experiment,
execute within explicit limits, measure the result and decide what to change.
The founder sets outcomes, budgets and approval boundaries, not daily tasks.

| Division | Evidence | First offline workflow |
| --- | --- | --- |
| Solutions | Opted-in customer stories, workflow examples and recurring friction | Turn a synthetic discovery conversation into a ranked problem brief, a minimal prototype plan and a test of time or errors saved. No fixed solution; a website is one possible output. |
| Media | Trend evidence and own channel analytics | Rank original video ideas, draft related long-form and short-form content, then compare anonymized or fixture retention data and propose the next experiment. |
| Commerce | Recurring customer problems and buyer feedback | Use fixture demand data to decide whether a reusable digital product is worth prototyping. |
| Capital Lab | Historical and simulated results | Research and paper simulations only; no real-money execution. |

## Controls

- One global Emergency Stop always wins. Division mode never bypasses policy,
  budget or approval.
- **Off:** no autonomous work or business connector actions.
- **Test:** fixtures or explicitly isolated provider sandboxes, separate from
  customer or production accounts. No live messages, publication or payments.
- **Live:** explicit founder activation under current governance, with only
  the allowed tools, actions and budgets. Unsupported or unverified capability
  is disabled, not implicitly permitted.

## Connector contract

Each adapter declares its supported operations, read/write scope, environment
and cost. Distinguish configured, verified in fixtures, verified in a provider
sandbox, and verified in production. Presence of credentials does not prove
any operation works. A connector without a real adapter remains unsupported.
Every live-capable operation gets a fixture and an error/timeout path before
sandbox sign-off. Sandbox and production identities must never share tokens.
No live secrets belong in this repository.

Implement in Phase 0 order: stop first, then single-flight and liveness, then
approval and connector policy. Prototype Solutions offline before enabling
any additional division or connector.

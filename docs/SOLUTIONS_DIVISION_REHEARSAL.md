# Solutions head worker — division-scoped rehearsal

This is implemented in MioOS, not in the standalone Discovery Lab. It uses
existing MioOS business units, team, assignment, output and approval records
in an isolated scratch database. This is not a production scheduler, CRM
connector or governance amendment.

## Run

After installing dependencies and generating Prisma, run:

```sh
npm run rehearsal:solutions
```

The command creates its own local temporary SQLite database, never uses
the application's configured database, and deletes the temporary database
when the rehearsal exits. No services or live accounts are needed.

## What happens

1. **Head of Solutions** ranks three fictitious companies and picks one
   based on fit and repeated operational friction.
2. **Sales & Discovery** drafts an opening message and records a fixture
   conversation: current workflow, a concrete incident, and what success means.
   The draft is never sent. The "reply" is fixture data, not a real customer.
3. **Engineering** prepares a small working prototype for that case: a
   reservation conflict check based on the customer evidence.
4. **Delivery** runs the actual check on four fixtures. There must be exactly
   one conflict: the same resource overlapping in time. Adjacent reservations
   and overlapping times on a different resource must not produce conflicts.
5. The **Head** requests founder review. Nothing leaves the rehearsal.

## Division boundary

- Four business units have explicit, distinct role slugs. The role slug is
  registered under its owning division; a similar department label elsewhere
  is not an eligible destination.
- The desk rejects inactive divisions, paused/missing teams, unregistered
  roles, inconsistent ownership and cross-division handoffs.
- Each assignment and output carries the intended business-unit ID.
  Source validation and writing the assignment/output occur in one transaction.
- Other divisions are represented but dormant; no actions are generated for them.
  All budgets are zero. No external provider is reachable from this rehearsal.

The older scheduler, general-purpose queue and handoff engine do **not** yet
use this boundary. Do not equate the rehearsal with organization-wide
production isolation. The next integration step is to enforce the same
ownership rule at the real queue and handoff entry points, before connecting
mail or LinkedIn or activating any other division.

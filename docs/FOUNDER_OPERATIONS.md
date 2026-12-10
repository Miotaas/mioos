# Founder-dashboard & guarded queue

Open **Bedrijf → Overzicht & wachtrij**. The previous commercial and strategy
view remains at **Strategie & cijfers**. The operations view reads the existing
MioOS database: pending founder decisions, emergency stop, runtime heartbeat,
division state and the actual runtime queue. Filters use the most recent 200
outstanding and 50 completed rows, with an explicit note if more exist.

## Dispatch boundary

Both worker and manual trigger use the same guarded queue. A job must link to
a pending assignment with a canonical division ID, the matching registered
team and role, and active settings. Only Solutions may run. Invalid or
unowned historical entries are blocked with an explainable reason rather than
silently guessed, dropped or sent to another team.

Admitted scoped drafts do not use the global founder context, legacy pipeline
advancement or cross-team automation rules. Output stays in the owning division
and becomes a pending founder review. No worker sends or publishes a draft
from this queue. A failed or interrupted claim is visible and does not
automatically replay; active claims younger than 15 minutes are left alone
on worker startup.

This protects the two queue entry points exercised by tests. It does not
activate dormant units, migrate historical assignments, change direct legacy
manual paths, or implement production activation modes. The dashboard renders
current unit status, not a fictional Test or Live switch. Reconcile ownership
of existing unscoped work before any rollout; old paths can still enqueue
jobs that this queue will safely hold.

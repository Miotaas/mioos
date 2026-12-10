# Clean MioOS private pilot

Start the operating workspace with a new, empty SQLite file. Do not copy the
historical demo database, use keyword-based deletion, or run the default
Docker entrypoint for this rollout: that entrypoint invokes the demo seed.
Keep the historical demo intact and out of the operating workspace.

Initialize only the schema and pilot organization (four divisions, their
roles, and the active emergency stop). Never set `MIOOS_PILOT_FIXTURE=true`
against this database. For a local rehearsal, build first and run
`npm run pilot:smoke-clean`: it uses a disposable database, loopback listeners,
throwaway credentials and no providers. It verifies both the initial boot
and a restart. The existing `npm run pilot:smoke` is a separate disposable
fictional rehearsal.

Before switching the private endpoint, confirm on the candidate: login
required, worker healthy, emergency stop active, no approvals, jobs, drafts,
customer cases or recorded revenue, and the fixed fictional scenario
unavailable. Save and integrity-check the old database and proxy config.
Keep the old database and containers for rollback. Never route two workers
to the same store. Do not add providers, start outreach, publish, spend,
or turn off the emergency stop as part of this cutover.

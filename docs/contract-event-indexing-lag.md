# Contract event indexing lag

`lib/api/health/indexing-lag.ts` evaluates indexer freshness from a health
snapshot: projected ledger, live ledger, oldest gap, backfill state,
freshness SLO, affected features, and observation time.

## Rules

- Freshness is claimed only up to the projected ledger, never the live
  ledger, so read models cannot claim stronger freshness than observed.
- Lag exactly equal to the SLO is within SLO; one ledger more breaches it.
- Observations older than 60 seconds are `stale` — a cached success can
  never hide current lag. Exactly 60 seconds old is still fresh.
- A known gap reports `gap`, or `backfilling` while backfill runs.
- Projected ahead of live, negative or non-integer ledgers, a gap ahead of
  the projected position, and future or unparseable observations are
  `invalid` and claim no freshness.

`components/status/indexing-lag-panel.tsx` shows projected versus live
position, claimed freshness, oldest gap, backfill state, SLO, affected
features, and whether the observation was cached.

# Locked development database

The timestamped migration files reproduce the two applied remote migration records, replacing the unapplied generated baseline.

- 20261202083752: locked alpha schema; 15 RLS-enabled tables, private bucket, no client table privileges.
- 20261202091517: same-space foreign keys, strict allocation shape and bucket uniqueness, containment validation, version-aware move v2, scoped replay receipts.

## Verification — 2026-12-02

12 rollback-only SQL smoke scenarios passed on the development database as an administrator with a synthetic auth claim: split, merge, replay, stale version, missing source, excess quantity, cross-space move, lending, return, containment cycle, cross-space FK and viewer denial. Subsequent inspection confirmed zero users, spaces, allocations and receipts, 16 same-space constraints, zero client-accessible application tables and no authenticated execute grant on move v2. The app containment function's mutable search-path warning is resolved. The platform rls_auto_enable function still has two advisor warnings.

This is not real-client RLS or concurrent transaction verification. Client access remains disabled.

## Remaining gates

- Add session-driven personal spaces and invitation acceptance, then test real independent identities.
- Decide the least-privilege mutation boundary; direct writes to allocations, receipts and history must not bypass invariants.
- Add automated SQL/concurrent transaction regression tests; cover complete inventory totals.
- Update the client movement payload with source borrower and version; integrate v2, complete snapshots and pull sync.
- Test private Storage and scoped access before opening permissions.
- Do not connect the production frontend, enable billing or store real household data until release gates pass.

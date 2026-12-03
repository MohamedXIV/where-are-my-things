# Unified cloud outbox alpha

Stacked on #28. No additional Supabase migration is required: inventory and photo RPCs already use stable operation IDs.

- A single actor/backend-scoped IndexedDB v2 command log contains inventory creates, quantity moves and pending compressed photos. Each space drains in durable insertion order, not timestamp order. Existing v1 inventory commands migrate in the IndexedDB upgrade transaction. The previous photo queue is imported with a persistent deduplication marker before its legacy entry is removed. Exact cross-store historical ordering cannot be reconstructed; old inventory entries precede imported photos.
- A pure optimistic projection makes locally created locations and items available to subsequent commands, including a photo of a newly created item. Quantity moves use projected versions; conflicts or missing dependencies stop projection. Confirmed state remains separate.
- Reauthorize via snapshot RPC before replay; run on refresh, reconnect or visible resume. Coalesce local triggers and coordinate tabs with Web Locks where supported. Duplicate requests without Web Locks rely on server idempotency. Process at most 100 commands per cycle. Keep acknowledged rows until a fresh snapshot can be committed atomically with their removal. A failure or interrupted commit preserves the stable IDs for retry.
- Stop at the first conflict or request error; never skip dependent commands. Conflict rows and later commands remain durable. Explicit conflict resolution/cancellation and permanent error classification remain future work; there is no destructive discard button in this slice.
- Temporary local bounds: 100 commands and 20 MiB pending image bytes per account/backend database (legacy import preserved even if it exceeds bounds). Not a cloud billing cap.
- UI displays the queue count and pending prefix. Already-mounted authorized spaces can add multiple operations offline. Cold-start offline login/space access, background sync when app is closed, delta pulls, full inventory UI integration, photos lifecycle and trips are not implemented. Snapshot reads are not shown from disk before reauthorization.
- Tests in domain.test.ts cover projection, dependency order, duplicate creation, retry after lost response, conflict preservation, cancellation and batch bounds. CI runs typecheck, unit tests and build. Browser IndexedDB migration, Web Locks, actual HTTP/photo operations, and real sessions remain unverified.

Do not use sensitive household data yet. No Google OAuth, billing, or production deployment changes.

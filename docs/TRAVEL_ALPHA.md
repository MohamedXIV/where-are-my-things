# Cloud travel and packing alpha

Stacked on #29. Migration 20261202103457 is applied to the development Supabase project. Google OAuth remains deferred.

The workspace snapshot reads inventory and trips together. Travel commands use the same actor-scoped operation receipts and FIFO outbox as inventory/photos. Creating a planned entry never moves stock. Confirming pack/unpack changes the packing state and item allocation in a single transaction via move v2; repeat operations are idempotent. Entry and item versions prevent stale writes. Temporary entries update checklist state only.

Conservative alpha choices: each bag is a dedicated trip container node (not a reusable movable belonging yet); pack from one stored/unknown allocation, unpack to a user-confirmed location (default previous location), no lending/container packing, and normal moves are blocked for items with a packed entry. One pending travel command at a time, only when the prior queue is empty; display travel changes after server confirmation, not optimistically. Travel actions block subsequent inventory/photo enqueue in the same panel until confirmed. Offline after a successful workspace load can retain that one command; no cold-start offline authentication. The existing local demo packing experience remains separate. Travel panel uses buttons/selects rather than drag/drop. No automatic moves based on departure/return date.

13 rollback-only SQL scenarios passed against development PostgreSQL with synthetic identities and authenticated/anon roles. This verifies SQL logic, not real REST/browser sessions or concurrent transaction behavior. Existing CI checks typecheck, domain tests and build; browser and real devices remain unverified.

Remaining: reusable bags, travel completion/status editing, multiple offline travel commands and projections, multi-source allocations, templates, drag/drop integration, explicit conflict resolution, generic inventory creation inside a trip bag rules, real-client permission/concurrency tests, incremental pulls and full app shell integration. No billing or production deployment. Do not store real household data.

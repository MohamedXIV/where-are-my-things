# Cloud spatial persistence — server alpha

Migration 20261203163102_private_spatial_document_api was applied to the existing where-are-my-things development Supabase project. The exact applied SQL is recorded in supabase/migrations. No paid-tier, storage, auth-provider or deployment changes.

- One document per workspace, stored in app_private.spatial_documents, RLS enabled, no direct client grants. The lack of RLS policies is intentional (deny all). Public SECURITY INVOKER RPC wrappers call private guarded functions. Only authenticated can execute them.
- Read verifies the actor against auth.uid(), active workspace and current membership. Save additionally requires owner/editor, locks active membership and space rows, serializes against the existing containment advisory lock, validates document shape, sizes, IDs, anchors, slots, revision and newly linked active nodes. Existing stale binding may be kept for repair. Bound zones cannot be silently omitted. No inventory/history writes.
- Same-current-document replay returns the acknowledged revision; otherwise stale writes reject with 40001. No durable operation receipt or offline edit queue yet. A client losing a response after another subsequent edit must refresh and resolve the conflict rather than silently retry.
- Server cap: 2,000,000 bytes JSON text, revision <= 2147483647, existing schema count and geometry limits. This is a deliberate cloud payload constraint; large local layouts may need to be reduced before cloud use. JSON validation does not enforce a specific catalog template or generated slot geometry, matching the persisted document schema.
- Typed RPC client validates returned document scope and save acknowledgement. Not wired into the cloud UI yet, pending actual authenticated HTTP/RPC and browser integration tests.

## Verification

The rollback-only SQL suite in supabase/tests/spatial_document_api.sql returned 24 passes: owner create and retry, actor spoof and foreign workspace denial, direct table denial, viewer read/write restrictions, editor save, stale revision, foreign binding, bound removal, malformed schema/geometry, stale reference preservation, explicit unbind, revoked membership. Post-test queries confirmed zero temporary users, zero spaces and zero spatial rows, and RLS enabled. Anonymous RPC execution and authenticated direct SELECT/INSERT privilege checks returned false. Security advisor returned the preexisting two warnings for public.rls_auto_enable and an intentional INFO for RLS with no policies on the private spatial table. No new WARN from this migration.

SQL role simulation is not authenticated PostgREST HTTP testing. Concurrent independent connection stress, cloud browser E2E, device-to-device synchronization, offline persistence, and physical GPU tests remain outstanding. Do not enable the cloud editing UI until HTTP authorization and failure behavior are verified.

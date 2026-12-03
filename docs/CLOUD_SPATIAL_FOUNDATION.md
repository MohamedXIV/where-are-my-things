# Cloud spatial foundation

Local and cloud inventory read models now expose a physical workspace ID separately from an actor-scoped session key. Spatial documents belong to the physical workspace; navigation intents and panel sessions use the actor-scoped key. Cloud projections are authorized by the existing inventory controller, not synthesized as local records. The shared SpatialWorkspace accepts a validated document, load state, permission to edit, save callback and photo renderer. The local adapter retains its Dexie transaction and current workspace guard. Cloud viewer presentation can inspect without exposing build or transfer controls. This increment does not connect the cloud controller to spatial persistence or enable cloud editing.

## Next: server contract

Use one optional versioned document per physical workspace, with current membership checks on every read and write. Existing live project provides public.is_space_member(uuid) and public.has_space_role(uuid,text[]), backed by auth.uid() and space_memberships. Owner/editor may save; viewer can read. No public/anon access. Do not grant direct client writes that bypass server validation. Use an explicit revision-checked atomic server command; first save requires null expected revision and revision 1, subsequent saves must preserve document identity and increment exactly once. Verify actor identity, workspace, JSON schema/size/anchor uniqueness, and active binding IDs server-side, retain preexisting stale references for repair, reject omission of bound zones. No mutation of inventory, trip or movement history. Handle lost response with an idempotent operation receipt or explicit conflict/reload; never silently overwrite. Start with online-only acknowledged saves, label them honestly, then design durable offline spatial queue and reconciliation separately.

## Gates before enabling cloud UI

- Migration and SQL rollback tests: unauthenticated, viewer, editor, owner, foreign workspace, revoked membership, stale revision, malformed documents and invalid bindings, concurrent writes.
- Verify real authenticated HTTP RPC reads/writes with distinct users, membership revocation, and no direct table write bypass.
- Wire cloud controller to the shared view only after authorization and persistence tests, with no local demo fallback. Preserve actor scope and fail closed on revoked authorization.
- Add browser cloud integration tests, explicit offline behavior, and account isolation.

No database migration or write was applied in this increment. The connected project was inspected read-only. Existing local Chromium E2E must remain green.

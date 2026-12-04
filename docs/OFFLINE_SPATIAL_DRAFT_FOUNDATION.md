# Offline spatial draft alpha

The additive account-specific Dexie v4/v5 migrations introduce spatialDrafts (one pending edit per workspace) and spatialDraftArchives. The database name includes backend and actor; rows also validate actor and workspace. Staging is atomic and refuses to overwrite an existing pending edit. A saved draft must pass shared spatial validation and increment the confirmed revision exactly once.

The cloud layout adapter stages before network transmission. It requires a previously authorized in-memory layout (including an acknowledged empty layout), editor/owner permissions and no pending inventory mutations. Only confirmed inventory binding IDs are accepted. The display continues to show the last confirmed layout, with an explicit local-pending label and downloadable draft. One pending edit blocks further saves. On re-entry, reconnect, visibility resume or manual refresh, a fresh authorized server read precedes reading or replaying disk data. The Web Locks API serializes same-account/space spatial operations where supported; IndexedDB uniqueness and server revision checks remain backstops.

Fresh server read yields ready, acknowledged (exact normalized document equality), or conflict. Only exact matching row ID plus acknowledged content removes the pending row. A later revision, even if it might contain the edit, is not a receipt. A conflict preserves the original pending document, displays the new confirmed server layout and allows explicit atomic archiving after rechecking the server. Archived drafts are downloadable JSON; no automatic rebase, overwrite or import/restore workflow. Access denial clears in-memory data; stored drafts are not exposed before authorization. No new server RPC or costs.

## Boundaries

The cloud spatial feature remains off by default. No persistent offline inventory snapshot exposure or unauthenticated cold start, no multiple pending edits, no automatic merge, no realtime push. An unacknowledged validation/network failure retains the draft rather than discarding it; additional recovery for definitive validation errors is still needed. Browser tests now exercise pending offline staging, reconnect, page closure and replay after fresh authorization, conflict archive and existing multi-account paths. Results must be verified for the exact PR head before claiming these tests passed.


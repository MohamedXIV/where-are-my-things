# Pre-Gemini photo-first alpha consolidation

This branch includes the entire chain of PRs #26–#37 and the new photo-first slice. The cumulative PR targets main for a single review. Do not merge the overlapping stacked PRs independently after the cumulative PR is merged; reconcile them against main. No automatic merge or production deployment.

Cloud capture accepts camera/gallery images first, up to eight, with on-device JPEG compression and removable draft previews. A single IndexedDB transaction writes the item create followed by all dependent photo commands, retaining both Blobs and stable IDs. This is local atomicity, not one cross-service cloud transaction: inventory may be confirmed before uploads complete. Original files max 1280 px / 512 KiB; thumbnail max 320 px / 64 KiB. Pending byte quota counts both files. Conflict archives export both bytes.

Migration 20261202163149 extends private reservation/finalize semantics to a pair of immutable objects. Legacy single-image commands still work. Only finalized pairs appear in the authorized workspace preview catalog. Cards/search/detail load thumbnails near the viewport with authenticated downloads; full photos are opened explicitly in the item's gallery. No public URLs. Legacy photos without a thumbnail remain available through the full-image view; no backfill.

12 grouped rollback-only SQL checks passed for metadata/authorization with simulated finalized rows; no actual binary upload or browser test. Two new domain tests cover batch admission/order and byte bounds. No new Gemini work.

Release gates remain: real browser and actual Storage/REST sessions, auth setup (Google deferred), concurrent writers, secure photo deletion/cancel/orphan cleanup and legacy thumbnail backfill, complete cold-start offline, reusable containers and full cloud/local parity, Android/PWA packaging and deploy. No sensitive data until those checks. No paid-tier changes. Existing platform advisor warnings are not fixed by these changes.

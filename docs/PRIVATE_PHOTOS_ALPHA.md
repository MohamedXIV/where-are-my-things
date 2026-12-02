# Private photo storage alpha

Stacked on PR #27. Migration 20261202101549 is applied to the development Supabase project. Google OAuth remains deferred.

- Private bucket space-photos: JPEG only, 512 KiB maximum per object. Temporary alpha caps: 8 reserved photos per item and 500 per space, including pending reservations. These are not a global billing cap.
- Each upload requires an authorized, actor-bound reservation with a canonical space/item/photo path. Only the creating owner/editor may upload the pending path. Ready photos are immutable; current space members may read them. No direct app table grants, public URLs, signed URLs, overwrite or deletion policy.
- A photo becomes visible only after finalize checks the Storage object metadata for MIME and expected size. This is not content inspection, server-side decoding or a cryptographic proof of bytes. Replaying reserve/finalize handles interrupted responses.
- Browser compression redraws into Canvas (removes original EXIF metadata), tries dimensions up to 1280px and reduces JPEG quality/dimensions as needed. Input size and pixel checks apply; unsupported codecs may fail. No separate thumbnails yet; fetch image bytes only on explicit viewing via authenticated download. Object URLs are revoked when closed/unmounted.
- Pending compressed Blob is durable in an actor/backend-scoped IndexedDB queue, one pending upload per space. Retry is manual in this alpha. The queue is cleared only after successful finalization. No signed URL persistence. Logical local isolation, not encrypted storage.

## Verification and release gates

17 rollback-only SQL metadata and authorization scenarios passed using simulated JWT claims and authenticated/anon roles, including simulated finalized metadata. This is not a Storage HTTP integration test. No object was actually uploaded. Test real upload, duplicate response recovery, MIME/size metadata, authenticated download, viewer/outsider denial and sign-out with actual sessions before using real data. Browser compression, quota exhaustion and restart behavior still require tests.

Follow-ups: thumbnails, location photos, delete/cancel with safe object lifecycle and orphan cleanup, multiple queued uploads and reconnect scheduling, offline cache/purge policy, per-project quota controls, and real-device validation. Do not use sensitive data or treat caps as guaranteed free-tier protection. No paid-tier or production changes.

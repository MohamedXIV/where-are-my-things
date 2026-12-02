# Cloud inventory vertical slice

This is a deliberately narrow alpha, stacked on PR #26. It does not replace the full local demo or finish #7/#8. OAuth configuration is postponed.

## Database
Migration 20261202100827 adds authenticated invoker RPCs delegating to narrowly scoped private functions. Every call checks the actual JWT user against the explicit actor ID and space membership; writes require owner/editor. Direct table privileges, Storage, and legacy move RPCs remain revoked. Creation commits item, allocation, history and replay receipt atomically. Moves delegate to version-aware move v2. Snapshot currently returns a full space; pagination/delta sync and complete metadata, photos, containers, trips and packing are future work.

## Browser alpha
The configured-cloud account gate mounts a bilingual inventory panel keyed by actor and space. IndexedDB names include backend and actor; cached snapshots and pending commands are separate from the local demo. A successful server read is required before showing inventory in a newly mounted panel. Cached data may remain visible while an already authorized panel is offline. Sign-out unmounts the UI; this is logical isolation, not encryption at rest or protection against a person with browser developer tools. A newly opened offline session cannot yet bootstrap.

One durable command per space is allowed initially. Create and move commands are saved locally before sending. Retries reuse the exact command and operation ID; a server conflict blocks retry until discarded. No optimistic mutation of the confirmed snapshot. Sync manually or on reconnect, re-authorizing before pushing and pulling after success. Concurrent tabs may send the same command, which is idempotent server-side. Complete multi-command dependency queues, permanent failure resolution, incremental pull, cache lifecycle, account-specific full Dexie repository, and real-device tests are still needed.

## Verification
16 rollback-only SQL scenarios passed against the development project using synthetic identities and authenticated/anon roles, recorded in supabase/tests/cloud_inventory.sql. Browser, real JWT/OAuth, and IndexedDB multi-tab behavior are not yet verified. Do not use real household data. No billing or production changes.

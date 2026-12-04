# Approved implementation roadmap

The [approved product vision](APPROVED_PRODUCT_VISION.md) is the scope authority (2026-12-03). The original release gates are retained below; new feature work does not waive them. Inventory first, optional 3D second. Gemini deferred pending separate approval.

| Phase | Work | Tracking |
| --- | --- | --- |
| 0 | Consolidation and verification; exact-head CI, review, approval before merge | #38, #15 |
| 1 | Standalone floating inventory, live location panels and safe transfers | #39 |
| 2 | Versioned spatial documents and persistence | #40 |
| 3 | Parametric furniture and stable storage zones | #41 |
| 4 | Lazy Babylon.js single-room workspace | #42 |
| 5 | Apartment and 2D floor plan | #43 |
| 6 | Visual inventory search and navigation | #44 |
| 7 | Cozy diorama polish, mobile, accessibility and optimization | #45 |
| 8 | Platform and release verification | #2, #3, #4, #6–#13, #15–#17 |
| Deferred | Gemini (separate explicit approval required) | #5, #14, #18 |

Phase 1 must work without Babylon.js. Reuse shared inventory reads, writes, quantity allocation, travel restrictions and conflict recovery. No new infrastructure or mandatory spatial setup. Older speculative feature issues remain recorded but are not part of the current implementation sequence.

## Dual 2D / 3D spatial presentation

User approved 2D and 3D operation on the same spatial document and inventory domain. Neither view is mandatory. Both must eventually support inspection, opening inventory panels and safe transfers, plus appropriate spatial editing controls. Prefer a simple usable 2D room/footprint view before requiring Babylon.js; 3D adds furnishing and inspection, not a competing location model. Keep window state and view selection transient and renderer-independent. Switching views must not discard open panels or pending transfer confirmation within the same authorized workspace.

The current window host is an initial integration seam, not a delivered floor-plan editor or Babylon scene. Phase 2 defines shared geometry, units, validation and persistence; the renderers follow. See [INVENTORY_WINDOW_HOST.md](INVENTORY_WINDOW_HOST.md).

## Consolidation and release policy

PR #38 is the cumulative alpha foundation. Do not independently merge overlapping #26–#37 after consolidation. CI at baseline 5fcfa658485c20ddbd84ba68516d9d59b60cbe22 passed type checking, domain tests and build (run 46928959841); this is not real browser/HTTP/Storage verification. Maintain the gates in [PRE_GEMINI_ALPHA.md](PRE_GEMINI_ALPHA.md). Do not store sensitive household data until release gates pass. Do not merge, deploy or modify billing without authorization.

## Current verified status (2026-12-04)

Feature scope frozen: finish the approved journeys, do not add unrelated functionality. Gemini remains deferred. Treat the following as evidence, not a release sign-off.

| Area | Current evidence / remaining gate |
| --- | --- |
| Local inventory and spatial workspace | Local Chromium production smoke passed: room, furniture, binding, stale draft, search reveal, renderer switching, reload and narrow RTL. Broader capture, nested containers, packing and ZIP/photo restore still require end-to-end verification. |
| Shared 2D/3D | Parametric furniture, apartment/room/object focus, floating windows and visual search implemented; PR #64 merged (CI #47295524796): 3D move/yaw gizmo initialization, accessible preview, save/discard and persisted transform verified in Chromium. PR #65 merged (CI #47297145512): real 2D pointer world drop and server allocation integrity verified. Native gizmo drag, 3D canvas drop and physical touch remain. PR #69 merged (CI #47331212629): shared palette, dynamic cutaway and camera controls verified. Doors/windows, subdivisions and movable container transfer remain. PR #66 merged (CI #47298978193): 390x844 single/compare panels, hidden destination transfer and RTL verified. Physical touch remains. |
| Cloud persistence | Hosted dev migration #10 applied; 24 rollback SQL checks. Private table + authenticated revision-checked RPC. 19 real HTTP checks passed in isolated Supabase CI. |
| Shared cloud workspace | PR #61 merged, CI #47169126204 passed three-account Chromium E2E with owner/editor/viewer, stale conflict and workspace isolation. Cloud flag remains off by default; hosted endpoint and actual Google OAuth are not verified. |
| Offline spatial | PR #62 merged; CI #47180057607 verified durable single pending edit, reconnect replay, page-closure recovery and conflict archive. PR #63 merged; CI #47268047626 verified real validation rejection, restart, archive and resumed editing. No unauthorized cold start or multiple-edit queue. |
| Release | PR #67 merged; CI #47303695757 verified service-worker cache deduplication (7514.64 KiB local build) and offline photo deep-link/reload. PR #68 merged (CI #47324410543): local startup 253757 gzip bytes; pre-auth cloud startup 226426 gzip bytes; PWA offline deep link passed. Android native permissions/camera/OAuth, physical GPU/mobile tests, backup recovery and hosted multi-device verification remain. PR #70 merged (CI #47331818667): 37 real private binary Storage checks in disposable Supabase passed; hosted binary HTTP verification remains. |

Latest evidence and outstanding functional closure (including Android APK and photo lifecycle) are in [ORIGINAL_SCOPE_CLOSURE.md](ORIGINAL_SCOPE_CLOSURE.md). The earlier status table is historical evidence. Next order: follow [ORIGINAL_SCOPE_CLOSURE.md](ORIGINAL_SCOPE_CLOSURE.md) to finish the approved functional scope and verification without scope expansion. Encryption RFC #71 is a separate design track, parked pending dedicated discussion; security remains a public-release blocker. No Gemini until separately approved.

## Security-first release policy (2026-12-04)

Security is a blocking release gate. See [SECURITY_RELEASE_GATES.md](SECURITY_RELEASE_GATES.md). No real household data or public beta until the security evidence and residual risks have been reviewed; no paid services or hosted configuration changes without explicit owner approval.

## Original release gates (retained)


Source-code presence is not proof of production readiness. The [product specification](PRODUCT_SPEC.md) describes the broader vision; this roadmap tracks release gates.

## Now — Local alpha

- [ ] Reproducible dependency installation, type checking, domain tests and production build.
- [ ] Clean first-run onboarding, with explicit opt-in sample data and a safe empty workspace.
- [ ] Test capture, search, nested containers, movement and packing on touch and desktop in Arabic and English.
- [ ] Verify quantity conservation, packing transitions and cycle prevention.
- [ ] Validate ZIP backup/restore, including photos, schema versions, ownership and recovery.
- [ ] Verify PWA installation, offline reload, deep links and updates.

## Next — Private family beta

- [ ] Configure an isolated Supabase development project and test migrations and policies.
- [ ] Implement real session-driven onboarding, personal spaces, invites, role enforcement and account-scoped local data.
- [ ] Implement complete two-way sync: records, allocations, photos, history, trips and packing.
- [ ] Make mutations transactional, version-aware and idempotent; handle conflicts and restart recovery.
- [ ] Test cross-space isolation and private Storage using multiple accounts.
- [ ] Verify secure OAuth, honest sync indicators, and safe data recovery.
- [ ] Run end-to-end multi-device tests.

**Release gate:** do not store real household data until authentication, authorization, sync, quantity integrity and backups pass.

## Later — Mobile and intelligent assistance (AI deferred)

- [ ] Build and test Android via Capacitor, including native camera/gallery, permissions and OAuth redirects.
- [ ] Verify PWA and Android parity.
- [ ] Deferred until separately approved: deploy and test optional Gemini features, consent, input validation, rate limiting and quota handling.
- [ ] Polish batch capture, search, packing suggestions, QR scanning and reminders.
- [ ] Refine capture speed, accessibility, and mobile packing UX.

No automatic paid-tier upgrades, public inventories, client secrets or AI dependency for core features.

## Definition of done

Working behavior, passing relevant tests, privacy and edge cases addressed, and accurate documentation. Keep the backlog small and prefer complete user journeys over additional screens.

# Original-scope closure checklist — 2026-12-04

Authority: APPROVED_PRODUCT_VISION.md, especially sections 7–18, and ROADMAP.md. This is a functional closure audit, not security or launch approval. Keep feature scope frozen. Encryption design is parked as separate draft PR #71 (CI #47336392446 passed); do not merge or implement that RFC as part of these tasks. Security remains a mandatory release gate in SECURITY_RELEASE_GATES.md. Gemini remains deferred.

| Phase | Existing evidence | Remaining original scope |
| --- | --- | --- |
| 0 | Consolidation #38, approved roadmap; verified main | Maintain exact-head gates |
| 1 | #46–48 panels/window host; #65 world drop; #66 narrow compare/chooser | Physical touch and quantity-split end-to-end; actual movable-container transfer respecting travel and containment |
| 2 | #49–50 versioned shared document, #58 cloud API, #62–63 durable edits and recovery | Door/window records and wall openings in shared local/cloud schema; safe lifecycle and full cold-start/offline policy |
| 3 | #51 procedural catalog (11 named types plus generic), generated stable slots | Adjustable subdivisions and appearance (colors/materials); preserve stable IDs and bound storage; optional animated compartments if justified |
| 4 | #52 Babylon lazy renderer; #55 graphical editor; #64 move/yaw gizmos; #65 world target bridge | Native pointer gizmo drag, actual 3D canvas drop, dimensions through existing controls; direct scaling only if needed, not a substitute for reliable numeric editing |
| 5 | #53 apartment, rooms, corridors, rectangular footprints and focus; #69 dynamic cutaway | Door/window editing, placement and visualization; complete wall/room editing within simple rectangular scope. Polygon support is a future-compatible extension, not a requirement to build CAD. |
| 6 | #54 visual search, allocation-aware navigation, highlight and panel; #61 cloud parity for search | Compartment reveal when appropriate; real photo navigation checks |
| 7 | #66 mobile panels, #67 PWA cache, #68 startup, #69 palette/cutaway/camera controls | Actual-device visual inspection, readability, touch, camera transitions and lightweight selection/compartment effects. Avoid expensive shaders or expanding scope. |
| 8 | CI #47331818667: 19 spatial REST + 37 private binary Storage checks and Chromium suites; hosted SQL checks | Broader capture/nested containers/packing/lending/quantity flows; cloud parity incl. movable containers, deletion, reusable bags, travel-safe moves; photo cancel/delete/orphan cleanup and thumbnail backfill; real backup/restore; multi-tab/concurrent inventory and offline restart; PWA install/update; Android camera/gallery/permissions; hosted OAuth/Storage/multi-device/deploy; independent security review |

## Ordered remaining work

1. Complete local backup/restore browser regression with genuine bundled image bytes, spatial IDs/bindings, original-space preservation and malformed archive rejection (PR #72 merged, CI #47337321576 passed). Current ZIP remains plaintext and local-only; test with synthetic/demo data only.
2. Finish the missing approved spatial capabilities: minimal doors/windows (#73/#74 merged; CI #47349043416 and #47349784552 verified local and disposable cloud editor, hosted activation gated), safe subdivisions/appearance customization (#75/#76 merged; CI #47361201895 and #47364975760 verified local and disposable cloud; hosted activation gated), compartment reveal (#77 merged, CI #47368208740). Keep versioned 2D/3D shared domain and cloud validation consistent; no speculative polygon/CAD expansion.
3. Complete real movable-container inventory transfers and cloud parity: local #78 merged (CI #47371799837); cloud #80 merged (CI #47383666592: 34 container HTTP checks and real browser offline queue replay, nested contents and read-only viewer). Local atomic spatial relocation #82 merged (CI #47384848000). Local packing integrity #83 candidate includes real browser quantity and rollback checks. Spatial relocation and trip-aware moves remain. Cover photo lifecycle and actual capture/packing journeys.
4. Test full offline/reconnect and concurrent writers (#79 merged, CI #47373076034 verified coalesced spatial refresh), real 3D picking (#81 merged, CI #47376385861 verified actual WebGL canvas drop and server movement), native gizmo interaction, mobile/PWA installation and update, Android packaging and physical-device checks.
5. Track hosted integration and public-release blockers separately. Google OAuth was deferred; do not configure it or create hosted fixtures without approval. Security and encryption decisions must be resolved before real household data/public beta.

No item is marked complete solely because a component exists. Update this checklist with precise PR/CI and test evidence, distinguish automated vs physical/hosted verification, and preserve any scope changes explicitly. No paid purchases, production deployment, Gemini or encryption migrations.

## Evidence update — 2026-12-04

- #83 merged: atomic local packing, CI #47386191877; #84 merged: native pointer move gizmo and real packing/unpacking, CI #47387412627.
- #85 merged: atomic cloud spatial relocation (29 authenticated relocation checks and offline browser confirmation), CI #47392280316.
- #86 merged: scoped local panel travel protections, CI #47391202222; #87 merged: scoped local spatial relocation, CI #47395409916; #88 merged: ordinary legacy movement boundary, CI #47403472147.
- #89 merged: canonical cloud trip-scoped movement migration and flagged UI, CI #47409094736 (67 container/relocation HTTP checks, browser unrelated transfer and protected ancestor). Hosted activation remains gated; container creation during a trip still conservatively blocked.
- Android debug build candidate: see ANDROID_VERIFICATION.md. No physical-device evidence yet. Remaining original scope includes cloud deletion/reusable bag and photo lifecycle, capture/lending/quantity, offline cross-tab/device checks and PWA install/update. Security and hosted rollout remain independent gates.

## Consolidated closure audit — 2026-12-04

Verified merged:
- #90 Android debug APK, CI #47415525021, Android #47415525238: package com.aynashyai.app, min SDK 24, target SDK 36. Generated native project and dependencies are ephemeral CI artifacts; persistent native source and physical-device tests remain.
- #91 private photo revocation, CI #47419463484: 23 authenticated revocation checks.
- #92 service-only physical cleanup, CI #47421627842: 12 real Storage API cleanup checks, tombstone retained. No scheduled production job or quota release.
- #93 ready photo revocation UI, CI #47425223836: owner confirmation/cancel, viewer read-only and refreshed list; Android #47425223782.

Verified on separate candidate heads, combined here pending exact-head CI:
- #94 pending photo cancellation, CI #47425288947 and Android #47425288865: 14 HTTP checks, offline browser cancellation and reconnect without upload, canonical migration.
- #95 guarded ordinary local soft deletion, CI #47425473734 and Android #47425473757: write-free rejection of trip-linked and container deletion, ordinary unrelated deletion preserves hierarchy, history and trips.

### Remaining functional work (not new scope)
1. Cloud versioned ordinary item deletion with photo revocation, trip/lending/containment safeguards, explicit conflict handling and browser evidence. Dedicated safe container deletion remains unresolved (never cascade silently).
2. Reusable physical travel bags and packing/unpacking cloud parity; check reservations and quantity conservation against concurrent commands.
3. Photo cleanup scheduling/retention and quota policy, legacy thumbnail backfill, cancellation at quota, cross-device already-loaded preview invalidation.
4. Complete real capture/search/lending/return/quantity split journeys in both languages, concurrent tabs and offline restart; distinguish deliberately authorization-gated cloud cold start from local-first access.
5. PWA install/update, persistent Android native source/lockfile, camera/gallery/permissions/touch and physical GPU/device verification.
6. Hosted synthetic multi-device, OAuth and actual deployment verification only after explicit approval and the security track. No real household data before security release gates. Encryption RFC #71 and Gemini remain separate.

The original vision's main spatial and inventory foundations are implemented and browser-tested, but the original functional closure and release verification are NOT complete. Do not close outstanding tracking issues or mark the product release-ready on build success alone. No paid services or hosted changes.

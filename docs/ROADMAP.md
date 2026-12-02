# Product roadmap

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

## Later — Mobile and intelligent assistance

- [ ] Build and test Android via Capacitor, including native camera/gallery, permissions and OAuth redirects.
- [ ] Verify PWA and Android parity.
- [ ] Deploy and test optional Gemini features, consent, input validation, rate limiting and quota handling.
- [ ] Polish batch capture, search, packing suggestions, QR scanning and reminders.
- [ ] Refine capture speed, accessibility, and mobile packing UX.

No automatic paid-tier upgrades, public inventories, client secrets or AI dependency for core features.

## Definition of done

Working behavior, passing relevant tests, privacy and edge cases addressed, and accurate documentation. Keep the backlog small and prefer complete user journeys over additional screens.

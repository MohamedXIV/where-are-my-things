# أين أشيائي؟ — Product Specification & Implementation Checklist

## 1. Product Vision

**أين أشيائي؟ (Where Are My Things?)** is a bilingual (Arabic RTL / English LTR), mobile-first, photo-first, offline-first personal and family inventory and travel packing companion.

Core questions it answers immediately:
- What belongings do we have?
- Where did we put them?
- Who moved them, and when?
- What should we take on our upcoming trip, and have we packed everything?
- Which bag contains a particular item?

## 2. Architecture Summary

- **Frontend SPA**: React 19, TypeScript (strict), Vite, Tailwind CSS v4, shadcn/ui primitives, Lucide icons, React Router, Zustand, TanStack Query, react-i18next, dnd-kit.
- **Offline-First Persistence**: Dexie (IndexedDB) storing spaces, unified containment nodes (locations & movable containers), belongings, split quantity allocations, photos (EXIF-stripped compressed blobs + thumbnails), movement history, trips, packing entries, packing templates, and a durable idempotent `sync_outbox`.
- **Backend & Security**: Supabase PostgreSQL with Row Level Security (RLS), Supabase Auth (Google Sign-In), private Supabase Storage buckets, Realtime subscriptions, and authenticated Supabase Edge Functions for optional Gemini AI features.
- **Standalone / Local Dev Mode**: When `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` are unset, the app operates in a clearly labeled **Local Mode** backed by Dexie with realistic family seed data and full offline sync queue simulation—without faking a cloud connection.
- **Multi-Platform Readiness**: Installable PWA via `vite-plugin-pwa`, Capacitor-ready platform adapters (`src/platform/*`), portable ZIP backup/restore (`fflate`).

## 3. Unified Containment Model

Locations and movable containers share a single source of truth (`ContainmentNode` / `nodes` table):
- Fixed locations (`kind = 'location'`): Apartments, rooms, wardrobes, shelves, drawers, cars.
- Movable containers (`kind = 'container'`): Suitcases, backpacks, storage boxes, toolboxes.
- Ordinary items (`belongings`) reference their container/location via `item_allocations` (supporting single items, quantity-based items, split quantities across locations, lent state, and explicit `unknown` location).
- Moving a container updates only its own `parent_id`; all descendant items and nested containers resolve their effective breadcrumb dynamically without rewriting descendant records.

## 4. Phased Implementation Checklist

### Phase 1 — Core Inventory (Implemented in Initial Vertical Slice)
- [x] Application shell, responsive mobile bottom navigation + desktop rail, light/dark themes
- [x] Arabic (RTL, Egyptian-friendly wording) and English (LTR) localization via `react-i18next`
- [x] Personal and family spaces with Owner / Editor / Viewer roles and invite links
- [x] Arbitrary-depth recursive locations & movable containers with cycle prevention
- [x] Photo-first Quick Capture with client-side EXIF stripping, compression, thumbnails, and quick inline location creation
- [x] Belongings with individual & quantity tracking, split allocations, lent state, and explicit unknown location
- [x] Instant offline Arabic/English normalized search (diacritics, hamza/taa marbuta normalization, Egyptian colloquial synonyms)
- [x] Quick Move from item details or search results with atomic Movement History timeline
- [x] Supabase PostgreSQL migration, RLS policies, Storage policies, atomic move RPC, and Edge Function scaffolding
- [x] Dexie offline persistence + durable idempotent Sync Queue with conflict detection

### Phase 2 — Travel & Packing (Core Foundations Implemented)
- [x] Trip creation with destination, dates, travelers, and reusable inventory bags
- [x] Interactive Packing Board with dnd-kit drag-and-drop AND tap-based mobile packing controls
- [x] Packing states (`planned`, `packed`, `unpacked`, `skipped`) with atomic inventory location updates on pack confirmation
- [x] Post-trip Unpacking workflow returning items to their previous location or a chosen location
- [x] Reusable packing templates from existing trips

### Phase 3 — Intelligent Assistance & Utilities
- [x] Replaceable AI service layer (`src/services/aiService.ts`) & authenticated Supabase Edge Function (`supabase/functions/ai-assist/index.ts`)
- [x] Optional opt-in smart image tagging, natural-language query translation, and trip packing suggestions with privacy notice & graceful unavailable handling
- [x] QR code labels for containers and locations
- [x] Portable ZIP backup & restore (structured JSON + local images)

### Phase 4 — Platform Readiness
- [x] Installable PWA manifest, service worker (`vite-plugin-pwa`), icons, and in-app install prompt (`PWAInstallButton`)
- [x] Platform abstraction layer (`src/platform/*`) with browser/PWA implementations and Capacitor hooks
- [x] `capacitor.config.ts` and Android setup documentation
- [ ] Native Android APK build & verification with `@capacitor/android`, `@capacitor/camera`, `@capacitor/filesystem`, `@capacitor/browser`
- [ ] End-to-end multi-user Supabase RLS integration tests against a live Supabase project

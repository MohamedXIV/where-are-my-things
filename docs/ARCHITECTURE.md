# Architecture & Setup Guide — أين أشيائي؟

## 1. Directory Structure

```text
src/
├── components/
│   ├── ui/               # Reusable shadcn/ui-styled primitives (Button, Dialog, Input, Tabs)
│   ├── layout/           # AppShell (Mobile Top Bar + Bottom Nav, Desktop Sidebar), PWAInstallButton
│   ├── items/            # ItemCard, MoveBelongingDialog, QrLabelDialog, PhotoSurface
│   └── locations/        # LocationPicker, CreateLocationDialog, BreadcrumbTrail
├── domain/               # Pure TypeScript business logic (unit-tested with node:test)
│   ├── types.ts          # Core domain entities, roles, sync ops, packing states
│   ├── containment.ts    # Dynamic breadcrumb resolution, cycle prevention, quantity splitting
│   ├── search.ts         # Arabic/English normalizer + offline ranked search
│   ├── syncQueue.ts      # Idempotent sync outbox deduplication & conflict detection
│   └── __tests__/        # Automated node:test unit tests
├── db/
│   ├── dexie.ts          # Dexie IndexedDB schema, reactive queries, local mutations, seed data
│   └── backup.ts         # Portable ZIP export & import via fflate
├── i18n/
│   ├── index.ts          # i18next setup & RTL/LTR document syncing
│   └── resources.ts      # Complete Arabic (Egyptian-friendly) & English translation dictionaries
├── platform/
│   ├── types.ts          # Platform interfaces (Camera, ImageProcessor, Connectivity, AuthRedirect, Share)
│   └── browserAdapter.ts # Web/PWA & Capacitor bridge implementation (EXIF-stripping Canvas compression)
├── services/
│   ├── supabase.ts       # Optional Supabase client initialization & Local Mode detection
│   ├── syncEngine.ts     # Incomplete push sync; pull and reconciliation remain release gates
│   └── aiService.ts      # Replaceable Gemini AI service invoking Supabase Edge Function
├── store/
│   └── useAppStore.ts    # Zustand UI state (activeSpaceId, theme, language, syncStatus)
└── pages/                # Route screens (Home, Items, ItemDetail, Capture, Locations, LocationDetail, Search, Trips, TripDetail, Settings)

supabase/
├── migrations/           # Version-controlled PostgreSQL schema, RLS, Storage policies, atomic RPCs
└── functions/ai-assist/  # Authenticated Gemini Edge Function (API key strictly server-side)
```

## 2. Key Architectural Decisions

1. **Single Source of Truth for Containment**:
   Movable containers (suitcases, backpacks, storage boxes) are represented as a `ContainmentNode` linked to a `Belonging` record (`isContainer: true`, `containerNodeId`). Moving a container updates only `node.parentId` and writes a single `MovementEvent`. Effective breadcrumbs of every item inside the container are computed dynamically via `resolveBreadcrumb()`, eliminating stale descendant paths.
2. **Offline-First Sync Outbox**:
   Every mutation writes immediately to Dexie (optimistic UI) with a client-generated UUID and appends an idempotent `SyncOperation` (`operationId`, `entityType`, `entityId`, `baseVersion`, `payload`) to `syncOutbox`. When Supabase is configured and online, `syncEngine` flushes operations in order using server-side idempotency checks (`processed_operations`) and detects version conflicts instead of silently overwriting concurrent family moves.
3. **Privacy-First Photos**:
   Captured images are decoded via browser `<canvas>` to strip EXIF metadata (including GPS coordinates), resized to a clear recognition resolution (max 1280px JPEG @ 0.82 quality), and paired with a compact 320px thumbnail stored locally in Dexie before upload.
4. **Zero Cloud Lock-in**:
   Users can export their entire active space (JSON metadata + compressed photos) as a standard `.zip` archive and restore it on another device at any time.

## 3. Supabase Setup Instructions (Manual Configuration)

1. Create a free-tier Supabase project at https://supabase.com.
2. Apply the initial migration in Supabase SQL Editor or via CLI:
   ```bash
   supabase db push
   ```
   using the timestamped migrations in `supabase/migrations/`. Both match the remote development project's recorded migration history. Verify with `supabase migration list` before pushing. **Client access is intentionally revoked at this stage**; do not configure real household accounts or deploy a cloud-enabled frontend until #8, #9 and #7 pass their release gates. The legacy move RPC is disabled; `move_belonging_v2` needs a later client integration and authorization migration.
3. After authentication and authorization release gates pass, enable **Google** provider under **Authentication → Providers** and add your web URL and Capacitor deep link (`com.aynashyai.app://auth-callback`) to **Redirect URLs**.
4. Set client environment variables in `.env.local` (or Vercel project settings):
   ```env
   VITE_SUPABASE_URL="https://YOUR-PROJECT.supabase.co"
   VITE_SUPABASE_ANON_KEY="YOUR-ANON-KEY"
   ```
5. (Optional) Deploy the Gemini Edge Function:
   ```bash
   supabase secrets set GEMINI_API_KEY="your-key" GEMINI_MODEL="gemini-4-hydrogen"
   supabase functions deploy ai-assist
   ```

## 4. Capacitor Android Packaging

1. Build the static SPA:
   ```bash
   npm run build
   ```
2. Add Android platform (requires Android Studio / SDK locally):
   ```bash
   npm install @capacitor/cli @capacitor/android @capacitor/camera @capacitor/filesystem @capacitor/browser
   npx cap add android
   npx cap sync android
   npx cap open android
   ```
3. Configure deep-link intent filter in `AndroidManifest.xml` for `com.aynashyai.app://auth-callback` so system-browser OAuth returns cleanly to the app.

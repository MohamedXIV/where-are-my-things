# Startup bundle budget

PR #67 verified the PWA cache deduplication: local production build reported 7514.64 KiB, and the browser measured 7695551 cached bytes with six canonical sample photos and no legacy copies. Offline deep-link and reload passed with the legacy IndexedDB photo reference.

This change separates the configured cloud account bootstrap from LocalApp and moves non-home local routes behind React.lazy. The cloud inventory is loaded after the authenticated workspace is resolved, not at sign-in. The backend configuration is read without importing the Supabase SDK in the outer entry point. Loading and error boundaries provide bilingual status and an explicit reload option; no automatic reload or data mutation.

Vite manifest static-import closure counts the outer entry and mode-specific bootstrap (including local home), reports raw and gzip bytes, checks that the optional route entries are outside it, and enforces a ceiling below the previous cloud monolithic chunk (1248270 bytes). These are build graph estimates, not measured network transfer or post-login first-interaction latency. The existing Chromium local/cloud and installed service-worker regressions remain required. Both builds retain complete precaching of emitted application chunks to preserve offline navigation, including Babylon. Do not conflate initial route JS savings with reduced service-worker installation bytes.

Cloud spatial feature flag remains unchanged. No server migration, hosted deployment, billing or new dependencies.

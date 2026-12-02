# Account & family spaces alpha

## Mode boundary

Without Supabase configuration the existing local demonstration app runs unchanged. With Supabase configuration only the account alpha is mounted: it never seeds or reads the local demonstration inventory and never starts its outbox. Account data is kept in a session-keyed React component, not in Dexie. This is temporary until account-scoped offline inventory and synchronization are implemented. Do not store real household records yet.

## Web OAuth setup

In a development Supabase project, enable Google under Authentication / Providers and configure the OAuth client ID and secret in Supabase, not in frontend code. Configure the Google OAuth authorized redirect URL using the exact callback shown in Supabase. Allow the local web origin (e.g. http://localhost:3000) and eventual approved HTTPS deployment in Supabase redirect settings. Use the actual Vite origin if different. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in ignored .env.local using the public project URL and publishable/anon key. Never use a service-role key. Native Android OAuth is intentionally disabled until deep-link handling is implemented.

## Account API

Authenticated callers can bootstrap a unique personal space, list their own memberships, create a family space, create email-bound invitations as a family owner, accept a valid invitation matching their verified email, and change non-owner family roles. Public invoker wrappers call narrowly scoped private functions with explicit authentication/authorization checks and fixed search paths. Direct table access, storage and movement remain revoked. Do not expose app_private in Data API settings. Invitations expire in seven days, are single-use, and store hashes only; codes are displayed once for manual private sharing. No email service is configured. Owner transfer, removing members, revocation UI and invitation rate limits remain follow-ups.

## Verification

2026-12-02: migration 20261202094455 applied to the development project. The rollback-only SQL test in supabase/tests/account_spaces.sql passed 16 scenarios with authenticated and anon SQL roles and simulated JWT claims. Actual Google sign-in, browser/mobile UX, REST end-to-end authorization, offline account data and concurrency remain unverified. The two pre-existing platform rls_auto_enable advisor warnings remain; no new warning was reported. Do not configure production or real household data until the other release gates pass.

# Security and privacy release gates

Treat household inventory, precise storage locations, household layout, photographs, membership data, movement history and travel dates as sensitive personal data. Do not invite real households or enable public release until security evidence is reviewed. OWASP ASVS 5.0 Level 2 is the target verification baseline for applicable controls; this is a target, not certification. See https://github.com/OWASP/ASVS/tree/master/5.0 and https://supabase.com/docs/guides/storage/security/access-control.

## Threat model and required evidence

| Threat | Required control and acceptance evidence |
| --- | --- |
| Cross-account access, guessed IDs and stale roles | Deny by default; server verifies actor, current membership, role and resource scope on every sensitive RPC and Storage operation. Test anonymous, owner, editor, viewer, outsider, spoofed actor, foreign resource IDs, role downgrade, membership removal and concurrent mutations with real JWTs. |
| Account compromise | Require MFA for infrastructure administrators; verify OAuth redirect allowlist, account recovery, session revocation and rate limits. Evaluate optional or required user MFA and step-up for invitations, export, deletion and sensitive role changes before beta. |
| Photo exposure or malicious uploads | Private bucket only; authenticated retrieval, no public/signed sharing by default, exact scoped reservations, upload byte/type/decoded-image limits, EXIF removal via safe re-encoding, no active file content, bounded quotas and safe lifecycle cleanup. Real binary positive/negative HTTP tests required. MIME labels alone are not content validation. |
| Shared, lost or compromised device | Account-scoped IndexedDB is separation, not encryption. No unauthorized cold-start cache exposure. Explicit local data retention and clearing policy, offline warning, device lock guidance, no silent destruction of pending edits. Assess encryption with a user-held key and recovery trade-offs; don't claim E2EE unless all relevant data and key flows actually implement it. |
| XSS, dependency compromise or malicious build | Restrictive tested CSP and browser headers, no unsafe HTML from user data, pinned/reproducible dependencies, dependency/secret scans, least-privilege CI, protected main and reviewed releases. Avoid persistent authenticated API/photo responses in Service Worker caches. |
| Abuse, excessive resource consumption and cost | Server-enforced account/storage/request quotas and limits, rate-limit auth/invitations and expensive RPCs, budget alerts, sanitized security telemetry, incident plan. No unbounded retry or public upload. |
| Accidental or malicious deletion | Tested encrypted backup/export design, authorization and reauthentication for sensitive export/deletion, restore into isolated scope, retention/deletion policy for photos, snapshots, archives and account data; review provider backup recovery objectives. |
| Sensitive data shared with AI or third parties | No Gemini until explicit design and consent review; minimize/redact inputs, no automatic household-photo or travel-data sharing, review processor retention and data residency. |

## Release sequencing

1. Authorization and storage verification; maintain automated cross-account regression suite with real binary JPEG fixtures on disposable Supabase.
2. Authentication/session/device privacy, HTTP headers and dependency/secret scanning.
3. Quotas, incident response, deletion/retention and encrypted backup recovery.
4. Separate pre-production and hosted verification with synthetic accounts, explicit approval before creating hosted fixtures, security regression and independent penetration test before public launch. Check physical Android, browsers and PWA.
5. Document evidence and residual risks. No unresolved critical/high findings. No claim of certification or absolute security.

Security regressions block release even if functional tests pass. Do not publish live vulnerability details, secrets, real images or household records in public issues. Budget decisions (paid plan, external audit, monitoring services) require explicit owner approval. Prefer essential controls over unnecessary subscriptions.

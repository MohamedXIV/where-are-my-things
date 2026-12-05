# Guarded cloud item deletion candidate

Versioned ordinary soft deletion reuses the operation receipt and containment lock, requires current editor/owner membership, blocks registered containers, trip references, lent allocations and packing template references. Revokes ready/pending photos in the same database transaction, preserves allocations and movement history, and leaves physical removal to the existing service-only Storage cleanup. Photo reservation rechecks authorization/liveness after obtaining its lock. Does not implement container deletion, UI or offline deletion yet. Tests use disposable real JWTs and binary Storage; quota, delayed in-flight uploads and cached images remain separate release gates. No hosted changes.

CI #47430286141 and Android #47430286227 passed. Canonical CLI-generated migration 20261204213657_guarded_item_deletion_candidate.sql; exact-head rerun required.

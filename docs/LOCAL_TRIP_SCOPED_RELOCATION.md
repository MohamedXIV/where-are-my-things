# Local trip-aware spatial relocation candidate

Use the existing scoped trip transfer policy for physical+model relocation. Filter eligible containers and ground destinations in UI and recheck current trips/items/nodes inside the same Dexie transaction as the relocation. Protect descendants of explicitly trip-referenced containers as well as bag trees. Unrelated relocations may proceed, trip-linked movements still use packing workflows; cloud parity and legacy movement paths remain separate. Browser test candidate verifies unrelated relocation with active trip and protected ancestor exclusion. Pending CI.

CI #47392461905 passed typecheck/build and cloud tests but local browser did not observe raw IndexedDB fixture writes. Explicitly reload after fixture authoring; merge with #85's shared UI instead of restoring duplicated local UI. Combined CI pending.

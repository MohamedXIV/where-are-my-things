# Local movable container panels alpha

A physical container is a belonging with exactly one stored unit, exactly one active linked container node, and a matching parent. A panel transfer carries the belonging version, allocation identity and linked node version. The destination must have a complete acyclic ancestry and must not be the source, the container itself, or any descendant. The UI offers the whole-container chooser/drag path and a direct Open contents button. No quantity splitting for physical containers.

The local writer rechecks the live workspace, trip gate, belonging and node versions, linked identity, destination ancestry and spatial bindings inside one IndexedDB transaction before delegating to the existing movement writer. The container's parent and allocation change together, one movement event and existing outbox entry are recorded, and nested item/node records remain unchanged. Their breadcrumbs derive from the current graph. This is an inventory move, not moving the visual furniture transform.

Conservative limits: local workspaces with any nondeleted trip remain blocked for panel transfers (legacy packing transaction issue). A container or subtree linked to a spatial marker is protected until coordinated inventory/visual relocation exists; ordinary destination markers may be used but no automatic furniture placement is implied. Cloud container moves remain disabled. This slice does not repair legacy malformed containers or modify older dedicated move paths. No migration or hosted writes.

Domain tests exercise exact identity, stale versions, cycles, unknown targets, duplicates and protected spatial descendants. Browser test uses a synthetic trip-free workspace seeded only in isolated Chromium IndexedDB, opens nested contents, confirms whole-container transfer, checks new breadcrumbs and unchanged descendant records, and verifies no source workspace mutation. Actual native drag and cloud parity remain to be verified. Exact-head CI pending.

#77 merged, CI #47368208740 verified local search reveal and read-only cloud viewer reveal without document writes. Opening/customization hosted migrations remain gated; E2EE and Gemini remain separate.

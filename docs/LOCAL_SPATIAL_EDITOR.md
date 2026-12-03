# Local spatial editor — first usable slice

Refs #39, #40, #43. Open Locations in local mode, create a spatial layout (opt-in), choose Build mode, add a room, enter dimensions and X/Z origin in metres, add generic furniture blocks and storage zones, and optionally link each zone to an existing inventory location. Select an existing spatial record to edit it. In Inventory mode the SVG zone markers open the same scoped inventory windows as the location selector. Hide/show the plan without resetting window state. Build mode disables panel writes and marker picking. No layout is fabricated for existing inventory. The 2D editor is form-based, not a graphical drag/resize editor yet; 3D is not implemented.

## Storage and recovery

Dexie version 2 adds spatialDocuments with one document per local workspace (unique spaceId). Existing tables remain intact. A write checks workspace existence, expected revision, identity and current active inventory node IDs in one transaction. A stale edit fails rather than overwriting. Existing missing/deleted bindings are retained for explicit repair; new unavailable bindings are rejected. A bound zone cannot simply disappear from the document. Unbinding in the form is explicit and does not change inventory allocations.

ZIP format version 3 includes spatialDocuments (empty or one). New readers retain v1/v2 support. Older app versions cannot read v3. Export reads the spatial document with the inventory transaction; copy import generates fresh document/room/furniture/zone IDs and remaps anchors and inventory location IDs in a single restore transaction. Internal spatial geometry and quantities remain separate. Dangling hard-deleted bindings cause export validation failure rather than silently losing the association; soft-deleted location references are retained but cannot be opened. This is local only, not cloud sync.

## Pending

Browser tests for creation, edit, refresh, two-tab revision races, migration of existing IndexedDB, actual ZIP restore, touch and RTL. Test backup failure/recovery, rendering/picking overlap, and large layouts. Generic furniture is a placeholder for parametric templates, not a furniture library. No polygon walls, furniture deletion UI, graphical editor, cloud persistence, world-drop routing or Babylon. Existing local travel transfer restrictions remain. No new dependencies, billing, Gemini, Supabase migration or deployment.

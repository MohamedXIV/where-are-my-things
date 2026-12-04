# Local wall openings alpha

Optional `openings` on existing version-one spatial documents represent doors/windows with globally unique IDs, room ID, wall side, offset in meters from the minimum axis, width, height and sill. Old documents without the field remain unchanged. At most 400 per document / 16 per room; horizontal intervals cannot overlap (even at different heights), openings must fit the room dimensions and doors have zero sill. Room shrinking that invalidates an opening is rejected rather than silently deleting it. Edit/remove use existing expected revision and spatial save; no inventory changes.

Local build mode has bilingual add/edit/remove controls. 2D shows distinct door/window wall symbols; 3D room view builds segmented walls around openings, with thin threshold/sill indicators, and preserves camera-relative cutaway. Authored sides use full room height; other sides keep existing miniature cutaway height. Apartment 3D remains floor outlines, object focus excludes openings. No animated door, glazing, arbitrary wall shapes, or CAD. Backup v3 remaps opening and room identifiers on restore.

**Cloud editing is intentionally not enabled in this PR:** deployed strict SQL validator accepts only the old shape. A separate coordinated migration and HTTP validation test must precede cloud opening writes; no hosted change or new migration generated here (Supabase CLI unavailable in working environment). Old strict clients cannot parse newly authored openings; review upgrade/rollback before enabling shared writes. No change to encryption RFC, real-data release gate or Gemini.

Domain and NullEngine tests cover geometry, bounds, duplicate and overlapping IDs, stale revisions, scope and wall cutaway. Chromium test adds door/window through real local UI and verifies persisted SVG symbols and restored identifiers. Exact-head CI pending; visual/physical device inspection remains.

PR #72 merged, CI #47337321576 passed actual browser ZIP export/restore, original records unchanged, remapped spatial links and decoded exact photo bytes, malformed ZIP rejection. Local ZIP remains plaintext; encrypted backup and cloud recovery remain separate release gates.

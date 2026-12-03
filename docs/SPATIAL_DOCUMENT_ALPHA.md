# Shared spatial document — alpha foundation

Refs #40, #42, #43. This is the initial renderer-neutral domain contract and reusable read-only SVG floor-plan component. No persisted user document or spatial route is exposed yet. Inventory remains authoritative and usable without spatial data.

## Coordinate and identity conventions

Schema version 1 uses metres, X/Z horizontal, Y up; in 2D +X is right and +Z is down. Positive yaw (degrees) turns +X toward +Z; Babylon adapters must convert its rotation convention explicitly and verify against the same footprint/zone tests. Rooms have rectangular footprints, an origin on the ground plane, and width/depth/height. Furniture is positioned relative to room origin with its bottom-centre as pivot. A zone is anchored to a room origin or furniture bottom-centre, and is expressed in local coordinates. The same geometry functions derive world zone positions and rotated footprints. Polygon rooms, walls/openings, template parameter editing and multi-floor layouts are not implemented in this first schema.

Document revision is separate from inventory item versions. Stable spatial IDs are independent of inventory location IDs. A nullable zone location binding references the existing authoritative location. New spatial writes must check the actual space ID and authorized node set; missing/revoked bindings resolve to no action, not to a guessed location. Visual furniture transforms preserve identity and bindings and emit no inventory movements. Visual removal fails closed if any attached zone is bound; unbinding/repair requires an explicit future command. No inventory records are deleted.

## 2D and 3D

The SVG component renders a validated document's room and furniture footprints and clickable authorized zone markers. The component can occupy the renderer slot from #48; Babylon will use the same document, world transforms and location-open callback. Keep that host mounted when switching renderers. The SVG is read-only and not wired to a user-facing route yet; no fake demo documents are inserted. It does not yet resolve overlapping markers or support editing or world drops.

## Gates

Three regression groups cover schema/ref/scope validation, shared geometry and revision/binding safety. Add Dexie versioned persistence with backup/restore compatibility and scope checks, then Supabase authorization/sync and revision conflict tests before exposing real user edits. Both renderer integrations need browser and mobile verification. No new dependencies, database migrations, Babylon.js install, Gemini, billing or deployment.

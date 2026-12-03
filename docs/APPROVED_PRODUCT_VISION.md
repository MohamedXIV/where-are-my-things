# Where Are My Things? — Approved product vision

Approved December 3, 2026. This document records the agreed product scope and engineering direction. Statements about existing implementation and release gates describe the PR #38 baseline, not proof of current production readiness. See ROADMAP.md for execution tracking.

# 3. Approved Product Vision

Where Are My Things? is a practical, beautiful, local-first personal and family inventory application with an optional interactive 3D representation of real-world spaces.

The application helps users remember:

- What they own.
- Where their belongings are.
- Who borrowed something.
- How quantities are distributed.
- What they packed for a trip.
- Where an item was previously stored.

Its distinctive identity combines:

- A photo-first household organizer.
- Game-inspired inventory management.
- An approachable miniature 3D home editor.
- Visual navigation to real-world storage locations.

The experience may be inspired by The Sims Build Mode and RPG inventory interfaces, but this is NOT a game, a professional architectural CAD application, or a complex AI agent platform.

The approved feature scope is intentionally limited.

Do not expand the product vision unnecessarily.

---

# 4. Existing Functionality

Significant implementation work already exists in PR #38.

## Inventory

- Personal and family spaces.
- Nested locations and containers.
- Individual and quantity-based belongings.
- Quantity allocations across locations.
- Movement history.
- Lending and returning belongings.
- Unknown locations.
- Categories, colors, tags, descriptions, notes, and ownership labels.
- Arabic and English names.
- Weighted bilingual search with Egyptian Arabic normalization and synonyms.
- Existing local QR functionality.

## Travel

- Trips.
- Packing lists.
- Travel bags.
- Packing and unpacking operations.
- Quantity conservation.
- Transactional movement of belongings when packing.

## Local-first and synchronization

- Dexie / IndexedDB.
- Account-scoped cloud caches.
- Durable command outbox.
- Optimistic projections.
- Version-based conflict detection.
- Idempotent server operations.
- Conflict recovery archives.
- Local backup and restore.
- Explicit demo onboarding rather than unconditional demo data.

## Photos

- Photo-first capture.
- Camera and gallery selection.
- On-device image compression.
- Up to eight photos during cloud capture.
- Full JPEG: maximum 1280 px and 512 KiB.
- Thumbnail JPEG: maximum 320 px and 64 KiB.
- Private Supabase Storage.
- Authorized lazy thumbnail downloads.
- Atomic local enqueue of an item and its dependent photo commands.
- Recovery archives preserve image and thumbnail bytes.

The local enqueue is atomic. Cloud database operations and Storage uploads are NOT a single distributed transaction.

## Shared architecture

- Shared application shell.
- Shared inventory read model.
- Shared bilingual search.
- Shared move dialog and write contract.
- Shared capture metadata fields.
- Shared item details and editor.
- Shared movement history presentation.

Do not discard these foundations or create a separate competing inventory system.

---

# 5. Approved Technology Stack

Use:

- React
- Vite
- TypeScript
- Tailwind CSS
- shadcn/ui
- React Router
- Zustand
- Dexie / IndexedDB
- Supabase Database, Auth, and Storage
- Babylon.js for the 3D workspace
- dnd-kit for inventory drag and drop
- Capacitor for Android
- PWA
- Vercel
- Existing Arabic and English localization, including RTL support

Gemini is planned for later AI assistance but is explicitly deferred.

Verify current package compatibility and official documentation before installing new dependencies.

Prefer modular imports and lazy loading of the Babylon.js workspace.

Do not introduce unnecessary frameworks, databases, backends, or physics engines.

---

# 6. Fundamental Product Rules

These decisions are APPROVED.

## Inventory First, 3D Second

The traditional inventory interface must remain fully usable without creating a 3D home.

The 3D workspace is optional.

A user may organize their belongings using ordinary lists, photos, location trees, and search without ever opening the 3D editor.

## Approximation Over Accuracy

Users are not required to measure every object precisely.

Support approximate dimensions and sensible defaults, with exact numeric input for users who want it.

This is a practical representation of the home, not an architectural engineering tool.

## Templates Over Modeling

Users should be able to create furniture by selecting templates and adjusting their properties.

They must not need 3D modeling knowledge.

## Single Source of Truth

The traditional inventory, floating inventory panels, and 3D workspace must use the same inventory domain.

Babylon meshes are not authoritative inventory records.

Do not duplicate item locations or quantities into an independent 3D inventory database.

## No Artificial Game Restrictions

Do not introduce:

- Inventory Tetris.
- Mandatory physical item dimensions.
- Weight limits.
- Artificial storage capacity.
- Physics-based restrictions.
- Gamification systems.
- Unnecessary simulation.

Inventory grids are presentation, not physical slot systems.

---

# 7. Floating Inventory System

This is an approved major feature and should be the first new vertical slice after consolidating the existing implementation.

The user should be able to open multiple storage locations simultaneously.

For example:

- Desk drawer.
- Wardrobe shelf.
- Travel suitcase.
- Under-bed storage.

Each storage location opens an inventory panel showing the belongings allocated to that location.

These panels must work independently of the 3D workspace. They should also be accessible from the ordinary locations interface.

## Desktop experience

Support multiple floating inventory windows with:

- Open and close.
- Move.
- Resize.
- Focus and stacking order.
- Minimize.
- Pinning.
- Grid view.
- Compact grid view.
- List view.
- Actual item thumbnails.
- Quantity indicators.
- Empty states.

Avoid implementing an excessively complex desktop operating system simulator.

## Mobile experience

Use touch-friendly inventory panels, bottom sheets, or a split source/destination transfer view.

Do not squeeze an entire desktop window manager into a small phone screen.

Provide accessible tap-to-move alternatives to drag and drop.

## Drag and drop

Support the following interactions progressively:

1. Inventory panel to inventory panel.
2. Inventory panel to a valid 3D storage zone.
3. Movable 3D container to another valid storage location.

Inventory windows should represent live data rather than independent copies.

Reuse the existing movement commands, version checks, quantity allocation logic, outbox, and conflict recovery.

## Quantity splitting

When moving an item with multiple units, allow the user to choose the quantity to move.

For example, moving four batteries out of ten should preserve the remaining six at the source.

Do not implement a new quantity system.

## Travel integration

Travel bags may be exposed through inventory panels.

However, packing and unpacking must respect the existing travel command rules. Do not bypass dedicated packing invariants by issuing unrestricted generic inventory moves.

---

# 8. Spatial Data Model

Introduce an optional spatial representation connected to the existing locations and containers.

The spatial model must be serializable, versioned, data-driven, and suitable for local persistence and cloud synchronization.

Keep spatial data separate from Babylon rendering objects.

The model should support:

- Apartment or home layouts.
- Rooms.
- Corridors and common areas.
- Floor footprints.
- Dimensions.
- Walls.
- Doors.
- Windows.
- Furniture instances.
- Furniture parameters.
- Position and rotation.
- Storage zones.
- Relationships to existing inventory location and container IDs.

Use sensible coordinate conventions and documented measurement units.

Start with simple room footprints and rectangular rooms, while leaving room for polygon footprints without redesigning the entire model.

Users should be able to begin with a single room or even a single piece of furniture.

Designing an entire apartment must not be a prerequisite.

## Important distinction

Distinguish between:

- Editing the visual representation of a room.
- Recording an actual physical movement of belongings.

Moving a desk within its room visually must not incorrectly create movement history for every item inside its drawers.

Moving a real suitcase to a different storage location should update the authoritative inventory domain through an appropriate confirmed command.

Never silently delete inventory locations or their belongings when deleting a visual object or changing furniture parameters.

---

# 9. Storage Zones

A storage location is not necessarily a container.

Support the general concept of Storage Zones / Spatial Anchors.

Approved examples:

- Surface: on a desk or on top of a wardrobe.
- Interior compartment: inside a drawer or cupboard.
- Underneath: under a bed or desk.
- Ground area: a corner of a room or corridor.
- Hanging area: behind a door or on a wall.
- Movable container: suitcase, box, backpack, or bag.

A piece of furniture may expose multiple storage zones.

For example, a wardrobe could expose:

- Top surface.
- Left compartment.
- Right compartment.
- Upper shelf.
- Lower shelf.
- Drawer 1.
- Drawer 2.

Furniture templates should generate useful default storage zones.

Users must also be able to define custom storage zones.

Every zone that participates in inventory management must map to the authoritative inventory location/container model.

Keep stable IDs when regenerating furniture geometry.

Changes to the furniture configuration must not silently orphan existing belongings.

---

# 10. Parametric Furniture Library

Use procedural and parametric furniture instead of depending on thousands of individually authored 3D models.

Initial furniture types:

- Bed.
- Desk.
- Wardrobe.
- Nightstand.
- Shelving unit.
- Table.
- Cabinet.
- Drawer unit.
- Suitcase.
- Backpack.
- Storage box.

A furniture template should define:

- Supported parameters.
- Default dimensions.
- Valid parameter ranges.
- Materials and colors.
- Geometry generation.
- Storage-zone generation.
- Optional animated doors, lids, and drawers.
- Picking targets and interaction metadata.

Examples of adjustable parameters:

- Width, height, and depth.
- Door count.
- Drawer count.
- Shelf count.
- Material.
- Color.

Prefer simple reusable geometry and modular construction.

Use CSG2 or boolean operations only where genuinely useful.

Do not use live boolean operations for every furniture component.

Imported GLB/glTF assets may be considered later when necessary, but they are not required for the initial implementation.

---

# 11. Babylon.js Workspace

Babylon.js is the approved 3D engine.

Use it for:

- Scene rendering.
- Cameras.
- Pointer picking.
- Gizmos.
- Transform controls.
- Snapping.
- Highlighting.
- Storage-zone visualization.
- Furniture previews.
- Camera transitions.
- Material and shader effects.

The Babylon scene is derived from the spatial document.

Do not serialize Babylon scene objects as the authoritative application model.

Do not introduce a physics engine for the initial scope.

## Navigation hierarchy

Support three progressive viewing levels:

### Apartment View

Show the complete home layout, rooms, corridors, furniture, and common storage areas.

### Room View

Focus on one room, allowing the user to inspect its furniture and storage zones.

### Object View

Focus on a specific piece of furniture or container, revealing drawers, shelves, compartments, and other storage zones.

Use smooth camera transitions where practical.

## Approved interaction modes

There should be two clearly separated modes.

### Build Mode

- Create and resize rooms.
- Place furniture.
- Move and rotate furniture.
- Customize dimensions and appearance.
- Define and edit storage zones.
- Configure furniture subdivisions.

### Inventory Mode

- Inspect the environment.
- Open storage locations.
- Open multiple inventory panels.
- Find belongings.
- Move belongings between valid destinations.

Prevent accidental furniture editing while managing inventory.

---

# 12. Apartment and Room Editing

Use complementary 2D and 3D editing experiences.

## 2D Floor Plan Editor

Primarily for:

- Room footprints.
- Dimensions.
- Wall layout.
- Corridors.
- Doors.
- Windows.
- Apartment organization.

## 3D Furnishing Editor

Primarily for:

- Furniture placement.
- Transform gizmos.
- Rotation.
- Dimensions.
- Appearance.
- Container configuration.
- Storage-zone editing.

Both editors must operate on the same spatial model.

Start with one room and a small furniture library before implementing a complete apartment editor.

---

# 13. Visual Inventory Search

This is an important reason to have the optional 3D representation.

When a user searches for an item, the application should eventually be able to:

1. Identify its actual inventory allocation.
2. Resolve the associated apartment and room.
3. Navigate the camera to the appropriate location.
4. Highlight the relevant furniture or storage zone.
5. Reveal a drawer or compartment where appropriate.
6. Open the corresponding inventory panel.
7. Show the actual registered photograph of the item.

Do not require a 3D model for every personal belonging.

Represent storage structures in 3D and represent ordinary belongings through their real photos and inventory cards.

Items without a spatial representation must continue to appear normally in search results.

---

# 14. Approved Art Direction

Cozy Stylized Diorama.

The application should feel welcoming, playful, clean, and attractive without becoming a childish toy.

Visual characteristics:

- Miniature dollhouse-like rooms.
- Stylized furniture.
- Soft lighting.
- Warm wood.
- Muted, pleasant colors.
- Rounded or beveled edges.
- Subtle ambient occlusion.
- Contact shadows.
- Clean silhouettes.
- Orthographic or near-isometric camera presentation.
- Readable and uncluttered inventory interfaces.

Prefer lightweight materials and geometry over photorealism.

## Functional shader effects

Use shaders and visual effects where they improve usability:

- Selected-object highlighting.
- Storage-zone highlighting.
- X-ray visualization.
- Ghost furniture placement previews.
- Grid and snapping visualization.
- Cutaway or fading walls.
- Revealing hidden compartments.

Avoid expensive visual effects that compromise mobile performance.

Support low-performance devices through quality settings and reasonable defaults.

---

# 15. UI and Runtime Architecture

Use React for application UI and Babylon.js for the 3D world.

Do not build the entire inventory interface using Babylon GUI.

Suggested responsibilities:

## React

- Application shell.
- Inventory windows.
- Property inspectors.
- Forms.
- Dialogs.
- Toolbars.
- Accessible controls.
- Drag-and-drop overlays.

## Babylon.js

- Rendering.
- Camera controls.
- Spatial picking.
- Transform gizmos.
- Highlighting.
- 3D placement previews.

## Zustand

- Editor session state.
- Selection.
- Tool state.
- Window management.
- Camera preferences.
- Temporary interaction state.

Do not treat Zustand as the authoritative persistent database.

## dnd-kit

- Inventory card dragging.
- Drop targets.
- Drag overlays.
- Touch and keyboard interaction.

Implement a small, explicit bridge between DOM drag operations and Babylon scene picking for world drops.

## Domain and persistence

- Shared inventory read/write contracts.
- Versioned spatial documents.
- Dexie local persistence.
- Supabase persistence and synchronization.
- Existing command and conflict handling.

Keep UI interaction state, persistent spatial state, and authoritative inventory state clearly separated.

---

# 16. Coding and Engineering Standards

- Prefer feature-oriented modular architecture.
- Avoid giant monolithic files.
- Also avoid unnecessarily splitting simple logic into dozens of tiny files.
- Avoid magic numbers.
- Use typed configuration and meaningful constants.
- Prefer data-driven templates.
- Use stable identifiers.
- Validate persisted documents and server inputs.
- Preserve backward compatibility where practical.
- Keep domain logic independent from rendering.
- Do not fake successful synchronization.
- Do not discard pending user operations silently.
- Do not expose service-role keys or secrets to the client.
- Avoid new paid infrastructure.
- Keep the existing free-tier cost target.
- Test important domain invariants and interactions.
- Use actual browser and integration tests where possible, not just type checking.
- Do not describe an implementation as production-ready merely because CI passed.

---

# 17. Approved Implementation Roadmap

## Phase 0 — Consolidation and Verification

Refresh repository state.

Review consolidated PR #38 and its exact latest CI result.

Inspect the existing implementation and documentation.

Identify release-blocking issues before adding more features.

Prepare consolidation safely without independently merging overlapping stacked PRs.

Obtain explicit approval before merging if required.

Document this approved product vision and roadmap in the repository.

## Phase 1 — Floating Inventory System

Build and test a standalone inventory window system using the current location and inventory domain.

Start with:

- Two or more open location panels.
- Actual item thumbnails.
- Drag and drop.
- Quantity splitting.
- Existing movement commands.
- Correct synchronization and conflict behavior.

The first useful vertical slice must work without Babylon.js.

## Phase 2 — Spatial Data Model

Implement versioned spatial documents and their relationship to existing inventory locations and containers.

Add persistence and validation.

Define safe editing semantics and stable IDs.

## Phase 3 — Parametric Furniture

Implement the initial furniture template system and a small functional furniture library.

Generate meshes and associated storage zones.

Avoid overengineering a general-purpose modeling engine.

## Phase 4 — 3D Room Workspace

Integrate Babylon.js as an optional, lazily loaded feature.

Implement:

- One editable room.
- Furniture placement.
- Gizmos.
- Numeric dimensions.
- Snapping.
- Build Mode.
- Inventory Mode.
- Clickable storage zones.
- Opening floating inventory panels.

Connect inventory transfers to valid world destinations.

## Phase 5 — Apartment Editor

Extend the room workspace to multiple rooms, corridors, walls, doors, and windows.

Provide complementary 2D floor plan and 3D furnishing workflows.

## Phase 6 — Visual Search and Navigation

Connect the existing search engine to spatial navigation, storage highlights, and inventory panels.

## Phase 7 — Visual Polish and Optimization

Improve:

- Materials.
- Lighting.
- Camera transitions.
- Functional shaders.
- Mobile interaction.
- Performance.
- Accessibility.
- Arabic RTL presentation.

## Phase 8 — Platform and Release Verification

Complete required browser and device testing, security checks, PWA behavior, Android packaging, and deployment readiness.

## Gemini — Deferred

Do not implement, configure, deploy, or expand Gemini functionality without a separate explicit discussion and approval.

Existing experimental AI code may remain intact.

Gemini is a supporting tool, not the product's primary architectural dependency.

---

# 18. Known Limitations and Existing Release Gates

The current implementation is an Alpha foundation, not a verified production release.

The following require attention:

- Real browser testing.
- Real authenticated REST and Storage integration tests.
- Actual binary image upload and download verification.
- IndexedDB transaction and multi-tab tests.
- Concurrent inventory mutations.
- Authorization changes and account isolation.
- Secure photo deletion, cancellation, and orphan cleanup.
- Legacy photo thumbnail backfill.
- Complete cold-start offline access.
- Full local/cloud feature parity.
- Cloud movable containers.
- Cloud item deletion.
- Reusable physical travel bags.
- Safe handling of direct inventory commands involving trip bag containers.
- Google OAuth configuration — previously deferred.
- Android and PWA finalization.
- Actual deployment verification.

Existing SQL tests mostly use rollback-only fixtures and simulated JWT identities. Some Storage tests simulate metadata rather than uploading actual image bytes.

Two existing Supabase Security Advisor warnings relate to the platform's `public.rls_auto_enable()` function. Previous work reported no additional warnings.

Do not hide these limitations or confuse successful CI/domain tests with full end-to-end verification.

Useful existing documentation includes:

- `docs/ROADMAP.md`
- `docs/PRE_GEMINI_ALPHA.md`
- `docs/CLOUD_INVENTORY_ALPHA.md`
- `docs/TRAVEL_ALPHA.md`
- `docs/LOCAL_ALPHA_BACKUP.md`
- `docs/CONFLICT_RECOVERY_ALPHA.md`
- `docs/SHARED_WORKSPACE_SHELL.md`
- `docs/SHARED_INVENTORY_READ_MODEL.md`
- `docs/SHARED_INVENTORY_WRITES.md`
- `docs/SHARED_CAPTURE_METADATA.md`
- `docs/SHARED_ITEM_DETAILS.md`

Verify their actual presence and current contents in the repository.

---

# 19. Project Management

Continue using GitHub issues, labels, milestones, and pull requests.

Preserve the existing project history and previously recorded issues.

Update the roadmap to reflect the approved scope in this handoff.

Create structured implementation issues for the new spatial workspace and floating inventory system.

Do not create duplicate issues where existing issues already cover the same work.

Prefer meaningful vertical slices over excessive speculative infrastructure.

Each implementation stage should include:

- Working functionality.
- Relevant automated tests.
- Documentation.
- CI verification.
- A clear summary of limitations.
- Links to the associated GitHub PR and issues.

Avoid accumulating another long chain of stacked pull requests without periodic consolidation.

---

# 20. Scope Freeze

The brainstorming phase is complete.

All major product ideas and architectural directions in this document are approved.

Do not suggest additional major features simply to expand the roadmap.

Do not turn this application into:

- A full game.
- A CAD application.
- A general-purpose 3D modeling tool.
- A smart-home automation platform.
- A marketplace.
- A social network.
- A complex AI agent platform.

Focus on implementing the agreed vision beautifully, reliably, and efficiently.

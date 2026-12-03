# Babylon single-room workspace — alpha

Refs #42, #41, #43. Local Locations now offers a 2D/3D toggle. The 2D floor plan remains default; Babylon is a dynamically imported module. Both renderers occupy the same inventory-window host so switching views does not reset windows or pending inventory confirmation. The 3D view selects one room at a time; it consumes the same spatial document, dimensions, procedural parts and storage zone IDs. Build mode still uses the shared form editor and disables inventory writes/picking. No second geometry or inventory database exists.

The Babylon scene uses cutaway walls, a floor, normalized furniture boxes, shared colors, orbit/zoom camera and storage markers. The document's positive X/Z yaw maps to negative Babylon Y-axis radians. Markers resolve only to currently allowed location IDs; unbound or unavailable markers cannot open panels. The linked-zone list provides an accessible alternative for occluded or overlapping markers. Meshes and the engine are disposed on switch/unmount; canvas resizing and unsupported WebGL/context loss are handled, with return-to-2D controls. A render budget rejects oversized rooms instead of silently dropping content.

Package is pinned to @babylonjs/core 9.32.0 with an exact integrity lock. Use direct module imports. The PWA currently precaches JS chunks; dynamic import defers execution, not necessarily network download during service-worker installation. Offline and bandwidth behavior need separate verification.

## Verification

Domain projection and Babylon NullEngine tests cover coordinates, yaw, generated meshes, marker authorization and render budget. NullEngine does not test real WebGL, touch, picking, graphics drivers or GPU performance. Real browser/device smoke tests and bundle/PWA review remain. No apartment-wide 3D, graphical manipulation, animated furniture, world-space drop routing, cloud spatial persistence, Gemini or billing changes.

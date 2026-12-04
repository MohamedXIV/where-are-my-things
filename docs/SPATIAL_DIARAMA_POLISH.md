# Spatial diorama polish

The 2D and 3D renderers share the room-floor and storage-marker palette. The room view has a slightly thicker floor base, softer wall colors and camera-relative cutaway: the two far walls are enabled and the near walls hidden as the camera orbits. Apartment and object view semantics are unchanged. At most two additional wall meshes are allocated in room focus, with two walls enabled at a time. All walls are non-pickable. No textures, new dependencies, shadow maps, physics, or external assets.

Camera controls add 90-degree orbit left/right and near-top view (perspective, not an orthographic floor plan). Existing reset returns to the original view. Camera controls do not edit a spatial document, inventory allocation, or storage binding. NullEngine tests check quadrant decisions, actual enabled walls, non-pickability and marker stability; Chromium smoke exercises controls in WebGL. No claim of visual quality on physical devices until manually inspected.

PR #68 merged, CI #47324410543: local startup JS 841443 raw / 253757 gzip bytes; cloud pre-auth startup 757424 raw / 226426 gzip bytes. Local build precache 7800.84 KiB. PWA offline deep-link and existing spatial/cloud tests passed. The new visual changes require exact-head CI before merge.

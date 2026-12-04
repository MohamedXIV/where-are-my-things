# Local trip-scoped panel policy — candidate

Replace blanket local panel transfer gate with conservative per-trip references. Protect live trip bag trees, referenced items (including planned), return locations and ancestor containers. Recompute policy inside the write transaction. Broken references fail closed. Spatial relocation and direct legacy movement paths remain separate; no cloud or hosted changes. Browser regression candidate covers a normal unrelated move and protected items/destinations in a workspace containing a trip. CI pending.

# CINDERFALL — BLENDER REMAKE PROMPT (the brief for the agent, executed via Blender MCP)

You are rebuilding the entire Cinderfall world as professional Blender assets.
The current Three.js procedural world is the reference layout ONLY (positions,
sizes, colliders stay); the visuals are being replaced asset-by-asset with
Blender-modeled, beveled, texture-painted GLBs.

## Quality bar (non-negotiable)
- Every object = MANY tiny separate parts. No single smooth blobs, no
  untextured boxes, no razor-sharp CG edges: EVERY box/cylinder gets a bevel.
- Handmade felt/cardboard miniature feel: painted image textures (stone,
  planks, shingles, bark, felt greens) generated procedurally, readable at
  gameplay distance (texture features >= 5 cm at world scale).
- Silhouette first: read the object from 15 m in moonlight, then details.
- PBR only: Principled BSDF, sensible roughness/metalness, warm emissive
  windows. No node tricks the glTF exporter drops.
- Performance budget: merged by material on import in Three.js; each house
  <= ~12 draw calls after merge, tree <= 8, well <= 10. Face counts modest
  (bevel segments = 2, cylinders 10-20 sides, ico spheres subdiv 2).

## Locked constraints (do NOT touch)
- The transition system and completion sweep — "perfect" per the director.
  GLB roots register through the same flip registry; colliders stay tagged.
- The first 2D sprite Prince (locked character). Ground painted textures and
  the flip-mask blend stay Three.js-side (cheap shader, already polished).
- World layout: every placement (x, z, rotation, collider) from the current
  game is preserved exactly. Only the meshes change.

## Asset list (Blender units = metres, Z-up, origin at ground centre,
## front faces -Y in Blender == +Z after glTF Y-up export)
1. house_cottage   5.2w x 4.6d, total h 5.4 — plaster, timber trim, shingle roof
2. house_tall      5.0w x 4.4d, total h 6.2 — two storeys, balcony rail
3. house_shed      4.8w x 4.0d, total h 4.2 — single-slope scrap shed
4. house_witch     6.4w x 5.6d, total h 6.4 — crooked, bent chimney, leaning porch
5. house_bell      5.4w x 5.4d, total h 12.5 — stone tower, belfry bells, pyramid cap
6. tree_town       h ~7.5 — bent trunk, felt pom canopy, apples
7. tree_dead       h ~8.5 — recursive bare branches, snow-capped joints
8. bush_day / bush_night — 5-blob felt clusters (night: slate + snow caps)
9. well (v2)       h 5.4 — coursed stone, staved bucket, shingled roof, moss

## Pipeline per asset
tools/blender/build_*.py (run inside Blender via MCP execute_code bootstrap)
  -> assets/blender/<name>.blend  (source, kept in repo)
  -> assets/models/<name>.glb     (export, Draco OFF)
  -> public/models/<name>.glb     (served by Vite preview)
  -> Three.js: merge by material, clone per placement, registerFlip + collider.

## Acceptance (director screenshots, in-game)
- No razor edges catch the light wrong; no flat grey boxes anywhere.
- Houses read as scrap-built handmade cottages at 15 m, witch house reads WRONG.
- Midnight forest: dead trees limb-by-limb against the sky, snow glints.
- FPS must not regress: if it lags, merge/counts are the first suspects.

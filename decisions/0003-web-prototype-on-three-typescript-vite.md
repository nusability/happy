# 0003. The web prototype runs on three.js, TypeScript and Vite
Date: 2026-12-24 · Status: **accepted**

## Context
The prototype has to answer whether pouring hundreds of monsters down a road feels good, on a
phone, through a link. That takes 1,000+ moving units at 60 fps and numbers that are quick to change.

## The question
What is `web/` built with?

## Decision
**three.js** for rendering, **TypeScript** checked but not transpiled by us, **Vite** to serve and
to build one self-contained `index.html`. Dependencies are pinned exactly.

- **The simulation (`src/sim/`) knows nothing of the view.** Fixed 60 Hz step, seeded random,
  events out. Node runs it directly, so `npm run balance` plays whole matches with bots.
- **Units live in lane space** (distance along the road, offset across it). Following the road is
  addition, and crowd separation runs on one small grid.
- **One instanced draw call per unit class.** Unit shadows, telegraphs, rings and splats are one
  batch of ground decals; the real shadow map is only redrawn when a building changes.

## Alternatives considered
- **Canvas 2D**: simpler, and enough sprites are possible, but the look depends on lit 3D shapes
  and a camera that reframes for portrait and landscape.
- **PlayCanvas / Babylon.js**: an engine's editor, physics and scene graph buy nothing when the
  simulation is our own arrays and the scene is a few instanced meshes.
- **three.js without a build**: loses type checking on a simulation made of parallel arrays.

## Consequences
- It binds nothing: the apps choose their own renderers at graduation (ADR 0002).
- All models are built in code, so new shapes mean code until art direction exists.

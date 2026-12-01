# RailSim India — Technical Architecture

## Tech Stack
- **Build:** Vite + TypeScript (strict mode)
- **Simulation Core:** Pure zero-dependency TypeScript (headless, 1D track coordinates)
- **3D Rendering:** Three.js (imperative scene synced to simulation state via `requestAnimationFrame`)
- **UI / Cab HUD:** React + Tailwind CSS (reads throttled telemetry snapshots at ~15–20 Hz; never owns physics state)
- **Audio:** Web Audio API (procedural/synthesized traction motor whine, track clatter, and horn)

## Strict Decoupling Rules
1. `src/sim/` MUST NOT import `three` or `react`. It runs purely on fixed timesteps (`dt = 1/60s`).
2. `src/render/` reads `SimulationState` to position the camera, tracks, OHE masts, stations, and signals. It never mutates physics state.
3. `src/ui/` renders gauges, signal aspect indicators, and debug overlays. User inputs dispatch commands to `src/sim/` via a controller interface.

## Directory Structure
src/
├── sim/
│   ├── types.ts            # SimulationState, ControlInput, RouteData
│   ├── physics.ts          # Tractive effort, Davis drag, gradient force, brake pipe lag
│   ├── signaling.ts        # 4-aspect block signaling state machine
│   ├── track.ts            # 1D distance-to-3D spline/coordinate mapper
│   └── engine.ts           # Fixed-timestep simulation loop
├── data/
│   └── sbc-rmgm.route.json # Stations, gradients, speed limits, signal km markers
├── render/
│   ├── SceneManager.ts     # Three.js renderer, lighting, skybox
│   ├── TrackBuilder.ts     # Procedural rails, sleepers, ballast, OHE masts
│   └── SignalMesh.ts       # 4-aspect signal post meshes
└── ui/
    ├── CabHUD.tsx          # Speedometer, notch indicator, brake pressure, distance bar
    └── App.tsx             # Mounts 3D canvas + HUD overlay

## Build Milestones (Build Strictly in Order)
- **Milestone 1:** Project scaffold + `src/sim/` physics & signaling + `sbc-rmgm.route.json` + React Cab HUD (no 3D yet). Verify driving from SBC to RMGM purely via HUD instruments.
- **Milestone 2:** Three.js 3D cab viewport, procedural track, sleepers, OHE masts, basic terrain, and station platforms synced to `src/sim/`.
- **Milestone 3:** 3D 4-aspect signal posts, speed boards, platform stopping accuracy, and run summary scorecard.
- **Milestone 4:** Web Audio API soundscape (WAP-7 3-phase IGBT traction sound, rail joint clatter, dual-tone horn) + chase camera.
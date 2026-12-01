# Polhode Studio

Interactive 3D web application for **Spacecraft Attitude Dynamics** — visualizing polhodes, herpolhodes, Poinsot's ellipsoids, the momentum sphere, principal-axis stability (Dzhanibekov effect), and internal energy dissipation (Major-Axis Rule).

![Polhode Studio — Interactive 3D Spacecraft Attitude Dynamics](./assets/screenshot.png)

> **Architecture Note:** All rigid-body physics and 3D WebGL rendering run **100% client-side in your browser**. You only need to launch the local Vite server below to serve the application.

---

## Prerequisites

- **Node.js** (v18+ recommended) and **npm**

Verify installation:
```bash
node -v
npm -v
```

---

## Quick Start (Development Server)

1. Clone the repository and navigate into the project folder:
   ```bash
   cd polhode-studio
   ```

2. Install dependencies *(only needed once, or after cloning)*:
   ```bash
   npm install
   ```

3. Launch the local server:
   ```bash
   npm run dev
   ```

4. Open the URL printed in your terminal (typically `http://localhost:5173/` or `http://localhost:5174/` if port `5173` is already in use).

5. Press `Ctrl + C` in the terminal to stop the server.

### Optional: Specify a Custom Port or Share on Local Network
- Force a specific port:
  ```bash
  npm run dev -- --port 8080
  ```
- Expose on your local Wi-Fi/LAN (e.g., for classroom demos on another device):
  ```bash
  npm run dev -- --host
  ```

---

## Standalone Single-File Build

To compile a single, completely self-contained HTML file (with all JavaScript, Three.js, and CSS inlined):

```bash
npm run build
```

This outputs a **single file**: `dist/index.html` (~980 KB uncompressed, ~255 KB gzipped) that requires **no Node.js, no server, and no external files**.

To test the built file locally via Vite preview:
```bash
npm run preview
```

---

## Features at a Glance

- **Presets:** Major Axis Spin, Minor Axis Spin, Oblate & Prolate Spinners, Large-Amplitude Polhode, Intermediate Axis Flip (Dzhanibekov), and Energy Dissipation.
- **3D Views:** Split 3D, Body Frame (angular momentum sphere and angular velocity ellipsoids with polhodes, separatrices, and surface flow arrows), and Inertial Frame (selectable 3D satellite models, Poinsot's rolling inertia ellipsoid, invariable plane, herpolhode, fixed and moving axoids, precession and eigenrotation vectors, and spin-axis trace).
- **Controls:** Adjustable principal moments of inertia, auto-synced initial angular velocity or angular momentum, internal energy dissipation rate, playback speed, paused timeline scrubbing, collapsible live telemetry charts, and independent layer visibility, color, and opacity controls.
- **Documentation & Export:** Built-in interactive theory documentation with live WebGL figures, light/dark themes, high-resolution PNG export by pixel width or screen scale, and MP4, animated GIF, and WebM video recording.

---

## License

Copyright © 2026 Hodei Urrutxua.

This program is free software: you can redistribute it and/or modify it under the terms of the **GNU General Public License v3.0** (or later) as published by the Free Software Foundation. See the [LICENSE](./LICENSE) file for the full license text.

import * as THREE from "three";
import { SatelliteModelType, Vec3, boxDimsFromInertia } from "../physics/rigidBody";

export const SATELLITE_MODELS: { id: SatelliteModelType; label: string }[] = [
  { id: "comms-sat", label: "Comms Satellite (Solar Wings + Dish)" },
  { id: "cubesat", label: "3U CubeSat (Optical Payload)" },
  { id: "cylindrical-spinner", label: "Cylindrical Spinner (Oblate / Prolate)" },
  { id: "t-handle", label: "Dzhanibekov T-Handle (ISS Demo)" },
];

function makeMiniAxisLabel(mainChar: string, subChar: string, color: string): THREE.Sprite {
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 64;
  const ctx = canvas.getContext("2d")!;
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  const family = "-apple-system, BlinkMacSystemFont, Segoe UI, sans-serif";
  const mainFont = `bold 36px ${family}`;
  const subFont = `bold 24px ${family}`;

  ctx.font = mainFont;
  const wMain = ctx.measureText(mainChar).width;
  ctx.font = subFont;
  const wSub = ctx.measureText(subChar).width;
  const startX = 64 - (wMain + wSub) * 0.5;

  ctx.fillStyle = color;
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.font = mainFont;
  ctx.fillText(mainChar, startX, 30);
  ctx.font = subFont;
  ctx.fillText(subChar, startX + wMain, 40);

  const texture = new THREE.CanvasTexture(canvas);
  texture.needsUpdate = true;
  const mat = new THREE.SpriteMaterial({ map: texture, transparent: true, depthTest: false });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(0.45, 0.22, 1);
  return sprite;
}

function addAxisTriad(group: THREE.Group, len = 1.15) {
  const addStick = (dir: Vec3, color: number, hex: string, mainChar: string) => {
    const lineGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(dir[0] * len, dir[1] * len, dir[2] * len),
    ]);
    group.add(new THREE.Line(lineGeo, new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.85 })));
    const sp = makeMiniAxisLabel(mainChar, "b", hex);
    const off = len + 0.16;
    sp.position.set(dir[0] * off, dir[1] * off, dir[2] * off);
    group.add(sp);
  };
  addStick([1, 0, 0], 0x2563eb, "#2563eb", "X");
  addStick([0, 1, 0], 0xdc2626, "#dc2626", "Y");
  addStick([0, 0, 1], 0x059669, "#059669", "Z");
}

/**
 * Build a recognizable 3D spacecraft model aligned with principal body axes (b1, b2, b3).
 * Dimensions adapt cleanly to the inertia tensor (I1, I2, I3) where relevant.
 */
export function buildSatelliteMesh(
  type: SatelliteModelType,
  I: Vec3,
  includeAxes = true
): THREE.Group {
  const group = new THREE.Group();

  const goldFoil = new THREE.MeshStandardMaterial({
    color: 0xd99b26,
    roughness: 0.35,
    metalness: 0.72,
  });
  const silverMetal = new THREE.MeshStandardMaterial({
    color: 0xcbd5e1,
    roughness: 0.32,
    metalness: 0.78,
  });
  const darkMetal = new THREE.MeshStandardMaterial({
    color: 0x334155,
    roughness: 0.45,
    metalness: 0.65,
  });
  const solarCell = new THREE.MeshStandardMaterial({
    color: 0x1d4ed8,
    roughness: 0.25,
    metalness: 0.55,
  });
  const accentRed = new THREE.MeshStandardMaterial({
    color: 0xdc2626,
    roughness: 0.35,
    metalness: 0.25,
  });

  if (type === "comms-sat") {
    // Central gold-MLI bus
    const bus = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.52, 0.62), goldFoil);
    group.add(bus);

    // Top structural deck & parabolic High-Gain Antenna dish on +b3
    const dishMat = new THREE.MeshStandardMaterial({
      color: 0xf1f5f9,
      roughness: 0.3,
      metalness: 0.3,
      side: THREE.DoubleSide,
    });
    const dishPts: THREE.Vector2[] = [];
    for (let k = 0; k <= 12; k++) {
      const r = (k / 12) * 0.34;
      dishPts.push(new THREE.Vector2(r, 0.45 * r * r));
    }
    const dish = new THREE.Mesh(new THREE.LatheGeometry(dishPts, 28), dishMat);
    dish.rotation.x = Math.PI / 2; // Lathe is along Y -> rotate to +Z (+b3)
    dish.position.set(0, 0, 0.33);
    group.add(dish);

    // Feed horn stalk
    const feed = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.025, 0.24, 12), darkMetal);
    feed.rotation.x = Math.PI / 2;
    feed.position.set(0, 0, 0.45);
    group.add(feed);

    // Thruster nozzle on -b3
    const nozzle = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.2, 20, 1, true), darkMetal);
    nozzle.rotation.x = Math.PI / 2;
    nozzle.position.set(0, 0, -0.4);
    group.add(nozzle);

    // Two large solar array wings extending along ±b1 (minimum inertia axis!)
    for (const s of [-1, 1]) {
      const yoke = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.28, 10), silverMetal);
      yoke.rotation.z = Math.PI / 2;
      yoke.position.set(s * 0.4, 0, 0);
      group.add(yoke);

      const panel = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.42, 0.025), solarCell);
      panel.position.set(s * 0.96, 0, 0);
      group.add(panel);

      const frame = new THREE.LineSegments(
        new THREE.EdgesGeometry(new THREE.BoxGeometry(0.95, 0.42, 0.028)),
        new THREE.LineBasicMaterial({ color: 0x93c5fd })
      );
      frame.position.copy(panel.position);
      group.add(frame);
    }

    // Star-tracker / sensor pod on +b2 (red-ringed so orientation is crystal clear)
    const sensor = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.09, 0.16, 16), accentRed);
    sensor.position.set(0, 0.33, 0.08);
    group.add(sensor);

    if (includeAxes) addAxisTriad(group, 1.25);
    return group;
  }

  if (type === "cubesat") {
    const [bx, by, bz] = boxDimsFromInertia(I, 1.35);
    const bus = new THREE.Mesh(new THREE.BoxGeometry(bx, by, bz), darkMetal);
    group.add(bus);

    // Metallic rails along corners
    const edges = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.BoxGeometry(bx + 0.01, by + 0.01, bz + 0.01)),
      new THREE.LineBasicMaterial({ color: 0xe2e8f0 })
    );
    group.add(edges);

    // Body-mounted solar patches on ±b2 and ±b3 faces
    const patchY = new THREE.Mesh(new THREE.BoxGeometry(bx * 0.82, by + 0.02, bz * 0.72), solarCell);
    group.add(patchY);

    // Optical telescope baffle on +b1
    const lensRing = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.19, 0.2, 24), silverMetal);
    lensRing.rotation.z = Math.PI / 2;
    lensRing.position.set(bx * 0.5 + 0.08, 0, 0);
    group.add(lensRing);

    const glass = new THREE.Mesh(
      new THREE.CircleGeometry(0.14, 24),
      new THREE.MeshStandardMaterial({ color: 0x0ea5e9, roughness: 0.08, metalness: 0.9 })
    );
    glass.rotation.y = Math.PI / 2;
    glass.position.set(bx * 0.5 + 0.182, 0, 0);
    group.add(glass);

    // Deployable solar wings angled off ±b2
    for (const s of [-1, 1]) {
      const wing = new THREE.Mesh(new THREE.BoxGeometry(bx * 0.78, 0.44, 0.02), solarCell);
      wing.position.set(0, s * (by * 0.5 + 0.26), bz * 0.25);
      wing.rotation.x = s * 0.35;
      group.add(wing);
    }

    // Small UHF whip antenna on +b3
    const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.55, 8), silverMetal);
    ant.rotation.x = Math.PI / 2;
    ant.position.set(-bx * 0.3, 0, bz * 0.5 + 0.27);
    group.add(ant);

    if (includeAxes) addAxisTriad(group, 1.2);
    return group;
  }

  if (type === "cylindrical-spinner") {
    // Automatically adapts to Oblate (disk-like) vs Prolate (Explorer 1 pencil-like) along b3!
    const It = 0.5 * (I[0] + I[1]);
    const I3 = I[2];
    const isProlate = I3 < It - 1e-6;

    const radius = isProlate ? 0.24 : 0.62;
    const height = isProlate ? 1.48 : 0.48;

    // Cylindrical solar-cell drum along b3 (Z-axis)
    const drum = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, height, 36), solarCell);
    drum.rotation.x = Math.PI / 2; // CylinderGeometry is along Y -> rotate to Z (b3)
    group.add(drum);

    // Gold end-caps
    const capTop = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.96, radius * 0.96, 0.05, 36), goldFoil);
    capTop.rotation.x = Math.PI / 2;
    capTop.position.set(0, 0, height * 0.5 + 0.02);
    const capBot = capTop.clone();
    capBot.position.set(0, 0, -height * 0.5 - 0.02);
    group.add(capTop, capBot);

    // Nose cone (for prolate Explorer 1 look) or telemetry mast (for oblate spinner)
    if (isProlate) {
      const nose = new THREE.Mesh(new THREE.ConeGeometry(radius * 0.95, 0.36, 32), silverMetal);
      nose.rotation.x = Math.PI / 2;
      nose.position.set(0, 0, height * 0.5 + 0.21);
      group.add(nose);
    } else {
      const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.04, 0.42, 14), silverMetal);
      mast.rotation.x = Math.PI / 2;
      mast.position.set(0, 0, height * 0.5 + 0.22);
      group.add(mast);
    }

    // 4 Radial whip antennas (Explorer 1 style!)
    for (let k = 0; k < 4; k++) {
      const ang = (k * Math.PI) / 2;
      const whip = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.55, 8), silverMetal);
      whip.position.set(
        Math.cos(ang) * (radius + 0.26),
        Math.sin(ang) * (radius + 0.26),
        0
      );
      whip.rotation.z = ang - Math.PI / 2;
      group.add(whip);
    }

    // Red stripe marker on +b2 side so spin & nutation are easy to follow visually
    const marker = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.08, height * 0.72), accentRed);
    marker.position.set(0, radius + 0.02, 0);
    group.add(marker);

    if (includeAxes) addAxisTriad(group, 1.25);
    return group;
  }

  // "t-handle": Classic ISS Dzhanibekov T-handle wingnut!
  // Crossbar along b1 (min inertia), threaded stem along +b2 (intermediate inertia)
  const crossBar = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 1.45, 24), silverMetal);
  crossBar.rotation.z = Math.PI / 2; // Align along X (b1)
  group.add(crossBar);

  // Colored end-caps on crossbar (±b1)
  const capPos = new THREE.Mesh(new THREE.CylinderGeometry(0.125, 0.125, 0.14, 24), new THREE.MeshStandardMaterial({ color: 0x2563eb, roughness: 0.3, metalness: 0.4 }));
  capPos.rotation.z = Math.PI / 2;
  capPos.position.set(0.73, 0, 0);
  const capNeg = new THREE.Mesh(new THREE.CylinderGeometry(0.125, 0.125, 0.14, 24), darkMetal);
  capNeg.rotation.z = Math.PI / 2;
  capNeg.position.set(-0.73, 0, 0);
  group.add(capPos, capNeg);

  // Stem extending along +b2 (Y-axis) — flips 180° repeatedly!
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.92, 24), goldFoil);
  stem.position.set(0, 0.46, 0);
  group.add(stem);

  // Red nut/collar at tip of +b2 stem
  const nut = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.16, 6), accentRed);
  nut.position.set(0, 0.92, 0);
  group.add(nut);

  if (includeAxes) addAxisTriad(group, 1.25);
  return group;
}

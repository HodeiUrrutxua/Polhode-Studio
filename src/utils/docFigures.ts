import * as THREE from "three";
import {
  SatelliteModelType,
  SimParams,
  Vec3,
  computeActiveIntersection,
  computeDissipativeFlowFamily,
  computePolhodeFamily,
  computeSeparatrices,
  createInitialState,
  rotateVecByQuat,
  stepSimulation,
  vecNorm,
} from "../physics/rigidBody";
import { buildSatelliteMesh } from "../components/satelliteModels";

export interface DocFiguresBundle {
  ellipsoidH: string;
  ellipsoidW: string;
  poinsotInertial: string;
  topologySphere: string;
  dissipationSpirals: string;
}

function drawFormattedText(
  ctx: CanvasRenderingContext2D,
  text: string,
  centerX: number,
  centerY: number,
  fontSize: number,
  color: string
) {
  const family = "-apple-system, BlinkMacSystemFont, Segoe UI, sans-serif";
  const mainFont = `bold ${fontSize}px ${family}`;
  const subFont = `bold ${Math.round(fontSize * 0.66)}px ${family}`;
  const tokens: { str: string; sub: boolean }[] = [];
  for (let i = 0; i < text.length; i++) {
    if (text[i] === "_" && i + 1 < text.length) {
      tokens.push({ str: text[i + 1], sub: true });
      i++;
    } else {
      tokens.push({ str: text[i], sub: false });
    }
  }
  let totalW = 0;
  for (const tok of tokens) {
    ctx.font = tok.sub ? subFont : mainFont;
    totalW += ctx.measureText(tok.str).width;
  }
  ctx.fillStyle = color;
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  let x = centerX - totalW * 0.5;
  for (const tok of tokens) {
    ctx.font = tok.sub ? subFont : mainFont;
    ctx.fillText(tok.str, x, tok.sub ? centerY + fontSize * 0.24 : centerY);
    x += ctx.measureText(tok.str).width;
  }
}

function makeLabel(text: string, color: string, scaleW = 0.85, scaleH = 0.34, overArrow = false): THREE.Sprite {
  const canvas = document.createElement("canvas");
  canvas.width = 560;
  canvas.height = 224;
  const ctx = canvas.getContext("2d")!;
  const fontSize = overArrow ? 92 : 80;
  const cy = overArrow ? canvas.height * 0.62 : canvas.height * 0.5;
  drawFormattedText(ctx, text, canvas.width * 0.5, cy, fontSize, color);
  if (overArrow) {
    const yArr = cy - fontSize * 0.62;
    const halfLen = fontSize * 0.42;
    const xL = canvas.width * 0.5 - halfLen;
    const xR = canvas.width * 0.5 + halfLen;
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = 8;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(xL, yArr);
    ctx.lineTo(xR - 8, yArr);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(xR + 4, yArr);
    ctx.lineTo(xR - 22, yArr - 13);
    ctx.lineTo(xR - 22, yArr + 13);
    ctx.closePath();
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false }));
  sp.scale.set(scaleW, scaleH, 1);
  return sp;
}

function computeFlowTangent(
  pt: Vec3,
  I: Vec3,
  gamma: number,
  spaceMode: "H" | "w"
): THREE.Vector3 | null {
  const H: Vec3 =
    spaceMode === "H" ? pt : [I[0] * pt[0], I[1] * pt[1], I[2] * pt[2]];
  const w: Vec3 =
    spaceMode === "H" ? [pt[0] / I[0], pt[1] / I[1], pt[2] / I[2]] : pt;

  let dHx = -(w[1] * H[2] - w[2] * H[1]);
  let dHy = -(w[2] * H[0] - w[0] * H[2]);
  let dHz = -(w[0] * H[1] - w[1] * H[0]);

  if (gamma > 1e-6) {
    const H2 = H[0] * H[0] + H[1] * H[1] + H[2] * H[2];
    if (H2 > 1e-12) {
      const proj = (w[0] * H[0] + w[1] * H[1] + w[2] * H[2]) / H2;
      dHx -= gamma * (w[0] - proj * H[0]);
      dHy -= gamma * (w[1] - proj * H[1]);
      dHz -= gamma * (w[2] - proj * H[2]);
    }
  }

  const vx = spaceMode === "H" ? dHx : dHx / I[0];
  const vy = spaceMode === "H" ? dHy : dHy / I[1];
  const vz = spaceMode === "H" ? dHz : dHz / I[2];
  const len = Math.hypot(vx, vy, vz);
  if (len < 1e-7) return null;
  return new THREE.Vector3(vx / len, vy / len, vz / len);
}

function computeMomentumSurfaceNormal(pt: Vec3, I: Vec3, spaceMode: "H" | "w"): THREE.Vector3 {
  const nx = spaceMode === "H" ? pt[0] : I[0] * I[0] * pt[0];
  const ny = spaceMode === "H" ? pt[1] : I[1] * I[1] * pt[1];
  const nz = spaceMode === "H" ? pt[2] : I[2] * I[2] * pt[2];
  const len = Math.hypot(nx, ny, nz);
  if (len < 1e-8) return new THREE.Vector3(0, 0, 1);
  return new THREE.Vector3(nx / len, ny / len, nz / len);
}

function makeFlatFlowArrowMesh(
  pt: Vec3,
  dir: THREE.Vector3,
  I: Vec3,
  spaceMode: "H" | "w",
  length: number,
  halfWidth: number,
  lift: number,
  mat: THREE.Material
): THREE.Mesh {
  const t = dir.clone().normalize();
  const nRaw = computeMomentumSurfaceNormal(pt, I, spaceMode);
  const n = nRaw.sub(t.clone().multiplyScalar(nRaw.dot(t)));
  if (n.lengthSq() < 1e-8) {
    n.set(0, 0, 1);
  } else {
    n.normalize();
  }
  const b = new THREE.Vector3().crossVectors(n, t).normalize();

  const cx = pt[0] + n.x * lift;
  const cy = pt[1] + n.y * lift;
  const cz = pt[2] + n.z * lift;

  const positions = new Float32Array([
    cx + t.x * (length * 0.58), cy + t.y * (length * 0.58), cz + t.z * (length * 0.58),
    cx - t.x * (length * 0.42) + b.x * halfWidth, cy - t.y * (length * 0.42) + b.y * halfWidth, cz - t.z * (length * 0.42) + b.z * halfWidth,
    cx - t.x * (length * 0.42) - b.x * halfWidth, cy - t.y * (length * 0.42) - b.y * halfWidth, cz - t.z * (length * 0.42) - b.z * halfWidth,
  ]);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  const mesh = new THREE.Mesh(geo, mat);
  mesh.renderOrder = 4;
  return mesh;
}

function makeSplitMat(
  colorHex: number,
  part: "interior" | "exterior",
  opacity: number,
  selfSemi: THREE.Vector3,
  otherSemi: THREE.Vector3
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(colorHex) },
      uOpacity: { value: opacity },
      uSelfSemiAxes: { value: selfSemi.clone() },
      uOtherSemiAxes: { value: otherSemi.clone() },
      uIsExterior: { value: part === "exterior" ? 1.0 : 0.0 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vLocalPos;
      varying vec3 vNormalView;
      varying vec3 vViewDir;
      void main() {
        vLocalPos = position;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vec4 mv = viewMatrix * wp;
        vNormalView = normalize(normalMatrix * normal);
        vViewDir = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uOpacity;
      uniform vec3 uSelfSemiAxes;
      uniform vec3 uOtherSemiAxes;
      uniform float uIsExterior;
      varying vec3 vLocalPos;
      varying vec3 vNormalView;
      varying vec3 vViewDir;
      void main() {
        vec3 exact = normalize(vLocalPos) * uSelfSemiAxes;
        vec3 q = exact / max(uOtherSemiAxes, vec3(1e-4));
        float fOther = dot(q, q);
        if (uIsExterior > 0.5) { if (fOther < 1.0) discard; }
        else { if (fOther >= 1.0) discard; }
        vec3 N = normalize(gl_FrontFacing ? vNormalView : -vNormalView);
        vec3 V = normalize(vViewDir);
        vec3 L1 = normalize(vec3(0.55, 0.65, 0.85));
        vec3 L2 = normalize(vec3(-0.6, -0.4, -0.35));
        float diff = max(dot(N, L1), 0.0) * 0.68 + max(dot(N, L2), 0.0) * 0.22;
        float spec = pow(max(dot(N, normalize(L1 + V)), 0.0), 42.0) * 0.35;
        float rim = pow(1.0 - max(dot(N, V), 0.0), 2.4) * 0.22;
        vec3 lit = uColor * (0.42 + diff) + vec3(1.0) * (spec + rim);
        float alpha = uIsExterior > 0.5 ? uOpacity : uOpacity * 0.72;
        if (uIsExterior < 0.5) lit *= 0.82;
        gl_FragColor = vec4(lit, alpha);
      }
    `,
    transparent: opacity < 0.999,
    side: THREE.FrontSide,
    depthWrite: opacity >= 0.999 || part === "exterior",
    depthTest: true,
    polygonOffset: true,
    polygonOffsetFactor: 2,
    polygonOffsetUnits: 2,
  });
}

function makeLine(pts: Vec3[], color: number, opacity = 0.85, dashed = false): THREE.Line {
  const geo = new THREE.BufferGeometry().setFromPoints(pts.map((p) => new THREE.Vector3(p[0], p[1], p[2])));
  const mat = dashed
    ? new THREE.LineDashedMaterial({ color, dashSize: 0.14, gapSize: 0.08, transparent: true, opacity })
    : new THREE.LineBasicMaterial({ color, transparent: true, opacity });
  const line = new THREE.Line(geo, mat);
  if (dashed) line.computeLineDistances();
  return line;
}

function makeTube(pts: Vec3[], color: number, radius: number, opacity = 1.0): THREE.Mesh | null {
  if (pts.length < 4) return null;
  const vecs = pts.map((p) => new THREE.Vector3(p[0], p[1], p[2]));
  const curve = new THREE.CatmullRomCurve3(vecs, false);
  const geo = new THREE.TubeGeometry(curve, 180, radius, 10, false);
  const mat = new THREE.MeshStandardMaterial({
    color,
    emissive: color,
    emissiveIntensity: 0.22,
    roughness: 0.3,
    transparent: opacity < 1,
    opacity,
  });
  return new THREE.Mesh(geo, mat);
}

function createBaseScene(isDark: boolean): THREE.Scene {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(isDark ? 0x0f172a : 0xffffff);
  scene.add(new THREE.AmbientLight(0xffffff, 0.75));
  const d1 = new THREE.DirectionalLight(0xffffff, 0.9);
  d1.position.set(5, 6, 8);
  const d2 = new THREE.DirectionalLight(0x93c5fd, 0.4);
  d2.position.set(-5, -4, -3);
  scene.add(d1, d2);
  return scene;
}

function renderBodySnapshot(
  renderer: THREE.WebGLRenderer,
  width: number,
  height: number,
  isDark: boolean,
  opts: {
    params: SimParams;
    spaceMode: "H" | "w";
    showEnergy: boolean;
    momOpacity: number;
    engOpacity: number;
    momColor: number;
    engColor: number;
    showFamily: boolean;
    familyDensity: number;
    showSeparatrices: boolean;
    showFlowArrows?: boolean;
    showSepArrows?: boolean;
    showIntersection: boolean;
    showVectors: boolean;
    azimDeg?: number;
    elevDeg?: number;
  }
): string {
  const scene = createBaseScene(isDark);
  const st = createInitialState(opts.params);
  const I = opts.params.I;
  const Hmag = st.Hmag;
  const twoT = 2 * st.T;

  const momSemi =
    opts.spaceMode === "H"
      ? new THREE.Vector3(Hmag, Hmag, Hmag)
      : new THREE.Vector3(Hmag / I[0], Hmag / I[1], Hmag / I[2]);
  const engSemi =
    opts.spaceMode === "H"
      ? new THREE.Vector3(Math.sqrt(twoT * I[0]), Math.sqrt(twoT * I[1]), Math.sqrt(twoT * I[2]))
      : new THREE.Vector3(Math.sqrt(twoT / I[0]), Math.sqrt(twoT / I[1]), Math.sqrt(twoT / I[2]));

  const unitSphere = new THREE.SphereGeometry(1, 96, 64);
  const hiddenSemi = new THREE.Vector3(1e-4, 1e-4, 1e-4);

  if (opts.momOpacity > 0.01) {
    const other = opts.showEnergy ? engSemi : hiddenSemi;
    const mInt = new THREE.Mesh(unitSphere, makeSplitMat(opts.momColor, "interior", opts.momOpacity, momSemi, other));
    const mExt = new THREE.Mesh(unitSphere, makeSplitMat(opts.momColor, "exterior", opts.momOpacity, momSemi, other));
    mInt.scale.copy(momSemi);
    mExt.scale.copy(momSemi);
    mInt.renderOrder = 1;
    mExt.renderOrder = 2;
    scene.add(mInt, mExt);
  }

  if (opts.showEnergy && opts.engOpacity > 0.01) {
    const eInt = new THREE.Mesh(unitSphere, makeSplitMat(opts.engColor, "interior", opts.engOpacity, engSemi, momSemi));
    const eExt = new THREE.Mesh(unitSphere, makeSplitMat(opts.engColor, "exterior", opts.engOpacity, engSemi, momSemi));
    eInt.scale.copy(engSemi);
    eExt.scale.copy(engSemi);
    eInt.renderOrder = 1;
    eExt.renderOrder = 2;
    scene.add(eInt, eExt);
  }

  const refScale =
    opts.spaceMode === "H" ? Hmag : Math.max(Hmag / I[0], Hmag / I[1], Hmag / I[2]);
  const polArrowLen = refScale * 0.048;
  const polArrowHalfW = refScale * 0.019;
  const sepArrowLen = refScale * 0.056;
  const sepArrowHalfW = refScale * 0.022;
  const arrowLift = refScale * 0.0045;

  if (opts.showFamily) {
    if (opts.params.gamma > 1e-6) {
      const diss = computeDissipativeFlowFamily(I, Hmag, opts.params.gamma, opts.familyDensity);
      const list = opts.spaceMode === "H" ? diss.spiralsH : diss.spiralsW;
      const dissArrowMat = new THREE.MeshBasicMaterial({
        color: 0x8b5cf6,
        transparent: true,
        opacity: 0.82,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      for (const pts of list) {
        scene.add(makeLine(pts, 0x8b5cf6, 0.8));
        if (opts.showFlowArrows && pts.length >= 20) {
          for (const frac of [0.24, 0.62]) {
            const idx = Math.floor(pts.length * frac);
            const dir = computeFlowTangent(pts[idx], I, opts.params.gamma, opts.spaceMode);
            if (dir) {
              scene.add(
                makeFlatFlowArrowMesh(pts[idx], dir, I, opts.spaceMode, polArrowLen, polArrowHalfW, arrowLift, dissArrowMat)
              );
            }
          }
        }
      }
    } else {
      const fam = computePolhodeFamily(I, Hmag, opts.familyDensity);
      const minL = opts.spaceMode === "H" ? fam.minorH : fam.minorW;
      const majL = opts.spaceMode === "H" ? fam.majorH : fam.majorW;
      const minArrowMat = new THREE.MeshBasicMaterial({
        color: 0x2563eb,
        transparent: true,
        opacity: 0.78,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const majArrowMat = new THREE.MeshBasicMaterial({
        color: 0x059669,
        transparent: true,
        opacity: 0.78,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      for (const pts of minL) {
        scene.add(makeLine(pts, 0x2563eb, 0.65));
        if (opts.showFlowArrows && pts.length >= 8) {
          const idx = Math.floor((pts.length - 1) * 0.125);
          const dir = computeFlowTangent(pts[idx], I, 0, opts.spaceMode);
          if (dir) {
            scene.add(
              makeFlatFlowArrowMesh(pts[idx], dir, I, opts.spaceMode, polArrowLen, polArrowHalfW, arrowLift, minArrowMat)
            );
          }
        }
      }
      for (const pts of majL) {
        scene.add(makeLine(pts, 0x059669, 0.65));
        if (opts.showFlowArrows && pts.length >= 8) {
          const idx = Math.floor((pts.length - 1) * 0.125);
          const dir = computeFlowTangent(pts[idx], I, 0, opts.spaceMode);
          if (dir) {
            scene.add(
              makeFlatFlowArrowMesh(pts[idx], dir, I, opts.spaceMode, polArrowLen, polArrowHalfW, arrowLift, majArrowMat)
            );
          }
        }
      }
    }
  }

  if (opts.showSeparatrices) {
    const seps = computeSeparatrices(I, Hmag, 200);
    const list = opts.spaceMode === "H" ? seps.H : seps.w;
    const sepArrowMat = new THREE.MeshBasicMaterial({
      color: 0xdc2626,
      transparent: true,
      opacity: 0.9,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    for (const pts of list) {
      scene.add(makeLine(pts, 0xdc2626, 0.95, true));
      if (opts.showSepArrows && pts.length >= 16) {
        for (const frac of [0.25, 0.75]) {
          const idx = Math.floor((pts.length - 1) * frac);
          const dir = computeFlowTangent(pts[idx], I, 0, opts.spaceMode);
          if (dir) {
            scene.add(
              makeFlatFlowArrowMesh(pts[idx], dir, I, opts.spaceMode, sepArrowLen, sepArrowHalfW, arrowLift, sepArrowMat)
            );
          }
        }
      }
    }
  }

  if (opts.showIntersection) {
    const act = computeActiveIntersection(I, st.H);
    const list = opts.spaceMode === "H" ? act.H : act.w;
    const rad = opts.spaceMode === "H" ? Hmag * 0.008 : (Hmag / Math.min(...I)) * 0.008;
    if (list[0]) {
      const t1 = makeTube(list[0], 0xec4899, rad, 1.0);
      if (t1) { t1.renderOrder = 4; scene.add(t1); }
    }
    if (list[1]) {
      const t2 = makeTube(list[1], 0xf59e0b, rad * 0.72, 0.8);
      if (t2) { t2.renderOrder = 4; scene.add(t2); }
    }
  }

  // Principal axes + labels
  const maxExtent =
    opts.spaceMode === "H"
      ? Math.max(Hmag, opts.showEnergy ? Math.max(engSemi.x, engSemi.y, engSemi.z) : Hmag) * 1.32
      : Math.max(momSemi.x, momSemi.y, momSemi.z, engSemi.x, engSemi.y, engSemi.z) * 1.32;
  const sc = Math.max(0.65, Math.min(2.0, maxExtent / 2.75));
  const axes: { dir: Vec3; col: number; hex: string; lbl: string }[] = [
    { dir: [1, 0, 0], col: 0x2563eb, hex: "#2563eb", lbl: opts.spaceMode === "H" ? "+X_b (H_x)" : "+X_b (p)" },
    { dir: [0, 1, 0], col: 0xdc2626, hex: "#dc2626", lbl: opts.spaceMode === "H" ? "+Y_b (H_y)" : "+Y_b (q)" },
    { dir: [0, 0, 1], col: 0x059669, hex: "#059669", lbl: opts.spaceMode === "H" ? "+Z_b (H_z)" : "+Z_b (r)" },
  ];
  for (const a of axes) {
    scene.add(makeLine([[-a.dir[0] * maxExtent, -a.dir[1] * maxExtent, -a.dir[2] * maxExtent], [a.dir[0] * maxExtent, a.dir[1] * maxExtent, a.dir[2] * maxExtent]], a.col, 0.55));
    const sp = makeLabel(a.lbl, a.hex, 0.88 * sc, 0.35 * sc);
    sp.position.set(a.dir[0] * maxExtent * 1.13, a.dir[1] * maxExtent * 1.13, a.dir[2] * maxExtent * 1.13);
    scene.add(sp);
  }

  if (opts.showVectors) {
    const tip = opts.spaceMode === "H" ? st.H : st.w;
    const len = vecNorm(tip);
    const dir = new THREE.Vector3(tip[0] / len, tip[1] / len, tip[2] / len);
    const arrowCol = opts.spaceMode === "H" ? (isDark ? 0xf8fafc : 0x0f172a) : 0xd97706;
    const arrow = new THREE.ArrowHelper(dir, new THREE.Vector3(0, 0, 0), len, arrowCol, 0.22 * sc, 0.12 * sc);
    scene.add(arrow);
    const dot = new THREE.Mesh(
      new THREE.SphereGeometry(0.065 * sc, 18, 18),
      new THREE.MeshStandardMaterial({ color: 0xec4899, emissive: 0xec4899, emissiveIntensity: 0.3 })
    );
    dot.position.set(tip[0], tip[1], tip[2]);
    scene.add(dot);
    const lbl = makeLabel(
      opts.spaceMode === "H" ? "H" : "ω",
      opts.spaceMode === "H" ? (isDark ? "#f8fafc" : "#0f172a") : "#d97706",
      0.56 * sc,
      0.25 * sc,
      true
    );
    lbl.position.set(dir.x * (len + 0.28 * sc), dir.y * (len + 0.28 * sc), dir.z * (len + 0.28 * sc));
    scene.add(lbl);
  }

  const cam = new THREE.PerspectiveCamera(40, width / height, 0.05, 100);
  cam.up.set(0, 0, 1);
  const R = maxExtent * 0.82;
  const dist = (R / Math.sin(THREE.MathUtils.degToRad(20))) * 1.02;
  const az = THREE.MathUtils.degToRad(opts.azimDeg ?? 40);
  const el = THREE.MathUtils.degToRad(opts.elevDeg ?? 26);
  cam.position.set(dist * Math.cos(el) * Math.cos(az), dist * Math.cos(el) * Math.sin(az), dist * Math.sin(el));
  cam.lookAt(0, 0, 0);

  renderer.setSize(width, height, false);
  renderer.render(scene, cam);
  return renderer.domElement.toDataURL("image/png");
}

function renderInertialPoinsotSnapshot(
  renderer: THREE.WebGLRenderer,
  width: number,
  height: number,
  isDark: boolean,
  params: SimParams,
  model: SatelliteModelType
): string {
  const scene = createBaseScene(isDark);
  let st = createInitialState(params);
  const herpPts: Vec3[] = [];
  const wScale = 1.15;
  // Simulate 16 seconds to build a rich herpolhode rosette on the invariable plane
  for (let k = 0; k < 480; k++) {
    st = stepSimulation(st, params, 0.035, 8);
    const wi = rotateVecByQuat(st.q, st.w);
    herpPts.push([wi[0] * wScale, wi[1] * wScale, wi[2] * wScale]);
  }

  // Satellite model
  const scGroup = buildSatelliteMesh(model, params.I);
  scGroup.quaternion.set(st.q[1], st.q[2], st.q[3], st.q[0]);
  scene.add(scGroup);

  // Poinsot's rolling inertia ellipsoid
  const twoT = 2 * st.T;
  const poinsot = new THREE.Mesh(
    new THREE.SphereGeometry(1, 64, 44),
    new THREE.MeshPhongMaterial({
      color: 0x38bdf8,
      specular: 0xffffff,
      shininess: 55,
      transparent: true,
      opacity: 0.22,
      side: THREE.FrontSide,
      depthWrite: false,
    })
  );
  poinsot.scale.set(
    wScale * Math.sqrt(twoT / params.I[0]),
    wScale * Math.sqrt(twoT / params.I[1]),
    wScale * Math.sqrt(twoT / params.I[2])
  );
  poinsot.quaternion.set(st.q[1], st.q[2], st.q[3], st.q[0]);
  scene.add(poinsot);

  // Invariable plane disk
  const zInv = (twoT / st.Hmag) * wScale;
  const invGroup = new THREE.Group();
  invGroup.position.set(0, 0, zInv);
  invGroup.add(
    new THREE.Mesh(
      new THREE.CircleGeometry(1.6, 64),
      new THREE.MeshBasicMaterial({
        color: isDark ? 0x334155 : 0xcbd5e1,
        transparent: true,
        opacity: 0.28,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    )
  );
  const ring: Vec3[] = [];
  for (let k = 0; k <= 72; k++) {
    const th = (k / 72) * 2 * Math.PI;
    ring.push([1.6 * Math.cos(th), 1.6 * Math.sin(th), 0]);
  }
  invGroup.add(makeLine(ring, 0x64748b, 0.65, true));
  scene.add(invGroup);

  // Herpolhode trail
  scene.add(makeLine(herpPts, 0xd97706, 0.95));

  // Inertial axes + labels
  const L = 1.9;
  const axCol = isDark ? "#cbd5e1" : "#334155";
  scene.add(makeLine([[-L, 0, 0], [L, 0, 0]], 0x64748b, 0.4));
  scene.add(makeLine([[0, -L, 0], [0, L, 0]], 0x64748b, 0.4));
  scene.add(makeLine([[0, 0, -L], [0, 0, L]], 0x64748b, 0.4));
  const spX = makeLabel("+X_i", axCol, 0.65, 0.26); spX.position.set(L + 0.22, 0, 0);
  const spY = makeLabel("+Y_i", axCol, 0.65, 0.26); spY.position.set(0, L + 0.22, 0);
  const spZ = makeLabel("+Z_i", axCol, 0.65, 0.26); spZ.position.set(0, 0, L + 0.22);
  scene.add(spX, spY, spZ);

  // Vectors H & omega
  const hArrow = new THREE.ArrowHelper(new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, 0, 0), 1.65, isDark ? 0xf8fafc : 0x0f172a, 0.2, 0.11);
  const hLbl = makeLabel("H", isDark ? "#f8fafc" : "#0f172a", 0.52, 0.24, true);
  hLbl.position.set(0.2, 0.14, 1.72);
  scene.add(hArrow, hLbl);

  const wi = rotateVecByQuat(st.q, st.w);
  const wiLen = vecNorm(wi);
  const wArrow = new THREE.ArrowHelper(
    new THREE.Vector3(wi[0] / wiLen, wi[1] / wiLen, wi[2] / wiLen),
    new THREE.Vector3(0, 0, 0),
    wiLen * wScale,
    0xd97706,
    0.18,
    0.1
  );
  const wLbl = makeLabel("ω", "#d97706", 0.52, 0.24, true);
  wLbl.position.set(wi[0] * wScale * 1.16, wi[1] * wScale * 1.16, wi[2] * wScale * 1.16 + 0.08);
  const dot = new THREE.Mesh(
    new THREE.SphereGeometry(0.065, 18, 18),
    new THREE.MeshStandardMaterial({ color: 0xec4899, emissive: 0xec4899, emissiveIntensity: 0.35 })
  );
  dot.position.set(wi[0] * wScale, wi[1] * wScale, wi[2] * wScale);
  scene.add(wArrow, wLbl, dot);

  const cam = new THREE.PerspectiveCamera(40, width / height, 0.05, 100);
  cam.up.set(0, 0, 1);
  const az = THREE.MathUtils.degToRad(40);
  const el = THREE.MathUtils.degToRad(26);
  const dist = 5.4;
  cam.position.set(dist * Math.cos(el) * Math.cos(az), dist * Math.cos(el) * Math.sin(az), 0.32 + dist * Math.sin(el));
  cam.lookAt(0, 0, 0.32);

  renderer.setSize(width, height, false);
  renderer.render(scene, cam);
  return renderer.domElement.toDataURL("image/png");
}

/**
 * Render all documentation figures directly using the Polhode Studio 3D WebGL engine
 * on a single temporary offscreen renderer, then dispose immediately.
 */
export function renderAllDocFigures(isDark: boolean): DocFiguresBundle {
  const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(1);

  const largeNutation: SimParams = { I: [1.0, 2.0, 2.6], w0: [1.28, 0.48, 0.45], gamma: 0.0 };
  const explorer1: SimParams = { I: [1.0, 2.0, 2.6], w0: [1.96, 0.14, 0.10], gamma: 0.07 };

  const ellipsoidH = renderBodySnapshot(renderer, 1280, 960, isDark, {
    params: largeNutation,
    spaceMode: "H",
    showEnergy: true,
    momOpacity: 0.48,
    engOpacity: 0.48,
    momColor: 0xffffff,
    engColor: 0x38bdf8,
    showFamily: false,
    familyDensity: 4,
    showSeparatrices: false,
    showIntersection: true,
    showVectors: true,
  });

  const ellipsoidW = renderBodySnapshot(renderer, 1280, 960, isDark, {
    params: largeNutation,
    spaceMode: "w",
    showEnergy: true,
    momOpacity: 0.48,
    engOpacity: 0.48,
    momColor: 0xfb923c,
    engColor: 0x38bdf8,
    showFamily: false,
    familyDensity: 4,
    showSeparatrices: false,
    showIntersection: true,
    showVectors: true,
  });

  const poinsotInertial = renderInertialPoinsotSnapshot(renderer, 1840, 1040, isDark, largeNutation, "comms-sat");

  const topologySphere = renderBodySnapshot(renderer, 1840, 1120, isDark, {
    params: { I: [1.0, 2.0, 2.6], w0: [0.06, 1.0, 0.06], gamma: 0.0 },
    spaceMode: "H",
    showEnergy: false,
    momOpacity: 1.0,
    engOpacity: 0.0,
    momColor: 0xf8fafc,
    engColor: 0x38bdf8,
    showFamily: true,
    familyDensity: 6,
    showSeparatrices: true,
    showFlowArrows: true,
    showSepArrows: true,
    showIntersection: false,
    showVectors: false,
    azimDeg: 38,
    elevDeg: 24,
  });

  const dissipationSpirals = renderBodySnapshot(renderer, 1840, 1120, isDark, {
    params: explorer1,
    spaceMode: "H",
    showEnergy: false,
    momOpacity: 1.0,
    engOpacity: 0.0,
    momColor: 0xf8fafc,
    engColor: 0x38bdf8,
    showFamily: true,
    familyDensity: 4,
    showSeparatrices: true,
    showFlowArrows: true,
    showSepArrows: false,
    showIntersection: false,
    showVectors: false,
    azimDeg: 38,
    elevDeg: 24,
  });

  renderer.dispose();
  return { ellipsoidH, ellipsoidW, poinsotInertial, topologySphere, dissipationSpirals };
}

import React, { useEffect, useImperativeHandle, useRef, forwardRef } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import {
  SatelliteModelType,
  SimParams,
  SimState,
  Vec3,
  computeActiveIntersection,
  computeDissipativeFlowFamily,
  computePolhodeFamily,
  computeSeparatrices,
  rotateVecByQuat,
  vecNorm,
} from "../physics/rigidBody";
import { buildSatelliteMesh } from "./satelliteModels";

export interface LayerVisibility {
  activeIntersection: boolean; // Highlighted exact ellipsoid intersection curve
  polhodeFamily: boolean;      // Background family of closed polhode curves / dissipative spirals
  separatrices: boolean;       // Critical separatrices
  polhodeArrows: boolean;      // Circulation direction arrows along polhodes & separatrices
  bodySpacecraft: boolean;     // 3D satellite model fixed in the body frame
  principalAxes: boolean;      // Principal axes & labels
  HVector: boolean;            // Angular momentum vector H
  wVector: boolean;            // Angular velocity vector w
  trail: boolean;              // Live trajectory trail (polhode / herpolhode)
  spacecraft: boolean;         // 3D satellite model (inertial frame)
  invariablePlane: boolean;    // Invariable plane (inertial frame)
  inertiaEllipsoid: boolean;   // Poinsot's rolling inertia ellipsoid (inertial frame)
  axoids: boolean;             // Fixed (space) & moving (body) axoid cones (inertial frame)
  precessionVectors: boolean;  // Precession (Ω_p) & eigenrotation (Ω_s) vectors (inertial frame)
  zbTrail: boolean;            // Trajectory traced by +Z_b axis (inertial frame)
}

export interface Viewport3DHandle {
  resetViewAngle: () => void;
  zoomToFit: () => void;
  exportPNG: (filename: string, scale?: number) => void;
  exportPNGAtWidth: (filename: string, targetWidth: number) => void;
  captureHiResCanvas: (scale?: number) => HTMLCanvasElement | null;
  captureCanvasAtWidth: (targetWidth: number) => HTMLCanvasElement | null;
  renderNow: () => void;
  getCanvas: () => HTMLCanvasElement | null;
}

interface Viewport3DProps {
  mode: "body" | "inertial";
  spaceMode: "H" | "w";
  satelliteModel: SatelliteModelType;
  params: SimParams;
  stateRef: React.MutableRefObject<SimState>;
  trailHRef: React.MutableRefObject<Vec3[]>;
  trailWRef: React.MutableRefObject<Vec3[]>;
  trailHerpRef: React.MutableRefObject<Vec3[]>;
  trailZbRef: React.MutableRefObject<Vec3[]>;
  trailEndRef: React.MutableRefObject<number | null>;
  visibility: LayerVisibility;
  momentumOpacity: number;
  energyOpacity: number;
  momentumColor: string;
  energyColor: string;
  polhodeDensity: number;
  trailMaxPoints: number; // Finite count or Infinity for full history
  isDark: boolean;
  simVersion: number;
}

/**
 * Draw text with true typographic subscripts wherever `_<char>` appears
 * (e.g., "+X_b (H_1)" or "+Z_i"), avoiding missing Unicode subscript glyphs.
 */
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

  // Tokenize into { text, isSub }
  const tokens: { str: string; sub: boolean }[] = [];
  for (let i = 0; i < text.length; i++) {
    if (text[i] === "_" && i + 1 < text.length) {
      tokens.push({ str: text[i + 1], sub: true });
      i++;
    } else {
      tokens.push({ str: text[i], sub: false });
    }
  }

  // Measure total width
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
    const y = tok.sub ? centerY + fontSize * 0.24 : centerY;
    ctx.fillText(tok.str, x, y);
    x += ctx.measureText(tok.str).width;
  }
}

function makeTextSprite(
  text: string,
  color: string,
  scaleW = 0.85,
  scaleH = 0.32,
  fontSize = 40,
  depthTest = false,
  overArrow = false,
  overDot = false
): THREE.Sprite {
  const canvas = document.createElement("canvas");
  canvas.width = 280;
  canvas.height = 112;
  const ctx = canvas.getContext("2d")!;
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  const centerY = overArrow || overDot ? canvas.height * 0.62 : canvas.height * 0.5;
  drawFormattedText(ctx, text, canvas.width * 0.5, centerY, fontSize, color);

  if (overDot) {
    // Draw crisp centered time-derivative dot above the symbol (e.g. \dot{\psi}, \dot{\varphi})
    const yDot = centerY - fontSize * 0.60;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(canvas.width * 0.5, yDot, Math.max(4.5, fontSize * 0.115), 0, Math.PI * 2);
    ctx.fill();
  } else if (overArrow) {
    // Draw crisp textbook vector over-arrow centered above the symbol
    const yArr = centerY - fontSize * 0.62;
    const halfLen = fontSize * 0.42;
    const xL = canvas.width * 0.5 - halfLen;
    const xR = canvas.width * 0.5 + halfLen;
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = Math.max(3, fontSize * 0.085);
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(xL, yArr);
    ctx.lineTo(xR - 4, yArr);
    ctx.stroke();

    // Arrowhead
    const headLen = fontSize * 0.24;
    const headHalfH = fontSize * 0.14;
    ctx.beginPath();
    ctx.moveTo(xR + 2, yArr);
    ctx.lineTo(xR - headLen, yArr - headHalfH);
    ctx.lineTo(xR - headLen, yArr + headHalfH);
    ctx.closePath();
    ctx.fill();
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.needsUpdate = true;
  const mat = new THREE.SpriteMaterial({
    map: texture,
    transparent: true,
    depthTest,
    depthWrite: false,
  });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(scaleW, scaleH, 1);
  return sprite;
}

function makeCurveLine(pts: Vec3[], color: number, opacity = 0.85, dashed = false): THREE.Line {
  const geo = new THREE.BufferGeometry().setFromPoints(pts.map((p) => new THREE.Vector3(p[0], p[1], p[2])));
  const mat = dashed
    ? new THREE.LineDashedMaterial({ color, dashSize: 0.14, gapSize: 0.08, transparent: true, opacity })
    : new THREE.LineBasicMaterial({ color, transparent: true, opacity });
  const line = new THREE.Line(geo, mat);
  if (dashed) line.computeLineDistances();
  return line;
}

/** Build a bold, crisp 3D tube along a closed/open curve so the ellipsoid intersection stands out clearly. */
function makeBoldTube(pts: Vec3[], color: number, radius: number, opacity = 0.96): THREE.Mesh | null {
  if (pts.length < 4) return null;
  // Subsample to ~160 points max for smooth fast TubeGeometry
  const stride = Math.max(1, Math.floor(pts.length / 160));
  const vecs: THREE.Vector3[] = [];
  for (let i = 0; i < pts.length; i += stride) {
    vecs.push(new THREE.Vector3(pts[i][0], pts[i][1], pts[i][2]));
  }
  const last = pts[pts.length - 1];
  const lastV = new THREE.Vector3(last[0], last[1], last[2]);
  if (vecs[vecs.length - 1].distanceTo(lastV) > 1e-4) {
    vecs.push(lastV);
  }
  if (vecs.length < 3) return null;

  const curve = new THREE.CatmullRomCurve3(vecs, false);
  const geo = new THREE.TubeGeometry(curve, Math.min(220, vecs.length * 2), radius, 10, false);
  const mat = new THREE.MeshStandardMaterial({
    color,
    emissive: color,
    emissiveIntensity: 0.25,
    roughness: 0.3,
    metalness: 0.1,
    transparent: opacity < 1,
    opacity,
  });
  return new THREE.Mesh(geo, mat);
}

/**
 * Create a smooth Phong-shaded ShaderMaterial for an ellipsoid that splits
 * cleanly into its INTERIOR (inside the other ellipsoid) and EXTERIOR (outside
 * the other ellipsoid) portions using the exact analytic implicit function:
 *   f_other(p) = (x/b1)^2 + (y/b2)^2 + (z/b3)^2
 *
 * Rendering INTERIOR first (depthWrite: false) and EXTERIOR second (depthWrite: true)
 * produces exact per-pixel occlusion at the intersection seam from every camera angle!
 */
function createSplitEllipsoidMaterial(
  colorHex: number,
  part: "interior" | "exterior",
  initialOpacity: number
): THREE.ShaderMaterial {
  const col = new THREE.Color(colorHex);
  return new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: col },
      uOpacity: { value: initialOpacity },
      uSelfSemiAxes: { value: new THREE.Vector3(1, 1, 1) },
      uOtherSemiAxes: { value: new THREE.Vector3(1, 1, 1) },
      uIsExterior: { value: part === "exterior" ? 1.0 : 0.0 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vLocalPos;
      varying vec3 vNormalView;
      varying vec3 vViewDir;

      void main() {
        vLocalPos = position;
        vec4 worldPosition = modelMatrix * vec4(position, 1.0);
        vec4 mvPosition = viewMatrix * worldPosition;
        vNormalView = normalize(normalMatrix * normal);
        vViewDir = normalize(-mvPosition.xyz);
        gl_Position = projectionMatrix * mvPosition;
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
        // Project interpolated triangle position onto the EXACT analytic ellipsoid surface
        // (eliminates triangle chord sag and polka-dot artifacts at grazing intersections!)
        vec3 exactWorldPos = normalize(vLocalPos) * uSelfSemiAxes;
        vec3 q = exactWorldPos / max(uOtherSemiAxes, vec3(1e-4));
        float fOther = dot(q, q);

        // Exact analytic split along the true ellipsoid intersection curve (fOther == 1.0)
        if (uIsExterior > 0.5) {
          if (fOther < 1.0) discard;
        } else {
          if (fOther >= 1.0) discard;
        }

        vec3 N = normalize(gl_FrontFacing ? vNormalView : -vNormalView);
        vec3 V = normalize(vViewDir);
        vec3 L1 = normalize(vec3(0.55, 0.65, 0.85));
        vec3 L2 = normalize(vec3(-0.6, -0.4, -0.35));

        float diff = max(dot(N, L1), 0.0) * 0.68 + max(dot(N, L2), 0.0) * 0.22;
        vec3 H1 = normalize(L1 + V);
        float spec = pow(max(dot(N, H1), 0.0), 42.0) * 0.35;
        float rim = pow(1.0 - max(dot(N, V), 0.0), 2.4) * 0.22;

        vec3 lit = uColor * (0.42 + diff) + vec3(1.0) * (spec + rim);

        // Slightly soften interior shading so exterior vs. buried interior reads unmistakably
        float alpha = uIsExterior > 0.5 ? uOpacity : uOpacity * 0.72;
        if (uIsExterior < 0.5) {
          lit *= 0.82;
        }

        gl_FragColor = vec4(lit, alpha);
      }
    `,
    transparent: true,
    side: THREE.FrontSide,
    depthWrite: part === "exterior",
    depthTest: true,
    polygonOffset: true,
    polygonOffsetFactor: 2,
    polygonOffsetUnits: 2,
  });
}

function disposeGroupChildren(group: THREE.Group) {
  while (group.children.length > 0) {
    const child = group.children[0];
    group.remove(child);
    if ((child as THREE.Mesh).geometry) {
      (child as THREE.Mesh).geometry.dispose();
    }
    const mat = (child as THREE.Mesh).material;
    if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
    else if (mat) mat.dispose();
  }
}

/**
 * Compute exact physical circulation direction (unit tangent vector) at point `pt`
 * from Euler's torque-free rigid-body equations (plus optional internal dissipation `gamma`).
 * Works identically for both H-space (dH/dt) and w-space (dw/dt = I^-1 dH/dt).
 */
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

  // dH/dt = -w x H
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
  if (len < 1e-9) return null;
  return new THREE.Vector3(vx / len, vy / len, vz / len);
}

/**
 * Compute outward unit normal to the momentum sphere (H-space) or momentum ellipsoid (w-space)
 * at point `pt` so flat arrowheads lie flush on the surface.
 */
function computeMomentumSurfaceNormal(pt: Vec3, I: Vec3, spaceMode: "H" | "w"): THREE.Vector3 {
  const nx = spaceMode === "H" ? pt[0] : I[0] * I[0] * pt[0];
  const ny = spaceMode === "H" ? pt[1] : I[1] * I[1] * pt[1];
  const nz = spaceMode === "H" ? pt[2] : I[2] * I[2] * pt[2];
  const len = Math.hypot(nx, ny, nz);
  if (len < 1e-8) return new THREE.Vector3(0, 0, 1);
  return new THREE.Vector3(nx / len, ny / len, nz / len);
}

/**
 * Build a flat, surface-tangent 2D triangle arrowhead drawn flush on the momentum ellipsoid
 * at `pt`, pointing along unit tangent `dir`.
 */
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
  // Orthogonalize normal against tangent for exact flush placement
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

  const tipX = cx + t.x * (length * 0.58);
  const tipY = cy + t.y * (length * 0.58);
  const tipZ = cz + t.z * (length * 0.58);

  const baseX = cx - t.x * (length * 0.42);
  const baseY = cy - t.y * (length * 0.42);
  const baseZ = cz - t.z * (length * 0.42);

  const positions = new Float32Array([
    tipX, tipY, tipZ,
    baseX + b.x * halfWidth, baseY + b.y * halfWidth, baseZ + b.z * halfWidth,
    baseX - b.x * halfWidth, baseY - b.y * halfWidth, baseZ - b.z * halfWidth,
  ]);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  const mesh = new THREE.Mesh(geo, mat);
  // Render at order 0 (same pass as polhode lines) so translucent outer ellipsoids
  // at order 2 blend over them instead of depth-occluding them!
  mesh.renderOrder = 0;
  return mesh;
}

function populateIntersectionGroup(
  interGroup: THREE.Group,
  activeArrowsGroup: THREE.Group | undefined,
  I: Vec3,
  Hvec: Vec3,
  Hmag: number,
  spaceMode: "H" | "w"
) {
  disposeGroupChildren(interGroup);
  if (activeArrowsGroup) disposeGroupChildren(activeArrowsGroup);
  const activeCurves = computeActiveIntersection(I, Hvec);
  const activeList = spaceMode === "H" ? activeCurves.H : activeCurves.w;
  const refScale =
    spaceMode === "H" ? Hmag : Math.max(Hmag / I[0], Hmag / I[1], Hmag / I[2]);
  const tubeRadius =
    spaceMode === "H"
      ? Math.max(0.007, Hmag * 0.0055)
      : Math.max(0.0065, (Hmag / Math.min(...I)) * 0.0055);
  const arrowLen = refScale * 0.056;
  const arrowHalfW = refScale * 0.022;
  const arrowLift = refScale * 0.005;

  if (activeList[0]) {
    const primaryTube = makeBoldTube(activeList[0], 0xec4899, tubeRadius, 1.0);
    if (primaryTube) interGroup.add(primaryTube);
    if (activeArrowsGroup && activeList[0].length >= 8) {
      const idx = Math.floor((activeList[0].length - 1) * 0.375);
      const dir = computeFlowTangent(activeList[0][idx], I, 0, spaceMode);
      if (dir) {
        const mat = new THREE.MeshBasicMaterial({
          color: 0xec4899,
          transparent: true,
          opacity: 0.9,
          side: THREE.DoubleSide,
          depthWrite: true,
        });
        activeArrowsGroup.add(
          makeFlatFlowArrowMesh(activeList[0][idx], dir, I, spaceMode, arrowLen, arrowHalfW, arrowLift, mat)
        );
      }
    }
  }
  if (activeList[1]) {
    const antiTube = makeBoldTube(activeList[1], 0xf59e0b, tubeRadius * 0.72, 0.78);
    if (antiTube) interGroup.add(antiTube);
    if (activeArrowsGroup && activeList[1].length >= 8) {
      const idx = Math.floor((activeList[1].length - 1) * 0.375);
      const dir = computeFlowTangent(activeList[1][idx], I, 0, spaceMode);
      if (dir) {
        const mat = new THREE.MeshBasicMaterial({
          color: 0xf59e0b,
          transparent: true,
          opacity: 0.78,
          side: THREE.DoubleSide,
          depthWrite: true,
        });
        activeArrowsGroup.add(
          makeFlatFlowArrowMesh(activeList[1][idx], dir, I, spaceMode, arrowLen * 0.9, arrowHalfW * 0.9, arrowLift, mat)
        );
      }
    }
  }
}

/**
 * Build a smooth translucent cone/axoid mesh with apex at (0,0,0) and rim along `rimPts`.
 * For axisymmetric bodies this is an exact circular cone; for tri-axial bodies it is the
 * exact general non-circular polhode/herpolhode axoid surface!
 */
function makeAxoidConeMesh(rimPts: Vec3[], color: number, opacity: number): THREE.Mesh | null {
  if (rimPts.length < 3) return null;
  const positions: number[] = [];
  for (let i = 0; i < rimPts.length - 1; i++) {
    const a = rimPts[i];
    const b = rimPts[i + 1];
    positions.push(0, 0, 0, a[0], a[1], a[2], b[0], b[1], b[2]);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.computeVertexNormals();
  const mat = new THREE.MeshPhongMaterial({
    color,
    specular: 0xffffff,
    shininess: 35,
    transparent: true,
    opacity,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  return new THREE.Mesh(geo, mat);
}

interface ThickArrow {
  group: THREE.Group;
  shaft: THREE.Mesh;
  head: THREE.Mesh;
}

/** Build a thick 3D vector arrow (cylinder shaft + cone head) oriented along +Y by default. */
function createThickArrow(colorHex: number): ThickArrow {
  const group = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({
    color: colorHex,
    emissive: colorHex,
    emissiveIntensity: 0.2,
    roughness: 0.3,
    metalness: 0.15,
  });
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 1, 16), mat);
  const head = new THREE.Mesh(new THREE.ConeGeometry(0.075, 0.19, 18), mat);
  group.add(shaft, head);
  return { group, shaft, head };
}

/** Position & orient a ThickArrow from `origin` along unit `dir` with total length `totalLen`. */
function setThickArrow(arrow: ThickArrow, origin: THREE.Vector3, dir: THREE.Vector3, totalLen: number) {
  const headLen = Math.min(0.19, totalLen * 0.42);
  const shaftLen = Math.max(0.02, totalLen - headLen);
  arrow.shaft.scale.set(1, shaftLen, 1);
  arrow.shaft.position.set(0, shaftLen * 0.5, 0);
  arrow.head.scale.set(1, headLen / 0.19, 1);
  arrow.head.position.set(0, shaftLen + headLen * 0.5, 0);

  arrow.group.position.copy(origin);
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());
  arrow.group.quaternion.copy(q);
}

const INITIAL_TRAIL_CAPACITY = 16000;

export const Viewport3D = forwardRef<Viewport3DHandle, Viewport3DProps>(function Viewport3D(
  {
    mode,
    spaceMode,
    satelliteModel,
    params,
    stateRef,
    trailHRef,
    trailWRef,
    trailHerpRef,
    trailZbRef,
    trailEndRef,
    visibility,
    momentumOpacity,
    energyOpacity,
    momentumColor,
    energyColor,
    polhodeDensity,
    trailMaxPoints,
    isDark,
    simVersion,
  },
  ref
) {
  const containerRef = useRef<HTMLDivElement>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);

  const objsRef = useRef<{
    staticGroup: THREE.Group;
    momentumGroup?: THREE.Group;
    momentumMats?: THREE.ShaderMaterial[];
    momentumSemiAxes?: THREE.Vector3;
    energyGroup?: THREE.Group;
    energyMats?: THREE.ShaderMaterial[];
    intersectionGroup?: THREE.Group;
    activeArrowsGroup?: THREE.Group;
    polhodeGroup?: THREE.Group;
    polhodeArrowsGroup?: THREE.Group;
    sepGroup?: THREE.Group;
    sepArrowsGroup?: THREE.Group;
    bodySpacecraftGroup?: THREE.Group;
    axesGroup?: THREE.Group;
    HArrow?: THREE.ArrowHelper;
    wArrow?: THREE.ArrowHelper;
    HLabel?: THREE.Sprite;
    wLabel?: THREE.Sprite;
    tipDot?: THREE.Mesh;
    trailLine?: THREE.Line;
    trailPositions?: Float32Array;
    spacecraftGroup?: THREE.Group;
    invariableGroup?: THREE.Group;
    poinsotEllipsoid?: THREE.Mesh;
    fixedAxoidGroup?: THREE.Group;
    movingAxoidGroup?: THREE.Group;
    omegaPArrow?: ThickArrow;
    omegaSArrow?: ThickArrow;
    omegaPLabel?: THREE.Sprite;
    omegaSLabel?: THREE.Sprite;
    zbTrailLine?: THREE.Line;
    zbTrailPositions?: Float32Array;
  }>({ staticGroup: new THREE.Group() });

  const visRef = useRef(visibility);
  visRef.current = visibility;
  const momOpRef = useRef(momentumOpacity);
  momOpRef.current = momentumOpacity;
  const engOpRef = useRef(energyOpacity);
  engOpRef.current = energyOpacity;
  const momColRef = useRef(momentumColor);
  momColRef.current = momentumColor;
  const engColRef = useRef(energyColor);
  engColRef.current = energyColor;
  const trailMaxRef = useRef(trailMaxPoints);
  trailMaxRef.current = trailMaxPoints;
  const spaceModeRef = useRef(spaceMode);
  spaceModeRef.current = spaceMode;
  const paramsRef = useRef(params);
  paramsRef.current = params;
  const modeRef = useRef(mode);
  modeRef.current = mode;

  // Compute tight, exact camera-plane projection framing for a given view direction `dir`
  // (from target to camera, unit vector) so axes, labels & ellipsoids fit snugly without
  // foreshortening waste or border clipping!
  const computeFraming = (
    cam: THREE.PerspectiveCamera,
    viewDir: THREE.Vector3
  ): { d: number; tz: number } => {
    const st = stateRef.current;
    const I = paramsRef.current.I;
    const vFov = THREE.MathUtils.degToRad(cam.fov);
    const tanV = Math.tan(vFov * 0.5);
    const tanH = tanV * Math.max(0.4, cam.aspect);
    const showAxes = visRef.current.principalAxes;

    // Camera orthonormal basis (right, up) for the current viewing direction
    const forward = viewDir.clone().normalize().negate(); // camera -> target
    const worldUp = new THREE.Vector3(0, 0, 1);
    const right = new THREE.Vector3().crossVectors(forward, worldUp);
    if (right.lengthSq() < 1e-6) right.set(1, 0, 0);
    else right.normalize();
    const camUp = new THREE.Vector3().crossVectors(right, forward).normalize();

    // Collect 3D points (x, y, z, padX, padY) to enforce exact perspective projection bounds!
    const samples: { x: number; y: number; z: number; px: number; py: number }[] = [];
    const addPt = (x: number, y: number, z: number, px = 0, py = 0) => {
      samples.push({ x, y, z, px, py });
    };

    if (modeRef.current === "inertial") {
      const twoT = Math.max(1e-4, 2 * st.T);
      const wScale = 1.15;
      const poinsotR = visRef.current.inertiaEllipsoid
        ? Math.sqrt(twoT / Math.min(I[0], I[1], I[2])) * wScale
        : 0;
      const zInv = st.Hmag > 1e-6 ? ((2 * st.T) / st.Hmag) * wScale : 1.0;

      const rBody = Math.max(1.3, poinsotR);
      // Sample sphere/ellipsoid poles + invariable plane rim
      addPt(0, 0, rBody, rBody * 0.5, 0);
      addPt(0, 0, -rBody, rBody * 0.5, 0);
      addPt(rBody, 0, 0);
      addPt(-rBody, 0, 0);
      addPt(0, rBody, 0);
      addPt(0, -rBody, 0);
      for (let k = 0; k < 8; k++) {
        const th = (k / 8) * Math.PI * 2;
        addPt(1.58 * Math.cos(th), 1.58 * Math.sin(th), zInv, 0.05, 0.05);
      }

      if (showAxes) {
        const L = 1.9;
        addPt(-L, 0, 0);
        addPt(0, -L, 0);
        addPt(0, 0, -L);
        addPt(L + 0.2, 0, 0, 0.22, 0.11);
        addPt(0, L + 0.2, 0, 0.22, 0.11);
        addPt(0, 0, L + 0.2, 0.22, 0.12);
      }
      if (visRef.current.precessionVectors) {
        // Include offset \dot{\psi} arrow above +Z_i label
        addPt(0, 0, 2.95, 0.35, 0.18);
      }
    } else {
      const Hmag = Math.max(0.5, st.Hmag);
      const twoT = Math.max(1e-4, 2 * st.T);
      const maxExtent =
        spaceModeRef.current === "H"
          ? Hmag * 1.38
          : Math.max(Hmag / I[0], Hmag / I[1], Hmag / I[2]) * 1.32;
      const lblScale = Math.max(0.55, Math.min(2.4, maxExtent / 2.75));

      const addEllipsoidSamples = (a: number, b: number, c: number) => {
        for (const [ux, uy, uz] of [
          [1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1],
          [0.707, 0.707, 0], [-0.707, 0.707, 0], [0.707, -0.707, 0], [-0.707, -0.707, 0],
          [0.707, 0, 0.707], [-0.707, 0, 0.707], [0, 0.707, 0.707], [0, -0.707, 0.707],
          [0.707, 0, -0.707], [-0.707, 0, -0.707], [0, 0.707, -0.707], [0, -0.707, -0.707],
        ]) {
          addPt(a * ux, b * uy, c * uz);
        }
      };

      if (spaceModeRef.current === "H") {
        addEllipsoidSamples(Hmag, Hmag, Hmag);
        if (engOpRef.current > 0.005) {
          addEllipsoidSamples(Math.sqrt(twoT * I[0]), Math.sqrt(twoT * I[1]), Math.sqrt(twoT * I[2]));
        }
      } else {
        addEllipsoidSamples(Hmag / I[0], Hmag / I[1], Hmag / I[2]);
        if (engOpRef.current > 0.005) {
          addEllipsoidSamples(Math.sqrt(twoT / I[0]), Math.sqrt(twoT / I[1]), Math.sqrt(twoT / I[2]));
        }
      }

      if (showAxes) {
        const tip = maxExtent * 1.12;
        const padX = 0.30 * lblScale;
        const padY = 0.12 * lblScale;
        addPt(-maxExtent, 0, 0);
        addPt(0, -maxExtent, 0);
        addPt(0, 0, -maxExtent);
        addPt(tip, 0, 0, padX, padY);
        addPt(0, tip, 0, padX, padY);
        addPt(0, 0, tip, padX, padY);
      }
    }

    // Estimate vertical center tz so bottom/sides fit snugly and top leaves clean air
    let minY = Infinity;
    let maxY = -Infinity;
    for (const p of samples) {
      const sy = p.x * camUp.x + p.y * camUp.y + p.z * camUp.z;
      minY = Math.min(minY, sy - p.py);
      maxY = Math.max(maxY, sy + p.py);
    }
    const topLim = modeRef.current === "inertial" ? 0.82 : 0.88;
    const botLim = 0.96;
    const syCenter = minY + (botLim / (botLim + topLim)) * (maxY - minY);
    const tz = Math.abs(camUp.z) > 0.2 ? syCenter / camUp.z : 0;

    // Exact perspective distance check for every sample point (including +depth toward camera!)
    const uView = viewDir.clone().normalize();
    let dReq = 1.5;
    for (const p of samples) {
      const rx = p.x;
      const ry = p.y;
      const rz = p.z - tz;
      const sx = Math.abs(rx * right.x + ry * right.y + rz * right.z) + p.px;
      const sy = rx * camUp.x + ry * camUp.y + rz * camUp.z;
      const depth = rx * uView.x + ry * uView.y + rz * uView.z; // >0 means closer to camera

      const dX = depth + sx / (tanH * 0.97);
      const dTop = sy + p.py > 0 ? depth + (sy + p.py) / (tanV * topLim) : 0;
      const dBot = p.py - sy > 0 ? depth + (p.py - sy) / (tanV * botLim) : 0;
      dReq = Math.max(dReq, dX, dTop, dBot);
    }

    return { d: dReq, tz };
  };

  useImperativeHandle(ref, () => ({
    resetViewAngle: () => {
      const cam = cameraRef.current;
      const ctrl = controlsRef.current;
      if (!cam || !ctrl) return;
      // Classic textbook isometric view: azimuth 42°, elevation 28° (all X, Y, Z axes cleanly visible)
      const azim = THREE.MathUtils.degToRad(42);
      const elev = THREE.MathUtils.degToRad(28);
      const dir = new THREE.Vector3(
        Math.cos(elev) * Math.cos(azim),
        Math.cos(elev) * Math.sin(azim),
        Math.sin(elev)
      );
      const { d, tz } = computeFraming(cam, dir);
      ctrl.target.set(0, 0, tz);
      cam.position.set(dir.x * d, dir.y * d, tz + dir.z * d);
      ctrl.update();
    },
    zoomToFit: () => {
      const cam = cameraRef.current;
      const ctrl = controlsRef.current;
      if (!cam || !ctrl) return;
      // Preserve current camera viewing direction, fit tightly to projected axes, labels & ellipsoids
      const dir = cam.position.clone().sub(ctrl.target);
      if (dir.lengthSq() < 1e-6) dir.set(1, 0.9, 0.6);
      dir.normalize();
      const { d, tz } = computeFraming(cam, dir);
      ctrl.target.set(0, 0, tz);
      cam.position.set(dir.x * d, dir.y * d, tz + dir.z * d);
      ctrl.update();
    },
    captureHiResCanvas: (scale = 1) => {
      const renderer = rendererRef.current;
      const scene = sceneRef.current;
      const camera = cameraRef.current;
      const container = containerRef.current;
      if (!renderer || !scene || !camera || !container) return null;

      const prevPR = renderer.getPixelRatio();
      const targetPR = Math.min(4.5, Math.max(1, scale * Math.min(window.devicePixelRatio || 1, 2)));
      renderer.setPixelRatio(targetPR);
      renderer.setSize(container.clientWidth, container.clientHeight, false);
      renderer.render(scene, camera);

      // Copy rendered WebGL buffer to a standalone 2D canvas before restoring DPR
      const snap = document.createElement("canvas");
      snap.width = renderer.domElement.width;
      snap.height = renderer.domElement.height;
      const ctx = snap.getContext("2d")!;
      ctx.drawImage(renderer.domElement, 0, 0);

      renderer.setPixelRatio(prevPR);
      renderer.setSize(container.clientWidth, container.clientHeight, false);
      renderer.render(scene, camera);
      return snap;
    },
    exportPNG: (filename: string, scale = 1) => {
      const renderer = rendererRef.current;
      const scene = sceneRef.current;
      const camera = cameraRef.current;
      const container = containerRef.current;
      if (!renderer || !scene || !camera || !container) return;

      const prevPR = renderer.getPixelRatio();
      const targetPR = Math.min(4.5, Math.max(1, scale * Math.min(window.devicePixelRatio || 1, 2)));
      renderer.setPixelRatio(targetPR);
      renderer.setSize(container.clientWidth, container.clientHeight, false);
      renderer.render(scene, camera);

      const url = renderer.domElement.toDataURL("image/png");
      renderer.setPixelRatio(prevPR);
      renderer.setSize(container.clientWidth, container.clientHeight, false);
      renderer.render(scene, camera);

      const a = document.createElement("a");
      a.href = url;
      a.download = filename;
      a.click();
    },
    captureCanvasAtWidth: (targetWidth: number) => {
      const renderer = rendererRef.current;
      const scene = sceneRef.current;
      const camera = cameraRef.current;
      const container = containerRef.current;
      if (!renderer || !scene || !camera || !container) return null;

      const cssW = Math.max(1, container.clientWidth);
      const cssH = Math.max(1, container.clientHeight);
      const targetHeight = Math.max(1, Math.round(targetWidth * (cssH / cssW)));
      const prevPR = renderer.getPixelRatio();

      renderer.setPixelRatio(1);
      renderer.setSize(targetWidth, targetHeight, false);
      renderer.render(scene, camera);

      const snap = document.createElement("canvas");
      snap.width = renderer.domElement.width;
      snap.height = renderer.domElement.height;
      const ctx = snap.getContext("2d")!;
      ctx.drawImage(renderer.domElement, 0, 0);

      renderer.setPixelRatio(prevPR);
      renderer.setSize(cssW, cssH, false);
      renderer.render(scene, camera);
      return snap;
    },
    exportPNGAtWidth: (filename: string, targetWidth: number) => {
      const renderer = rendererRef.current;
      const scene = sceneRef.current;
      const camera = cameraRef.current;
      const container = containerRef.current;
      if (!renderer || !scene || !camera || !container) return;

      const cssW = Math.max(1, container.clientWidth);
      const cssH = Math.max(1, container.clientHeight);
      const targetHeight = Math.max(1, Math.round(targetWidth * (cssH / cssW)));
      const prevPR = renderer.getPixelRatio();

      // Render off-display at exact pixel dimensions (updateStyle=false prevents any visual flicker)
      renderer.setPixelRatio(1);
      renderer.setSize(targetWidth, targetHeight, false);
      renderer.render(scene, camera);

      const url = renderer.domElement.toDataURL("image/png");
      renderer.setPixelRatio(prevPR);
      renderer.setSize(cssW, cssH, false);
      renderer.render(scene, camera);

      const a = document.createElement("a");
      a.href = url;
      a.download = filename;
      a.click();
    },
    renderNow: () => {
      const renderer = rendererRef.current;
      const scene = sceneRef.current;
      const camera = cameraRef.current;
      if (renderer && scene && camera) {
        renderer.render(scene, camera);
      }
    },
    getCanvas: () => rendererRef.current?.domElement ?? null,
  }));

  // 1. Initialize Three.js Scene, Renderer, Camera, OrbitControls
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const scene = new THREE.Scene();
    sceneRef.current = scene;

    const camera = new THREE.PerspectiveCamera(42, container.clientWidth / Math.max(1, container.clientHeight), 0.05, 100);
    camera.up.set(0, 0, 1); // Aerospace Z-up convention
    cameraRef.current = camera;

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      preserveDrawingBuffer: true,
      alpha: false,
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(container.clientWidth, container.clientHeight);
    container.appendChild(renderer.domElement);
    rendererRef.current = renderer;

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.minDistance = 1.2;
    controls.maxDistance = 25;
    controlsRef.current = controls;

    // Start fitted at the crisp 42° / 28° default isometric view angle
    const azim0 = THREE.MathUtils.degToRad(42);
    const elev0 = THREE.MathUtils.degToRad(28);
    const dir0 = new THREE.Vector3(
      Math.cos(elev0) * Math.cos(azim0),
      Math.cos(elev0) * Math.sin(azim0),
      Math.sin(elev0)
    );
    const { d: d0, tz: tz0 } = computeFraming(camera, dir0);
    controls.target.set(0, 0, tz0);
    camera.position.set(dir0.x * d0, dir0.y * d0, tz0 + dir0.z * d0);
    controls.update();

    scene.add(new THREE.AmbientLight(0xffffff, 0.72));
    const dir1 = new THREE.DirectionalLight(0xffffff, 0.9);
    dir1.position.set(5, 6, 8);
    scene.add(dir1);
    const dir2 = new THREE.DirectionalLight(0x93c5fd, 0.4);
    dir2.position.set(-5, -4, -3);
    scene.add(dir2);

    const staticGroup = new THREE.Group();
    scene.add(staticGroup);
    objsRef.current.staticGroup = staticGroup;

    const HArrow = new THREE.ArrowHelper(new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, 0, 0), 1, 0x0f172a, 0.18, 0.11);
    const wArrow = new THREE.ArrowHelper(new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 0, 0), 1, 0xd97706, 0.18, 0.11);
    scene.add(HArrow);
    scene.add(wArrow);
    objsRef.current.HArrow = HArrow;
    objsRef.current.wArrow = wArrow;

    const HLabel = makeTextSprite("H", "#0f172a", 0.56, 0.25, 46, true, true);
    const wLabel = makeTextSprite("ω", "#d97706", 0.56, 0.25, 46, true, true);
    HLabel.renderOrder = 6;
    wLabel.renderOrder = 6;
    scene.add(HLabel);
    scene.add(wLabel);
    objsRef.current.HLabel = HLabel;
    objsRef.current.wLabel = wLabel;

    const tipDot = new THREE.Mesh(
      new THREE.SphereGeometry(0.032, 20, 20),
      new THREE.MeshStandardMaterial({ color: 0xec4899, emissive: 0xec4899, emissiveIntensity: 0.35, roughness: 0.25 })
    );
    scene.add(tipDot);
    objsRef.current.tipDot = tipDot;

    const trailPositions = new Float32Array(INITIAL_TRAIL_CAPACITY * 3);
    const trailGeo = new THREE.BufferGeometry();
    trailGeo.setAttribute("position", new THREE.BufferAttribute(trailPositions, 3));
    trailGeo.setDrawRange(0, 0);
    const trailLine = new THREE.Line(
      trailGeo,
      new THREE.LineBasicMaterial({ color: mode === "inertial" ? 0xd97706 : 0xec4899 })
    );
    trailLine.frustumCulled = false;
    scene.add(trailLine);
    objsRef.current.trailLine = trailLine;
    objsRef.current.trailPositions = trailPositions;

    if (mode === "inertial") {
      // Thick 3D Precession (\dot{\psi} along +Z_i) & Eigenrotation (\dot{\varphi} along ±Z_b) vectors
      const omegaPArrow = createThickArrow(0x0284c7);
      const omegaSArrow = createThickArrow(0x059669);
      omegaPArrow.group.visible = false;
      omegaSArrow.group.visible = false;
      scene.add(omegaPArrow.group, omegaSArrow.group);
      objsRef.current.omegaPArrow = omegaPArrow;
      objsRef.current.omegaSArrow = omegaSArrow;

      const omegaPLabel = makeTextSprite("ψ", "#0284c7", 0.56, 0.25, 48, false, false, true);
      const omegaSLabel = makeTextSprite("φ", "#059669", 0.56, 0.25, 48, false, false, true);
      omegaPLabel.visible = false;
      omegaSLabel.visible = false;
      omegaPLabel.renderOrder = 6;
      omegaSLabel.renderOrder = 6;
      scene.add(omegaPLabel, omegaSLabel);
      objsRef.current.omegaPLabel = omegaPLabel;
      objsRef.current.omegaSLabel = omegaSLabel;

      // Trajectory traced by +Z_b axis tip
      const zbTrailPositions = new Float32Array(INITIAL_TRAIL_CAPACITY * 3);
      const zbGeo = new THREE.BufferGeometry();
      zbGeo.setAttribute("position", new THREE.BufferAttribute(zbTrailPositions, 3));
      zbGeo.setDrawRange(0, 0);
      const zbTrailLine = new THREE.Line(
        zbGeo,
        new THREE.LineBasicMaterial({ color: 0x059669 })
      );
      zbTrailLine.frustumCulled = false;
      zbTrailLine.visible = false;
      scene.add(zbTrailLine);
      objsRef.current.zbTrailLine = zbTrailLine;
      objsRef.current.zbTrailPositions = zbTrailPositions;
    }

    const ro = new ResizeObserver(() => {
      if (!container) return;
      const w = container.clientWidth;
      const h = Math.max(1, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    ro.observe(container);

    let rafId = 0;
    let lastInterUpdateT = -1;
    let lastInterUpdateMs = 0;
    const animate = () => {
      rafId = requestAnimationFrame(animate);
      controls.update();

      const st = stateRef.current;
      const vis = visRef.current;
      const spMode = spaceModeRef.current;
      const curMode = modeRef.current;
      const objs = objsRef.current;

      // Update visibility & live opacity + cross-ellipsoid occlusion uniforms
      const showMom = momOpRef.current > 0.005;
      const showEng = engOpRef.current > 0.005;

      if (objs.momentumGroup && objs.momentumMats) {
        objs.momentumGroup.visible = showMom;
        for (const m of objs.momentumMats) {
          m.uniforms.uOpacity.value = momOpRef.current;
          m.uniforms.uColor.value.set(momColRef.current);
        }
      }
      if (objs.energyGroup && objs.energyMats) {
        objs.energyGroup.visible = showEng;
        for (const m of objs.energyMats) {
          m.uniforms.uOpacity.value = engOpRef.current;
          m.uniforms.uColor.value.set(engColRef.current);
        }
      }
      if (objs.intersectionGroup) objs.intersectionGroup.visible = vis.activeIntersection;
      if (objs.activeArrowsGroup) objs.activeArrowsGroup.visible = vis.polhodeArrows && vis.activeIntersection;
      if (objs.polhodeGroup) objs.polhodeGroup.visible = vis.polhodeFamily;
      if (objs.polhodeArrowsGroup) objs.polhodeArrowsGroup.visible = vis.polhodeArrows && vis.polhodeFamily;
      if (objs.sepGroup) objs.sepGroup.visible = vis.separatrices;
      if (objs.sepArrowsGroup) objs.sepArrowsGroup.visible = vis.polhodeArrows && vis.separatrices;
      if (objs.bodySpacecraftGroup) objs.bodySpacecraftGroup.visible = vis.bodySpacecraft;
      if (objs.axesGroup) objs.axesGroup.visible = vis.principalAxes;
      if (objs.spacecraftGroup) objs.spacecraftGroup.visible = vis.spacecraft;
      if (objs.invariableGroup) objs.invariableGroup.visible = vis.invariablePlane;

      if (curMode === "body") {
        // Compute current Energy Ellipsoid semi-axes (updates live if dissipation gamma > 0!)
        const twoT = Math.max(1e-5, 2 * st.T);
        const I = paramsRef.current.I;
        const engSemi =
          spMode === "H"
            ? new THREE.Vector3(Math.sqrt(twoT * I[0]), Math.sqrt(twoT * I[1]), Math.sqrt(twoT * I[2]))
            : new THREE.Vector3(Math.sqrt(twoT / I[0]), Math.sqrt(twoT / I[1]), Math.sqrt(twoT / I[2]));

        if (objs.energyGroup) {
          objs.energyGroup.scale.copy(engSemi);
        }

        // Feed each ellipsoid both its OWN semi-axes and the OTHER's semi-axes
        const hiddenSemi = new THREE.Vector3(1e-4, 1e-4, 1e-4);
        if (objs.momentumMats && objs.momentumSemiAxes) {
          const otherForMom = showEng ? engSemi : hiddenSemi;
          for (const m of objs.momentumMats) {
            m.uniforms.uSelfSemiAxes.value.copy(objs.momentumSemiAxes);
            m.uniforms.uOtherSemiAxes.value.copy(otherForMom);
          }
        }
        if (objs.energyMats && objs.momentumSemiAxes) {
          const otherForEng = showMom ? objs.momentumSemiAxes : hiddenSemi;
          for (const m of objs.energyMats) {
            m.uniforms.uSelfSemiAxes.value.copy(engSemi);
            m.uniforms.uOtherSemiAxes.value.copy(otherForEng);
          }
        }

        // Live-update instantaneous ellipsoid intersection when dissipation gamma > 0
        if (objs.intersectionGroup && vis.activeIntersection && paramsRef.current.gamma > 1e-6) {
          const nowMs = performance.now();
          if (Math.abs(st.T - lastInterUpdateT) > 1e-4 && nowMs - lastInterUpdateMs > 75) {
            lastInterUpdateT = st.T;
            lastInterUpdateMs = nowMs;
            populateIntersectionGroup(
              objs.intersectionGroup,
              objs.activeArrowsGroup,
              I,
              st.H,
              st.Hmag,
              spMode
            );
          }
        }

        // Helper: check if a 3D point lies strictly inside either visible ellipsoid
        const isInsideAnyEllipsoid = (px: number, py: number, pz: number) => {
          if (showMom && objs.momentumSemiAxes) {
            const s = objs.momentumSemiAxes;
            const fm = (px / s.x) ** 2 + (py / s.y) ** 2 + (pz / s.z) ** 2;
            if (fm < 0.995) return true;
          }
          if (showEng) {
            const fe = (px / engSemi.x) ** 2 + (py / engSemi.y) ** 2 + (pz / engSemi.z) ** 2;
            if (fe < 0.995) return true;
          }
          return false;
        };

        const Hlen = vecNorm(st.H);
        const wlen = vecNorm(st.w);
        const labelScale = Math.max(0.55, Math.min(2.4, Math.max(Hlen, wlen, 1.2) / 2.0));
        if (objs.HLabel) {
          objs.HLabel.scale.set(0.56 * labelScale, 0.25 * labelScale, 1);
        }
        if (objs.wLabel) {
          objs.wLabel.scale.set(0.56 * labelScale, 0.25 * labelScale, 1);
        }

        const showH = vis.HVector && Hlen > 1e-6;
        if (objs.HArrow) {
          objs.HArrow.visible = showH;
          if (showH) {
            const scaleH = spMode === "H" ? Hlen : Math.min(Hlen, 2.2);
            const dx = st.H[0] / Hlen;
            const dy = st.H[1] / Hlen;
            const dz = st.H[2] / Hlen;
            objs.HArrow.setDirection(new THREE.Vector3(dx, dy, dz));
            objs.HArrow.setLength(scaleH, Math.min(0.22 * labelScale, scaleH * 0.16), Math.min(0.12 * labelScale, scaleH * 0.09));
            if (objs.HLabel) {
              objs.HLabel.visible = true;
              const off = scaleH + 0.22 * labelScale;
              const lx = dx * off;
              const ly = dy * off;
              const lz = dz * off;
              objs.HLabel.position.set(lx, ly, lz);
              // Render before exterior shell (order 1) if buried inside an ellipsoid so opacity naturally occludes it!
              objs.HLabel.renderOrder = isInsideAnyEllipsoid(lx, ly, lz) ? 1 : 6;
            }
          } else if (objs.HLabel) {
            objs.HLabel.visible = false;
          }
        }

        const showW = vis.wVector && wlen > 1e-6;
        if (objs.wArrow) {
          objs.wArrow.visible = showW;
          if (showW) {
            const dx = st.w[0] / wlen;
            const dy = st.w[1] / wlen;
            const dz = st.w[2] / wlen;
            objs.wArrow.setDirection(new THREE.Vector3(dx, dy, dz));
            objs.wArrow.setLength(wlen, Math.min(0.22 * labelScale, wlen * 0.16), Math.min(0.12 * labelScale, wlen * 0.09));
            if (objs.wLabel) {
              objs.wLabel.visible = true;
              const off = wlen + 0.22 * labelScale;
              const lx = dx * off;
              const ly = dy * off;
              const lz = dz * off + 0.1 * labelScale;
              objs.wLabel.position.set(lx, ly, lz);
              // Render before exterior shell (order 1) if buried inside an ellipsoid so 100% opacity hides it completely!
              objs.wLabel.renderOrder = isInsideAnyEllipsoid(lx, ly, lz) ? 1 : 6;
            }
          } else if (objs.wLabel) {
            objs.wLabel.visible = false;
          }
        }

        const activeTip = spMode === "H" ? st.H : st.w;
        if (objs.tipDot) {
          objs.tipDot.visible = vis.HVector || vis.wVector || vis.trail || vis.activeIntersection;
          objs.tipDot.position.set(activeTip[0], activeTip[1], activeTip[2]);
        }

        const pts = spMode === "H" ? trailHRef.current : trailWRef.current;
        if (objs.trailLine && objs.trailPositions) {
          objs.trailLine.visible = vis.trail;
          const endLen = trailEndRef.current !== null ? Math.min(pts.length, trailEndRef.current) : pts.length;
          const limit = trailMaxRef.current;
          const count = Number.isFinite(limit) ? Math.min(endLen, limit) : endLen;
          if (count > objs.trailPositions.length / 3) {
            const newCap = Math.max(count, (objs.trailPositions.length / 3) * 2);
            objs.trailPositions = new Float32Array(newCap * 3);
            objs.trailLine.geometry.setAttribute("position", new THREE.BufferAttribute(objs.trailPositions, 3));
          }
          const offset = endLen - count;
          for (let i = 0; i < count; i++) {
            const p = pts[offset + i];
            objs.trailPositions[i * 3] = p[0];
            objs.trailPositions[i * 3 + 1] = p[1];
            objs.trailPositions[i * 3 + 2] = p[2];
          }
          const attr = objs.trailLine.geometry.getAttribute("position") as THREE.BufferAttribute;
          attr.needsUpdate = true;
          objs.trailLine.geometry.setDrawRange(0, count);
        }
      } else {
        // INERTIAL FRAME
        if (objs.spacecraftGroup) {
          objs.spacecraftGroup.quaternion.set(st.q[1], st.q[2], st.q[3], st.q[0]);
        }

        // Fixed (space) & Moving (body) axoid cones
        if (objs.fixedAxoidGroup) {
          objs.fixedAxoidGroup.visible = vis.axoids;
        }
        if (objs.movingAxoidGroup) {
          objs.movingAxoidGroup.visible = vis.axoids;
          if (vis.axoids) {
            objs.movingAxoidGroup.quaternion.set(st.q[1], st.q[2], st.q[3], st.q[0]);
          }
        }

        // Poinsot's rolling inertia ellipsoid: semi-axes = wScale * sqrt(2T / I_k),
        // rotated by st.q so it rolls strictly tangent to the Invariable Plane at wScale * w_i(t)!
        const wScale = 1.15;
        if (objs.poinsotEllipsoid) {
          objs.poinsotEllipsoid.visible = vis.inertiaEllipsoid;
          if (vis.inertiaEllipsoid) {
            const twoT = Math.max(1e-5, 2 * st.T);
            const I = paramsRef.current.I;
            objs.poinsotEllipsoid.scale.set(
              wScale * Math.sqrt(twoT / I[0]),
              wScale * Math.sqrt(twoT / I[1]),
              wScale * Math.sqrt(twoT / I[2])
            );
            objs.poinsotEllipsoid.quaternion.set(st.q[1], st.q[2], st.q[3], st.q[0]);
          }
        }

        const Hi = rotateVecByQuat(st.q, st.H);
        const HiLen = vecNorm(Hi);
        const showHi = vis.HVector && HiLen > 1e-6;
        if (objs.HArrow) {
          objs.HArrow.visible = showHi;
          if (showHi) {
            const visLen = 1.65;
            const dx = Hi[0] / HiLen;
            const dy = Hi[1] / HiLen;
            const dz = Hi[2] / HiLen;
            objs.HArrow.setDirection(new THREE.Vector3(dx, dy, dz));
            objs.HArrow.setLength(visLen, 0.2, 0.11);
            if (objs.HLabel) {
              objs.HLabel.visible = true;
              objs.HLabel.position.set(dx * visLen + 0.18, dy * visLen + 0.12, dz * visLen + 0.04);
            }
          } else if (objs.HLabel) {
            objs.HLabel.visible = false;
          }
        }

        const wi = rotateVecByQuat(st.q, st.w);
        const wiLen = vecNorm(wi);
        const showWi = vis.wVector && wiLen > 1e-6;
        if (objs.wArrow) {
          objs.wArrow.visible = showWi;
          if (showWi) {
            const dx = wi[0] / wiLen;
            const dy = wi[1] / wiLen;
            const dz = wi[2] / wiLen;
            const len = wiLen * wScale;
            objs.wArrow.setDirection(new THREE.Vector3(dx, dy, dz));
            objs.wArrow.setLength(len, 0.18, 0.1);
            if (objs.wLabel) {
              objs.wLabel.visible = true;
              const off = len + 0.2;
              objs.wLabel.position.set(dx * off, dy * off, dz * off + 0.08);
            }
          } else if (objs.wLabel) {
            objs.wLabel.visible = false;
          }
        }
        if (objs.tipDot) {
          objs.tipDot.visible = vis.wVector || vis.trail;
          objs.tipDot.position.set(wi[0] * wScale, wi[1] * wScale, wi[2] * wScale);
        }

        if (objs.invariableGroup && st.Hmag > 1e-6) {
          const zInv = ((2 * st.T) / st.Hmag) * wScale;
          objs.invariableGroup.position.set(0, 0, zInv);
        }

        // Precession (\dot{\psi} past H tip along +Z_i) & Eigenrotation (\dot{\varphi} past +Z_b end):
        // Placed cleanly past the vector/axis tips with a small gap and thick 3D shafts!
        if (objs.omegaPArrow && objs.omegaSArrow && objs.omegaPLabel && objs.omegaSLabel) {
          if (vis.precessionVectors && wiLen > 1e-6) {
            const zbI = rotateVecByQuat(st.q, [0, 0, 1]);
            const cosTh = Math.max(-1, Math.min(1, zbI[2]));
            const sin2 = 1 - cosTh * cosTh;
            const wDotZi = wi[2];
            const wDotZb = st.w[2]; // r

            let psiDot = 0;
            let phiDot = 0;
            if (sin2 > 1e-4) {
              psiDot = (wDotZi - wDotZb * cosTh) / sin2;
              phiDot = (wDotZb - wDotZi * cosTh) / sin2;
            } else {
              psiDot = 0;
              phiDot = wDotZb;
            }

            // Compact, visually clear vector lengths (proportional to rate, capped neatly)
            const lenP = Math.min(0.75, Math.max(0.32, Math.abs(psiDot) * 0.28));
            const lenS = Math.min(0.75, Math.max(0.32, Math.abs(phiDot) * 0.28));

            // 1. \dot{\psi} placed along +Z_i cleanly ABOVE the +Z_i axis label (at z=2.1 -> start at 2.32)
            if (Math.abs(psiDot) > 0.03) {
              const sP = psiDot >= 0 ? 1 : -1;
              const zStart = 2.32;
              const originP = new THREE.Vector3(0, 0, sP > 0 ? zStart : zStart + lenP);
              const dirP = new THREE.Vector3(0, 0, sP);
              objs.omegaPArrow.group.visible = true;
              setThickArrow(objs.omegaPArrow, originP, dirP, lenP);
              objs.omegaPLabel.visible = true;
              objs.omegaPLabel.position.set(0, 0, zStart + lenP + 0.18);
            } else {
              objs.omegaPArrow.group.visible = false;
              objs.omegaPLabel.visible = false;
            }

            // 2. \dot{\varphi} placed along +Z_b cleanly past the Z_b axis tip & label (start at 1.68)
            if (Math.abs(phiDot) > 0.03) {
              const sS = phiDot >= 0 ? 1 : -1;
              const dStart = 1.68;
              const zbVec = new THREE.Vector3(zbI[0], zbI[1], zbI[2]).normalize();
              const originS = zbVec.clone().multiplyScalar(sS > 0 ? dStart : dStart + lenS);
              const dirS = zbVec.clone().multiplyScalar(sS);
              objs.omegaSArrow.group.visible = true;
              setThickArrow(objs.omegaSArrow, originS, dirS, lenS);
              objs.omegaSLabel.visible = true;
              const tipLbl = zbVec.clone().multiplyScalar(dStart + lenS + 0.20);
              objs.omegaSLabel.position.copy(tipLbl);
            } else {
              objs.omegaSArrow.group.visible = false;
              objs.omegaSLabel.visible = false;
            }
          } else {
            objs.omegaPArrow.group.visible = false;
            objs.omegaSArrow.group.visible = false;
            objs.omegaPLabel.visible = false;
            objs.omegaSLabel.visible = false;
          }
        }

        // Trajectory traced by +Z_b axis tip
        const zbPts = trailZbRef.current;
        if (objs.zbTrailLine && objs.zbTrailPositions) {
          objs.zbTrailLine.visible = vis.zbTrail;
          if (vis.zbTrail) {
            const endLen = trailEndRef.current !== null ? Math.min(zbPts.length, trailEndRef.current) : zbPts.length;
            const limit = trailMaxRef.current;
            const count = Number.isFinite(limit) ? Math.min(endLen, limit) : endLen;
            if (count > objs.zbTrailPositions.length / 3) {
              const newCap = Math.max(count, (objs.zbTrailPositions.length / 3) * 2);
              objs.zbTrailPositions = new Float32Array(newCap * 3);
              objs.zbTrailLine.geometry.setAttribute("position", new THREE.BufferAttribute(objs.zbTrailPositions, 3));
            }
            const offset = endLen - count;
            for (let i = 0; i < count; i++) {
              const p = zbPts[offset + i];
              objs.zbTrailPositions[i * 3] = p[0];
              objs.zbTrailPositions[i * 3 + 1] = p[1];
              objs.zbTrailPositions[i * 3 + 2] = p[2];
            }
            const attr = objs.zbTrailLine.geometry.getAttribute("position") as THREE.BufferAttribute;
            attr.needsUpdate = true;
            objs.zbTrailLine.geometry.setDrawRange(0, count);
          }
        }

        const pts = trailHerpRef.current;
        if (objs.trailLine && objs.trailPositions) {
          objs.trailLine.visible = vis.trail;
          const endLen = trailEndRef.current !== null ? Math.min(pts.length, trailEndRef.current) : pts.length;
          const limit = trailMaxRef.current;
          const count = Number.isFinite(limit) ? Math.min(endLen, limit) : endLen;
          if (count > objs.trailPositions.length / 3) {
            const newCap = Math.max(count, (objs.trailPositions.length / 3) * 2);
            objs.trailPositions = new Float32Array(newCap * 3);
            objs.trailLine.geometry.setAttribute("position", new THREE.BufferAttribute(objs.trailPositions, 3));
          }
          const offset = endLen - count;
          for (let i = 0; i < count; i++) {
            const p = pts[offset + i];
            objs.trailPositions[i * 3] = p[0] * wScale;
            objs.trailPositions[i * 3 + 1] = p[1] * wScale;
            objs.trailPositions[i * 3 + 2] = p[2] * wScale;
          }
          const attr = objs.trailLine.geometry.getAttribute("position") as THREE.BufferAttribute;
          attr.needsUpdate = true;
          objs.trailLine.geometry.setDrawRange(0, count);
        }
      }

      renderer.render(scene, camera);
    };
    animate();

    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
      controls.dispose();
      renderer.dispose();
      if (renderer.domElement.parentElement === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [mode]);

  // 2. Sync Scene Background, Arrow Color & H-Label Color with Theme
  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene) return;
    scene.background = new THREE.Color(isDark ? 0x0f172a : 0xffffff);
    if (objsRef.current.HArrow) {
      objsRef.current.HArrow.setColor(new THREE.Color(isDark ? 0xf8fafc : 0x0f172a));
    }
    if (objsRef.current.HLabel) {
      scene.remove(objsRef.current.HLabel);
      objsRef.current.HLabel.material.map?.dispose();
      objsRef.current.HLabel.material.dispose();
      const nextHLabel = makeTextSprite(
        "H",
        isDark ? "#f8fafc" : "#0f172a",
        0.56,
        0.25,
        46,
        true,
        true
      );
      nextHLabel.renderOrder = 6;
      scene.add(nextHLabel);
      objsRef.current.HLabel = nextHLabel;
    }
  }, [isDark, mode]);

  // 3. Rebuild Static Scene Geometry whenever params, spaceMode, satelliteModel, or simVersion changes
  useEffect(() => {
    const objs = objsRef.current;
    const group = objs.staticGroup;
    while (group.children.length > 0) {
      group.remove(group.children[0]);
    }

    const st = stateRef.current;
    const Hmag = Math.max(0.1, st.Hmag);
    const I = params.I;

    if (mode === "body") {
      // --- Smooth Translucent Momentum Sphere / Ellipsoid (2-pass analytic depth split!) ---
      const unitSphere = new THREE.SphereGeometry(1, 96, 64);
      const momColNum = new THREE.Color(momColRef.current).getHex();
      const momIntMat = createSplitEllipsoidMaterial(momColNum, "interior", momOpRef.current);
      const momExtMat = createSplitEllipsoidMaterial(momColNum, "exterior", momOpRef.current);
      const momIntMesh = new THREE.Mesh(unitSphere, momIntMat);
      const momExtMesh = new THREE.Mesh(unitSphere, momExtMat);
      momIntMesh.renderOrder = 1;
      momExtMesh.renderOrder = 2;

      const momGroup = new THREE.Group();
      momGroup.add(momIntMesh, momExtMesh);
      const momSemi =
        spaceMode === "H"
          ? new THREE.Vector3(Hmag, Hmag, Hmag)
          : new THREE.Vector3(Hmag / I[0], Hmag / I[1], Hmag / I[2]);
      momGroup.scale.copy(momSemi);
      group.add(momGroup);
      objs.momentumGroup = momGroup;
      objs.momentumMats = [momIntMat, momExtMat];
      objs.momentumSemiAxes = momSemi;

      // --- Smooth Translucent Energy Ellipsoid (2-pass analytic depth split!) ---
      const engColNum = new THREE.Color(engColRef.current).getHex();
      const engIntMat = createSplitEllipsoidMaterial(engColNum, "interior", engOpRef.current);
      const engExtMat = createSplitEllipsoidMaterial(engColNum, "exterior", engOpRef.current);
      const engIntMesh = new THREE.Mesh(unitSphere, engIntMat);
      const engExtMesh = new THREE.Mesh(unitSphere, engExtMat);
      engIntMesh.renderOrder = 1;
      engExtMesh.renderOrder = 2;

      const engGroup = new THREE.Group();
      engGroup.add(engIntMesh, engExtMesh);
      group.add(engGroup);
      objs.energyGroup = engGroup;
      objs.energyMats = [engIntMat, engExtMat];

      // --- Distinctive Active Ellipsoid Intersection Curve (bold vivid magenta-pink tube!) ---
      const interGroup = new THREE.Group();
      interGroup.renderOrder = 4;
      const activeArrowsGroup = new THREE.Group();
      populateIntersectionGroup(interGroup, activeArrowsGroup, I, st.H, Hmag, spaceMode);
      group.add(interGroup, activeArrowsGroup);
      objs.intersectionGroup = interGroup;
      objs.activeArrowsGroup = activeArrowsGroup;

      // Subtle flat surface-tangent arrowhead sizing
      const refScale =
        spaceMode === "H" ? Hmag : Math.max(Hmag / I[0], Hmag / I[1], Hmag / I[2]);
      const polArrowLen = refScale * 0.048;
      const polArrowHalfW = refScale * 0.019;
      const sepArrowLen = refScale * 0.056;
      const sepArrowHalfW = refScale * 0.022;
      const arrowLift = refScale * 0.0045;

      // --- Background Polhode Family (Conservative) OR Dissipative Spirals (gamma > 0) ---
      const polGroup = new THREE.Group();
      const polArrowsGroup = new THREE.Group();
      if (params.gamma > 1e-6) {
        const diss = computeDissipativeFlowFamily(I, Hmag, params.gamma, polhodeDensity);
        const spiralList = spaceMode === "H" ? diss.spiralsH : diss.spiralsW;
        const dissArrowMat = new THREE.MeshBasicMaterial({
          color: 0x8b5cf6,
          transparent: true,
          opacity: 0.78,
          side: THREE.DoubleSide,
          depthWrite: true,
        });
        for (const pts of spiralList) {
          polGroup.add(makeCurveLine(pts, 0x8b5cf6, 0.72, false));
          if (pts.length >= 12) {
            const idx = Math.floor(pts.length * 0.35);
            const dir = computeFlowTangent(pts[idx], I, params.gamma, spaceMode);
            if (dir) {
              polArrowsGroup.add(
                makeFlatFlowArrowMesh(pts[idx], dir, I, spaceMode, polArrowLen, polArrowHalfW, arrowLift, dissArrowMat)
              );
            }
          }
        }
      } else {
        const family = computePolhodeFamily(I, Hmag, polhodeDensity);
        const minList = spaceMode === "H" ? family.minorH : family.minorW;
        const majList = spaceMode === "H" ? family.majorH : family.majorW;
        const minArrowMat = new THREE.MeshBasicMaterial({
          color: 0x2563eb,
          transparent: true,
          opacity: 0.74,
          side: THREE.DoubleSide,
          depthWrite: true,
        });
        const majArrowMat = new THREE.MeshBasicMaterial({
          color: 0x059669,
          transparent: true,
          opacity: 0.74,
          side: THREE.DoubleSide,
          depthWrite: true,
        });
        for (const pts of minList) {
          polGroup.add(makeCurveLine(pts, 0x2563eb, 0.58, false));
          if (pts.length >= 8) {
            const idx = Math.floor((pts.length - 1) * 0.125);
            const dir = computeFlowTangent(pts[idx], I, 0, spaceMode);
            if (dir) {
              polArrowsGroup.add(
                makeFlatFlowArrowMesh(pts[idx], dir, I, spaceMode, polArrowLen, polArrowHalfW, arrowLift, minArrowMat)
              );
            }
          }
        }
        for (const pts of majList) {
          polGroup.add(makeCurveLine(pts, 0x059669, 0.58, false));
          if (pts.length >= 8) {
            const idx = Math.floor((pts.length - 1) * 0.125);
            const dir = computeFlowTangent(pts[idx], I, 0, spaceMode);
            if (dir) {
              polArrowsGroup.add(
                makeFlatFlowArrowMesh(pts[idx], dir, I, spaceMode, polArrowLen, polArrowHalfW, arrowLift, majArrowMat)
              );
            }
          }
        }
      }
      group.add(polGroup, polArrowsGroup);
      objs.polhodeGroup = polGroup;
      objs.polhodeArrowsGroup = polArrowsGroup;

      // --- Separatrices (2 great circles -> 4 heteroclinic branches between ±Y_b saddles) ---
      const sepGroup = new THREE.Group();
      const sepArrowsGroup = new THREE.Group();
      const seps = computeSeparatrices(I, Hmag);
      const sepList = spaceMode === "H" ? seps.H : seps.w;
      const sepArrowMat = new THREE.MeshBasicMaterial({
        color: 0xdc2626,
        transparent: true,
        opacity: 0.88,
        side: THREE.DoubleSide,
        depthWrite: true,
      });
      for (const pts of sepList) {
        sepGroup.add(makeCurveLine(pts, 0xdc2626, 0.9, true));
        if (pts.length >= 16) {
          // One arrowhead at the midpoint of each of the 2 heteroclinic branches (th = pi/2 and 3pi/2)
          for (const frac of [0.25, 0.75]) {
            const idx = Math.floor((pts.length - 1) * frac);
            const dir = computeFlowTangent(pts[idx], I, 0, spaceMode);
            if (dir) {
              sepArrowsGroup.add(
                makeFlatFlowArrowMesh(pts[idx], dir, I, spaceMode, sepArrowLen, sepArrowHalfW, arrowLift, sepArrowMat)
              );
            }
          }
        }
      }
      group.add(sepGroup, sepArrowsGroup);
      objs.sepGroup = sepGroup;
      objs.sepArrowsGroup = sepArrowsGroup;

      // --- Optional 3D Satellite Model fixed in Body Frame ---
      const bodyScGroup = buildSatelliteMesh(satelliteModel, I, false);
      const minSemi =
        spaceMode === "H" ? Hmag : Math.min(Hmag / I[0], Hmag / I[1], Hmag / I[2]);
      const satScale = Math.max(0.24, minSemi * 0.44);
      bodyScGroup.scale.setScalar(satScale);
      bodyScGroup.visible = visRef.current.bodySpacecraft;
      group.add(bodyScGroup);
      objs.bodySpacecraftGroup = bodyScGroup;

      // --- Principal Axes & Labels (scaled proportionally to ellipsoid extent!) ---
      const axesGroup = new THREE.Group();
      const maxExtent =
        spaceMode === "H"
          ? Hmag * 1.38
          : Math.max(Hmag / I[0], Hmag / I[1], Hmag / I[2]) * 1.32;
      const axisLabelScale = Math.max(0.55, Math.min(2.4, maxExtent / 2.75));

      const axisSpecs: { dir: Vec3; color: number; hex: string; label: string }[] = [
        { dir: [1, 0, 0], color: 0x2563eb, hex: "#2563eb", label: spaceMode === "H" ? "+X_b (H_x)" : "+X_b (p)" },
        { dir: [0, 1, 0], color: 0xdc2626, hex: "#dc2626", label: spaceMode === "H" ? "+Y_b (H_y)" : "+Y_b (q)" },
        { dir: [0, 0, 1], color: 0x059669, hex: "#059669", label: spaceMode === "H" ? "+Z_b (H_z)" : "+Z_b (r)" },
      ];
      for (const a of axisSpecs) {
        const lineGeo = new THREE.BufferGeometry().setFromPoints([
          new THREE.Vector3(-a.dir[0] * maxExtent, -a.dir[1] * maxExtent, -a.dir[2] * maxExtent),
          new THREE.Vector3(a.dir[0] * maxExtent, a.dir[1] * maxExtent, a.dir[2] * maxExtent),
        ]);
        axesGroup.add(new THREE.Line(lineGeo, new THREE.LineBasicMaterial({ color: a.color, transparent: true, opacity: 0.55 })));

        const sp = makeTextSprite(a.label, a.hex, 0.85 * axisLabelScale, 0.34 * axisLabelScale, 40);
        sp.position.set(a.dir[0] * maxExtent * 1.12, a.dir[1] * maxExtent * 1.12, a.dir[2] * maxExtent * 1.12);
        axesGroup.add(sp);
      }
      group.add(axesGroup);
      objs.axesGroup = axesGroup;
    } else {
      // --- INERTIAL FRAME ---
      const scGroup = buildSatelliteMesh(satelliteModel, I);
      group.add(scGroup);
      objs.spacecraftGroup = scGroup;

      // Poinsot's rolling Inertia Ellipsoid (rolls tangent to Invariable Plane at wScale * w_i!)
      const poinsotMat = new THREE.MeshPhongMaterial({
        color: 0x38bdf8,
        specular: 0xffffff,
        shininess: 55,
        transparent: true,
        opacity: 0.2,
        side: THREE.FrontSide,
        depthWrite: false,
      });
      const poinsotMesh = new THREE.Mesh(new THREE.SphereGeometry(1, 64, 44), poinsotMat);
      poinsotMesh.renderOrder = 2;
      group.add(poinsotMesh);
      objs.poinsotEllipsoid = poinsotMesh;

      // --- Fixed (Space) Axoid & Moving (Body) Axoid Cones ---
      const wScaleAx = 1.15;
      const twoT0 = Math.max(1e-5, 2 * st.T);
      const zInv0 = st.Hmag > 1e-6 ? (twoT0 / st.Hmag) * wScaleAx : 1.0;

      // 1. Moving Axoid (Body Cone): exact cone from origin to scaled polhode wScale * w_b
      const movingAxoidGroup = new THREE.Group();
      const actPol = computeActiveIntersection(I, st.H);
      if (actPol.w[0] && actPol.w[0].length >= 4) {
        const rimBody: Vec3[] = actPol.w[0].map((p) => [p[0] * wScaleAx, p[1] * wScaleAx, p[2] * wScaleAx]);
        const bodyCone = makeAxoidConeMesh(rimBody, 0x10b981, 0.24);
        if (bodyCone) {
          bodyCone.renderOrder = 3;
          movingAxoidGroup.add(bodyCone);
        }
        movingAxoidGroup.add(makeCurveLine(rimBody, 0x059669, 0.75));
      }
      group.add(movingAxoidGroup);
      objs.movingAxoidGroup = movingAxoidGroup;

      // 2. Fixed Axoid (Space Cone): exact circular cone for axisymmetric bodies,
      //    or average/envelope circular reference cone around +Z_i for general bodies
      const fixedAxoidGroup = new THREE.Group();
      const w0Len = vecNorm(st.w);
      const rHerp0 = Math.sqrt(Math.max(0, (w0Len * wScaleAx) ** 2 - zInv0 * zInv0));
      if (rHerp0 > 0.03) {
        const rimSpace: Vec3[] = [];
        for (let k = 0; k <= 96; k++) {
          const th = (k / 96) * 2 * Math.PI;
          rimSpace.push([rHerp0 * Math.cos(th), rHerp0 * Math.sin(th), zInv0]);
        }
        const spaceCone = makeAxoidConeMesh(rimSpace, 0xf59e0b, 0.22);
        if (spaceCone) {
          spaceCone.renderOrder = 2;
          fixedAxoidGroup.add(spaceCone);
        }
        fixedAxoidGroup.add(makeCurveLine(rimSpace, 0xd97706, 0.75));
      }
      group.add(fixedAxoidGroup);
      objs.fixedAxoidGroup = fixedAxoidGroup;

      const invGroup = new THREE.Group();
      const diskGeo = new THREE.CircleGeometry(1.55, 64);
      const diskMat = new THREE.MeshBasicMaterial({
        color: isDark ? 0x334155 : 0xcbd5e1,
        transparent: true,
        opacity: 0.25,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      invGroup.add(new THREE.Mesh(diskGeo, diskMat));
      const ringPts: Vec3[] = [];
      for (let k = 0; k <= 72; k++) {
        const th = (k / 72) * 2 * Math.PI;
        ringPts.push([1.55 * Math.cos(th), 1.55 * Math.sin(th), 0]);
      }
      invGroup.add(makeCurveLine(ringPts, 0x64748b, 0.6, true));
      group.add(invGroup);
      objs.invariableGroup = invGroup;

      const axesGroup = new THREE.Group();
      const L = 1.9;
      axesGroup.add(makeCurveLine([[-L, 0, 0], [L, 0, 0]], 0x64748b, 0.4));
      axesGroup.add(makeCurveLine([[0, -L, 0], [0, L, 0]], 0x64748b, 0.4));
      axesGroup.add(makeCurveLine([[0, 0, -L], [0, 0, L]], 0x64748b, 0.4));
      const axisLabelColor = isDark ? "#cbd5e1" : "#334155";
      const spX = makeTextSprite("+X_i", axisLabelColor, 0.65, 0.25, 42);
      spX.position.set(L + 0.2, 0, 0);
      const spY = makeTextSprite("+Y_i", axisLabelColor, 0.65, 0.25, 42);
      spY.position.set(0, L + 0.2, 0);
      const spZ = makeTextSprite("+Z_i", axisLabelColor, 0.65, 0.25, 42);
      spZ.position.set(0, 0, L + 0.2);
      axesGroup.add(spX, spY, spZ);
      group.add(axesGroup);
      objs.axesGroup = axesGroup;
    }
  }, [mode, spaceMode, satelliteModel, params, polhodeDensity, simVersion, isDark]);

  return <div ref={containerRef} style={{ width: "100%", height: "100%" }} />;
});

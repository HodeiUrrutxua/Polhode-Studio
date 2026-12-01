export type Vec3 = [number, number, number];
export type Quat = [number, number, number, number]; // Scalar-first [q0, q1, q2, q3]
export type SatelliteModelType = "comms-sat" | "cubesat" | "cylindrical-spinner" | "t-handle";

export interface SimParams {
  I: Vec3;         // Principal moments of inertia [I1, I2, I3]
  w0: Vec3;        // Initial angular velocity in body frame [rad/s]
  gamma: number;   // Internal energy dissipation rate (>= 0, conserves ||H||)
}

export interface SimState {
  t: number;
  w: Vec3;         // Body-frame angular velocity
  H: Vec3;         // Body-frame angular momentum
  q: Quat;         // Body-to-inertial unit quaternion
  T: number;       // Rotational kinetic energy
  Hmag: number;    // Angular momentum magnitude
  Ieff: number;    // Effective inertia H^2 / (2T)
}

export interface Preset {
  id: string;
  name: string;
  subtitle: string;
  params: SimParams;
  recommendedSpace?: "H" | "w";
  recommendedModel?: SatelliteModelType;
}

export const PRESETS: Preset[] = [
  {
    id: "major-stable",
    name: "Major Axis Spin (Stable)",
    subtitle: "Tight closed polhode around maximum inertia axis C (Z_b, global energy min)",
    params: { I: [1.0, 2.0, 2.6], w0: [0.14, 0.12, 0.76], gamma: 0.0 },
    recommendedSpace: "H",
    recommendedModel: "comms-sat",
  },
  {
    id: "minor-stable",
    name: "Minor Axis Spin (Stable Rigid)",
    subtitle: "Tight closed polhode around minimum inertia axis A (X_b)",
    params: { I: [1.0, 2.0, 2.6], w0: [1.98, 0.16, 0.12], gamma: 0.0 },
    recommendedSpace: "H",
    recommendedModel: "comms-sat",
  },
  {
    id: "oblate-spinner",
    name: "Oblate Spinner (A = B < C)",
    subtitle: "Disk-like axisymmetric spacecraft — circular polhode around major symmetry axis Z_b",
    params: { I: [1.3, 1.3, 2.2], w0: [0.65, 0.0, 0.75], gamma: 0.0 },
    recommendedSpace: "H",
    recommendedModel: "cylindrical-spinner",
  },
  {
    id: "prolate-spinner",
    name: "Prolate Spinner (A = B > C)",
    subtitle: "Rod/pencil-like axisymmetric spacecraft — circular polhode around minor symmetry axis Z_b",
    params: { I: [2.2, 2.2, 0.85], w0: [0.42, 0.0, 1.85], gamma: 0.0 },
    recommendedSpace: "H",
    recommendedModel: "cylindrical-spinner",
  },
  {
    id: "large-nutation",
    name: "Large-Amplitude Polhode",
    subtitle: "Pronounced ellipsoid intersection near the separatrix in ω-space & H-space",
    params: { I: [1.0, 2.0, 2.6], w0: [1.28, 0.48, 0.45], gamma: 0.0 },
    recommendedSpace: "w",
    recommendedModel: "cubesat",
  },
  {
    id: "intermediate-flip",
    name: "Intermediate Axis Flip (Dzhanibekov)",
    subtitle: "Unstable saddle around intermediate inertia B — periodic 180° flips along separatrix",
    params: { I: [1.0, 2.0, 2.6], w0: [0.06, 1.0, 0.06], gamma: 0.0 },
    recommendedSpace: "H",
    recommendedModel: "t-handle",
  },
  {
    id: "energy-dissipation",
    name: "Energy Dissipation",
    subtitle: "Major-Axis Rule: internal damping (γ > 0) drives H from A across separatrix to C",
    params: { I: [1.0, 2.0, 2.6], w0: [1.96, 0.12, 0.08], gamma: 0.08 },
    recommendedSpace: "H",
    recommendedModel: "comms-sat",
  },
];

export function vecNorm(v: Vec3): number {
  return Math.hypot(v[0], v[1], v[2]);
}

export function vecDot(a: Vec3, b: Vec3): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

export function vecCross(a: Vec3, b: Vec3): Vec3 {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}

export function quatNormalize(q: Quat): Quat {
  const n = Math.hypot(q[0], q[1], q[2], q[3]) || 1;
  return [q[0] / n, q[1] / n, q[2] / n, q[3] / n];
}

/** Rotate body-frame vector v_b into inertial frame using scalar-first quaternion q. */
export function rotateVecByQuat(q: Quat, v: Vec3): Vec3 {
  const [q0, q1, q2, q3] = q;
  const [vx, vy, vz] = v;
  const tx = 2 * (q2 * vz - q3 * vy);
  const ty = 2 * (q3 * vx - q1 * vz);
  const tz = 2 * (q1 * vy - q2 * vx);
  return [
    vx + q0 * tx + (q2 * tz - q3 * ty),
    vy + q0 * ty + (q3 * tx - q1 * tz),
    vz + q0 * tz + (q1 * ty - q2 * tx),
  ];
}

/** Quaternion aligning body vector v to inertial +Z axis (so H_i points straight up!). */
export function alignVecToZQuat(v: Vec3): Quat {
  const n = vecNorm(v);
  if (n < 1e-12) return [1, 0, 0, 0];
  const vx = v[0] / n;
  const vy = v[1] / n;
  const vz = v[2] / n;
  const dot = Math.max(-1, Math.min(1, vz));
  if (dot > 1 - 1e-12) return [1, 0, 0, 0];
  if (dot < -1 + 1e-12) return [0, 1, 0, 0];
  const ax = vy;
  const ay = -vx;
  const an = Math.hypot(ax, ay) || 1;
  const half = Math.acos(dot) * 0.5;
  const s = Math.sin(half);
  return [Math.cos(half), (ax / an) * s, (ay / an) * s, 0];
}

/** Check triangle inequality for physical rigid bodies: I_i + I_j >= I_k. */
export function checkInertiaPhysical(I: Vec3): { valid: boolean; message?: string } {
  const [I1, I2, I3] = I;
  if (I1 <= 0 || I2 <= 0 || I3 <= 0) {
    return { valid: false, message: "All principal inertias must be positive." };
  }
  if (I1 + I2 < I3 - 1e-6 || I1 + I3 < I2 - 1e-6 || I2 + I3 < I1 - 1e-6) {
    return {
      valid: false,
      message: "Triangle inequality violated (e.g. A + B < C) — non-physical rigid body!",
    };
  }
  return { valid: true };
}

/** Compute uniform rectangular spacecraft bus dimensions [a, b, c] matching [I1, I2, I3]. */
export function boxDimsFromInertia(I: Vec3, scale = 1.25): Vec3 {
  const [I1, I2, I3] = I;
  const maxI = Math.max(I1, I2, I3, 1e-6);
  const a2 = Math.max(0.06, (I2 + I3 - I1) / (2 * maxI));
  const b2 = Math.max(0.06, (I1 + I3 - I2) / (2 * maxI));
  const c2 = Math.max(0.06, (I1 + I2 - I3) / (2 * maxI));
  const a = Math.sqrt(a2);
  const b = Math.sqrt(b2);
  const c = Math.sqrt(c2);
  const maxDim = Math.max(a, b, c) || 1;
  return [(a / maxDim) * scale, (b / maxDim) * scale, (c / maxDim) * scale];
}

export function createInitialState(params: SimParams): SimState {
  const { I, w0 } = params;
  const H: Vec3 = [I[0] * w0[0], I[1] * w0[1], I[2] * w0[2]];
  const Hmag = vecNorm(H);
  const T = 0.5 * (I[0] * w0[0] ** 2 + I[1] * w0[1] ** 2 + I[2] * w0[2] ** 2);
  const Ieff = T > 1e-12 ? (Hmag * Hmag) / (2 * T) : I[0];
  const q = alignVecToZQuat(H);
  return { t: 0, w: [...w0], H, q, T, Hmag, Ieff };
}

/** RHS for [H1, H2, H3, q0, q1, q2, q3] with exact ||H||-conserving dissipation gamma. */
function rhs(H: Vec3, q: Quat, I: Vec3, gamma: number): { dH: Vec3; dq: Quat } {
  const w: Vec3 = [H[0] / I[0], H[1] / I[1], H[2] / I[2]];
  const cross = vecCross(w, H);
  let dH: Vec3 = [-cross[0], -cross[1], -cross[2]];

  if (gamma > 0) {
    const H2 = vecDot(H, H);
    if (H2 > 1e-12) {
      const proj = vecDot(w, H) / H2;
      dH = [
        dH[0] - gamma * (w[0] - proj * H[0]),
        dH[1] - gamma * (w[1] - proj * H[1]),
        dH[2] - gamma * (w[2] - proj * H[2]),
      ];
    }
  }

  const [q0, q1, q2, q3] = q;
  const [w1, w2, w3] = w;
  const dq: Quat = [
    0.5 * (-q1 * w1 - q2 * w2 - q3 * w3),
    0.5 * (q0 * w1 + q2 * w3 - q3 * w2),
    0.5 * (q0 * w2 - q1 * w3 + q3 * w1),
    0.5 * (q0 * w3 + q1 * w2 - q2 * w1),
  ];
  return { dH, dq };
}

function rk4StepH(H: Vec3, I: Vec3, dt: number): Vec3 {
  const qDummy: Quat = [1, 0, 0, 0];
  const k1 = rhs(H, qDummy, I, 0).dH;
  const H2: Vec3 = [H[0] + 0.5 * dt * k1[0], H[1] + 0.5 * dt * k1[1], H[2] + 0.5 * dt * k1[2]];
  const k2 = rhs(H2, qDummy, I, 0).dH;
  const H3: Vec3 = [H[0] + 0.5 * dt * k2[0], H[1] + 0.5 * dt * k2[1], H[2] + 0.5 * dt * k2[2]];
  const k3 = rhs(H3, qDummy, I, 0).dH;
  const H4: Vec3 = [H[0] + dt * k3[0], H[1] + dt * k3[1], H[2] + dt * k3[2]];
  const k4 = rhs(H4, qDummy, I, 0).dH;
  return [
    H[0] + (dt / 6) * (k1[0] + 2 * k2[0] + 2 * k3[0] + k4[0]),
    H[1] + (dt / 6) * (k1[1] + 2 * k2[1] + 2 * k3[1] + k4[1]),
    H[2] + (dt / 6) * (k1[2] + 2 * k2[2] + 2 * k3[2] + k4[2]),
  ];
}

/** Advance simulation by dt using RK4 with sub-stepping for machine-precision conservation. */
export function stepSimulation(state: SimState, params: SimParams, dt: number, substeps = 16): SimState {
  const h = dt / substeps;
  let H: Vec3 = [...state.H];
  let q: Quat = [...state.q];
  const { I, gamma } = params;

  for (let s = 0; s < substeps; s++) {
    const k1 = rhs(H, q, I, gamma);

    const H2: Vec3 = [H[0] + 0.5 * h * k1.dH[0], H[1] + 0.5 * h * k1.dH[1], H[2] + 0.5 * h * k1.dH[2]];
    const q2: Quat = [q[0] + 0.5 * h * k1.dq[0], q[1] + 0.5 * h * k1.dq[1], q[2] + 0.5 * h * k1.dq[2], q[3] + 0.5 * h * k1.dq[3]];
    const k2 = rhs(H2, q2, I, gamma);

    const H3: Vec3 = [H[0] + 0.5 * h * k2.dH[0], H[1] + 0.5 * h * k2.dH[1], H[2] + 0.5 * h * k2.dH[2]];
    const q3: Quat = [q[0] + 0.5 * h * k2.dq[0], q[1] + 0.5 * h * k2.dq[1], q[2] + 0.5 * h * k2.dq[2], q[3] + 0.5 * h * k2.dq[3]];
    const k3 = rhs(H3, q3, I, gamma);

    const H4: Vec3 = [H[0] + h * k3.dH[0], H[1] + h * k3.dH[1], H[2] + h * k3.dH[2]];
    const q4: Quat = [q[0] + h * k3.dq[0], q[1] + h * k3.dq[1], q[2] + h * k3.dq[2], q[3] + h * k3.dq[3]];
    const k4 = rhs(H4, q4, I, gamma);

    H = [
      H[0] + (h / 6) * (k1.dH[0] + 2 * k2.dH[0] + 2 * k3.dH[0] + k4.dH[0]),
      H[1] + (h / 6) * (k1.dH[1] + 2 * k2.dH[1] + 2 * k3.dH[1] + k4.dH[1]),
      H[2] + (h / 6) * (k1.dH[2] + 2 * k2.dH[2] + 2 * k3.dH[2] + k4.dH[2]),
    ];
    q = quatNormalize([
      q[0] + (h / 6) * (k1.dq[0] + 2 * k2.dq[0] + 2 * k3.dq[0] + k4.dq[0]),
      q[1] + (h / 6) * (k1.dq[1] + 2 * k2.dq[1] + 2 * k3.dq[1] + k4.dq[1]),
      q[2] + (h / 6) * (k1.dq[2] + 2 * k2.dq[2] + 2 * k3.dq[2] + k4.dq[2]),
      q[3] + (h / 6) * (k1.dq[3] + 2 * k2.dq[3] + 2 * k3.dq[3] + k4.dq[3]),
    ]);
  }

  const w: Vec3 = [H[0] / I[0], H[1] / I[1], H[2] / I[2]];
  const Hmag = vecNorm(H);
  const T = 0.5 * vecDot(w, H);
  const Ieff = T > 1e-12 ? (Hmag * Hmag) / (2 * T) : I[0];
  return { t: state.t + dt, w, H, q, T, Hmag, Ieff };
}

/**
 * Exact closed-form analytic parameterization of a closed polhode loop for
 * given (I, Hmag, Ieff). Never truncates or times out, even for nearly spherical
 * bodies (e.g. A=1.65, B=1.75, C=1.95) or curves arbitrarily close to the separatrix!
 */
function analyticPolhodeBranch(
  I: Vec3,
  Hmag: number,
  Ieff: number,
  poleSign: 1 | -1,
  nPts = 180
): { H: Vec3[]; w: Vec3[] } | null {
  const order = [0, 1, 2].sort((a, b) => I[a] - I[b]);
  const [iMin, iMid, iMax] = order;
  const Imin = I[iMin];
  const Imid = I[iMid];
  const Imax = I[iMax];
  const twoT = (Hmag * Hmag) / Ieff;

  const ptsH: Vec3[] = [];
  const ptsW: Vec3[] = [];

  if (Ieff > Imin + 1e-7 && Ieff < Imid - 1e-7) {
    // Minor-axis polhode encircling poleSign * e_min
    const R1sq = Math.max(0, Hmag * Hmag - twoT * Imin);
    const aMid = Math.sqrt((R1sq * Imid) / (Imid - Imin));
    const aMax = Math.sqrt((R1sq * Imax) / (Imax - Imin));
    for (let k = 0; k <= nPts; k++) {
      const th = (k / nPts) * 2 * Math.PI;
      const hMid = aMid * Math.cos(th);
      const hMax = aMax * Math.sin(th);
      const hMin = poleSign * Math.sqrt(Math.max(0, Hmag * Hmag - hMid * hMid - hMax * hMax));
      const hv: Vec3 = [0, 0, 0];
      hv[iMin] = hMin;
      hv[iMid] = hMid;
      hv[iMax] = hMax;
      ptsH.push(hv);
      ptsW.push([hv[0] / I[0], hv[1] / I[1], hv[2] / I[2]]);
    }
    return { H: ptsH, w: ptsW };
  }

  if (Ieff > Imid + 1e-7 && Ieff < Imax - 1e-7) {
    // Major-axis polhode encircling poleSign * e_max
    const R3sq = Math.max(0, twoT * Imax - Hmag * Hmag);
    const bMin = Math.sqrt((R3sq * Imin) / (Imax - Imin));
    const bMid = Math.sqrt((R3sq * Imid) / (Imax - Imid));
    for (let k = 0; k <= nPts; k++) {
      const th = (k / nPts) * 2 * Math.PI;
      const hMin = bMin * Math.cos(th);
      const hMid = bMid * Math.sin(th);
      const hMax = poleSign * Math.sqrt(Math.max(0, Hmag * Hmag - hMin * hMin - hMid * hMid));
      const hv: Vec3 = [0, 0, 0];
      hv[iMin] = hMin;
      hv[iMid] = hMid;
      hv[iMax] = hMax;
      ptsH.push(hv);
      ptsW.push([hv[0] / I[0], hv[1] / I[1], hv[2] / I[2]]);
    }
    return { H: ptsH, w: ptsW };
  }

  return null;
}

/**
 * Compute the exact full closed ellipsoid intersection curve(s) passing through H0
 * (both the active branch and its antipodal symmetric branch for complete visualization).
 */
export function computeActiveIntersection(
  I: Vec3,
  H0: Vec3
): { H: Vec3[][]; w: Vec3[][] } {
  const Hmag = vecNorm(H0);
  if (Hmag < 1e-6) return { H: [], w: [] };

  const w0: Vec3 = [H0[0] / I[0], H0[1] / I[1], H0[2] / I[2]];
  const twoT = vecDot(w0, H0);
  if (twoT < 1e-12) return { H: [], w: [] };
  const Ieff = (Hmag * Hmag) / twoT;

  const order = [0, 1, 2].sort((a, b) => I[a] - I[b]);
  const [iMin, iMid, iMax] = order;
  const Imin = I[iMin];
  const Imid = I[iMid];
  const Imax = I[iMax];

  const isAxisymmetric = Math.abs(Imid - Imin) < 1e-4 || Math.abs(Imax - Imid) < 1e-4;
  if (isAxisymmetric) {
    const symIdx = Math.abs(I[0] - I[1]) < 1e-4 ? 2 : Math.abs(I[1] - I[2]) < 1e-4 ? 0 : 1;
    const other = [0, 1, 2].filter((k) => k !== symIdx);
    const hSym = H0[symIdx];
    const r = Math.sqrt(Math.max(0, Hmag * Hmag - hSym * hSym));
    if (r < 1e-4 * Hmag) return { H: [], w: [] };
    const mkCircle = (s: 1 | -1) => {
      const hc: Vec3[] = [];
      const wc: Vec3[] = [];
      for (let k = 0; k <= 160; k++) {
        const th = (k / 160) * 2 * Math.PI;
        const hv: Vec3 = [0, 0, 0];
        hv[symIdx] = s * hSym;
        hv[other[0]] = r * Math.cos(th);
        hv[other[1]] = r * Math.sin(th);
        hc.push(hv);
        wc.push([hv[0] / I[0], hv[1] / I[1], hv[2] / I[2]]);
      }
      return { hc, wc };
    };
    const c1 = mkCircle(1);
    const c2 = mkCircle(-1);
    return { H: [c1.hc, c2.hc], w: [c1.wc, c2.wc] };
  }

  // Exactly on separatrix -> return exact analytical separatrices
  if (Math.abs(Ieff - Imid) < 1e-5 * (Imax - Imin)) {
    return computeSeparatrices(I, Hmag, 180);
  }

  const poleSign: 1 | -1 =
    Ieff < Imid
      ? H0[iMin] >= 0 ? 1 : -1
      : H0[iMax] >= 0 ? 1 : -1;

  const primary = analyticPolhodeBranch(I, Hmag, Ieff, poleSign, 180);
  const antipodal = analyticPolhodeBranch(I, Hmag, Ieff, (poleSign === 1 ? -1 : 1) as 1 | -1, 180);
  if (!primary || !antipodal) return { H: [], w: [] };
  return { H: [primary.H, antipodal.H], w: [primary.w, antipodal.w] };
}

/**
 * Compute exact analytical separatrices (works for any ordering of I1, I2, I3
 * as long as all three are distinct!). Returns 2 closed curves in H-space and w-space.
 */
export function computeSeparatrices(I: Vec3, Hmag: number, nPts = 180): { H: Vec3[][]; w: Vec3[][] } {
  const order = [0, 1, 2].sort((a, b) => I[a] - I[b]);
  const [iMin, iMid, iMax] = order;
  const Imin = I[iMin];
  const Imid = I[iMid];
  const Imax = I[iMax];

  if (Math.abs(Imid - Imin) < 1e-4 || Math.abs(Imax - Imid) < 1e-4 || Hmag < 1e-6) {
    return { H: [], w: [] };
  }

  const alpha = Math.sqrt((Imin * (Imax - Imid)) / (Imax * (Imid - Imin)));
  const invNorm = 1 / Math.sqrt(1 + alpha * alpha);
  const Hcurves: Vec3[][] = [];
  const Wcurves: Vec3[][] = [];

  for (const s of [1, -1]) {
    const hc: Vec3[] = [];
    const wc: Vec3[] = [];
    for (let k = 0; k <= nPts; k++) {
      const th = (k / nPts) * 2 * Math.PI;
      const hMid = Hmag * Math.cos(th);
      const hMax = Hmag * invNorm * Math.sin(th);
      const hMin = s * alpha * hMax;
      const hv: Vec3 = [0, 0, 0];
      hv[iMin] = hMin;
      hv[iMid] = hMid;
      hv[iMax] = hMax;
      hc.push(hv);
      wc.push([hv[0] / I[0], hv[1] / I[1], hv[2] / I[2]]);
    }
    Hcurves.push(hc);
    Wcurves.push(wc);
  }
  return { H: Hcurves, w: Wcurves };
}

/**
 * Generate a family of closed polhode curves on the momentum sphere (and w-space)
 * for minor-axis and major-axis regimes, with configurable density `countPerRegion`.
 */
export function computePolhodeFamily(
  I: Vec3,
  Hmag: number,
  countPerRegion = 4
): { minorH: Vec3[][]; majorH: Vec3[][]; minorW: Vec3[][]; majorW: Vec3[][] } {
  const minorH: Vec3[][] = [];
  const majorH: Vec3[][] = [];
  const minorW: Vec3[][] = [];
  const majorW: Vec3[][] = [];

  if (Hmag < 1e-6 || countPerRegion <= 0) return { minorH, majorH, minorW, majorW };

  const order = [0, 1, 2].sort((a, b) => I[a] - I[b]);
  const [iMin, iMid, iMax] = order;
  const Imin = I[iMin];
  const Imid = I[iMid];
  const Imax = I[iMax];

  const isAxisymmetric = Math.abs(Imid - Imin) < 1e-4 || Math.abs(Imax - Imid) < 1e-4;

  if (isAxisymmetric) {
    const symIdx = Math.abs(I[0] - I[1]) < 1e-4 ? 2 : Math.abs(I[1] - I[2]) < 1e-4 ? 0 : 1;
    const isProlate = I[symIdx] < I[(symIdx + 1) % 3];
    const other = [0, 1, 2].filter((k) => k !== symIdx);
    const totalRings = Math.max(2, countPerRegion * 2);
    for (let j = 1; j <= totalRings; j++) {
      const f = -0.9 + (1.8 * j) / (totalRings + 1);
      const hSym = Hmag * f;
      const r = Math.sqrt(Math.max(0, Hmag * Hmag - hSym * hSym));
      const hc: Vec3[] = [];
      const wc: Vec3[] = [];
      for (let k = 0; k <= 120; k++) {
        const th = (k / 120) * 2 * Math.PI;
        const hv: Vec3 = [0, 0, 0];
        hv[symIdx] = hSym;
        hv[other[0]] = r * Math.cos(th);
        hv[other[1]] = r * Math.sin(th);
        hc.push(hv);
        wc.push([hv[0] / I[0], hv[1] / I[1], hv[2] / I[2]]);
      }
      if (isProlate) {
        minorH.push(hc);
        minorW.push(wc);
      } else {
        majorH.push(hc);
        majorW.push(wc);
      }
    }
    return { minorH, majorH, minorW, majorW };
  }

  for (let j = 1; j <= countPerRegion; j++) {
    const f = 0.06 + (0.88 * j) / (countPerRegion + 1);
    const IeffMin = Imin + f * (Imid - Imin);
    const loopMinPos = analyticPolhodeBranch(I, Hmag, IeffMin, 1, 140);
    const loopMinNeg = analyticPolhodeBranch(I, Hmag, IeffMin, -1, 140);
    if (loopMinPos && loopMinNeg) {
      minorH.push(loopMinPos.H, loopMinNeg.H);
      minorW.push(loopMinPos.w, loopMinNeg.w);
    }

    const IeffMaj = Imid + f * (Imax - Imid);
    const loopMajPos = analyticPolhodeBranch(I, Hmag, IeffMaj, 1, 140);
    const loopMajNeg = analyticPolhodeBranch(I, Hmag, IeffMaj, -1, 140);
    if (loopMajPos && loopMajNeg) {
      majorH.push(loopMajPos.H, loopMajNeg.H);
      majorW.push(loopMajPos.w, loopMajNeg.w);
    }
  }

  return { minorH, majorH, minorW, majorW };
}

/**
 * Generate a family of dissipative spiraling trajectories on the momentum sphere
 * (and in ω-space) for gamma > 0: trajectories spiral out from the unstable minor-axis
 * source (±b_min) and converge onto the asymptotically stable major-axis sink (±b_max).
 */
export function computeDissipativeFlowFamily(
  I: Vec3,
  Hmag: number,
  gamma: number,
  numSeedsPerPole = 2
): { spiralsH: Vec3[][]; spiralsW: Vec3[][] } {
  const spiralsH: Vec3[][] = [];
  const spiralsW: Vec3[][] = [];
  if (Hmag < 1e-6 || gamma <= 0) return { spiralsH, spiralsW };

  const order = [0, 1, 2].sort((a, b) => I[a] - I[b]);
  const [iMin, iMid, iMax] = order;
  if (Math.abs(I[iMax] - I[iMin]) < 1e-4) return { spiralsH, spiralsW };

  const qDummy: Quat = [1, 0, 0, 0];
  const stepDiss = (H: Vec3, dt: number): Vec3 => {
    const k1 = rhs(H, qDummy, I, gamma).dH;
    const H2: Vec3 = [H[0] + 0.5 * dt * k1[0], H[1] + 0.5 * dt * k1[1], H[2] + 0.5 * dt * k1[2]];
    const k2 = rhs(H2, qDummy, I, gamma).dH;
    const H3: Vec3 = [H[0] + 0.5 * dt * k2[0], H[1] + 0.5 * dt * k2[1], H[2] + 0.5 * dt * k2[2]];
    const k3 = rhs(H3, qDummy, I, gamma).dH;
    const H4: Vec3 = [H[0] + dt * k3[0], H[1] + dt * k3[1], H[2] + dt * k3[2]];
    const k4 = rhs(H4, qDummy, I, gamma).dH;
    const next: Vec3 = [
      H[0] + (dt / 6) * (k1[0] + 2 * k2[0] + 2 * k3[0] + k4[0]),
      H[1] + (dt / 6) * (k1[1] + 2 * k2[1] + 2 * k3[1] + k4[1]),
      H[2] + (dt / 6) * (k1[2] + 2 * k2[2] + 2 * k3[2] + k4[2]),
    ];
    // Re-project onto exact sphere radius Hmag
    const n = vecNorm(next) || 1;
    return [(next[0] / n) * Hmag, (next[1] / n) * Hmag, (next[2] / n) * Hmag];
  };

  // Cap seeds so the sphere stays legible and fast
  const nSeeds = Math.max(1, Math.min(6, Math.round(numSeedsPerPole / 2)));
  const eps = 0.12; // Small angular offset from minor pole
  const dt = 0.015;

  // Estimate total time needed to leave minor pole and converge tightly into major sink
  const gap1 = Math.max(1e-3, 1 / I[iMin] - 1 / I[iMid]);
  const gap2 = Math.max(1e-3, 1 / I[iMid] - 1 / I[iMax]);
  const slowRate = gamma * Math.min(gap1, gap2);
  const estTime = Math.min(2700, Math.max(120, 9.5 / Math.max(1e-4, slowRate)));
  const maxSteps = Math.min(180000, Math.ceil(estTime / dt));

  // Record a vertex whenever H moves by ~0.85° on the sphere (~420 pts per revolution)
  const minChordSq = (0.015 * Hmag) ** 2;

  for (const poleSign of [1, -1]) {
    for (let k = 0; k < nSeeds; k++) {
      const ang = (k / nSeeds) * 2 * Math.PI + 0.35;
      const H0: Vec3 = [0, 0, 0];
      H0[iMin] = poleSign * Math.cos(eps) * Hmag;
      H0[iMid] = Math.sin(eps) * Math.cos(ang) * Hmag;
      H0[iMax] = Math.sin(eps) * Math.sin(ang) * Hmag;

      let H: Vec3 = [...H0];
      let lastRec: Vec3 = [...H0];
      const ptsH: Vec3[] = [H0];
      const ptsW: Vec3[] = [[H0[0] / I[0], H0[1] / I[1], H0[2] / I[2]]];

      for (let s = 1; s <= maxSteps; s++) {
        H = stepDiss(H, dt);
        const reachedSink = Math.abs(H[iMax]) >= 0.9992 * Hmag;
        const dx = H[0] - lastRec[0];
        const dy = H[1] - lastRec[1];
        const dz = H[2] - lastRec[2];
        if (dx * dx + dy * dy + dz * dz >= minChordSq || reachedSink) {
          ptsH.push(H);
          ptsW.push([H[0] / I[0], H[1] / I[1], H[2] / I[2]]);
          lastRec = H;
        }
        if (reachedSink) break;
      }
      spiralsH.push(ptsH);
      spiralsW.push(ptsW);
    }
  }

  return { spiralsH, spiralsW };
}

/** Classify current state into Minor-Axis, Separatrix, or Major-Axis regime. */
export function classifyRegime(I: Vec3, Ieff: number): {
  label: string;
  stability: "stable" | "unstable";
  color: string;
} {
  const sorted = [...I].sort((a, b) => a - b);
  const [Imin, Imid, Imax] = sorted;
  if (Math.abs(Imid - Imin) < 1e-3 || Math.abs(Imax - Imid) < 1e-3) {
    const symIdx = Math.abs(I[0] - I[1]) < 1e-3 ? 2 : Math.abs(I[1] - I[2]) < 1e-3 ? 0 : 1;
    const isProlate = I[symIdx] < I[(symIdx + 1) % 3];
    return {
      label: isProlate ? "Prolate Spinner (I_sym < I_t)" : "Oblate Spinner (I_sym > I_t)",
      stability: "stable",
      color: isProlate ? "#2563eb" : "#059669",
    };
  }
  const tol = 0.04 * (Imax - Imin);
  if (Math.abs(Ieff - Imid) < tol) {
    return { label: "Near Separatrix (Unstable Saddle)", stability: "unstable", color: "#dc2626" };
  }
  if (Ieff < Imid) {
    return { label: "Minor-Axis Region (I_min < I_eff < I_mid)", stability: "stable", color: "#2563eb" };
  }
  return { label: "Major-Axis Region (I_mid < I_eff < I_max)", stability: "stable", color: "#059669" };
}

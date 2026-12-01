import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Play,
  Pause,
  RotateCcw,
  Camera,
  Video,
  Square,
  Sun,
  Moon,
  Monitor,
  Box,
  Maximize2,
  ChevronDown,
  ChevronUp,
  ChevronRight,
  Check,
  BookOpen,
} from "lucide-react";
import {
  PRESETS,
  SatelliteModelType,
  SimParams,
  SimState,
  Vec3,
  checkInertiaPhysical,
  createInitialState,
  rotateVecByQuat,
  stepSimulation,
} from "./physics/rigidBody";
import { SATELLITE_MODELS } from "./components/satelliteModels";
import { LayerVisibility, Viewport3D, Viewport3DHandle } from "./components/Viewport3D";
import { LiveCharts, PlotTimeMode, TelemetryPoint } from "./components/LiveCharts";
import { DocsOverlay } from "./components/DocsOverlay";
import { PolhodeLogo } from "./components/PolhodeLogo";
import {
  ExportFormat,
  GifResolution,
  RecordingSession,
  VideoResolution,
  getSupportedMp4Mime,
  startRecordingSession,
} from "./utils/videoExport";

type ThemePref = "system" | "light" | "dark";
type ViewMode = "split" | "body" | "inertial";
type InitInputMode = "w" | "H";

const VIDEO_RESOLUTIONS: { value: VideoResolution; title: string; sub: string }[] = [
  { value: "1280", title: "1280 px (HD)", sub: "Compact file size" },
  { value: "1920", title: "1920 px (Full HD)", sub: "Ideal for PowerPoint & Keynote" },
  { value: "2560", title: "2560 px (QHD)", sub: "Ultra-sharp Retina lectures" },
  { value: "native", title: "Full Native (100%)", sub: "Exact 1:1 canvas sharpness" },
];

const VIEWPORT_PNG_WIDTHS: { width: number; title: string; sub: string }[] = [
  { width: 1280, title: "1280 px (HD)", sub: "Compact for web & notes" },
  { width: 1920, title: "1920 px (Full HD)", sub: "Ideal for PowerPoint slides" },
  { width: 2560, title: "2560 px (QHD)", sub: "Crisp Retina presentations" },
  { width: 3840, title: "3840 px (4K UHD)", sub: "Print & publication quality" },
];

const POLHODE_DENSITY_TICKS = [2, 4, 6, 8, 12, 16] as const;

const TRAIL_LENGTH_TICKS: { label: string; points: number }[] = [
  { label: "Short", points: 1000 },
  { label: "2×", points: 4000 },
  { label: "4×", points: 8000 },
  { label: "Full", points: Infinity },
];

const ELLIPSOID_SWATCHES: { name: string; hex: string }[] = [
  { name: "White", hex: "#ffffff" },
  { name: "Sky Blue", hex: "#38bdf8" },
  { name: "Light Gray", hex: "#cbd5e1" },
  { name: "Warm Orange", hex: "#fb923c" },
  { name: "Emerald", hex: "#10b981" },
  { name: "Violet", hex: "#8b5cf6" },
  { name: "Rose", hex: "#f43f5e" },
  { name: "Gold", hex: "#eab308" },
];

function getSystemDark(): boolean {
  return window.matchMedia?.("(prefers-color-scheme: dark)").matches ?? false;
}

function readStoredTheme(): ThemePref {
  try {
    const v = localStorage.getItem("color-scheme");
    if (v === "light" || v === "dark") return v;
  } catch {
    // ignore storage errors
  }
  return "system";
}

function applyThemeMeta(pref: ThemePref) {
  const meta = document.querySelector('meta[name="color-scheme"]');
  if (meta) {
    meta.setAttribute("content", pref === "system" ? "light dark" : pref);
  }
  try {
    if (pref === "system") localStorage.removeItem("color-scheme");
    else localStorage.setItem("color-scheme", pref);
  } catch {
    // ignore
  }
}

export const App: React.FC = () => {
  // Start on "Large-Amplitude Polhode" or first preset (Minor Axis Spin)
  const [presetId, setPresetId] = useState<string>(PRESETS[0].id);
  const [params, setParams] = useState<SimParams>(PRESETS[0].params);
  const [satelliteModel, setSatelliteModel] = useState<SatelliteModelType>(
    PRESETS[0].recommendedModel ?? "comms-sat"
  );
  const [openMenu, setOpenMenu] = useState<
    "presets" | "model" | "png" | "record" | "png-body" | "png-inertial" | null
  >(null);
  const [expandedRecordFmt, setExpandedRecordFmt] = useState<ExportFormat | null>(null);
  const [showDocs, setShowDocs] = useState<boolean>(false);
  const menuContainerRef = useRef<HTMLDivElement>(null);
  const recordMenuRef = useRef<HTMLDivElement>(null);
  const bodyPngMenuRef = useRef<HTMLDivElement>(null);
  const inertialPngMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!openMenu) {
      setExpandedRecordFmt(null);
      return;
    }
    const onDocClick = (e: MouseEvent) => {
      const target = e.target as Node;
      const inside =
        menuContainerRef.current?.contains(target) ||
        recordMenuRef.current?.contains(target) ||
        bodyPngMenuRef.current?.contains(target) ||
        inertialPngMenuRef.current?.contains(target);
      if (!inside) {
        setOpenMenu(null);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpenMenu(null);
    };
    document.addEventListener("mousedown", onDocClick);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDocClick);
      document.removeEventListener("keydown", onKey);
    };
  }, [openMenu]);
  const [initInputMode, setInitInputMode] = useState<InitInputMode>("w");

  const [viewMode, setViewMode] = useState<ViewMode>("split");
  const [spaceMode, setSpaceMode] = useState<"H" | "w">(PRESETS[0].recommendedSpace ?? "H");
  const [isPlaying, setIsPlaying] = useState<boolean>(true);
  const [speed, setSpeed] = useState<number>(1.0);
  const [showCharts, setShowCharts] = useState<boolean>(true);
  const [plotMode, setPlotMode] = useState<PlotTimeMode>("full");
  const [simVersion, setSimVersion] = useState<number>(0);

  // Adjustable surface opacities (0–100%) & colors
  const [momentumOpacity, setMomentumOpacity] = useState<number>(0.5);
  const [energyOpacity, setEnergyOpacity] = useState<number>(0.25);
  const [momentumColor, setMomentumColor] = useState<string>("#ffffff");
  const [energyColor, setEnergyColor] = useState<string>("#38bdf8");
  const [densityIdx, setDensityIdx] = useState<number>(1); // Default tick index 1 -> 4 curves/region
  const polhodeDensity = POLHODE_DENSITY_TICKS[densityIdx];
  const [bodyTrailIdx, setBodyTrailIdx] = useState<number>(1); // Default tick index 1 -> 2x (4000 pts)
  const [inertialTrailIdx, setInertialTrailIdx] = useState<number>(1);
  const bodyTrailMaxPoints = TRAIL_LENGTH_TICKS[bodyTrailIdx].points;
  const inertialTrailMaxPoints = TRAIL_LENGTH_TICKS[inertialTrailIdx].points;
  const [visTab, setVisTab] = useState<"body" | "inertial">("body");

  const defaultVisibility: LayerVisibility = {
    activeIntersection: true,
    polhodeFamily: true,
    separatrices: true,
    polhodeArrows: true,
    bodySpacecraft: false,
    principalAxes: true,
    HVector: true,
    wVector: true,
    trail: true,
    spacecraft: true,
    invariablePlane: true,
    inertiaEllipsoid: true,
    axoids: false,
    precessionVectors: false,
    zbTrail: false,
  };
  const [bodyVisibility, setBodyVisibility] = useState<LayerVisibility>(() => ({ ...defaultVisibility }));
  const [inertialVisibility, setInertialVisibility] = useState<LayerVisibility>(() => ({ ...defaultVisibility }));

  // Theme state synced with <meta name="color-scheme">
  const [themePref, setThemePref] = useState<ThemePref>(() => readStoredTheme());
  const [sysDark, setSysDark] = useState<boolean>(() => getSystemDark());
  const isDark = themePref === "dark" || (themePref === "system" && sysDark);

  useEffect(() => {
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = (e: MediaQueryListEvent) => setSysDark(e.matches);
    mq.addEventListener("change", onChange);
    const onStorage = (e: StorageEvent) => {
      if (e.key === "color-scheme") {
        const next: ThemePref = e.newValue === "light" || e.newValue === "dark" ? e.newValue : "system";
        setThemePref(next);
        applyThemeMeta(next);
      }
    };
    window.addEventListener("storage", onStorage);
    return () => {
      mq.removeEventListener("change", onChange);
      window.removeEventListener("storage", onStorage);
    };
  }, []);

  const handleSetTheme = (pref: ThemePref) => {
    setThemePref(pref);
    applyThemeMeta(pref);
  };

  // Simulation refs for 60 FPS loop + full frame history for paused time scrubbing
  const stateRef = useRef<SimState>(createInitialState(params));
  const framesRef = useRef<SimState[]>([stateRef.current]);
  const trailHRef = useRef<Vec3[]>([stateRef.current.H]);
  const trailWRef = useRef<Vec3[]>([stateRef.current.w]);
  const trailHerpRef = useRef<Vec3[]>([rotateVecByQuat(stateRef.current.q, stateRef.current.w)]);
  const trailZbRef = useRef<Vec3[]>([rotateVecByQuat(stateRef.current.q, [0, 0, 1.25])]);
  const trailEndRef = useRef<number | null>(null);
  const historyRef = useRef<TelemetryPoint[]>([
    {
      t: 0,
      w1: stateRef.current.w[0],
      w2: stateRef.current.w[1],
      w3: stateRef.current.w[2],
      T: stateRef.current.T,
      H: stateRef.current.Hmag,
    },
  ]);

  const [uiState, setUiState] = useState<SimState>(stateRef.current);
  const [uiHistory, setUiHistory] = useState<TelemetryPoint[]>(historyRef.current);
  const [scrubIdx, setScrubIdx] = useState<number>(0);
  const [totalFrames, setTotalFrames] = useState<number>(1);

  const bodyViewportRef = useRef<Viewport3DHandle>(null);
  const inertialViewportRef = useRef<Viewport3DHandle>(null);

  const [recordingFormat, setRecordingFormat] = useState<ExportFormat | null>(null);
  const recordingSessionRef = useRef<RecordingSession | null>(null);
  const mp4Supported = useMemo(() => getSupportedMp4Mime() !== null, []);

  const resetSimulation = useCallback((nextParams: SimParams) => {
    const init = createInitialState(nextParams);
    stateRef.current = init;
    framesRef.current = [init];
    trailHRef.current = [init.H];
    trailWRef.current = [init.w];
    trailHerpRef.current = [rotateVecByQuat(init.q, init.w)];
    trailZbRef.current = [rotateVecByQuat(init.q, [0, 0, 1.25])];
    trailEndRef.current = null;
    const pt: TelemetryPoint = {
      t: 0,
      w1: init.w[0],
      w2: init.w[1],
      w3: init.w[2],
      T: init.T,
      H: init.Hmag,
    };
    historyRef.current = [pt];
    setUiState(init);
    setUiHistory([pt]);
    setScrubIdx(0);
    setTotalFrames(1);
    setSimVersion((v) => v + 1);
  }, []);

  const handleTogglePlay = () => {
    setIsPlaying((prev) => {
      const nextPlay = !prev;
      if (!nextPlay) {
        // Entering pause: sync scrubber to latest computed frame
        const n = framesRef.current.length;
        setTotalFrames(n);
        setScrubIdx(n - 1);
        trailEndRef.current = null;
      } else {
        // Resuming play: if scrubbed to an earlier instant, continue cleanly from there
        if (trailEndRef.current !== null && trailEndRef.current < framesRef.current.length) {
          const cut = trailEndRef.current;
          framesRef.current = framesRef.current.slice(0, cut);
          trailHRef.current = trailHRef.current.slice(0, cut);
          trailWRef.current = trailWRef.current.slice(0, cut);
          trailHerpRef.current = trailHerpRef.current.slice(0, cut);
          trailZbRef.current = trailZbRef.current.slice(0, cut);
          const tCut = framesRef.current[cut - 1].t;
          historyRef.current = historyRef.current.filter((p) => p.t <= tCut + 1e-6);
          setUiHistory([...historyRef.current]);
          setTotalFrames(cut);
        }
        trailEndRef.current = null;
      }
      return nextPlay;
    });
  };

  const handleScrub = (idx: number) => {
    const clamped = Math.max(0, Math.min(framesRef.current.length - 1, idx));
    const st = framesRef.current[clamped];
    if (!st) return;
    stateRef.current = st;
    trailEndRef.current = clamped + 1;
    setScrubIdx(clamped);
    setUiState(st);
  };

  const isPlayingRef = useRef(isPlaying);
  isPlayingRef.current = isPlaying;
  const speedRef = useRef(speed);
  speedRef.current = speed;
  const paramsRef = useRef(params);
  paramsRef.current = params;

  useEffect(() => {
    let rafId = 0;
    let lastTime = performance.now();
    let uiTimer = 0;

    const tick = (now: number) => {
      rafId = requestAnimationFrame(tick);
      const rawDt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;

      if (!isPlayingRef.current) return;

      const dt = rawDt * speedRef.current;
      const next = stepSimulation(stateRef.current, paramsRef.current, dt, 16);
      stateRef.current = next;

      framesRef.current.push(next);
      trailHRef.current.push(next.H);
      trailWRef.current.push(next.w);
      trailHerpRef.current.push(rotateVecByQuat(next.q, next.w));
      trailZbRef.current.push(rotateVecByQuat(next.q, [0, 0, 1.25]));
      // Keep full computed history (high safety cap of 60,000 pts ~ 16 min at 60 FPS)
      if (framesRef.current.length > 60000) framesRef.current.shift();
      if (trailHRef.current.length > 60000) trailHRef.current.shift();
      if (trailWRef.current.length > 60000) trailWRef.current.shift();
      if (trailHerpRef.current.length > 60000) trailHerpRef.current.shift();
      if (trailZbRef.current.length > 60000) trailZbRef.current.shift();

      historyRef.current.push({
        t: next.t,
        w1: next.w[0],
        w2: next.w[1],
        w3: next.w[2],
        T: next.T,
        H: next.Hmag,
      });

      // Keep full 0 -> t history high-resolution (decimate 2x only above 8000 samples)
      if (historyRef.current.length > 8000) {
        const compacted: TelemetryPoint[] = [];
        for (let i = 0; i < historyRef.current.length; i += 2) {
          compacted.push(historyRef.current[i]);
        }
        historyRef.current = compacted;
      }

      uiTimer += rawDt;
      if (uiTimer >= 0.05) {
        uiTimer = 0;
        setUiState(next);
        setUiHistory([...historyRef.current]);
        setTotalFrames(framesRef.current.length);
        setScrubIdx(framesRef.current.length - 1);
      }
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, []);

  const syncDissipationVisibility = (prevGamma: number, nextGamma: number) => {
    const wasDiss = prevGamma > 1e-6;
    const isDiss = nextGamma > 1e-6;
    if (wasDiss !== isDiss) {
      setBodyVisibility((v) => ({
        ...v,
        separatrices: !isDiss,
      }));
    }
  };

  const handlePresetChange = (id: string) => {
    const found = PRESETS.find((p) => p.id === id);
    if (!found) return;
    syncDissipationVisibility(params.gamma, found.params.gamma);
    setPresetId(id);
    setParams(found.params);
    if (found.recommendedSpace) setSpaceMode(found.recommendedSpace);
    if (found.recommendedModel) setSatelliteModel(found.recommendedModel);
    resetSimulation(found.params);
    // Auto zoom-to-fit both viewports on the next frame after new preset state mounts
    requestAnimationFrame(() => {
      bodyViewportRef.current?.zoomToFit();
      inertialViewportRef.current?.zoomToFit();
    });
  };

  const updateInertia = (axis: 0 | 1 | 2, val: number) => {
    const safeVal = Math.max(0.1, Math.min(5.0, val));
    const nextI: Vec3 = [...params.I];
    nextI[axis] = safeVal;
    const nextParams: SimParams = { ...params, I: nextI };
    setPresetId("custom");
    setParams(nextParams);
    resetSimulation(nextParams);
  };

  const updateInitialComponent = (axis: 0 | 1 | 2, val: number) => {
    const nextW0: Vec3 = [...params.w0];
    if (initInputMode === "w") {
      nextW0[axis] = val;
    } else {
      nextW0[axis] = val / params.I[axis];
    }
    const nextParams: SimParams = { ...params, w0: nextW0 };
    setPresetId("custom");
    setParams(nextParams);
    resetSimulation(nextParams);
  };

  const updateGamma = (val: number) => {
    const nextGamma = Math.max(0, val);
    syncDissipationVisibility(params.gamma, nextGamma);
    setParams((prev) => ({ ...prev, gamma: nextGamma }));
  };

  const toggleBodyLayer = (key: keyof LayerVisibility) => {
    setBodyVisibility((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const toggleInertialLayer = (key: keyof LayerVisibility) => {
    setInertialVisibility((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleExportPNG = (scale = 1, label = "1x") => {
    setOpenMenu(null);
    if (viewMode === "split") {
      const cBody = bodyViewportRef.current?.captureHiResCanvas(scale);
      const cInert = inertialViewportRef.current?.captureHiResCanvas(scale);
      if (cBody && cInert) {
        const out = document.createElement("canvas");
        out.width = cBody.width + cInert.width;
        out.height = Math.max(cBody.height, cInert.height);
        const ctx = out.getContext("2d")!;
        ctx.drawImage(cBody, 0, 0);
        ctx.drawImage(cInert, cBody.width, 0);
        const a = document.createElement("a");
        a.href = out.toDataURL("image/png");
        a.download = `polhode_studio_${presetId}_${label}.png`;
        a.click();
      }
    } else if (viewMode === "body") {
      bodyViewportRef.current?.exportPNG(`polhode_body_${spaceMode}_${presetId}_${label}.png`, scale);
    } else {
      inertialViewportRef.current?.exportPNG(`polhode_inertial_${presetId}_${label}.png`, scale);
    }
  };

  const handleExportPNGAtWidth = (targetWidth: number) => {
    setOpenMenu(null);
    if (viewMode === "split") {
      const halfW = Math.round(targetWidth / 2);
      const cBody = bodyViewportRef.current?.captureCanvasAtWidth(halfW);
      const cInert = inertialViewportRef.current?.captureCanvasAtWidth(targetWidth - halfW);
      if (cBody && cInert) {
        const out = document.createElement("canvas");
        out.width = cBody.width + cInert.width;
        out.height = Math.max(cBody.height, cInert.height);
        const ctx = out.getContext("2d")!;
        ctx.drawImage(cBody, 0, 0);
        ctx.drawImage(cInert, cBody.width, 0);
        const a = document.createElement("a");
        a.href = out.toDataURL("image/png");
        a.download = `polhode_studio_${presetId}_${targetWidth}px.png`;
        a.click();
      }
    } else if (viewMode === "body") {
      bodyViewportRef.current?.exportPNGAtWidth(
        `polhode_body_${spaceMode}_${presetId}_${targetWidth}px.png`,
        targetWidth
      );
    } else {
      inertialViewportRef.current?.exportPNGAtWidth(
        `polhode_inertial_${presetId}_${targetWidth}px.png`,
        targetWidth
      );
    }
  };

  const viewModeRef = useRef(viewMode);
  viewModeRef.current = viewMode;

  const handleStartRecording = (
    format: ExportFormat,
    gifResolution: GifResolution = "1440",
    videoResolution: VideoResolution = "native"
  ) => {
    setOpenMenu(null);
    setExpandedRecordFmt(null);

    // If currently paused, resume playback cleanly FIRST so the scrubber bar hides
    // and viewport canvases settle at their exact recording dimensions before starting!
    if (!isPlaying) {
      handleTogglePlay();
    }

    const begin = () => {
      const getCanvases = (): HTMLCanvasElement[] => {
        // Force a fresh synchronous WebGL render so every checked element is guaranteed up-to-date
        if (viewModeRef.current !== "inertial") bodyViewportRef.current?.renderNow();
        if (viewModeRef.current !== "body") inertialViewportRef.current?.renderNow();

        const cBody = bodyViewportRef.current?.getCanvas();
        const cInert = inertialViewportRef.current?.getCanvas();
        if (viewModeRef.current === "split") {
          return [cBody, cInert].filter((c): c is HTMLCanvasElement => Boolean(c));
        }
        if (viewModeRef.current === "inertial") return cInert ? [cInert] : [];
        return cBody ? [cBody] : [];
      };

      const resTag = format === "gif" ? gifResolution : videoResolution;
      const suffix = resTag === "native" ? "_native" : `_${resTag}px`;
      const session = startRecordingSession(
        format,
        getCanvases,
        `polhode_animation_${presetId}${suffix}`,
        () => {
          recordingSessionRef.current = null;
          setRecordingFormat(null);
        },
        gifResolution,
        videoResolution
      );
      if (session) {
        recordingSessionRef.current = session;
        setRecordingFormat(format);
      }
    };

    // Wait one animation frame after state update so ResizeObserver & WebGL finish settling
    requestAnimationFrame(() => requestAnimationFrame(begin));
  };

  const handleStopRecording = () => {
    recordingSessionRef.current?.stop();
  };

  const physicalCheck = useMemo(() => checkInertiaPhysical(params.I), [params.I]);
  const H0Display: Vec3 = [
    params.I[0] * params.w0[0],
    params.I[1] * params.w0[1],
    params.I[2] * params.w0[2],
  ];

  const axisMeta: {
    idx: 0 | 1 | 2;
    inertiaName: string;
    axisSub: string;
    wName: string;
    hSub: string;
    color: string;
  }[] = [
    { idx: 0, inertiaName: "A", axisSub: "x", wName: "p", hSub: "x", color: "#2563eb" },
    { idx: 1, inertiaName: "B", axisSub: "y", wName: "q", hSub: "y", color: "#dc2626" },
    { idx: 2, inertiaName: "C", axisSub: "z", wName: "r", hSub: "z", color: "#059669" },
  ];

  return (
    <div className="app-shell">
      {/* Top Toolbar */}
      <header className="topbar">
        <div className="brand">
          <PolhodeLogo size={25} />
          <span className="brand-wordmark">
            Polhode <span className="brand-studio">Studio</span>
          </span>
        </div>

        <div className="toolbar-group" ref={menuContainerRef}>
          {/* Compact Presets Dropdown */}
          <div className="menu-wrap">
            <button
              type="button"
              className="btn"
              aria-haspopup="menu"
              aria-expanded={openMenu === "presets"}
              onClick={() => setOpenMenu((m) => (m === "presets" ? null : "presets"))}
            >
              <span>Presets</span>
              <ChevronDown size={13} />
            </button>
            {openMenu === "presets" && (
              <div className="menu-popover" role="menu">
                {PRESETS.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    role="menuitem"
                    className={`menu-item ${presetId === p.id ? "active" : ""}`}
                    onClick={() => {
                      handlePresetChange(p.id);
                      setOpenMenu(null);
                    }}
                  >
                    <div>
                      <div className="menu-item-title">{p.name}</div>
                      <div className="menu-item-sub">{p.subtitle}</div>
                    </div>
                    {presetId === p.id && <Check size={14} color="var(--brand)" style={{ flexShrink: 0, marginTop: 2 }} />}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Compact Model Dropdown */}
          <div className="menu-wrap">
            <button
              type="button"
              className="btn"
              aria-haspopup="menu"
              aria-expanded={openMenu === "model"}
              onClick={() => setOpenMenu((m) => (m === "model" ? null : "model"))}
            >
              <span>Model</span>
              <ChevronDown size={13} />
            </button>
            {openMenu === "model" && (
              <div
                className="menu-popover"
                role="menu"
                style={{ minWidth: "max-content", maxWidth: "none" }}
              >
                {SATELLITE_MODELS.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    role="menuitem"
                    className={`menu-item ${satelliteModel === m.id ? "active" : ""}`}
                    style={{ alignItems: "center", whiteSpace: "nowrap" }}
                    onClick={() => {
                      setSatelliteModel(m.id);
                      setOpenMenu(null);
                    }}
                  >
                    <div className="menu-item-title">{m.label}</div>
                    {satelliteModel === m.id && <Check size={14} color="var(--brand)" style={{ flexShrink: 0 }} />}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="segmented" role="group" aria-label="Viewport Layout" style={{ marginLeft: 28 }}>
            <button className={viewMode === "split" ? "active" : ""} onClick={() => setViewMode("split")}>
              Split 3D
            </button>
            <button
              className={viewMode === "body" ? "active" : ""}
              onClick={() => {
                setViewMode("body");
                setVisTab("body");
              }}
            >
              Body Frame
            </button>
            <button
              className={viewMode === "inertial" ? "active" : ""}
              onClick={() => {
                setViewMode("inertial");
                setVisTab("inertial");
              }}
            >
              Inertial Frame
            </button>
          </div>
        </div>

        <div className="toolbar-group toolbar-island">
          <button
            className="btn btn-primary"
            onClick={handleTogglePlay}
            title={isPlaying ? "Pause simulation" : "Play simulation"}
          >
            {isPlaying ? <Pause size={14} /> : <Play size={14} />}
            {isPlaying ? "Pause" : "Play"}
          </button>

          <button className="btn" onClick={() => resetSimulation(params)} title="Reset simulation">
            <RotateCcw size={14} />
            Reset
          </button>
        </div>

        <div className="toolbar-group toolbar-island" ref={recordMenuRef}>
          <div className="menu-wrap">
            <button
              type="button"
              className="btn"
              aria-haspopup="menu"
              aria-expanded={openMenu === "png"}
              onClick={() => setOpenMenu((m) => (m === "png" ? null : "png"))}
              title="Export PNG figure at selected resolution"
            >
              <Camera size={14} />
              <span>PNG</span>
              <ChevronDown size={12} />
            </button>
            {openMenu === "png" && (
              <div className="menu-popover" role="menu" style={{ right: 0, left: "auto", minWidth: 220 }}>
                <div className="menu-section-label">Pixel Width</div>
                {VIEWPORT_PNG_WIDTHS.map((opt) => (
                  <button
                    key={opt.width}
                    type="button"
                    role="menuitem"
                    className="menu-item"
                    onClick={() => handleExportPNGAtWidth(opt.width)}
                  >
                    <div>
                      <div className="menu-item-title">{opt.title}</div>
                      <div className="menu-item-sub">{opt.sub}</div>
                    </div>
                  </button>
                ))}
                <div className="menu-section-label menu-section-divider">Screen Scale</div>
                <button
                  type="button"
                  role="menuitem"
                  className="menu-item"
                  onClick={() => handleExportPNG(1, "1x")}
                >
                  <div>
                    <div className="menu-item-title">Standard (1× Native)</div>
                    <div className="menu-item-sub">Current screen resolution</div>
                  </div>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="menu-item"
                  onClick={() => handleExportPNG(2, "2x")}
                >
                  <div>
                    <div className="menu-item-title">High-Res (2× Supersampled)</div>
                    <div className="menu-item-sub">Crisp for PowerPoint slides</div>
                  </div>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="menu-item"
                  onClick={() => handleExportPNG(3, "3x")}
                >
                  <div>
                    <div className="menu-item-title">Ultra-HD (3× Supersampled)</div>
                    <div className="menu-item-sub">Publication / print quality</div>
                  </div>
                </button>
              </div>
            )}
          </div>

          {recordingFormat ? (
            <button
              className="btn btn-danger"
              onClick={handleStopRecording}
              title={`Stop ${recordingFormat.toUpperCase()} recording and download`}
            >
              <Square size={13} />
              Stop ({recordingFormat.toUpperCase()})
            </button>
          ) : (
            <div className="menu-wrap">
              <button
                type="button"
                className="btn"
                aria-haspopup="menu"
                aria-expanded={openMenu === "record"}
                onClick={() => setOpenMenu((m) => (m === "record" ? null : "record"))}
                title="Record animation (MP4, GIF, or WebM)"
              >
                <Video size={14} />
                <span>Record</span>
                <ChevronDown size={12} />
              </button>
              {openMenu === "record" && (
                <div className="menu-popover" role="menu" style={{ right: 0, left: "auto", minWidth: 240 }}>
                  <button
                    type="button"
                    role="menuitem"
                    className={`menu-item ${expandedRecordFmt === "mp4" ? "active" : ""}`}
                    style={{ alignItems: "center", opacity: mp4Supported ? 1 : 0.45 }}
                    onClick={() => setExpandedRecordFmt((f) => (f === "mp4" ? null : "mp4"))}
                    disabled={!mp4Supported}
                  >
                    <div>
                      <div className="menu-item-title">MP4 Video (H.264)</div>
                      <div className="menu-item-sub">
                        {mp4Supported ? "Choose target resolution" : "Not supported in this browser"}
                      </div>
                    </div>
                    {mp4Supported && (
                      <ChevronRight
                        size={14}
                        style={{
                          flexShrink: 0,
                          transform: expandedRecordFmt === "mp4" ? "rotate(90deg)" : "none",
                          transition: "transform 0.12s",
                        }}
                      />
                    )}
                  </button>
                  {mp4Supported && expandedRecordFmt === "mp4" && (
                    <div
                      style={{
                        marginLeft: 10,
                        paddingLeft: 8,
                        borderLeft: "2px solid var(--border)",
                        display: "flex",
                        flexDirection: "column",
                        gap: 2,
                      }}
                    >
                      {VIDEO_RESOLUTIONS.map((opt) => (
                        <button
                          key={opt.value}
                          type="button"
                          role="menuitem"
                          className="menu-item"
                          onClick={() => handleStartRecording("mp4", "1440", opt.value)}
                        >
                          <div>
                            <div className="menu-item-title">{opt.title}</div>
                            <div className="menu-item-sub">{opt.sub}</div>
                          </div>
                        </button>
                      ))}
                    </div>
                  )}

                  <button
                    type="button"
                    role="menuitem"
                    className={`menu-item ${expandedRecordFmt === "gif" ? "active" : ""}`}
                    style={{ alignItems: "center" }}
                    onClick={() => setExpandedRecordFmt((f) => (f === "gif" ? null : "gif"))}
                  >
                    <div>
                      <div className="menu-item-title">Animated GIF (Looping)</div>
                      <div className="menu-item-sub">Choose target resolution</div>
                    </div>
                    <ChevronRight
                      size={14}
                      style={{
                        flexShrink: 0,
                        transform: expandedRecordFmt === "gif" ? "rotate(90deg)" : "none",
                        transition: "transform 0.12s",
                      }}
                    />
                  </button>
                  {expandedRecordFmt === "gif" && (
                    <div
                      style={{
                        marginLeft: 10,
                        paddingLeft: 8,
                        borderLeft: "2px solid var(--border)",
                        display: "flex",
                        flexDirection: "column",
                        gap: 2,
                      }}
                    >
                      <button
                        type="button"
                        role="menuitem"
                        className="menu-item"
                        onClick={() => handleStartRecording("gif", "960")}
                      >
                        <div>
                          <div className="menu-item-title">Standard (960 px)</div>
                          <div className="menu-item-sub">Smallest file size</div>
                        </div>
                      </button>
                      <button
                        type="button"
                        role="menuitem"
                        className="menu-item"
                        onClick={() => handleStartRecording("gif", "1440")}
                      >
                        <div>
                          <div className="menu-item-title">HD (1440 px)</div>
                          <div className="menu-item-sub">Crisp for PowerPoint slides</div>
                        </div>
                      </button>
                      <button
                        type="button"
                        role="menuitem"
                        className="menu-item"
                        onClick={() => handleStartRecording("gif", "native")}
                      >
                        <div>
                          <div className="menu-item-title">Full Native (100%)</div>
                          <div className="menu-item-sub">Maximum canvas sharpness</div>
                        </div>
                      </button>
                    </div>
                  )}

                  <button
                    type="button"
                    role="menuitem"
                    className={`menu-item ${expandedRecordFmt === "webm" ? "active" : ""}`}
                    style={{ alignItems: "center" }}
                    onClick={() => setExpandedRecordFmt((f) => (f === "webm" ? null : "webm"))}
                  >
                    <div>
                      <div className="menu-item-title">WebM Video (VP9)</div>
                      <div className="menu-item-sub">Choose target resolution</div>
                    </div>
                    <ChevronRight
                      size={14}
                      style={{
                        flexShrink: 0,
                        transform: expandedRecordFmt === "webm" ? "rotate(90deg)" : "none",
                        transition: "transform 0.12s",
                      }}
                    />
                  </button>
                  {expandedRecordFmt === "webm" && (
                    <div
                      style={{
                        marginLeft: 10,
                        paddingLeft: 8,
                        borderLeft: "2px solid var(--border)",
                        display: "flex",
                        flexDirection: "column",
                        gap: 2,
                      }}
                    >
                      {VIDEO_RESOLUTIONS.map((opt) => (
                        <button
                          key={opt.value}
                          type="button"
                          role="menuitem"
                          className="menu-item"
                          onClick={() => handleStartRecording("webm", "1440", opt.value)}
                        >
                          <div>
                            <div className="menu-item-title">{opt.title}</div>
                            <div className="menu-item-sub">{opt.sub}</div>
                          </div>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        <div className="toolbar-group">
          <button
            type="button"
            className="btn"
            onClick={() => setShowDocs(true)}
            title="Open Theory & Mathematical Documentation"
          >
            <BookOpen size={14} />
            Docs
          </button>

          <div className="segmented" role="group" aria-label="Color Theme">
            <button
              className={themePref === "light" ? "active" : ""}
              onClick={() => handleSetTheme("light")}
              title="Light Theme (best for PowerPoint exports)"
              aria-label="Light Theme"
            >
              <Sun size={13} />
            </button>
            <button
              className={themePref === "system" ? "active" : ""}
              onClick={() => handleSetTheme("system")}
              title="Follow System Theme"
              aria-label="System Theme"
            >
              <Monitor size={13} />
            </button>
            <button
              className={themePref === "dark" ? "active" : ""}
              onClick={() => handleSetTheme("dark")}
              title="Dark Theme (best for classroom projection)"
              aria-label="Dark Theme"
            >
              <Moon size={13} />
            </button>
          </div>
        </div>
      </header>

      {/* Main Workspace */}
      <div className="workspace">
        {/* Left Controls Sidebar */}
        <aside className="sidebar">
          {/* Principal Moments of Inertia */}
          <section className="panel-section">
            <div className="section-header">
              <span>Principal Inertia Tensor</span>
            </div>
            {!physicalCheck.valid && <div className="warning-banner">{physicalCheck.message}</div>}
            {axisMeta.map(({ idx, inertiaName, axisSub, color }) => (
              <div className="slider-row" key={idx}>
                <div className="slider-label-row">
                  <span style={{ color }}>
                    {inertiaName} — Axis {axisSub.toUpperCase()}<sub>b</sub>
                  </span>
                </div>
                <div className="slider-controls">
                  <input
                    type="range"
                    min={0.2}
                    max={4.0}
                    step={0.05}
                    value={params.I[idx]}
                    onChange={(e) => updateInertia(idx, parseFloat(e.target.value))}
                  />
                  <input
                    type="number"
                    className="num-input"
                    min={0.1}
                    max={5.0}
                    step={0.05}
                    value={Number(params.I[idx].toFixed(2))}
                    onChange={(e) => updateInertia(idx, parseFloat(e.target.value) || 0.2)}
                  />
                </div>
              </div>
            ))}
          </section>

          {/* Initial Angular Velocity / Angular Momentum */}
          <section className="panel-section">
            <div className="section-header">
              <span>Initial State</span>
              <div className="segmented" style={{ padding: 2 }}>
                <button
                  className={initInputMode === "w" ? "active" : ""}
                  onClick={() => setInitInputMode("w")}
                  style={{ fontSize: 11.5, padding: "3px 14px", minWidth: 48 }}
                >
                  ω₀
                </button>
                <button
                  className={initInputMode === "H" ? "active" : ""}
                  onClick={() => setInitInputMode("H")}
                  style={{ fontSize: 11.5, padding: "3px 14px", minWidth: 48 }}
                >
                  H₀
                </button>
              </div>
            </div>

            {axisMeta.map(({ idx, wName, hSub, color }) => {
              const curVal = initInputMode === "w" ? params.w0[idx] : H0Display[idx];
              const maxVal = initInputMode === "w" ? 2.5 : 4.5;
              return (
                <div className="slider-row" key={idx}>
                  <div className="slider-label-row">
                    <span style={{ color }}>
                      {initInputMode === "w" ? (
                        <>{wName}(0)</>
                      ) : (
                        <>H<sub>{hSub}</sub>(0)</>
                      )}
                    </span>
                    <span style={{ fontSize: 10.5, color: "var(--text-secondary)" }}>
                      {initInputMode === "w" ? (
                        <>H<sub>{hSub}</sub>={H0Display[idx].toFixed(2)}</>
                      ) : (
                        <>{wName}={params.w0[idx].toFixed(2)}</>
                      )}
                    </span>
                  </div>
                  <div className="slider-controls">
                    <input
                      type="range"
                      min={-maxVal}
                      max={maxVal}
                      step={0.02}
                      value={curVal}
                      onChange={(e) => updateInitialComponent(idx, parseFloat(e.target.value))}
                    />
                    <input
                      type="number"
                      className="num-input"
                      step={0.02}
                      value={Number(curVal.toFixed(2))}
                      onChange={(e) => updateInitialComponent(idx, parseFloat(e.target.value) || 0)}
                    />
                  </div>
                </div>
              );
            })}
          </section>

          {/* Dissipation */}
          <section className="panel-section">
            <div className="section-header">
              <span>Dissipation</span>
            </div>
            <div className="slider-row">
              <div className="slider-label-row">
                <span>Internal Dissipation γ</span>
                <span style={{ color: "var(--purple)" }}>{params.gamma.toFixed(3)}</span>
              </div>
              <div className="slider-controls">
                <input
                  type="range"
                  min={0}
                  max={0.25}
                  step={0.005}
                  value={params.gamma}
                  onChange={(e) => updateGamma(parseFloat(e.target.value))}
                />
              </div>
            </div>
          </section>

          {/* Playback Speed */}
          <section className="panel-section">
            <div className="section-header">
              <span>Playback Speed</span>
            </div>
            <div className="slider-row">
              <div className="slider-label-row">
                <span>Simulation Rate</span>
                <span>{speed.toFixed(1)}×</span>
              </div>
              <div className="slider-controls">
                <input
                  type="range"
                  min={0.1}
                  max={3.0}
                  step={0.1}
                  value={speed}
                  onChange={(e) => setSpeed(parseFloat(e.target.value))}
                />
              </div>
            </div>
          </section>

          {/* Visible Elements (Two Tabs: Body Frame & Inertial Frame with independent toggles) */}
          <section className="panel-section">
            <div className="section-header">
              <span>Visible Elements</span>
            </div>

            <div className="segmented vis-tabs" role="tablist" aria-label="Visible Elements Frame">
              <button
                type="button"
                role="tab"
                aria-selected={visTab === "body"}
                className={visTab === "body" ? "active" : ""}
                onClick={() => setVisTab("body")}
              >
                Body Frame
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={visTab === "inertial"}
                className={visTab === "inertial" ? "active" : ""}
                onClick={() => setVisTab("inertial")}
              >
                Inertial Frame
              </button>
            </div>

            {visTab === "body" ? (
              <>
                <div className="slider-row">
                  <div className="slider-label-row">
                    <span>{spaceMode === "H" ? "Momentum Sphere" : "H-Ellipsoid"}</span>
                    <span>{Math.round(momentumOpacity * 100)}%</span>
                  </div>
                  <div className="slider-controls">
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.01}
                      value={momentumOpacity}
                      onChange={(e) => setMomentumOpacity(parseFloat(e.target.value))}
                    />
                  </div>
                  <div className="swatch-row" aria-label="Momentum surface color presets">
                    {ELLIPSOID_SWATCHES.map((sw) => (
                      <button
                        key={sw.hex}
                        type="button"
                        className={`swatch-btn ${momentumColor.toLowerCase() === sw.hex ? "active" : ""}`}
                        style={{ background: sw.hex }}
                        title={sw.name}
                        aria-label={sw.name}
                        onClick={() => setMomentumColor(sw.hex)}
                      />
                    ))}
                    <input
                      type="color"
                      className="color-input-swatch"
                      value={momentumColor}
                      onChange={(e) => setMomentumColor(e.target.value)}
                      title="Custom color"
                      aria-label="Custom momentum surface color"
                    />
                  </div>
                </div>

                <div className="slider-row">
                  <div className="slider-label-row">
                    <span>Energy Ellipsoid</span>
                    <span>{Math.round(energyOpacity * 100)}%</span>
                  </div>
                  <div className="slider-controls">
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.01}
                      value={energyOpacity}
                      onChange={(e) => setEnergyOpacity(parseFloat(e.target.value))}
                    />
                  </div>
                  <div className="swatch-row" aria-label="Energy ellipsoid color presets">
                    {ELLIPSOID_SWATCHES.map((sw) => (
                      <button
                        key={sw.hex}
                        type="button"
                        className={`swatch-btn ${energyColor.toLowerCase() === sw.hex ? "active" : ""}`}
                        style={{ background: sw.hex }}
                        title={sw.name}
                        aria-label={sw.name}
                        onClick={() => setEnergyColor(sw.hex)}
                      />
                    ))}
                    <input
                      type="color"
                      className="color-input-swatch"
                      value={energyColor}
                      onChange={(e) => setEnergyColor(e.target.value)}
                      title="Custom color"
                      aria-label="Custom energy ellipsoid color"
                    />
                  </div>
                </div>

                <div className="slider-row">
                  <div className="slider-label-row">
                    <span>{params.gamma > 1e-6 ? "Dissipative Spirals" : "Polhodes per Region"}</span>
                    <span>{polhodeDensity}</span>
                  </div>
                  <div className="slider-controls">
                    <input
                      type="range"
                      min={0}
                      max={POLHODE_DENSITY_TICKS.length - 1}
                      step={1}
                      list="polhode-density-ticks"
                      value={densityIdx}
                      onChange={(e) => setDensityIdx(parseInt(e.target.value, 10))}
                    />
                    <datalist id="polhode-density-ticks">
                      {POLHODE_DENSITY_TICKS.map((n, i) => (
                        <option key={n} value={i} label={String(n)} />
                      ))}
                    </datalist>
                  </div>
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      fontSize: 9.5,
                      color: "var(--text-secondary)",
                      padding: "0 3px",
                      fontVariantNumeric: "tabular-nums",
                    }}
                  >
                    {POLHODE_DENSITY_TICKS.map((n) => (
                      <span key={n} style={{ fontWeight: n === polhodeDensity ? 700 : 400 }}>
                        {n}
                      </span>
                    ))}
                  </div>
                </div>

                <div className="slider-row">
                  <div className="slider-label-row">
                    <span>Trail Length</span>
                    <span>{TRAIL_LENGTH_TICKS[bodyTrailIdx].label}</span>
                  </div>
                  <div className="slider-controls">
                    <input
                      type="range"
                      min={0}
                      max={TRAIL_LENGTH_TICKS.length - 1}
                      step={1}
                      list="body-trail-length-ticks"
                      value={bodyTrailIdx}
                      onChange={(e) => setBodyTrailIdx(parseInt(e.target.value, 10))}
                    />
                    <datalist id="body-trail-length-ticks">
                      {TRAIL_LENGTH_TICKS.map((t, i) => (
                        <option key={t.label} value={i} label={t.label} />
                      ))}
                    </datalist>
                  </div>
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      fontSize: 9.5,
                      color: "var(--text-secondary)",
                      padding: "0 3px",
                    }}
                  >
                    {TRAIL_LENGTH_TICKS.map((t, i) => (
                      <span key={t.label} style={{ fontWeight: i === bodyTrailIdx ? 700 : 400 }}>
                        {t.label}
                      </span>
                    ))}
                  </div>
                </div>

                <div className="toggle-grid" style={{ marginTop: 2 }}>
                  <label className="toggle-item">
                    <input
                      type="checkbox"
                      checked={bodyVisibility.HVector}
                      onChange={() => toggleBodyLayer("HVector")}
                    />
                    <span>H Vector</span>
                  </label>
                  <label className="toggle-item">
                    <input
                      type="checkbox"
                      checked={bodyVisibility.wVector}
                      onChange={() => toggleBodyLayer("wVector")}
                    />
                    <span>ω Vector</span>
                  </label>
                  <label className="toggle-item">
                    <input
                      type="checkbox"
                      checked={bodyVisibility.trail}
                      onChange={() => toggleBodyLayer("trail")}
                    />
                    <span>Motion Trail</span>
                  </label>
                  <label className="toggle-item">
                    <input
                      type="checkbox"
                      checked={bodyVisibility.principalAxes}
                      onChange={() => toggleBodyLayer("principalAxes")}
                    />
                    <span>Axes</span>
                  </label>
                  <label className="toggle-item">
                    <input
                      type="checkbox"
                      checked={bodyVisibility.activeIntersection}
                      onChange={() => toggleBodyLayer("activeIntersection")}
                    />
                    <span>Intersection</span>
                  </label>
                  <label className="toggle-item">
                    <input
                      type="checkbox"
                      checked={bodyVisibility.polhodeFamily}
                      onChange={() => toggleBodyLayer("polhodeFamily")}
                    />
                    <span>{params.gamma > 1e-6 ? "Dissip. Spirals" : "Polhode Family"}</span>
                  </label>
                  <label className="toggle-item">
                    <input
                      type="checkbox"
                      checked={bodyVisibility.separatrices}
                      onChange={() => toggleBodyLayer("separatrices")}
                    />
                    <span>Separatrices</span>
                  </label>
                  <label
                    className="toggle-item"
                    title="Circulation direction arrows along polhodes & separatrices"
                  >
                    <input
                      type="checkbox"
                      checked={bodyVisibility.polhodeArrows}
                      onChange={() => toggleBodyLayer("polhodeArrows")}
                    />
                    <span>Flow Arrows</span>
                  </label>
                  <label
                    className="toggle-item"
                    title="Show 3D satellite model fixed in the body frame"
                  >
                    <input
                      type="checkbox"
                      checked={bodyVisibility.bodySpacecraft}
                      onChange={() => toggleBodyLayer("bodySpacecraft")}
                    />
                    <span>3D Satellite</span>
                  </label>
                </div>
              </>
            ) : (
              <>
                <div className="slider-row">
                  <div className="slider-label-row">
                    <span>Trail Length</span>
                    <span>{TRAIL_LENGTH_TICKS[inertialTrailIdx].label}</span>
                  </div>
                  <div className="slider-controls">
                    <input
                      type="range"
                      min={0}
                      max={TRAIL_LENGTH_TICKS.length - 1}
                      step={1}
                      list="inertial-trail-length-ticks"
                      value={inertialTrailIdx}
                      onChange={(e) => setInertialTrailIdx(parseInt(e.target.value, 10))}
                    />
                    <datalist id="inertial-trail-length-ticks">
                      {TRAIL_LENGTH_TICKS.map((t, i) => (
                        <option key={t.label} value={i} label={t.label} />
                      ))}
                    </datalist>
                  </div>
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      fontSize: 9.5,
                      color: "var(--text-secondary)",
                      padding: "0 3px",
                    }}
                  >
                    {TRAIL_LENGTH_TICKS.map((t, i) => (
                      <span key={t.label} style={{ fontWeight: i === inertialTrailIdx ? 700 : 400 }}>
                        {t.label}
                      </span>
                    ))}
                  </div>
                </div>

                <div className="toggle-grid" style={{ marginTop: 2 }}>
                  <label className="toggle-item">
                    <input
                      type="checkbox"
                      checked={inertialVisibility.HVector}
                      onChange={() => toggleInertialLayer("HVector")}
                    />
                    <span>H Vector</span>
                  </label>
                  <label className="toggle-item">
                    <input
                      type="checkbox"
                      checked={inertialVisibility.wVector}
                      onChange={() => toggleInertialLayer("wVector")}
                    />
                    <span>ω Vector</span>
                  </label>
                  <label className="toggle-item">
                    <input
                      type="checkbox"
                      checked={inertialVisibility.trail}
                      onChange={() => toggleInertialLayer("trail")}
                    />
                    <span>Motion Trail</span>
                  </label>
                  <label className="toggle-item">
                    <input
                      type="checkbox"
                      checked={inertialVisibility.principalAxes}
                      onChange={() => toggleInertialLayer("principalAxes")}
                    />
                    <span>Axes</span>
                  </label>
                  <label className="toggle-item">
                    <input
                      type="checkbox"
                      checked={inertialVisibility.spacecraft}
                      onChange={() => toggleInertialLayer("spacecraft")}
                    />
                    <span>3D Satellite</span>
                  </label>
                  <label className="toggle-item">
                    <input
                      type="checkbox"
                      checked={inertialVisibility.invariablePlane}
                      onChange={() => toggleInertialLayer("invariablePlane")}
                    />
                    <span>Invar. Plane</span>
                  </label>
                  <label className="toggle-item">
                    <input
                      type="checkbox"
                      checked={inertialVisibility.inertiaEllipsoid}
                      onChange={() => toggleInertialLayer("inertiaEllipsoid")}
                    />
                    <span>Inertia Ellipsoid</span>
                  </label>
                  <label className="toggle-item">
                    <input
                      type="checkbox"
                      checked={inertialVisibility.axoids}
                      onChange={() => toggleInertialLayer("axoids")}
                    />
                    <span>Axoids</span>
                  </label>
                  <label className="toggle-item">
                    <input
                      type="checkbox"
                      checked={inertialVisibility.precessionVectors}
                      onChange={() => toggleInertialLayer("precessionVectors")}
                    />
                    <span>ψ̇ &amp; φ̇ Vectors</span>
                  </label>
                  <label className="toggle-item">
                    <input
                      type="checkbox"
                      checked={inertialVisibility.zbTrail}
                      onChange={() => toggleInertialLayer("zbTrail")}
                    />
                    <span>Z<sub>b</sub> Trace</span>
                  </label>
                </div>
              </>
            )}
          </section>

          <footer className="sidebar-footer">
            Developed by Hodei Urrutxua (2026)
          </footer>
        </aside>

        {/* Right 3D Viewports + Live Telemetry */}
        <main className="main-area">
          <div className={`viewports-grid ${viewMode === "split" ? "split" : "single"}`}>
            {viewMode !== "inertial" && (
              <div className="viewport-card">
                <div className="viewport-badge">
                  Body Frame ({spaceMode === "H" ? "H-Space" : "ω-Space"})
                </div>
                <div className="viewport-actions">
                  <div className="segmented" role="group" aria-label="Body Frame Space">
                    <button
                      className={spaceMode === "H" ? "active" : ""}
                      onClick={() => setSpaceMode("H")}
                      style={{ fontSize: 11, padding: "3px 7px" }}
                    >
                      H-Space
                    </button>
                    <button
                      className={spaceMode === "w" ? "active" : ""}
                      onClick={() => setSpaceMode("w")}
                      style={{ fontSize: 11, padding: "3px 7px" }}
                    >
                      ω-Space
                    </button>
                  </div>
                  <button
                    className="btn"
                    onClick={() => bodyViewportRef.current?.zoomToFit()}
                    title="Zoom to fit contents (keeps current angle)"
                    aria-label="Zoom to fit"
                  >
                    <Maximize2 size={12} />
                  </button>
                  <button
                    className="btn"
                    onClick={() => bodyViewportRef.current?.resetViewAngle()}
                    title="Default 3D view angle (42° / 28°)"
                    aria-label="Default 3D view angle"
                  >
                    <Box size={12} />
                  </button>
                  <div className="menu-wrap" ref={bodyPngMenuRef}>
                    <button
                      type="button"
                      className="btn"
                      aria-haspopup="menu"
                      aria-expanded={openMenu === "png-body"}
                      onClick={() => setOpenMenu((m) => (m === "png-body" ? null : "png-body"))}
                      title="Export Body Frame PNG (choose pixel width)"
                    >
                      <Camera size={12} />
                    </button>
                    {openMenu === "png-body" && (
                      <div className="menu-popover" role="menu" style={{ right: 0, left: "auto", minWidth: 205 }}>
                        {VIEWPORT_PNG_WIDTHS.map((opt) => (
                          <button
                            key={opt.width}
                            type="button"
                            role="menuitem"
                            className="menu-item"
                            onClick={() => {
                              setOpenMenu(null);
                              bodyViewportRef.current?.exportPNGAtWidth(
                                `polhode_body_${spaceMode}_${opt.width}px.png`,
                                opt.width
                              );
                            }}
                          >
                            <div>
                              <div className="menu-item-title">{opt.title}</div>
                              <div className="menu-item-sub">{opt.sub}</div>
                            </div>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
                <Viewport3D
                  ref={bodyViewportRef}
                  mode="body"
                  spaceMode={spaceMode}
                  satelliteModel={satelliteModel}
                  params={params}
                  stateRef={stateRef}
                  trailHRef={trailHRef}
                  trailWRef={trailWRef}
                  trailHerpRef={trailHerpRef}
                  trailZbRef={trailZbRef}
                  trailEndRef={trailEndRef}
                  visibility={bodyVisibility}
                  momentumOpacity={momentumOpacity}
                  energyOpacity={energyOpacity}
                  momentumColor={momentumColor}
                  energyColor={energyColor}
                  polhodeDensity={polhodeDensity}
                  trailMaxPoints={bodyTrailMaxPoints}
                  isDark={isDark}
                  simVersion={simVersion}
                />
                <div className="viewport-hint">Drag to rotate • Scroll to zoom • Right-drag to pan</div>
              </div>
            )}

            {viewMode !== "body" && (
              <div className="viewport-card">
                <div className="viewport-badge">
                  Inertial Frame (Satellite & Herpolhode)
                </div>
                <div className="viewport-actions">
                  <button
                    className="btn"
                    onClick={() => inertialViewportRef.current?.zoomToFit()}
                    title="Zoom to fit contents (keeps current angle)"
                    aria-label="Zoom to fit"
                  >
                    <Maximize2 size={12} />
                  </button>
                  <button
                    className="btn"
                    onClick={() => inertialViewportRef.current?.resetViewAngle()}
                    title="Default 3D view angle (42° / 28°)"
                    aria-label="Default 3D view angle"
                  >
                    <Box size={12} />
                  </button>
                  <div className="menu-wrap" ref={inertialPngMenuRef}>
                    <button
                      type="button"
                      className="btn"
                      aria-haspopup="menu"
                      aria-expanded={openMenu === "png-inertial"}
                      onClick={() => setOpenMenu((m) => (m === "png-inertial" ? null : "png-inertial"))}
                      title="Export Inertial Frame PNG (choose pixel width)"
                    >
                      <Camera size={12} />
                    </button>
                    {openMenu === "png-inertial" && (
                      <div className="menu-popover" role="menu" style={{ right: 0, left: "auto", minWidth: 205 }}>
                        {VIEWPORT_PNG_WIDTHS.map((opt) => (
                          <button
                            key={opt.width}
                            type="button"
                            role="menuitem"
                            className="menu-item"
                            onClick={() => {
                              setOpenMenu(null);
                              inertialViewportRef.current?.exportPNGAtWidth(
                                `polhode_inertial_${opt.width}px.png`,
                                opt.width
                              );
                            }}
                          >
                            <div>
                              <div className="menu-item-title">{opt.title}</div>
                              <div className="menu-item-sub">{opt.sub}</div>
                            </div>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
                <Viewport3D
                  ref={inertialViewportRef}
                  mode="inertial"
                  spaceMode={spaceMode}
                  satelliteModel={satelliteModel}
                  params={params}
                  stateRef={stateRef}
                  trailHRef={trailHRef}
                  trailWRef={trailWRef}
                  trailHerpRef={trailHerpRef}
                  trailZbRef={trailZbRef}
                  trailEndRef={trailEndRef}
                  visibility={inertialVisibility}
                  momentumOpacity={momentumOpacity}
                  energyOpacity={energyOpacity}
                  momentumColor={momentumColor}
                  energyColor={energyColor}
                  polhodeDensity={polhodeDensity}
                  trailMaxPoints={inertialTrailMaxPoints}
                  isDark={isDark}
                  simVersion={simVersion}
                />
                <div className="viewport-hint">Drag to rotate • Scroll to zoom • Right-drag to pan</div>
              </div>
            )}
          </div>

          {!isPlaying && totalFrames > 1 && (
            <div className="scrubber-bar" aria-label="Paused Time Scrubber">
              <span className="scrubber-label">Playback Scrub</span>
              <span className="scrubber-time">
                {(framesRef.current[0]?.t ?? 0).toFixed(2)}
              </span>
              <input
                type="range"
                className="scrubber-range"
                min={0}
                max={totalFrames - 1}
                step={1}
                value={Math.min(scrubIdx, totalFrames - 1)}
                onChange={(e) => handleScrub(parseInt(e.target.value, 10))}
                aria-label="Scrub computed simulation time"
              />
              <span className="scrubber-time">
                {(framesRef.current[totalFrames - 1]?.t ?? uiState.t).toFixed(2)}
              </span>
              <span className="scrubber-current">
                t = {uiState.t.toFixed(2)}
              </span>
            </div>
          )}

          {/* Collapsible Live Charts Panel */}
          <div className="telemetry-drawer">
            <button
              type="button"
              className="telemetry-drawer-bar"
              onClick={() => {
                setShowCharts((s) => !s);
                requestAnimationFrame(() =>
                  requestAnimationFrame(() => {
                    bodyViewportRef.current?.zoomToFit();
                    inertialViewportRef.current?.zoomToFit();
                  })
                );
              }}
              aria-expanded={showCharts}
            >
              <span className="telemetry-drawer-title">
                {showCharts ? <ChevronDown size={14} /> : <ChevronUp size={14} />}
                <span>Live Charts &amp; Telemetry</span>
              </span>
              {!showCharts && (
                <span className="telemetry-drawer-summary">
                  t = {uiState.t.toFixed(2)} s • T = {uiState.T.toFixed(3)} • ||H|| = {uiState.Hmag.toFixed(3)} • I_eff = {uiState.Ieff.toFixed(3)}
                </span>
              )}
            </button>

            {showCharts && (
              <LiveCharts
                state={uiState}
                params={params}
                history={uiHistory}
                plotMode={plotMode}
                onChangePlotMode={setPlotMode}
                cursorTime={!isPlaying && totalFrames > 1 ? uiState.t : null}
              />
            )}
          </div>
        </main>
      </div>
      {showDocs && <DocsOverlay isDark={isDark} onClose={() => setShowDocs(false)} />}
    </div>
  );
};

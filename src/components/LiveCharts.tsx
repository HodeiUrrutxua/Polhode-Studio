import React from "react";
import { SimParams, SimState, classifyRegime } from "../physics/rigidBody";

export type PlotTimeMode = "full" | "window";

export interface TelemetryPoint {
  t: number;
  w1: number;
  w2: number;
  w3: number;
  T: number;
  H: number;
}

interface LiveChartsProps {
  state: SimState;
  params: SimParams;
  history: TelemetryPoint[];
  plotMode: PlotTimeMode;
  onChangePlotMode: (mode: PlotTimeMode) => void;
  cursorTime?: number | null;
}

const WINDOW_SECONDS = 15;

function buildPolyline(
  pts: TelemetryPoint[],
  getY: (p: TelemetryPoint) => number,
  tStart: number,
  tEnd: number,
  yMin: number,
  yMax: number,
  w: number,
  h: number
): string {
  if (pts.length < 2) return "";
  const tSpan = Math.max(1e-3, tEnd - tStart);
  const ySpan = Math.max(1e-4, yMax - yMin);
  return pts
    .map((p) => {
      const x = ((p.t - tStart) / tSpan) * w;
      const y = h - ((getY(p) - yMin) / ySpan) * h;
      return `${x.toFixed(1)},${Math.max(1, Math.min(h - 1, y)).toFixed(1)}`;
    })
    .join(" ");
}

export const LiveCharts: React.FC<LiveChartsProps> = ({
  state,
  params,
  history,
  plotMode,
  onChangePlotMode,
  cursorTime = null,
}) => {
  const regime = classifyRegime(params.I, state.Ieff);

  // Filter points according to Full (expanding 0 -> t_max) vs Sliding Window (last 15s)
  const latestT = history.length > 0 ? history[history.length - 1].t : state.t;
  const tEnd = Math.max(1.0, latestT);
  const tStart = plotMode === "full" ? 0 : Math.max(0, tEnd - WINDOW_SECONDS);
  const displayPts =
    plotMode === "full"
      ? history
      : history.filter((p) => p.t >= tStart - 0.1);
  const tMid = 0.5 * (tStart + tEnd);

  const W = 420;
  const H = 84;
  const cursorX =
    cursorTime !== null && cursorTime >= tStart && cursorTime <= tEnd
      ? ((cursorTime - tStart) / Math.max(1e-3, tEnd - tStart)) * W
      : null;

  let wAbsMax = 1.2;
  for (const p of displayPts) {
    wAbsMax = Math.max(wAbsMax, Math.abs(p.w1), Math.abs(p.w2), Math.abs(p.w3));
  }
  wAbsMax *= 1.12;

  let invMax = Math.max(1.0, state.Hmag * 1.15, state.T * 1.15);
  for (const p of displayPts) {
    invMax = Math.max(invMax, p.T * 1.15, p.H * 1.15);
  }

  return (
    <div className="telemetry-strip">
      {/* Live Readouts + Plot Axis Mode Toggle */}
      <div className="stats-box">
        <div
          className="regime-pill"
          style={{
            background: `${regime.color}1f`,
            color: regime.color,
            border: `1px solid ${regime.color}55`,
          }}
        >
          {regime.label}
        </div>
        <div className="stat-row">
          <span>Time t</span>
          <strong>{state.t.toFixed(2)}</strong>
        </div>
        <div className="stat-row">
          <span>Kinetic Energy T</span>
          <strong>{state.T.toFixed(4)}</strong>
        </div>
        <div className="stat-row">
          <span>Momentum ||H||</span>
          <strong>{state.Hmag.toFixed(4)}</strong>
        </div>
        <div className="stat-row">
          <span>I_eff = H² / (2T)</span>
          <strong>{state.Ieff.toFixed(4)}</strong>
        </div>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginTop: 2 }}>
          <span style={{ fontSize: 10.5, color: "var(--text-secondary)", fontWeight: 600 }}>Time Axis:</span>
          <div className="segmented" style={{ padding: 1 }}>
            <button
              className={plotMode === "full" ? "active" : ""}
              onClick={() => onChangePlotMode("full")}
              style={{ fontSize: 10, padding: "2px 6px" }}
              title="Expand horizontal axis from t = 0 to current time"
            >
              0 → t
            </button>
            <button
              className={plotMode === "window" ? "active" : ""}
              onClick={() => onChangePlotMode("window")}
              style={{ fontSize: 10, padding: "2px 6px" }}
              title="Sliding window of Δt = 15"
            >
              Window
            </button>
          </div>
        </div>
      </div>

      {/* Angular Velocity Time History */}
      <div className="chart-card">
        <div className="chart-header">
          <span>Angular Velocity (p, q, r)</span>
          <div className="chart-legend">
            <span style={{ color: "#2563eb" }}>p={state.w[0].toFixed(2)}</span>
            <span style={{ color: "#dc2626" }}>q={state.w[1].toFixed(2)}</span>
            <span style={{ color: "#059669" }}>r={state.w[2].toFixed(2)}</span>
          </div>
        </div>
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" style={{ width: "100%", flex: 1 }}>
          <line x1={0} y1={H / 2} x2={W} y2={H / 2} stroke="currentColor" strokeOpacity={0.18} strokeDasharray="3 3" />
          <polyline fill="none" stroke="#2563eb" strokeWidth={2} points={buildPolyline(displayPts, (p) => p.w1, tStart, tEnd, -wAbsMax, wAbsMax, W, H)} />
          <polyline fill="none" stroke="#dc2626" strokeWidth={2} points={buildPolyline(displayPts, (p) => p.w2, tStart, tEnd, -wAbsMax, wAbsMax, W, H)} />
          <polyline fill="none" stroke="#059669" strokeWidth={2} points={buildPolyline(displayPts, (p) => p.w3, tStart, tEnd, -wAbsMax, wAbsMax, W, H)} />
          {cursorX !== null && (
            <line x1={cursorX} y1={0} x2={cursorX} y2={H} stroke="#ec4899" strokeWidth={1.8} strokeDasharray="3 2" />
          )}
        </svg>
        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 9.5, color: "var(--text-secondary)", fontVariantNumeric: "tabular-nums" }}>
          <span>{tStart.toFixed(1)}</span>
          <span>{tMid.toFixed(1)}</span>
          <span>{tEnd.toFixed(1)}</span>
        </div>
      </div>

      {/* Invariants T(t) and ||H||(t) */}
      <div className="chart-card">
        <div className="chart-header">
          <span>First Integrals: T(t) & ||H||(t)</span>
          <div className="chart-legend">
            <span style={{ color: "#7c3aed" }}>T={state.T.toFixed(3)}</span>
            <span style={{ color: "#d97706" }}>||H||={state.Hmag.toFixed(3)}</span>
          </div>
        </div>
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" style={{ width: "100%", flex: 1 }}>
          <line x1={0} y1={H * 0.25} x2={W} y2={H * 0.25} stroke="currentColor" strokeOpacity={0.12} strokeDasharray="3 3" />
          <line x1={0} y1={H * 0.5} x2={W} y2={H * 0.5} stroke="currentColor" strokeOpacity={0.12} strokeDasharray="3 3" />
          <line x1={0} y1={H * 0.75} x2={W} y2={H * 0.75} stroke="currentColor" strokeOpacity={0.12} strokeDasharray="3 3" />
          <polyline fill="none" stroke="#7c3aed" strokeWidth={2.2} points={buildPolyline(displayPts, (p) => p.T, tStart, tEnd, 0, invMax, W, H)} />
          <polyline fill="none" stroke="#d97706" strokeWidth={2.2} points={buildPolyline(displayPts, (p) => p.H, tStart, tEnd, 0, invMax, W, H)} />
          {cursorX !== null && (
            <line x1={cursorX} y1={0} x2={cursorX} y2={H} stroke="#ec4899" strokeWidth={1.8} strokeDasharray="3 2" />
          )}
        </svg>
        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 9.5, color: "var(--text-secondary)", fontVariantNumeric: "tabular-nums" }}>
          <span>{tStart.toFixed(1)}</span>
          <span>{tMid.toFixed(1)}</span>
          <span>{tEnd.toFixed(1)}</span>
        </div>
      </div>
    </div>
  );
};

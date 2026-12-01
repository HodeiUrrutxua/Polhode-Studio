import React, { useId } from "react";

interface PolhodeLogoProps {
  size?: number;
  className?: string;
}

/**
 * Dedicated Polhode Studio logomark:
 * Exact 3D oblique orthographic projection (azim 45°, elev 35°) of the
 * Angular Momentum Sphere (I = [1.0, 2.0, 2.6]) showing:
 * - Emerald major-axis polhode around +Z_b
 * - Cobalt minor-axis polhode around +X_b
 * - Red dashed great-circle separatrices crossing at the +Y_b saddle
 * - Active magenta state dot on the front hemisphere
 */
export const PolhodeLogo: React.FC<PolhodeLogoProps> = ({ size = 24, className }) => {
  const uid = useId().replace(/:/g, "");
  const gradId = `ps-sphere-${uid}`;
  const clipId = `ps-clip-${uid}`;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 36 36"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
      style={{ flexShrink: 0, display: "block" }}
    >
      <defs>
        <radialGradient id={gradId} cx="32%" cy="26%" r="74%">
          <stop offset="0%" stopColor="currentColor" stopOpacity="0.03" />
          <stop offset="55%" stopColor="currentColor" stopOpacity="0.09" />
          <stop offset="100%" stopColor="currentColor" stopOpacity="0.26" />
        </radialGradient>
        <clipPath id={clipId}>
          <circle cx="18" cy="18" r="15.2" />
        </clipPath>
      </defs>

      {/* 3D-shaded Angular Momentum Sphere */}
      <circle cx="18" cy="18" r="15.4" fill={`url(#${gradId})`} />

      {/* Exact 3D oblique-projected polhodes & separatrices (front hemisphere) */}
      <g clipPath={`url(#${clipId})`} strokeLinecap="round" strokeLinejoin="round" fill="none">
        {/* Major-axis polhode loop around +Z_b (emerald) */}
        <path
          d="M15.1 7.7 L16.6 8.6 L18.3 9.6 L19.9 10.6 L21.5 11.5 L22.8 12.1 L24.0 12.4 L24.8 12.3 L25.3 11.7 L25.4 10.7 L25.1 9.4 L24.5 8.0 L23.6 6.6 L22.4 5.4 L20.9 4.3 L19.4 3.6 L17.7 3.2 L16.1 3.1 L14.5 3.3 L13.2 3.6 L12.0 4.1 L11.2 4.5 L10.7 4.8 L10.6 5.1 L10.9 5.4 L11.5 5.8 L12.4 6.3 L13.6 6.9 Z"
          stroke="#059669"
          strokeWidth="1.5"
        />

        {/* Minor-axis polhodes around +X_b (cobalt blue) */}
        <path
          d="M15.9 33.0 L17.9 32.9 L19.7 32.3 L21.3 31.2 L22.5 29.8 L23.3 28.1 L23.6 26.1 L23.3 24.0 L22.5 21.9 L21.3 19.8 L19.7 17.7 L17.9 15.8 L15.9 14.0 L13.9 12.5 L11.9 11.2 L10.1 10.2 L8.4 9.7 L7.0 9.5 L5.8 9.7 L4.9 10.4"
          stroke="#2563eb"
          strokeWidth="1.5"
        />
        <path
          d="M14.9 26.5 L14.7 25.1 L14.2 23.6 L13.5 22.0 L12.5 20.6 L11.3 19.2 L10.0 18.1 L8.7 17.2 L7.4 16.6 L6.2 16.3 L5.1 16.4 L4.3 16.8 L3.6 17.5 L3.3 18.5 L3.1 19.8 L3.3 21.2 L3.6 22.8 L4.3 24.4 L5.1 26.0 L6.2 27.4 L7.4 28.6 L8.7 29.5 L10.0 30.1 L11.3 30.3 L12.5 30.2 L13.5 29.7 L14.2 28.9 L14.7 27.8 Z"
          stroke="#2563eb"
          strokeWidth="1.5"
        />

        {/* Great-circle separatrices crossing at the +Y_b intermediate-axis saddle (crimson continuous) */}
        <path
          d="M29.4 28.1 L29.6 27.6 L29.7 27.0 L29.6 26.2 L29.3 25.2 L28.7 24.2 L28.0 23.0 L27.2 21.7 L26.1 20.4 L25.0 19.1 L23.7 17.7 L22.3 16.3 L20.9 15.0 L19.3 13.7 L17.8 12.5 L16.3 11.3 L14.8 10.3 L13.3 9.4 L12.0 8.7 L10.7 8.1 L9.6 7.7 L8.6 7.5 L7.8 7.5 L7.1 7.6 L6.6 7.9"
          stroke="#dc2626"
          strokeWidth="1.45"
        />
        <path
          d="M19.3 33.1 L20.9 32.8 L22.3 32.2 L23.7 31.3 L25.0 30.3 L26.1 29.0 L27.2 27.6 L28.0 25.9 L28.7 24.2 L29.3 22.3 L29.6 20.4 L29.7 18.4 L29.6 16.4 L29.4 14.4 L28.9 12.5 L28.2 10.7 L27.4 9.1 L26.4 7.5 L25.3 6.2 L24.0 5.0 L22.7 4.1 L21.2 3.4 L19.7 3.0 L18.2 2.8"
          stroke="#dc2626"
          strokeWidth="1.45"
        />
      </g>

      {/* Crisp 3D sphere rim */}
      <circle cx="18" cy="18" r="15.4" stroke="currentColor" strokeOpacity="0.45" strokeWidth="1.25" />
    </svg>
  );
};

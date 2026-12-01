/// <reference types="vite/client" />

declare module "gifenc" {
  export interface GifEncoderInstance {
    writeFrame(
      index: Uint8Array,
      width: number,
      height: number,
      opts?: { palette?: number[][]; delay?: number; repeat?: number }
    ): void;
    finish(): void;
    bytes(): Uint8Array;
  }
  export function GIFEncoder(): GifEncoderInstance;
  export function quantize(rgba: Uint8ClampedArray | Uint8Array, maxColors: number): number[][];
  export function applyPalette(rgba: Uint8ClampedArray | Uint8Array, palette: number[][]): Uint8Array;
}

declare namespace React.JSX {
  interface IntrinsicElements {
    math: React.HTMLAttributes<HTMLElement> & { display?: "block" | "inline" };
    mrow: React.HTMLAttributes<HTMLElement>;
    mi: React.HTMLAttributes<HTMLElement> & { mathvariant?: string };
    mo: React.HTMLAttributes<HTMLElement>;
    mn: React.HTMLAttributes<HTMLElement>;
    mtext: React.HTMLAttributes<HTMLElement>;
    mspace: React.HTMLAttributes<HTMLElement> & { width?: string };
    msup: React.HTMLAttributes<HTMLElement>;
    msub: React.HTMLAttributes<HTMLElement>;
    msubsup: React.HTMLAttributes<HTMLElement>;
    mfrac: React.HTMLAttributes<HTMLElement>;
    msqrt: React.HTMLAttributes<HTMLElement>;
    mover: React.HTMLAttributes<HTMLElement>;
  }
}

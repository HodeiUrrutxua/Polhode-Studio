import { GIFEncoder, quantize, applyPalette } from "gifenc";

export type ExportFormat = "mp4" | "gif" | "webm";
export type GifResolution = "960" | "1440" | "native";
export type VideoResolution = "1280" | "1920" | "2560" | "native";

export interface RecordingSession {
  format: ExportFormat;
  stop: () => void;
}

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

/** Check which MP4 MIME type (if any) this browser's MediaRecorder natively supports. */
export function getSupportedMp4Mime(): string | null {
  if (typeof MediaRecorder === "undefined") return null;
  const candidates = [
    "video/mp4;codecs=avc1.640032", // H.264 High Profile (crisp colors & thin lines)
    "video/mp4;codecs=avc1.640028",
    "video/mp4;codecs=avc1.42E01E",
    "video/mp4;codecs=avc1",
    "video/mp4",
  ];
  for (const m of candidates) {
    if (MediaRecorder.isTypeSupported(m)) return m;
  }
  return null;
}

/**
 * Draw active canvas(es) onto a target 2D canvas.
 * When `exact1to1` is true (MP4/WebM), copies pixels bit-for-bit at native Retina
 * resolution whenever dimensions match, and gracefully fits if resized mid-recording.
 */
function compositeCanvases(
  dst: HTMLCanvasElement,
  ctx: CanvasRenderingContext2D,
  canvases: HTMLCanvasElement[],
  exact1to1 = false
) {
  if (exact1to1) {
    if (canvases.length === 1) {
      const c = canvases[0];
      if (c.width <= dst.width && c.height <= dst.height) {
        ctx.drawImage(c, 0, 0);
      } else {
        ctx.drawImage(c, 0, 0, dst.width, dst.height);
      }
    } else if (canvases.length >= 2) {
      const c0 = canvases[0];
      const c1 = canvases[1];
      if (c0.width + c1.width <= dst.width && Math.max(c0.height, c1.height) <= dst.height) {
        ctx.drawImage(c0, 0, 0);
        ctx.drawImage(c1, c0.width, 0);
      } else {
        const halfW = Math.floor(dst.width / 2);
        ctx.drawImage(c0, 0, 0, halfW, dst.height);
        ctx.drawImage(c1, halfW, 0, dst.width - halfW, dst.height);
      }
    }
    return;
  }

  if (canvases.length === 1) {
    ctx.drawImage(canvases[0], 0, 0, dst.width, dst.height);
  } else if (canvases.length >= 2) {
    const halfW = Math.floor(dst.width / 2);
    ctx.drawImage(canvases[0], 0, 0, halfW, dst.height);
    ctx.drawImage(canvases[1], halfW, 0, dst.width - halfW, dst.height);
  }
}

export function startRecordingSession(
  format: ExportFormat,
  getCanvases: () => HTMLCanvasElement[],
  baseFilename: string,
  onFinished: () => void,
  gifResolution: GifResolution = "1440",
  videoResolution: VideoResolution = "native"
): RecordingSession | null {
  const initialCanvases = getCanvases();
  if (initialCanvases.length === 0) return null;

  // Determine composite dimensions
  const rawW =
    initialCanvases.length >= 2
      ? initialCanvases[0].width + initialCanvases[1].width
      : initialCanvases[0].width;
  const rawH = Math.max(...initialCanvases.map((c) => c.height));

  // --- GIF Recording (pure-JS gifenc, works in every browser & PowerPoint!) ---
  if (format === "gif") {
    const maxW =
      gifResolution === "native" ? rawW : gifResolution === "1440" ? 1440 : 960;
    const scale = Math.min(1, maxW / Math.max(1, rawW));
    const outW = Math.max(2, Math.round(rawW * scale));
    const outH = Math.max(2, Math.round(rawH * scale));

    const off = document.createElement("canvas");
    off.width = outW;
    off.height = outH;
    const ctx = off.getContext("2d", { willReadFrequently: true })!;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";

    const gif = GIFEncoder();
    const fps = 18;
    const delayMs = Math.round(1000 / fps);
    let stopped = false;

    const captureFrame = () => {
      if (stopped) return;
      const cur = getCanvases();
      if (cur.length === 0) return;
      compositeCanvases(off, ctx, cur);
      const { data } = ctx.getImageData(0, 0, outW, outH);
      const palette = quantize(data, 256);
      const index = applyPalette(data, palette);
      gif.writeFrame(index, outW, outH, { palette, delay: delayMs, repeat: 0 });
    };

    captureFrame();
    const timer = window.setInterval(captureFrame, delayMs);

    return {
      format: "gif",
      stop: () => {
        if (stopped) return;
        stopped = true;
        window.clearInterval(timer);
        gif.finish();
        const bytes = gif.bytes();
        downloadBlob(new Blob([bytes.buffer as ArrayBuffer], { type: "image/gif" }), `${baseFilename}.gif`);
        onFinished();
      },
    };
  }

  // --- MP4 / WebM Recording via MediaRecorder ---
  if (typeof MediaRecorder === "undefined") {
    alert("Video recording is not supported in this browser. Try GIF export instead.");
    return null;
  }

  let mimeType: string | null = null;
  let ext = format;
  if (format === "mp4") {
    mimeType = getSupportedMp4Mime();
    if (!mimeType) {
      alert("This browser does not support native MP4 recording. Please use GIF or WebM export (or use Chrome/Edge/Safari for MP4).");
      return null;
    }
  } else {
    mimeType = MediaRecorder.isTypeSupported("video/webm;codecs=vp9")
      ? "video/webm;codecs=vp9"
      : "video/webm";
  }

  // Compute output video dimensions (even width & height required by H.264 / VP9 encoders)
  const isNative = videoResolution === "native";
  let outW: number;
  let outH: number;
  if (isNative) {
    // Ensure even dimensions by padding +1px (NEVER downscaling, which blurs thin 1px lines!)
    outW = rawW + (rawW % 2);
    outH = rawH + (rawH % 2);
  } else {
    const targetW = parseInt(videoResolution, 10);
    outW = Math.max(2, targetW + (targetW % 2));
    const scaledH = Math.max(2, Math.round(outW * (rawH / Math.max(1, rawW))));
    outH = scaledH + (scaledH % 2);
  }

  const off = document.createElement("canvas");
  off.width = Math.max(2, outW);
  off.height = Math.max(2, outH);
  const ctx = off.getContext("2d", { alpha: false })!;
  ctx.imageSmoothingEnabled = !isNative;
  if (!isNative) {
    ctx.imageSmoothingQuality = "high";
  }

  let rafId = 0;
  let stopped = false;
  const pump = () => {
    if (stopped) return;
    const cur = getCanvases();
    if (cur.length > 0) compositeCanvases(off, ctx, cur, isNative);
    rafId = requestAnimationFrame(pump);
  };
  pump();

  // Scale bitrate with resolution (60 FPS) for crisp thin polhode lines & vivid colors
  const videoBitsPerSecond =
    videoResolution === "1280"
      ? 12_000_000
      : videoResolution === "1920"
        ? 20_000_000
        : 28_000_000;
  const stream = off.captureStream(60);
  const recorder = new MediaRecorder(stream, {
    mimeType,
    videoBitsPerSecond,
  });
  const chunks: Blob[] = [];
  recorder.ondataavailable = (e) => {
    if (e.data.size > 0) chunks.push(e.data);
  };
  recorder.onstop = () => {
    const blob = new Blob(chunks, { type: mimeType! });
    downloadBlob(blob, `${baseFilename}.${ext}`);
    onFinished();
  };

  recorder.start();

  return {
    format,
    stop: () => {
      if (stopped) return;
      stopped = true;
      cancelAnimationFrame(rafId);
      if (recorder.state !== "inactive") recorder.stop();
    },
  };
}

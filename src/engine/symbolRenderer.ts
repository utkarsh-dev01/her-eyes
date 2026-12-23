import { DEFAULT_SYMBOL_ORDER, type SymbolSettings } from '../types/studio';

/**
 * Reusable offscreen state to prevent per-frame allocations during
 * 60fps real-time video playback and high-speed WebCodecs export.
 */
export interface SymbolRendererContext {
  sampleCanvas: HTMLCanvasElement;
  sampleCtx: CanvasRenderingContext2D;
  lumaBuffer: Float32Array;
  edgeBuffer: Float32Array;
  lastCols: number;
  lastRows: number;
}

const ALPHA_COLOR_CACHE: string[] = Array.from({ length: 256 }, (_, i) => {
  const alpha = (i / 255).toFixed(3);
  return `rgba(255,255,255,${alpha})`;
});

export function createSymbolRendererContext(): SymbolRendererContext {
  const sampleCanvas = document.createElement('canvas');
  const sampleCtx = sampleCanvas.getContext('2d', { willReadFrequently: true });
  if (!sampleCtx) {
    throw new Error('Could not initialize 2D sampling canvas context.');
  }
  sampleCtx.imageSmoothingEnabled = true;
  sampleCtx.imageSmoothingQuality = 'high';
  return {
    sampleCanvas,
    sampleCtx,
    lumaBuffer: new Float32Array(0),
    edgeBuffer: new Float32Array(0),
    lastCols: 0,
    lastRows: 0,
  };
}

function getOrderedRamp(selectedSymbols: string[]): string[] {
  const activeSet = new Set(selectedSymbols);
  const ordered = DEFAULT_SYMBOL_ORDER.filter((ch) => activeSet.has(ch));
  return ordered.length > 0 ? ordered : ['@'];
}

/**
 * Renders a single video frame onto `targetCtx` as crisp mathematical symbol
 * typography on pure black background, preserving exact aspect ratio.
 */
export function renderSymbolFrame(
  source: HTMLVideoElement | HTMLCanvasElement | ImageBitmap,
  sourceWidth: number,
  sourceHeight: number,
  targetCanvas: HTMLCanvasElement,
  targetCtx: CanvasRenderingContext2D,
  settings: SymbolSettings,
  rendererCtx: SymbolRendererContext
): { cols: number; rows: number } {
  const outW = targetCanvas.width;
  const outH = targetCanvas.height;

  if (outW <= 0 || outH <= 0 || sourceWidth <= 0 || sourceHeight <= 0) {
    return { cols: 0, rows: 0 };
  }

  // Square-ish glyph grid preserves the exact video aspect ratio without stretching
  const cols = Math.max(24, Math.min(220, Math.round(settings.density)));
  const cellAspect = 1.12; // Slightly taller than wide feels optically balanced for mono math symbols
  const videoAspect = sourceWidth / sourceHeight;
  const rows = Math.max(14, Math.round((cols / videoAspect) / cellAspect));

  const cellCount = cols * rows;
  if (rendererCtx.lastCols !== cols || rendererCtx.lastRows !== rows) {
    rendererCtx.sampleCanvas.width = cols;
    rendererCtx.sampleCanvas.height = rows;
    rendererCtx.lumaBuffer = new Float32Array(cellCount);
    rendererCtx.edgeBuffer = new Float32Array(cellCount);
    rendererCtx.lastCols = cols;
    rendererCtx.lastRows = rows;
  }

  // Downsample video frame cleanly onto sampling canvas
  rendererCtx.sampleCtx.drawImage(source, 0, 0, cols, rows);
  const imgData = rendererCtx.sampleCtx.getImageData(0, 0, cols, rows);
  const pixels = imgData.data;
  const luma = rendererCtx.lumaBuffer;

  // Compute perceptual luminance [0, 1]
  for (let i = 0; i < cellCount; i++) {
    const p = i * 4;
    luma[i] = (0.299 * pixels[p] + 0.587 * pixels[p + 1] + 0.114 * pixels[p + 2]) / 255;
  }

  // Optional edge / local-contrast boost keeps eyelashes, iris rims, and catchlights unmistakable
  const edgeStrength = settings.edgeClarity;
  const edges = rendererCtx.edgeBuffer;
  if (edgeStrength > 0.01) {
    for (let y = 0; y < rows; y++) {
      const yUp = y > 0 ? y - 1 : 0;
      const yDn = y < rows - 1 ? y + 1 : rows - 1;
      const rowOff = y * cols;
      const upOff = yUp * cols;
      const dnOff = yDn * cols;

      for (let x = 0; x < cols; x++) {
        const xLt = x > 0 ? x - 1 : 0;
        const xRt = x < cols - 1 ? x + 1 : cols - 1;
        const center = luma[rowOff + x];
        const avgNeighbor =
          (luma[upOff + x] + luma[dnOff + x] + luma[rowOff + xLt] + luma[rowOff + xRt]) * 0.25;
        edges[rowOff + x] = center - avgNeighbor;
      }
    }
  }

  // Pure black background
  targetCtx.fillStyle = '#000000';
  targetCtx.fillRect(0, 0, outW, outH);

  // Compute cell metrics filling target canvas accurately
  const cellW = outW / cols;
  const cellH = outH / rows;
  const fontSize = Math.max(4, Math.min(cellW * 1.18, cellH * 1.04));

  targetCtx.font = `500 ${fontSize.toFixed(2)}px "JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace`;
  targetCtx.textAlign = 'center';
  targetCtx.textBaseline = 'middle';

  const ramp = getOrderedRamp(settings.selectedSymbols);
  const rampLen = ramp.length;
  const contrast = settings.contrast;
  const brightness = settings.brightness;
  const invert = settings.invert;
  const allowBlank = settings.allowBlankVoids;
  const tonal = settings.tonalShading;

  // Threshold below which pure black voids remain empty (preserves dramatic pupils, lashes, brows)
  const voidThreshold = allowBlank ? 0.095 : -1;

  if (!tonal) {
    targetCtx.fillStyle = '#FFFFFF';
  }

  for (let y = 0; y < rows; y++) {
    const cy = (y + 0.5) * cellH;
    const rowOff = y * cols;

    for (let x = 0; x < cols; x++) {
      const idx = rowOff + x;
      let v = luma[idx];

      if (edgeStrength > 0.01) {
        // Subtle unsharp boost keeps eye contours crisp without breaking skin gradients
        v += edges[idx] * edgeStrength * 1.65;
      }

      // Apply brightness & contrast around midpoint
      v = (v + brightness - 0.5) * contrast + 0.5;
      if (v < 0) v = 0;
      else if (v > 1) v = 1;

      if (invert) {
        v = 1 - v;
      }

      if (v <= voidThreshold) {
        continue;
      }

      // Normalize above void threshold so full active character ramp is utilized
      const norm = allowBlank ? (v - voidThreshold) / (1 - voidThreshold) : v;
      const clamped = norm < 0 ? 0 : norm > 1 ? 1 : norm;

      const charIdx = Math.min(rampLen - 1, Math.floor(clamped * rampLen));
      const ch = ramp[charIdx];

      if (tonal) {
        // Keep floor visibility so dark-mid symbols stay legible white ink on black
        const alphaByte = Math.max(58, Math.min(255, Math.round(58 + clamped * 197)));
        targetCtx.fillStyle = ALPHA_COLOR_CACHE[alphaByte];
      }

      targetCtx.fillText(ch, (x + 0.5) * cellW, cy);
    }
  }

  return { cols, rows };
}

export function getActiveRampPreview(selectedSymbols: string[], invert: boolean): string[] {
  const ordered = getOrderedRamp(selectedSymbols);
  return invert ? [...ordered].reverse() : ordered;
}

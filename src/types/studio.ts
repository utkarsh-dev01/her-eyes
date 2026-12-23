export type ViewMode = 'monitor' | 'split' | 'side-by-side';

export type ExportContainer = 'mp4' | 'webm';

export type ExportResolution = 'source' | '1080p' | '720p' | '480p';

export type ExportQuality = 'standard' | 'high' | 'master';

/** Exact mathematical character set ordered from lightest visual weight to heaviest */
export const DEFAULT_SYMBOL_ORDER = ['-', '+', '÷', '=', '×', '*', '%', '#', '@'] as const;

export const ALL_SYMBOLS = ['+', '-', '×', '÷', '%', '=', '#', '@', '*'] as const;

export const SAMPLE_VIDEO_URL =
  '/assets/aistudio/Animate_the_exact_eyes_in_the_up_344838_gNU_b994f1ba.mp4';

export const SAMPLE_VIDEO_NAME = 'sample-blinking-eyes.mp4';

export interface SymbolSettings {
  /** Number of symbol columns rendered across the frame width */
  density: number;
  /** Contrast multiplier around midpoint (0.4 to 2.8) */
  contrast: number;
  /** Brightness offset (-0.5 to 0.5) */
  brightness: number;
  /** Edge/detail boost for sharper eyelashes, iris rims, and catchlights (0 to 1) */
  edgeClarity: number;
  /** Playback speed multiplier (0.25 to 2.5) */
  speed: number;
  /** Active characters in dark-to-bright order */
  selectedSymbols: string[];
  /** Include blank space for pure black voids */
  allowBlankVoids: boolean;
  /** Invert brightness-to-symbol mapping (dark eyes become dense white symbols) */
  invert: boolean;
  /** Modulate white glyph brightness with pixel luminance for photographic depth */
  tonalShading: boolean;
}

export interface PresetConfig {
  id: string;
  label: string;
  description: string;
  settings: Partial<SymbolSettings>;
}

export const STUDIO_PRESETS: PresetConfig[] = [
  {
    id: 'balanced',
    label: 'Balanced',
    description: 'Clean tonal eyes with soft eyelashes',
    settings: {
      density: 112,
      contrast: 1.35,
      brightness: -0.02,
      edgeClarity: 0.45,
      allowBlankVoids: true,
      invert: false,
      tonalShading: true,
      selectedSymbols: [...DEFAULT_SYMBOL_ORDER],
    },
  },
  {
    id: 'bold',
    label: 'Bold Eyes',
    description: 'High-contrast pure white graphic art',
    settings: {
      density: 92,
      contrast: 1.7,
      brightness: -0.06,
      edgeClarity: 0.72,
      allowBlankVoids: true,
      invert: false,
      tonalShading: false,
      selectedSymbols: ['-', '+', '=', '×', '%', '#', '@'],
    },
  },
  {
    id: 'inverted',
    label: 'Negative',
    description: 'Dense white iris and lashes on black',
    settings: {
      density: 116,
      contrast: 1.55,
      brightness: 0.08,
      edgeClarity: 0.55,
      allowBlankVoids: true,
      invert: true,
      tonalShading: true,
      selectedSymbols: [...DEFAULT_SYMBOL_ORDER],
    },
  },
];

export const DEFAULT_SETTINGS: SymbolSettings = {
  density: 112,
  contrast: 1.35,
  brightness: -0.02,
  edgeClarity: 0.45,
  speed: 1.0,
  selectedSymbols: [...DEFAULT_SYMBOL_ORDER],
  allowBlankVoids: true,
  invert: false,
  tonalShading: true,
};

export interface VideoMetadata {
  name: string;
  url: string;
  isSample: boolean;
  fileSize?: number;
  width: number;
  height: number;
  duration: number;
  fps: number;
  fpsEstimated: boolean;
}

export interface ExportCapabilities {
  webCodecsSupported: boolean;
  h264Mp4Supported: boolean;
  vp9WebmSupported: boolean;
  vp8WebmSupported: boolean;
  mediaRecorderSupported: boolean;
  mediaRecorderMimeTypes: string[];
  preferredEngine: 'webcodecs-mp4' | 'webcodecs-webm' | 'mediarecorder' | 'unsupported';
}

export interface ExportOptions {
  container: ExportContainer;
  resolution: ExportResolution;
  fps: number;
  quality: ExportQuality;
  respectSpeed: boolean;
}

export interface ExportProgress {
  phase: 'preparing' | 'encoding' | 'finalizing';
  currentFrame: number;
  totalFrames: number;
  percent: number;
  elapsedMs: number;
  engineLabel: string;
}

export interface ExportResult {
  blob: Blob;
  filename: string;
  mimeType: string;
  width: number;
  height: number;
  fps: number;
  durationSec: number;
  totalFrames: number;
  engineLabel: string;
}

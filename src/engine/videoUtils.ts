import type { ExportResolution } from '../types/studio';

const ACCEPTED_EXTENSIONS = new Set(['mp4', 'mov', 'webm', 'm4v']);
const ACCEPTED_MIMES = new Set([
  'video/mp4',
  'video/quicktime',
  'video/webm',
  'video/x-m4v',
]);

export function validateVideoFile(file: File): string | null {
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  const hasValidMime = ACCEPTED_MIMES.has(file.type.toLowerCase());
  const hasValidExt = ACCEPTED_EXTENSIONS.has(ext);

  if (!hasValidMime && !hasValidExt) {
    return 'Unsupported file type. Please upload an MP4, MOV, or WebM video.';
  }

  if (file.size === 0) {
    return 'The selected video file is empty.';
  }

  return null;
}

export function formatTimecode(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '00:00.00';
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  const hundredths = Math.floor((seconds % 1) * 100);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(hundredths).padStart(2, '0')}`;
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

/** Ensures even pixel dimensions for H.264 / VP9 video encoders while preserving aspect ratio */
export function computeExportDimensions(
  sourceWidth: number,
  sourceHeight: number,
  resolution: ExportResolution
): { width: number; height: number } {
  const safeW = Math.max(2, sourceWidth || 1280);
  const safeH = Math.max(2, sourceHeight || 720);
  const aspect = safeW / safeH;

  let targetMaxLongEdge: number;
  switch (resolution) {
    case '1080p':
      targetMaxLongEdge = 1920;
      break;
    case '720p':
      targetMaxLongEdge = 1280;
      break;
    case '480p':
      targetMaxLongEdge = 854;
      break;
    case 'source':
    default:
      targetMaxLongEdge = Math.max(safeW, safeH);
      break;
  }

  let outW: number;
  let outH: number;

  if (safeW >= safeH) {
    outW = Math.min(targetMaxLongEdge, resolution === 'source' ? safeW : targetMaxLongEdge);
    outH = outW / aspect;
  } else {
    outH = Math.min(targetMaxLongEdge, resolution === 'source' ? safeH : targetMaxLongEdge);
    outW = outH * aspect;
  }

  // Clamp very large 4K+ sources slightly if needed to keep browser encoding reliable
  const MAX_EDGE = 2560;
  if (outW > MAX_EDGE || outH > MAX_EDGE) {
    const scale = MAX_EDGE / Math.max(outW, outH);
    outW *= scale;
    outH *= scale;
  }

  return {
    width: Math.max(2, Math.round(outW / 2) * 2),
    height: Math.max(2, Math.round(outH / 2) * 2),
  };
}

export function buildExportFilename(sourceName: string, ext: 'mp4' | 'webm'): string {
  const base = sourceName
    .replace(/\.[^.]+$/, '')
    .replace(/[^a-zA-Z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
  return `${base || 'symbol-eyes'}-symbol-art.${ext}`;
}

import { useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, Download, Loader2, X } from 'lucide-react';
import type {
  ExportCapabilities,
  ExportContainer,
  ExportProgress,
  ExportQuality,
  ExportResolution,
  ExportResult,
  SymbolSettings,
  VideoMetadata,
} from '../types/studio';
import {
  detectExportCapabilities,
  exportSymbolVideo,
  triggerBlobDownload,
} from '../engine/videoExporter';
import { computeExportDimensions, formatBytes, formatTimecode } from '../engine/videoUtils';

interface ExportModalProps {
  open: boolean;
  onClose: () => void;
  metadata: VideoMetadata;
  settings: SymbolSettings;
}

export function ExportModal({ open, onClose, metadata, settings }: ExportModalProps) {
  const [capabilities, setCapabilities] = useState<ExportCapabilities | null>(null);
  const [container, setContainer] = useState<ExportContainer>('mp4');
  const [resolution, setResolution] = useState<ExportResolution>('source');
  const [fps, setFps] = useState<number>(Math.round(metadata.fps) || 24);
  const [quality, setQuality] = useState<ExportQuality>('high');
  const [respectSpeed, setRespectSpeed] = useState(true);

  const [isExporting, setIsExporting] = useState(false);
  const [progress, setProgress] = useState<ExportProgress | null>(null);
  const [result, setResult] = useState<ExportResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setResult(null);
    setProgress(null);
    setFps(Math.max(12, Math.min(60, Math.round(metadata.fps) || 24)));

    detectExportCapabilities().then((caps) => {
      setCapabilities(caps);
      if (caps.h264Mp4Supported) {
        setContainer('mp4');
      } else {
        setContainer('webm');
      }
    });
  }, [open, metadata.fps]);

  useEffect(() => {
    if (!open) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isExporting) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [open, isExporting, onClose]);

  const targetDims = useMemo(
    () => computeExportDimensions(metadata.width, metadata.height, resolution),
    [metadata.width, metadata.height, resolution]
  );

  const outputDuration = respectSpeed ? metadata.duration / settings.speed : metadata.duration;
  const sourceFpsRounded = Math.max(12, Math.min(60, Math.round(metadata.fps) || 24));
  const fpsOptions = useMemo(() => {
    const unique = new Set<number>([sourceFpsRounded, 24, 30, 60]);
    return Array.from(unique).sort((a, b) => a - b);
  }, [sourceFpsRounded]);

  if (!open) return null;

  const handleStartExport = async () => {
    if (!capabilities) return;
    setError(null);
    setResult(null);
    setIsExporting(true);

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const exportRes = await exportSymbolVideo(
        metadata,
        settings,
        {
          container,
          resolution,
          fps,
          quality,
          respectSpeed,
        },
        capabilities,
        (p) => setProgress(p),
        controller.signal
      );

      setResult(exportRes);
      triggerBlobDownload(exportRes.blob, exportRes.filename);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        setError('Export cancelled.');
      } else {
        setError(err instanceof Error ? err.message : 'Video export failed.');
      }
    } finally {
      setIsExporting(false);
      abortRef.current = null;
    }
  };

  const handleCancel = () => {
    abortRef.current?.abort();
  };

  const engineDescription = !capabilities
    ? 'Checking browser encoder support...'
    : capabilities.h264Mp4Supported && container === 'mp4'
      ? 'WebCodecs H.264 MP4 hardware-accelerated encoding'
      : (capabilities.vp9WebmSupported || capabilities.vp8WebmSupported) && container === 'webm'
        ? `WebCodecs ${capabilities.vp9WebmSupported ? 'VP9' : 'VP8'} WebM encoding`
        : capabilities.mediaRecorderSupported
          ? 'MediaRecorder WebM browser fallback encoding'
          : 'No supported browser video encoder detected';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="export-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isExporting) {
          onClose();
        }
      }}
    >
      <div className="w-full max-w-md bg-[#0D0D10] border border-[#242429] rounded-lg shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#1E1E22]">
          <h2 id="export-modal-title" className="text-[15px] font-semibold text-white">
            Export Video
          </h2>
          <button
            type="button"
            disabled={isExporting}
            onClick={onClose}
            aria-label="Close export dialog"
            className="w-8 h-8 inline-flex items-center justify-center rounded-md text-[#8E8E93] hover:text-white hover:bg-[#1C1C20] transition-colors disabled:opacity-40"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 space-y-5">
          {!isExporting && !result && (
            <>
              {/* Summary Row */}
              <div className="flex items-center justify-between text-[12px] font-mono tabular-nums text-[#A1A1AA] pb-4 border-b border-[#1A1A1E]">
                <span>
                  {targetDims.width}×{targetDims.height}
                </span>
                <span>{fps} fps</span>
                <span>{formatTimecode(outputDuration)}</span>
              </div>

              {/* Format */}
              <div className="space-y-2">
                <label className="block text-[12px] font-medium text-[#C7C7CC]">Container</label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={capabilities !== null && !capabilities.h264Mp4Supported}
                    onClick={() => setContainer('mp4')}
                    className={`py-2 text-[13px] font-medium rounded-md border transition-colors disabled:opacity-35 disabled:cursor-not-allowed ${
                      container === 'mp4'
                        ? 'bg-white text-black border-white'
                        : 'bg-[#141417] text-[#C7C7CC] border-[#26262B] hover:border-[#3F3F46]'
                    }`}
                  >
                    MP4 (H.264)
                  </button>
                  <button
                    type="button"
                    onClick={() => setContainer('webm')}
                    className={`py-2 text-[13px] font-medium rounded-md border transition-colors ${
                      container === 'webm'
                        ? 'bg-white text-black border-white'
                        : 'bg-[#141417] text-[#C7C7CC] border-[#26262B] hover:border-[#3F3F46]'
                    }`}
                  >
                    WebM
                  </button>
                </div>
                <p className="text-[11px] text-[#71717A]">{engineDescription}</p>
              </div>

              {/* Resolution & FPS */}
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label htmlFor="export-res" className="block text-[12px] font-medium text-[#C7C7CC]">
                    Resolution
                  </label>
                  <select
                    id="export-res"
                    value={resolution}
                    onChange={(e) => setResolution(e.target.value as ExportResolution)}
                    className="w-full h-9 px-2.5 text-[13px] bg-[#141417] text-white border border-[#26262B] rounded-md"
                  >
                    <option value="source">Match Source</option>
                    <option value="1080p">1080p</option>
                    <option value="720p">720p</option>
                    <option value="480p">480p</option>
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="export-fps" className="block text-[12px] font-medium text-[#C7C7CC]">
                    Frame Rate
                  </label>
                  <select
                    id="export-fps"
                    value={fps}
                    onChange={(e) => setFps(Number(e.target.value))}
                    className="w-full h-9 px-2.5 text-[13px] font-mono bg-[#141417] text-white border border-[#26262B] rounded-md"
                  >
                    {fpsOptions.map((val) => (
                      <option key={val} value={val}>
                        {val} fps{val === sourceFpsRounded ? ' (source)' : ''}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Quality */}
              <div className="space-y-2">
                <label className="block text-[12px] font-medium text-[#C7C7CC]">Encoding Quality</label>
                <div className="grid grid-cols-3 gap-2">
                  {(['standard', 'high', 'master'] as ExportQuality[]).map((q) => (
                    <button
                      key={q}
                      type="button"
                      onClick={() => setQuality(q)}
                      className={`py-1.5 text-[12px] font-medium capitalize rounded-md border transition-colors ${
                        quality === q
                          ? 'bg-[#F5F5F7] text-black border-[#F5F5F7]'
                          : 'bg-[#141417] text-[#C7C7CC] border-[#26262B] hover:border-[#3F3F46]'
                      }`}
                    >
                      {q}
                    </button>
                  ))}
                </div>
              </div>

              {/* Respect playback speed */}
              <label className="flex items-center justify-between cursor-pointer pt-1">
                <span className="text-[12px] text-[#C7C7CC]">
                  Apply current speed ({settings.speed.toFixed(2)}×)
                </span>
                <input
                  type="checkbox"
                  checked={respectSpeed}
                  onChange={(e) => setRespectSpeed(e.target.checked)}
                  className="w-4 h-4 accent-white rounded"
                />
              </label>
            </>
          )}

          {/* Encoding Progress State */}
          {isExporting && progress && (
            <div className="py-4 space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5 text-[13px] font-medium text-white">
                  <Loader2 className="w-4 h-4 animate-spin text-white" aria-hidden="true" />
                  <span>
                    {progress.phase === 'preparing'
                      ? 'Preparing video stream'
                      : progress.phase === 'finalizing'
                        ? 'Muxing output file'
                        : 'Encoding frames'}
                  </span>
                </div>
                <span className="font-mono tabular-nums text-[13px] text-white">
                  {progress.percent}%
                </span>
              </div>

              <div className="w-full h-1.5 bg-[#1F1F24] rounded-full overflow-hidden">
                <div
                  className="h-full bg-white transition-all duration-150"
                  style={{ width: `${progress.percent}%` }}
                />
              </div>

              <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-[#8E8E93]">
                <span>
                  Frame {progress.currentFrame} / {progress.totalFrames}
                </span>
                <span>{(progress.elapsedMs / 1000).toFixed(1)}s elapsed</span>
              </div>
              <p className="text-[11px] text-[#71717A]">{progress.engineLabel}</p>
            </div>
          )}

          {/* Completed State */}
          {!isExporting && result && (
            <div className="py-3 space-y-4">
              <div className="flex items-start gap-3">
                <CheckCircle2 className="w-5 h-5 text-white shrink-0 mt-0.5" aria-hidden="true" />
                <div className="space-y-1 min-w-0">
                  <p className="text-[14px] font-semibold text-white">Export complete</p>
                  <p className="text-[12px] text-[#A1A1AA] truncate" title={result.filename}>
                    {result.filename}
                  </p>
                  <p className="text-[11px] font-mono tabular-nums text-[#8E8E93]">
                    {result.width}×{result.height} · {result.fps} fps · {formatBytes(result.blob.size)} ·{' '}
                    {result.engineLabel}
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* Error State */}
          {error && (
            <div className="flex items-start gap-2.5 p-3 rounded-md bg-[#181012] border border-[#5A242B] text-[12px] text-[#F7C5CB]">
              <AlertCircle className="w-4 h-4 shrink-0 text-[#F06B7A] mt-0.5" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2.5 px-6 py-4 bg-[#09090B] border-t border-[#1E1E22]">
          {isExporting ? (
            <button
              type="button"
              onClick={handleCancel}
              className="px-4 py-2 text-[13px] font-medium text-[#E5E5EA] bg-[#18181B] hover:bg-[#27272A] rounded-md transition-colors"
            >
              Cancel Export
            </button>
          ) : result ? (
            <>
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-[13px] font-medium text-[#A1A1AA] hover:text-white transition-colors"
              >
                Done
              </button>
              <button
                type="button"
                onClick={() => triggerBlobDownload(result.blob, result.filename)}
                className="inline-flex items-center gap-2 px-4 py-2 text-[13px] font-semibold bg-white text-black rounded-md hover:bg-[#E5E5EA] transition-colors"
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                Download Again
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-[13px] font-medium text-[#A1A1AA] hover:text-white transition-colors"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={!capabilities || capabilities.preferredEngine === 'unsupported'}
                onClick={handleStartExport}
                className="inline-flex items-center gap-2 px-4 py-2 text-[13px] font-semibold bg-white text-black rounded-md hover:bg-[#E5E5EA] transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                Start Export
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  DEFAULT_SETTINGS,
  SAMPLE_VIDEO_NAME,
  SAMPLE_VIDEO_URL,
  type SymbolSettings,
  type VideoMetadata,
  type ViewMode,
} from './types/studio';
import {
  createSymbolRendererContext,
  renderSymbolFrame,
  type SymbolRendererContext,
} from './engine/symbolRenderer';
import { validateVideoFile } from './engine/videoUtils';
import { TopBar } from './components/TopBar';
import { StageViewport } from './components/StageViewport';
import { TransportBar } from './components/TransportBar';
import { InspectorPanel } from './components/InspectorPanel';
import { ExportModal } from './components/ExportModal';

interface VideoFrameCallbackMetadata {
  mediaTime: number;
  presentedFrames: number;
}

type VideoWithRVFC = HTMLVideoElement & {
  requestVideoFrameCallback?: (
    cb: (now: number, meta: VideoFrameCallbackMetadata) => void
  ) => number;
  cancelVideoFrameCallback?: (handle: number) => void;
};

export default function App() {
  const [viewMode, setViewMode] = useState<ViewMode>('monitor');
  const [settings, setSettings] = useState<SymbolSettings>(DEFAULT_SETTINGS);
  const [metadata, setMetadata] = useState<VideoMetadata | null>(null);
  const [isLoadingVideo, setIsLoadingVideo] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [gridDimensions, setGridDimensions] = useState({ cols: 0, rows: 0 });
  const [exportOpen, setExportOpen] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const previewVideoRef = useRef<HTMLVideoElement | null>(null);
  const symbolCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const originalCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const rendererCtxRef = useRef<SymbolRendererContext | null>(null);
  const settingsRef = useRef<SymbolSettings>(settings);
  const metadataRef = useRef<VideoMetadata | null>(metadata);
  const objectUrlRef = useRef<string | null>(null);
  const viewModeRef = useRef<ViewMode>(viewMode);
  const fpsSampleRef = useRef<{ startMediaTime: number; startFrames: number; done: boolean }>({
    startMediaTime: 0,
    startFrames: 0,
    done: false,
  });

  useEffect(() => {
    settingsRef.current = settings;
  }, [settings]);

  useEffect(() => {
    metadataRef.current = metadata;
  }, [metadata]);

  useEffect(() => {
    viewModeRef.current = viewMode;
  }, [viewMode]);

  const ensureRendererCtx = useCallback(() => {
    if (!rendererCtxRef.current) {
      rendererCtxRef.current = createSymbolRendererContext();
    }
    return rendererCtxRef.current;
  }, []);

  /** Sizes canvases to match the video's native aspect ratio cleanly for sharp glyphs */
  const syncCanvasDimensions = useCallback((video: HTMLVideoElement) => {
    const srcW = video.videoWidth;
    const srcH = video.videoHeight;
    if (srcW <= 0 || srcH <= 0) return;

    const maxRenderEdge = 1440;
    const scale = Math.min(1, maxRenderEdge / Math.max(srcW, srcH));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const targetW = Math.max(2, Math.round(srcW * scale * dpr));
    const targetH = Math.max(2, Math.round(srcH * scale * dpr));

    const symCanvas = symbolCanvasRef.current;
    if (symCanvas && (symCanvas.width !== targetW || symCanvas.height !== targetH)) {
      symCanvas.width = targetW;
      symCanvas.height = targetH;
    }

    const origCanvas = originalCanvasRef.current;
    if (origCanvas && (origCanvas.width !== targetW || origCanvas.height !== targetH)) {
      origCanvas.width = targetW;
      origCanvas.height = targetH;
    }
  }, []);

  const drawCurrentFrame = useCallback(() => {
    const video = previewVideoRef.current;
    const symCanvas = symbolCanvasRef.current;
    if (!video || !symCanvas || video.readyState < 2) return;

    syncCanvasDimensions(video);

    const symCtx = symCanvas.getContext('2d', { alpha: false });
    if (!symCtx) return;

    const rendererCtx = ensureRendererCtx();
    const dims = renderSymbolFrame(
      video,
      video.videoWidth,
      video.videoHeight,
      symCanvas,
      symCtx,
      settingsRef.current,
      rendererCtx
    );

    if (dims.cols > 0) {
      setGridDimensions((prev) =>
        prev.cols === dims.cols && prev.rows === dims.rows ? prev : dims
      );
    }

    const origCanvas = originalCanvasRef.current;
    if (origCanvas && viewModeRef.current !== 'monitor') {
      const origCtx = origCanvas.getContext('2d', { alpha: false });
      if (origCtx) {
        origCtx.drawImage(video, 0, 0, origCanvas.width, origCanvas.height);
      }
    }
  }, [ensureRendererCtx, syncCanvasDimensions]);

  const loadVideoSource = useCallback(
    (source: { url: string; name: string; isSample: boolean; fileSize?: number }) => {
      const video = previewVideoRef.current;
      if (!video) return;

      setErrorMessage(null);
      setIsLoadingVideo(true);
      setIsPlaying(false);
      setCurrentTime(0);

      fpsSampleRef.current = { startMediaTime: 0, startFrames: 0, done: source.isSample };

      video.pause();
      video.src = source.url;
      video.playbackRate = settingsRef.current.speed;
      video.load();

      const cleanup = () => {
        video.removeEventListener('loadeddata', onLoaded);
        video.removeEventListener('error', onError);
      };

      const onLoaded = () => {
        cleanup();
        const width = video.videoWidth || 1280;
        const height = video.videoHeight || 720;
        const duration = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 0;

        const nextMeta: VideoMetadata = {
          name: source.name,
          url: source.url,
          isSample: source.isSample,
          fileSize: source.fileSize,
          width,
          height,
          duration,
          fps: source.isSample ? 24 : 30,
          fpsEstimated: !source.isSample,
        };

        setMetadata(nextMeta);
        metadataRef.current = nextMeta;
        setIsLoadingVideo(false);

        // Render initial frame cleanly, then begin looping playback automatically
        requestAnimationFrame(() => {
          drawCurrentFrame();
          video
            .play()
            .then(() => setIsPlaying(true))
            .catch(() => {
              // Autoplay blocked; keep crisp frame ready for user click
              setIsPlaying(false);
            });
        });
      };

      const onError = () => {
        cleanup();
        setIsLoadingVideo(false);
        setErrorMessage(
          source.isSample
            ? 'Could not load the sample video. Please upload an MP4, MOV, or WebM file.'
            : 'Unable to decode this video file. Try exporting it as standard H.264 MP4 or WebM.'
        );
      };

      video.addEventListener('loadeddata', onLoaded);
      video.addEventListener('error', onError);
    },
    [drawCurrentFrame]
  );

  // Load the attached blinking eyes sample video immediately on first visit
  useEffect(() => {
    loadVideoSource({
      url: SAMPLE_VIDEO_URL,
      name: SAMPLE_VIDEO_NAME,
      isSample: true,
    });

    return () => {
      if (objectUrlRef.current) {
        URL.revokeObjectURL(objectUrlRef.current);
        objectUrlRef.current = null;
      }
    };
  }, [loadVideoSource]);

  const handleFileUpload = useCallback(
    (file: File) => {
      const validationError = validateVideoFile(file);
      if (validationError) {
        setErrorMessage(validationError);
        return;
      }

      if (objectUrlRef.current) {
        URL.revokeObjectURL(objectUrlRef.current);
        objectUrlRef.current = null;
      }

      const url = URL.createObjectURL(file);
      objectUrlRef.current = url;

      loadVideoSource({
        url,
        name: file.name,
        isSample: false,
        fileSize: file.size,
      });
    },
    [loadVideoSource]
  );

  const handleLoadSample = useCallback(() => {
    if (objectUrlRef.current) {
      URL.revokeObjectURL(objectUrlRef.current);
      objectUrlRef.current = null;
    }
    loadVideoSource({
      url: SAMPLE_VIDEO_URL,
      name: SAMPLE_VIDEO_NAME,
      isSample: true,
    });
  }, [loadVideoSource]);

  const handleTriggerUpload = useCallback(() => {
    fileInputRef.current?.click();
  }, []);

  const handleFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      handleFileUpload(file);
    }
    e.target.value = '';
  };

  // Keep video playback rate synced with speed slider
  useEffect(() => {
    const video = previewVideoRef.current;
    if (video) {
      video.playbackRate = settings.speed;
    }
  }, [settings.speed]);

  // Re-render current frame whenever settings or view mode change (even while paused)
  useEffect(() => {
    drawCurrentFrame();
  }, [settings, viewMode, metadata, drawCurrentFrame]);

  // High-precision frame loop (prefers requestVideoFrameCallback, falls back to requestAnimationFrame)
  useEffect(() => {
    const video = previewVideoRef.current as VideoWithRVFC | null;
    if (!video) return;

    let active = true;
    let rafId = 0;
    let rvfcId = 0;
    let lastTimeUiUpdate = 0;

    const updateTimeUI = (t: number) => {
      const now = performance.now();
      if (now - lastTimeUiUpdate > 33) {
        lastTimeUiUpdate = now;
        setCurrentTime(t);
      }
    };

    const sampleFps = (meta: VideoFrameCallbackMetadata) => {
      const sampler = fpsSampleRef.current;
      if (sampler.done || !video.playbackRate) return;
      if (sampler.startFrames === 0) {
        sampler.startMediaTime = meta.mediaTime;
        sampler.startFrames = meta.presentedFrames;
        return;
      }
      const deltaMedia = meta.mediaTime - sampler.startMediaTime;
      const deltaFrames = meta.presentedFrames - sampler.startFrames;
      if (deltaMedia >= 0.75 && deltaFrames >= 10) {
        const rawFps = deltaFrames / deltaMedia;
        if (rawFps >= 12 && rawFps <= 65) {
          const snapped =
            Math.abs(rawFps - 24) < 1.5
              ? 24
              : Math.abs(rawFps - 25) < 1.2
                ? 25
                : Math.abs(rawFps - 30) < 1.5
                  ? 30
                  : Math.abs(rawFps - 60) < 2.5
                    ? 60
                    : Math.round(rawFps);
          sampler.done = true;
          setMetadata((prev) =>
            prev && !prev.isSample ? { ...prev, fps: snapped, fpsEstimated: false } : prev
          );
        }
      }
    };

    const onVideoFrame = (_now: number, meta: VideoFrameCallbackMetadata) => {
      if (!active) return;
      drawCurrentFrame();
      sampleFps(meta);
      updateTimeUI(video.currentTime);
      if (video.requestVideoFrameCallback) {
        rvfcId = video.requestVideoFrameCallback(onVideoFrame);
      }
    };

    const onRaf = () => {
      if (!active) return;
      if (!video.paused && !video.ended) {
        drawCurrentFrame();
        updateTimeUI(video.currentTime);
      }
      rafId = window.requestAnimationFrame(onRaf);
    };

    const onSeeked = () => {
      drawCurrentFrame();
      setCurrentTime(video.currentTime);
    };

    const onPlay = () => setIsPlaying(true);
    const onPause = () => setIsPlaying(false);

    video.addEventListener('seeked', onSeeked);
    video.addEventListener('play', onPlay);
    video.addEventListener('pause', onPause);

    if (video.requestVideoFrameCallback) {
      rvfcId = video.requestVideoFrameCallback(onVideoFrame);
    } else {
      rafId = window.requestAnimationFrame(onRaf);
    }

    return () => {
      active = false;
      video.removeEventListener('seeked', onSeeked);
      video.removeEventListener('play', onPlay);
      video.removeEventListener('pause', onPause);
      if (rvfcId && video.cancelVideoFrameCallback) {
        video.cancelVideoFrameCallback(rvfcId);
      }
      if (rafId) {
        window.cancelAnimationFrame(rafId);
      }
    };
  }, [drawCurrentFrame]);

  const handleTogglePlay = useCallback(() => {
    const video = previewVideoRef.current;
    if (!video || !metadataRef.current) return;

    if (video.paused || video.ended) {
      if (video.ended) video.currentTime = 0;
      video
        .play()
        .then(() => setIsPlaying(true))
        .catch(() => {
          setErrorMessage('Could not start video playback.');
        });
    } else {
      video.pause();
      setIsPlaying(false);
    }
  }, []);

  const handleRestart = useCallback(() => {
    const video = previewVideoRef.current;
    if (!video || !metadataRef.current) return;
    video.currentTime = 0;
    setCurrentTime(0);
    video
      .play()
      .then(() => setIsPlaying(true))
      .catch(() => setIsPlaying(false));
  }, []);

  const handleStepFrame = useCallback((direction: -1 | 1) => {
    const video = previewVideoRef.current;
    const meta = metadataRef.current;
    if (!video || !meta) return;

    video.pause();
    setIsPlaying(false);
    const frameDur = 1 / Math.max(12, meta.fps || 24);
    const nextTime = Math.max(0, Math.min(meta.duration, video.currentTime + direction * frameDur));
    video.currentTime = nextTime;
    setCurrentTime(nextTime);
  }, []);

  const handleSeek = useCallback((time: number) => {
    const video = previewVideoRef.current;
    const meta = metadataRef.current;
    if (!video || !meta) return;
    const clamped = Math.max(0, Math.min(meta.duration, time));
    video.currentTime = clamped;
    setCurrentTime(clamped);
  }, []);

  const handleUpdateSettings = useCallback((partial: Partial<SymbolSettings>) => {
    setSettings((prev) => ({ ...prev, ...partial }));
  }, []);

  const handleResetSettings = useCallback(() => {
    setSettings(DEFAULT_SETTINGS);
  }, []);

  // Keyboard shortcuts for desktop editing flow
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (exportOpen) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'SELECT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable)
      ) {
        return;
      }

      if (e.code === 'Space') {
        e.preventDefault();
        handleTogglePlay();
      } else if (e.key === 'r' || e.key === 'R') {
        e.preventDefault();
        handleRestart();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        handleStepFrame(-1);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        handleStepFrame(1);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [exportOpen, handleTogglePlay, handleRestart, handleStepFrame]);

  return (
    <div id="top" className="min-h-screen lg:h-screen flex flex-col bg-black text-[#F5F5F7] lg:overflow-hidden">
      {/* Hidden native file input */}
      <input
        ref={fileInputRef}
        type="file"
        accept="video/mp4,video/quicktime,video/webm,.mp4,.mov,.webm,.m4v"
        onChange={handleFileInputChange}
        className="hidden"
      />

      <TopBar
        viewMode={viewMode}
        onChangeViewMode={setViewMode}
        onOpenExport={() => {
          const video = previewVideoRef.current;
          if (video && !video.paused) {
            video.pause();
            setIsPlaying(false);
          }
          setExportOpen(true);
        }}
        hasVideo={Boolean(metadata)}
      />

      {/* Mobile view mode strip */}
      <div className="sm:hidden flex items-center border-b border-[#1E1E22] bg-[#070709] px-4">
        {(['monitor', 'split', 'side-by-side'] as ViewMode[]).map((mode) => (
          <button
            key={mode}
            type="button"
            onClick={() => setViewMode(mode)}
            className={`flex-1 py-2.5 text-[12px] font-medium border-b-2 transition-colors ${
              viewMode === mode
                ? 'border-white text-white'
                : 'border-transparent text-[#8E8E93]'
            }`}
          >
            {mode === 'side-by-side' ? 'Compare' : mode === 'split' ? 'Split' : 'Monitor'}
          </button>
        ))}
      </div>

      {/* Main Studio Workspace */}
      <main className="flex-1 min-h-0 flex flex-col lg:flex-row">
        <div className="flex-1 min-w-0 min-h-[380px] lg:min-h-0 flex flex-col">
          <StageViewport
            viewMode={viewMode}
            metadata={metadata}
            symbolCanvasRef={symbolCanvasRef}
            originalCanvasRef={originalCanvasRef}
            isLoadingVideo={isLoadingVideo}
            errorMessage={errorMessage}
            onFileDrop={handleFileUpload}
            onTriggerUpload={handleTriggerUpload}
            onClearError={() => setErrorMessage(null)}
            onTogglePlay={handleTogglePlay}
          />

          <TransportBar
            metadata={metadata}
            isPlaying={isPlaying}
            currentTime={currentTime}
            duration={metadata?.duration ?? 0}
            speed={settings.speed}
            onTogglePlay={handleTogglePlay}
            onRestart={handleRestart}
            onStepFrame={handleStepFrame}
            onSeek={handleSeek}
            onTriggerUpload={handleTriggerUpload}
            onLoadSample={handleLoadSample}
          />
        </div>

        <InspectorPanel
          metadata={metadata}
          settings={settings}
          previewVideoRef={previewVideoRef}
          gridDimensions={gridDimensions}
          onUpdateSettings={handleUpdateSettings}
          onResetSettings={handleResetSettings}
          onTriggerUpload={handleTriggerUpload}
        />
      </main>

      {metadata && (
        <ExportModal
          open={exportOpen}
          onClose={() => setExportOpen(false)}
          metadata={metadata}
          settings={settings}
        />
      )}
    </div>
  );
}

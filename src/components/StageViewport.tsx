import { useCallback, useEffect, useRef, useState } from 'react';
import { MoveHorizontal, Upload, AlertCircle, Loader2 } from 'lucide-react';
import type { VideoMetadata, ViewMode } from '../types/studio';

interface StageViewportProps {
  viewMode: ViewMode;
  metadata: VideoMetadata | null;
  symbolCanvasRef: React.RefObject<HTMLCanvasElement | null>;
  originalCanvasRef: React.RefObject<HTMLCanvasElement | null>;
  isLoadingVideo: boolean;
  errorMessage: string | null;
  onFileDrop: (file: File) => void;
  onTriggerUpload: () => void;
  onClearError: () => void;
  onTogglePlay: () => void;
}

export function StageViewport({
  viewMode,
  metadata,
  symbolCanvasRef,
  originalCanvasRef,
  isLoadingVideo,
  errorMessage,
  onFileDrop,
  onTriggerUpload,
  onClearError,
  onTogglePlay,
}: StageViewportProps) {
  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const [splitPercent, setSplitPercent] = useState(50);
  const [isDraggingSplit, setIsDraggingSplit] = useState(false);
  const [fittedBox, setFittedBox] = useState<{ width: number; height: number } | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const splitContainerRef = useRef<HTMLDivElement | null>(null);
  const dragDepthRef = useRef(0);

  const aspectRatio = metadata ? `${metadata.width} / ${metadata.height}` : '16 / 9';

  useEffect(() => {
    const el = stageRef.current;
    if (!el || !metadata || viewMode === 'side-by-side') {
      setFittedBox(null);
      return;
    }

    const computeFit = () => {
      const style = window.getComputedStyle(el);
      const padX = parseFloat(style.paddingLeft) + parseFloat(style.paddingRight);
      const padY = parseFloat(style.paddingTop) + parseFloat(style.paddingBottom);
      const availW = Math.max(1, el.clientWidth - padX);
      const availH = Math.max(1, el.clientHeight - padY);
      const vidAspect = metadata.width / metadata.height;

      let width = availW;
      let height = width / vidAspect;
      if (height > availH) {
        height = availH;
        width = height * vidAspect;
      }

      setFittedBox({
        width: Math.floor(width),
        height: Math.floor(height),
      });
    };

    computeFit();
    const ro = new ResizeObserver(computeFit);
    ro.observe(el);
    return () => ro.disconnect();
  }, [metadata, viewMode]);

  const updateSplitFromClientX = useCallback((clientX: number) => {
    const el = splitContainerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return;
    const next = ((clientX - rect.left) / rect.width) * 100;
    setSplitPercent(Math.max(4, Math.min(96, next)));
  }, []);

  useEffect(() => {
    if (!isDraggingSplit) return;

    const handleMove = (e: PointerEvent) => updateSplitFromClientX(e.clientX);
    const handleUp = () => setIsDraggingSplit(false);

    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
    return () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
    };
  }, [isDraggingSplit, updateSplitFromClientX]);

  const handleDragEnter = (e: React.DragEvent) => {
    e.preventDefault();
    dragDepthRef.current += 1;
    if (e.dataTransfer.types.includes('Files')) {
      setIsDraggingFile(true);
    }
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    dragDepthRef.current -= 1;
    if (dragDepthRef.current <= 0) {
      dragDepthRef.current = 0;
      setIsDraggingFile(false);
    }
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    dragDepthRef.current = 0;
    setIsDraggingFile(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      onFileDrop(file);
    }
  };

  return (
    <div
      ref={stageRef}
      className="relative flex-1 min-h-0 flex flex-col items-center justify-center bg-black p-4 md:p-6 overflow-hidden select-none"
      onDragEnter={handleDragEnter}
      onDragLeave={handleDragLeave}
      onDragOver={handleDragOver}
      onDrop={handleDrop}
    >
      {/* Inline error banner */}
      {errorMessage && (
        <div
          role="alert"
          className="absolute top-4 left-1/2 -translate-x-1/2 z-30 max-w-lg w-[calc(100%-2rem)] flex items-center justify-between gap-3 px-4 py-2.5 bg-[#181012] border border-[#5A242B] rounded-md text-[13px] text-[#F7C5CB]"
        >
          <span className="flex items-center gap-2 min-w-0">
            <AlertCircle className="w-4 h-4 shrink-0 text-[#F06B7A]" aria-hidden="true" />
            <span className="truncate">{errorMessage}</span>
          </span>
          <button
            type="button"
            onClick={onClearError}
            className="text-[12px] font-medium text-[#F5F5F7] hover:underline whitespace-nowrap shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Main Viewport Container */}
      {metadata ? (
        viewMode === 'side-by-side' ? (
          <div className="w-full h-full max-w-[1440px] grid grid-cols-1 md:grid-cols-2 gap-3 md:gap-4 items-center justify-center min-h-0">
            {/* Original Clip Pane */}
            <div className="flex flex-col items-center justify-center min-h-0 h-full gap-2">
              <div
                className="relative max-w-full max-h-full bg-[#09090B] border border-[#1E1E22] overflow-hidden flex items-center justify-center"
                style={{ aspectRatio }}
              >
                <canvas
                  ref={originalCanvasRef}
                  onClick={onTogglePlay}
                  className="w-full h-full object-contain block cursor-pointer"
                />
              </div>
              <span className="text-[12px] text-[#8E8E93] font-medium">Original</span>
            </div>

            {/* Symbol Output Pane */}
            <div className="flex flex-col items-center justify-center min-h-0 h-full gap-2">
              <div
                className="relative max-w-full max-h-full bg-black border border-[#1E1E22] overflow-hidden flex items-center justify-center"
                style={{ aspectRatio }}
              >
                <canvas
                  ref={symbolCanvasRef}
                  onClick={onTogglePlay}
                  className="w-full h-full object-contain block cursor-pointer"
                />
              </div>
              <span className="text-[12px] text-[#E5E5EA] font-medium">Symbol Typography</span>
            </div>
          </div>
        ) : (
          /* Monitor or Split Wipe View */
          <div className="relative w-full h-full flex items-center justify-center min-h-0">
            <div
              ref={splitContainerRef}
              className="relative bg-black border border-[#1E1E22] overflow-hidden shadow-2xl"
              style={
                fittedBox
                  ? { width: fittedBox.width, height: fittedBox.height }
                  : { aspectRatio, maxWidth: '100%', maxHeight: '100%' }
              }
            >
              {/* Primary Symbol Canvas */}
              <canvas
                ref={symbolCanvasRef}
                onClick={onTogglePlay}
                className="w-full h-full block object-contain cursor-pointer"
              />

              {/* Split Wipe Original Layer */}
              <div
                aria-hidden={viewMode !== 'split'}
                className={`absolute inset-0 pointer-events-none transition-opacity duration-150 ${
                  viewMode === 'split' ? 'opacity-100' : 'opacity-0'
                }`}
                style={{
                  clipPath: `inset(0 ${100 - splitPercent}% 0 0)`,
                }}
              >
                <canvas
                  ref={originalCanvasRef}
                  className="w-full h-full block object-contain"
                />
              </div>

              {/* Draggable Split Handle */}
              {viewMode === 'split' && (
                <>
                  <div
                    className="absolute top-0 bottom-0 z-20 -translate-x-1/2 cursor-ew-resize group flex items-center justify-center w-6"
                    style={{ left: `${splitPercent}%` }}
                    role="slider"
                    aria-label="Split comparison divider"
                    aria-valuemin={4}
                    aria-valuemax={96}
                    aria-valuenow={Math.round(splitPercent)}
                    tabIndex={0}
                    onPointerDown={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      setIsDraggingSplit(true);
                      updateSplitFromClientX(e.clientX);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'ArrowLeft') setSplitPercent((v) => Math.max(4, v - 4));
                      if (e.key === 'ArrowRight') setSplitPercent((v) => Math.min(96, v + 4));
                    }}
                  >
                    <div className="w-[1px] h-full bg-white/80 group-hover:bg-white transition-colors" />
                    <div className="absolute w-7 h-7 rounded-full bg-black/85 border border-white/80 flex items-center justify-center text-white shadow-md">
                      <MoveHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
                    </div>
                  </div>
                  <div className="absolute top-3 left-3 z-10 pointer-events-none px-2 py-1 bg-black/70 text-[11px] font-medium text-[#E5E5EA] rounded-sm">
                    Original
                  </div>
                  <div className="absolute top-3 right-3 z-10 pointer-events-none px-2 py-1 bg-black/70 text-[11px] font-medium text-[#E5E5EA] rounded-sm">
                    Symbols
                  </div>
                </>
              )}

              {/* Loading Overlay */}
              {isLoadingVideo && (
                <div className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-3 bg-black/85">
                  <Loader2 className="w-6 h-6 text-white animate-spin" aria-hidden="true" />
                  <p className="text-[13px] text-[#E5E5EA]">Decoding video stream locally...</p>
                </div>
              )}
            </div>
          </div>
        )
      ) : (
        /* Empty Dropzone State */
        <div className="w-full max-w-xl flex flex-col items-center justify-center text-center p-10 border border-dashed border-[#2C2C30] rounded-lg bg-[#08080A]">
          <div className="w-12 h-12 rounded-full bg-[#141416] border border-[#26262A] flex items-center justify-center mb-5">
            <Upload className="w-5 h-5 text-[#E5E5EA]" aria-hidden="true" />
          </div>
          <h2 className="text-[18px] font-semibold tracking-tight text-white mb-2">
            Drop a blinking eyes video
          </h2>
          <p className="text-[14px] text-[#8E8E93] max-w-sm leading-relaxed mb-6">
            Upload an MP4, MOV, or WebM clip. Every frame converts locally in your browser into
            animated mathematical symbols.
          </p>
          <button
            type="button"
            onClick={onTriggerUpload}
            className="px-5 py-2.5 text-[13px] font-semibold bg-white text-black rounded-md hover:bg-[#E5E5EA] transition-colors"
          >
            Choose Video File
          </button>
        </div>
      )}

      {/* Drag-and-Drop Overlay */}
      {isDraggingFile && (
        <div className="absolute inset-3 z-40 rounded-lg border border-dashed border-white bg-black/85 flex flex-col items-center justify-center pointer-events-none">
          <Upload className="w-7 h-7 text-white mb-3" aria-hidden="true" />
          <p className="text-[15px] font-medium text-white">Drop video to load into studio</p>
          <p className="text-[13px] text-[#8E8E93] mt-1">MP4, MOV, or WebM · Processed locally</p>
        </div>
      )}
    </div>
  );
}

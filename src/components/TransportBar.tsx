import {
  Pause,
  Play,
  RotateCcw,
  SkipBack,
  SkipForward,
  Upload,
} from 'lucide-react';
import type { VideoMetadata } from '../types/studio';
import { formatTimecode } from '../engine/videoUtils';

interface TransportBarProps {
  metadata: VideoMetadata | null;
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  speed: number;
  onTogglePlay: () => void;
  onRestart: () => void;
  onStepFrame: (direction: -1 | 1) => void;
  onSeek: (time: number) => void;
  onTriggerUpload: () => void;
  onLoadSample: () => void;
}

export function TransportBar({
  metadata,
  isPlaying,
  currentTime,
  duration,
  speed,
  onTogglePlay,
  onRestart,
  onStepFrame,
  onSeek,
  onTriggerUpload,
  onLoadSample,
}: TransportBarProps) {
  const safeDuration = duration > 0 ? duration : 1;
  const progressPercent = Math.max(0, Math.min(100, (currentTime / safeDuration) * 100));

  return (
    <div className="shrink-0 bg-[#070709] border-t border-[#1E1E22] px-4 md:px-6 pt-3 pb-3.5">
      {/* Timeline Scrubber */}
      <div className="flex items-center gap-3 mb-2.5">
        <span className="font-mono tabular-nums text-[12px] text-[#F5F5F7] w-[62px] shrink-0">
          {formatTimecode(currentTime)}
        </span>

        <div className="relative flex-1 flex items-center">
          <input
            type="range"
            min={0}
            max={safeDuration}
            step={0.01}
            value={Math.min(currentTime, safeDuration)}
            disabled={!metadata}
            onChange={(e) => onSeek(Number(e.target.value))}
            aria-label="Timeline scrubber"
            className="studio-slider disabled:opacity-40"
            style={{ '--slider-percent': `${progressPercent}%` } as React.CSSProperties}
          />
        </div>

        <span className="font-mono tabular-nums text-[12px] text-[#8E8E93] w-[62px] text-right shrink-0">
          {formatTimecode(duration)}
        </span>
      </div>

      {/* Transport Controls & Metadata */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onRestart}
            disabled={!metadata}
            title="Restart (R)"
            aria-label="Restart video"
            className="w-9 h-9 inline-flex items-center justify-center rounded-md text-[#C7C7CC] hover:text-white hover:bg-[#18181B] transition-colors disabled:opacity-35 disabled:cursor-not-allowed"
          >
            <RotateCcw className="w-4 h-4" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={() => onStepFrame(-1)}
            disabled={!metadata}
            title="Previous frame (Left Arrow)"
            aria-label="Previous frame"
            className="w-9 h-9 inline-flex items-center justify-center rounded-md text-[#C7C7CC] hover:text-white hover:bg-[#18181B] transition-colors disabled:opacity-35 disabled:cursor-not-allowed"
          >
            <SkipBack className="w-4 h-4" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={onTogglePlay}
            disabled={!metadata}
            title="Play or Pause (Space)"
            aria-label={isPlaying ? 'Pause preview' : 'Play preview'}
            className="w-10 h-9 inline-flex items-center justify-center rounded-md bg-white text-black hover:bg-[#E5E5EA] transition-colors disabled:opacity-35 disabled:cursor-not-allowed mx-0.5"
          >
            {isPlaying ? (
              <Pause className="w-4 h-4 fill-current" aria-hidden="true" />
            ) : (
              <Play className="w-4 h-4 fill-current ml-0.5" aria-hidden="true" />
            )}
          </button>

          <button
            type="button"
            onClick={() => onStepFrame(1)}
            disabled={!metadata}
            title="Next frame (Right Arrow)"
            aria-label="Next frame"
            className="w-9 h-9 inline-flex items-center justify-center rounded-md text-[#C7C7CC] hover:text-white hover:bg-[#18181B] transition-colors disabled:opacity-35 disabled:cursor-not-allowed"
          >
            <SkipForward className="w-4 h-4" aria-hidden="true" />
          </button>

          {metadata && (
            <div className="hidden lg:flex items-center gap-2 ml-4 pl-4 border-l border-[#1E1E22] text-[12px] text-[#8E8E93] font-mono tabular-nums">
              <span>
                {metadata.width}×{metadata.height}
              </span>
              <span aria-hidden="true">·</span>
              <span>{Math.round(metadata.fps)} fps</span>
              <span aria-hidden="true">·</span>
              <span>{speed.toFixed(2)}×</span>
            </div>
          )}
        </div>

        <div className="flex items-center gap-2">
          {metadata && !metadata.isSample && (
            <button
              type="button"
              onClick={onLoadSample}
              className="px-3 py-1.5 text-[12px] font-medium text-[#A1A1AA] hover:text-white rounded-md hover:bg-[#18181B] transition-colors whitespace-nowrap shrink-0"
            >
              Load Sample
            </button>
          )}
          <button
            type="button"
            onClick={onTriggerUpload}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[12px] font-medium text-[#E5E5EA] bg-[#161619] hover:bg-[#222226] border border-[#27272A] rounded-md transition-colors whitespace-nowrap shrink-0"
          >
            <Upload className="w-3.5 h-3.5" aria-hidden="true" />
            Upload Video
          </button>
        </div>
      </div>
    </div>
  );
}

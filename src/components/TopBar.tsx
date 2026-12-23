import { Download } from 'lucide-react';
import type { ViewMode } from '../types/studio';

interface TopBarProps {
  viewMode: ViewMode;
  onChangeViewMode: (mode: ViewMode) => void;
  onOpenExport: () => void;
  hasVideo: boolean;
}

const VIEW_MODES: Array<{ id: ViewMode; label: string }> = [
  { id: 'monitor', label: 'Monitor' },
  { id: 'split', label: 'Split' },
  { id: 'side-by-side', label: 'Compare' },
];

export function TopBar({ viewMode, onChangeViewMode, onOpenExport, hasVideo }: TopBarProps) {
  return (
    <header className="h-14 shrink-0 flex items-center justify-between gap-8 px-5 md:px-6 bg-black border-b border-[#1E1E22]">
      {/* Zone 1: Single-line Brand Wordmark */}
      <a
        href="#top"
        onClick={(e) => e.preventDefault()}
        className="text-[15px] font-semibold tracking-[-0.015em] text-[#F5F5F7] whitespace-nowrap shrink-0"
      >
        Symbol Eyes Studio
      </a>

      {/* Zone 2: Clean single-line view navigation */}
      <nav aria-label="Workspace view" className="hidden sm:flex items-center gap-6">
        {VIEW_MODES.map((mode) => {
          const active = viewMode === mode.id;
          return (
            <button
              key={mode.id}
              type="button"
              onClick={() => onChangeViewMode(mode.id)}
              className={`relative h-14 flex items-center text-[13px] font-medium transition-colors whitespace-nowrap shrink-0 ${
                active ? 'text-white' : 'text-[#8E8E93] hover:text-[#E5E5EA]'
              }`}
            >
              {mode.label}
              {active && (
                <span
                  aria-hidden="true"
                  className="absolute bottom-0 left-0 right-0 h-[1.5px] bg-white"
                />
              )}
            </button>
          );
        })}
      </nav>

      {/* Zone 3: Single primary action */}
      <div className="flex items-center shrink-0">
        <button
          type="button"
          onClick={onOpenExport}
          disabled={!hasVideo}
          className="inline-flex items-center gap-2 px-4 py-2 text-[13px] font-semibold bg-white text-black rounded-md hover:bg-[#E5E5EA] active:scale-[0.99] transition-all disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap shrink-0"
        >
          <Download className="w-3.5 h-3.5" aria-hidden="true" />
          Export Video
        </button>
      </div>
    </header>
  );
}

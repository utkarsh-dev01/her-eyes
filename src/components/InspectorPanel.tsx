import { RotateCcw, Upload } from 'lucide-react';
import {
  ALL_SYMBOLS,
  DEFAULT_SYMBOL_ORDER,
  STUDIO_PRESETS,
  type SymbolSettings,
  type VideoMetadata,
} from '../types/studio';
import { getActiveRampPreview } from '../engine/symbolRenderer';
import { formatBytes, formatTimecode } from '../engine/videoUtils';

interface InspectorPanelProps {
  metadata: VideoMetadata | null;
  settings: SymbolSettings;
  previewVideoRef: React.RefObject<HTMLVideoElement | null>;
  gridDimensions: { cols: number; rows: number };
  onUpdateSettings: (partial: Partial<SymbolSettings>) => void;
  onResetSettings: () => void;
  onTriggerUpload: () => void;
}

const SPEED_STOPS = [0.5, 1, 1.5, 2];

interface SliderRowProps {
  label: string;
  valueText: string;
  min: number;
  max: number;
  step: number;
  value: number;
  onChange: (value: number) => void;
}

function SliderRow({ label, valueText, min, max, step, value, onChange }: SliderRowProps) {
  const pct = ((value - min) / (max - min)) * 100;
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between text-[12px]">
        <label className="text-[#C7C7CC] font-medium">{label}</label>
        <span className="font-mono tabular-nums text-[#E5E5EA]">{valueText}</span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="studio-slider"
        style={{ '--slider-percent': `${pct}%` } as React.CSSProperties}
      />
    </div>
  );
}

interface ToggleRowProps {
  label: string;
  checked: boolean;
  onChange: (next: boolean) => void;
}

function ToggleRow({ label, checked, onChange }: ToggleRowProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className="w-full flex items-center justify-between py-1.5 text-left group"
    >
      <span className="text-[12px] text-[#C7C7CC] group-hover:text-white transition-colors">
        {label}
      </span>
      <span
        className={`relative w-8 h-[18px] rounded-full transition-colors ${
          checked ? 'bg-white' : 'bg-[#27272A]'
        }`}
      >
        <span
          className={`absolute top-[2px] left-[2px] w-[14px] h-[14px] rounded-full transition-transform duration-150 ${
            checked ? 'translate-x-[14px] bg-black' : 'translate-x-0 bg-[#A1A1AA]'
          }`}
        />
      </span>
    </button>
  );
}

export function InspectorPanel({
  metadata,
  settings,
  previewVideoRef,
  gridDimensions,
  onUpdateSettings,
  onResetSettings,
  onTriggerUpload,
}: InspectorPanelProps) {
  const activeRamp = getActiveRampPreview(settings.selectedSymbols, settings.invert);

  const toggleSymbol = (symbol: string) => {
    const exists = settings.selectedSymbols.includes(symbol);
    if (exists) {
      if (settings.selectedSymbols.length <= 1) return;
      onUpdateSettings({
        selectedSymbols: settings.selectedSymbols.filter((s) => s !== symbol),
      });
    } else {
      onUpdateSettings({
        selectedSymbols: [...settings.selectedSymbols, symbol],
      });
    }
  };

  return (
    <aside className="w-full lg:w-[324px] shrink-0 bg-[#0A0A0C] border-t lg:border-t-0 lg:border-l border-[#1E1E22] overflow-y-auto studio-scroll">
      {/* Section 1: Uploaded Video Source Preview */}
      <section className="p-5 border-b border-[#1A1A1E]">
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-[13px] font-semibold text-white">Source Video</h2>
          <button
            type="button"
            onClick={onTriggerUpload}
            className="inline-flex items-center gap-1 text-[12px] font-medium text-[#A1A1AA] hover:text-white transition-colors"
          >
            <Upload className="w-3 h-3" aria-hidden="true" />
            Replace
          </button>
        </div>

        <div className="relative w-full aspect-video bg-black border border-[#1E1E22] overflow-hidden rounded-sm mb-2.5">
          <video
            ref={previewVideoRef}
            muted
            playsInline
            loop
            className={`w-full h-full object-contain ${metadata ? 'opacity-100' : 'opacity-0'}`}
          />
          {!metadata && (
            <div className="absolute inset-0 flex items-center justify-center text-[12px] text-[#71717A]">
              No clip loaded
            </div>
          )}
        </div>

        {metadata ? (
          <div className="space-y-0.5">
            <p className="text-[12px] font-medium text-[#E5E5EA] truncate" title={metadata.name}>
              {metadata.isSample ? 'Sample blinking eyes clip' : metadata.name}
            </p>
            <p className="text-[11px] font-mono tabular-nums text-[#8E8E93]">
              {metadata.width}×{metadata.height} · {formatTimecode(metadata.duration)} ·{' '}
              {Math.round(metadata.fps)} fps
              {metadata.fileSize ? ` · ${formatBytes(metadata.fileSize)}` : ''}
            </p>
          </div>
        ) : (
          <p className="text-[12px] text-[#71717A]">Supports MP4, MOV, and WebM files.</p>
        )}
      </section>

      {/* Section 2: Quick Looks */}
      <section className="p-5 border-b border-[#1A1A1E]">
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-[13px] font-semibold text-white">Looks</h2>
          <button
            type="button"
            onClick={onResetSettings}
            className="inline-flex items-center gap-1 text-[12px] text-[#8E8E93] hover:text-white transition-colors"
          >
            <RotateCcw className="w-3 h-3" aria-hidden="true" />
            Reset
          </button>
        </div>

        <div className="grid grid-cols-3 gap-1.5">
          {STUDIO_PRESETS.map((preset) => {
            const isMatch =
              settings.density === preset.settings.density &&
              settings.contrast === preset.settings.contrast &&
              settings.invert === preset.settings.invert &&
              settings.tonalShading === preset.settings.tonalShading;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => onUpdateSettings(preset.settings)}
                className={`px-2 py-2 text-[12px] font-medium rounded-sm border transition-colors whitespace-nowrap ${
                  isMatch
                    ? 'bg-white text-black border-white'
                    : 'bg-[#121215] text-[#C7C7CC] border-[#222226] hover:border-[#3F3F46] hover:text-white'
                }`}
              >
                {preset.label}
              </button>
            );
          })}
        </div>
      </section>

      {/* Section 3: Density, Contrast, Brightness, Clarity, Speed */}
      <section className="p-5 border-b border-[#1A1A1E] space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-[13px] font-semibold text-white">Image Mapping</h2>
          {gridDimensions.cols > 0 && (
            <span className="font-mono tabular-nums text-[11px] text-[#71717A]">
              {gridDimensions.cols}×{gridDimensions.rows}
            </span>
          )}
        </div>

        <SliderRow
          label="Symbol Density"
          valueText={`${settings.density} cols`}
          min={36}
          max={180}
          step={2}
          value={settings.density}
          onChange={(density) => onUpdateSettings({ density })}
        />

        <SliderRow
          label="Contrast"
          valueText={`${settings.contrast.toFixed(2)}×`}
          min={0.5}
          max={2.6}
          step={0.05}
          value={settings.contrast}
          onChange={(contrast) => onUpdateSettings({ contrast })}
        />

        <SliderRow
          label="Brightness"
          valueText={`${settings.brightness >= 0 ? '+' : ''}${Math.round(settings.brightness * 100)}%`}
          min={-0.45}
          max={0.45}
          step={0.01}
          value={settings.brightness}
          onChange={(brightness) => onUpdateSettings({ brightness })}
        />

        <SliderRow
          label="Edge Clarity"
          valueText={`${Math.round(settings.edgeClarity * 100)}%`}
          min={0}
          max={1}
          step={0.02}
          value={settings.edgeClarity}
          onChange={(edgeClarity) => onUpdateSettings({ edgeClarity })}
        />

        <div className="pt-2 space-y-2 border-t border-[#18181B]">
          <SliderRow
            label="Playback Speed"
            valueText={`${settings.speed.toFixed(2)}×`}
            min={0.25}
            max={2.5}
            step={0.05}
            value={settings.speed}
            onChange={(speed) => onUpdateSettings({ speed })}
          />
          <div className="grid grid-cols-4 gap-1.5">
            {SPEED_STOPS.map((stop) => {
              const active = Math.abs(settings.speed - stop) < 0.01;
              return (
                <button
                  key={stop}
                  type="button"
                  onClick={() => onUpdateSettings({ speed: stop })}
                  className={`py-1 text-[11px] font-mono tabular-nums rounded-sm border transition-colors ${
                    active
                      ? 'bg-[#F5F5F7] text-black border-[#F5F5F7]'
                      : 'bg-transparent text-[#8E8E93] border-[#222226] hover:text-white hover:border-[#3F3F46]'
                  }`}
                >
                  {stop}×
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* Section 4: Character Selection */}
      <section className="p-5 border-b border-[#1A1A1E] space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-[13px] font-semibold text-white">Characters</h2>
          <button
            type="button"
            onClick={() => onUpdateSettings({ selectedSymbols: [...DEFAULT_SYMBOL_ORDER] })}
            className="text-[12px] text-[#8E8E93] hover:text-white transition-colors"
          >
            All
          </button>
        </div>

        <div className="grid grid-cols-3 gap-1.5">
          {ALL_SYMBOLS.map((sym) => {
            const active = settings.selectedSymbols.includes(sym);
            return (
              <button
                key={sym}
                type="button"
                aria-pressed={active}
                onClick={() => toggleSymbol(sym)}
                className={`h-10 font-mono text-[16px] rounded-sm border transition-colors ${
                  active
                    ? 'bg-[#F5F5F7] text-black border-[#F5F5F7]'
                    : 'bg-[#101012] text-[#52525B] border-[#1E1E22] hover:text-[#A1A1AA] hover:border-[#303036]'
                }`}
              >
                {sym}
              </button>
            );
          })}
        </div>

        <div className="pt-1 flex items-center justify-between text-[11px] text-[#8E8E93]">
          <span>Dark to bright</span>
          <span className="font-mono tracking-[0.2em] text-[#E5E5EA]">
            {activeRamp.join('')}
          </span>
        </div>
      </section>

      {/* Section 5: Rendering Switches */}
      <section className="p-5 space-y-1">
        <h2 className="text-[13px] font-semibold text-white mb-2">Rendering</h2>
        <ToggleRow
          label="Tonal white shading"
          checked={settings.tonalShading}
          onChange={(tonalShading) => onUpdateSettings({ tonalShading })}
        />
        <ToggleRow
          label="Leave pure black voids blank"
          checked={settings.allowBlankVoids}
          onChange={(allowBlankVoids) => onUpdateSettings({ allowBlankVoids })}
        />
        <ToggleRow
          label="Invert light and dark mapping"
          checked={settings.invert}
          onChange={(invert) => onUpdateSettings({ invert })}
        />
      </section>
    </aside>
  );
}

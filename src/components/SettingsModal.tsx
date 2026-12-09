import type {
  BotDifficulty,
  GraphicsQuality,
  GraphicsSettings,
} from '../types/game';

interface SettingsModalProps {
  settings: GraphicsSettings;
  inLobby?: boolean;
  onChangeSettings: (patch: Partial<GraphicsSettings>) => void;
  onResume: () => void;
  onRestartMatch?: () => void;
  onExitToTitle?: () => void;
}

export function SettingsModal({
  settings,
  inLobby = false,
  onChangeSettings,
  onResume,
  onRestartMatch,
  onExitToTitle,
}: SettingsModalProps) {
  return (
    <div className="absolute inset-0 z-30 flex items-center justify-center bg-[#080b0f]/78 p-3 sm:p-4 font-mono-tech select-none">
      <div className="w-full max-w-md max-h-[92dvh] overflow-y-auto touch-pan-y bg-[#0e131a] border border-[#2f3946] p-4 sm:p-6 space-y-4 text-[#e2e8f0]">
        <div className="flex items-center justify-between border-b border-[#252d38] pb-3">
          <div>
            <div className="text-[10px] tracking-[0.2em] text-[#d49b38]">
              TACTICAL SYSTEM
            </div>
            <h2 className="font-display text-lg font-bold tracking-wider">
              {inLobby ? 'SYSTEM SETTINGS' : 'PAUSED / SETTINGS'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onResume}
            className="px-3 py-1.5 bg-[#d49b38] hover:bg-[#e3ab49] text-[#0b0e12] text-xs font-bold tracking-wider cursor-pointer"
          >
            {inLobby ? 'DONE' : 'RESUME'}
          </button>
        </div>

        {/* Graphics Quality */}
        <div className="space-y-1.5">
          <div className="text-[11px] text-[#8d9aa8]">GRAPHICS QUALITY</div>
          <div className="grid grid-cols-4 gap-1.5">
            {(['low', 'medium', 'high', 'ultra'] as GraphicsQuality[]).map((q) => (
              <button
                key={q}
                type="button"
                onClick={() => onChangeSettings({ quality: q })}
                className={`py-2 border text-xs font-bold uppercase cursor-pointer ${
                  settings.quality === q
                    ? 'bg-[#d49b38]/20 border-[#d49b38] text-[#f8fafc]'
                    : 'bg-[#141a22] border-[#28313d] text-[#94a3b8]'
                }`}
              >
                {q}
              </button>
            ))}
          </div>
        </div>

        {/* Bot Difficulty & Bot Count */}
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <div className="text-[11px] text-[#8d9aa8]">BOT DIFFICULTY</div>
            <div className="grid grid-cols-3 gap-1">
              {(['easy', 'normal', 'hard'] as BotDifficulty[]).map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => onChangeSettings({ botDifficulty: d })}
                  className={`py-1.5 border text-[10px] font-bold uppercase cursor-pointer ${
                    settings.botDifficulty === d
                      ? 'bg-[#38bdf8]/20 border-[#38bdf8] text-[#f8fafc]'
                      : 'bg-[#141a22] border-[#28313d] text-[#94a3b8]'
                  }`}
                >
                  {d}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="text-[11px] text-[#8d9aa8]">BOTS IN ARENA</div>
            <div className="grid grid-cols-5 gap-1">
              {[1, 2, 3, 4, 5].map((count) => (
                <button
                  key={count}
                  type="button"
                  onClick={() => onChangeSettings({ botCount: count })}
                  className={`py-1.5 border text-[11px] font-bold tabular-nums cursor-pointer ${
                    settings.botCount === count
                      ? 'bg-[#d49b38]/20 border-[#d49b38] text-[#f8fafc]'
                      : 'bg-[#141a22] border-[#28313d] text-[#94a3b8]'
                  }`}
                >
                  {count}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Render Resolution */}
        <div className="space-y-1">
          <div className="flex justify-between text-[11px] text-[#8d9aa8]">
            <span>RENDER RESOLUTION</span>
            <span className="text-[#d49b38] tabular-nums">
              {Math.round(settings.renderScale * 100)}%
            </span>
          </div>
          <input
            type="range"
            min={0.5}
            max={1.0}
            step={0.05}
            value={settings.renderScale}
            onChange={(e) =>
              onChangeSettings({ renderScale: parseFloat(e.target.value) })
            }
            className="w-full accent-[#d49b38] cursor-pointer"
          />
        </div>

        {/* FOV & Sensitivity */}
        <div className="grid grid-cols-2 gap-4">
          <div className="space-y-1">
            <div className="flex justify-between text-[11px] text-[#8d9aa8]">
              <span>FOV</span>
              <span className="tabular-nums">{settings.fov}°</span>
            </div>
            <input
              type="range"
              min={70}
              max={105}
              step={1}
              value={settings.fov}
              onChange={(e) =>
                onChangeSettings({ fov: parseInt(e.target.value, 10) })
              }
              className="w-full accent-[#d49b38] cursor-pointer"
            />
          </div>

          <div className="space-y-1">
            <div className="flex justify-between text-[11px] text-[#8d9aa8]">
              <span>AIM SENS</span>
              <span className="tabular-nums">{settings.sensitivity.toFixed(1)}</span>
            </div>
            <input
              type="range"
              min={0.3}
              max={2.0}
              step={0.1}
              value={settings.sensitivity}
              onChange={(e) =>
                onChangeSettings({ sensitivity: parseFloat(e.target.value) })
              }
              className="w-full accent-[#d49b38] cursor-pointer"
            />
          </div>
        </div>

        {/* Crosshair Colour */}
        <div className="space-y-1.5">
          <div className="text-[11px] text-[#8d9aa8]">CROSSHAIR COLOUR</div>
          <div className="grid grid-cols-5 gap-1.5">
            {[
              { hex: '#f8fafc', label: 'WHITE' },
              { hex: '#38bdf8', label: 'CYAN' },
              { hex: '#4ade80', label: 'GREEN' },
              { hex: '#f59e0b', label: 'AMBER' },
              { hex: '#ef4444', label: 'RED' },
            ].map((swatch) => {
              const active =
                (settings.crosshairColor || '#f8fafc').toLowerCase() === swatch.hex;
              return (
                <button
                  key={swatch.hex}
                  type="button"
                  onClick={() => onChangeSettings({ crosshairColor: swatch.hex })}
                  className={`py-1.5 px-1 border text-[10px] font-bold flex items-center justify-center gap-1.5 cursor-pointer ${
                    active
                      ? 'bg-[#d49b38]/20 border-[#d49b38] text-[#f8fafc]'
                      : 'bg-[#141a22] border-[#28313d] text-[#94a3b8]'
                  }`}
                >
                  <span
                    className="w-2.5 h-2.5 border border-[#0b0e12]"
                    style={{ backgroundColor: swatch.hex }}
                  />
                  <span>{swatch.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Toggles */}
        <div className="grid grid-cols-3 gap-2 text-[11px]">
          <button
            type="button"
            onClick={() => onChangeSettings({ muted: !settings.muted })}
            className="py-2 px-2 border border-[#28313d] bg-[#141a22] hover:border-[#445163] cursor-pointer"
          >
            AUDIO: {settings.muted ? 'OFF' : 'ON'}
          </button>
          <button
            type="button"
            onClick={() => onChangeSettings({ showStats: !settings.showStats })}
            className="py-2 px-2 border border-[#28313d] bg-[#141a22] hover:border-[#445163] cursor-pointer"
          >
            FPS: {settings.showStats ? 'ON' : 'OFF'}
          </button>
          <button
            type="button"
            onClick={() => {
              const next =
                settings.mobileControls === 'auto'
                  ? 'on'
                  : settings.mobileControls === 'on'
                    ? 'off'
                    : 'auto';
              onChangeSettings({ mobileControls: next });
            }}
            className="py-2 px-2 border border-[#28313d] bg-[#141a22] hover:border-[#445163] cursor-pointer"
          >
            TOUCH: {settings.mobileControls.toUpperCase()}
          </button>
        </div>

        {!inLobby && onExitToTitle && onRestartMatch && (
          <div className="pt-2 border-t border-[#252d38] flex justify-between items-center gap-2">
            <button
              type="button"
              onClick={onExitToTitle}
              className="text-xs text-[#94a3b8] hover:text-[#e2e8f0] cursor-pointer"
            >
              RETURN TO LOBBY
            </button>
            <button
              type="button"
              onClick={onRestartMatch}
              className="px-3 py-1.5 border border-[#38bdf8]/60 text-[#38bdf8] hover:bg-[#38bdf8]/15 text-xs font-bold tracking-wider cursor-pointer"
            >
              RESTART MATCH
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

import type {
  BotDifficulty,
  GraphicsQuality,
  GraphicsSettings,
} from '../types/game';

interface SettingsModalProps {
  settings: GraphicsSettings;
  onChangeSettings: (patch: Partial<GraphicsSettings>) => void;
  onResume: () => void;
  onRestartMatch: () => void;
  onExitToTitle: () => void;
}

export function SettingsModal({
  settings,
  onChangeSettings,
  onResume,
  onRestartMatch,
  onExitToTitle,
}: SettingsModalProps) {
  return (
    <div className="absolute inset-0 z-30 flex items-center justify-center bg-[#080b0f]/75 p-4 font-mono select-none">
      <div className="w-full max-w-md bg-[#0e131a] border border-[#2f3946] p-6 space-y-4 text-[#e2e8f0]">
        <div className="flex items-center justify-between border-b border-[#252d38] pb-3">
          <div>
            <div className="text-[10px] tracking-[0.2em] text-[#d49b38]">
              TACTICAL SYSTEM
            </div>
            <h2 className="text-lg font-bold tracking-wider">PAUSED / SETTINGS</h2>
          </div>
          <button
            type="button"
            onClick={onResume}
            className="px-3 py-1.5 bg-[#d49b38] hover:bg-[#e3ab49] text-[#0b0e12] text-xs font-bold tracking-wider cursor-pointer"
          >
            RESUME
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

        {/* Bot Difficulty */}
        <div className="space-y-1.5">
          <div className="text-[11px] text-[#8d9aa8]">BOT DIFFICULTY</div>
          <div className="grid grid-cols-3 gap-2">
            {(['easy', 'normal', 'hard'] as BotDifficulty[]).map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => onChangeSettings({ botDifficulty: d })}
                className={`py-1.5 border text-xs font-bold uppercase cursor-pointer ${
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

        {/* Render Resolution */}
        <div className="space-y-1">
          <div className="flex justify-between text-[11px] text-[#8d9aa8]">
            <span>RENDER RESOLUTION</span>
            <span className="text-[#d49b38]">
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
              <span>{settings.fov}°</span>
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
              <span>{settings.sensitivity.toFixed(1)}</span>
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

        <div className="pt-2 border-t border-[#252d38] flex justify-between items-center gap-2">
          <button
            type="button"
            onClick={onExitToTitle}
            className="text-xs text-[#94a3b8] hover:text-[#e2e8f0] cursor-pointer"
          >
            MAIN MENU
          </button>
          <button
            type="button"
            onClick={onRestartMatch}
            className="px-3 py-1.5 border border-[#38bdf8]/60 text-[#38bdf8] hover:bg-[#38bdf8]/15 text-xs font-bold tracking-wider cursor-pointer"
          >
            RESTART MATCH
          </button>
        </div>
      </div>
    </div>
  );
}

import { Volume2, VolumeX } from 'lucide-react';
import type {
  BotDifficulty,
  GraphicsQuality,
  GraphicsSettings,
} from '../types/game';

interface TitleScreenProps {
  settings: GraphicsSettings;
  onChangeSettings: (patch: Partial<GraphicsSettings>) => void;
  onStart: () => void;
}

const QUALITIES: { id: GraphicsQuality; label: string; hint: string }[] = [
  { id: 'low', label: 'LOW', hint: '4GB / Fast' },
  { id: 'medium', label: 'MEDIUM', hint: 'Balanced' },
  { id: 'high', label: 'HIGH', hint: 'Full PBR' },
  { id: 'ultra', label: 'ULTRA', hint: 'Max Sharp' },
];

const DIFFICULTIES: { id: BotDifficulty; label: string }[] = [
  { id: 'easy', label: 'EASY' },
  { id: 'normal', label: 'NORMAL' },
  { id: 'hard', label: 'HARD' },
];

export function TitleScreen({
  settings,
  onChangeSettings,
  onStart,
}: TitleScreenProps) {
  return (
    <div className="absolute inset-0 z-20 flex flex-col justify-between p-5 md:p-8 pointer-events-none select-none">
      {/* Top tactical header */}
      <div className="flex items-start justify-between">
        <div className="pointer-events-auto bg-[#0d1117]/88 border border-[#2d3642] px-4 py-2.5">
          <div className="flex items-center gap-3">
            <svg
              width="28"
              height="28"
              viewBox="0 0 32 32"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
              aria-hidden="true"
            >
              <polygon
                points="16,2 29,9 29,23 16,30 3,23 3,9"
                stroke="#d49b38"
                strokeWidth="2"
                fill="#182029"
              />
              <path
                d="M10 12H22M16 12V23"
                stroke="#e6edf3"
                strokeWidth="2.5"
                strokeLinecap="square"
              />
            </svg>
            <div>
              <div className="text-[10px] font-mono tracking-[0.22em] text-[#d49b38]">
                IRONFRONT VALLEY // CARGO DEPOT + MILITARY AIRFIELD
              </div>
              <h1 className="text-xl md:text-2xl font-bold tracking-[0.12em] text-[#e8eef4] leading-tight">
                PROJECT REPULS
              </h1>
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={() => onChangeSettings({ muted: !settings.muted })}
          className="pointer-events-auto bg-[#0d1117]/88 hover:bg-[#18202a] border border-[#2d3642] text-[#cbd5e1] p-2.5 transition-colors cursor-pointer"
          aria-label={settings.muted ? 'Unmute audio' : 'Mute audio'}
        >
          {settings.muted ? <VolumeX size={18} /> : <Volume2 size={18} />}
        </button>
      </div>

      {/* Bottom-left launch panel leaving center-right arena completely open */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div className="pointer-events-auto w-full max-w-md bg-[#0d1117]/92 border border-[#2d3642] p-4 md:p-5 space-y-3.5">
          <div className="space-y-1">
            <div className="text-[11px] font-mono uppercase tracking-[0.18em] text-[#8b98a8]">
              Offline Bot Practice · 8-Weapon Military Arsenal
            </div>
            <p className="text-xs text-[#aeb9c6] leading-relaxed">
              Battle tactical AI soldiers across the West Container Depot,
              Central Highway Watchtowers, and connected East Military Airfield
              with Hangars, ATC Tower, Medkits, and Armor Stations.
            </p>
          </div>

          {/* Bot Difficulty & Count */}
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <div className="text-[10px] font-mono text-[#8b98a8]">
                BOT DIFFICULTY
              </div>
              <div className="grid grid-cols-3 gap-1">
                {DIFFICULTIES.map((d) => {
                  const active = settings.botDifficulty === d.id;
                  return (
                    <button
                      key={d.id}
                      type="button"
                      onClick={() => onChangeSettings({ botDifficulty: d.id })}
                      className={`py-1.5 border text-[10px] font-mono font-bold cursor-pointer ${
                        active
                          ? 'bg-[#d49b38]/22 border-[#d49b38] text-[#f3f7fa]'
                          : 'bg-[#141a22] border-[#262e39] text-[#8d9aa8] hover:border-[#414e5e]'
                      }`}
                    >
                      {d.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-1">
              <div className="text-[10px] font-mono text-[#8b98a8]">
                OPPONENTS
              </div>
              <div className="grid grid-cols-3 gap-1">
                {[1, 2, 3].map((count) => {
                  const active = settings.botCount === count;
                  return (
                    <button
                      key={count}
                      type="button"
                      onClick={() => onChangeSettings({ botCount: count })}
                      className={`py-1.5 border text-[10px] font-mono font-bold cursor-pointer ${
                        active
                          ? 'bg-[#38bdf8]/20 border-[#38bdf8] text-[#f3f7fa]'
                          : 'bg-[#141a22] border-[#262e39] text-[#8d9aa8] hover:border-[#414e5e]'
                      }`}
                    >
                      {count} {count === 1 ? 'BOT' : 'BOTS'}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Graphics Preset */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px] font-mono text-[#8b98a8]">
              <span>GRAPHICS PRESET</span>
              <span className="text-[#d49b38]">
                RES {Math.round(settings.renderScale * 100)}%
              </span>
            </div>
            <div className="grid grid-cols-4 gap-1.5">
              {QUALITIES.map((q) => {
                const active = settings.quality === q.id;
                return (
                  <button
                    key={q.id}
                    type="button"
                    onClick={() => onChangeSettings({ quality: q.id })}
                    className={`py-1.5 px-2 border text-left transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#d49b38]/20 border-[#d49b38] text-[#f3f7fa]'
                        : 'bg-[#141a22] border-[#262e39] text-[#8d9aa8] hover:border-[#414e5e]'
                    }`}
                  >
                    <div className="text-[11px] font-mono font-bold tracking-wider">
                      {q.label}
                    </div>
                    <div className="text-[9px] opacity-75">{q.hint}</div>
                  </button>
                );
              })}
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
              aria-label="Render resolution scale"
              className="w-full accent-[#d49b38] cursor-pointer mt-1"
            />
          </div>

          <button
            type="button"
            onClick={onStart}
            className="w-full py-2.5 px-5 bg-[#d49b38] hover:bg-[#e2a945] text-[#0c0f14] font-mono font-bold text-sm tracking-[0.2em] uppercase transition-colors cursor-pointer"
          >
            DEPLOY TO ARENA
          </button>

          <div className="text-[10px] font-mono text-[#7c8896] pt-1 border-t border-[#222a34]">
            WASD Move · Shift Sprint · Space Jump · 1-8 Weapons · LMB Fire · RMB Optic · R Reload · Tab Scoreboard · Esc Menu
          </div>
        </div>
      </div>
    </div>
  );
}

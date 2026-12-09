import { getGameModeDef } from '../game/GameModeConfig';
import type { MatchResultSnapshot } from '../types/game';

interface MatchResultsModalProps {
  result: MatchResultSnapshot;
  onRestart: () => void;
  onExitToTitle: () => void;
}

export function MatchResultsModal({
  result,
  onRestart,
  onExitToTitle,
}: MatchResultsModalProps) {
  const modeDef = getGameModeDef(result.mode);
  const kd =
    result.playerDeaths > 0
      ? (result.playerKills / result.playerDeaths).toFixed(2)
      : result.playerKills.toFixed(2);
  const mins = Math.floor(result.durationSec / 60);
  const secs = result.durationSec % 60;
  const durationLabel = `${mins}:${secs.toString().padStart(2, '0')}`;

  const bannerColor =
    result.winner === 'PLAYER'
      ? 'text-[#f4b956] border-[#d49b38]'
      : result.winner === 'BOT'
        ? 'text-[#f87171] border-[#ef4444]'
        : 'text-[#38bdf8] border-[#38bdf8]';

  const bannerTitle =
    result.mode === 'team_deathmatch'
      ? result.winner === 'PLAYER'
        ? 'ALPHA SQUAD VICTORY'
        : result.winner === 'BOT'
          ? 'BRAVO SQUAD VICTORY'
          : 'SQUAD DRAW'
      : result.mode === 'battle_royale'
        ? result.winner === 'PLAYER'
          ? 'BOOYAH · SURVIVAL VICTORY'
          : 'ELIMINATED'
        : result.winner === 'PLAYER'
          ? 'VICTORY'
          : result.winner === 'BOT'
            ? 'DEFEAT'
            : 'DRAW';

  return (
    <div className="absolute inset-0 z-30 flex items-center justify-center bg-[#080b0f]/86 p-3 sm:p-4 font-mono-tech select-none">
      <div className="w-full max-w-2xl max-h-[92dvh] overflow-y-auto touch-pan-y bg-[#0e131a] border border-[#2f3946] p-4 sm:p-6 space-y-4 sm:space-y-5 text-[#e2e8f0]">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#252d38] pb-4">
          <div>
            <div className="text-[10px] tracking-[0.22em] text-[#8d9aa8]">
              AFTER-ACTION REPORT · {modeDef.name.toUpperCase()} · {durationLabel}
            </div>
            <h2
              className={`font-display text-2xl sm:text-3xl font-bold tracking-[0.14em] mt-1 ${bannerColor.split(' ')[0]}`}
            >
              {bannerTitle}
            </h2>
            <div className="text-xs text-[#9fb0c2] mt-0.5">
              MVP: {result.winnerName}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="px-3 py-1.5 border border-[#38bdf8]/50 bg-[#0b1620] text-[#38bdf8] text-xs font-bold tracking-wider tabular-nums">
              +{result.xpEarned} XP
            </div>
            <div className="px-3 py-1.5 border border-[#facc15]/50 bg-[#1c1708] text-[#facc15] text-xs font-bold tracking-wider tabular-nums">
              +{result.creditsEarned} CR
            </div>
            <div className={`px-3 py-1.5 border text-xs font-bold tracking-wider tabular-nums ${bannerColor}`}>
              {result.mode === 'team_deathmatch'
                ? `${result.alphaScore ?? 0} - ${result.bravoScore ?? 0}`
                : `${result.playerKills} KILLS`}
            </div>
          </div>
        </div>

        {/* Player Telemetry Summary */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
          <div className="bg-[#131922] border border-[#252e3a] p-3">
            <div className="text-[10px] text-[#7e8b9b]">KILLS / DEATHS</div>
            <div className="text-lg font-bold text-[#f1f5f9] tabular-nums mt-0.5">
              {result.playerKills} / {result.playerDeaths}
            </div>
          </div>
          <div className="bg-[#131922] border border-[#252e3a] p-3">
            <div className="text-[10px] text-[#7e8b9b]">K/D RATIO</div>
            <div className="text-lg font-bold text-[#f4b956] tabular-nums mt-0.5">
              {kd}
            </div>
          </div>
          <div className="bg-[#131922] border border-[#252e3a] p-3">
            <div className="text-[10px] text-[#7e8b9b]">HEADSHOTS</div>
            <div className="text-lg font-bold text-[#f87171] tabular-nums mt-0.5">
              {result.playerHeadshots}
            </div>
          </div>
          <div className="bg-[#131922] border border-[#252e3a] p-3">
            <div className="text-[10px] text-[#7e8b9b]">DAMAGE</div>
            <div className="text-lg font-bold text-[#34d399] tabular-nums mt-0.5">
              {result.damageDealt}
            </div>
          </div>
          <div className="bg-[#131922] border border-[#252e3a] p-3 col-span-2 sm:col-span-1">
            <div className="text-[10px] text-[#7e8b9b]">ACCURACY</div>
            <div className="text-lg font-bold text-[#38bdf8] tabular-nums mt-0.5">
              {result.accuracy}%
            </div>
          </div>
        </div>

        {/* Match Scoreboard */}
        <div className="border border-[#252e3a] bg-[#0b1016]">
          <div className="grid grid-cols-12 px-3 py-2 border-b border-[#222a34] text-[10px] text-[#7f8c9b] tracking-wider">
            <span className="col-span-1">#</span>
            <span className="col-span-5">COMBATANT</span>
            <span className="col-span-2 text-right">KILLS</span>
            <span className="col-span-2 text-right">DEATHS</span>
            <span className="col-span-2 text-right">HS</span>
          </div>
          {result.scoreboard.map((row, idx) => (
            <div
              key={row.id}
              className={`grid grid-cols-12 px-3 py-2 text-xs border-b last:border-b-0 border-[#1b222c] tabular-nums ${
                row.isPlayer
                  ? 'bg-[#d49b38]/14 text-[#f8fafc] font-bold'
                  : row.team === 'alpha'
                    ? 'bg-[#38bdf8]/8 text-[#cbd5e1]'
                    : 'text-[#b7c3d0]'
              }`}
            >
              <span className="col-span-1 text-[#8290a0]">{idx + 1}</span>
              <span className="col-span-5 truncate flex items-center gap-2">
                {row.team && (
                  <span
                    className={`text-[9px] px-1 border ${
                      row.team === 'alpha'
                        ? 'border-[#38bdf8]/60 text-[#38bdf8]'
                        : 'border-[#ef4444]/60 text-[#f87171]'
                    }`}
                  >
                    {row.team === 'alpha' ? 'A' : 'B'}
                  </span>
                )}
                <span className="truncate">{row.name}</span>
              </span>
              <span className="col-span-2 text-right text-[#f4b956]">{row.kills}</span>
              <span className="col-span-2 text-right">{row.deaths}</span>
              <span className="col-span-2 text-right text-[#f87171]">
                {row.headshots}
              </span>
            </div>
          ))}
        </div>

        {/* Actions */}
        <div className="grid grid-cols-2 gap-3 pt-1">
          <button
            type="button"
            onClick={onExitToTitle}
            className="py-3 px-4 bg-[#141a22] hover:bg-[#1c2430] border border-[#2d3744] text-xs font-bold tracking-[0.16em] text-[#cbd5e1] cursor-pointer"
          >
            RETURN TO LOBBY
          </button>
          <button
            type="button"
            onClick={onRestart}
            className="py-3 px-4 bg-[#d49b38] hover:bg-[#e3ab49] text-[#0c0f14] text-xs font-bold tracking-[0.16em] cursor-pointer"
          >
            PLAY AGAIN
          </button>
        </div>
      </div>
    </div>
  );
}

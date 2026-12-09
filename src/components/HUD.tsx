import { WEAPON_ORDER, WEAPON_SPECS } from '../game/WeaponDefinitions';
import type { GraphicsSettings, HudSnapshot, WeaponId } from '../types/game';

interface HUDProps {
  hud: HudSnapshot;
  settings: GraphicsSettings;
  showTouchControls: boolean;
  onRequestLock: () => void;
  onOpenPause: () => void;
  onSwitchWeapon: (id: WeaponId) => void;
  onToggleScoreboard?: () => void;
}

function WeaponSilhouette({
  id,
  className = 'w-12 h-5',
}: {
  id: WeaponId;
  className?: string;
}) {
  switch (id) {
    case 'ar':
      return (
        <svg viewBox="0 0 64 24" fill="currentColor" className={className} aria-hidden="true">
          <path d="M4 11h10v6H4v-6zm10-2h28l4 2h14v2.5H46l-3 2.5H31l-2 6h-4l1-6h-6l-2 5h-4v-12zm10-3h12v2H24V6z" />
        </svg>
      );
    case 'smg':
      return (
        <svg viewBox="0 0 64 24" fill="currentColor" className={className} aria-hidden="true">
          <path d="M12 9h28l3 2h11v2H43l-3 2H30l-2 7h-4l1.5-7H21l-1.5 5H16l1-5h-5V9zm12-3h9v2h-9V6z" />
        </svg>
      );
    case 'shotgun':
      return (
        <svg viewBox="0 0 64 24" fill="currentColor" className={className} aria-hidden="true">
          <path d="M3 13l11-3h44v2.5H36v2.5h18v2H24l-4 3H8l-5-3v-4z" />
        </svg>
      );
    case 'sniper':
      return (
        <svg viewBox="0 0 64 24" fill="currentColor" className={className} aria-hidden="true">
          <path d="M2 11h12l3-2h18v1.5h27v2H35l-3 2.5h-5l-1 5h-4l.5-5H16l-2 3H2v-7zm18-6h13v2.5H20V5z" />
        </svg>
      );
    case 'rocket':
      return (
        <svg viewBox="0 0 64 24" fill="currentColor" className={className} aria-hidden="true">
          <path d="M5 7h49l4 2v6l-4 2H5l-2-2V9l2-2zm16 10h6v5h-6v-5zm14 0h5v4h-5v-4zm-9-13h10v2H26V4z" />
        </svg>
      );
    case 'pistol':
      return (
        <svg viewBox="0 0 64 24" fill="currentColor" className={className} aria-hidden="true">
          <path d="M16 7h28v4.5H30l-3 9h-6l2.5-9H16V7z" />
        </svg>
      );
    case 'plasma':
      return (
        <svg viewBox="0 0 64 24" fill="currentColor" className={className} aria-hidden="true">
          <path d="M4 10h14l3-2h26l4 2h9v4h-9l-4 2H30l-2 5h-5l1.5-5H16l-2 3H4v-9zm22-4h14v2H26V6z" />
        </svg>
      );
    case 'minigun':
      return (
        <svg viewBox="0 0 64 24" fill="currentColor" className={className} aria-hidden="true">
          <path d="M5 10h16l3-2h14v2h22v1.5H38v1h22v1.5H38v1h22v1.5H38l-3 2H20l-2 4H10l1-4H5v-9zm19-4h12v2H24V6z" />
        </svg>
      );
    case 'thunderbolt':
      return (
        <svg viewBox="0 0 64 24" fill="currentColor" className={className} aria-hidden="true">
          <path d="M4 11h12l3-2h18l3 1h20v4H40l-3 1H28l-2 6h-4l1-6H15l-2 3H4v-7zm22-5h12v2H26V6z" />
        </svg>
      );
    case 'burst':
      return (
        <svg viewBox="0 0 64 24" fill="currentColor" className={className} aria-hidden="true">
          <path d="M5 10h10l3-2h24l3 2h13v2.5H45l-3 2.5H33l-2 6h-4l1-6H17l-2 4H5v-9zm17-4h14v2H22V6z" />
        </svg>
      );
    case 'knife':
      return (
        <svg viewBox="0 0 64 24" fill="currentColor" className={className} aria-hidden="true">
          <path d="M8 11h14v4H8v-4zm14-2h3v8h-3V9zm3 1h25l7 3-6 2H25v-5z" />
        </svg>
      );
  }
}

function MinimapRadar({
  hud,
  compact = false,
}: {
  hud: HudSnapshot;
  compact?: boolean;
}) {
  return (
    <div
      className={`bg-[#0c1016]/88 border border-[#2f3b4a] p-1 ${
        compact ? 'w-[116px]' : 'w-[178px]'
      }`}
    >
      <div className="flex items-center justify-between text-[7.5px] sm:text-[8px] tracking-[0.14em] text-[#8d9aa8] px-0.5 mb-0.5">
        <span>{compact ? 'RADAR' : 'RADAR · IRONFRONT'}</span>
        <span className="text-[#38bdf8]">N ▲</span>
      </div>
      <svg
        viewBox="0 0 304 184"
        className="w-full h-auto block bg-[#121922] border border-[#232d3a]"
        aria-label="Tactical Minimap"
      >
        {/* Grass / Outer Valley */}
        <rect x="0" y="0" width="304" height="184" fill="#182229" />
        {/* West Container Yard Concrete Pad (x:-94..-22, z:-61..61) */}
        <rect x="4" y="31" width="72" height="122" fill="#27323f" />
        {/* East Ops Courtyard Pad (x:24..88, z:-76..76) */}
        <rect x="122" y="16" width="64" height="152" fill="#242e3b" />
        {/* Highway N-S (x:-6.5..6.5) & Road E-W (z:-5.5..5.5) */}
        <rect x="91.5" y="0" width="13" height="184" fill="#323d4b" />
        <rect x="4" y="86.5" width="260" height="11" fill="#323d4b" />
        {/* Runway 09-27 (x:168..200, z:-86..86) */}
        <rect x="266" y="6" width="32" height="172" fill="#2c3542" />
        <line
          x1="282"
          y1="10"
          x2="282"
          y2="174"
          stroke="#94a3b8"
          strokeWidth="1.2"
          strokeDasharray="6 5"
          opacity="0.7"
        />

        {/* Key Buildings & Container Blocks */}
        <g fill="#475569" stroke="#64748b" strokeWidth="0.8">
          <rect x="64" y="54" width="8" height="24" />
          <rect x="64" y="102" width="8" height="24" />
          <rect x="52" y="42" width="8" height="32" />
          <rect x="52" y="102" width="8" height="28" />
          <rect x="40" y="44" width="8" height="36" />
          <rect x="40" y="104" width="8" height="32" />
          <rect x="28" y="48" width="8" height="28" />
          <rect x="28" y="104" width="8" height="34" />
          <rect x="14" y="52" width="8" height="26" />
          <rect x="14" y="108" width="8" height="26" />
          <rect x="91" y="85" width="14" height="14" fill="#526072" />
          <rect x="146" y="52" width="20" height="18" />
          <rect x="146" y="114" width="20" height="18" />
          <rect x="204" y="116" width="22" height="18" />
          <rect x="206" y="38" width="14" height="14" />
          <rect x="228" y="36" width="10" height="10" />
          <rect x="78" y="168" width="40" height="10" fill="#1d4ed8" opacity="0.45" />
          <rect x="78" y="6" width="40" height="10" fill="#b91c1c" opacity="0.45" />
        </g>

        {/* Battle Royale Safe Zone Circle */}
        {hud.safeZone && (
          <circle
            cx={hud.safeZone.centerX + 98}
            cy={hud.safeZone.centerZ + 92}
            r={hud.safeZone.radius}
            fill="rgba(56, 189, 248, 0.08)"
            stroke="#38bdf8"
            strokeWidth="2"
            strokeDasharray={hud.safeZone.shrinking ? '5 3' : undefined}
          />
        )}

        {/* Radar Blips: Teammates always blue, Enemies red ONLY while opening fire */}
        {hud.radarBlips.map((b) => {
          const bx = Math.max(4, Math.min(300, b.x + 98));
          const bz = Math.max(4, Math.min(180, b.z + 92));
          const isAlly = b.team === 'alpha';
          return (
            <g key={b.id}>
              {!isAlly && (
                <circle
                  cx={bx}
                  cy={bz}
                  r={8.2}
                  fill="none"
                  stroke="#ef4444"
                  strokeWidth="1.4"
                  opacity="0.75"
                />
              )}
              <circle
                cx={bx}
                cy={bz}
                r={isAlly ? 4.4 : 4.6}
                fill={isAlly ? '#38bdf8' : '#ef4444'}
                stroke="#ffffff"
                strokeWidth="1.2"
              />
            </g>
          );
        })}

        {/* Player Position & Facing Chevron */}
        {(() => {
          const px = Math.max(5, Math.min(299, hud.playerX + 98));
          const pz = Math.max(5, Math.min(179, hud.playerZ + 92));
          return (
            <g transform={`translate(${px}, ${pz}) rotate(${hud.headingDeg})`}>
              <polygon
                points="0,-7 5,5 0,2.5 -5,5"
                fill="#facc15"
                stroke="#090c11"
                strokeWidth="1.2"
              />
            </g>
          );
        })()}
      </svg>
      {!compact && (
        <div className="flex items-center justify-between text-[7.5px] tracking-[0.1em] text-[#8d9aa8] px-0.5 mt-0.5">
          <span className="text-[#38bdf8]">● ALLY</span>
          <span className="text-[#f87171]">◎ FIRE ONLY</span>
        </div>
      )}
    </div>
  );
}

export function HUD({
  hud,
  settings,
  showTouchControls,
  onRequestLock,
  onOpenPause,
  onSwitchWeapon,
  onToggleScoreboard,
}: HUDProps) {
  const crosshairOpacity = Math.max(0, 1 - hud.adsFactor * 1.35);
  const gap = Math.round(hud.crosshairSpread);
  const isScopedOptic =
    (hud.weaponId === 'sniper' || hud.weaponId === 'plasma') &&
    hud.adsFactor > 0.68;

  const mins = Math.floor(Math.max(0, hud.matchTimeRemaining) / 60);
  const secs = Math.floor(Math.max(0, hud.matchTimeRemaining) % 60);
  const timerStr = `${mins.toString().padStart(2, '0')}:${secs
    .toString()
    .padStart(2, '0')}`;

  const isTdm = hud.gameMode === 'team_deathmatch';
  const isBr = hud.gameMode === 'battle_royale';
  const armorPct = Math.max(
    0,
    Math.min(100, Math.round((hud.armor / Math.max(100, hud.maxArmor)) * 100))
  );
  const crosshairColor = settings.crosshairColor || '#f8fafc';
  const crosshairShadow = '0 0 2px rgba(0,0,0,0.9)';

  return (
    <div className="absolute inset-0 z-10 pointer-events-none select-none font-mono">
      {/* Directional Red Damage Flash Vignette */}
      {hud.damageFlash > 0.02 && (
        <>
          <div
            className="absolute inset-0 border-[6px] border-[#ef4444]"
            style={{ opacity: Math.min(0.75, hud.damageFlash * 0.72) }}
          />
          <div
            className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-52 h-52"
            style={{
              opacity: Math.min(0.95, hud.damageFlash),
              transform: `translate(-50%, -50%) rotate(${hud.damageDirDeg}deg)`,
            }}
          >
            <div className="mx-auto w-0 h-0 border-l-[10px] border-l-transparent border-r-[10px] border-r-transparent border-b-[18px] border-b-[#ef4444]" />
          </div>
        </>
      )}

      {/* Top Tactical HUD Bar */}
      <div className="absolute top-2.5 sm:top-3 left-2.5 sm:left-3 right-2.5 sm:right-3 flex items-start justify-between gap-2">
        <div className="flex flex-col items-start gap-1.5 min-w-0 max-w-[34%] sm:max-w-[38%]">
          <div className="flex flex-wrap items-center gap-1.5 min-w-0">
            <button
              type="button"
              onClick={onOpenPause}
              className="pointer-events-auto bg-[#0e141c]/90 hover:bg-[#17202b] border border-[#324052] text-[#dce5ef] px-2.5 py-1.5 text-[11px] tracking-wider cursor-pointer whitespace-nowrap"
            >
              {showTouchControls ? 'MENU' : 'ESC · MENU'}
            </button>
            <div className="hidden sm:block bg-[#0e141c]/90 border border-[#d49b38]/60 px-2.5 py-1.5 text-[11px] text-[#f4b956] tracking-[0.12em] whitespace-nowrap truncate">
              {hud.zoneName}
            </div>
            {settings.showStats && !showTouchControls && (
              <div className="bg-[#0e141c]/85 border border-[#324052] px-2 py-1.5 text-[10px] text-[#9fb3c8] tabular-nums whitespace-nowrap">
                {hud.fps} FPS · {settings.quality.toUpperCase()} ·{' '}
                {Math.round(settings.renderScale * 100)}%
              </div>
            )}
            {hud.multiplayerRoomCode && (
              <div className="bg-[#0b1824]/92 border border-[#38bdf8]/70 px-2 py-1.5 text-[10px] text-[#7dd3fc] font-bold tracking-wider whitespace-nowrap">
                ROOM {hud.multiplayerRoomCode}
              </div>
            )}
          </div>

          {/* Desktop Top-Left Tactical Minimap Radar */}
          {!showTouchControls && <MinimapRadar hud={hud} />}
        </div>

        {/* Top-Center Match Score & Countdown Bar (tappable on mobile for Scoreboard) */}
        <button
          type="button"
          onClick={showTouchControls ? onToggleScoreboard : undefined}
          className={`shrink-0 flex items-center bg-[#0c1016]/90 border border-[#2f3b4a] text-xs tabular-nums ${
            showTouchControls ? 'pointer-events-auto cursor-pointer active:border-[#d49b38]' : ''
          }`}
        >
          <div className="px-2 sm:px-2.5 py-1 sm:py-1.5 border-r border-[#232d3a] flex items-center gap-1 sm:gap-1.5 whitespace-nowrap">
            <span className="text-[9px] sm:text-[10px] text-[#7dd3fc]">
              {isTdm ? 'ALPHA' : 'YOU'}
            </span>
            <span className="font-bold text-[#f4b956]">
              {isTdm ? hud.alphaScore : hud.playerKills}
            </span>
          </div>
          <div className="px-2 sm:px-3 py-1 sm:py-1.5 font-bold tracking-wider text-[#eef3f8] whitespace-nowrap">
            {isBr ? (
              <span className="text-[#38bdf8]">ALIVE {hud.survivorsRemaining}</span>
            ) : (
              <>
                {timerStr}
                <span className="hidden sm:inline ml-1 text-[10px] text-[#7c8a99]">
                  /{hud.matchKillLimit}
                </span>
              </>
            )}
          </div>
          <div className="px-2 sm:px-2.5 py-1 sm:py-1.5 border-l border-[#232d3a] flex items-center gap-1 sm:gap-1.5 whitespace-nowrap">
            <span className="font-bold text-[#f87171]">
              {isTdm ? hud.bravoScore : hud.topBotKills}
            </span>
            <span className="text-[9px] sm:text-[10px] text-[#8d9aa8]">
              {isTdm
                ? 'BRAVO'
                : isBr && hud.safeZone
                  ? `Z${hud.safeZone.phase}`
                  : hud.multiplayerRoomCode
                    ? 'LIVE'
                    : hud.botDifficulty.toUpperCase()}
            </span>
          </div>
        </button>

        {/* Top-Right Kill Feed (Desktop) / Compact Weapon+Ammo+Radar slot spacer (Mobile) */}
        <div className="min-w-0 w-[30%] flex flex-col items-end gap-1">
          {!showTouchControls &&
            hud.killFeed.map((k) => (
              <div
                key={k.id}
                className="bg-[#0c1016]/88 border border-[#283240] px-2.5 py-1 text-[10px] flex items-center gap-1.5 whitespace-nowrap"
              >
                <span
                  className={
                    k.killerIsPlayer
                      ? 'text-[#f4b956] font-bold'
                      : 'text-[#e2e8f0]'
                  }
                >
                  {k.killer}
                </span>
                <span className="text-[#64748b]">[{k.weaponShort}]</span>
                {k.headshot && (
                  <span className="text-[#ef4444] font-bold">HS</span>
                )}
                <span
                  className={
                    k.victimIsPlayer
                      ? 'text-[#f87171] font-bold'
                      : 'text-[#94a3b8]'
                  }
                >
                  {k.victim}
                </span>
              </div>
            ))}
        </div>
      </div>

      {/* Top-Center Tactical Compass Bar */}
      {(() => {
        const markers: { deg: number; label: string; color?: string }[] = [
          { deg: 0, label: 'N' },
          { deg: 45, label: 'NE' },
          { deg: 90, label: 'E' },
          { deg: 135, label: 'SE' },
          { deg: 180, label: 'S' },
          { deg: 225, label: 'SW' },
          { deg: 270, label: 'W' },
          { deg: 315, label: 'NW' },
          {
            deg: hud.airportBearingDeg,
            label: `AIRFIELD ${hud.airportDistance}M`,
            color: '#38bdf8',
          },
        ];
        const wrapDelta = (deg: number) => {
          let d = deg - hud.headingDeg;
          while (d > 180) d -= 360;
          while (d < -180) d += 360;
          return d;
        };
        const dirArrow = (() => {
          const d = wrapDelta(hud.airportBearingDeg);
          if (Math.abs(d) <= 18) return '▲';
          return d > 0 ? '▶' : '◀';
        })();

        return (
          <div className="hidden sm:flex flex-col items-center absolute top-11 left-1/2 -translate-x-1/2 w-64">
            <div className="relative w-full h-5 bg-[#0c1016]/80 border border-[#283443] overflow-hidden">
              <div className="absolute left-1/2 top-0 bottom-0 w-[1px] bg-[#f4b956]/75" />
              {markers.map((m) => {
                const d = wrapDelta(m.deg);
                if (Math.abs(d) > 85) return null;
                const pct = 50 + (d / 85) * 48;
                return (
                  <span
                    key={m.label}
                    className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2 text-[9px] font-bold tracking-wider whitespace-nowrap"
                    style={{
                      left: `${pct.toFixed(1)}%`,
                      color: m.color ?? '#94a3b8',
                    }}
                  >
                    {m.label}
                  </span>
                );
              })}
            </div>
            {hud.zoneName.indexOf('AIRFIELD') === -1 &&
              hud.zoneName.indexOf('ATC') === -1 &&
              hud.zoneName.indexOf('HANGAR') === -1 && (
                <div className="text-[9px] text-[#38bdf8] tracking-[0.14em] mt-0.5 bg-[#0c1016]/80 px-2 py-0.5 border border-[#283443]">
                  {dirArrow} AIRFIELD {hud.airportDistance}M
                </div>
              )}
          </div>
        );
      })()}

      {/* Desktop Pointer Lock Hint */}
      {!showTouchControls && !hud.pointerLocked && !hud.isDead && hud.matchCountdown <= 0 && (
        <div className="absolute top-[88px] left-1/2 -translate-x-1/2">
          <button
            type="button"
            onClick={onRequestLock}
            className="pointer-events-auto bg-[#0e141c]/92 border border-[#d49b38] text-[#f8fafc] px-4 py-1.5 text-xs tracking-[0.14em] cursor-pointer whitespace-nowrap"
          >
            CLICK ARENA TO LOCK AIM
          </button>
        </div>
      )}

      {/* Pre-Match 3-Second Countdown & Match Start Announcement */}
      {hud.matchCountdown > 0 && (
        <div className="absolute inset-0 bg-[#080c12]/42 flex items-center justify-center">
          <div className="bg-[#0c1016]/94 border border-[#d49b38] px-10 py-6 text-center space-y-1.5">
            <div className="text-[11px] tracking-[0.26em] text-[#38bdf8]">
              {hud.gameMode === 'team_deathmatch'
                ? 'TEAM DEATHMATCH · IRONFRONT VALLEY'
                : hud.gameMode === 'battle_royale'
                  ? 'BATTLE ROYALE · SAFE ZONE ACTIVE'
                  : hud.gameMode === 'duel_1v1'
                    ? '1V1 ARENA DUEL · IRONFRONT VALLEY'
                    : 'OFFLINE PRACTICE · IRONFRONT VALLEY'}
            </div>
            <div className="text-5xl font-bold text-[#f4b956] tabular-nums">
              {Math.ceil(hud.matchCountdown)}
            </div>
            <div className="text-[10px] tracking-[0.2em] text-[#9fb0c2]">
              WEAPONS HOT IN
            </div>
          </div>
        </div>
      )}

      {hud.matchCountdown <= 0 && hud.matchStartBannerTimer > 0 && (
        <div className="absolute top-[116px] left-1/2 -translate-x-1/2 bg-[#0c1016]/94 border border-[#4ade80] px-7 py-2 text-center">
          <div className="text-sm font-bold tracking-[0.28em] text-[#4ade80] whitespace-nowrap">
            MATCH START · ENGAGE HOSTILES
          </div>
        </div>
      )}

      {/* Battle Royale Safe Zone Warning */}
      {hud.outsideSafeZone && !hud.isDead && (
        <div className="absolute top-[92px] left-1/2 -translate-x-1/2 bg-[#450a0a]/92 border border-[#ef4444] px-4 py-1.5 text-center">
          <div className="text-[11px] font-bold tracking-[0.2em] text-[#fca5a5] whitespace-nowrap">
            OUTSIDE SAFE ZONE · RETURN TO RING (-{hud.safeZone?.damagePerSec ?? 4} HP/S)
          </div>
        </div>
      )}

      {/* Kill-Streak Banner */}
      {hud.killStreakLabel && !hud.isDead && hud.matchCountdown <= 0 && (
        <div className="absolute top-[156px] left-1/2 -translate-x-1/2 bg-[#140e06]/92 border border-[#f59e0b] px-5 py-1 text-center">
          <div className="text-xs font-bold tracking-[0.26em] text-[#facc15] whitespace-nowrap">
            ★ {hud.killStreakLabel} ★
          </div>
        </div>
      )}

      {/* Floating Damage Numbers */}
      {hud.damagePopups.map((dp) => (
        <div
          key={dp.id}
          className={`absolute -translate-x-1/2 -translate-y-1/2 font-bold tabular-nums pointer-events-none ${
            dp.headshot
              ? 'text-sm text-[#facc15] drop-shadow-[0_1px_2px_rgba(0,0,0,0.95)]'
              : 'text-xs text-[#f8fafc] drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)]'
          }`}
          style={{
            left: `${dp.xPct}%`,
            top: `${dp.yPct}%`,
            opacity: Math.min(1, dp.ttl * 1.6),
          }}
        >
          {dp.headshot ? `CRIT ${dp.amount}` : dp.amount}
        </div>
      ))}

      {/* Pickup / Combat Notification */}
      {hud.pickupNotice && !hud.isDead && hud.matchStartBannerTimer <= 0 && (
        <div className="absolute top-[122px] left-1/2 -translate-x-1/2 bg-[#0e141c]/92 border border-[#38bdf8] text-[#bae6fd] px-4 py-1 text-[11px] tracking-[0.18em] whitespace-nowrap">
          {hud.pickupNotice}
        </div>
      )}

      {/* Ground Loot Interaction Prompt [F] */}
      {hud.lootPrompt && !hud.isDead && hud.matchCountdown <= 0 && (
        <div className="absolute left-1/2 top-[64%] -translate-x-1/2 bg-[#0c1016]/92 border border-[#f59e0b] px-3.5 py-1 text-[11px] font-bold tracking-[0.14em] text-[#fde68a] whitespace-nowrap">
          {hud.lootPrompt}
        </div>
      )}

      {/* Precision Scope Hairline Overlay for Sniper / DMR ADS */}
      {isScopedOptic && (
        <div
          className="absolute inset-0 flex items-center justify-center"
          style={{ opacity: Math.min(1, (hud.adsFactor - 0.68) * 3.1) }}
        >
          <div className="relative w-56 h-56 rounded-full border border-[#38bdf8]/40">
            <div className="absolute left-2 right-2 top-1/2 h-[1px] bg-[#bae6fd]/45" />
            <div className="absolute top-2 bottom-2 left-1/2 w-[1px] bg-[#bae6fd]/45" />
            <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-1.5 h-1.5 rounded-full bg-[#ef4444]" />
          </div>
        </div>
      )}

      {/* Weapon-Specific Dynamic Hipfire Crosshair */}
      {crosshairOpacity > 0.04 && hud.matchCountdown <= 0 && (
        <div
          className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2"
          style={{ opacity: crosshairOpacity }}
        >
          <div
            className="w-[2px] h-[2px]"
            style={{ backgroundColor: crosshairColor, boxShadow: crosshairShadow }}
          />

          {hud.weaponId === 'shotgun' ? (
            <div
              className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full border"
              style={{
                width: `${Math.max(24, gap * 1.4)}px`,
                height: `${Math.max(24, gap * 1.4)}px`,
                borderColor: crosshairColor,
                boxShadow: crosshairShadow,
              }}
            />
          ) : hud.weaponId === 'rocket' ? (
            <>
              <div
                className="absolute left-1/2 -translate-x-1/2 w-3 h-[2px]"
                style={{
                  bottom: `${gap + 4}px`,
                  backgroundColor: crosshairColor,
                  boxShadow: crosshairShadow,
                }}
              />
              <div
                className="absolute left-1/2 -translate-x-1/2 w-3 h-[2px]"
                style={{
                  top: `${gap + 4}px`,
                  backgroundColor: crosshairColor,
                  boxShadow: crosshairShadow,
                }}
              />
              <div
                className="absolute top-1/2 -translate-y-1/2 h-3 w-[2px]"
                style={{
                  right: `${gap + 4}px`,
                  backgroundColor: crosshairColor,
                  boxShadow: crosshairShadow,
                }}
              />
              <div
                className="absolute top-1/2 -translate-y-1/2 h-3 w-[2px]"
                style={{
                  left: `${gap + 4}px`,
                  backgroundColor: crosshairColor,
                  boxShadow: crosshairShadow,
                }}
              />
            </>
          ) : hud.weaponId === 'knife' ? (
            <div
              className="w-3 h-3 -translate-x-1/2 -translate-y-1/2 border rotate-45"
              style={{ borderColor: crosshairColor, boxShadow: crosshairShadow }}
            />
          ) : (
            <>
              <div
                className="absolute left-1/2 -translate-x-1/2 w-[2px] h-[7px]"
                style={{
                  bottom: `${gap}px`,
                  backgroundColor: crosshairColor,
                  boxShadow: crosshairShadow,
                }}
              />
              <div
                className="absolute left-1/2 -translate-x-1/2 w-[2px] h-[7px]"
                style={{
                  top: `${gap}px`,
                  backgroundColor: crosshairColor,
                  boxShadow: crosshairShadow,
                }}
              />
              <div
                className="absolute top-1/2 -translate-y-1/2 h-[2px] w-[7px]"
                style={{
                  right: `${gap}px`,
                  backgroundColor: crosshairColor,
                  boxShadow: crosshairShadow,
                }}
              />
              <div
                className="absolute top-1/2 -translate-y-1/2 h-[2px] w-[7px]"
                style={{
                  left: `${gap}px`,
                  backgroundColor: crosshairColor,
                  boxShadow: crosshairShadow,
                }}
              />
            </>
          )}
        </div>
      )}

      {/* Hitmarker Overlay */}
      {hud.hitMarker !== 'none' && !hud.isDead && (
        <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2">
          {[45, 135, 225, 315].map((deg) => (
            <div
              key={deg}
              className="absolute left-1/2 top-1/2 origin-left"
              style={{
                transform: `rotate(${deg}deg) translateX(7px)`,
                width: hud.hitMarker === 'body' ? '8px' : '11px',
                height: '2px',
                backgroundColor:
                  hud.hitMarker === 'kill'
                    ? '#ef4444'
                    : hud.hitMarker === 'head'
                      ? '#f59e0b'
                      : '#f8fafc',
              }}
            />
          ))}
          {hud.hitMarker === 'kill' && (
            <div className="absolute left-1/2 top-6 -translate-x-1/2 text-[10px] font-bold tracking-[0.2em] text-[#ef4444] whitespace-nowrap">
              ELIMINATED
            </div>
          )}
        </div>
      )}

      {/* Reload Progress Indicator */}
      {hud.reloading && !hud.isDead && (
        <div className="absolute left-1/2 top-[57%] -translate-x-1/2 w-28">
          <div className="text-[10px] text-center text-[#d49b38] tracking-[0.18em] mb-1">
            RELOADING
          </div>
          <div className="h-1 bg-[#1b222c] border border-[#2f3947]">
            <div
              className="h-full bg-[#d49b38]"
              style={{ width: `${Math.round(hud.reloadProgress * 100)}%` }}
            />
          </div>
        </div>
      )}

      {/* Armor, Health, Stamina & Tactical Utility Belt */}
      <div
        className={`absolute bg-[#0c1016]/88 border border-[#2b3440] ${
          showTouchControls
            ? 'top-12 left-2.5 w-38 sm:w-44 px-2.5 py-1.5'
            : 'bottom-4 left-4 w-60 px-3.5 py-2.5'
        }`}
      >
        {hud.spawnProtection > 0 && !hud.isDead && (
          <div className="text-[9px] font-bold tracking-[0.16em] text-[#38bdf8] mb-0.5">
            SPAWN SHIELD {hud.spawnProtection.toFixed(1)}s
          </div>
        )}
        <div className="flex items-baseline justify-between text-[11px] sm:text-xs mb-1">
          <span className="text-[#4ade80] font-bold tabular-nums">
            HP {hud.health}
          </span>
          <span className="text-[#5ea2c9] font-bold tabular-nums">
            ARMOR {hud.armor}/{hud.maxArmor}
          </span>
        </div>
        <div className="h-1.5 bg-[#1b222c] mb-1">
          <div
            className={`h-full ${
              hud.health <= 30 ? 'bg-[#ef4444]' : 'bg-[#4ade80]'
            }`}
            style={{ width: `${Math.max(0, Math.min(100, hud.health))}%` }}
          />
        </div>
        <div className="h-1.5 bg-[#1b222c] mb-1">
          <div
            className="h-full bg-[#5ea2c9]"
            style={{ width: `${armorPct}%` }}
          />
        </div>
        <div className="h-1 bg-[#1b222c] mb-1">
          <div
            className="h-full bg-[#d49b38]"
            style={{ width: `${Math.round(hud.stamina)}%` }}
          />
        </div>

        {/* Backpack Level, Medkits, Grenades & Crouch State */}
        {!showTouchControls && (
          <div className="flex items-center justify-between text-[9px] text-[#9fb0c2] border-t border-[#202935] pt-1.5 tabular-nums">
            <span className={hud.crouching ? 'text-[#f4b956] font-bold' : ''}>
              {hud.crouching ? 'CROUCH' : 'STAND'} [C]
            </span>
            <span>PACK LV.{hud.backpackLevel}</span>
            <span className="text-[#4ade80]">
              [H] MED {hud.medkits}/{hud.maxMedkits}
            </span>
            <span className="text-[#fb923c]">
              [G] FRAG {hud.grenades}
            </span>
          </div>
        )}
      </div>

      {/* Respawn / Elimination Overlay */}
      {hud.isDead && (
        <div className="absolute inset-0 bg-[#090c11]/72 flex items-center justify-center">
          <div className="bg-[#0e131a]/95 border border-[#ef4444] px-8 py-6 text-center space-y-2">
            <div className="text-xs tracking-[0.25em] text-[#f87171]">
              {hud.isEliminated ? 'ELIMINATED · BATTLE ROYALE' : 'OPERATIVE DOWN'}
            </div>
            <div className="text-3xl font-bold text-[#f8fafc] tabular-nums">
              {hud.isEliminated
                ? 'AWAITING MATCH END'
                : `RESPAWNING IN ${hud.respawnTimer.toFixed(1)}s`}
            </div>
            <div className="text-[11px] text-[#94a3b8]">
              SCORE: YOU {hud.playerKills} · DEATHS {hud.playerDeaths}
            </div>
          </div>
        </div>
      )}

      {/* Live Tab / Tap Scoreboard Overlay */}
      {hud.scoreboardOpen && (
        <div
          onClick={showTouchControls ? onToggleScoreboard : undefined}
          className={`absolute inset-0 z-20 flex items-center justify-center bg-[#080b0f]/55 p-3 ${
            showTouchControls ? 'pointer-events-auto' : ''
          }`}
        >
          <div className="w-full max-w-lg max-h-[86dvh] overflow-y-auto bg-[#0d1218]/96 border border-[#2f3b4a] p-4 sm:p-5 space-y-3">
            <div className="flex items-center justify-between border-b border-[#242d39] pb-2">
              <span className="text-xs font-bold tracking-[0.2em] text-[#f4b956]">
                {isTdm ? 'SQUAD TDM · SCOREBOARD' : 'IRONFRONT VALLEY · SCOREBOARD'}
              </span>
              <span className="text-[10px] text-[#8d9aa8]">
                {timerStr} REMAINING · LIMIT {hud.matchKillLimit}
              </span>
            </div>
            <div className="grid grid-cols-12 text-[10px] text-[#7f8c9b] px-2">
              <span className="col-span-1">#</span>
              <span className="col-span-5">COMBATANT</span>
              <span className="col-span-2 text-right">KILLS</span>
              <span className="col-span-2 text-right">DEATHS</span>
              <span className="col-span-2 text-right">HS</span>
            </div>
            <div className="border border-[#232c37] bg-[#0a0e13]">
              {hud.scoreboard.map((row, idx) => (
                <div
                  key={row.id}
                  className={`grid grid-cols-12 px-2.5 py-2 text-xs border-b last:border-b-0 border-[#1a212b] tabular-nums ${
                    row.isPlayer
                      ? 'bg-[#d49b38]/16 text-[#f8fafc] font-bold'
                      : row.team === 'alpha'
                        ? 'bg-[#38bdf8]/8 text-[#bae6fd]'
                        : 'text-[#cbd5e1]'
                  }`}
                >
                  <span className="col-span-1 text-[#7f8c9b]">{idx + 1}</span>
                  <span className="col-span-5 truncate">
                    {row.name}
                    {!row.alive && (
                      <span className="ml-1.5 text-[9px] text-[#ef4444]">
                        [KIA]
                      </span>
                    )}
                  </span>
                  <span className="col-span-2 text-right text-[#f4b956]">
                    {row.kills}
                  </span>
                  <span className="col-span-2 text-right">{row.deaths}</span>
                  <span className="col-span-2 text-right text-[#f87171]">
                    {row.headshots}
                  </span>
                </div>
              ))}
            </div>
            <div className="text-[10px] text-center text-[#7c8896]">
              {showTouchControls ? 'TAP ANYWHERE TO CLOSE' : 'HOLD TAB TO VIEW · ESC FOR SETTINGS'}
            </div>
          </div>
        </div>
      )}

      {/* Desktop 11-Slot Futuristic Arsenal Strip */}
      {!showTouchControls && (
        <div className="hidden lg:flex absolute bottom-4 left-1/2 -translate-x-1/2 items-end gap-0.5">
          {WEAPON_ORDER.map((id, idx) => {
            const spec = WEAPON_SPECS[id];
            const active = hud.weaponId === id;
            const slotAmmo = hud.slotAmmos[idx] ?? spec.magSize;
            const keyLabel = spec.slot === 10 ? '0' : spec.slot === 11 ? '-' : String(spec.slot);
            return (
              <button
                key={id}
                type="button"
                onClick={() => onSwitchWeapon(id)}
                className={`pointer-events-auto flex flex-col items-center px-1 py-1 border transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#d49b38]/22 border-[#d49b38] text-[#f8fafc]'
                    : 'bg-[#0c1016]/80 border-[#26303c] text-[#7b8999] hover:border-[#495768]'
                }`}
              >
                <div className="w-full flex items-center justify-between text-[8px] leading-none mb-0.5 gap-1">
                  <span className={active ? 'text-[#d49b38] font-bold' : ''}>
                    {keyLabel}
                  </span>
                  <span className="tabular-nums">
                    {spec.fireMode === 'MELEE' ? '∞' : slotAmmo}
                  </span>
                </div>
                <WeaponSilhouette id={id} className="w-8 h-3" />
                <div className="text-[7px] tracking-wider leading-none mt-0.5">
                  {spec.shortName.split(' ')[0]}
                </div>
              </button>
            );
          })}
        </div>
      )}

      {/* Active Weapon & Ammo Readout (+ Compact Mobile Minimap Radar below) */}
      <div
        className={`absolute flex flex-col items-end gap-1.5 ${
          showTouchControls ? 'top-2.5 right-2.5' : 'bottom-4 right-4'
        }`}
      >
        <div
          className={`bg-[#0c1016]/85 border border-[#2b3440] text-right ${
            showTouchControls ? 'px-2.5 py-1.5' : 'px-4 py-2.5'
          }`}
        >
          <div className="flex items-center justify-end gap-1.5 mb-0.5">
            <span className="px-1 py-0.5 text-[8px] sm:text-[9px] bg-[#1b222c] border border-[#334050] text-[#d49b38]">
              {hud.fireMode}
            </span>
            <span className="text-[9px] sm:text-[10px] tracking-[0.12em] text-[#9fb0c2] max-w-[115px] sm:max-w-none truncate">
              [{hud.slot}] {hud.weaponName}
            </span>
          </div>
          <div className="flex items-center justify-end gap-2 sm:gap-3">
            <WeaponSilhouette
              id={hud.weaponId}
              className={`${showTouchControls ? 'w-10 h-4' : 'w-14 h-5'} text-[#cbd5e1]`}
            />
            <div
              className={`${
                showTouchControls ? 'text-lg' : 'text-2xl'
              } font-bold text-[#eef3f8] tabular-nums leading-tight`}
            >
              {hud.fireMode === 'MELEE' ? (
                <span className="text-xs sm:text-base text-[#d49b38]">MELEE</span>
              ) : (
                <>
                  {hud.ammo}
                  <span className="text-xs sm:text-sm text-[#7f8c9b] font-normal">
                    {' '}
                    / {hud.reserveAmmo}
                  </span>
                </>
              )}
            </div>
          </div>
        </div>

        {showTouchControls && <MinimapRadar hud={hud} compact />}
      </div>
    </div>
  );
}

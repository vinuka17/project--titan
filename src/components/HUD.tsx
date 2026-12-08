import { WEAPON_ORDER, WEAPON_SPECS } from '../game/WeaponDefinitions';
import type { GraphicsSettings, HudSnapshot, WeaponId } from '../types/game';

interface HUDProps {
  hud: HudSnapshot;
  settings: GraphicsSettings;
  showTouchControls: boolean;
  onRequestLock: () => void;
  onOpenPause: () => void;
  onSwitchWeapon: (id: WeaponId) => void;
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
    case 'burst':
      return (
        <svg viewBox="0 0 64 24" fill="currentColor" className={className} aria-hidden="true">
          <path d="M5 10h10l3-2h24l3 2h13v2.5H45l-3 2.5H33l-2 6h-4l1-6H17l-2 4H5v-9zm17-4h14v2H22V6z" />
        </svg>
      );
    case 'dmr':
      return (
        <svg viewBox="0 0 64 24" fill="currentColor" className={className} aria-hidden="true">
          <path d="M3 11h13l2-2h22v1.5h20v2H40l-2 2.5h-8l-1.5 6h-4l1-6H17l-2 3H3v-7zm17-5h11v2H20V6z" />
        </svg>
      );
  }
}

export function HUD({
  hud,
  settings,
  showTouchControls,
  onRequestLock,
  onOpenPause,
  onSwitchWeapon,
}: HUDProps) {
  const crosshairOpacity = Math.max(0, 1 - hud.adsFactor * 1.35);
  const gap = Math.round(hud.crosshairSpread);
  const isScopedOptic =
    (hud.weaponId === 'sniper' || hud.weaponId === 'dmr') &&
    hud.adsFactor > 0.68;

  const mins = Math.floor(Math.max(0, hud.matchTimeRemaining) / 60);
  const secs = Math.floor(Math.max(0, hud.matchTimeRemaining) % 60);
  const timerStr = `${mins.toString().padStart(2, '0')}:${secs
    .toString()
    .padStart(2, '0')}`;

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

      {/* Top Tactical HUD Bar (non-overlapping flex layout) */}
      <div className="absolute top-3 left-3 right-3 flex items-start justify-between gap-2">
        {/* Top-Left Menu, Stats & Current Map Zone */}
        <div className="flex flex-wrap items-center gap-1.5 min-w-0 max-w-[38%]">
          <button
            type="button"
            onClick={onOpenPause}
            className="pointer-events-auto bg-[#0e141c]/90 hover:bg-[#17202b] border border-[#324052] text-[#dce5ef] px-2.5 py-1.5 text-[11px] tracking-wider cursor-pointer whitespace-nowrap"
          >
            {showTouchControls ? 'MENU' : 'ESC · MENU'}
          </button>
          <div className="bg-[#0e141c]/90 border border-[#d49b38]/60 px-2.5 py-1.5 text-[11px] text-[#f4b956] tracking-[0.12em] whitespace-nowrap truncate">
            {hud.zoneName}
          </div>
          {settings.showStats && (
            <div className="bg-[#0e141c]/85 border border-[#324052] px-2 py-1.5 text-[10px] text-[#9fb3c8] tabular-nums whitespace-nowrap">
              {hud.fps} FPS · {settings.quality.toUpperCase()} ·{' '}
              {Math.round(settings.renderScale * 100)}%
            </div>
          )}
        </div>

        {/* Top-Center Match Score & Countdown Bar */}
        <div className="shrink-0 flex items-center bg-[#0c1016]/90 border border-[#2f3b4a] text-xs tabular-nums">
          <div className="px-2.5 py-1.5 border-r border-[#232d3a] flex items-center gap-1.5 whitespace-nowrap">
            <span className="text-[10px] text-[#8d9aa8]">YOU</span>
            <span className="font-bold text-[#f4b956]">{hud.playerKills}</span>
          </div>
          <div className="px-3 py-1.5 font-bold tracking-wider text-[#eef3f8] whitespace-nowrap">
            {timerStr}
            <span className="ml-1 text-[10px] text-[#7c8a99]">
              /{hud.matchKillLimit}
            </span>
          </div>
          <div className="px-2.5 py-1.5 border-l border-[#232d3a] flex items-center gap-1.5 whitespace-nowrap">
            <span className="font-bold text-[#f87171]">{hud.topBotKills}</span>
            <span className="text-[10px] text-[#8d9aa8]">
              {hud.botDifficulty.toUpperCase()}
            </span>
          </div>
        </div>

        {/* Top-Right Kill Feed */}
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

      {/* Top-Center Tactical Compass Bar (cardinals + Airport waypoint) */}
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
      {!showTouchControls && !hud.pointerLocked && !hud.isDead && (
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

      {/* Pickup / Combat Notification */}
      {hud.pickupNotice && !hud.isDead && (
        <div className="absolute top-[122px] left-1/2 -translate-x-1/2 bg-[#0e141c]/92 border border-[#38bdf8] text-[#bae6fd] px-4 py-1 text-[11px] tracking-[0.18em] whitespace-nowrap">
          {hud.pickupNotice}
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
      {crosshairOpacity > 0.04 && (
        <div
          className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2"
          style={{ opacity: crosshairOpacity }}
        >
          <div className="w-[2px] h-[2px] bg-[#e8eef4]" />

          {hud.weaponId === 'shotgun' ? (
            <div
              className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full border border-[#e8eef4]/85"
              style={{
                width: `${Math.max(24, gap * 1.4)}px`,
                height: `${Math.max(24, gap * 1.4)}px`,
              }}
            />
          ) : hud.weaponId === 'rocket' ? (
            <>
              <div
                className="absolute left-1/2 -translate-x-1/2 w-3 h-[2px] bg-[#f59e0b]/90"
                style={{ bottom: `${gap + 4}px` }}
              />
              <div
                className="absolute left-1/2 -translate-x-1/2 w-3 h-[2px] bg-[#f59e0b]/90"
                style={{ top: `${gap + 4}px` }}
              />
              <div
                className="absolute top-1/2 -translate-y-1/2 h-3 w-[2px] bg-[#f59e0b]/90"
                style={{ right: `${gap + 4}px` }}
              />
              <div
                className="absolute top-1/2 -translate-y-1/2 h-3 w-[2px] bg-[#f59e0b]/90"
                style={{ left: `${gap + 4}px` }}
              />
            </>
          ) : (
            <>
              <div
                className="absolute left-1/2 -translate-x-1/2 w-[2px] h-[7px] bg-[#e8eef4]/90"
                style={{ bottom: `${gap}px` }}
              />
              <div
                className="absolute left-1/2 -translate-x-1/2 w-[2px] h-[7px] bg-[#e8eef4]/90"
                style={{ top: `${gap}px` }}
              />
              <div
                className="absolute top-1/2 -translate-y-1/2 h-[2px] w-[7px] bg-[#e8eef4]/90"
                style={{ right: `${gap}px` }}
              />
              <div
                className="absolute top-1/2 -translate-y-1/2 h-[2px] w-[7px] bg-[#e8eef4]/90"
                style={{ left: `${gap}px` }}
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

      {/* Bottom-Left Armor, Health & Stamina */}
      <div
        className={`absolute left-4 bg-[#0c1016]/88 border border-[#2b3440] px-3.5 py-2.5 ${
          showTouchControls ? 'top-14 left-3 w-44' : 'bottom-4 w-56'
        }`}
      >
        {hud.spawnProtection > 0 && !hud.isDead && (
          <div className="text-[9px] font-bold tracking-[0.16em] text-[#38bdf8] mb-1">
            SPAWN SHIELD {hud.spawnProtection.toFixed(1)}s
          </div>
        )}
        <div className="flex items-baseline justify-between text-xs mb-1">
          <span className="text-[#4ade80] font-bold tabular-nums">
            HP {hud.health}
          </span>
          <span className="text-[#5ea2c9] font-bold tabular-nums">
            ARMOR {hud.armor}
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
            style={{ width: `${Math.max(0, Math.min(100, hud.armor))}%` }}
          />
        </div>
        <div className="h-1 bg-[#1b222c]">
          <div
            className="h-full bg-[#d49b38]"
            style={{ width: `${Math.round(hud.stamina)}%` }}
          />
        </div>
      </div>

      {/* Respawn Countdown Overlay */}
      {hud.isDead && (
        <div className="absolute inset-0 bg-[#090c11]/72 flex items-center justify-center">
          <div className="bg-[#0e131a]/95 border border-[#ef4444] px-8 py-6 text-center space-y-2">
            <div className="text-xs tracking-[0.25em] text-[#f87171]">
              OPERATIVE DOWN
            </div>
            <div className="text-3xl font-bold text-[#f8fafc] tabular-nums">
              RESPAWNING IN {hud.respawnTimer.toFixed(1)}s
            </div>
            <div className="text-[11px] text-[#94a3b8]">
              SCORE: YOU {hud.playerKills} · DEATHS {hud.playerDeaths}
            </div>
          </div>
        </div>
      )}

      {/* Live Tab Scoreboard Overlay */}
      {hud.scoreboardOpen && (
        <div className="absolute inset-0 flex items-center justify-center bg-[#080b0f]/55">
          <div className="w-full max-w-lg bg-[#0d1218]/96 border border-[#2f3b4a] p-5 space-y-3">
            <div className="flex items-center justify-between border-b border-[#242d39] pb-2">
              <span className="text-xs font-bold tracking-[0.2em] text-[#f4b956]">
                IRONFRONT VALLEY · SCOREBOARD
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
              HOLD TAB TO VIEW · ESC FOR SETTINGS
            </div>
          </div>
        </div>
      )}

      {/* Desktop 8-Slot Arsenal Strip */}
      {!showTouchControls && (
        <div className="hidden lg:flex absolute bottom-4 left-1/2 -translate-x-1/2 items-end gap-1">
          {WEAPON_ORDER.map((id, idx) => {
            const spec = WEAPON_SPECS[id];
            const active = hud.weaponId === id;
            const slotAmmo = hud.slotAmmos[idx] ?? spec.magSize;
            return (
              <button
                key={id}
                type="button"
                onClick={() => onSwitchWeapon(id)}
                className={`pointer-events-auto flex flex-col items-center px-2 py-1 border transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#d49b38]/22 border-[#d49b38] text-[#f8fafc]'
                    : 'bg-[#0c1016]/80 border-[#26303c] text-[#7b8999] hover:border-[#495768]'
                }`}
              >
                <div className="w-full flex items-center justify-between text-[9px] leading-none mb-0.5">
                  <span className={active ? 'text-[#d49b38] font-bold' : ''}>
                    {spec.slot}
                  </span>
                  <span className="tabular-nums">{slotAmmo}</span>
                </div>
                <WeaponSilhouette id={id} className="w-10 h-3.5" />
                <div className="text-[8px] tracking-wider leading-none mt-0.5">
                  {spec.shortName.split(' ')[0]}
                </div>
              </button>
            );
          })}
        </div>
      )}

      {/* Bottom-Right Active Weapon & Ammo Readout */}
      <div
        className={`absolute right-4 bg-[#0c1016]/85 border border-[#2b3440] px-4 py-2.5 text-right ${
          showTouchControls ? 'top-3 right-3' : 'bottom-4'
        }`}
      >
        <div className="flex items-center justify-end gap-2 mb-0.5">
          <span className="px-1.5 py-0.5 text-[9px] bg-[#1b222c] border border-[#334050] text-[#d49b38]">
            {hud.fireMode}
          </span>
          <span className="text-[10px] tracking-[0.16em] text-[#9fb0c2]">
            [{hud.slot}] {hud.weaponName}
          </span>
        </div>
        <div className="flex items-center justify-end gap-3">
          <WeaponSilhouette
            id={hud.weaponId}
            className="w-14 h-5 text-[#cbd5e1]"
          />
          <div className="text-2xl font-bold text-[#eef3f8] tabular-nums leading-tight">
            {hud.ammo}
            <span className="text-sm text-[#7f8c9b] font-normal">
              {' '}
              / {hud.reserveAmmo}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}

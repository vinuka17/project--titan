import { useEffect, useRef, useState } from 'react';
import type { HudSnapshot } from '../types/game';
import type { GameEngineHandle } from './GameCanvas';

interface MobileControlsProps {
  engineRef: React.MutableRefObject<GameEngineHandle | null>;
  hud: HudSnapshot;
}

export function MobileControls({ engineRef, hud }: MobileControlsProps) {
  const joyTouchId = useRef<number | null>(null);
  const joyOrigin = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const lookTouchId = useRef<number | null>(null);
  const lookLast = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const fireTouchId = useRef<number | null>(null);
  const fireLast = useRef<{ x: number; y: number }>({ x: 0, y: 0 });

  const [knobOffset, setKnobOffset] = useState<{ x: number; y: number }>({
    x: 0,
    y: 0,
  });
  const [sprintingJoy, setSprintingJoy] = useState(false);
  const [adsActive, setAdsActive] = useState(false);

  const maxRadius = 40;

  useEffect(() => {
    if (hud.isDead || hud.weaponId === 'knife' || hud.reloading) {
      setAdsActive(false);
      engineRef.current?.setTouchAds(false);
    }
  }, [hud.isDead, hud.weaponId, hud.reloading, engineRef]);

  const handleJoyStart = (e: React.TouchEvent<HTMLDivElement>) => {
    e.stopPropagation();
    engineRef.current?.unlockAudio();
    const touch = e.changedTouches[0];
    if (!touch || joyTouchId.current !== null) return;
    joyTouchId.current = touch.identifier;
    const rect = e.currentTarget.getBoundingClientRect();
    joyOrigin.current = {
      x: rect.left + rect.width * 0.5,
      y: rect.top + rect.height * 0.5,
    };
  };

  const handleJoyMove = (e: React.TouchEvent<HTMLDivElement>) => {
    e.stopPropagation();
    if (joyTouchId.current === null) return;
    for (let i = 0; i < e.changedTouches.length; i++) {
      const t = e.changedTouches[i];
      if (t.identifier === joyTouchId.current) {
        let dx = t.clientX - joyOrigin.current.x;
        let dy = t.clientY - joyOrigin.current.y;
        const dist = Math.hypot(dx, dy);
        if (dist > maxRadius) {
          dx = (dx / dist) * maxRadius;
          dy = (dy / dist) * maxRadius;
        }
        setKnobOffset({ x: dx, y: dy });
        const normX = dx / maxRadius;
        const normY = -dy / maxRadius;
        const mag = Math.hypot(normX, normY);
        if (mag < 0.12) {
          setSprintingJoy(false);
          engineRef.current?.setTouchMove(0, 0);
        } else {
          setSprintingJoy(mag > 0.82 && normY > 0.25);
          engineRef.current?.setTouchMove(normX, normY);
        }
      }
    }
  };

  const handleJoyEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    e.stopPropagation();
    for (let i = 0; i < e.changedTouches.length; i++) {
      if (e.changedTouches[i].identifier === joyTouchId.current) {
        joyTouchId.current = null;
        setKnobOffset({ x: 0, y: 0 });
        setSprintingJoy(false);
        engineRef.current?.setTouchMove(0, 0);
      }
    }
  };

  const handleLookStart = (e: React.TouchEvent<HTMLDivElement>) => {
    engineRef.current?.unlockAudio();
    const touch = e.changedTouches[0];
    if (!touch || lookTouchId.current !== null) return;
    lookTouchId.current = touch.identifier;
    lookLast.current = { x: touch.clientX, y: touch.clientY };
  };

  const handleLookMove = (e: React.TouchEvent<HTMLDivElement>) => {
    if (lookTouchId.current === null) return;
    for (let i = 0; i < e.changedTouches.length; i++) {
      const t = e.changedTouches[i];
      if (t.identifier === lookTouchId.current) {
        const dx = t.clientX - lookLast.current.x;
        const dy = t.clientY - lookLast.current.y;
        lookLast.current = { x: t.clientX, y: t.clientY };
        engineRef.current?.addTouchLook(dx, dy);
      }
    }
  };

  const handleLookEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    for (let i = 0; i < e.changedTouches.length; i++) {
      if (e.changedTouches[i].identifier === lookTouchId.current) {
        lookTouchId.current = null;
      }
    }
  };

  const handleFireStart = (e: React.TouchEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    const touch = e.changedTouches[0];
    if (touch && fireTouchId.current === null) {
      fireTouchId.current = touch.identifier;
      fireLast.current = { x: touch.clientX, y: touch.clientY };
    }
    engineRef.current?.setTouchFire(true);
  };

  const handleFireMove = (e: React.TouchEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    if (fireTouchId.current === null) return;
    for (let i = 0; i < e.changedTouches.length; i++) {
      const t = e.changedTouches[i];
      if (t.identifier === fireTouchId.current) {
        const dx = t.clientX - fireLast.current.x;
        const dy = t.clientY - fireLast.current.y;
        fireLast.current = { x: t.clientX, y: t.clientY };
        engineRef.current?.addTouchLook(dx, dy);
      }
    }
  };

  const handleFireEnd = (e: React.TouchEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    for (let i = 0; i < e.changedTouches.length; i++) {
      if (e.changedTouches[i].identifier === fireTouchId.current) {
        fireTouchId.current = null;
      }
    }
    engineRef.current?.setTouchFire(false);
  };

  return (
    <div className="absolute inset-0 z-15 pointer-events-none select-none touch-none font-mono-tech">
      {/* Right/Upper screen swipe-to-aim touch surface */}
      <div
        className="absolute top-0 right-0 bottom-0 left-[32%] pointer-events-auto"
        onTouchStart={handleLookStart}
        onTouchMove={handleLookMove}
        onTouchEnd={handleLookEnd}
        onTouchCancel={handleLookEnd}
      />

      {/* Contextual Loot Button */}
      {hud.lootPrompt && !hud.isDead && (
        <button
          type="button"
          onTouchStart={(e) => {
            e.stopPropagation();
            engineRef.current?.interactLoot();
          }}
          className="absolute bottom-36 left-1/2 -translate-x-1/2 pointer-events-auto px-4 py-2 bg-[#d49b38] border border-[#f5d08a] text-[#0c1016] text-xs font-bold tracking-wider whitespace-nowrap"
        >
          LOOT: {hud.lootPrompt}
        </button>
      )}

      {/* Left Movement Cluster: Stacked Quick Utility + Virtual Thumbstick */}
      <div className="absolute bottom-3 left-3 sm:bottom-5 sm:left-5 flex flex-col items-start gap-2 pointer-events-auto">
        <div className="flex gap-1.5">
          <button
            type="button"
            onTouchStart={(e) => {
              e.stopPropagation();
              engineRef.current?.useMedkit();
            }}
            className={`min-h-[36px] px-2.5 py-1.5 border text-[10px] font-bold tracking-wider tabular-nums ${
              hud.medkits > 0
                ? 'border-[#34d399]/70 bg-[#0c1016]/85 text-[#34d399]'
                : 'border-[#334155] bg-[#0c1016]/60 text-[#64748b]'
            }`}
          >
            MED ({hud.medkits})
          </button>
          <button
            type="button"
            onTouchStart={(e) => {
              e.stopPropagation();
              engineRef.current?.throwGrenade();
            }}
            className={`min-h-[36px] px-2.5 py-1.5 border text-[10px] font-bold tracking-wider tabular-nums ${
              hud.grenades > 0
                ? 'border-[#f59e0b]/70 bg-[#0c1016]/85 text-[#f59e0b]'
                : 'border-[#334155] bg-[#0c1016]/60 text-[#64748b]'
            }`}
          >
            FRAG ({hud.grenades})
          </button>
        </div>

        <div
          className={`relative w-24 h-24 sm:w-28 sm:h-28 rounded-full border-2 flex items-center justify-center transition-colors ${
            sprintingJoy
              ? 'border-[#f59e0b] bg-[#d49b38]/15'
              : 'border-[#465364] bg-[#0c1016]/55'
          }`}
          onTouchStart={handleJoyStart}
          onTouchMove={handleJoyMove}
          onTouchEnd={handleJoyEnd}
          onTouchCancel={handleJoyEnd}
        >
          <span className="absolute top-1.5 text-[7px] tracking-[0.14em] text-[#94a3b8] pointer-events-none">
            {sprintingJoy ? 'SPRINT' : 'MOVE'}
          </span>
          <div
            className={`w-10 h-10 sm:w-11 sm:h-11 rounded-full border ${
              sprintingJoy
                ? 'bg-[#f59e0b]/90 border-[#fde68a]'
                : 'bg-[#d49b38]/85 border-[#f2c672]'
            }`}
            style={{
              transform: `translate(${knobOffset.x}px, ${knobOffset.y}px)`,
            }}
          />
        </div>
      </div>

      {/* Right Action Cluster (Weapons, Stance, Reload, Jump, Drag-Aim Fire) */}
      <div className="absolute bottom-3 right-3 sm:bottom-5 sm:right-5 flex items-end gap-2 sm:gap-3 pointer-events-auto">
        <div className="flex flex-col gap-1.5">
          <div className="flex gap-1.5">
            <button
              type="button"
              onTouchStart={(e) => {
                e.stopPropagation();
                engineRef.current?.cycleWeapon(-1);
              }}
              className="w-11 h-11 border border-[#465364] bg-[#0c1016]/80 active:bg-[#d49b38]/35 text-[#e2e8f0] text-[10px] font-bold tracking-wider"
            >
              PREV
            </button>
            <button
              type="button"
              onTouchStart={(e) => {
                e.stopPropagation();
                engineRef.current?.cycleWeapon(1);
              }}
              className="w-11 h-11 border border-[#465364] bg-[#0c1016]/80 active:bg-[#d49b38]/35 text-[#e2e8f0] text-[10px] font-bold tracking-wider"
            >
              NEXT
            </button>
          </div>
          <div className="flex gap-1.5">
            <button
              type="button"
              onTouchStart={(e) => {
                e.stopPropagation();
                engineRef.current?.toggleCrouch();
              }}
              className={`w-11 h-11 border text-[10px] font-bold tracking-wider ${
                hud.crouching
                  ? 'bg-[#38bdf8] border-[#7dd3fc] text-[#0c1016]'
                  : 'bg-[#0c1016]/80 border-[#465364] text-[#e2e8f0]'
              }`}
            >
              CRCH
            </button>
            <button
              type="button"
              onTouchStart={(e) => {
                e.stopPropagation();
                engineRef.current?.triggerMelee();
              }}
              className="w-11 h-11 border border-[#465364] bg-[#0c1016]/80 active:bg-[#f87171]/35 text-[#e2e8f0] text-[10px] font-bold tracking-wider"
            >
              KNIFE
            </button>
          </div>
          <div className="flex gap-1.5">
            <button
              type="button"
              onTouchStart={(e) => {
                e.stopPropagation();
                engineRef.current?.unlockAudio();
                const next = !adsActive;
                setAdsActive(next);
                engineRef.current?.setTouchAds(next);
              }}
              className={`w-11 h-11 border text-[10px] font-bold tracking-wider ${
                adsActive
                  ? 'bg-[#d49b38] border-[#f2c672] text-[#0c1016]'
                  : 'bg-[#0c1016]/75 border-[#465364] text-[#e2e8f0]'
              }`}
            >
              OPTIC
            </button>
            <button
              type="button"
              onTouchStart={(e) => {
                e.stopPropagation();
                engineRef.current?.triggerReload();
              }}
              className="w-11 h-11 border border-[#465364] bg-[#0c1016]/75 active:bg-[#38bdf8]/30 text-[#e2e8f0] text-[10px] font-bold tracking-wider"
            >
              RLD
            </button>
          </div>
        </div>

        <div className="flex flex-col gap-2 items-center">
          <button
            type="button"
            onTouchStart={(e) => {
              e.stopPropagation();
              engineRef.current?.triggerJump();
            }}
            className="w-16 h-11 border border-[#465364] bg-[#0c1016]/75 active:bg-[#38bdf8]/30 text-[#e2e8f0] text-[11px] font-bold tracking-wider"
          >
            JUMP
          </button>
          <button
            type="button"
            onTouchStart={handleFireStart}
            onTouchMove={handleFireMove}
            onTouchEnd={handleFireEnd}
            onTouchCancel={handleFireEnd}
            className="w-[74px] h-[74px] sm:w-20 sm:h-20 rounded-full border-2 border-[#d49b38] bg-[#d49b38]/32 active:bg-[#d49b38]/65 text-[#f8fafc] text-xs font-bold tracking-widest flex flex-col items-center justify-center"
          >
            <span>FIRE</span>
            <span className="text-[7px] text-[#fde68a] tracking-normal font-normal">
              DRAG AIM
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}

import { useRef, useState } from 'react';
import type { GameEngineHandle } from './GameCanvas';

interface MobileControlsProps {
  engineRef: React.MutableRefObject<GameEngineHandle | null>;
}

export function MobileControls({ engineRef }: MobileControlsProps) {
  const joyTouchId = useRef<number | null>(null);
  const joyOrigin = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const lookTouchId = useRef<number | null>(null);
  const lookLast = useRef<{ x: number; y: number }>({ x: 0, y: 0 });

  const [knobOffset, setKnobOffset] = useState<{ x: number; y: number }>({
    x: 0,
    y: 0,
  });
  const [adsActive, setAdsActive] = useState(false);

  const maxRadius = 44;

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
        engineRef.current?.setTouchMove(dx / maxRadius, -dy / maxRadius);
      }
    }
  };

  const handleJoyEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    e.stopPropagation();
    for (let i = 0; i < e.changedTouches.length; i++) {
      if (e.changedTouches[i].identifier === joyTouchId.current) {
        joyTouchId.current = null;
        setKnobOffset({ x: 0, y: 0 });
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

  return (
    <div className="absolute inset-0 z-15 pointer-events-none select-none touch-none">
      {/* Right half touch-aim zone */}
      <div
        className="absolute top-0 right-0 bottom-0 left-[38%] pointer-events-auto"
        onTouchStart={handleLookStart}
        onTouchMove={handleLookMove}
        onTouchEnd={handleLookEnd}
        onTouchCancel={handleLookEnd}
      />

      {/* Left Virtual Movement Thumbstick */}
      <div
        className="absolute bottom-6 left-6 w-28 h-28 rounded-full border-2 border-[#465364] bg-[#0c1016]/55 pointer-events-auto flex items-center justify-center"
        onTouchStart={handleJoyStart}
        onTouchMove={handleJoyMove}
        onTouchEnd={handleJoyEnd}
        onTouchCancel={handleJoyEnd}
      >
        <div
          className="w-11 h-11 rounded-full bg-[#d49b38]/85 border border-[#f2c672]"
          style={{
            transform: `translate(${knobOffset.x}px, ${knobOffset.y}px)`,
          }}
        />
      </div>

      {/* Right Action Cluster */}
      <div className="absolute bottom-6 right-6 flex items-end gap-3 pointer-events-auto font-mono">
        <div className="flex flex-col gap-2">
          <div className="flex gap-1.5">
            <button
              type="button"
              onTouchStart={(e) => {
                e.stopPropagation();
                engineRef.current?.cycleWeapon(-1);
              }}
              className="w-12 h-11 border border-[#465364] bg-[#0c1016]/80 active:bg-[#d49b38]/35 text-[#e2e8f0] text-[10px] font-bold tracking-wider"
            >
              PREV
            </button>
            <button
              type="button"
              onTouchStart={(e) => {
                e.stopPropagation();
                engineRef.current?.cycleWeapon(1);
              }}
              className="w-12 h-11 border border-[#465364] bg-[#0c1016]/80 active:bg-[#d49b38]/35 text-[#e2e8f0] text-[10px] font-bold tracking-wider"
            >
              NEXT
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
              className={`w-12 h-12 border text-[10px] font-bold tracking-wider ${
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
              className="w-12 h-12 border border-[#465364] bg-[#0c1016]/75 text-[#e2e8f0] text-[10px] font-bold tracking-wider"
            >
              RLD
            </button>
          </div>
        </div>

        <div className="flex flex-col gap-2.5 items-center">
          <button
            type="button"
            onTouchStart={(e) => {
              e.stopPropagation();
              engineRef.current?.triggerJump();
            }}
            className="w-16 h-12 border border-[#465364] bg-[#0c1016]/75 text-[#e2e8f0] text-[11px] font-bold tracking-wider"
          >
            JUMP
          </button>
          <button
            type="button"
            onTouchStart={(e) => {
              e.stopPropagation();
              engineRef.current?.setTouchFire(true);
            }}
            onTouchEnd={(e) => {
              e.stopPropagation();
              engineRef.current?.setTouchFire(false);
            }}
            onTouchCancel={(e) => {
              e.stopPropagation();
              engineRef.current?.setTouchFire(false);
            }}
            className="w-20 h-20 rounded-full border-2 border-[#d49b38] bg-[#d49b38]/30 active:bg-[#d49b38]/65 text-[#f8fafc] text-xs font-bold tracking-widest"
          >
            FIRE
          </button>
        </div>
      </div>
    </div>
  );
}

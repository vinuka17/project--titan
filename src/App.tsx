import { useCallback, useEffect, useRef, useState } from 'react';
import { GameCanvas, type GameEngineHandle } from './components/GameCanvas';
import { HUD } from './components/HUD';
import { MatchResultsModal } from './components/MatchResultsModal';
import { MobileControls } from './components/MobileControls';
import { SettingsModal } from './components/SettingsModal';
import { TitleScreen } from './components/TitleScreen';
import { MATCH_DURATION_SEC, MATCH_KILL_LIMIT } from './game/CombatRules';
import type {
  GamePhase,
  GraphicsSettings,
  HudSnapshot,
  MatchResultSnapshot,
} from './types/game';

const INITIAL_SETTINGS: GraphicsSettings = {
  quality: 'low',
  renderScale: 0.7,
  fov: 78,
  sensitivity: 1.0,
  muted: false,
  mobileControls: 'auto',
  showStats: true,
  botDifficulty: 'normal',
  botCount: 2,
};

const INITIAL_HUD: HudSnapshot = {
  weaponId: 'ar',
  weaponName: 'M4A1 TACTICAL CARBINE',
  fireMode: 'AUTO',
  slot: 1,
  ammo: 32,
  magSize: 32,
  reserveAmmo: 160,
  reloading: false,
  reloadProgress: 0,
  adsFactor: 0,
  sprinting: false,
  grounded: true,
  speed: 0,
  stamina: 100,
  health: 100,
  maxHealth: 100,
  armor: 100,
  maxArmor: 100,
  shield: 100,
  crosshairSpread: 8,
  fps: 60,
  pointerLocked: false,
  isTouchDevice: false,
  zoneName: 'ALPHA FOB',
  pickupNotice: null,
  slotAmmos: [32, 40, 8, 5, 2, 12, 36, 15],
  isDead: false,
  respawnTimer: 0,
  spawnProtection: 2.5,
  damageFlash: 0,
  damageDirDeg: 0,
  hitMarker: 'none',
  playerKills: 0,
  playerDeaths: 0,
  topBotKills: 0,
  matchTimeRemaining: MATCH_DURATION_SEC,
  matchKillLimit: MATCH_KILL_LIMIT,
  killFeed: [],
  scoreboard: [],
  scoreboardOpen: false,
  botDifficulty: 'normal',
  headingDeg: 0,
  airportBearingDeg: 61,
  airportDistance: 151,
};

export default function App() {
  const [phase, setPhase] = useState<GamePhase>('title');
  const [settings, setSettings] = useState<GraphicsSettings>(INITIAL_SETTINGS);
  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [matchResult, setMatchResult] = useState<MatchResultSnapshot | null>(
    null
  );
  const engineRef = useRef<GameEngineHandle | null>(null);

  const handleSettingsChange = useCallback((patch: Partial<GraphicsSettings>) => {
    engineRef.current?.playUiClick();
    setSettings((prev) => ({ ...prev, ...patch }));
  }, []);

  const handleDeploy = useCallback(() => {
    engineRef.current?.playUiClick();
    setMatchResult(null);
    setPhase('playing');
    engineRef.current?.requestPointerLock();
  }, []);

  const handleResume = useCallback(() => {
    engineRef.current?.playUiClick();
    setPhase('playing');
    engineRef.current?.requestPointerLock();
  }, []);

  const handleRestartMatch = useCallback(() => {
    engineRef.current?.playUiClick();
    setMatchResult(null);
    engineRef.current?.restartMatch();
  }, []);

  // Allow Enter / Space to deploy from Title Screen
  useEffect(() => {
    if (phase !== 'title') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Enter' || e.code === 'Space') {
        e.preventDefault();
        handleDeploy();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [phase, handleDeploy]);

  const showTouchControls =
    settings.mobileControls === 'on' ||
    (settings.mobileControls === 'auto' && hud.isTouchDevice);

  return (
    <main className="relative w-screen h-screen overflow-hidden bg-[#0c1016]">
      <GameCanvas
        phase={phase}
        settings={settings}
        onHudUpdate={setHud}
        onPhaseChange={setPhase}
        onMatchEnd={setMatchResult}
        engineRef={engineRef}
      />

      {phase === 'title' && (
        <TitleScreen
          settings={settings}
          onChangeSettings={handleSettingsChange}
          onStart={handleDeploy}
        />
      )}

      {phase === 'playing' && (
        <>
          <HUD
            hud={hud}
            settings={settings}
            showTouchControls={showTouchControls}
            onRequestLock={() => engineRef.current?.requestPointerLock()}
            onOpenPause={() => {
              engineRef.current?.playUiClick();
              document.exitPointerLock?.();
              setPhase('paused');
            }}
            onSwitchWeapon={(id) => engineRef.current?.switchWeapon(id)}
          />
          {showTouchControls && <MobileControls engineRef={engineRef} />}
        </>
      )}

      {phase === 'paused' && (
        <SettingsModal
          settings={settings}
          onChangeSettings={handleSettingsChange}
          onResume={handleResume}
          onRestartMatch={handleRestartMatch}
          onExitToTitle={() => {
            engineRef.current?.playUiClick();
            setMatchResult(null);
            setPhase('title');
          }}
        />
      )}

      {phase === 'results' && matchResult && (
        <MatchResultsModal
          result={matchResult}
          onRestart={handleRestartMatch}
          onExitToTitle={() => {
            engineRef.current?.playUiClick();
            setMatchResult(null);
            setPhase('title');
          }}
        />
      )}
    </main>
  );
}

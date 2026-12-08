import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { AssetPipeline, detectSoftwareWebGL } from '../engine/AssetPipeline';
import { AudioSynth } from '../engine/AudioSynth';
import { PBRMaterialLibrary } from '../engine/PBRMaterialLibrary';
import {
  buildArena,
  buildEnvironmentMap,
  type ArenaInstance,
} from '../game/ArenaBuilder';
import { BotManager } from '../game/BotController';
import { MATCH_DURATION_SEC, MATCH_KILL_LIMIT } from '../game/CombatRules';
import { PlayerController } from '../game/PlayerController';
import { WeaponViewmodel } from '../game/WeaponViewmodel';
import type {
  GamePhase,
  GraphicsSettings,
  HudSnapshot,
  KillFeedEntry,
  MatchResultSnapshot,
  ScoreboardRow,
  WeaponId,
} from '../types/game';

export interface GameEngineHandle {
  requestPointerLock: () => void;
  unlockAudio: () => void;
  playUiClick: () => void;
  restartMatch: () => void;
  setTouchMove: (x: number, y: number) => void;
  addTouchLook: (dx: number, dy: number) => void;
  setTouchFire: (down: boolean) => void;
  setTouchAds: (down: boolean) => void;
  triggerJump: () => void;
  triggerReload: () => void;
  switchWeapon: (id: WeaponId) => void;
  cycleWeapon: (dir: 1 | -1) => void;
}

interface GameCanvasProps {
  phase: GamePhase;
  settings: GraphicsSettings;
  onHudUpdate: (snapshot: HudSnapshot) => void;
  onPhaseChange: (phase: GamePhase) => void;
  onMatchEnd: (result: MatchResultSnapshot) => void;
  engineRef: React.MutableRefObject<GameEngineHandle | null>;
}

export function GameCanvas({
  phase,
  settings,
  onHudUpdate,
  onPhaseChange,
  onMatchEnd,
  engineRef,
}: GameCanvasProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const phaseRef = useRef<GamePhase>(phase);
  const settingsRef = useRef<GraphicsSettings>(settings);
  const hudCallbackRef = useRef(onHudUpdate);
  const phaseCallbackRef = useRef(onPhaseChange);
  const matchCallbackRef = useRef(onMatchEnd);

  phaseRef.current = phase;
  settingsRef.current = settings;
  hudCallbackRef.current = onHudUpdate;
  phaseCallbackRef.current = onPhaseChange;
  matchCallbackRef.current = onMatchEnd;

  const rebuildSceneRef = useRef<(() => void) | null>(null);
  const applySettingsRef = useRef<(() => void) | null>(null);
  const prevQualityRef = useRef(settings.quality);
  const prevBotCountRef = useRef(settings.botCount);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareWebGL();
    const isTouchDevice =
      'ontouchstart' in window || navigator.maxTouchPoints > 0;

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl && settingsRef.current.quality !== 'low',
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.9;
    renderer.shadowMap.enabled =
      !isSoftwareGl && settingsRef.current.quality !== 'low';
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.setSize(container.clientWidth, container.clientHeight);
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(
      settingsRef.current.fov,
      Math.max(1, container.clientWidth) / Math.max(1, container.clientHeight),
      0.04,
      600
    );
    scene.add(camera);

    const sunDir = new THREE.Vector3(0.65, 0.42, 0.62).normalize();
    const envTex = buildEnvironmentMap(renderer, sunDir);
    scene.environment = envTex;

    const audio = new AudioSynth();
    audio.setMuted(settingsRef.current.muted);
    const assetPipeline = new AssetPipeline(renderer);

    let mats: PBRMaterialLibrary | null = null;
    let arena: ArenaInstance | null = null;
    let weapon: WeaponViewmodel | null = null;
    let player: PlayerController | null = null;
    let bots: BotManager | null = null;

    let playerKills = 0;
    let matchTimeRemaining = MATCH_DURATION_SEC;
    let killFeed: KillFeedEntry[] = [];
    let nextKillFeedId = 1;
    let scoreboardOpen = false;
    let matchEnded = false;
    let prevLoopPhase: GamePhase = phaseRef.current;

    const pushKillFeed = (entry: Omit<KillFeedEntry, 'id' | 'ttl'>) => {
      killFeed = [
        { ...entry, id: nextKillFeedId++, ttl: 5.5 },
        ...killFeed,
      ].slice(0, 5);
    };

    const buildScoreboard = (): ScoreboardRow[] => {
      const rows: ScoreboardRow[] = [
        {
          id: 'player',
          name: 'YOU',
          isPlayer: true,
          kills: playerKills,
          deaths: player?.deaths ?? 0,
          headshots: player?.headshots ?? 0,
          alive: player?.isAlive() ?? true,
        },
        ...(bots ? bots.getScoreboardRows() : []),
      ];
      rows.sort((a, b) => {
        if (b.kills !== a.kills) return b.kills - a.kills;
        return a.deaths - b.deaths;
      });
      return rows;
    };

    const safeExitPointerLock = () => {
      try {
        if (document.pointerLockElement) {
          const maybePromise = document.exitPointerLock?.() as unknown as
            | Promise<void>
            | undefined;
          if (maybePromise && typeof maybePromise.catch === 'function') {
            maybePromise.catch(() => {});
          }
        }
      } catch {
        // Ignore pointer lock exit errors
      }
    };

    const finishMatch = () => {
      if (matchEnded || !player) return;
      matchEnded = true;
      scoreboardOpen = false;
      safeExitPointerLock();
      player.clearInputs();

      const scoreboard = buildScoreboard();
      const topBot = scoreboard.find((r) => !r.isPlayer);
      const topBotKills = topBot ? topBot.kills : 0;
      const winner: MatchResultSnapshot['winner'] =
        playerKills > topBotKills
          ? 'PLAYER'
          : topBotKills > playerKills
            ? 'BOT'
            : 'DRAW';
      const winnerName =
        winner === 'PLAYER'
          ? 'YOU'
          : winner === 'BOT'
            ? topBot?.name ?? 'BOT'
            : 'TIE MATCH';
      const accuracy =
        player.shotsFired > 0
          ? Math.min(100, Math.round((player.shotsHit / player.shotsFired) * 100))
          : 0;

      matchCallbackRef.current({
        winner,
        winnerName,
        playerKills,
        playerDeaths: player.deaths,
        playerHeadshots: player.headshots,
        shotsFired: player.shotsFired,
        shotsHit: player.shotsHit,
        accuracy,
        durationSec: Math.max(1, Math.round(MATCH_DURATION_SEC - matchTimeRemaining)),
        difficulty: settingsRef.current.botDifficulty,
        scoreboard,
      });
      phaseCallbackRef.current('results');
    };

    const resetMatch = () => {
      playerKills = 0;
      matchTimeRemaining = MATCH_DURATION_SEC;
      killFeed = [];
      scoreboardOpen = false;
      matchEnded = false;
      hudTimer = 0.05;
      if (arena && player) {
        const startSpawn = arena.spawnPoints[0] ?? {
          x: 0,
          y: 0,
          z: 74,
          yaw: 0,
          label: 'ALPHA FOB',
        };
        player.resetForMatch(startSpawn);
        bots?.resetForMatch(player.position);
      }
    };

    const buildWorld = () => {
      // Save player pose if rebuilding due to quality/bot count change
      const savedPos = player ? player.position.clone() : null;
      const savedYaw = player ? player.yaw : 0;
      const savedPitch = player ? player.pitch : -0.02;

      if (bots) {
        bots.dispose();
        bots = null;
      }
      if (player) {
        player.dispose();
        player = null;
      }
      if (weapon) {
        camera.remove(weapon.root);
        weapon.dispose();
      }
      if (arena) arena.dispose();
      if (mats) mats.dispose();

      const s = settingsRef.current;
      const q = s.quality;
      mats = new PBRMaterialLibrary(renderer, q, isSoftwareGl);
      arena = buildArena(scene, mats, assetPipeline, q, isSoftwareGl);
      weapon = new WeaponViewmodel(mats);
      camera.add(weapon.root);

      player = new PlayerController(scene, camera, arena, weapon, audio);
      player.setSpawnPoint(0, 0, 74);
      if (savedPos) {
        player.position.copy(savedPos);
        player.yaw = savedYaw;
        player.pitch = savedPitch;
      } else {
        // Alpha FOB (South Deployment Zone)
        player.position.set(0, 0, 74);
        player.yaw = 0;
        player.pitch = -0.02;
      }
      player.setSettings(s.fov, s.sensitivity);

      bots = new BotManager(
        scene,
        arena,
        mats,
        assetPipeline,
        audio,
        s.botDifficulty,
        s.botCount,
        {
          onPlayerDamaged: (dmg, attackerPos, attackerName, weaponId) => {
            player?.takeDamage(dmg, attackerPos, attackerName, weaponId);
          },
          onKillEvent: (ev) => {
            if (ev.killerIsPlayer) playerKills++;
            pushKillFeed({
              killer: ev.killerName,
              victim: ev.victimName,
              weaponShort: ev.weaponShort,
              headshot: ev.headshot,
              killerIsPlayer: ev.killerIsPlayer,
              victimIsPlayer: ev.victimIsPlayer,
            });
          },
        }
      );

      player.setBotManager(bots);
      player.setOnPlayerDeath((killerName, weaponShort) => {
        bots?.recordBotKillOnPlayer(killerName);
        pushKillFeed({
          killer: killerName,
          victim: 'YOU',
          weaponShort,
          headshot: false,
          killerIsPlayer: false,
          victimIsPlayer: true,
        });
      });

      if (!isSoftwareGl) {
        renderer.compile(scene, camera);
      }
    };

    const applyRuntimeSettings = () => {
      const s = settingsRef.current;
      const maxDpr = s.quality === 'low' ? 1 : Math.min(window.devicePixelRatio, 2);
      const baseDpr = isSoftwareGl ? 1 : maxDpr;
      renderer.setPixelRatio(Math.max(0.5, baseDpr * s.renderScale));
      renderer.shadowMap.enabled = !isSoftwareGl && s.quality !== 'low';
      audio.setMuted(s.muted);
      if (player) {
        player.setSettings(s.fov, s.sensitivity);
      }
      if (bots) {
        bots.setDifficulty(s.botDifficulty);
      }
    };

    buildWorld();
    applyRuntimeSettings();
    rebuildSceneRef.current = buildWorld;
    applySettingsRef.current = applyRuntimeSettings;

    let pointerLockBlocked = false;

    const requestLock = () => {
      audio.unlock();
      if (isTouchDevice && settingsRef.current.mobileControls !== 'off') return;
      if (settingsRef.current.mobileControls === 'on') return;
      if (document.pointerLockElement !== renderer.domElement) {
        try {
          const res = renderer.domElement.requestPointerLock?.() as unknown as
            | Promise<void>
            | undefined;
          if (res && typeof res.catch === 'function') {
            res.catch((err: unknown) => {
              const name = (err as { name?: string } | null)?.name;
              if (name === 'SecurityError') {
                pointerLockBlocked = true;
              }
            });
          }
        } catch {
          // Ignore synchronous pointer lock errors
        }
      }
    };

    engineRef.current = {
      requestPointerLock: requestLock,
      unlockAudio: () => audio.unlock(),
      playUiClick: () => {
        audio.unlock();
        audio.playUiClick();
      },
      restartMatch: () => {
        resetMatch();
        phaseCallbackRef.current('playing');
        requestLock();
      },
      setTouchMove: (x, y) => player?.setTouchMove(x, y),
      addTouchLook: (dx, dy) => player?.addTouchLook(dx, dy),
      setTouchFire: (down) => {
        if (down) audio.unlock();
        player?.setTouchFire(down);
      },
      setTouchAds: (down) => player?.setTouchAds(down),
      triggerJump: () => {
        audio.unlock();
        player?.triggerJump();
      },
      triggerReload: () => {
        audio.unlock();
        player?.startReload();
      },
      switchWeapon: (id) => {
        audio.unlock();
        player?.switchWeapon(id);
      },
      cycleWeapon: (dir) => {
        audio.unlock();
        player?.cycleWeapon(dir);
      },
    };

    // --- Event Listeners ---
    const onResize = () => {
      if (!container) return;
      const w = Math.max(1, container.clientWidth);
      const h = Math.max(1, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };

    const onKeyDown = (e: KeyboardEvent) => {
      audio.unlock();
      if (e.code === 'Escape') {
        scoreboardOpen = false;
        if (phaseRef.current === 'playing') {
          safeExitPointerLock();
          player?.clearInputs();
          phaseCallbackRef.current('paused');
        } else if (phaseRef.current === 'paused') {
          phaseCallbackRef.current('playing');
          requestLock();
        }
        return;
      }
      if (e.code === 'Tab' && phaseRef.current === 'playing') {
        e.preventDefault();
        scoreboardOpen = true;
        return;
      }
      if (phaseRef.current === 'playing') {
        player?.handleKeyDown(e.code);
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Tab') {
        scoreboardOpen = false;
      }
      player?.handleKeyUp(e.code);
    };

    const onWindowBlur = () => {
      scoreboardOpen = false;
      player?.clearInputs();
    };

    let dragLookActive = false;

    const onMouseMove = (e: MouseEvent) => {
      if (phaseRef.current !== 'playing') return;
      if (
        document.pointerLockElement === renderer.domElement ||
        (pointerLockBlocked && dragLookActive)
      ) {
        player?.handleMouseMove(e.movementX, e.movementY);
      }
    };

    const onMouseDown = (e: MouseEvent) => {
      audio.unlock();
      if (phaseRef.current !== 'playing') return;
      if (e.target !== renderer.domElement) return;
      if (
        !pointerLockBlocked &&
        settingsRef.current.mobileControls !== 'on' &&
        !isTouchDevice &&
        document.pointerLockElement !== renderer.domElement
      ) {
        requestLock();
        return;
      }
      if (pointerLockBlocked) dragLookActive = true;
      player?.setMouseButton(e.button, true);
    };

    const onMouseUp = (e: MouseEvent) => {
      dragLookActive = false;
      player?.setMouseButton(e.button, false);
    };

    const onWheel = (e: WheelEvent) => {
      if (phaseRef.current !== 'playing') return;
      if (Math.abs(e.deltaY) > 2) {
        player?.cycleWeapon(e.deltaY > 0 ? 1 : -1);
      }
    };

    const onContextMenu = (e: MouseEvent) => {
      if (phaseRef.current === 'playing') {
        e.preventDefault();
      }
    };

    const onPointerLockChange = () => {
      const locked = document.pointerLockElement === renderer.domElement;
      if (!locked && phaseRef.current === 'playing') {
        player?.clearInputs();
      }
    };

    const onPointerLockError = () => {
      // Prevent unhandled pointerlockerror events in restricted iframes
    };

    const onContextLost = (e: Event) => {
      e.preventDefault();
    };

    window.addEventListener('resize', onResize);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onWindowBlur);
    document.addEventListener('mousemove', onMouseMove);
    renderer.domElement.addEventListener('mousedown', onMouseDown);
    window.addEventListener('mouseup', onMouseUp);
    window.addEventListener('wheel', onWheel, { passive: true });
    renderer.domElement.addEventListener('contextmenu', onContextMenu);
    document.addEventListener('pointerlockchange', onPointerLockChange);
    document.addEventListener('pointerlockerror', onPointerLockError);
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);

    // --- Simulation & Render Loop ---
    const clock = new THREE.Clock();
    let rafId = 0;
    let timeoutId = 0;
    let disposed = false;
    let fpsFrames = 0;
    let fpsAccum = 0;
    let currentFps = 60;
    let hudTimer = 0;

    function afterDraw(cb: () => void) {
      try {
        const gl = renderer.getContext() as WebGL2RenderingContext | null;
        if (!gl || typeof gl.fenceSync !== 'function' || gl.isContextLost?.()) {
          rafId = requestAnimationFrame(cb);
          return;
        }
        const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
        let polls = 0;
        const poll = () => {
          if (disposed) {
            if (sync) gl.deleteSync(sync);
            return;
          }
          polls++;
          const state = sync
            ? gl.getSyncParameter(sync, gl.SYNC_STATUS)
            : gl.SIGNALED;
          if (state === gl.UNSIGNALED && polls < 24) {
            timeoutId = window.setTimeout(poll, 5);
          } else {
            if (sync) gl.deleteSync(sync);
            timeoutId = window.setTimeout(cb, 45);
          }
        };
        timeoutId = window.setTimeout(poll, 5);
      } catch {
        rafId = requestAnimationFrame(cb);
      }
    }

    const tick = () => {
      if (disposed) return;

      try {
        const rawDt = clock.getDelta();
        const dt = Math.min(rawDt, 0.05);
        const elapsed = clock.elapsedTime;

        fpsFrames++;
        fpsAccum += rawDt;
        if (fpsAccum >= 0.5) {
          currentFps = Math.max(1, Math.round(fpsFrames / fpsAccum));
          fpsFrames = 0;
          fpsAccum = 0;
        }

        arena?.update(
          dt,
          elapsed,
          player ? player.position : camera.position,
          () => audio.playDoorSlide()
        );

        const currentPhase = phaseRef.current;
        if (
          (prevLoopPhase === 'title' || prevLoopPhase === 'results') &&
          currentPhase === 'playing'
        ) {
          resetMatch();
        }
        prevLoopPhase = currentPhase;

        if (currentPhase === 'title') {
          if (weapon) weapon.root.visible = false;
          bots?.update(dt, camera.position, false);
          const orbitAngle = elapsed * 0.085;
          const radius = 102.0;
          camera.position.set(
            48 + Math.cos(orbitAngle) * radius,
            34.0 + Math.sin(elapsed * 0.24) * 2.2,
            Math.sin(orbitAngle) * radius
          );
          camera.lookAt(50, 4.0, 0);
        } else if (currentPhase === 'results') {
          if (weapon) weapon.root.visible = false;
        } else {
          if (weapon) weapon.root.visible = Boolean(player?.isAlive());
          const allowInput = currentPhase === 'playing';
          if (allowInput && !matchEnded) {
            matchTimeRemaining = Math.max(0, matchTimeRemaining - dt);
            if (killFeed.length > 0) {
              killFeed = killFeed
                .map((k) => ({ ...k, ttl: k.ttl - dt }))
                .filter((k) => k.ttl > 0);
            }
            player?.update(dt, elapsed, true);
            bots?.update(
              dt,
              player ? player.position : camera.position,
              Boolean(player?.isAlive())
            );

            const board = buildScoreboard();
            const topBotKills = board
              .filter((r) => !r.isPlayer)
              .reduce((m, r) => Math.max(m, r.kills), 0);

            if (
              matchTimeRemaining <= 0 ||
              playerKills >= MATCH_KILL_LIMIT ||
              topBotKills >= MATCH_KILL_LIMIT
            ) {
              finishMatch();
            }
          } else {
            player?.update(dt, elapsed, false);
          }

          hudTimer += dt;
          if (hudTimer >= 0.05 && player) {
            hudTimer = 0;
            const pState = player.getHudState();
            const board = buildScoreboard();
            const topBotKills = board
              .filter((r) => !r.isPlayer)
              .reduce((m, r) => Math.max(m, r.kills), 0);
            hudCallbackRef.current({
              ...pState,
              fps: currentFps,
              pointerLocked:
                document.pointerLockElement === renderer.domElement ||
                pointerLockBlocked,
              isTouchDevice,
              playerKills,
              topBotKills,
              matchTimeRemaining,
              matchKillLimit: MATCH_KILL_LIMIT,
              killFeed,
              scoreboard: board,
              scoreboardOpen,
              botDifficulty: settingsRef.current.botDifficulty,
            });
          }
        }

        renderer.render(scene, camera);
      } catch (err) {
        console.error('[GameCanvas] Frame error:', err);
      } finally {
        if (!disposed) {
          if (isSoftwareGl) {
            afterDraw(tick);
          } else {
            rafId = requestAnimationFrame(tick);
          }
        }
      }
    };

    rafId = requestAnimationFrame(tick);

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      clearTimeout(timeoutId);

      window.removeEventListener('resize', onResize);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onWindowBlur);
      document.removeEventListener('mousemove', onMouseMove);
      renderer.domElement.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('mouseup', onMouseUp);
      window.removeEventListener('wheel', onWheel);
      renderer.domElement.removeEventListener('contextmenu', onContextMenu);
      document.removeEventListener('pointerlockchange', onPointerLockChange);
      document.removeEventListener('pointerlockerror', onPointerLockError);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);

      safeExitPointerLock();

      engineRef.current = null;
      bots?.dispose();
      player?.dispose();
      weapon?.dispose();
      arena?.dispose();
      mats?.dispose();
      assetPipeline.dispose();
      envTex.dispose();
      audio.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [engineRef]);

  // Apply runtime settings & rebuild world when quality tier or bot count changes
  useEffect(() => {
    if (
      prevQualityRef.current !== settings.quality ||
      prevBotCountRef.current !== settings.botCount
    ) {
      prevQualityRef.current = settings.quality;
      prevBotCountRef.current = settings.botCount;
      rebuildSceneRef.current?.();
    }
    applySettingsRef.current?.();
  }, [settings]);

  return (
    <div
      ref={mountRef}
      className="absolute inset-0 w-full h-full overflow-hidden bg-[#101418]"
    />
  );
}

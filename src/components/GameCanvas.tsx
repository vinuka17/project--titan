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
import { getWeaponAttachments, getWeaponSkin } from '../game/LoadoutStore';
import { MATCH_DURATION_SEC, MATCH_KILL_LIMIT } from '../game/CombatRules';
import { PlayerController } from '../game/PlayerController';
import {
  buildCustomSoldierRig,
  type SoldierRigInstance,
} from '../game/SoldierBuilder';
import { RemotePlayerManager } from '../game/RemotePlayerManager';
import { WeaponViewmodel } from '../game/WeaponViewmodel';
import { sharedMultiplayerClient } from '../network/MultiplayerClient';
import { detectMobileTouchPrimary } from '../utils/deviceDetection';
import type {
  GamePhase,
  GraphicsSettings,
  HudSnapshot,
  KillFeedEntry,
  LobbySection,
  MatchResultSnapshot,
  MultiplayerRoomState,
  PlayerLoadout,
  RemotePlayerSnapshot,
  SafeZoneState,
  ScoreboardRow,
  SpawnPoint,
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
  throwGrenade: () => void;
  useMedkit: () => void;
  triggerMelee: () => void;
  toggleCrouch: () => void;
  interactLoot: () => void;
  switchWeapon: (id: WeaponId) => void;
  cycleWeapon: (dir: 1 | -1) => void;
  toggleScoreboard: () => void;
  onNetworkSnapshot: (
    players: RemotePlayerSnapshot[],
    safeZone: SafeZoneState | null,
    onlineCount: number
  ) => void;
  onNetworkRemoteFire: (ev: {
    playerId: string;
    weaponId: WeaponId;
    startX: number;
    startY: number;
    startZ: number;
    endX: number;
    endY: number;
    endZ: number;
  }) => void;
  onNetworkDamaged: (ev: {
    damage: number;
    health: number;
    armor: number;
    attackerX: number;
    attackerZ: number;
    attackerName: string;
    weaponId: WeaponId;
    killed: boolean;
  }) => void;
  onNetworkHitConfirm: (ev: {
    targetId: string;
    damage: number;
    headshot: boolean;
    killed: boolean;
    x: number;
    y: number;
    z: number;
  }) => void;
  onNetworkKillFeed: (ev: {
    killerId: string;
    killerName: string;
    killerTeam: 'alpha' | 'bravo';
    victimId: string;
    victimName: string;
    weaponShort: string;
    headshot: boolean;
  }) => void;
  onNetworkRespawn: (spawn: SpawnPoint) => void;
  onNetworkMatchEnded: (ev: {
    winnerName: string;
    winnerId: string | null;
    reason: string;
    standings: Array<{
      id: string;
      callsign: string;
      team: 'alpha' | 'bravo';
      kills: number;
      deaths: number;
      alive: boolean;
    }>;
  }) => void;
}

interface GameCanvasProps {
  phase: GamePhase;
  settings: GraphicsSettings;
  loadout: PlayerLoadout;
  lobbySection: LobbySection;
  lobbyOrbitYaw: number;
  onlineRoom: MultiplayerRoomState | null;
  onlineSpawn: SpawnPoint | null;
  onlineCount: number;
  onHudUpdate: (snapshot: HudSnapshot) => void;
  onPhaseChange: (phase: GamePhase) => void;
  onMatchEnd: (result: MatchResultSnapshot) => void;
  engineRef: React.MutableRefObject<GameEngineHandle | null>;
}

const _camGoalPos = new THREE.Vector3();
const _camGoalLook = new THREE.Vector3();
const _camCurLook = new THREE.Vector3(18, 4.6, 28);

const BR_OFFLINE_PHASES = [
  { holdSec: 16, shrinkSec: 18, targetRadius: 96, damagePerSec: 4 },
  { holdSec: 12, shrinkSec: 16, targetRadius: 58, damagePerSec: 8 },
  { holdSec: 10, shrinkSec: 14, targetRadius: 28, damagePerSec: 13 },
  { holdSec: 8, shrinkSec: 12, targetRadius: 10, damagePerSec: 20 },
];

export function GameCanvas({
  phase,
  settings,
  loadout,
  lobbySection,
  lobbyOrbitYaw,
  onlineRoom,
  onlineSpawn,
  onlineCount,
  onHudUpdate,
  onPhaseChange,
  onMatchEnd,
  engineRef,
}: GameCanvasProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const phaseRef = useRef<GamePhase>(phase);
  const settingsRef = useRef<GraphicsSettings>(settings);
  const loadoutRef = useRef<PlayerLoadout>(loadout);
  const lobbySectionRef = useRef<LobbySection>(lobbySection);
  const lobbyOrbitYawRef = useRef<number>(lobbyOrbitYaw);
  const onlineRoomRef = useRef<MultiplayerRoomState | null>(onlineRoom);
  const onlineSpawnRef = useRef<SpawnPoint | null>(onlineSpawn);
  const onlineCountRef = useRef<number>(onlineCount);
  const hudCallbackRef = useRef(onHudUpdate);
  const phaseCallbackRef = useRef(onPhaseChange);
  const matchCallbackRef = useRef(onMatchEnd);

  phaseRef.current = phase;
  settingsRef.current = settings;
  loadoutRef.current = loadout;
  lobbySectionRef.current = lobbySection;
  lobbyOrbitYawRef.current = lobbyOrbitYaw;
  onlineRoomRef.current = onlineRoom;
  onlineSpawnRef.current = onlineSpawn;
  onlineCountRef.current = onlineCount;
  hudCallbackRef.current = onHudUpdate;
  phaseCallbackRef.current = onPhaseChange;
  matchCallbackRef.current = onMatchEnd;

  const rebuildSceneRef = useRef<(() => void) | null>(null);
  const applySettingsRef = useRef<(() => void) | null>(null);
  const applyLoadoutRef = useRef<(() => void) | null>(null);
  const prevQualityRef = useRef(settings.quality);
  const prevBotCountRef = useRef(settings.botCount);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareWebGL();
    let isTouchDevice = detectMobileTouchPrimary();
    let lastTouchEventAt = 0;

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
    let remotePlayers: RemotePlayerManager | null = null;
    let lobbySoldier: SoldierRigInstance | null = null;

    let playerKills = 0;
    let matchTimeRemaining = MATCH_DURATION_SEC;
    let matchCountdown = 3.0;
    let lastCountdownCeil = 4;
    let matchStartBannerTimer = 0;
    let killFeed: KillFeedEntry[] = [];
    let nextKillFeedId = 1;
    let scoreboardOpen = false;
    let matchEnded = false;
    let prevLoopPhase: GamePhase = phaseRef.current;
    let lobbyCameraInitialized = false;
    let netSyncTimer = 0;
    let activeSafeZone: SafeZoneState | null = null;
    let brPhaseIndex = 0;
    let brStartRadius = 145;

    const isOnlinePvP = () =>
      Boolean(
        onlineRoomRef.current &&
          onlineRoomRef.current.status === 'playing' &&
          onlineRoomRef.current.players.length >= 2
      );

    const pushKillFeed = (entry: Omit<KillFeedEntry, 'id' | 'ttl'>) => {
      killFeed = [
        { ...entry, id: nextKillFeedId++, ttl: 5.5 },
        ...killFeed,
      ].slice(0, 5);
    };

    const buildScoreboard = (): ScoreboardRow[] => {
      const room = onlineRoomRef.current;
      const mode = settingsRef.current.gameMode;
      const isTdm = mode === 'team_deathmatch';
      const myTeam = room?.players.find((p) => p.id === room.myId)?.team ?? 'alpha';
      const rows: ScoreboardRow[] = [
        {
          id: room?.myId ?? 'player',
          name: 'YOU',
          team: isTdm ? myTeam : undefined,
          isPlayer: true,
          kills: playerKills,
          deaths: player?.deaths ?? 0,
          headshots: player?.headshots ?? 0,
          alive: player?.isAlive() ?? true,
        },
        ...(isOnlinePvP() && remotePlayers
          ? remotePlayers.getScoreboardRows()
          : bots
            ? bots.getScoreboardRows()
            : []),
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

    const finishMatch = (override?: {
      winner?: MatchResultSnapshot['winner'];
      winnerName?: string;
      scoreboard?: ScoreboardRow[];
    }) => {
      if (matchEnded || !player) return;
      matchEnded = true;
      scoreboardOpen = false;
      safeExitPointerLock();
      player.clearInputs();

      const mode = settingsRef.current.gameMode;
      const scoreboard = override?.scoreboard ?? buildScoreboard();
      const topOpponent = scoreboard.find((r) => !r.isPlayer && (mode !== 'team_deathmatch' || r.team !== 'alpha'));
      const topBotKills = topOpponent ? topOpponent.kills : 0;
      const teamScores =
        !isOnlinePvP() && bots
          ? bots.getTeamScores(playerKills)
          : {
              alpha: scoreboard
                .filter((r) => r.team === 'alpha')
                .reduce((sum, r) => sum + r.kills, 0),
              bravo: scoreboard
                .filter((r) => r.team === 'bravo')
                .reduce((sum, r) => sum + r.kills, 0),
            };

      let winner: MatchResultSnapshot['winner'];
      let winnerName: string;

      if (override?.winner) {
        winner = override.winner;
        winnerName = override.winnerName ?? (winner === 'PLAYER' ? 'YOU' : 'RIVAL');
      } else if (mode === 'team_deathmatch') {
        winner =
          teamScores.alpha > teamScores.bravo
            ? 'PLAYER'
            : teamScores.bravo > teamScores.alpha
              ? 'BOT'
              : 'DRAW';
        winnerName =
          winner === 'PLAYER'
            ? 'ALPHA SQUAD'
            : winner === 'BOT'
              ? 'BRAVO SQUAD'
              : 'TIE SQUAD';
      } else if (mode === 'battle_royale') {
        winner = player.isPlayerEliminated() ? 'BOT' : 'PLAYER';
        winnerName = winner === 'PLAYER' ? 'YOU' : 'SURVIVAL BOT';
      } else {
        winner =
          playerKills > topBotKills
            ? 'PLAYER'
            : topBotKills > playerKills
              ? 'BOT'
              : 'DRAW';
        winnerName =
          winner === 'PLAYER'
            ? 'YOU'
            : winner === 'BOT'
              ? topOpponent?.name ?? 'BOT'
              : 'TIE MATCH';
      }

      const accuracy =
        player.shotsFired > 0
          ? Math.min(100, Math.round((player.shotsHit / player.shotsFired) * 100))
          : 0;
      const xpEarned = Math.round(
        60 +
          playerKills * 35 +
          player.headshots * 15 +
          (winner === 'PLAYER' ? 120 : 30) +
          Math.min(120, Math.round(player.damageDealt * 0.12))
      );
      const creditsEarned = Math.round(
        25 +
          playerKills * 12 +
          player.headshots * 6 +
          (winner === 'PLAYER' ? 60 : 15)
      );

      matchCallbackRef.current({
        mode,
        winner,
        winnerName,
        playerKills,
        playerDeaths: player.deaths,
        playerHeadshots: player.headshots,
        alphaScore: teamScores.alpha,
        bravoScore: teamScores.bravo,
        damageDealt: Math.round(player.damageDealt),
        shotsFired: player.shotsFired,
        shotsHit: player.shotsHit,
        accuracy,
        durationSec: Math.max(1, Math.round(MATCH_DURATION_SEC - matchTimeRemaining)),
        difficulty: settingsRef.current.botDifficulty,
        xpEarned,
        creditsEarned,
        bestKillStreak: player.getBestKillStreak(),
        scoreboard,
      });
      phaseCallbackRef.current('results');
    };

    const resetMatch = () => {
      playerKills = 0;
      matchTimeRemaining = MATCH_DURATION_SEC;
      matchCountdown = 3.0;
      lastCountdownCeil = 4;
      matchStartBannerTimer = 0;
      killFeed = [];
      scoreboardOpen = false;
      matchEnded = false;
      hudTimer = 0.05;
      netSyncTimer = 0;
      const online = isOnlinePvP();
      const mode = settingsRef.current.gameMode;
      const isBr = mode === 'battle_royale';

      if (arena && player) {
        const startSpawn =
          (online && onlineSpawnRef.current) ||
          arena.spawnPoints[0] || {
            x: 0,
            y: 0,
            z: 74,
            yaw: 0,
            label: 'ALPHA CHECKPOINT',
          };
        player.setLoadout(loadoutRef.current);
        player.setAllowRespawn(!isBr && !online);
        player.resetForMatch(startSpawn);

        if (online && remotePlayers && onlineRoomRef.current) {
          const room = onlineRoomRef.current;
          const myTeam =
            room.players.find((p) => p.id === room.myId)?.team ?? 'alpha';
          remotePlayers.configureContext(room.myId, myTeam, mode);
        }

        if (bots) {
          bots.setGameMode(mode);
          bots.setAllowRespawn(!isBr);
          bots.setEnabled(!online);
          if (!online) {
            bots.resetForMatch(player.position);
          }
        }

        if (isBr) {
          brPhaseIndex = 0;
          brStartRadius = 145;
          activeSafeZone =
            onlineRoomRef.current?.safeZone ?? {
              centerX: 16,
              centerZ: 0,
              radius: 145,
              nextRadius: BR_OFFLINE_PHASES[0].targetRadius,
              phase: 1,
              phaseTimer: BR_OFFLINE_PHASES[0].holdSec,
              shrinking: false,
              damagePerSec: BR_OFFLINE_PHASES[0].damagePerSec,
            };
          arena.setSafeZone(
            activeSafeZone.centerX,
            activeSafeZone.centerZ,
            activeSafeZone.radius,
            true
          );
        } else {
          activeSafeZone = null;
          arena.setSafeZone(0, 0, 200, false);
        }
      }
    };

    const syncLobbyCustomization = () => {
      const lo = loadoutRef.current;
      player?.setLoadout(lo);
      if (lobbySoldier) {
        const pw = lo.primaryWeapon;
        lobbySoldier.setLoadout(
          lo.outfit,
          pw,
          getWeaponSkin(lo, pw),
          getWeaponAttachments(lo, pw)
        );
      }
    };

    const buildWorld = () => {
      const savedPos = player ? player.position.clone() : null;
      const savedYaw = player ? player.yaw : 0;
      const savedPitch = player ? player.pitch : -0.02;

      if (remotePlayers) {
        remotePlayers.dispose();
        remotePlayers = null;
      }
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
      if (lobbySoldier) {
        scene.remove(lobbySoldier.root);
        lobbySoldier.dispose();
        lobbySoldier = null;
      }
      if (arena) arena.dispose();
      if (mats) mats.dispose();

      const s = settingsRef.current;
      const q = s.quality;
      mats = new PBRMaterialLibrary(renderer, q, isSoftwareGl);
      arena = buildArena(scene, mats, assetPipeline, q, isSoftwareGl);
      weapon = new WeaponViewmodel(mats);
      camera.add(weapon.root);

      // Dedicated Lobby Hero Character staged on the Helipad Ops Rooftop (18, 3.6, 28)
      lobbySoldier = buildCustomSoldierRig(!isSoftwareGl && q !== 'low');
      lobbySoldier.root.position.set(18, 3.6, 28);
      lobbySoldier.root.rotation.y = -0.35;
      scene.add(lobbySoldier.root);

      player = new PlayerController(scene, camera, arena, weapon, audio);
      player.setSpawnPoint(0, 0, 79);
      if (savedPos) {
        player.position.copy(savedPos);
        player.yaw = savedYaw;
        player.pitch = savedPitch;
      } else {
        player.position.set(0, 0, 79);
        player.yaw = 0;
        player.pitch = -0.02;
      }
      player.setSettings(s.fov, s.sensitivity);
      syncLobbyCustomization();

      remotePlayers = new RemotePlayerManager(scene, arena);

      player.setMultiplayerCallbacks({
        onRemotePlayerHit: (targetId, hitZone, weaponId, hitPoint) => {
          sharedMultiplayerClient.sendPlayerHit(
            targetId,
            hitZone,
            weaponId,
            hitPoint.x,
            hitPoint.y,
            hitPoint.z
          );
        },
        onLocalWeaponFire: (weaponId, start, end) => {
          if (isOnlinePvP()) {
            sharedMultiplayerClient.sendWeaponFire(
              weaponId,
              start.x,
              start.y,
              start.z,
              end.x,
              end.y,
              end.z
            );
          }
        },
        onRemoteSplash: (center, radius, damage, weaponId) => {
          if (isOnlinePvP()) {
            sharedMultiplayerClient.sendSplash(
              center.x,
              center.y,
              center.z,
              radius,
              damage,
              weaponId
            );
          }
        },
      });

      bots = new BotManager(
        scene,
        arena,
        mats,
        assetPipeline,
        audio,
        s.botDifficulty,
        s.botCount,
        {
          gameMode: s.gameMode,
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
        bots.setGameMode(s.gameMode);
      }
    };

    buildWorld();
    applyRuntimeSettings();
    rebuildSceneRef.current = buildWorld;
    applySettingsRef.current = applyRuntimeSettings;
    applyLoadoutRef.current = syncLobbyCustomization;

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
      throwGrenade: () => {
        audio.unlock();
        player?.throwGrenade();
      },
      useMedkit: () => {
        audio.unlock();
        player?.useMedkit();
      },
      triggerMelee: () => {
        audio.unlock();
        player?.triggerMelee();
      },
      toggleCrouch: () => {
        audio.unlock();
        player?.toggleCrouch();
      },
      interactLoot: () => {
        audio.unlock();
        player?.interactLoot();
      },
      switchWeapon: (id) => {
        audio.unlock();
        player?.switchWeapon(id);
      },
      cycleWeapon: (dir) => {
        audio.unlock();
        player?.cycleWeapon(dir);
      },
      toggleScoreboard: () => {
        scoreboardOpen = !scoreboardOpen;
      },
      onNetworkSnapshot: (players, safeZone) => {
        remotePlayers?.syncSnapshots(players);
        if (safeZone) {
          activeSafeZone = safeZone;
          arena?.setSafeZone(safeZone.centerX, safeZone.centerZ, safeZone.radius, true);
        }
      },
      onNetworkRemoteFire: (ev) => {
        remotePlayers?.spawnRemoteTracer(
          ev.weaponId,
          ev.startX,
          ev.startY,
          ev.startZ,
          ev.endX,
          ev.endY,
          ev.endZ
        );
      },
      onNetworkDamaged: (ev) => {
        if (!player) return;
        if (ev.attackerName === 'SAFE ZONE') {
          player.applyZoneDamage(ev.damage);
        } else {
          player.takeDamage(
            ev.killed ? 999 : ev.damage,
            new THREE.Vector3(ev.attackerX, 0, ev.attackerZ),
            ev.attackerName,
            ev.weaponId
          );
        }
      },
      onNetworkHitConfirm: (ev) => {
        if (ev.killed) playerKills++;
        player?.notifyRemoteHitConfirmed(
          ev.damage,
          ev.headshot,
          ev.killed,
          new THREE.Vector3(ev.x, ev.y, ev.z)
        );
      },
      onNetworkKillFeed: (ev) => {
        const myId = onlineRoomRef.current?.myId;
        pushKillFeed({
          killer: ev.killerId === myId ? 'YOU' : ev.killerName,
          victim: ev.victimId === myId ? 'YOU' : ev.victimName,
          weaponShort: ev.weaponShort,
          headshot: ev.headshot,
          killerIsPlayer: ev.killerId === myId,
          victimIsPlayer: ev.victimId === myId,
        });
      },
      onNetworkRespawn: (spawn) => {
        player?.respawnAt(spawn);
      },
      onNetworkMatchEnded: (ev) => {
        const myId = onlineRoomRef.current?.myId;
        const board: ScoreboardRow[] = ev.standings
          .map((s) => ({
            id: s.id,
            name: s.id === myId ? 'YOU' : s.callsign,
            team: settingsRef.current.gameMode === 'team_deathmatch' ? s.team : undefined,
            isPlayer: s.id === myId,
            kills: s.kills,
            deaths: s.deaths,
            headshots: 0,
            alive: s.alive,
          }))
          .sort((a, b) => b.kills - a.kills || a.deaths - b.deaths);
        const myRow = ev.standings.find((s) => s.id === myId);
        let winner: MatchResultSnapshot['winner'] = 'BOT';
        if (settingsRef.current.gameMode === 'team_deathmatch') {
          const myTeam = myRow?.team ?? 'alpha';
          if (ev.winnerName.includes(myTeam.toUpperCase())) winner = 'PLAYER';
        } else if (ev.winnerId === myId) {
          winner = 'PLAYER';
        }
        finishMatch({
          winner,
          winnerName: ev.winnerId === myId ? 'YOU' : ev.winnerName,
          scoreboard: board,
        });
      },
    };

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
      if (
        !detectMobileTouchPrimary() &&
        performance.now() - lastTouchEventAt > 1200
      ) {
        isTouchDevice = false;
      }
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
      if (phaseRef.current === 'playing' && matchCountdown <= 0) {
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
      if (matchCountdown <= 0) {
        player?.setMouseButton(e.button, true);
      }
    };

    const onMouseUp = (e: MouseEvent) => {
      dragLookActive = false;
      player?.setMouseButton(e.button, false);
    };

    const onWheel = (e: WheelEvent) => {
      if (phaseRef.current !== 'playing' || matchCountdown > 0) return;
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
      // Ignore restricted iframe pointerlock errors
    };

    const onGlobalTouchStart = () => {
      lastTouchEventAt = performance.now();
      isTouchDevice = true;
      audio.unlock();
    };

    const onContextLost = (e: Event) => {
      e.preventDefault();
    };

    window.addEventListener('resize', onResize);
    window.addEventListener('touchstart', onGlobalTouchStart, { passive: true });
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
          if (Math.abs(camera.fov - settingsRef.current.fov) > 0.2) {
            camera.fov = settingsRef.current.fov;
            camera.updateProjectionMatrix();
          }

          const sec = lobbySectionRef.current;
          if (sec === 'weapons' && weapon) {
            if (lobbySoldier) lobbySoldier.root.visible = false;
            const lo = loadoutRef.current;
            const wid = lo.inspectedWeapon;
            weapon.root.visible = true;
            weapon.setShowcaseMode(
              true,
              wid,
              getWeaponSkin(lo, wid),
              getWeaponAttachments(lo, wid)
            );
            weapon.root.position.set(0.06, -0.02, -0.82);
            weapon.root.rotation.set(
              0.08,
              Math.PI * 0.45 + lobbyOrbitYawRef.current + Math.sin(elapsed * 0.6) * 0.14,
              0
            );
            weapon.root.scale.setScalar(wid === 'pistol' || wid === 'knife' ? 1.55 : 1.15);

            _camGoalPos.set(22 + Math.sin(elapsed * 0.12) * 3, 9.2, 34);
            _camGoalLook.set(95, 3.2, -12);
          } else {
            if (weapon) {
              weapon.root.visible = false;
              weapon.root.scale.setScalar(1);
              weapon.root.position.set(0, 0, 0);
              weapon.root.rotation.set(0, 0, 0);
            }
            if (lobbySoldier) {
              lobbySoldier.root.visible = true;
              lobbySoldier.root.rotation.y = -0.3 + lobbyOrbitYawRef.current;
              lobbySoldier.updateIdle(elapsed);
            }

            const sway = Math.sin(elapsed * 0.42) * 0.22;
            if (sec === 'character') {
              _camGoalPos.set(17.9 + sway * 0.4, 4.72, 30.85);
              _camGoalLook.set(18.0, 4.55, 28.0);
            } else {
              _camGoalPos.set(19.4 + sway, 4.88, 31.4);
              _camGoalLook.set(18.0, 4.55, 28.0);
            }
          }

          if (!lobbyCameraInitialized) {
            camera.position.copy(_camGoalPos);
            _camCurLook.copy(_camGoalLook);
            lobbyCameraInitialized = true;
          } else {
            camera.position.lerp(_camGoalPos, Math.min(1, dt * 4.5));
            _camCurLook.lerp(_camGoalLook, Math.min(1, dt * 4.5));
          }
          camera.lookAt(_camCurLook);
          bots?.update(dt, camera.position, false, true);
        } else if (currentPhase === 'results') {
          if (lobbySoldier) lobbySoldier.root.visible = false;
          if (weapon) weapon.root.visible = false;
        } else {
          lobbyCameraInitialized = false;
          if (lobbySoldier) lobbySoldier.root.visible = false;
          if (weapon) {
            weapon.setShowcaseMode(false);
            weapon.root.scale.setScalar(1);
            weapon.root.position.set(0, 0, 0);
            weapon.root.rotation.set(0, 0, 0);
            weapon.root.visible = Boolean(player?.isAlive());
          }

          const allowInput = currentPhase === 'playing';
          const online = isOnlinePvP();
          if (allowInput && !matchEnded) {
            if (matchCountdown > 0) {
              matchCountdown = Math.max(0, matchCountdown - dt);
              const ceilVal = Math.ceil(matchCountdown);
              if (ceilVal < lastCountdownCeil && ceilVal >= 1) {
                lastCountdownCeil = ceilVal;
                audio.playCountdownTick(false);
              }
              if (matchCountdown <= 0) {
                matchStartBannerTimer = 2.4;
                audio.playCountdownTick(true);
              }
              player?.update(dt, elapsed, false);
              if (!online) {
                bots?.update(
                  dt,
                  player ? player.position : camera.position,
                  Boolean(player?.isAlive()),
                  true
                );
              }
              remotePlayers?.update(dt);
            } else {
              if (matchStartBannerTimer > 0) {
                matchStartBannerTimer = Math.max(0, matchStartBannerTimer - dt);
              }
              matchTimeRemaining = Math.max(0, matchTimeRemaining - dt);
              if (killFeed.length > 0) {
                killFeed = killFeed
                  .map((k) => ({ ...k, ttl: k.ttl - dt }))
                  .filter((k) => k.ttl > 0);
              }
              player?.update(dt, elapsed, true);
              remotePlayers?.update(dt);
              if (!online) {
                bots?.update(
                  dt,
                  player ? player.position : camera.position,
                  Boolean(player?.isAlive()),
                  false
                );
              } else if (player) {
                netSyncTimer += dt;
                if (netSyncTimer >= 0.05) {
                  netSyncTimer = 0;
                  sharedMultiplayerClient.sendPlayerState({
                    x: player.position.x,
                    y: player.position.y,
                    z: player.position.z,
                    yaw: player.yaw,
                    pitch: player.pitch,
                    crouching: player.isCrouching(),
                    weaponId: player.getActiveWeaponId(),
                  });
                }
              }

              const mode = settingsRef.current.gameMode;
              if (mode === 'battle_royale' && !online && activeSafeZone && arena && player) {
                const sz = activeSafeZone;
                const phaseCfg =
                  BR_OFFLINE_PHASES[Math.min(brPhaseIndex, BR_OFFLINE_PHASES.length - 1)];
                sz.phaseTimer -= dt;
                if (!sz.shrinking) {
                  if (sz.phaseTimer <= 0) {
                    sz.shrinking = true;
                    sz.phaseTimer = phaseCfg.shrinkSec;
                    brStartRadius = sz.radius;
                  }
                } else {
                  const prog = Math.min(1, Math.max(0, 1 - sz.phaseTimer / phaseCfg.shrinkSec));
                  sz.radius =
                    brStartRadius + (phaseCfg.targetRadius - brStartRadius) * prog;
                  if (sz.phaseTimer <= 0) {
                    sz.radius = phaseCfg.targetRadius;
                    if (brPhaseIndex < BR_OFFLINE_PHASES.length - 1) {
                      brPhaseIndex++;
                      const nextCfg = BR_OFFLINE_PHASES[brPhaseIndex];
                      sz.phase = brPhaseIndex + 1;
                      sz.nextRadius = nextCfg.targetRadius;
                      sz.damagePerSec = nextCfg.damagePerSec;
                      sz.shrinking = false;
                      sz.phaseTimer = nextCfg.holdSec;
                    } else {
                      sz.shrinking = false;
                      sz.phaseTimer = 99;
                    }
                  }
                }
                arena.setSafeZone(sz.centerX, sz.centerZ, sz.radius, true);
                const distFromZone = Math.hypot(
                  player.position.x - sz.centerX,
                  player.position.z - sz.centerZ
                );
                if (distFromZone > sz.radius) {
                  player.applyZoneDamage(sz.damagePerSec * dt);
                }
                bots?.applySafeZoneDamage(
                  sz.centerX,
                  sz.centerZ,
                  sz.radius,
                  sz.damagePerSec,
                  dt
                );
              }

              if (mode === 'battle_royale' && !online && player && bots) {
                if (player.isPlayerEliminated()) {
                  finishMatch({ winner: 'BOT', winnerName: 'SURVIVAL BOT' });
                } else if (bots.getAliveBotCount() === 0) {
                  finishMatch({ winner: 'PLAYER', winnerName: 'YOU' });
                }
              } else if (!online) {
                const killLimit =
                  mode === 'team_deathmatch'
                    ? 25
                    : mode === 'duel_1v1'
                      ? 10
                      : MATCH_KILL_LIMIT;
                const board = buildScoreboard();
                const topBotKills = board
                  .filter((r) => !r.isPlayer && r.team !== 'alpha')
                  .reduce((m, r) => Math.max(m, r.kills), 0);
                const teamScores = bots
                  ? bots.getTeamScores(playerKills)
                  : { alpha: playerKills, bravo: topBotKills };

                const reachedLimit =
                  mode === 'team_deathmatch'
                    ? teamScores.alpha >= killLimit || teamScores.bravo >= killLimit
                    : playerKills >= killLimit || topBotKills >= killLimit;

                if (matchTimeRemaining <= 0 || reachedLimit) {
                  finishMatch();
                }
              }
            }
          } else {
            player?.update(dt, elapsed, false);
            remotePlayers?.update(dt);
          }

          hudTimer += dt;
          if (hudTimer >= 0.05 && player) {
            hudTimer = 0;
            const mode = settingsRef.current.gameMode;
            const killLimit =
              mode === 'team_deathmatch'
                ? 25
                : mode === 'duel_1v1'
                  ? 10
                  : MATCH_KILL_LIMIT;
            const pState = player.getHudState();
            const board = buildScoreboard();
            const topOpponent = board.find(
              (r) => !r.isPlayer && (mode !== 'team_deathmatch' || r.team !== 'alpha')
            );
            const topBotKills = topOpponent ? topOpponent.kills : 0;
            const teamScores =
              !online && bots
                ? bots.getTeamScores(playerKills)
                : {
                    alpha: board
                      .filter((r) => r.team === 'alpha')
                      .reduce((s, r) => s + r.kills, 0),
                    bravo: board
                      .filter((r) => r.team === 'bravo')
                      .reduce((s, r) => s + r.kills, 0),
                  };

            const outsideSafeZone =
              Boolean(activeSafeZone) &&
              Math.hypot(
                player.position.x - (activeSafeZone?.centerX ?? 0),
                player.position.z - (activeSafeZone?.centerZ ?? 0)
              ) > (activeSafeZone?.radius ?? 999);

            const survivorsRemaining =
              mode === 'battle_royale'
                ? (player.isAlive() ? 1 : 0) +
                  (online
                    ? (onlineRoomRef.current?.players.filter(
                        (p) => p.id !== onlineRoomRef.current?.myId && p.alive
                      ).length ?? remotePlayers?.getAliveEnemyCount() ?? 0)
                    : bots?.getAliveBotCount() ?? 0)
                : 0;

            hudCallbackRef.current({
              ...pState,
              fps: currentFps,
              pointerLocked:
                document.pointerLockElement === renderer.domElement ||
                pointerLockBlocked,
              isTouchDevice,
              playerKills,
              alphaScore: teamScores.alpha,
              bravoScore: teamScores.bravo,
              topBotKills,
              matchTimeRemaining,
              matchKillLimit: killLimit,
              matchCountdown,
              matchStartBannerTimer,
              gameMode: mode,
              killFeed,
              scoreboard: board,
              scoreboardOpen,
              botDifficulty: settingsRef.current.botDifficulty,
              radarBlips: online
                ? remotePlayers?.getRadarBlips() ?? []
                : bots
                  ? bots.getRadarBlips()
                  : [],
              safeZone: activeSafeZone ? { ...activeSafeZone } : null,
              outsideSafeZone,
              survivorsRemaining,
              multiplayerRoomCode: online ? onlineRoomRef.current?.code ?? null : null,
              multiplayerOnlineCount: onlineCountRef.current,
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
      window.removeEventListener('touchstart', onGlobalTouchStart);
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
      remotePlayers?.dispose();
      bots?.dispose();
      player?.dispose();
      weapon?.dispose();
      lobbySoldier?.dispose();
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

  useEffect(() => {
    applyLoadoutRef.current?.();
  }, [loadout]);

  return (
    <div
      ref={mountRef}
      className="absolute inset-0 w-full h-full overflow-hidden bg-[#101418]"
    />
  );
}

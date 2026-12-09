import { useCallback, useEffect, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import { GameCanvas, type GameEngineHandle } from './components/GameCanvas';
import { HUD } from './components/HUD';
import { MainLobby } from './components/MainLobby';
import { MatchResultsModal } from './components/MatchResultsModal';
import { MobileControls } from './components/MobileControls';
import { SettingsModal } from './components/SettingsModal';
import { MATCH_DURATION_SEC, MATCH_KILL_LIMIT } from './game/CombatRules';
import { getGameModeDef } from './game/GameModeConfig';
import {
  loadStoredLoadout,
  loadStoredProfile,
  loadStoredSettings,
  recordMatchIntoProfile,
  sanitizeLoadout,
  sanitizeProfile,
  saveStoredLoadout,
  saveStoredProfile,
  saveStoredSettings,
  unlockWeaponSkin,
} from './game/LoadoutStore';
import { WEAPON_ORDER, WEAPON_SPECS } from './game/WeaponDefinitions';
import { sharedMultiplayerClient } from './network/MultiplayerClient';
import {
  fetchLeaderboardTop20,
  loadCloudUserProfile,
  signInWithGoogle,
  signOutGoogle,
  subscribeAuthState,
  syncCloudUserProfile,
} from './services/cloudProfileService';
import { detectMobileTouchPrimary } from './utils/deviceDetection';
import type {
  AuthUserState,
  GamePhase,
  GraphicsSettings,
  HudSnapshot,
  LeaderboardEntry,
  LobbySection,
  MatchResultSnapshot,
  MultiplayerRoomState,
  PlayerLoadout,
  PlayerProfile,
  PublicRoomSummary,
  SpawnPoint,
  WeaponSkinId,
} from './types/game';

const INITIAL_HUD: HudSnapshot = {
  weaponId: 'ar',
  weaponName: WEAPON_SPECS.ar.name,
  fireMode: WEAPON_SPECS.ar.fireMode,
  slot: 1,
  ammo: WEAPON_SPECS.ar.magSize,
  magSize: WEAPON_SPECS.ar.magSize,
  reserveAmmo: WEAPON_SPECS.ar.maxReserve,
  reloading: false,
  reloadProgress: 0,
  adsFactor: 0,
  sprinting: false,
  crouching: false,
  grounded: true,
  speed: 0,
  stamina: 100,
  health: 100,
  maxHealth: 100,
  armor: 100,
  maxArmor: 100,
  shield: 100,
  backpackLevel: 1,
  medkits: 1,
  maxMedkits: 2,
  grenades: 1,
  maxGrenades: 2,
  lootPrompt: null,
  crosshairSpread: 8,
  fps: 60,
  pointerLocked: false,
  isTouchDevice: detectMobileTouchPrimary(),
  zoneName: 'ALPHA FOB',
  pickupNotice: null,
  slotAmmos: WEAPON_ORDER.map((id) => WEAPON_SPECS[id].magSize),
  isDead: false,
  isEliminated: false,
  respawnTimer: 0,
  spawnProtection: 2.5,
  damageFlash: 0,
  damageDirDeg: 0,
  hitMarker: 'none',
  playerKills: 0,
  playerDeaths: 0,
  killStreak: 0,
  killStreakLabel: null,
  damagePopups: [],
  alphaScore: 0,
  bravoScore: 0,
  topBotKills: 0,
  matchTimeRemaining: MATCH_DURATION_SEC,
  matchKillLimit: MATCH_KILL_LIMIT,
  matchCountdown: 3,
  matchStartBannerTimer: 0,
  gameMode: 'offline_practice',
  killFeed: [],
  scoreboard: [],
  scoreboardOpen: false,
  botDifficulty: 'normal',
  headingDeg: 0,
  airportBearingDeg: 61,
  airportDistance: 151,
  playerX: 0,
  playerZ: 79,
  radarBlips: [],
  safeZone: null,
  outsideSafeZone: false,
  survivorsRemaining: 0,
  multiplayerRoomCode: null,
  multiplayerOnlineCount: 1,
};

function mergeCloudAndLocalProfile(
  local: PlayerProfile,
  cloud: Partial<PlayerProfile>
): PlayerProfile {
  const sanitizedCloud = sanitizeProfile(cloud);
  const useCloudProgression =
    sanitizedCloud.matchesPlayed > local.matchesPlayed ||
    sanitizedCloud.level > local.level ||
    sanitizedCloud.totalKills > local.totalKills;

  const mergedSkins = Array.from(
    new Set<WeaponSkinId>([
      'standard',
      ...local.unlockedSkins,
      ...sanitizedCloud.unlockedSkins,
    ])
  );

  const mergedMatches = [...local.recentMatches, ...sanitizedCloud.recentMatches]
    .filter(
      (item, idx, arr) => arr.findIndex((other) => other.id === item.id) === idx
    )
    .sort((a, b) => b.timestamp - a.timestamp)
    .slice(0, 8);

  return sanitizeProfile({
    ...(useCloudProgression ? sanitizedCloud : local),
    callsign:
      sanitizedCloud.callsign && sanitizedCloud.callsign !== 'OPERATOR-01'
        ? sanitizedCloud.callsign
        : local.callsign,
    credits: Math.max(local.credits, sanitizedCloud.credits),
    bestKillStreak: Math.max(local.bestKillStreak, sanitizedCloud.bestKillStreak),
    unlockedSkins: mergedSkins,
    recentMatches: mergedMatches,
  });
}

export default function App() {
  const [phase, setPhase] = useState<GamePhase>('title');
  const [lobbySection, setLobbySection] = useState<LobbySection>('play');
  const [lobbyOrbitYaw, setLobbyOrbitYaw] = useState(0);
  const [lobbySettingsOpen, setLobbySettingsOpen] = useState(false);

  const [settings, setSettings] = useState<GraphicsSettings>(() =>
    loadStoredSettings()
  );
  const [loadout, setLoadout] = useState<PlayerLoadout>(() =>
    loadStoredLoadout()
  );
  const [profile, setProfile] = useState<PlayerProfile>(() =>
    loadStoredProfile()
  );
  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [matchResult, setMatchResult] = useState<MatchResultSnapshot | null>(
    null
  );

  const [authUser, setAuthUser] = useState<AuthUserState | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [skinFeedback, setSkinFeedback] = useState<string | null>(null);
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [leaderboardLoading, setLeaderboardLoading] = useState(false);

  const [mpConnected, setMpConnected] = useState(false);
  const [onlineCount, setOnlineCount] = useState(1);
  const [publicRooms, setPublicRooms] = useState<PublicRoomSummary[]>([]);
  const [onlineRoom, setOnlineRoom] = useState<MultiplayerRoomState | null>(null);
  const [onlineSpawn, setOnlineSpawn] = useState<SpawnPoint | null>(null);
  const [roomError, setRoomError] = useState<string | null>(null);
  const [joinCodeInput, setJoinCodeInput] = useState('');

  const engineRef = useRef<GameEngineHandle | null>(null);
  const firebaseUserRef = useRef<User | null>(null);
  const profileRef = useRef<PlayerProfile>(profile);
  const loadoutRef = useRef<PlayerLoadout>(loadout);

  useEffect(() => {
    profileRef.current = profile;
  }, [profile]);

  useEffect(() => {
    loadoutRef.current = loadout;
  }, [loadout]);

  const refreshLeaderboard = useCallback(async () => {
    setLeaderboardLoading(true);
    try {
      const rows = await fetchLeaderboardTop20();
      setLeaderboard(rows);
    } catch {
      // Non-blocking if offline or unauthenticated
    } finally {
      setLeaderboardLoading(false);
    }
  }, []);

  const syncCloudIfSignedIn = useCallback(
    async (nextProfile: PlayerProfile, nextLoadout: PlayerLoadout) => {
      const fbUser = firebaseUserRef.current;
      if (!fbUser || !fbUser.emailVerified) return;
      try {
        setAuthUser((prev) => (prev ? { ...prev, syncing: true } : prev));
        await syncCloudUserProfile(fbUser, nextProfile, nextLoadout);
        setAuthUser((prev) =>
          prev ? { ...prev, cloudSynced: true, syncing: false } : prev
        );
      } catch (err) {
        setAuthUser((prev) => (prev ? { ...prev, syncing: false } : prev));
        setAuthError(
          err instanceof Error ? err.message : 'Cloud sync failed.'
        );
      }
    },
    []
  );

  // Subscribe to Firebase Google (Gmail) Auth state
  useEffect(() => {
    const unsub = subscribeAuthState(async (user) => {
      firebaseUserRef.current = user;
      if (!user) {
        setAuthUser(null);
        return;
      }

      setAuthError(null);
      setAuthUser({
        uid: user.uid,
        email: user.email ?? '',
        displayName: user.displayName ?? 'OPERATOR',
        photoURL: user.photoURL ?? '',
        cloudSynced: false,
        syncing: true,
      });

      try {
        const cloud = await loadCloudUserProfile(user.uid);
        let nextProfile = profileRef.current;
        let nextLoadout = loadoutRef.current;

        if (cloud) {
          nextProfile = mergeCloudAndLocalProfile(nextProfile, cloud.profile);
          if (cloud.loadout) {
            nextLoadout = sanitizeLoadout({
              ...nextLoadout,
              ...cloud.loadout,
            });
          }
        } else if (
          nextProfile.callsign === 'OPERATOR-01' &&
          user.displayName
        ) {
          const derived = user.displayName
            .toUpperCase()
            .replace(/[^A-Z0-9_-]/g, '')
            .slice(0, 14);
          if (derived.length >= 2) {
            nextProfile = sanitizeProfile({
              ...nextProfile,
              callsign: derived,
            });
          }
        }

        saveStoredProfile(nextProfile);
        saveStoredLoadout(nextLoadout);
        setProfile(nextProfile);
        setLoadout(nextLoadout);

        if (user.emailVerified) {
          await syncCloudUserProfile(user, nextProfile, nextLoadout);
        }
        setAuthUser((prev) =>
          prev ? { ...prev, cloudSynced: true, syncing: false } : prev
        );
        void refreshLeaderboard();
      } catch (err) {
        setAuthUser((prev) => (prev ? { ...prev, syncing: false } : prev));
        setAuthError(
          err instanceof Error ? err.message : 'Could not load cloud profile.'
        );
      }
    });

    return () => unsub();
  }, [refreshLeaderboard]);

  // Auto-load leaderboard when entering Profile tab
  useEffect(() => {
    if (lobbySection === 'profile') {
      void refreshLeaderboard();
    }
  }, [lobbySection, refreshLeaderboard]);

  // Wire single owner for WebSocket Multiplayer Client
  useEffect(() => {
    sharedMultiplayerClient.setHandlers({
      onConnectionChange: (connected) => {
        setMpConnected(connected);
        if (!connected) {
          setRoomError(null);
        }
      },
      onWelcome: (_id, count, rooms) => {
        setOnlineCount(count);
        setPublicRooms(rooms);
      },
      onRoomList: (rooms, count) => {
        setPublicRooms(rooms);
        if (typeof count === 'number') setOnlineCount(count);
      },
      onRoomState: (room) => {
        setOnlineRoom(room);
        setRoomError(null);
      },
      onRoomError: (message) => {
        setRoomError(message);
      },
      onRoomLeft: (rooms) => {
        setOnlineRoom(null);
        setOnlineSpawn(null);
        setPublicRooms(rooms);
      },
      onRoomStarted: (room, spawn) => {
        setRoomError(null);
        setOnlineRoom(room);
        setOnlineSpawn(spawn);
        setSettings((prev) => {
          const next = { ...prev, gameMode: room.mode };
          saveStoredSettings(next);
          return next;
        });
        setLobbySettingsOpen(false);
        setMatchResult(null);
        setPhase('playing');
        engineRef.current?.requestPointerLock();
      },
      onMatchSnapshot: (players, safeZone, count) => {
        setOnlineCount(count);
        engineRef.current?.onNetworkSnapshot(players, safeZone, count);
      },
      onRemoteFire: (ev) => {
        engineRef.current?.onNetworkRemoteFire(ev);
      },
      onDamaged: (ev) => {
        engineRef.current?.onNetworkDamaged(ev);
      },
      onHitConfirm: (ev) => {
        engineRef.current?.onNetworkHitConfirm(ev);
      },
      onKillFeed: (ev) => {
        engineRef.current?.onNetworkKillFeed(ev);
      },
      onRespawn: (spawn) => {
        engineRef.current?.onNetworkRespawn(spawn);
      },
      onMatchEnded: (ev) => {
        engineRef.current?.onNetworkMatchEnded(ev);
      },
    });
    sharedMultiplayerClient.connect();

    return () => {
      sharedMultiplayerClient.dispose();
    };
  }, []);

  const handleSignInGoogle = useCallback(async () => {
    engineRef.current?.playUiClick();
    setAuthError(null);
    try {
      await signInWithGoogle();
    } catch (err) {
      setAuthError(
        err instanceof Error ? err.message : 'Google Sign-In cancelled or failed.'
      );
    }
  }, []);

  const handleSignOutGoogle = useCallback(async () => {
    engineRef.current?.playUiClick();
    setAuthError(null);
    try {
      await signOutGoogle();
      setAuthUser(null);
    } catch (err) {
      setAuthError(
        err instanceof Error ? err.message : 'Sign-out failed.'
      );
    }
  }, []);

  const handleSettingsChange = useCallback((patch: Partial<GraphicsSettings>) => {
    engineRef.current?.playUiClick();
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      saveStoredSettings(next);
      return next;
    });
  }, []);

  const handleLoadoutChange = useCallback(
    (next: PlayerLoadout) => {
      engineRef.current?.playUiClick();
      setLoadout(next);
      saveStoredLoadout(next);
      void syncCloudIfSignedIn(profileRef.current, next);
    },
    [syncCloudIfSignedIn]
  );

  const handleCallsignChange = useCallback(
    (callsign: string) => {
      const cleaned = callsign.toUpperCase().slice(0, 16);
      const next = { ...profileRef.current, callsign: cleaned };
      saveStoredProfile(next);
      setProfile(next);
      void syncCloudIfSignedIn(next, loadoutRef.current);
    },
    [syncCloudIfSignedIn]
  );

  const handleUnlockSkin = useCallback(
    (skinId: WeaponSkinId) => {
      engineRef.current?.playUiClick();
      const res = unlockWeaponSkin(profileRef.current, skinId);
      if (!res.ok) {
        setSkinFeedback(res.reason ?? 'Insufficient Titan Credits');
        window.setTimeout(() => setSkinFeedback(null), 2600);
        return;
      }
      const nextProfile = res.profile;
      const targetWeapon = loadoutRef.current.inspectedWeapon;
      const nextLoadout: PlayerLoadout = {
        ...loadoutRef.current,
        weaponSkins: {
          ...loadoutRef.current.weaponSkins,
          [targetWeapon]: skinId,
        },
      };
      setProfile(nextProfile);
      setLoadout(nextLoadout);
      saveStoredLoadout(nextLoadout);
      setSkinFeedback('Skin unlocked & equipped!');
      window.setTimeout(() => setSkinFeedback(null), 2200);
      void syncCloudIfSignedIn(nextProfile, nextLoadout);
    },
    [syncCloudIfSignedIn]
  );

  const handleDeploy = useCallback(() => {
    const mode = getGameModeDef(settings.gameMode);
    if (!mode.playable) return;
    engineRef.current?.playUiClick();
    setLobbySettingsOpen(false);
    setMatchResult(null);
    setPhase('playing');
    engineRef.current?.requestPointerLock();
  }, [settings.gameMode]);

  const handleResume = useCallback(() => {
    engineRef.current?.playUiClick();
    setPhase('playing');
    engineRef.current?.requestPointerLock();
  }, []);

  const handleRestartMatch = useCallback(() => {
    engineRef.current?.playUiClick();
    setMatchResult(null);
    if (onlineRoom && onlineRoom.hostId === onlineRoom.myId) {
      sharedMultiplayerClient.startMatch();
      return;
    }
    engineRef.current?.restartMatch();
  }, [onlineRoom]);

  const handleExitToTitle = useCallback(() => {
    engineRef.current?.playUiClick();
    if (onlineRoom) {
      sharedMultiplayerClient.leaveRoom();
      setOnlineRoom(null);
      setOnlineSpawn(null);
    }
    setMatchResult(null);
    setPhase('title');
  }, [onlineRoom]);

  const handleMatchEnd = useCallback(
    (result: MatchResultSnapshot) => {
      const nextProfile = recordMatchIntoProfile(profileRef.current, result);
      setProfile(nextProfile);
      setMatchResult(result);
      void syncCloudIfSignedIn(nextProfile, loadoutRef.current).then(() => {
        if (firebaseUserRef.current?.emailVerified) {
          void refreshLeaderboard();
        }
      });
    },
    [refreshLeaderboard, syncCloudIfSignedIn]
  );

  const handleCreateRoom = useCallback(() => {
    engineRef.current?.playUiClick();
    setRoomError(null);
    sharedMultiplayerClient.createRoom(
      settings.gameMode,
      profileRef.current.callsign
    );
  }, [settings.gameMode]);

  const handleJoinRoom = useCallback((code: string) => {
    engineRef.current?.playUiClick();
    setRoomError(null);
    sharedMultiplayerClient.joinRoom(code, profileRef.current.callsign);
  }, []);

  const handleLeaveRoom = useCallback(() => {
    engineRef.current?.playUiClick();
    sharedMultiplayerClient.leaveRoom();
    setOnlineRoom(null);
    setOnlineSpawn(null);
  }, []);

  const handleToggleReady = useCallback(() => {
    engineRef.current?.playUiClick();
    if (!onlineRoom) return;
    const me = onlineRoom.players.find((p) => p.id === onlineRoom.myId);
    sharedMultiplayerClient.setReady(!me?.ready);
  }, [onlineRoom]);

  const handleStartOnlineRoom = useCallback(() => {
    engineRef.current?.playUiClick();
    sharedMultiplayerClient.startMatch();
  }, []);

  // Allow Enter to deploy from Lobby PLAY view when not typing in an input
  useEffect(() => {
    if (phase !== 'title' || lobbySettingsOpen || onlineRoom) return;
    const onKey = (e: KeyboardEvent) => {
      const tag = (document.activeElement?.tagName ?? '').toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
      if (e.code === 'Enter') {
        e.preventDefault();
        handleDeploy();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [phase, lobbySettingsOpen, onlineRoom, handleDeploy]);

  const showTouchControls =
    settings.mobileControls === 'on' ||
    (settings.mobileControls === 'auto' && hud.isTouchDevice);

  return (
    <main
      className={`relative w-screen h-[100dvh] overflow-hidden bg-[#0c1016] ${
        phase === 'playing' ? 'touch-none' : ''
      }`}
    >
      <GameCanvas
        phase={phase}
        settings={settings}
        loadout={loadout}
        lobbySection={lobbySection}
        lobbyOrbitYaw={lobbyOrbitYaw}
        onlineRoom={onlineRoom}
        onlineSpawn={onlineSpawn}
        onlineCount={onlineCount}
        onHudUpdate={setHud}
        onPhaseChange={setPhase}
        onMatchEnd={handleMatchEnd}
        engineRef={engineRef}
      />

      {phase === 'title' && (
        <MainLobby
          section={lobbySection}
          settings={settings}
          loadout={loadout}
          profile={profile}
          isTouchMode={showTouchControls}
          authUser={authUser}
          authError={authError}
          onSignInGoogle={handleSignInGoogle}
          onSignOutGoogle={handleSignOutGoogle}
          onUnlockSkin={handleUnlockSkin}
          skinFeedback={skinFeedback}
          leaderboard={leaderboard}
          leaderboardLoading={leaderboardLoading}
          onRefreshLeaderboard={refreshLeaderboard}
          mpConnected={mpConnected}
          onlineCount={onlineCount}
          publicRooms={publicRooms}
          onlineRoom={onlineRoom}
          roomError={roomError}
          joinCodeInput={joinCodeInput}
          onChangeJoinCode={setJoinCodeInput}
          onCreateRoom={handleCreateRoom}
          onJoinRoom={handleJoinRoom}
          onLeaveRoom={handleLeaveRoom}
          onToggleReady={handleToggleReady}
          onStartOnlineRoom={handleStartOnlineRoom}
          onRefreshRooms={() => sharedMultiplayerClient.requestRoomList()}
          onSelectSection={(sec) => {
            engineRef.current?.playUiClick();
            setLobbySection(sec);
          }}
          onOrbitDelta={(deltaYaw) => setLobbyOrbitYaw((y) => y + deltaYaw)}
          onChangeSettings={handleSettingsChange}
          onChangeLoadout={handleLoadoutChange}
          onChangeCallsign={handleCallsignChange}
          onOpenSettings={() => {
            engineRef.current?.playUiClick();
            setLobbySettingsOpen(true);
          }}
          onDeploy={handleDeploy}
        />
      )}

      {phase === 'title' && lobbySettingsOpen && (
        <SettingsModal
          settings={settings}
          inLobby
          onChangeSettings={handleSettingsChange}
          onResume={() => {
            engineRef.current?.playUiClick();
            setLobbySettingsOpen(false);
          }}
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
            onToggleScoreboard={() => engineRef.current?.toggleScoreboard()}
          />
          {showTouchControls && (
            <MobileControls engineRef={engineRef} hud={hud} />
          )}
        </>
      )}

      {phase === 'paused' && (
        <SettingsModal
          settings={settings}
          onChangeSettings={handleSettingsChange}
          onResume={handleResume}
          onRestartMatch={handleRestartMatch}
          onExitToTitle={handleExitToTitle}
        />
      )}

      {phase === 'results' && matchResult && (
        <MatchResultsModal
          result={matchResult}
          onRestart={handleRestartMatch}
          onExitToTitle={handleExitToTitle}
        />
      )}
    </main>
  );
}

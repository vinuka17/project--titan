import { useRef } from 'react';
import {
  ACCESSORY_OPTIONS,
  BACKPACK_OPTIONS,
  BOOTS_OPTIONS,
  CHARACTER_PRESETS,
  GRIP_OPTIONS,
  HELMET_OPTIONS,
  JACKET_OPTIONS,
  MAG_OPTIONS,
  OPTIC_OPTIONS,
  STOCK_OPTIONS,
  TROUSERS_OPTIONS,
  WEAPON_SKINS,
  getCharacterPreset,
} from '../game/CharacterDefinitions';
import { GAME_MODES, getGameModeDef } from '../game/GameModeConfig';
import {
  getRankTitle,
  getWeaponAttachments,
  getWeaponSkin,
  xpForNextLevel,
} from '../game/LoadoutStore';
import { resolveEffectiveWeaponSpec, WEAPON_ORDER, WEAPON_SPECS } from '../game/WeaponDefinitions';
import type {
  AuthUserState,
  BotDifficulty,
  CharacterId,
  GameModeId,
  GraphicsSettings,
  LeaderboardEntry,
  LobbySection,
  MultiplayerRoomState,
  OutfitLoadout,
  PlayerLoadout,
  PlayerProfile,
  PublicRoomSummary,
  WeaponAttachmentLoadout,
  WeaponId,
  WeaponSkinId,
} from '../types/game';

interface MainLobbyProps {
  section: LobbySection;
  settings: GraphicsSettings;
  loadout: PlayerLoadout;
  profile: PlayerProfile;
  isTouchMode?: boolean;
  authUser: AuthUserState | null;
  authError: string | null;
  onSignInGoogle: () => void;
  onSignOutGoogle: () => void;
  onUnlockSkin: (skinId: WeaponSkinId) => void;
  skinFeedback: string | null;
  leaderboard: LeaderboardEntry[];
  leaderboardLoading: boolean;
  onRefreshLeaderboard: () => void;
  mpConnected: boolean;
  onlineCount: number;
  publicRooms: PublicRoomSummary[];
  onlineRoom: MultiplayerRoomState | null;
  roomError: string | null;
  joinCodeInput: string;
  onChangeJoinCode: (code: string) => void;
  onCreateRoom: () => void;
  onJoinRoom: (code: string) => void;
  onLeaveRoom: () => void;
  onToggleReady: () => void;
  onStartOnlineRoom: () => void;
  onRefreshRooms: () => void;
  onSelectSection: (section: LobbySection) => void;
  onOrbitDelta: (deltaYaw: number) => void;
  onChangeSettings: (patch: Partial<GraphicsSettings>) => void;
  onChangeLoadout: (next: PlayerLoadout) => void;
  onChangeCallsign: (name: string) => void;
  onOpenSettings: () => void;
  onDeploy: () => void;
}

const LOBBY_TABS: { id: LobbySection; label: string }[] = [
  { id: 'play', label: 'PLAY' },
  { id: 'character', label: 'CHARACTER' },
  { id: 'weapons', label: 'WEAPONS' },
  { id: 'inventory', label: 'INVENTORY' },
  { id: 'profile', label: 'PROFILE' },
];

function glowHexCss(glowColor: number): string {
  return `#${glowColor.toString(16).padStart(6, '0')}`;
}

export function MainLobby({
  section,
  settings,
  loadout,
  profile,
  isTouchMode = false,
  authUser,
  authError,
  onSignInGoogle,
  onSignOutGoogle,
  onUnlockSkin,
  skinFeedback,
  leaderboard,
  leaderboardLoading,
  onRefreshLeaderboard,
  mpConnected,
  onlineCount,
  publicRooms,
  onlineRoom,
  roomError,
  joinCodeInput,
  onChangeJoinCode,
  onCreateRoom,
  onJoinRoom,
  onLeaveRoom,
  onToggleReady,
  onStartOnlineRoom,
  onRefreshRooms,
  onSelectSection,
  onOrbitDelta,
  onChangeSettings,
  onChangeLoadout,
  onChangeCallsign,
  onOpenSettings,
  onDeploy,
}: MainLobbyProps) {
  const dragRef = useRef<{ active: boolean; lastX: number }>({
    active: false,
    lastX: 0,
  });

  const activePreset = getCharacterPreset(loadout.characterId);
  const activeMode = getGameModeDef(settings.gameMode);
  const nextLevelXp = xpForNextLevel(profile.level);
  const xpPct = Math.min(100, Math.round((profile.xp / nextLevelXp) * 100));
  const rankTitle = getRankTitle(profile.level);

  const inspectedId = loadout.inspectedWeapon;
  const inspectedSkin = getWeaponSkin(loadout, inspectedId);
  const inspectedAtt = getWeaponAttachments(loadout, inspectedId);
  const effectiveSpec = resolveEffectiveWeaponSpec(inspectedId, inspectedAtt);
  const isOnlineHost = Boolean(onlineRoom && onlineRoom.hostId === onlineRoom.myId);
  const myRoomPlayer = onlineRoom?.players.find((p) => p.id === onlineRoom.myId) ?? null;

  const handleStagePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.target !== e.currentTarget) return;
    dragRef.current = { active: true, lastX: e.clientX };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handleStagePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current.active) return;
    const dx = e.clientX - dragRef.current.lastX;
    dragRef.current.lastX = e.clientX;
    onOrbitDelta(dx * 0.011);
  };

  const handleStagePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    dragRef.current.active = false;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  };

  const selectCharacter = (charId: CharacterId) => {
    const preset = getCharacterPreset(charId);
    onChangeLoadout({
      ...loadout,
      characterId: charId,
      outfit: { ...preset.defaultOutfit },
    });
  };

  const updateOutfit = <K extends keyof OutfitLoadout>(
    key: K,
    val: OutfitLoadout[K]
  ) => {
    onChangeLoadout({
      ...loadout,
      outfit: { ...loadout.outfit, [key]: val },
    });
  };

  const updateWeaponSkin = (id: WeaponId, skin: WeaponSkinId) => {
    onChangeLoadout({
      ...loadout,
      weaponSkins: { ...loadout.weaponSkins, [id]: skin },
    });
  };

  const updateAttachment = <K extends keyof WeaponAttachmentLoadout>(
    id: WeaponId,
    slot: K,
    val: WeaponAttachmentLoadout[K]
  ) => {
    const cur = getWeaponAttachments(loadout, id);
    onChangeLoadout({
      ...loadout,
      weaponAttachments: {
        ...loadout.weaponAttachments,
        [id]: { ...cur, [slot]: val },
      },
    });
  };

  const kdRatio =
    profile.totalDeaths > 0
      ? (profile.totalKills / profile.totalDeaths).toFixed(2)
      : profile.totalKills.toFixed(2);

  return (
    <div
      className="absolute inset-0 z-20 flex flex-col justify-between p-2.5 sm:p-5 text-[#e6ecf2] select-none overflow-y-auto lg:overflow-hidden touch-pan-y cursor-grab active:cursor-grabbing"
      onPointerDown={handleStagePointerDown}
      onPointerMove={handleStagePointerMove}
      onPointerUp={handleStagePointerUp}
      onPointerCancel={handleStagePointerUp}
    >
      {/* Top Navigation & Profile Ribbon */}
      <header className="shrink-0 flex flex-wrap items-center justify-between gap-2 bg-[#0c1016]/88 border border-[#2a3442] px-3 py-2 sm:px-3.5 sm:py-2.5 backdrop-blur-sm">
        <div className="flex items-center gap-3 min-w-0">
          <div>
            <div className="text-[10px] font-mono-tech tracking-[0.22em] text-[#d49b38]">
              IRONFRONT COMMAND
            </div>
            <h1 className="font-display text-lg sm:text-xl font-bold tracking-[0.12em] text-[#f8fafc] leading-none">
              PROJECT TITAN
            </h1>
          </div>

          <div className="hidden md:flex items-center gap-2 border-l border-[#25303d] pl-3">
            <div className="bg-[#141c26] border border-[#2f3c4c] px-2.5 py-1">
              <div className="text-[9px] font-mono-tech text-[#8997a8]">
                LV.{profile.level} {rankTitle}
              </div>
              <div className="text-xs font-bold tracking-wider text-[#f8fafc]">
                {profile.callsign}
              </div>
            </div>
            <div className="w-20">
              <div className="flex justify-between text-[9px] font-mono-tech text-[#8997a8] tabular-nums">
                <span>XP</span>
                <span>{xpPct}%</span>
              </div>
              <div className="h-1.5 bg-[#18202b] border border-[#293545] mt-0.5">
                <div className="h-full bg-[#d49b38]" style={{ width: `${xpPct}%` }} />
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <div className="bg-[#1c1708] border border-[#facc15]/50 px-2 py-1 text-[10px] font-mono-tech font-bold text-[#facc15] tabular-nums whitespace-nowrap">
              CR {profile.credits}
            </div>
            <div
              className={`hidden sm:flex items-center gap-1 px-2 py-1 border text-[10px] font-mono-tech whitespace-nowrap ${
                mpConnected
                  ? 'bg-[#0f2218] border-[#22c55e]/50 text-[#4ade80]'
                  : 'bg-[#1a1f28] border-[#334155] text-[#94a3b8]'
              }`}
            >
              <span>ONLINE: {onlineCount}</span>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 max-w-full">
          {authUser ? (
            <div className="flex items-center gap-1.5 bg-[#121821] border border-[#2d3b4d] px-2 py-1">
              {authUser.photoURL ? (
                <img
                  src={authUser.photoURL}
                  alt={authUser.displayName}
                  referrerPolicy="no-referrer"
                  className="w-5 h-5 object-cover border border-[#38bdf8]/60"
                />
              ) : (
                <span className="w-5 h-5 flex items-center justify-center bg-[#38bdf8]/20 border border-[#38bdf8]/60 text-[10px] font-mono-tech text-[#7dd3fc]">
                  {authUser.displayName.slice(0, 1).toUpperCase()}
                </span>
              )}
              <span className="hidden xl:inline text-[10px] font-mono-tech text-[#cbd5e1] max-w-[130px] truncate">
                {authUser.email}
              </span>
              <button
                type="button"
                onClick={onSignOutGoogle}
                className="text-[9px] font-mono-tech text-[#94a3b8] hover:text-[#f87171] border-l border-[#293545] pl-1.5 cursor-pointer"
              >
                SIGN OUT
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={onSignInGoogle}
              title={authError ?? 'Sign in with Gmail to cloud-save your profile & leaderboard rank'}
              className="min-h-[34px] px-2.5 py-1 text-[10px] font-mono-tech font-bold tracking-wider border border-[#38bdf8]/60 bg-[#0e1b27] text-[#7dd3fc] hover:bg-[#38bdf8]/20 whitespace-nowrap cursor-pointer"
            >
              SIGN IN WITH GMAIL
            </button>
          )}

          <nav className="flex items-center gap-1 overflow-x-auto max-w-full">
            {LOBBY_TABS.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => onSelectSection(t.id)}
                className={`min-h-[38px] px-3 py-1.5 text-xs font-display font-bold tracking-[0.14em] border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  section === t.id
                    ? 'bg-[#d49b38] border-[#f2c672] text-[#0b0e12]'
                    : 'bg-[#121821] border-[#293442] text-[#b4c0ce] hover:border-[#4b5b70] hover:text-[#f8fafc]'
                }`}
              >
                {t.label}
              </button>
            ))}
            <button
              type="button"
              onClick={onOpenSettings}
              className="min-h-[38px] px-3 py-1.5 text-xs font-display font-bold tracking-[0.14em] border border-[#38bdf8]/50 bg-[#121821] text-[#7dd3fc] hover:bg-[#38bdf8]/15 whitespace-nowrap shrink-0 cursor-pointer"
            >
              SETTINGS
            </button>
          </nav>
        </div>
      </header>
      {authError && (
        <div className="shrink-0 mt-1.5 bg-[#2a1215]/90 border border-[#ef4444]/60 px-3 py-1 text-[10px] font-mono-tech text-[#fca5a5]">
          AUTH NOTICE: {authError}
        </div>
      )}

      {/* Mobile Immediate Deploy Action when in Play tab */}
      {section === 'play' && activeMode.playable && (
        <div className="lg:hidden shrink-0 mt-2 flex items-center justify-between gap-2 bg-[#0c1016]/90 border border-[#d49b38]/70 px-3 py-2">
          <div className="min-w-0">
            <div className="text-[10px] font-mono-tech text-[#f4b956] truncate">
              {activeMode.name.toUpperCase()} · {isTouchMode ? 'MOBILE TOUCH' : 'PC MODE'}
            </div>
            <div className="text-[10px] font-mono-tech text-[#94a3b8] truncate">
              {activePreset.callsign} · {WEAPON_SPECS[loadout.primaryWeapon].shortName}
            </div>
          </div>
          <button
            type="button"
            onClick={onDeploy}
            className="shrink-0 min-h-[40px] px-4 py-2 bg-[#d49b38] active:bg-[#e5ad4a] text-[#0b0e12] font-display font-bold text-xs tracking-[0.18em] cursor-pointer"
          >
            DEPLOY
          </button>
        </div>
      )}

      {/* Center Stage Hints (keeps center 3D soldier / weapon showcase unobstructed) */}
      <div className="lg:flex-1 lg:min-h-0 flex flex-col lg:flex-row justify-between gap-3 py-2.5 sm:py-3 lg:pointer-events-none">
        {/* LEFT PANEL */}
        <aside className="pointer-events-auto w-full lg:w-[320px] xl:w-[350px] lg:max-h-full lg:overflow-y-auto bg-[#0c1016]/88 border border-[#2a3442] p-3.5 space-y-3 backdrop-blur-sm">
          {section === 'play' && (
            <>
              <div className="flex items-center justify-between border-b border-[#232d3a] pb-2">
                <span className="font-display text-xs font-bold tracking-[0.16em] text-[#f4b956]">
                  COMBAT MODES
                </span>
                <span className="text-[10px] font-mono-tech text-[#8997a8]">
                  SELECT PLAYLIST
                </span>
              </div>

              <div className="space-y-2">
                {GAME_MODES.map((m) => {
                  const selected = settings.gameMode === m.id;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => onChangeSettings({ gameMode: m.id as GameModeId })}
                      className={`w-full text-left p-2.5 border transition-colors cursor-pointer ${
                        selected
                          ? m.playable
                            ? 'bg-[#d49b38]/15 border-[#d49b38]'
                            : 'bg-[#38bdf8]/10 border-[#38bdf8]/70'
                          : 'bg-[#121821]/90 border-[#252f3d] hover:border-[#3f4f64]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-display text-xs font-bold tracking-wider text-[#f8fafc]">
                          {m.name}
                        </span>
                        <span
                          className={`text-[9px] font-mono-tech px-1.5 py-0.5 border whitespace-nowrap ${
                            m.playable
                              ? 'border-[#22c55e]/60 text-[#4ade80] bg-[#0f2218]'
                              : 'border-[#64748b]/60 text-[#94a3b8] bg-[#161e29]'
                          }`}
                        >
                          {m.playable ? 'LIVE' : 'UPCOMING'}
                        </span>
                      </div>
                      <div className="text-[10px] font-mono-tech text-[#94a3b8] mt-1">
                        {m.playerFormat} · {m.statusText}
                      </div>
                    </button>
                  );
                })}
              </div>

              {activeMode.playable && !onlineRoom && (
                <div className="border-t border-[#232d3a] pt-3 space-y-2.5">
                  <div className="text-[9px] font-mono-tech tracking-wider text-[#8997a8]">
                    SOLO BOT PRACTICE SETTINGS
                  </div>
                  <div>
                    <div className="flex justify-between text-[10px] font-mono-tech text-[#8f9cab] mb-1">
                      <span>AI DIFFICULTY</span>
                      <span className="text-[#38bdf8]">
                        {settings.botDifficulty.toUpperCase()}
                      </span>
                    </div>
                    <div className="grid grid-cols-3 gap-1.5">
                      {(['easy', 'normal', 'hard'] as BotDifficulty[]).map((d) => (
                        <button
                          key={d}
                          type="button"
                          onClick={() => onChangeSettings({ botDifficulty: d })}
                          className={`py-1.5 border text-[10px] font-mono-tech font-bold uppercase cursor-pointer ${
                            settings.botDifficulty === d
                              ? 'bg-[#38bdf8]/20 border-[#38bdf8] text-[#f8fafc]'
                              : 'bg-[#131922] border-[#273240] text-[#94a3b8]'
                          }`}
                        >
                          {d}
                        </button>
                      ))}
                    </div>
                  </div>

                  {settings.gameMode !== 'duel_1v1' && (
                    <div>
                      <div className="flex justify-between text-[10px] font-mono-tech text-[#8f9cab] mb-1">
                        <span>ACTIVE AI BOTS</span>
                        <span className="text-[#f4b956] tabular-nums">
                          {settings.botCount} BOTS
                        </span>
                      </div>
                      <div className="grid grid-cols-5 gap-1">
                        {[1, 2, 3, 4, 5].map((n) => (
                          <button
                            key={n}
                            type="button"
                            onClick={() => onChangeSettings({ botCount: n })}
                            className={`py-1.5 border text-[11px] font-mono-tech font-bold tabular-nums cursor-pointer ${
                              settings.botCount === n
                                ? 'bg-[#d49b38]/25 border-[#d49b38] text-[#f8fafc]'
                                : 'bg-[#131922] border-[#273240] text-[#94a3b8]'
                            }`}
                          >
                            {n}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </>
          )}

          {section === 'character' && (
            <>
              <div className="flex items-center justify-between border-b border-[#232d3a] pb-2">
                <span className="font-display text-xs font-bold tracking-[0.16em] text-[#f4b956]">
                  OPERATORS
                </span>
                <span className="text-[10px] font-mono-tech text-[#8997a8]">
                  COSMETIC ROSTER
                </span>
              </div>
              <div className="space-y-2">
                {CHARACTER_PRESETS.map((c) => {
                  const selected = loadout.characterId === c.id;
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => selectCharacter(c.id)}
                      className={`w-full text-left p-2.5 border transition-colors cursor-pointer ${
                        selected
                          ? 'bg-[#d49b38]/16 border-[#d49b38]'
                          : 'bg-[#121821] border-[#252f3d] hover:border-[#425267]'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-display text-xs font-bold tracking-wider text-[#f8fafc]">
                          {c.callsign}
                        </span>
                        <span
                          className="w-3 h-3 border border-white/30"
                          style={{ backgroundColor: c.accentColor }}
                        />
                      </div>
                      <div className="text-[10px] font-mono-tech text-[#cbd5e1] mt-0.5">
                        {c.name} · {c.division}
                      </div>
                      <div className="text-[10px] text-[#8997a8] mt-1 leading-snug">
                        {c.bio}
                      </div>
                    </button>
                  );
                })}
              </div>
              <div className="border border-[#263140] bg-[#111720] p-2.5 text-[10px] font-mono-tech text-[#9fb0c2]">
                {activePreset.abilityNote} · Balanced tactical cosmetics with zero pay-to-win stats.
              </div>
            </>
          )}

          {section === 'weapons' && (
            <>
              <div className="flex items-center justify-between border-b border-[#232d3a] pb-2">
                <span className="font-display text-xs font-bold tracking-[0.16em] text-[#f4b956]">
                  ARMORY ({WEAPON_ORDER.length})
                </span>
                <span className="text-[10px] font-mono-tech text-[#8997a8]">
                  3D PREVIEW
                </span>
              </div>
              <div className="space-y-1.5">
                {WEAPON_ORDER.map((id) => {
                  const spec = WEAPON_SPECS[id];
                  const selected = inspectedId === id;
                  const isPrimary = loadout.primaryWeapon === id;
                  const isSecondary = loadout.secondaryWeapon === id;
                  const accent = glowHexCss(spec.glowColor);
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() =>
                        onChangeLoadout({ ...loadout, inspectedWeapon: id })
                      }
                      style={selected ? { borderColor: accent } : undefined}
                      className={`w-full text-left px-2.5 py-2 border flex items-center justify-between gap-2 cursor-pointer ${
                        selected
                          ? 'bg-[#172130] text-[#f8fafc]'
                          : 'bg-[#121821] border-[#252f3d] text-[#b4c0ce] hover:border-[#425267]'
                      }`}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className="w-1 h-7 shrink-0"
                          style={{ backgroundColor: accent }}
                        />
                        <div className="min-w-0">
                          <div className="text-[11px] font-mono-tech font-bold truncate">
                            {spec.slot <= 10 ? `${spec.slot}.` : '[K]'} {spec.shortName}
                          </div>
                          <div className="text-[9px] font-mono-tech text-[#8a99aa] truncate">
                            {spec.fireRateLabel} · {spec.damage}
                            {spec.pellets > 1 ? `x${spec.pellets}` : ''} DMG ·{' '}
                            <span style={{ color: accent }}>{spec.specialTag}</span>
                          </div>
                        </div>
                      </div>
                      {(isPrimary || isSecondary) && (
                        <span className="text-[9px] font-mono-tech px-1.5 py-0.5 border border-[#38bdf8]/60 text-[#7dd3fc] shrink-0">
                          {isPrimary ? 'PRI' : 'SEC'}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </>
          )}

          {section === 'inventory' && (
            <>
              <div className="flex items-center justify-between border-b border-[#232d3a] pb-2">
                <span className="font-display text-xs font-bold tracking-[0.16em] text-[#f4b956]">
                  TACTICAL LOADOUT
                </span>
                <span className="text-[10px] font-mono-tech text-[#8997a8]">
                  DEPLOYMENT KIT
                </span>
              </div>

              <div className="space-y-2 text-[11px] font-mono-tech">
                <div className="bg-[#121821] border border-[#273240] p-2.5">
                  <div className="text-[9px] text-[#8997a8]">PRIMARY DEPLOYMENT</div>
                  <div className="font-bold text-[#f8fafc] mt-0.5">
                    {WEAPON_SPECS[loadout.primaryWeapon].name}
                  </div>
                  <div className="text-[10px] text-[#d49b38]">
                    SKIN: {WEAPON_SKINS.find((s) => s.id === getWeaponSkin(loadout, loadout.primaryWeapon))?.label}
                  </div>
                </div>
                <div className="bg-[#121821] border border-[#273240] p-2.5">
                  <div className="text-[9px] text-[#8997a8]">SIDEARM & MELEE</div>
                  <div className="font-bold text-[#f8fafc] mt-0.5">
                    {WEAPON_SPECS[loadout.secondaryWeapon].shortName} + KA-BAR KNIFE
                  </div>
                </div>
                <div className="bg-[#121821] border border-[#273240] p-2.5">
                  <div className="text-[9px] text-[#8997a8]">THROWABLES & MEDS</div>
                  <div className="font-bold text-[#f8fafc] mt-0.5">
                    M67 FRAG GRENADES [G] · MEDKITS [H]
                  </div>
                  <div className="text-[10px] text-[#38bdf8]">
                    Upgrade capacity via Lv.2 & Lv.3 Field Backpacks
                  </div>
                </div>
                <div className="bg-[#121821] border border-[#273240] p-2.5">
                  <div className="text-[9px] text-[#8997a8]">ARMOR & CRATE SCAVENGING</div>
                  <div className="text-[10px] text-[#cbd5e1] mt-0.5 leading-relaxed">
                    Loot Supply Crates, Armor Vests (Lv.2 / Lv.3), Ammo Boxes, and Attachment Kits across Ironfront Valley with [F].
                  </div>
                </div>
              </div>
            </>
          )}

          {section === 'profile' && (
            <>
              <div className="flex items-center justify-between border-b border-[#232d3a] pb-2">
                <span className="font-display text-xs font-bold tracking-[0.16em] text-[#f4b956]">
                  OPERATOR PROFILE
                </span>
                <span className="text-[10px] font-mono-tech text-[#38bdf8]">
                  LV.{profile.level} {rankTitle}
                </span>
              </div>

              <div className="bg-[#121821] border border-[#252f3d] p-2.5 flex items-center justify-between gap-2 text-[10px] font-mono-tech">
                <div className="min-w-0">
                  <div className="text-[9px] text-[#8997a8]">GMAIL CLOUD SYNC</div>
                  <div className="text-[#f8fafc] font-bold truncate">
                    {authUser ? authUser.email : 'NOT SIGNED IN (LOCAL ONLY)'}
                  </div>
                </div>
                {authUser ? (
                  <button
                    type="button"
                    onClick={onSignOutGoogle}
                    className="px-2 py-1 border border-[#ef4444]/50 text-[#f87171] hover:bg-[#ef4444]/15 shrink-0 cursor-pointer"
                  >
                    SIGN OUT
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={onSignInGoogle}
                    className="px-2 py-1 border border-[#38bdf8]/60 text-[#7dd3fc] hover:bg-[#38bdf8]/15 shrink-0 cursor-pointer"
                  >
                    SIGN IN
                  </button>
                )}
              </div>

              <div className="space-y-1.5">
                <label className="text-[10px] font-mono-tech text-[#8997a8] block">
                  CALLSIGN TAG
                </label>
                <input
                  type="text"
                  maxLength={16}
                  value={profile.callsign}
                  onChange={(e) => onChangeCallsign(e.target.value.toUpperCase())}
                  className="w-full bg-[#121821] border border-[#2d3948] focus:border-[#d49b38] outline-none px-2.5 py-1.5 text-xs font-mono-tech text-[#f8fafc]"
                />
              </div>

              <div className="space-y-1">
                <div className="flex justify-between text-[10px] font-mono-tech text-[#8997a8] tabular-nums">
                  <span>RANK PROGRESS</span>
                  <span className="text-[#d49b38]">
                    {profile.xp} / {nextLevelXp} XP
                  </span>
                </div>
                <div className="h-2 bg-[#141b24] border border-[#283341]">
                  <div className="h-full bg-[#d49b38]" style={{ width: `${xpPct}%` }} />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2 pt-1 font-mono-tech">
                <div className="bg-[#121821] border border-[#252f3d] p-2">
                  <div className="text-[9px] text-[#8997a8]">MATCHES / WINS</div>
                  <div className="text-sm font-bold text-[#f8fafc] tabular-nums">
                    {profile.matchesPlayed} / {profile.wins}
                  </div>
                </div>
                <div className="bg-[#121821] border border-[#252f3d] p-2">
                  <div className="text-[9px] text-[#8997a8]">CAREER K/D</div>
                  <div className="text-sm font-bold text-[#f4b956] tabular-nums">
                    {kdRatio}
                  </div>
                </div>
                <div className="bg-[#121821] border border-[#252f3d] p-2">
                  <div className="text-[9px] text-[#8997a8]">ELIMINATIONS</div>
                  <div className="text-sm font-bold text-[#4ade80] tabular-nums">
                    {profile.totalKills}
                  </div>
                </div>
                <div className="bg-[#121821] border border-[#facc15]/40 p-2">
                  <div className="text-[9px] text-[#8997a8]">TITAN CREDITS</div>
                  <div className="text-sm font-bold text-[#facc15] tabular-nums">
                    {profile.credits} CR
                  </div>
                </div>
              </div>
            </>
          )}
        </aside>

        {/* CENTER INTERACTIVE STAGE HINT */}
        <div className="hidden lg:flex flex-col items-center justify-end pb-2">
          <div className="bg-[#0c1016]/75 border border-[#2a3442] px-3 py-1 text-[10px] font-mono-tech tracking-[0.14em] text-[#9fb0c2]">
            {section === 'weapons'
              ? `3D WEAPON INSPECTOR · ${effectiveSpec.name} · DRAG TO ROTATE`
              : `OPERATOR ${activePreset.callsign} · HELIPAD STAGE · DRAG TO ROTATE`}
          </div>
        </div>

        {/* RIGHT PANEL */}
        <aside className="pointer-events-auto w-full lg:w-[330px] xl:w-[360px] lg:max-h-full lg:overflow-y-auto bg-[#0c1016]/88 border border-[#2a3442] p-3.5 space-y-3 backdrop-blur-sm">
          {section === 'play' && (
            <>
              <div className="flex items-center justify-between border-b border-[#232d3a] pb-2">
                <span className="font-display text-xs font-bold tracking-[0.16em] text-[#38bdf8]">
                  IRONFRONT VALLEY
                </span>
                <span className="text-[10px] font-mono-tech text-[#8997a8]">
                  320x210M
                </span>
              </div>

              {/* Tactical Map Preview Schematic */}
              <div className="relative bg-[#0f161f] border border-[#283546] p-2">
                <svg viewBox="0 0 320 140" className="w-full h-28" aria-label="Ironfront Valley tactical sector map">
                  <rect x="0" y="0" width="320" height="140" fill="#131c24" />
                  <rect x="6" y="18" width="76" height="104" fill="#233227" stroke="#3c5340" strokeWidth="1" />
                  <text x="44" y="66" fill="#d49b38" fontSize="8" fontFamily="monospace" textAnchor="middle">CARGO DEPOT</text>
                  <text x="44" y="76" fill="#94a3b8" fontSize="6.5" fontFamily="monospace" textAnchor="middle">50+ CONTAINERS</text>

                  <rect x="116" y="8" width="16" height="124" fill="#242b33" />
                  <rect x="108" y="54" width="32" height="32" fill="#2a3542" stroke="#38bdf8" strokeWidth="1" />
                  <text x="124" y="72" fill="#e2e8f0" fontSize="6.5" fontFamily="monospace" textAnchor="middle">CHECKPT</text>

                  <rect x="142" y="84" width="26" height="24" fill="#2a3542" stroke="#eab308" strokeWidth="1" />
                  <text x="155" y="99" fill="#eab308" fontSize="8" fontFamily="monospace" textAnchor="middle">H</text>

                  <rect x="174" y="10" width="36" height="24" fill="#23303d" stroke="#38bdf8" strokeWidth="1" />
                  <text x="192" y="24" fill="#7dd3fc" fontSize="6.5" fontFamily="monospace" textAnchor="middle">RADAR</text>

                  <rect x="170" y="42" width="44" height="58" fill="#1e2731" stroke="#364556" strokeWidth="1" />
                  <text x="192" y="72" fill="#cbd5e1" fontSize="6.5" fontFamily="monospace" textAnchor="middle">MIL BASE</text>

                  <rect x="224" y="12" width="90" height="116" fill="#1c222a" stroke="#475569" strokeWidth="1" />
                  <rect x="284" y="16" width="18" height="108" fill="#11161c" stroke="#94a3b8" strokeDasharray="3 3" />
                  <text x="255" y="66" fill="#38bdf8" fontSize="8" fontFamily="monospace" textAnchor="middle">AIRFIELD</text>
                  <text x="255" y="77" fill="#94a3b8" fontSize="6.5" fontFamily="monospace" textAnchor="middle">ATC &amp; HANGARS</text>
                </svg>
                <div className="flex justify-between text-[9px] font-mono-tech text-[#8997a8] pt-1">
                  <span>CARGO YARD · HELIPAD · BASE · AIRFIELD</span>
                  <span>OPEN BATTLEFIELD</span>
                </div>
              </div>

              <div className="bg-[#121821] border border-[#252f3d] p-2.5 space-y-1.5">
                <div className="text-[10px] font-mono-tech font-bold text-[#f4b956]">
                  {activeMode.name} · RULES
                </div>
                <p className="text-[11px] text-[#b4c0ce] leading-snug">
                  {activeMode.summary}
                </p>
                <ul className="space-y-1 text-[10px] font-mono-tech text-[#8f9cab]">
                  {activeMode.rules.map((r) => (
                    <li key={r}>- {r}</li>
                  ))}
                </ul>
              </div>

              <div className="bg-[#121821] border border-[#252f3d] p-2.5 flex items-center justify-between text-[10px] font-mono-tech">
                <div>
                  <div className="text-[#8997a8]">ACTIVE OPERATOR & WEAPON</div>
                  <div className="text-[#f8fafc] font-bold">
                    {activePreset.callsign} · {WEAPON_SPECS[loadout.primaryWeapon].shortName}
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-[#8997a8]">PERFORMANCE</div>
                  <div className="text-[#4ade80] font-bold">
                    {settings.quality.toUpperCase()} · {Math.round(settings.renderScale * 100)}%
                  </div>
                </div>
              </div>

              {activeMode.supportsOnline && (
                <div className="bg-[#0e151f] border border-[#38bdf8]/45 p-2.5 space-y-2 font-mono-tech">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-bold tracking-wider text-[#38bdf8]">
                      ONLINE MULTIPLAYER ROOM
                    </span>
                    <span
                      className={`text-[9px] px-1.5 py-0.5 border ${
                        mpConnected
                          ? 'border-[#22c55e]/50 text-[#4ade80]'
                          : 'border-[#64748b]/60 text-[#94a3b8]'
                      }`}
                    >
                      {mpConnected ? `${onlineCount} ONLINE` : 'CONNECTING...'}
                    </span>
                  </div>

                  {roomError && (
                    <div className="bg-[#2a1215] border border-[#ef4444]/60 px-2 py-1 text-[10px] text-[#fca5a5]">
                      {roomError}
                    </div>
                  )}

                  {!onlineRoom ? (
                    <>
                      <div className="flex gap-1.5">
                        <button
                          type="button"
                          disabled={!mpConnected}
                          onClick={onCreateRoom}
                          className="flex-1 py-2 px-2 bg-[#38bdf8] hover:bg-[#5ccbfa] disabled:opacity-40 text-[#091017] font-bold text-[10px] tracking-wider cursor-pointer"
                        >
                          CREATE ROOM
                        </button>
                        <input
                          type="text"
                          maxLength={6}
                          placeholder="CODE"
                          value={joinCodeInput}
                          onChange={(e) =>
                            onChangeJoinCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))
                          }
                          className="w-20 bg-[#121821] border border-[#2d3948] focus:border-[#38bdf8] outline-none px-2 py-1 text-[11px] text-center text-[#f8fafc] tracking-widest"
                        />
                        <button
                          type="button"
                          disabled={!mpConnected || joinCodeInput.trim().length < 4}
                          onClick={() => onJoinRoom(joinCodeInput)}
                          className="px-2.5 py-1 bg-[#162333] border border-[#38bdf8]/60 hover:bg-[#38bdf8]/20 disabled:opacity-40 text-[#bae6fd] text-[10px] font-bold cursor-pointer"
                        >
                          JOIN
                        </button>
                      </div>

                      <div className="space-y-1">
                        <div className="flex items-center justify-between text-[9px] text-[#8997a8]">
                          <span>PUBLIC ROOMS ({publicRooms.length})</span>
                          <button
                            type="button"
                            onClick={onRefreshRooms}
                            className="text-[#38bdf8] hover:underline cursor-pointer"
                          >
                            REFRESH
                          </button>
                        </div>
                        {publicRooms.length === 0 ? (
                          <div className="text-[10px] text-[#7f8e9f] py-1">
                            No open rooms yet — create one and share the 6-char code.
                          </div>
                        ) : (
                          <div className="space-y-1 max-h-24 overflow-y-auto">
                            {publicRooms.map((r) => (
                              <div
                                key={r.code}
                                className="flex items-center justify-between bg-[#121821] border border-[#252f3d] px-2 py-1 text-[10px]"
                              >
                                <div className="truncate">
                                  <span className="text-[#f4b956] font-bold">{r.code}</span>
                                  <span className="ml-1.5 text-[#cbd5e1]">{r.hostName}</span>
                                  <span className="ml-1.5 text-[#7f8e9f]">
                                    ({r.playerCount}/{r.maxPlayers})
                                  </span>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => onJoinRoom(r.code)}
                                  className="px-2 py-0.5 bg-[#38bdf8]/20 border border-[#38bdf8]/60 text-[#7dd3fc] text-[9px] font-bold cursor-pointer shrink-0"
                                >
                                  JOIN
                                </button>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </>
                  ) : (
                    <div className="space-y-2">
                      <div className="flex items-center justify-between bg-[#121821] border border-[#38bdf8]/50 px-2.5 py-1.5">
                        <div>
                          <div className="text-[9px] text-[#8997a8]">SHARE ROOM CODE</div>
                          <div className="text-sm font-bold tracking-[0.2em] text-[#f4b956]">
                            {onlineRoom.code}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={onLeaveRoom}
                          className="px-2 py-1 border border-[#ef4444]/60 text-[#fca5a5] hover:bg-[#ef4444]/15 text-[9px] font-bold cursor-pointer"
                        >
                          LEAVE
                        </button>
                      </div>

                      <div className="space-y-1 max-h-28 overflow-y-auto">
                        {onlineRoom.players.map((p) => (
                          <div
                            key={p.id}
                            className="flex items-center justify-between bg-[#121821] border border-[#252f3d] px-2 py-1 text-[10px]"
                          >
                            <div className="flex items-center gap-1.5 min-w-0">
                              <span
                                className={`px-1 border text-[8px] ${
                                  p.team === 'alpha'
                                    ? 'border-[#38bdf8]/60 text-[#38bdf8]'
                                    : 'border-[#ef4444]/60 text-[#f87171]'
                                }`}
                              >
                                {p.team === 'alpha' ? 'BLU' : 'RED'}
                              </span>
                              <span className="truncate text-[#f8fafc] font-bold">
                                {p.callsign}
                              </span>
                              {p.isHost && (
                                <span className="text-[8px] text-[#f4b956]">HOST</span>
                              )}
                            </div>
                            <span
                              className={`text-[9px] font-bold ${
                                p.ready ? 'text-[#4ade80]' : 'text-[#94a3b8]'
                              }`}
                            >
                              {p.ready ? 'READY' : 'WAIT'}
                            </span>
                          </div>
                        ))}
                      </div>

                      <div className="flex gap-1.5">
                        <button
                          type="button"
                          onClick={onToggleReady}
                          className={`flex-1 py-2 border text-[10px] font-bold tracking-wider cursor-pointer ${
                            myRoomPlayer?.ready
                              ? 'bg-[#0f2218] border-[#22c55e] text-[#4ade80]'
                              : 'bg-[#121821] border-[#334155] text-[#cbd5e1]'
                          }`}
                        >
                          {myRoomPlayer?.ready ? 'READY ✓' : 'SET READY'}
                        </button>
                        {isOnlineHost && (
                          <button
                            type="button"
                            onClick={onStartOnlineRoom}
                            className="flex-1 py-2 bg-[#d49b38] hover:bg-[#e5ad4a] text-[#0b0e12] font-bold text-[10px] tracking-wider cursor-pointer"
                          >
                            START ONLINE MATCH
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {activeMode.playable && !onlineRoom && (
                <button
                  type="button"
                  onClick={onDeploy}
                  className="w-full py-3.5 px-4 bg-[#d49b38] hover:bg-[#e5ad4a] text-[#0b0e12] font-display font-bold text-sm tracking-[0.22em] cursor-pointer transition-colors"
                >
                  {activeMode.supportsOnline ? 'DEPLOY SOLO VS BOTS' : 'DEPLOY TO ARENA'}
                </button>
              )}
            </>
          )}

          {section === 'character' && (
            <>
              <div className="flex items-center justify-between border-b border-[#232d3a] pb-2">
                <span className="font-display text-xs font-bold tracking-[0.16em] text-[#f4b956]">
                  OUTFIT GEAR
                </span>
                <span className="text-[10px] font-mono-tech text-[#8997a8]">
                  6 MODULAR SLOTS
                </span>
              </div>

              <div className="space-y-2.5 text-[10px] font-mono-tech">
                <div>
                  <div className="text-[#8997a8] mb-1">HELMET</div>
                  <div className="grid grid-cols-2 gap-1">
                    {HELMET_OPTIONS.map((o) => (
                      <button
                        key={o.id}
                        type="button"
                        onClick={() => updateOutfit('helmet', o.id)}
                        className={`py-1.5 px-2 border text-left cursor-pointer ${
                          loadout.outfit.helmet === o.id
                            ? 'bg-[#d49b38]/20 border-[#d49b38] text-[#f8fafc]'
                            : 'bg-[#121821] border-[#263140] text-[#94a3b8]'
                        }`}
                      >
                        {o.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <div className="text-[#8997a8] mb-1">JACKET & PLATE CARRIER</div>
                  <div className="grid grid-cols-2 gap-1">
                    {JACKET_OPTIONS.map((o) => (
                      <button
                        key={o.id}
                        type="button"
                        onClick={() => updateOutfit('jacket', o.id)}
                        className={`py-1.5 px-2 border text-left cursor-pointer ${
                          loadout.outfit.jacket === o.id
                            ? 'bg-[#d49b38]/20 border-[#d49b38] text-[#f8fafc]'
                            : 'bg-[#121821] border-[#263140] text-[#94a3b8]'
                        }`}
                      >
                        {o.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <div className="text-[#8997a8] mb-1">TROUSERS</div>
                  <div className="grid grid-cols-2 gap-1">
                    {TROUSERS_OPTIONS.map((o) => (
                      <button
                        key={o.id}
                        type="button"
                        onClick={() => updateOutfit('trousers', o.id)}
                        className={`py-1.5 px-2 border text-left cursor-pointer ${
                          loadout.outfit.trousers === o.id
                            ? 'bg-[#d49b38]/20 border-[#d49b38] text-[#f8fafc]'
                            : 'bg-[#121821] border-[#263140] text-[#94a3b8]'
                        }`}
                      >
                        {o.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <div className="text-[#8997a8] mb-1">BOOTS & BACKPACK</div>
                  <div className="grid grid-cols-3 gap-1 mb-1">
                    {BOOTS_OPTIONS.map((o) => (
                      <button
                        key={o.id}
                        type="button"
                        onClick={() => updateOutfit('boots', o.id)}
                        className={`py-1.5 px-1.5 border text-center cursor-pointer ${
                          loadout.outfit.boots === o.id
                            ? 'bg-[#38bdf8]/20 border-[#38bdf8] text-[#f8fafc]'
                            : 'bg-[#121821] border-[#263140] text-[#94a3b8]'
                        }`}
                      >
                        {o.label.split(' ')[0]}
                      </button>
                    ))}
                  </div>
                  <div className="grid grid-cols-3 gap-1">
                    {BACKPACK_OPTIONS.map((o) => (
                      <button
                        key={o.id}
                        type="button"
                        onClick={() => updateOutfit('backpack', o.id)}
                        className={`py-1.5 px-1.5 border text-center cursor-pointer ${
                          loadout.outfit.backpack === o.id
                            ? 'bg-[#d49b38]/20 border-[#d49b38] text-[#f8fafc]'
                            : 'bg-[#121821] border-[#263140] text-[#94a3b8]'
                        }`}
                      >
                        {o.label.split(' ')[0]}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <div className="text-[#8997a8] mb-1">HEADGEAR ACCESSORY</div>
                  <div className="grid grid-cols-2 gap-1">
                    {ACCESSORY_OPTIONS.map((o) => (
                      <button
                        key={o.id}
                        type="button"
                        onClick={() => updateOutfit('accessory', o.id)}
                        className={`py-1.5 px-2 border text-left cursor-pointer ${
                          loadout.outfit.accessory === o.id
                            ? 'bg-[#38bdf8]/20 border-[#38bdf8] text-[#f8fafc]'
                            : 'bg-[#121821] border-[#263140] text-[#94a3b8]'
                        }`}
                      >
                        {o.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </>
          )}

          {section === 'weapons' && (
            <>
              <div className="flex items-center justify-between border-b border-[#232d3a] pb-2">
                <div className="min-w-0">
                  <div
                    className="text-[9px] font-mono-tech font-bold tracking-wider"
                    style={{ color: glowHexCss(effectiveSpec.glowColor) }}
                  >
                    {effectiveSpec.fireRateLabel.toUpperCase()} · {effectiveSpec.specialTag.toUpperCase()}
                  </div>
                  <span className="font-display text-xs font-bold tracking-[0.16em] text-[#f8fafc] truncate block">
                    {effectiveSpec.name}
                  </span>
                </div>
                {effectiveSpec.category !== 'melee' && (
                  <button
                    type="button"
                    onClick={() =>
                      onChangeLoadout(
                        effectiveSpec.category === 'secondary'
                          ? { ...loadout, secondaryWeapon: inspectedId }
                          : { ...loadout, primaryWeapon: inspectedId }
                      )
                    }
                    className="px-2 py-1 text-[9px] font-mono-tech font-bold bg-[#38bdf8]/20 border border-[#38bdf8] text-[#bae6fd] whitespace-nowrap cursor-pointer"
                  >
                    {loadout.primaryWeapon === inspectedId ||
                    loadout.secondaryWeapon === inspectedId
                      ? 'EQUIPPED'
                      : 'EQUIP'}
                  </button>
                )}
              </div>

              {/* Effective Weapon Stats */}
              <div className="grid grid-cols-2 gap-2 text-[10px] font-mono-tech">
                <div className="bg-[#121821] border border-[#263140] p-2">
                  <div className="text-[#8997a8]">DAMAGE / PELLETS</div>
                  <div className="text-sm font-bold text-[#f8fafc] tabular-nums">
                    {effectiveSpec.damage}
                    {effectiveSpec.pellets > 1 ? ` x${effectiveSpec.pellets}` : ''}
                  </div>
                </div>
                <div className="bg-[#121821] border border-[#263140] p-2">
                  <div className="text-[#8997a8]">MAG / RELOAD</div>
                  <div className="text-sm font-bold text-[#f4b956] tabular-nums">
                    {effectiveSpec.magSize} · {effectiveSpec.reloadDuration}s
                  </div>
                </div>
              </div>

              {/* Weapon Finish Skins */}
              <div className="space-y-1.5 text-[10px] font-mono-tech">
                <div className="flex items-center justify-between text-[#8997a8]">
                  <span>WEAPON FINISH SKIN</span>
                  <span className="text-[#facc15] font-bold tabular-nums">
                    CR {profile.credits}
                  </span>
                </div>
                {skinFeedback && (
                  <div className="bg-[#172130] border border-[#38bdf8]/50 px-2 py-1 text-[9px] text-[#bae6fd]">
                    {skinFeedback}
                  </div>
                )}
                <div className="grid grid-cols-4 gap-1">
                  {WEAPON_SKINS.map((sk) => {
                    const owned = profile.unlockedSkins.includes(sk.id);
                    const canAfford = profile.credits >= sk.unlockCost;
                    const active = inspectedSkin === sk.id;
                    return (
                      <button
                        key={sk.id}
                        type="button"
                        onClick={() =>
                          owned ? updateWeaponSkin(inspectedId, sk.id) : onUnlockSkin(sk.id)
                        }
                        title={
                          owned
                            ? `${sk.label} (Unlocked)`
                            : `Unlock ${sk.label} for ${sk.unlockCost} CR`
                        }
                        className={`p-1.5 border flex flex-col items-center gap-0.5 cursor-pointer ${
                          active
                            ? 'bg-[#d49b38]/20 border-[#d49b38] text-[#f8fafc]'
                            : owned
                              ? 'bg-[#121821] border-[#263140] text-[#94a3b8] hover:border-[#4b5b70]'
                              : canAfford
                                ? 'bg-[#131a24] border-[#facc15]/45 text-[#fde047]'
                                : 'bg-[#10141c] border-[#222a36] text-[#64748b]'
                        }`}
                      >
                        <span
                          className="w-6 h-2.5 border border-white/25"
                          style={{ backgroundColor: sk.swatchCss }}
                        />
                        <span className="text-[8px] truncate w-full text-center">
                          {sk.label.split(' ')[0]}
                        </span>
                        <span className="text-[8px] font-bold">
                          {owned ? (active ? 'EQUIP' : 'OWNED') : `${sk.unlockCost} CR`}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Modular Tactical Attachments */}
              {inspectedId !== 'knife' && inspectedId !== 'rocket' && inspectedId !== 'pistol' && (
                <div className="space-y-2 text-[10px] font-mono-tech">
                  <div>
                    <div className="text-[#8997a8] mb-1">OPTIC SIGHT</div>
                    <div className="grid grid-cols-3 gap-1">
                      {OPTIC_OPTIONS.map((o) => (
                        <button
                          key={o.id}
                          type="button"
                          onClick={() => updateAttachment(inspectedId, 'optic', o.id)}
                          className={`py-1.5 px-1.5 border cursor-pointer ${
                            inspectedAtt.optic === o.id
                              ? 'bg-[#38bdf8]/20 border-[#38bdf8] text-[#f8fafc]'
                              : 'bg-[#121821] border-[#263140] text-[#94a3b8]'
                          }`}
                        >
                          {o.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <div className="text-[#8997a8] mb-1">UNDERBARREL</div>
                      <div className="grid grid-cols-2 gap-1">
                        {GRIP_OPTIONS.map((o) => (
                          <button
                            key={o.id}
                            type="button"
                            onClick={() => updateAttachment(inspectedId, 'grip', o.id)}
                            className={`py-1.5 px-1 border cursor-pointer ${
                              inspectedAtt.grip === o.id
                                ? 'bg-[#d49b38]/20 border-[#d49b38] text-[#f8fafc]'
                                : 'bg-[#121821] border-[#263140] text-[#94a3b8]'
                            }`}
                          >
                            {o.id === 'none' ? 'Standard' : 'Foregrip'}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div>
                      <div className="text-[#8997a8] mb-1">MAGAZINE</div>
                      <div className="grid grid-cols-2 gap-1">
                        {MAG_OPTIONS.map((o) => (
                          <button
                            key={o.id}
                            type="button"
                            onClick={() => updateAttachment(inspectedId, 'magazine', o.id)}
                            className={`py-1.5 px-1 border cursor-pointer ${
                              inspectedAtt.magazine === o.id
                                ? 'bg-[#d49b38]/20 border-[#d49b38] text-[#f8fafc]'
                                : 'bg-[#121821] border-[#263140] text-[#94a3b8]'
                            }`}
                          >
                            {o.id === 'standard' ? 'Std Mag' : '+25% Ext'}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  <div>
                    <div className="text-[#8997a8] mb-1">STOCK</div>
                    <div className="grid grid-cols-2 gap-1">
                      {STOCK_OPTIONS.map((o) => (
                        <button
                          key={o.id}
                          type="button"
                          onClick={() => updateAttachment(inspectedId, 'stock', o.id)}
                          className={`py-1.5 px-2 border cursor-pointer ${
                            inspectedAtt.stock === o.id
                              ? 'bg-[#38bdf8]/20 border-[#38bdf8] text-[#f8fafc]'
                              : 'bg-[#121821] border-[#263140] text-[#94a3b8]'
                          }`}
                        >
                          {o.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </>
          )}

          {section === 'inventory' && (
            <>
              <div className="flex items-center justify-between border-b border-[#232d3a] pb-2">
                <span className="font-display text-xs font-bold tracking-[0.16em] text-[#38bdf8]">
                  COMBAT CONTROLS
                </span>
                <span className="text-[10px] font-mono-tech text-[#8997a8]">
                  KEYBINDINGS
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2 text-[10px] font-mono-tech">
                {[
                  ['WASD', 'Move / Strafe'],
                  ['SHIFT', 'Tactical Sprint'],
                  ['C / CTRL', 'Crouch Cover'],
                  ['SPACE', 'Jump / Mantle'],
                  ['LMB / RMB', 'Fire / Optic ADS'],
                  ['R', 'Reload Magazine'],
                  ['V / [-]', 'Knife Melee'],
                  ['G', 'Throw Frag Grenade'],
                  ['H', 'Use Medkit (+45 HP)'],
                  ['F', 'Loot Crate / Pickup'],
                  ['1 - 0, -', '11 Weapon Slots'],
                  ['TAB / ESC', 'Scoreboard / Pause'],
                ].map(([k, desc]) => (
                  <div
                    key={k}
                    className="bg-[#121821] border border-[#252f3d] px-2 py-1.5"
                  >
                    <div className="text-[#d49b38] font-bold">{k}</div>
                    <div className="text-[#cbd5e1]">{desc}</div>
                  </div>
                ))}
              </div>
            </>
          )}

          {section === 'profile' && (
            <>
              <div className="flex items-center justify-between border-b border-[#232d3a] pb-2">
                <span className="font-display text-xs font-bold tracking-[0.16em] text-[#38bdf8]">
                  RECENT MATCHES
                </span>
                <span className="text-[10px] font-mono-tech text-[#8997a8]">
                  BEST STREAK: {profile.bestKillStreak}
                </span>
              </div>

              {profile.recentMatches.length === 0 ? (
                <div className="bg-[#121821] border border-[#263140] p-4 text-center text-[11px] font-mono-tech text-[#8997a8]">
                  No completed matches recorded yet. Deploy into Ironfront Valley to earn XP and build your service record.
                </div>
              ) : (
                <div className="space-y-1.5 font-mono-tech text-[10px]">
                  {profile.recentMatches.map((m) => (
                    <div
                      key={m.id}
                      className="bg-[#121821] border border-[#263140] px-2.5 py-2 flex items-center justify-between"
                    >
                      <div>
                        <span
                          className={`font-bold ${
                            m.winner === 'PLAYER'
                              ? 'text-[#4ade80]'
                              : m.winner === 'BOT'
                                ? 'text-[#f87171]'
                                : 'text-[#38bdf8]'
                          }`}
                        >
                          {m.winner === 'PLAYER' ? 'WIN' : m.winner === 'BOT' ? 'LOSS' : 'DRAW'}
                        </span>
                        <span className="ml-2 text-[#cbd5e1]">
                          {m.mode === 'team_deathmatch'
                            ? 'TDM'
                            : m.mode === 'duel_1v1'
                              ? '1V1'
                              : m.mode === 'battle_royale'
                                ? 'BR'
                                : 'PRACTICE'}
                        </span>
                      </div>
                      <div className="tabular-nums text-[#e2e8f0]">
                        {m.kills}K / {m.deaths}D · +{m.xpEarned} XP
                        {m.creditsEarned ? ` · +${m.creditsEarned} CR` : ''}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              <div className="border-t border-[#232d3a] pt-3 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-display text-xs font-bold tracking-[0.16em] text-[#f4b956]">
                    GLOBAL TOP-20 LEADERBOARD
                  </span>
                  <button
                    type="button"
                    onClick={onRefreshLeaderboard}
                    className="text-[10px] font-mono-tech text-[#38bdf8] hover:underline cursor-pointer"
                  >
                    {leaderboardLoading ? 'SYNCING...' : 'REFRESH'}
                  </button>
                </div>

                {leaderboard.length === 0 ? (
                  <div className="bg-[#121821] border border-[#263140] p-3 text-center text-[10px] font-mono-tech text-[#8997a8]">
                    {leaderboardLoading
                      ? 'Loading cloud standings...'
                      : 'No global records yet. Sign in with Gmail and finish a match to claim #1.'}
                  </div>
                ) : (
                  <div className="space-y-1 max-h-44 overflow-y-auto font-mono-tech text-[10px]">
                    {leaderboard.map((row, idx) => (
                      <div
                        key={row.uid}
                        className={`flex items-center justify-between px-2 py-1.5 border ${
                          authUser?.uid === row.uid
                            ? 'bg-[#d49b38]/16 border-[#d49b38] text-[#f8fafc]'
                            : 'bg-[#121821] border-[#252f3d] text-[#cbd5e1]'
                        }`}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="text-[#f4b956] font-bold w-5">
                            #{idx + 1}
                          </span>
                          <span className="truncate font-bold">{row.callsign}</span>
                          <span className="text-[9px] text-[#8997a8]">LV.{row.level}</span>
                        </div>
                        <div className="tabular-nums text-[9px] shrink-0">
                          <span className="text-[#4ade80] font-bold">{row.totalKills}K</span>
                          <span className="text-[#94a3b8] ml-1.5">{row.wins}W</span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}
        </aside>
      </div>

      {/* Bottom Quick Footer */}
      <footer className="shrink-0 flex flex-wrap items-center justify-between gap-2 bg-[#0c1016]/88 border border-[#2a3442] px-3.5 py-2 text-[10px] font-mono-tech text-[#8f9cab] backdrop-blur-sm">
        <div>
          GRAPHICS: <span className="text-[#4ade80]">{settings.quality.toUpperCase()}</span> @{' '}
          <span className="text-[#4ade80]">{Math.round(settings.renderScale * 100)}%</span> ·{' '}
          CONTROLS:{' '}
          <span className="text-[#38bdf8]">
            {isTouchMode ? 'MOBILE TOUCH' : 'MOUSE + KEYBOARD'}
          </span>
        </div>
        <div className="flex items-center gap-3">
          <span className="hidden sm:inline">
            {isTouchMode ? 'TAP DEPLOY TO START' : 'ENTER / CLICK DEPLOY TO START'}
          </span>
          {(section !== 'play' || isTouchMode) && activeMode.playable && (
            <button
              type="button"
              onClick={onDeploy}
              className="min-h-[36px] px-3.5 py-1.5 bg-[#d49b38] hover:bg-[#e5ad4a] text-[#0b0e12] font-display font-bold tracking-[0.16em] cursor-pointer"
            >
              DEPLOY NOW
            </button>
          )}
        </div>
      </footer>
    </div>
  );
}

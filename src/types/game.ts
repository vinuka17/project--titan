export type GraphicsQuality = 'low' | 'medium' | 'high' | 'ultra';

export type BotDifficulty = 'easy' | 'normal' | 'hard';

export type GameModeId =
  | 'offline_practice'
  | 'team_deathmatch'
  | 'duel_1v1'
  | 'battle_royale';

export type LobbySection =
  | 'play'
  | 'character'
  | 'weapons'
  | 'inventory'
  | 'profile';

export type WeaponId =
  | 'ar'
  | 'sniper'
  | 'shotgun'
  | 'plasma'
  | 'pistol'
  | 'minigun'
  | 'rocket'
  | 'thunderbolt'
  | 'burst'
  | 'smg'
  | 'knife';

export type FireMode =
  | 'AUTO'
  | 'SEMI'
  | 'BURST'
  | 'PUMP'
  | 'BOLT'
  | 'ROCKET'
  | 'MELEE';

export type CharacterId = 'vanguard' | 'spectre' | 'titan' | 'apex';

export type HelmetStyle = 'ballistic' | 'exo_visor' | 'recon_cap' | 'breacher';
export type JacketStyle = 'olive_rig' | 'cobalt_plate' | 'desert_parka' | 'obsidian_ops';
export type TrousersStyle = 'olive_cargo' | 'coyote_tan' | 'urban_slate' | 'woodland';
export type BootsStyle = 'combat_black' | 'desert_suede' | 'steel_gunmetal';
export type BackpackStyle = 'assault_light' | 'comms_rig' | 'heavy_ruck';
export type AccessoryStyle = 'none' | 'nvg_mount' | 'goggles' | 'headset';

export interface OutfitLoadout {
  helmet: HelmetStyle;
  jacket: JacketStyle;
  trousers: TrousersStyle;
  boots: BootsStyle;
  backpack: BackpackStyle;
  accessory: AccessoryStyle;
}

export type WeaponSkinId =
  | 'standard'
  | 'cobalt_neon'
  | 'violet_plasma'
  | 'ember_core'
  | 'plasma_cyan'
  | 'acid_bio'
  | 'magenta_rush'
  | 'titan_gold';

export type OpticAttachment = 'standard' | 'holo' | 'scope2x';
export type GripAttachment = 'none' | 'foregrip';
export type MagAttachment = 'standard' | 'extended';
export type StockAttachment = 'standard' | 'tactical';

export interface WeaponAttachmentLoadout {
  optic: OpticAttachment;
  grip: GripAttachment;
  magazine: MagAttachment;
  stock: StockAttachment;
}

export interface PlayerLoadout {
  characterId: CharacterId;
  outfit: OutfitLoadout;
  primaryWeapon: WeaponId;
  secondaryWeapon: WeaponId;
  meleeWeapon: 'knife';
  weaponSkins: Partial<Record<WeaponId, WeaponSkinId>>;
  weaponAttachments: Partial<Record<WeaponId, WeaponAttachmentLoadout>>;
  inspectedWeapon: WeaponId;
}

export interface MatchHistoryItem {
  id: string;
  mode: GameModeId;
  winner: 'PLAYER' | 'BOT' | 'DRAW';
  kills: number;
  deaths: number;
  headshots: number;
  accuracy: number;
  xpEarned: number;
  creditsEarned?: number;
  timestamp: number;
}

export interface PlayerProfile {
  callsign: string;
  xp: number;
  level: number;
  credits: number;
  matchesPlayed: number;
  wins: number;
  totalKills: number;
  totalDeaths: number;
  totalHeadshots: number;
  bestKillStreak: number;
  unlockedSkins: WeaponSkinId[];
  recentMatches: MatchHistoryItem[];
}

export interface LeaderboardEntry {
  uid: string;
  callsign: string;
  level: number;
  wins: number;
  totalKills: number;
  totalDeaths: number;
  totalHeadshots: number;
  bestKillStreak: number;
}

export interface AuthUserState {
  uid: string;
  email: string;
  displayName: string;
  photoURL: string;
  cloudSynced: boolean;
  syncing: boolean;
}

export interface WeaponSpec {
  id: WeaponId;
  slot: number;
  category: 'primary' | 'secondary' | 'melee' | 'heavy';
  name: string;
  shortName: string;
  fireMode: FireMode;
  fireRateLabel: string;
  specialTag: string;
  glowColor: number;
  damage: number;
  pellets: number;
  fireInterval: number;
  burstCount?: number;
  burstInterval?: number;
  magSize: number;
  maxReserve: number;
  reloadDuration: number;
  adsFovRatio: number;
  hipSpread: number;
  adsSpread: number;
  recoilKick: number;
  recoilPitch: number;
  recoilYaw: number;
  projectileSpeed?: number;
  splashRadius?: number;
  meleeRange?: number;
  moveSpeedMult?: number;
  chainLightningRange?: number;
  chainLightningDamage?: number;
  isEnergyShot?: boolean;
  isDualWield?: boolean;
  isSpinningBarrel?: boolean;
  flashScale: number;
  flashColor: number;
  switchDuration: number;
}

export interface GraphicsSettings {
  quality: GraphicsQuality;
  renderScale: number;
  fov: number;
  sensitivity: number;
  crosshairColor: string;
  muted: boolean;
  mobileControls: 'auto' | 'on' | 'off';
  showStats: boolean;
  botDifficulty: BotDifficulty;
  botCount: number;
  gameMode: GameModeId;
}

export interface AABBCollider {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
  id?: string;
}

export interface RampCollider {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  axis: 'x' | 'z';
  yStart: number;
  yEnd: number;
}

export interface JumpPadVolume {
  x: number;
  y: number;
  z: number;
  radius: number;
  boostY: number;
  boostHorizX: number;
  boostHorizZ: number;
}

export interface SpawnPoint {
  x: number;
  y: number;
  z: number;
  yaw: number;
  label: string;
}

export interface ArenaBounds {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface WorldCollisionData {
  boxes: AABBCollider[];
  ramps: RampCollider[];
  jumpPads: JumpPadVolume[];
  arenaHalfExtent: number;
  arenaBounds: ArenaBounds;
}

export interface KillFeedEntry {
  id: number;
  killer: string;
  victim: string;
  weaponShort: string;
  headshot: boolean;
  killerIsPlayer: boolean;
  victimIsPlayer: boolean;
  ttl: number;
}

export interface ScoreboardRow {
  id: string;
  name: string;
  team?: 'alpha' | 'bravo';
  isPlayer: boolean;
  kills: number;
  deaths: number;
  headshots: number;
  alive: boolean;
}

export interface MatchResultSnapshot {
  mode: GameModeId;
  winner: 'PLAYER' | 'BOT' | 'DRAW';
  winnerName: string;
  playerKills: number;
  playerDeaths: number;
  playerHeadshots: number;
  alphaScore?: number;
  bravoScore?: number;
  damageDealt: number;
  shotsFired: number;
  shotsHit: number;
  accuracy: number;
  durationSec: number;
  difficulty: BotDifficulty;
  xpEarned: number;
  creditsEarned: number;
  bestKillStreak?: number;
  scoreboard: ScoreboardRow[];
}

export interface RadarBlip {
  id: string;
  x: number;
  z: number;
  team: 'alpha' | 'bravo';
}

export interface DamagePopupEvent {
  id: number;
  amount: number;
  headshot: boolean;
  xPct: number;
  yPct: number;
  ttl: number;
}

export interface SafeZoneState {
  centerX: number;
  centerZ: number;
  radius: number;
  nextRadius: number;
  phase: number;
  phaseTimer: number;
  shrinking: boolean;
  damagePerSec: number;
}

export interface RoomParticipantInfo {
  id: string;
  callsign: string;
  team: 'alpha' | 'bravo';
  ready: boolean;
  isHost: boolean;
  kills: number;
  deaths: number;
  alive: boolean;
}

export interface PublicRoomSummary {
  code: string;
  mode: GameModeId;
  hostName: string;
  playerCount: number;
  maxPlayers: number;
  status: 'lobby' | 'playing';
}

export interface MultiplayerRoomState {
  code: string;
  mode: GameModeId;
  status: 'lobby' | 'playing';
  hostId: string;
  myId: string;
  maxPlayers: number;
  players: RoomParticipantInfo[];
  safeZone?: SafeZoneState | null;
}

export interface RemotePlayerSnapshot {
  id: string;
  callsign: string;
  team: 'alpha' | 'bravo';
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  crouching: boolean;
  weaponId: WeaponId;
  health: number;
  alive: boolean;
  kills: number;
  deaths: number;
  lastFiredAt: number;
}

export interface HudSnapshot {
  weaponId: WeaponId;
  weaponName: string;
  fireMode: FireMode;
  slot: number;
  ammo: number;
  magSize: number;
  reserveAmmo: number;
  reloading: boolean;
  reloadProgress: number;
  adsFactor: number;
  sprinting: boolean;
  crouching: boolean;
  grounded: boolean;
  speed: number;
  stamina: number;
  health: number;
  maxHealth: number;
  armor: number;
  maxArmor: number;
  shield: number;
  backpackLevel: 1 | 2 | 3;
  medkits: number;
  maxMedkits: number;
  grenades: number;
  maxGrenades: number;
  lootPrompt: string | null;
  crosshairSpread: number;
  fps: number;
  pointerLocked: boolean;
  isTouchDevice: boolean;
  zoneName: string;
  pickupNotice: string | null;
  slotAmmos: number[];
  isDead: boolean;
  isEliminated: boolean;
  respawnTimer: number;
  spawnProtection: number;
  damageFlash: number;
  damageDirDeg: number;
  hitMarker: 'none' | 'body' | 'head' | 'kill';
  playerKills: number;
  playerDeaths: number;
  killStreak: number;
  killStreakLabel: string | null;
  damagePopups: DamagePopupEvent[];
  alphaScore: number;
  bravoScore: number;
  topBotKills: number;
  matchTimeRemaining: number;
  matchKillLimit: number;
  matchCountdown: number;
  matchStartBannerTimer: number;
  gameMode: GameModeId;
  killFeed: KillFeedEntry[];
  scoreboard: ScoreboardRow[];
  scoreboardOpen: boolean;
  botDifficulty: BotDifficulty;
  headingDeg: number;
  playerX: number;
  playerZ: number;
  radarBlips: RadarBlip[];
  airportBearingDeg: number;
  airportDistance: number;
  safeZone: SafeZoneState | null;
  outsideSafeZone: boolean;
  survivorsRemaining: number;
  multiplayerRoomCode: string | null;
  multiplayerOnlineCount: number;
}

export type GamePhase = 'title' | 'playing' | 'paused' | 'results';

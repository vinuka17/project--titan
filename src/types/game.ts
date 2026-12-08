export type GraphicsQuality = 'low' | 'medium' | 'high' | 'ultra';

export type BotDifficulty = 'easy' | 'normal' | 'hard';

export type WeaponId =
  | 'ar'
  | 'smg'
  | 'shotgun'
  | 'sniper'
  | 'rocket'
  | 'pistol'
  | 'burst'
  | 'dmr';

export type FireMode = 'AUTO' | 'SEMI' | 'BURST' | 'PUMP' | 'BOLT' | 'ROCKET';

export interface WeaponSpec {
  id: WeaponId;
  slot: number;
  name: string;
  shortName: string;
  fireMode: FireMode;
  damage: number;
  pellets: number;
  fireInterval: number; // seconds between shots (or burst start)
  burstCount?: number;
  burstInterval?: number;
  magSize: number;
  maxReserve: number;
  reloadDuration: number;
  adsFovRatio: number; // multiplier on base FOV
  hipSpread: number;
  adsSpread: number;
  recoilKick: number;
  recoilPitch: number;
  recoilYaw: number;
  projectileSpeed?: number; // set for rocket launcher
  splashRadius?: number;
  flashScale: number;
  flashColor: number;
  switchDuration: number;
}

export interface GraphicsSettings {
  quality: GraphicsQuality;
  renderScale: number;
  fov: number;
  sensitivity: number;
  muted: boolean;
  mobileControls: 'auto' | 'on' | 'off';
  showStats: boolean;
  botDifficulty: BotDifficulty;
  botCount: number;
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
  isPlayer: boolean;
  kills: number;
  deaths: number;
  headshots: number;
  alive: boolean;
}

export interface MatchResultSnapshot {
  winner: 'PLAYER' | 'BOT' | 'DRAW';
  winnerName: string;
  playerKills: number;
  playerDeaths: number;
  playerHeadshots: number;
  shotsFired: number;
  shotsHit: number;
  accuracy: number;
  durationSec: number;
  difficulty: BotDifficulty;
  scoreboard: ScoreboardRow[];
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
  grounded: boolean;
  speed: number;
  stamina: number;
  health: number;
  maxHealth: number;
  armor: number;
  maxArmor: number;
  shield: number;
  crosshairSpread: number;
  fps: number;
  pointerLocked: boolean;
  isTouchDevice: boolean;
  zoneName: string;
  pickupNotice: string | null;
  slotAmmos: number[];
  isDead: boolean;
  respawnTimer: number;
  spawnProtection: number;
  damageFlash: number;
  damageDirDeg: number;
  hitMarker: 'none' | 'body' | 'head' | 'kill';
  playerKills: number;
  playerDeaths: number;
  topBotKills: number;
  matchTimeRemaining: number;
  matchKillLimit: number;
  killFeed: KillFeedEntry[];
  scoreboard: ScoreboardRow[];
  scoreboardOpen: boolean;
  botDifficulty: BotDifficulty;
  headingDeg: number;
  airportBearingDeg: number;
  airportDistance: number;
}

export type GamePhase = 'title' | 'playing' | 'paused' | 'results';

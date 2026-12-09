import type {
  GraphicsSettings,
  MatchResultSnapshot,
  PlayerLoadout,
  PlayerProfile,
  WeaponAttachmentLoadout,
  WeaponId,
  WeaponSkinId,
} from '../types/game';
import {
  CHARACTER_PRESETS,
  DEFAULT_ATTACHMENTS,
  getCharacterPreset,
  WEAPON_SKINS,
} from './CharacterDefinitions';
import { WEAPON_SPECS } from './WeaponDefinitions';

const STORAGE_SETTINGS = 'ironfront_settings_v2';
const STORAGE_LOADOUT = 'ironfront_loadout_v2';
const STORAGE_PROFILE = 'ironfront_profile_v2';

const LEGACY_WEAPON_MAP: Record<string, WeaponId> = {
  dmr: 'plasma',
};

const LEGACY_SKIN_MAP: Record<string, WeaponSkinId> = {
  coyote: 'ember_core',
  cobalt: 'cobalt_neon',
  hazard: 'titan_gold',
  crimson: 'magenta_rush',
};

function normalizeWeaponId(raw: unknown, fallback: WeaponId): WeaponId {
  if (typeof raw !== 'string') return fallback;
  const mapped = LEGACY_WEAPON_MAP[raw] ?? raw;
  return mapped in WEAPON_SPECS ? (mapped as WeaponId) : fallback;
}

function normalizeSkinId(raw: unknown): WeaponSkinId {
  if (typeof raw !== 'string') return 'standard';
  const mapped = LEGACY_SKIN_MAP[raw] ?? raw;
  return WEAPON_SKINS.some((s) => s.id === mapped)
    ? (mapped as WeaponSkinId)
    : 'standard';
}

export const DEFAULT_GRAPHICS_SETTINGS: GraphicsSettings = {
  quality: 'low',
  renderScale: 0.7,
  fov: 78,
  sensitivity: 1.0,
  muted: false,
  mobileControls: 'auto',
  showStats: true,
  botDifficulty: 'normal',
  botCount: 2,
  gameMode: 'offline_practice',
  crosshairColor: '#f8fafc',
};

export const DEFAULT_LOADOUT: PlayerLoadout = {
  characterId: 'vanguard',
  outfit: { ...CHARACTER_PRESETS[0].defaultOutfit },
  primaryWeapon: 'ar',
  secondaryWeapon: 'pistol',
  meleeWeapon: 'knife',
  weaponSkins: {
    ar: 'standard',
    sniper: 'standard',
    shotgun: 'standard',
    plasma: 'standard',
    pistol: 'standard',
    minigun: 'standard',
    rocket: 'standard',
    thunderbolt: 'standard',
    burst: 'standard',
    smg: 'standard',
    knife: 'standard',
  },
  weaponAttachments: {},
  inspectedWeapon: 'ar',
};

export const DEFAULT_PROFILE: PlayerProfile = {
  callsign: 'OPERATOR-01',
  xp: 0,
  level: 1,
  credits: 200,
  matchesPlayed: 0,
  wins: 0,
  totalKills: 0,
  totalDeaths: 0,
  totalHeadshots: 0,
  bestKillStreak: 0,
  unlockedSkins: ['standard'],
  recentMatches: [],
};

export function xpForNextLevel(level: number): number {
  return 250 + (level - 1) * 150;
}

export function getRankTitle(level: number): string {
  if (level >= 20) return 'BRIGADIER';
  if (level >= 15) return 'COLONEL';
  if (level >= 10) return 'MAJOR';
  if (level >= 7) return 'CAPTAIN';
  if (level >= 4) return 'SERGEANT';
  if (level >= 2) return 'CORPORAL';
  return 'PRIVATE';
}

export function loadStoredSettings(): GraphicsSettings {
  try {
    const raw = localStorage.getItem(STORAGE_SETTINGS);
    if (!raw) return { ...DEFAULT_GRAPHICS_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<GraphicsSettings>;
    return { ...DEFAULT_GRAPHICS_SETTINGS, ...parsed };
  } catch {
    return { ...DEFAULT_GRAPHICS_SETTINGS };
  }
}

export function saveStoredSettings(s: GraphicsSettings): void {
  try {
    localStorage.setItem(STORAGE_SETTINGS, JSON.stringify(s));
  } catch {
    // Ignore quota errors
  }
}

export function sanitizeLoadout(raw?: Partial<PlayerLoadout>): PlayerLoadout {
  const parsed = raw ?? {};
  const preset = getCharacterPreset(parsed.characterId ?? 'vanguard');
  const nextSkins: Partial<Record<WeaponId, WeaponSkinId>> = {
    ...DEFAULT_LOADOUT.weaponSkins,
  };
  if (parsed.weaponSkins) {
    for (const [k, v] of Object.entries(parsed.weaponSkins)) {
      const wid = normalizeWeaponId(k, 'ar');
      nextSkins[wid] = normalizeSkinId(v);
    }
  }
  const nextAttachments: Partial<Record<WeaponId, WeaponAttachmentLoadout>> = {};
  if (parsed.weaponAttachments) {
    for (const [k, v] of Object.entries(parsed.weaponAttachments)) {
      const wid = normalizeWeaponId(k, 'ar');
      if (v) nextAttachments[wid] = v;
    }
  }

  return {
    ...DEFAULT_LOADOUT,
    ...parsed,
    primaryWeapon: normalizeWeaponId(parsed.primaryWeapon, 'ar'),
    secondaryWeapon: normalizeWeaponId(parsed.secondaryWeapon, 'pistol'),
    inspectedWeapon: normalizeWeaponId(parsed.inspectedWeapon, 'ar'),
    meleeWeapon: 'knife',
    outfit: { ...preset.defaultOutfit, ...(parsed.outfit ?? {}) },
    weaponSkins: nextSkins,
    weaponAttachments: nextAttachments,
  };
}

export function loadStoredLoadout(): PlayerLoadout {
  try {
    const raw = localStorage.getItem(STORAGE_LOADOUT);
    if (!raw) return { ...DEFAULT_LOADOUT, outfit: { ...DEFAULT_LOADOUT.outfit } };
    const parsed = JSON.parse(raw) as Partial<PlayerLoadout>;
    return sanitizeLoadout(parsed);
  } catch {
    return { ...DEFAULT_LOADOUT, outfit: { ...DEFAULT_LOADOUT.outfit } };
  }
}

export function saveStoredLoadout(l: PlayerLoadout): void {
  try {
    localStorage.setItem(STORAGE_LOADOUT, JSON.stringify(l));
  } catch {
    // Ignore quota errors
  }
}

export function sanitizeProfile(raw?: Partial<PlayerProfile>): PlayerProfile {
  const parsed = raw ?? {};
  const unlocked = Array.isArray(parsed.unlockedSkins)
    ? parsed.unlockedSkins.map((s) => normalizeSkinId(s))
    : [];
  const mergedSkins = Array.from(new Set<WeaponSkinId>(['standard', ...unlocked]));
  return {
    ...DEFAULT_PROFILE,
    ...parsed,
    callsign:
      typeof parsed.callsign === 'string' && parsed.callsign.trim().length > 0
        ? parsed.callsign.trim().slice(0, 16)
        : DEFAULT_PROFILE.callsign,
    credits:
      typeof parsed.credits === 'number' && Number.isFinite(parsed.credits)
        ? Math.max(0, Math.floor(parsed.credits))
        : DEFAULT_PROFILE.credits,
    unlockedSkins: mergedSkins,
    recentMatches: Array.isArray(parsed.recentMatches)
      ? parsed.recentMatches.slice(0, 8)
      : [],
  };
}

export function loadStoredProfile(): PlayerProfile {
  try {
    const raw = localStorage.getItem(STORAGE_PROFILE);
    if (!raw) return { ...DEFAULT_PROFILE, unlockedSkins: ['standard'], recentMatches: [] };
    const parsed = JSON.parse(raw) as Partial<PlayerProfile>;
    return sanitizeProfile(parsed);
  } catch {
    return { ...DEFAULT_PROFILE, unlockedSkins: ['standard'], recentMatches: [] };
  }
}

export function saveStoredProfile(p: PlayerProfile): void {
  try {
    localStorage.setItem(STORAGE_PROFILE, JSON.stringify(p));
  } catch {
    // Ignore quota errors
  }
}

export function recordMatchIntoProfile(
  profile: PlayerProfile,
  result: MatchResultSnapshot
): PlayerProfile {
  let xp = profile.xp + result.xpEarned;
  let level = profile.level;
  while (xp >= xpForNextLevel(level)) {
    xp -= xpForNextLevel(level);
    level++;
  }

  const next: PlayerProfile = {
    ...profile,
    xp,
    level,
    credits: profile.credits + (result.creditsEarned ?? 0),
    matchesPlayed: profile.matchesPlayed + 1,
    wins: profile.wins + (result.winner === 'PLAYER' ? 1 : 0),
    totalKills: profile.totalKills + result.playerKills,
    totalDeaths: profile.totalDeaths + result.playerDeaths,
    totalHeadshots: profile.totalHeadshots + result.playerHeadshots,
    bestKillStreak: Math.max(
      profile.bestKillStreak,
      result.bestKillStreak ?? result.playerKills
    ),
    recentMatches: [
      {
        id: `${Date.now()}`,
        mode: result.mode,
        winner: result.winner,
        kills: result.playerKills,
        deaths: result.playerDeaths,
        headshots: result.playerHeadshots,
        accuracy: result.accuracy,
        xpEarned: result.xpEarned,
        creditsEarned: result.creditsEarned,
        timestamp: Date.now(),
      },
      ...profile.recentMatches,
    ].slice(0, 8),
  };
  saveStoredProfile(next);
  return next;
}

export function unlockWeaponSkin(
  profile: PlayerProfile,
  skinId: WeaponSkinId
): { ok: boolean; profile: PlayerProfile; reason?: string } {
  if (profile.unlockedSkins.includes(skinId)) {
    return { ok: true, profile };
  }
  const spec = WEAPON_SKINS.find((s) => s.id === skinId);
  if (!spec) {
    return { ok: false, profile, reason: 'Unknown skin' };
  }
  if (profile.credits < spec.unlockCost) {
    return { ok: false, profile, reason: 'Insufficient Titan Credits' };
  }
  const next: PlayerProfile = {
    ...profile,
    credits: profile.credits - spec.unlockCost,
    unlockedSkins: [...profile.unlockedSkins, skinId],
  };
  saveStoredProfile(next);
  return { ok: true, profile: next };
}

export function getWeaponSkin(loadout: PlayerLoadout, weaponId: WeaponId): WeaponSkinId {
  return normalizeSkinId(loadout.weaponSkins[weaponId] ?? 'standard');
}

export function getWeaponAttachments(
  loadout: PlayerLoadout,
  weaponId: WeaponId
): WeaponAttachmentLoadout {
  return { ...DEFAULT_ATTACHMENTS, ...(loadout.weaponAttachments[weaponId] ?? {}) };
}

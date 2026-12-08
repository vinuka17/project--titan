import type { BotDifficulty, SpawnPoint, WeaponId } from '../types/game';
import { WEAPON_SPECS } from './WeaponDefinitions';

export const MAX_HEALTH = 100;
export const MAX_ARMOR = 100;
export const SPAWN_PROTECTION_SEC = 2.5;
export const RESPAWN_DELAY_SEC = 3.0;
export const MATCH_DURATION_SEC = 300; // 5-minute tactical match
export const MATCH_KILL_LIMIT = 20;

export interface BotDifficultyTuning {
  difficulty: BotDifficulty;
  sightRange: number;
  aimSpread: number;
  reactionDelay: number;
  burstDuration: number;
  burstPause: number;
  speedMultiplier: number;
  headshotChance: number;
  strafeRate: number;
  damageMultiplier: number;
}

export function resolveBotDifficultyTuning(
  difficulty: BotDifficulty
): BotDifficultyTuning {
  switch (difficulty) {
    case 'easy':
      return {
        difficulty: 'easy',
        sightRange: 44,
        aimSpread: 0.115,
        reactionDelay: 0.56,
        burstDuration: 0.52,
        burstPause: 0.95,
        speedMultiplier: 0.78,
        headshotChance: 0.06,
        strafeRate: 0.85,
        damageMultiplier: 0.62,
      };
    case 'hard':
      return {
        difficulty: 'hard',
        sightRange: 86,
        aimSpread: 0.024,
        reactionDelay: 0.14,
        burstDuration: 1.05,
        burstPause: 0.3,
        speedMultiplier: 1.05,
        headshotChance: 0.26,
        strafeRate: 1.8,
        damageMultiplier: 1.0,
      };
    case 'normal':
    default:
      return {
        difficulty: 'normal',
        sightRange: 64,
        aimSpread: 0.056,
        reactionDelay: 0.3,
        burstDuration: 0.8,
        burstPause: 0.52,
        speedMultiplier: 0.94,
        headshotChance: 0.14,
        strafeRate: 1.35,
        damageMultiplier: 0.85,
      };
  }
}

export function getWeaponHitDamage(
  weaponId: WeaponId,
  isHeadshot: boolean
): number {
  const base = WEAPON_SPECS[weaponId].damage;
  if (!isHeadshot) return base;
  if (weaponId === 'shotgun') return Math.round(base * 1.45);
  if (weaponId === 'rocket') return Math.round(base * 1.25);
  return Math.round(base * 1.85);
}

export function applyArmorDamage(
  health: number,
  armor: number,
  incomingDamage: number
): {
  health: number;
  armor: number;
  armorAbsorbed: number;
  hpLost: number;
  killed: boolean;
} {
  if (incomingDamage <= 0 || health <= 0) {
    return {
      health: Math.max(0, health),
      armor: Math.max(0, armor),
      armorAbsorbed: 0,
      hpLost: 0,
      killed: health <= 0,
    };
  }

  const armorAbsorbed =
    armor > 0 ? Math.min(armor, incomingDamage * 0.52) : 0;
  const hpDamage = incomingDamage - armorAbsorbed;
  const nextArmor = Math.max(0, armor - armorAbsorbed);
  const nextHealth = Math.max(0, health - hpDamage);

  return {
    health: Math.round(nextHealth * 10) / 10,
    armor: Math.round(nextArmor * 10) / 10,
    armorAbsorbed,
    hpLost: health - nextHealth,
    killed: nextHealth <= 0,
  };
}

export function pickSafeSpawnPoint(
  spawnPoints: SpawnPoint[],
  threatPositions: ReadonlyArray<{ x: number; z: number }>,
  minSafeDistance = 26
): SpawnPoint {
  if (spawnPoints.length === 0) {
    return { x: 0, y: 0, z: 74, yaw: 0, label: 'ALPHA FOB' };
  }
  if (threatPositions.length === 0) {
    return spawnPoints[0];
  }

  let bestSafe: SpawnPoint[] = [];
  let farthestPoint = spawnPoints[0];
  let farthestDistSq = -1;

  for (const sp of spawnPoints) {
    let minD2 = Infinity;
    for (const threat of threatPositions) {
      const dx = sp.x - threat.x;
      const dz = sp.z - threat.z;
      const d2 = dx * dx + dz * dz;
      if (d2 < minD2) minD2 = d2;
    }
    if (minD2 > farthestDistSq) {
      farthestDistSq = minD2;
      farthestPoint = sp;
    }
    if (minD2 >= minSafeDistance * minSafeDistance) {
      bestSafe.push(sp);
    }
  }

  if (bestSafe.length > 0) {
    const idx = Math.floor(Math.random() * bestSafe.length);
    return bestSafe[idx];
  }
  return farthestPoint;
}

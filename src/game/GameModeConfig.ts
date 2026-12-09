import type { GameModeId } from '../types/game';

export interface GameModeDefinition {
  id: GameModeId;
  name: string;
  shortLabel: string;
  playable: boolean;
  supportsOnline: boolean;
  statusText: string;
  playerFormat: string;
  summary: string;
  rules: string[];
}

export const GAME_MODES: GameModeDefinition[] = [
  {
    id: 'offline_practice',
    name: 'OFFLINE PRACTICE',
    shortLabel: 'SOLO BOT ARENA',
    playable: true,
    supportsOnline: false,
    statusText: 'READY TO DEPLOY',
    playerFormat: '1 vs 1-5 AI Bots',
    summary:
      'Solo tactical combat across Ironfront Valley against adaptive AI soldiers with all 10 futuristic weapons, supply crates, and score-limit victory.',
    rules: [
      'First to 20 eliminations or highest score in 5:00 wins',
      'All 10 futuristic weapons + Twin Vipers + Ka-Bar Melee',
      'Dynamic supply crates, armor tiers, and Titan Credit rewards',
    ],
  },
  {
    id: 'team_deathmatch',
    name: 'TEAM DEATHMATCH',
    shortLabel: 'SQUAD TDM · ONLINE / BOTS',
    playable: true,
    supportsOnline: true,
    statusText: 'ONLINE + BOT SQUADS READY',
    playerFormat: 'Alpha Squad vs Bravo Squad',
    summary:
      'Fight with Alpha Squad against Bravo Squad either in an Online Room with friends or alongside AI teammates with full team color uniforms.',
    rules: [
      'Alpha Squad (Blue) vs Bravo Squad (Red) with enemy outlines',
      'First squad to 25 eliminations or highest team score wins',
      'Create/Join Room Code to play online or Deploy Solo vs Bots',
    ],
  },
  {
    id: 'duel_1v1',
    name: '1V1 ARENA DUEL',
    shortLabel: '2P VERSUS · ONLINE / BOT',
    playable: true,
    supportsOnline: true,
    statusText: 'ONLINE + 1V1 BOT READY',
    playerFormat: '2 Combatants · First to 10',
    summary:
      'High-intensity 1v1 showdown across the bright container yard. Challenge a friend via Room Code or duel an elite AI rival immediately.',
    rules: [
      'Pure 1v1 combat — first operator to 10 eliminations wins',
      'Live WebSocket Room sync when playing with a friend',
      'Full 10-weapon sci-fi arsenal & fast respawns',
    ],
  },
  {
    id: 'battle_royale',
    name: 'BATTLE ROYALE',
    shortLabel: 'SHRINKING SAFE ZONE · ONLINE / BOTS',
    playable: true,
    supportsOnline: true,
    statusText: 'LIVE SAFE ZONE PROTOCOL',
    playerFormat: 'Last Survivor Standing',
    summary:
      'Single-life survival across Ironfront Valley. Scavenge futuristic firepower, dodge the shrinking energy Safe Zone dome, and be the last operator alive.',
    rules: [
      'Single-life elimination — last player standing takes victory',
      'Shrinking 3D Energy Safe Zone deals damage outside the ring',
      'Play Solo vs Survival Bots or host an Online Battle Royale Room',
    ],
  },
];

export function getGameModeDef(id: GameModeId): GameModeDefinition {
  return GAME_MODES.find((m) => m.id === id) ?? GAME_MODES[0];
}

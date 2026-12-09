/// <reference types="node" />
import express from 'express';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer, type WebSocket } from 'ws';
import type {
  GameModeId,
  MultiplayerRoomState,
  PublicRoomSummary,
  RemotePlayerSnapshot,
  SafeZoneState,
  SpawnPoint,
  WeaponId,
} from './src/types/game';

const MAX_HEALTH = 100;
const MAX_ARMOR = 100;

const WEAPON_SHORT_NAMES: Record<WeaponId, string> = {
  ar: 'PHANTOM AR',
  sniper: 'VIPER SNIPER',
  shotgun: 'THUNDER SG',
  plasma: 'PLASMA BLASTER',
  pistol: 'TWIN VIPERS',
  minigun: 'TITAN MINIGUN',
  rocket: 'ROCKET X',
  thunderbolt: 'THUNDERBOLT',
  burst: 'BURST DEMON',
  smg: 'SHADOW SMG',
  knife: 'KNIFE',
};

const WEAPON_BASE_DAMAGE: Record<WeaponId, number> = {
  ar: 24,
  sniper: 95,
  shotgun: 15,
  plasma: 32,
  pistol: 17,
  minigun: 12,
  rocket: 85,
  thunderbolt: 28,
  burst: 22,
  smg: 18,
  knife: 62,
};

function getWeaponHitDamage(weaponId: WeaponId, isHeadshot: boolean): number {
  const base = WEAPON_BASE_DAMAGE[weaponId] ?? 24;
  if (!isHeadshot) return base;
  if (weaponId === 'shotgun') return Math.round(base * 1.45);
  if (weaponId === 'rocket') return Math.round(base * 1.25);
  return Math.round(base * 1.85);
}

function applyArmorDamage(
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

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const SPAWN_PRESETS: SpawnPoint[] = [
  { x: 0, y: 0, z: 74, yaw: 0, label: 'ALPHA FOB' },
  { x: 0, y: 0, z: -74, yaw: Math.PI, label: 'BRAVO FOB' },
  { x: -115, y: 0, z: 32, yaw: -Math.PI / 2, label: 'CARGO DEPOT' },
  { x: 112, y: 0, z: -28, yaw: Math.PI / 2, label: 'AIRFIELD HANGAR' },
  { x: 46, y: 0, z: 54, yaw: Math.PI * 0.25, label: 'MILITARY BASE' },
  { x: -64, y: 0, z: -56, yaw: -Math.PI * 0.75, label: 'NORTH RADAR' },
  { x: 88, y: 0, z: 62, yaw: Math.PI * 0.35, label: 'FUEL DEPOT' },
  { x: -95, y: 0, z: -22, yaw: -Math.PI * 0.45, label: 'CONTAINER YARD' },
];

const BR_PHASES = [
  { holdSec: 16, shrinkSec: 18, targetRadius: 96, damagePerSec: 4 },
  { holdSec: 12, shrinkSec: 16, targetRadius: 58, damagePerSec: 8 },
  { holdSec: 10, shrinkSec: 14, targetRadius: 28, damagePerSec: 13 },
  { holdSec: 8, shrinkSec: 12, targetRadius: 10, damagePerSec: 20 },
];

interface ServerPlayer {
  id: string;
  ws: WebSocket;
  callsign: string;
  team: 'alpha' | 'bravo';
  ready: boolean;
  roomCode: string | null;
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  crouching: boolean;
  weaponId: WeaponId;
  health: number;
  armor: number;
  alive: boolean;
  kills: number;
  deaths: number;
  spawnProtection: number;
  respawnTimer: number;
  lastFiredAt: number;
  zoneDamageCarry: number;
}

interface ServerRoom {
  code: string;
  mode: GameModeId;
  status: 'lobby' | 'playing';
  hostId: string;
  maxPlayers: number;
  killLimit: number;
  players: Map<string, ServerPlayer>;
  safeZone: SafeZoneState | null;
  brPhaseIndex: number;
  brStartRadius: number;
}

const clients = new Map<WebSocket, ServerPlayer>();
const rooms = new Map<string, ServerRoom>();
let nextPlayerSeq = 1;

function sendJson(ws: WebSocket, payload: unknown): void {
  if (ws.readyState === ws.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

function generateRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  for (let attempt = 0; attempt < 20; attempt++) {
    let code = '';
    for (let i = 0; i < 6; i++) {
      code += chars[Math.floor(Math.random() * chars.length)];
    }
    if (!rooms.has(code)) return code;
  }
  return `T${Date.now().toString(36).toUpperCase().slice(-5)}`;
}

function getRoomMaxPlayers(mode: GameModeId): number {
  if (mode === 'duel_1v1') return 2;
  if (mode === 'battle_royale') return 12;
  return 8;
}

function getRoomKillLimit(mode: GameModeId): number {
  if (mode === 'duel_1v1') return 10;
  if (mode === 'team_deathmatch') return 25;
  return 20;
}

function sanitizeMode(raw: unknown): GameModeId {
  if (
    raw === 'team_deathmatch' ||
    raw === 'duel_1v1' ||
    raw === 'battle_royale' ||
    raw === 'offline_practice'
  ) {
    return raw;
  }
  return 'team_deathmatch';
}

function sanitizeCallsign(raw: unknown, fallback: string): string {
  if (typeof raw !== 'string') return fallback;
  const cleaned = raw.trim().toUpperCase().replace(/[^A-Z0-9 _-]/g, '').slice(0, 16);
  return cleaned.length > 0 ? cleaned : fallback;
}

function serializeRoomForPlayer(
  room: ServerRoom,
  viewerId: string
): MultiplayerRoomState {
  return {
    code: room.code,
    mode: room.mode,
    status: room.status,
    hostId: room.hostId,
    myId: viewerId,
    maxPlayers: room.maxPlayers,
    players: Array.from(room.players.values()).map((p) => ({
      id: p.id,
      callsign: p.callsign,
      team: p.team,
      ready: p.ready,
      isHost: p.id === room.hostId,
      kills: p.kills,
      deaths: p.deaths,
      alive: p.alive,
    })),
    safeZone: room.safeZone,
  };
}

function getRoomPublicSummaryList(): PublicRoomSummary[] {
  const list: PublicRoomSummary[] = [];
  for (const r of rooms.values()) {
    const host = r.players.get(r.hostId);
    list.push({
      code: r.code,
      mode: r.mode,
      hostName: host?.callsign ?? 'COMMANDER',
      playerCount: r.players.size,
      maxPlayers: r.maxPlayers,
      status: r.status,
    });
  }
  return list;
}

function broadcastRoomList(): void {
  const summary = getRoomPublicSummaryList();
  for (const p of clients.values()) {
    sendJson(p.ws, {
      type: 'room:list',
      rooms: summary,
      onlineCount: clients.size,
    });
  }
}

function broadcastRoomState(room: ServerRoom): void {
  for (const p of room.players.values()) {
    sendJson(p.ws, {
      type: 'room:state',
      room: serializeRoomForPlayer(room, p.id),
    });
  }
}

function initRoomMatchState(room: ServerRoom): void {
  room.status = 'playing';
  room.brPhaseIndex = 0;
  room.brStartRadius = 145;
  if (room.mode === 'battle_royale') {
    room.safeZone = {
      centerX: 16,
      centerZ: 0,
      radius: 145,
      nextRadius: BR_PHASES[0].targetRadius,
      phase: 1,
      phaseTimer: BR_PHASES[0].holdSec,
      shrinking: false,
      damagePerSec: BR_PHASES[0].damagePerSec,
    };
  } else {
    room.safeZone = null;
  }

  const list = Array.from(room.players.values());
  list.forEach((p, idx) => {
    const sp = SPAWN_PRESETS[idx % SPAWN_PRESETS.length];
    p.x = sp.x;
    p.y = sp.y;
    p.z = sp.z;
    p.yaw = sp.yaw;
    p.pitch = 0;
    p.crouching = false;
    p.health = MAX_HEALTH;
    p.armor = MAX_ARMOR;
    p.alive = true;
    p.kills = 0;
    p.deaths = 0;
    p.spawnProtection = 2.5;
    p.respawnTimer = 0;
    p.zoneDamageCarry = 0;
  });
}

function finishRoomMatch(
  room: ServerRoom,
  winnerName: string,
  winnerId: string | null,
  reason: string
): void {
  if (room.status !== 'playing') return;
  room.status = 'lobby';
  for (const p of room.players.values()) {
    p.ready = p.id === room.hostId;
  }
  const standings = Array.from(room.players.values()).map((p) => ({
    id: p.id,
    callsign: p.callsign,
    team: p.team,
    kills: p.kills,
    deaths: p.deaths,
    alive: p.alive,
  }));
  for (const p of room.players.values()) {
    sendJson(p.ws, {
      type: 'match:ended',
      winnerName,
      winnerId,
      reason,
      standings,
    });
  }
  broadcastRoomState(room);
  broadcastRoomList();
}

function checkModeWinCondition(room: ServerRoom): void {
  if (room.status !== 'playing') return;
  const players = Array.from(room.players.values());
  if (room.mode === 'battle_royale') {
    if (players.length >= 2) {
      const alivePlayers = players.filter((p) => p.alive);
      if (alivePlayers.length <= 1) {
        const champ = alivePlayers[0] ?? players[0];
        finishRoomMatch(
          room,
          champ ? champ.callsign : 'SURVIVOR',
          champ ? champ.id : null,
          'LAST SURVIVOR STANDING'
        );
      }
    }
    return;
  }

  if (room.mode === 'team_deathmatch') {
    let alphaKills = 0;
    let bravoKills = 0;
    for (const p of players) {
      if (p.team === 'alpha') alphaKills += p.kills;
      else bravoKills += p.kills;
    }
    if (alphaKills >= room.killLimit) {
      finishRoomMatch(room, 'ALPHA SQUAD', null, 'SQUAD KILL LIMIT REACHED');
    } else if (bravoKills >= room.killLimit) {
      finishRoomMatch(room, 'BRAVO SQUAD', null, 'SQUAD KILL LIMIT REACHED');
    }
    return;
  }

  for (const p of players) {
    if (p.kills >= room.killLimit) {
      finishRoomMatch(room, p.callsign, p.id, 'ELIMINATION TARGET REACHED');
      return;
    }
  }
}

function leaveCurrentRoom(player: ServerPlayer): void {
  if (!player.roomCode) return;
  const room = rooms.get(player.roomCode);
  player.roomCode = null;
  if (!room) return;
  room.players.delete(player.id);
  if (room.players.size === 0) {
    rooms.delete(room.code);
  } else {
    if (room.hostId === player.id) {
      const nextHost = room.players.values().next().value as ServerPlayer | undefined;
      if (nextHost) {
        room.hostId = nextHost.id;
        nextHost.ready = true;
      }
    }
    if (
      room.status === 'playing' &&
      room.mode === 'battle_royale' &&
      room.players.size === 1
    ) {
      const last = room.players.values().next().value as ServerPlayer | undefined;
      finishRoomMatch(
        room,
        last?.callsign ?? 'SURVIVOR',
        last?.id ?? null,
        'OPPONENTS DISCONNECTED'
      );
    } else {
      broadcastRoomState(room);
    }
  }
  broadcastRoomList();
}

function handleDamageToServerPlayer(
  room: ServerRoom,
  victim: ServerPlayer,
  rawDamage: number,
  attacker: ServerPlayer | null,
  weaponId: WeaponId,
  isHeadshot: boolean
): void {
  if (!victim.alive || victim.spawnProtection > 0 || rawDamage <= 0) return;

  const res = applyArmorDamage(victim.health, victim.armor, rawDamage);
  victim.health = res.health;
  victim.armor = res.armor;

  sendJson(victim.ws, {
    type: 'match:damaged',
    damage: rawDamage,
    health: victim.health,
    armor: victim.armor,
    attackerX: attacker?.x ?? victim.x,
    attackerZ: attacker?.z ?? victim.z,
    attackerName: attacker?.callsign ?? 'SAFE ZONE',
    weaponId,
    killed: res.killed,
  });

  if (attacker) {
    sendJson(attacker.ws, {
      type: 'match:hit_confirm',
      targetId: victim.id,
      damage: rawDamage,
      headshot: isHeadshot,
      killed: res.killed,
      x: victim.x,
      y: victim.y + 1.2,
      z: victim.z,
    });
  }

  if (res.killed) {
    victim.alive = false;
    victim.deaths++;
    victim.respawnTimer = room.mode === 'battle_royale' ? 9999 : 3.0;
    if (attacker && attacker.id !== victim.id) {
      attacker.kills++;
    }
    const killPayload = {
      type: 'match:kill',
      killerId: attacker?.id ?? 'zone',
      killerName: attacker?.callsign ?? 'SAFE ZONE',
      killerTeam: attacker?.team ?? 'bravo',
      victimId: victim.id,
      victimName: victim.callsign,
      weaponShort: attacker
        ? (WEAPON_SHORT_NAMES[weaponId] ?? 'WEAPON')
        : 'RADIATION',
      headshot: isHeadshot,
    };
    for (const p of room.players.values()) {
      sendJson(p.ws, killPayload);
    }
    checkModeWinCondition(room);
  }
}

async function startServer(): Promise<void> {
  const app = express();
  app.use(express.json());

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      rooms: rooms.size,
      players: clients.size,
      uptime: Math.round(process.uptime()),
    });
  });

  const server = http.createServer(app);
  const wss = new WebSocketServer({ noServer: true });

  server.on('upgrade', (request, socket, head) => {
    const reqUrl = request.url ?? '/';
    const pathname = reqUrl.split('?')[0];
    if (pathname === '/ws') {
      wss.handleUpgrade(request, socket, head, (ws) => {
        wss.emit('connection', ws, request);
      });
    } else {
      socket.destroy();
    }
  });

  wss.on('connection', (ws) => {
    const playerId = `p_${nextPlayerSeq++}`;
    const player: ServerPlayer = {
      id: playerId,
      ws,
      callsign: `OP-${nextPlayerSeq}`,
      team: 'alpha',
      ready: false,
      roomCode: null,
      x: 0,
      y: 0,
      z: 74,
      yaw: 0,
      pitch: 0,
      crouching: false,
      weaponId: 'ar',
      health: MAX_HEALTH,
      armor: MAX_ARMOR,
      alive: true,
      kills: 0,
      deaths: 0,
      spawnProtection: 0,
      respawnTimer: 0,
      lastFiredAt: 0,
      zoneDamageCarry: 0,
    };
    clients.set(ws, player);

    sendJson(ws, {
      type: 'welcome',
      myId: playerId,
      onlineCount: clients.size,
      rooms: getRoomPublicSummaryList(),
    });

    ws.on('message', (rawBuf) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(rawBuf.toString()) as Record<string, unknown>;
      } catch {
        return;
      }

      const type = msg.type;
      if (type === 'room:list') {
        sendJson(ws, {
          type: 'room:list',
          rooms: getRoomPublicSummaryList(),
          onlineCount: clients.size,
        });
        return;
      }

      if (type === 'room:create') {
        leaveCurrentRoom(player);
        const mode = sanitizeMode(msg.mode);
        player.callsign = sanitizeCallsign(msg.callsign, player.callsign);
        player.team = 'alpha';
        player.ready = true;
        const code = generateRoomCode();
        player.roomCode = code;

        const room: ServerRoom = {
          code,
          mode,
          status: 'lobby',
          hostId: player.id,
          maxPlayers: getRoomMaxPlayers(mode),
          killLimit: getRoomKillLimit(mode),
          players: new Map([[player.id, player]]),
          safeZone: null,
          brPhaseIndex: 0,
          brStartRadius: 145,
        };
        rooms.set(code, room);
        broadcastRoomState(room);
        broadcastRoomList();
        return;
      }

      if (type === 'room:join') {
        const code = String(msg.code ?? '').trim().toUpperCase();
        const room = rooms.get(code);
        if (!room) {
          sendJson(ws, { type: 'room:error', message: `Room ${code} not found.` });
          return;
        }
        if (room.status === 'playing') {
          sendJson(ws, { type: 'room:error', message: 'Match already in progress.' });
          return;
        }
        if (room.players.size >= room.maxPlayers) {
          sendJson(ws, { type: 'room:error', message: 'Room is full.' });
          return;
        }
        leaveCurrentRoom(player);
        player.callsign = sanitizeCallsign(msg.callsign, player.callsign);
        let alphaCount = 0;
        let bravoCount = 0;
        for (const member of room.players.values()) {
          if (member.team === 'alpha') alphaCount++;
          else bravoCount++;
        }
        player.team = bravoCount < alphaCount ? 'bravo' : 'alpha';
        player.ready = false;
        player.roomCode = code;
        room.players.set(player.id, player);
        broadcastRoomState(room);
        broadcastRoomList();
        return;
      }

      if (type === 'room:ready') {
        if (!player.roomCode) return;
        const room = rooms.get(player.roomCode);
        if (!room) return;
        player.ready = Boolean(msg.ready);
        broadcastRoomState(room);
        return;
      }

      if (type === 'room:leave') {
        leaveCurrentRoom(player);
        sendJson(ws, { type: 'room:left', rooms: getRoomPublicSummaryList() });
        return;
      }

      if (type === 'room:start') {
        if (!player.roomCode) return;
        const room = rooms.get(player.roomCode);
        if (!room) return;
        if (room.hostId !== player.id) {
          sendJson(ws, { type: 'room:error', message: 'Only the host can start.' });
          return;
        }
        initRoomMatchState(room);
        const list = Array.from(room.players.values());
        list.forEach((member, idx) => {
          const sp = SPAWN_PRESETS[idx % SPAWN_PRESETS.length];
          sendJson(member.ws, {
            type: 'room:started',
            room: serializeRoomForPlayer(room, member.id),
            spawn: sp,
          });
        });
        broadcastRoomList();
        return;
      }

      if (!player.roomCode) return;
      const room = rooms.get(player.roomCode);
      if (!room || room.status !== 'playing') return;

      if (type === 'match:state') {
        player.x = Number(msg.x) || 0;
        player.y = Number(msg.y) || 0;
        player.z = Number(msg.z) || 0;
        player.yaw = Number(msg.yaw) || 0;
        player.pitch = Number(msg.pitch) || 0;
        player.crouching = Boolean(msg.crouching);
        if (typeof msg.weaponId === 'string' && msg.weaponId in WEAPON_SHORT_NAMES) {
          player.weaponId = msg.weaponId as WeaponId;
        }
        return;
      }

      if (type === 'match:fire') {
        if (!player.alive) return;
        const wid =
          typeof msg.weaponId === 'string' && msg.weaponId in WEAPON_SHORT_NAMES
            ? (msg.weaponId as WeaponId)
            : player.weaponId;
        player.lastFiredAt = Date.now();
        for (const other of room.players.values()) {
          if (other.id === player.id) continue;
          sendJson(other.ws, {
            type: 'match:fire',
            playerId: player.id,
            weaponId: wid,
            startX: Number(msg.startX) || 0,
            startY: Number(msg.startY) || 1,
            startZ: Number(msg.startZ) || 0,
            endX: Number(msg.endX) || 0,
            endY: Number(msg.endY) || 1,
            endZ: Number(msg.endZ) || 0,
          });
        }
        return;
      }

      if (type === 'match:hit') {
        if (!player.alive) return;
        const target = room.players.get(String(msg.targetId ?? ''));
        if (!target || target.id === player.id) return;
        if (room.mode === 'team_deathmatch' && target.team === player.team) return;
        const wid =
          typeof msg.weaponId === 'string' && msg.weaponId in WEAPON_SHORT_NAMES
            ? (msg.weaponId as WeaponId)
            : player.weaponId;
        const isHead = msg.hitZone === 'head';
        const dmg = getWeaponHitDamage(wid, isHead);
        handleDamageToServerPlayer(room, target, dmg, player, wid, isHead);
        return;
      }

      if (type === 'match:splash') {
        if (!player.alive) return;
        const cx = Number(msg.x) || 0;
        const cy = Number(msg.y) || 0;
        const cz = Number(msg.z) || 0;
        const radius = Math.min(8, Math.max(1, Number(msg.radius) || 5));
        const maxDmg = Math.min(120, Math.max(5, Number(msg.damage) || 85));
        const wid =
          typeof msg.weaponId === 'string' && msg.weaponId in WEAPON_SHORT_NAMES
            ? (msg.weaponId as WeaponId)
            : 'rocket';
        for (const target of room.players.values()) {
          if (!target.alive) continue;
          if (
            target.id !== player.id &&
            room.mode === 'team_deathmatch' &&
            target.team === player.team
          ) {
            continue;
          }
          const dist = Math.hypot(target.x - cx, target.y + 0.9 - cy, target.z - cz);
          if (dist <= radius) {
            const falloff = Math.max(0.25, 1 - dist / radius);
            const selfScale = target.id === player.id ? 0.55 : 1;
            const dmg = Math.round(maxDmg * falloff * selfScale);
            handleDamageToServerPlayer(
              room,
              target,
              dmg,
              target.id === player.id ? null : player,
              wid,
              false
            );
          }
        }
      }
    });

    ws.on('close', () => {
      leaveCurrentRoom(player);
      clients.delete(ws);
      broadcastRoomList();
    });
  });

  // Authoritative 20Hz simulation & snapshot loop
  const DT = 0.05;
  setInterval(() => {
    for (const room of rooms.values()) {
      if (room.status !== 'playing') continue;

      if (room.mode === 'battle_royale' && room.safeZone) {
        const sz = room.safeZone;
        const cfg = BR_PHASES[Math.min(room.brPhaseIndex, BR_PHASES.length - 1)];
        sz.phaseTimer -= DT;
        if (!sz.shrinking) {
          if (sz.phaseTimer <= 0) {
            sz.shrinking = true;
            sz.phaseTimer = cfg.shrinkSec;
            room.brStartRadius = sz.radius;
          }
        } else {
          const prog = Math.min(1, Math.max(0, 1 - sz.phaseTimer / cfg.shrinkSec));
          sz.radius =
            room.brStartRadius + (cfg.targetRadius - room.brStartRadius) * prog;
          if (sz.phaseTimer <= 0) {
            sz.radius = cfg.targetRadius;
            if (room.brPhaseIndex < BR_PHASES.length - 1) {
              room.brPhaseIndex++;
              const nextCfg = BR_PHASES[room.brPhaseIndex];
              sz.phase = room.brPhaseIndex + 1;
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
      }

      const players = Array.from(room.players.values());
      for (const p of players) {
        if (p.spawnProtection > 0) {
          p.spawnProtection = Math.max(0, p.spawnProtection - DT);
        }
        if (!p.alive && room.mode !== 'battle_royale') {
          p.respawnTimer -= DT;
          if (p.respawnTimer <= 0) {
            const sp = SPAWN_PRESETS[Math.floor(Math.random() * SPAWN_PRESETS.length)];
            p.x = sp.x;
            p.y = sp.y;
            p.z = sp.z;
            p.yaw = sp.yaw;
            p.health = MAX_HEALTH;
            p.armor = MAX_ARMOR;
            p.alive = true;
            p.spawnProtection = 2.5;
            sendJson(p.ws, { type: 'match:respawn', spawn: sp });
          }
        } else if (p.alive && room.mode === 'battle_royale' && room.safeZone) {
          const dist = Math.hypot(p.x - room.safeZone.centerX, p.z - room.safeZone.centerZ);
          if (dist > room.safeZone.radius) {
            p.zoneDamageCarry += room.safeZone.damagePerSec * DT;
            if (p.zoneDamageCarry >= 1) {
              const tickDmg = Math.floor(p.zoneDamageCarry);
              p.zoneDamageCarry -= tickDmg;
              handleDamageToServerPlayer(room, p, tickDmg, null, 'plasma', false);
            }
          }
        }
      }

      const snapshots: RemotePlayerSnapshot[] = players.map((p) => ({
        id: p.id,
        callsign: p.callsign,
        team: p.team,
        x: p.x,
        y: p.y,
        z: p.z,
        yaw: p.yaw,
        pitch: p.pitch,
        crouching: p.crouching,
        weaponId: p.weaponId,
        health: p.health,
        alive: p.alive,
        kills: p.kills,
        deaths: p.deaths,
        lastFiredAt: p.lastFiredAt,
      }));

      for (const p of players) {
        sendJson(p.ws, {
          type: 'match:snapshot',
          players: snapshots,
          safeZone: room.safeZone,
          onlineCount: clients.size,
        });
      }
    }
  }, 50);

  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: 'custom',
    });
    app.use(vite.middlewares);
    app.get('*', async (req, res, next) => {
      try {
        const indexPath = path.resolve(__dirname, 'index.html');
        const rawHtml = fs.readFileSync(indexPath, 'utf-8');
        const html = await vite.transformIndexHtml(req.originalUrl, rawHtml);
        res.status(200).set({ 'Content-Type': 'text/html' }).end(html);
      } catch (err) {
        vite.ssrFixStacktrace(err as Error);
        next(err);
      }
    });
  }

  const port = Number(process.env.PORT) || 3000;
  server.listen(port, '0.0.0.0', () => {
    console.log(`Project Titan server listening on http://0.0.0.0:${port}`);
  });
}

void startServer();

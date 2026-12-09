import type { CharacterId, GameModeId, OutfitLoadout, WeaponId } from '../types/game';

/**
 * Forward-compatible multiplayer & Battle Royale protocol architecture.
 * Offline Practice and Squad TDM run locally via LocalOfflineTransport;
 * 1v1 and Battle Royale will plug into a WebSocket/WebRTC TransportAdapter
 * without rewriting HUD, weapon, or arena code.
 */
export interface ClientInputPacket {
  seq: number;
  timestampMs: number;
  moveForward: number;
  moveRight: number;
  yaw: number;
  pitch: number;
  jump: boolean;
  sprint: boolean;
  crouch: boolean;
  fire: boolean;
  ads: boolean;
  reload: boolean;
  throwGrenade: boolean;
  activeWeapon: WeaponId;
}

export interface RemoteCombatantState {
  id: string;
  callsign: string;
  team: 'alpha' | 'bravo';
  characterId: CharacterId;
  outfit: OutfitLoadout;
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  crouching: boolean;
  activeWeapon: WeaponId;
  health: number;
  armor: number;
  alive: boolean;
}

export interface SafeZoneCircleState {
  phase: number;
  centerX: number;
  centerZ: number;
  currentRadius: number;
  targetRadius: number;
  shrinkTimeRemaining: number;
  damagePerSecond: number;
}

export interface WorldSnapshotPacket {
  serverTick: number;
  mode: GameModeId;
  matchTimeRemaining: number;
  combatants: RemoteCombatantState[];
  safeZone?: SafeZoneCircleState;
}

export interface LobbyRoomConfig {
  roomId: string;
  mode: GameModeId;
  maxPlayers: number;
  mapId: 'ironfront_valley';
  hostId: string;
  isPublic: boolean;
}

export interface NetworkTransportAdapter {
  readonly connected: boolean;
  readonly transportKind: 'offline-local' | 'websocket';
  sendInput(packet: ClientInputPacket): void;
  onSnapshot(listener: (snapshot: WorldSnapshotPacket) => void): () => void;
  disconnect(): void;
}

export class LocalOfflineTransport implements NetworkTransportAdapter {
  public readonly connected = true;
  public readonly transportKind = 'offline-local' as const;
  private listeners = new Set<(snapshot: WorldSnapshotPacket) => void>();

  public sendInput(_packet: ClientInputPacket): void {
    // Handled synchronously by local PlayerController in offline modes
  }

  public emitLocalSnapshot(snapshot: WorldSnapshotPacket): void {
    for (const fn of this.listeners) {
      fn(snapshot);
    }
  }

  public onSnapshot(listener: (snapshot: WorldSnapshotPacket) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  public disconnect(): void {
    this.listeners.clear();
  }
}

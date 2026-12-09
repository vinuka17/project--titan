import type {
  GameModeId,
  MultiplayerRoomState,
  PublicRoomSummary,
  RemotePlayerSnapshot,
  SafeZoneState,
  SpawnPoint,
  WeaponId,
} from '../types/game';

export interface MultiplayerHandlers {
  onWelcome?: (myId: string, onlineCount: number, rooms: PublicRoomSummary[]) => void;
  onRoomList?: (rooms: PublicRoomSummary[], onlineCount?: number) => void;
  onRoomState?: (room: MultiplayerRoomState) => void;
  onRoomError?: (message: string) => void;
  onRoomStarted?: (room: MultiplayerRoomState, spawn: SpawnPoint) => void;
  onRoomLeft?: (rooms: PublicRoomSummary[]) => void;
  onMatchSnapshot?: (
    players: RemotePlayerSnapshot[],
    safeZone: SafeZoneState | null,
    onlineCount: number
  ) => void;
  onRemoteFire?: (ev: {
    playerId: string;
    weaponId: WeaponId;
    startX: number;
    startY: number;
    startZ: number;
    endX: number;
    endY: number;
    endZ: number;
  }) => void;
  onDamaged?: (ev: {
    damage: number;
    health: number;
    armor: number;
    attackerX: number;
    attackerZ: number;
    attackerName: string;
    weaponId: WeaponId;
    killed: boolean;
  }) => void;
  onHitConfirm?: (ev: {
    targetId: string;
    damage: number;
    headshot: boolean;
    killed: boolean;
    x: number;
    y: number;
    z: number;
  }) => void;
  onKillFeed?: (ev: {
    killerId: string;
    killerName: string;
    killerTeam: 'alpha' | 'bravo';
    victimId: string;
    victimName: string;
    weaponShort: string;
    headshot: boolean;
  }) => void;
  onRespawn?: (spawn: SpawnPoint) => void;
  onMatchEnded?: (ev: {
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
  onConnectionChange?: (connected: boolean) => void;
}

export class MultiplayerClient {
  private ws: WebSocket | null = null;
  private handlers: MultiplayerHandlers = {};
  private reconnectTimer: number | null = null;
  private disposed = false;
  public myId: string | null = null;
  public onlineCount = 1;
  public connected = false;

  public setHandlers(next: MultiplayerHandlers): void {
    this.handlers = next;
  }

  public connect(): void {
    if (typeof window === 'undefined' || this.disposed) return;
    if (
      this.ws &&
      (this.ws.readyState === WebSocket.OPEN ||
        this.ws.readyState === WebSocket.CONNECTING)
    ) {
      return;
    }
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const url = `${proto}//${window.location.host}/ws`;
    const ws = new WebSocket(url);
    this.ws = ws;

    ws.onopen = () => {
      this.connected = true;
      this.handlers.onConnectionChange?.(true);
      this.send({ type: 'room:list' });
    };

    ws.onmessage = (event) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(String(event.data)) as Record<string, unknown>;
      } catch {
        return;
      }
      const type = msg.type;
      if (type === 'welcome') {
        this.myId = typeof msg.myId === 'string' ? msg.myId : null;
        this.onlineCount =
          typeof msg.onlineCount === 'number' ? msg.onlineCount : 1;
        this.handlers.onWelcome?.(
          this.myId ?? '',
          this.onlineCount,
          (msg.rooms as PublicRoomSummary[]) ?? []
        );
      } else if (type === 'room:list') {
        if (typeof msg.onlineCount === 'number') {
          this.onlineCount = msg.onlineCount;
        }
        this.handlers.onRoomList?.(
          (msg.rooms as PublicRoomSummary[]) ?? [],
          this.onlineCount
        );
      } else if (type === 'room:state') {
        this.handlers.onRoomState?.(msg.room as MultiplayerRoomState);
      } else if (type === 'room:error') {
        this.handlers.onRoomError?.(String(msg.message ?? 'Room error'));
      } else if (type === 'room:started') {
        this.handlers.onRoomStarted?.(
          msg.room as MultiplayerRoomState,
          msg.spawn as SpawnPoint
        );
      } else if (type === 'room:left') {
        this.handlers.onRoomLeft?.((msg.rooms as PublicRoomSummary[]) ?? []);
      } else if (type === 'match:snapshot') {
        if (typeof msg.onlineCount === 'number') {
          this.onlineCount = msg.onlineCount;
        }
        this.handlers.onMatchSnapshot?.(
          (msg.players as RemotePlayerSnapshot[]) ?? [],
          (msg.safeZone as SafeZoneState | null) ?? null,
          this.onlineCount
        );
      } else if (type === 'match:fire') {
        this.handlers.onRemoteFire?.(msg as never);
      } else if (type === 'match:damaged') {
        this.handlers.onDamaged?.(msg as never);
      } else if (type === 'match:hit_confirm') {
        this.handlers.onHitConfirm?.(msg as never);
      } else if (type === 'match:kill') {
        this.handlers.onKillFeed?.(msg as never);
      } else if (type === 'match:respawn') {
        this.handlers.onRespawn?.(msg.spawn as SpawnPoint);
      } else if (type === 'match:ended') {
        this.handlers.onMatchEnded?.(msg as never);
      }
    };

    ws.onclose = () => {
      this.connected = false;
      this.handlers.onConnectionChange?.(false);
      this.ws = null;
      if (!this.disposed && this.reconnectTimer === null) {
        this.reconnectTimer = window.setTimeout(() => {
          this.reconnectTimer = null;
          this.connect();
        }, 2500);
      }
    };

    ws.onerror = () => {
      // Handled via onclose auto-reconnect
    };
  }

  private send(payload: unknown): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(payload));
    }
  }

  public requestRoomList(): void {
    this.send({ type: 'room:list' });
  }

  public createRoom(mode: GameModeId, callsign: string): void {
    this.send({ type: 'room:create', mode, callsign });
  }

  public joinRoom(code: string, callsign: string): void {
    this.send({ type: 'room:join', code, callsign });
  }

  public setReady(ready: boolean): void {
    this.send({ type: 'room:ready', ready });
  }

  public startMatch(): void {
    this.send({ type: 'room:start' });
  }

  public leaveRoom(): void {
    this.send({ type: 'room:leave' });
  }

  public sendPlayerState(state: {
    x: number;
    y: number;
    z: number;
    yaw: number;
    pitch: number;
    crouching: boolean;
    weaponId: WeaponId;
  }): void {
    this.send({ type: 'match:state', ...state });
  }

  public sendWeaponFire(
    weaponId: WeaponId,
    startX: number,
    startY: number,
    startZ: number,
    endX: number,
    endY: number,
    endZ: number
  ): void {
    this.send({
      type: 'match:fire',
      weaponId,
      startX,
      startY,
      startZ,
      endX,
      endY,
      endZ,
    });
  }

  public sendPlayerHit(
    targetId: string,
    hitZone: 'head' | 'body',
    weaponId: WeaponId,
    hitX: number,
    hitY: number,
    hitZ: number
  ): void {
    this.send({
      type: 'match:hit',
      targetId,
      hitZone,
      weaponId,
      hitX,
      hitY,
      hitZ,
    });
  }

  public sendSplash(
    x: number,
    y: number,
    z: number,
    radius: number,
    damage: number,
    weaponId: WeaponId
  ): void {
    this.send({ type: 'match:splash', x, y, z, radius, damage, weaponId });
  }

  public dispose(): void {
    this.disposed = true;
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    this.ws?.close();
    this.ws = null;
  }
}

export const sharedMultiplayerClient = new MultiplayerClient();

import * as THREE from 'three';
import type {
  GameModeId,
  RadarBlip,
  RemotePlayerSnapshot,
  ScoreboardRow,
  WeaponId,
} from '../types/game';
import type { ArenaInstance } from './ArenaBuilder';
import { WEAPON_SPECS } from './WeaponDefinitions';

interface RemotePlayerEntity {
  id: string;
  callsign: string;
  team: 'alpha' | 'bravo';
  weaponId: WeaponId;
  health: number;
  alive: boolean;
  kills: number;
  deaths: number;
  lastFiredAt: number;
  root: THREE.Group;
  visualGroup: THREE.Group;
  bodyHitbox: THREE.Mesh;
  headHitbox: THREE.Mesh;
  shirtMeshes: THREE.Mesh[];
  helmMesh: THREE.Mesh;
  enemyOutlines: THREE.Mesh[];
  leftArm: THREE.Mesh;
  rightArm: THREE.Mesh;
  leftLeg: THREE.Mesh;
  rightLeg: THREE.Mesh;
  hpCanvas: HTMLCanvasElement;
  hpCtx: CanvasRenderingContext2D;
  hpTex: THREE.CanvasTexture;
  hpSprite: THREE.Sprite;
  pos: THREE.Vector3;
  targetPos: THREE.Vector3;
  yaw: number;
  targetYaw: number;
  crouching: boolean;
  walkPhase: number;
  lastRenderedTeam: string;
  lastRenderedHp: number;
  lastRenderedFriendly: boolean;
}

interface RemoteTracer {
  line: THREE.Line;
  mat: THREE.LineBasicMaterial;
  positions: Float32Array;
  life: number;
}

export class RemotePlayerManager {
  private readonly scene: THREE.Scene;
  private readonly arena: ArenaInstance;
  private readonly parent = new THREE.Group();
  private readonly players = new Map<string, RemotePlayerEntity>();
  private readonly tracers: RemoteTracer[] = [];
  private readonly disposables: { dispose: () => void }[] = [];

  private readonly hitboxMat: THREE.MeshBasicMaterial;
  private readonly blueShirtMat: THREE.MeshStandardMaterial;
  private readonly blueHelmMat: THREE.MeshStandardMaterial;
  private readonly redShirtMat: THREE.MeshStandardMaterial;
  private readonly redHelmMat: THREE.MeshStandardMaterial;
  private readonly enemyOutlineMat: THREE.MeshBasicMaterial;
  private readonly darkGearMat: THREE.MeshStandardMaterial;

  private readonly bodyGeo: THREE.BoxGeometry;
  private readonly headGeo: THREE.BoxGeometry;
  private readonly torsoGeo: THREE.BoxGeometry;
  private readonly vestGeo: THREE.BoxGeometry;
  private readonly helmGeo: THREE.SphereGeometry;
  private readonly legGeo: THREE.BoxGeometry;
  private readonly armGeo: THREE.BoxGeometry;
  private readonly gunGeo: THREE.BoxGeometry;

  private myId = '';
  private myTeam: 'alpha' | 'bravo' = 'alpha';
  private mode: GameModeId = 'team_deathmatch';

  constructor(scene: THREE.Scene, arena: ArenaInstance) {
    this.scene = scene;
    this.arena = arena;
    this.scene.add(this.parent);

    this.hitboxMat = new THREE.MeshBasicMaterial({ visible: false });
    this.blueShirtMat = new THREE.MeshStandardMaterial({
      color: 0x1d7bff,
      emissive: 0x0a3d91,
      emissiveIntensity: 0.42,
      roughness: 0.46,
      metalness: 0.12,
    });
    this.blueHelmMat = new THREE.MeshStandardMaterial({
      color: 0x155ed6,
      roughness: 0.44,
      metalness: 0.2,
    });
    this.redShirtMat = new THREE.MeshStandardMaterial({
      color: 0xff2a2a,
      emissive: 0x990b0b,
      emissiveIntensity: 0.48,
      roughness: 0.46,
      metalness: 0.12,
    });
    this.redHelmMat = new THREE.MeshStandardMaterial({
      color: 0xd11b1b,
      roughness: 0.44,
      metalness: 0.2,
    });
    this.enemyOutlineMat = new THREE.MeshBasicMaterial({
      color: 0xff2626,
      side: THREE.BackSide,
      transparent: true,
      opacity: 0.9,
      depthTest: false,
      depthWrite: false,
    });
    this.darkGearMat = new THREE.MeshStandardMaterial({
      color: 0x1c222b,
      roughness: 0.52,
      metalness: 0.35,
    });

    this.bodyGeo = new THREE.BoxGeometry(0.68, 1.24, 0.5);
    this.headGeo = new THREE.BoxGeometry(0.38, 0.38, 0.38);
    this.torsoGeo = new THREE.BoxGeometry(0.5, 0.62, 0.28);
    this.vestGeo = new THREE.BoxGeometry(0.54, 0.44, 0.33);
    this.helmGeo = new THREE.SphereGeometry(0.16, 12, 10);
    this.legGeo = new THREE.BoxGeometry(0.18, 0.72, 0.2);
    this.armGeo = new THREE.BoxGeometry(0.14, 0.54, 0.15);
    this.gunGeo = new THREE.BoxGeometry(0.08, 0.14, 0.68);

    this.disposables.push(
      this.hitboxMat,
      this.blueShirtMat,
      this.blueHelmMat,
      this.redShirtMat,
      this.redHelmMat,
      this.enemyOutlineMat,
      this.darkGearMat,
      this.bodyGeo,
      this.headGeo,
      this.torsoGeo,
      this.vestGeo,
      this.helmGeo,
      this.legGeo,
      this.armGeo,
      this.gunGeo
    );

    for (let i = 0; i < 16; i++) {
      const positions = new Float32Array(6);
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      const mat = new THREE.LineBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.9,
      });
      const line = new THREE.Line(geo, mat);
      line.visible = false;
      line.frustumCulled = false;
      this.scene.add(line);
      this.disposables.push(geo, mat);
      this.tracers.push({ line, mat, positions, life: 0 });
    }
  }

  public configureContext(
    myId: string,
    myTeam: 'alpha' | 'bravo',
    mode: GameModeId
  ): void {
    this.myId = myId;
    this.myTeam = myTeam;
    this.mode = mode;
  }

  private isFriendly(team: 'alpha' | 'bravo'): boolean {
    return this.mode === 'team_deathmatch' && team === this.myTeam;
  }

  private createPlayerEntity(snap: RemotePlayerSnapshot): RemotePlayerEntity {
    const root = new THREE.Group();
    root.position.set(snap.x, snap.y, snap.z);
    this.parent.add(root);

    const visualGroup = new THREE.Group();
    root.add(visualGroup);

    const friendly = this.isFriendly(snap.team);
    const shirtMat = friendly ? this.blueShirtMat : this.redShirtMat;
    const helmMat = friendly ? this.blueHelmMat : this.redHelmMat;

    const torso = new THREE.Mesh(this.torsoGeo, shirtMat);
    torso.position.y = 1.08;
    visualGroup.add(torso);

    const vest = new THREE.Mesh(this.vestGeo, shirtMat);
    vest.position.y = 1.12;
    visualGroup.add(vest);

    const helmMesh = new THREE.Mesh(this.helmGeo, helmMat);
    helmMesh.position.y = 1.59;
    visualGroup.add(helmMesh);

    const leftLeg = new THREE.Mesh(this.legGeo, shirtMat);
    leftLeg.position.set(-0.13, 0.36, 0);
    visualGroup.add(leftLeg);

    const rightLeg = new THREE.Mesh(this.legGeo, shirtMat);
    rightLeg.position.set(0.13, 0.36, 0);
    visualGroup.add(rightLeg);

    const leftArm = new THREE.Mesh(this.armGeo, shirtMat);
    leftArm.position.set(-0.33, 1.07, -0.05);
    visualGroup.add(leftArm);

    const rightArm = new THREE.Mesh(this.armGeo, shirtMat);
    rightArm.position.set(0.33, 1.07, -0.05);
    visualGroup.add(rightArm);

    const gun = new THREE.Mesh(this.gunGeo, this.darkGearMat);
    gun.position.set(0.24, 1.1, -0.35);
    visualGroup.add(gun);

    // Enemy red outline shells visible through light haze
    const enemyOutlines: THREE.Mesh[] = [];
    const outlineParts: Array<{ mesh: THREE.Mesh; scale: number }> = [
      { mesh: torso, scale: 1.09 },
      { mesh: helmMesh, scale: 1.16 },
      { mesh: leftLeg, scale: 1.1 },
      { mesh: rightLeg, scale: 1.1 },
    ];
    for (const part of outlineParts) {
      const shell = new THREE.Mesh(part.mesh.geometry, this.enemyOutlineMat);
      shell.position.copy(part.mesh.position);
      shell.scale.setScalar(part.scale);
      shell.renderOrder = 2;
      shell.visible = !friendly;
      visualGroup.add(shell);
      enemyOutlines.push(shell);
    }

    const bodyHitbox = new THREE.Mesh(this.bodyGeo, this.hitboxMat);
    bodyHitbox.position.y = 0.72;
    bodyHitbox.userData = { remotePlayerId: snap.id, hitZone: 'body' };
    root.add(bodyHitbox);

    const headHitbox = new THREE.Mesh(this.headGeo, this.hitboxMat);
    headHitbox.position.y = 1.56;
    headHitbox.userData = { remotePlayerId: snap.id, hitZone: 'head' };
    root.add(headHitbox);

    this.arena.shootables.push(bodyHitbox, headHitbox);

    const hpCanvas = document.createElement('canvas');
    hpCanvas.width = 256;
    hpCanvas.height = 56;
    const hpCtx = hpCanvas.getContext('2d')!;
    const hpTex = new THREE.CanvasTexture(hpCanvas);
    const hpMat = new THREE.SpriteMaterial({ map: hpTex, depthTest: false });
    const hpSprite = new THREE.Sprite(hpMat);
    hpSprite.position.y = 2.08;
    hpSprite.scale.set(1.35, 0.3, 1);
    root.add(hpSprite);
    this.disposables.push(hpTex, hpMat);

    const ent: RemotePlayerEntity = {
      id: snap.id,
      callsign: snap.callsign,
      team: snap.team,
      weaponId: snap.weaponId,
      health: snap.health,
      alive: snap.alive,
      kills: snap.kills,
      deaths: snap.deaths,
      lastFiredAt: snap.lastFiredAt,
      root,
      visualGroup,
      bodyHitbox,
      headHitbox,
      shirtMeshes: [torso, vest, leftLeg, rightLeg, leftArm, rightArm],
      helmMesh,
      enemyOutlines,
      leftArm,
      rightArm,
      leftLeg,
      rightLeg,
      hpCanvas,
      hpCtx,
      hpTex,
      hpSprite,
      pos: new THREE.Vector3(snap.x, snap.y, snap.z),
      targetPos: new THREE.Vector3(snap.x, snap.y, snap.z),
      yaw: snap.yaw,
      targetYaw: snap.yaw,
      crouching: snap.crouching,
      walkPhase: 0,
      lastRenderedTeam: '',
      lastRenderedHp: -1,
      lastRenderedFriendly: !friendly,
    };

    this.updateVisualTeamAndPlate(ent);
    return ent;
  }

  private updateVisualTeamAndPlate(ent: RemotePlayerEntity): void {
    const friendly = this.isFriendly(ent.team);
    if (ent.lastRenderedFriendly !== friendly) {
      const shirtMat = friendly ? this.blueShirtMat : this.redShirtMat;
      const helmMat = friendly ? this.blueHelmMat : this.redHelmMat;
      for (const m of ent.shirtMeshes) m.material = shirtMat;
      ent.helmMesh.material = helmMat;
      for (const o of ent.enemyOutlines) o.visible = !friendly;
      ent.lastRenderedFriendly = friendly;
    }

    const hpRounded = Math.round(ent.health);
    const teamKey = `${friendly ? 'F' : 'E'}-${ent.callsign}`;
    if (ent.lastRenderedHp === hpRounded && ent.lastRenderedTeam === teamKey) {
      return;
    }
    ent.lastRenderedHp = hpRounded;
    ent.lastRenderedTeam = teamKey;

    const ctx = ent.hpCtx;
    ctx.clearRect(0, 0, 256, 56);
    ctx.fillStyle = 'rgba(10, 14, 20, 0.8)';
    ctx.fillRect(10, 4, 236, 48);
    ctx.strokeStyle = friendly ? '#38bdf8' : '#ef4444';
    ctx.lineWidth = 2;
    ctx.strokeRect(10, 4, 236, 48);

    ctx.fillStyle = friendly ? '#7dd3fc' : '#fca5a5';
    ctx.font = 'bold 20px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(ent.callsign.slice(0, 14), 128, 28);

    const pct = Math.max(0, Math.min(1, ent.health / 100));
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(26, 36, 204, 10);
    ctx.fillStyle = friendly ? '#38bdf8' : '#ef4444';
    ctx.fillRect(26, 36, Math.round(204 * pct), 10);
    ent.hpTex.needsUpdate = true;
  }

  private removeEntity(ent: RemotePlayerEntity): void {
    this.parent.remove(ent.root);
    const idxB = this.arena.shootables.indexOf(ent.bodyHitbox);
    if (idxB !== -1) this.arena.shootables.splice(idxB, 1);
    const idxH = this.arena.shootables.indexOf(ent.headHitbox);
    if (idxH !== -1) this.arena.shootables.splice(idxH, 1);
  }

  public syncSnapshots(snapshots: RemotePlayerSnapshot[]): void {
    const seen = new Set<string>();
    for (const snap of snapshots) {
      if (snap.id === this.myId) continue;
      seen.add(snap.id);
      let ent = this.players.get(snap.id);
      if (!ent) {
        ent = this.createPlayerEntity(snap);
        this.players.set(snap.id, ent);
      }
      ent.callsign = snap.callsign;
      ent.team = snap.team;
      ent.weaponId = snap.weaponId;
      ent.health = snap.health;
      ent.alive = snap.alive;
      ent.kills = snap.kills;
      ent.deaths = snap.deaths;
      ent.lastFiredAt = snap.lastFiredAt;
      ent.targetPos.set(snap.x, snap.y, snap.z);
      ent.targetYaw = snap.yaw;
      ent.crouching = snap.crouching;

      ent.root.visible = snap.alive;
      ent.bodyHitbox.visible = snap.alive;
      ent.headHitbox.visible = snap.alive;
      this.updateVisualTeamAndPlate(ent);
    }

    for (const [id, ent] of this.players.entries()) {
      if (!seen.has(id)) {
        this.removeEntity(ent);
        this.players.delete(id);
      }
    }
  }

  public spawnRemoteTracer(
    weaponId: WeaponId,
    startX: number,
    startY: number,
    startZ: number,
    endX: number,
    endY: number,
    endZ: number
  ): void {
    const slot = this.tracers.find((t) => t.life <= 0) ?? this.tracers[0];
    if (!slot) return;
    slot.positions[0] = startX;
    slot.positions[1] = startY;
    slot.positions[2] = startZ;
    slot.positions[3] = endX;
    slot.positions[4] = endY;
    slot.positions[5] = endZ;
    slot.line.geometry.attributes.position.needsUpdate = true;
    slot.mat.color.setHex(WEAPON_SPECS[weaponId]?.glowColor ?? 0x38bdf8);
    slot.mat.opacity = 0.92;
    slot.life = 0.14;
    slot.line.visible = true;
  }

  public update(dt: number): void {
    for (const tr of this.tracers) {
      if (tr.life <= 0) continue;
      tr.life -= dt;
      if (tr.life <= 0) {
        tr.line.visible = false;
      } else {
        tr.mat.opacity = Math.max(0, tr.life / 0.14);
      }
    }

    const alpha = Math.min(1, dt * 14);
    for (const ent of this.players.values()) {
      if (!ent.alive) continue;
      const moveDist = ent.pos.distanceTo(ent.targetPos);
      ent.pos.lerp(ent.targetPos, alpha);
      ent.root.position.copy(ent.pos);

      let diffYaw = ent.targetYaw - ent.yaw;
      while (diffYaw > Math.PI) diffYaw -= Math.PI * 2;
      while (diffYaw < -Math.PI) diffYaw += Math.PI * 2;
      ent.yaw += diffYaw * alpha;
      ent.visualGroup.rotation.y = ent.yaw;
      ent.visualGroup.scale.y = ent.crouching ? 0.72 : 1;

      if (moveDist > 0.03) {
        ent.walkPhase += dt * 11;
        const swing = Math.sin(ent.walkPhase) * 0.45;
        ent.leftLeg.rotation.x = swing;
        ent.rightLeg.rotation.x = -swing;
        ent.leftArm.rotation.x = -swing * 0.6;
      } else {
        ent.leftLeg.rotation.x *= 0.82;
        ent.rightLeg.rotation.x *= 0.82;
        ent.leftArm.rotation.x *= 0.82;
      }
    }
  }

  public getScoreboardRows(): ScoreboardRow[] {
    return Array.from(this.players.values()).map((p) => ({
      id: p.id,
      name: p.callsign,
      team: this.mode === 'team_deathmatch' ? p.team : undefined,
      isPlayer: false,
      kills: p.kills,
      deaths: p.deaths,
      headshots: 0,
      alive: p.alive,
    }));
  }

  public getAliveEnemyCount(): number {
    let count = 0;
    for (const p of this.players.values()) {
      if (p.alive && !this.isFriendly(p.team)) {
        count++;
      }
    }
    return count;
  }

  public getRadarBlips(): RadarBlip[] {
    const now = Date.now();
    const blips: RadarBlip[] = [];
    for (const p of this.players.values()) {
      if (!p.alive) continue;
      const friendly = this.isFriendly(p.team);
      if (friendly || now - p.lastFiredAt <= 1650) {
        blips.push({
          id: p.id,
          x: p.pos.x,
          z: p.pos.z,
          team: friendly ? 'alpha' : 'bravo',
        });
      }
    }
    return blips;
  }

  public dispose(): void {
    for (const ent of this.players.values()) {
      this.removeEntity(ent);
    }
    this.players.clear();
    for (const tr of this.tracers) {
      this.scene.remove(tr.line);
    }
    this.scene.remove(this.parent);
    for (const d of this.disposables) {
      d.dispose();
    }
  }
}

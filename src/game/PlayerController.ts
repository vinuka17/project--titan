import * as THREE from 'three';
import type { AudioSynth } from '../engine/AudioSynth';
import type { HudSnapshot, SpawnPoint, WeaponId } from '../types/game';
import type { ArenaInstance, ExplosiveBarrel } from './ArenaBuilder';
import type { BotManager } from './BotController';
import {
  applyArmorDamage,
  MAX_ARMOR,
  MAX_HEALTH,
  pickSafeSpawnPoint,
  RESPAWN_DELAY_SEC,
  SPAWN_PROTECTION_SEC,
} from './CombatRules';
import { WEAPON_ORDER, WEAPON_SPECS } from './WeaponDefinitions';
import type { WeaponViewmodel } from './WeaponViewmodel';

const PLAYER_RADIUS = 0.42;
const PLAYER_HEIGHT = 1.78;
const EYE_HEIGHT = 1.6;
const WALK_SPEED = 7.2;
const SPRINT_SPEED = 10.8;
const JUMP_VELOCITY = 8.6;
const GRAVITY = 22.0;
const COYOTE_TIME = 0.12;
const JUMP_BUFFER_TIME = 0.12;

const _forward = new THREE.Vector3();
const _right = new THREE.Vector3();
const _wishDir = new THREE.Vector3();
const _rayOrigin = new THREE.Vector3();
const _rayDir = new THREE.Vector3();
const _stepVec = new THREE.Vector3();
const _hitNormal = new THREE.Vector3();
const _lookTarget = new THREE.Vector3();

interface ImpactSpark {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  life: number;
}

interface ImpactFlare {
  mesh: THREE.Mesh;
  life: number;
  maxLife: number;
}

interface TracerStreak {
  line: THREE.Line;
  positions: Float32Array;
  life: number;
}

interface FlyingRocket {
  mesh: THREE.Group;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  life: number;
}

interface ExplosionRing {
  mesh: THREE.Mesh;
  life: number;
  maxLife: number;
  maxRadius: number;
}

export class PlayerController {
  public readonly position = new THREE.Vector3(0, 0, 74);
  public readonly velocity = new THREE.Vector3();
  public yaw = 0;
  public pitch = -0.02;
  private readonly spawnPoint = new THREE.Vector3(0, 0, 74);

  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly arena: ArenaInstance;
  private readonly weapon: WeaponViewmodel;
  private readonly audio: AudioSynth;
  private readonly raycaster = new THREE.Raycaster();
  private readonly disposables: { dispose: () => void }[] = [];
  private botManager: BotManager | null = null;
  private onPlayerDeath?: (killerName: string, weaponShort: string) => void;

  // Combat vitals & match stats
  private health = MAX_HEALTH;
  private armor = MAX_ARMOR;
  private isDead = false;
  private respawnTimer = 0;
  private spawnProtection = SPAWN_PROTECTION_SEC;
  private damageFlash = 0;
  private damageDirDeg = 0;
  private hitMarker: 'none' | 'body' | 'head' | 'kill' = 'none';
  private hitMarkerTimer = 0;
  public shotsFired = 0;
  public shotsHit = 0;
  public headshots = 0;
  public deaths = 0;

  // Pooled combat VFX
  private readonly sparks: ImpactSpark[] = [];
  private readonly flares: ImpactFlare[] = [];
  private readonly impactMarks: THREE.Mesh[] = [];
  private nextImpactMarkIdx = 0;
  private readonly tracers: TracerStreak[] = [];
  private readonly rockets: FlyingRocket[] = [];
  private readonly explosions: ExplosionRing[] = [];
  private readonly rocketGeo: THREE.CylinderGeometry;
  private readonly rocketMat: THREE.MeshBasicMaterial;
  private readonly expGeo: THREE.SphereGeometry;
  private readonly expMat: THREE.MeshBasicMaterial;
  private readonly expCoreMat: THREE.MeshBasicMaterial;

  // Input state
  private readonly keys = new Set<string>();
  private mouseFireHeld = false;
  private mouseFireJustPressed = false;
  private mouseAdsHeld = false;
  private touchMoveX = 0;
  private touchMoveY = 0;
  private touchFireHeld = false;
  private touchFireJustPressed = false;
  private touchAdsHeld = false;
  private pendingLookX = 0;
  private pendingLookY = 0;

  // Physics state
  private grounded = true;
  private onMetalSurface = false;
  private coyoteTimer = 0;
  private jumpBufferTimer = 0;
  private jumpPadCooldown = 0;
  private stepTimer = 0;
  private stamina = 100;
  private sprinting = false;
  private cameraShake = 0;

  // 8-Weapon Arsenal state
  private activeWeapon: WeaponId = 'ar';
  private readonly magAmmo: Record<WeaponId, number> = {
    ar: WEAPON_SPECS.ar.magSize,
    smg: WEAPON_SPECS.smg.magSize,
    shotgun: WEAPON_SPECS.shotgun.magSize,
    sniper: WEAPON_SPECS.sniper.magSize,
    rocket: WEAPON_SPECS.rocket.magSize,
    pistol: WEAPON_SPECS.pistol.magSize,
    burst: WEAPON_SPECS.burst.magSize,
    dmr: WEAPON_SPECS.dmr.magSize,
  };
  private readonly reserveAmmo: Record<WeaponId, number> = {
    ar: WEAPON_SPECS.ar.maxReserve,
    smg: WEAPON_SPECS.smg.maxReserve,
    shotgun: WEAPON_SPECS.shotgun.maxReserve,
    sniper: WEAPON_SPECS.sniper.maxReserve,
    rocket: WEAPON_SPECS.rocket.maxReserve,
    pistol: WEAPON_SPECS.pistol.maxReserve,
    burst: WEAPON_SPECS.burst.maxReserve,
    dmr: WEAPON_SPECS.dmr.maxReserve,
  };

  private fireCooldown = 0;
  private burstRemaining = 0;
  private burstTimer = 0;
  private reloading = false;
  private reloadTimer = 0;
  private reloadStagePlayed = 0;
  private switchTimer = 0;
  private switchDuration = 0.25;
  private recoilKick = 0;
  private recoilPitch = 0;
  private muzzleFlashTimer = 0;

  private pickupNotice: string | null = null;
  private pickupNoticeTimer = 0;

  private baseFov = 78;
  private sensitivity = 1.0;

  constructor(
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera,
    arena: ArenaInstance,
    weapon: WeaponViewmodel,
    audio: AudioSynth
  ) {
    this.scene = scene;
    this.camera = camera;
    this.arena = arena;
    this.weapon = weapon;
    this.audio = audio;
    this.camera.rotation.order = 'YXZ';

    const sparkGeo = new THREE.BoxGeometry(0.045, 0.045, 0.045);
    const sparkMat = new THREE.MeshBasicMaterial({
      color: 0xffc164,
      transparent: true,
      opacity: 0.92,
    });
    this.disposables.push(sparkGeo, sparkMat);
    for (let i = 0; i < 48; i++) {
      const m = new THREE.Mesh(sparkGeo, sparkMat);
      m.visible = false;
      scene.add(m);
      this.sparks.push({ mesh: m, vel: new THREE.Vector3(), life: 0 });
    }

    const tracerMat = new THREE.LineBasicMaterial({
      color: 0xffd28a,
      transparent: true,
      opacity: 0.78,
    });
    this.disposables.push(tracerMat);
    for (let i = 0; i < 10; i++) {
      const positions = new Float32Array(6);
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      this.disposables.push(geo);
      const line = new THREE.Line(geo, tracerMat);
      line.visible = false;
      line.frustumCulled = false;
      scene.add(line);
      this.tracers.push({ line, positions, life: 0 });
    }

    const flareGeo = new THREE.CircleGeometry(0.14, 12);
    const flareMat = new THREE.MeshBasicMaterial({
      color: 0xffdf9a,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.disposables.push(flareGeo, flareMat);
    for (let i = 0; i < 16; i++) {
      const fm = new THREE.Mesh(flareGeo, flareMat);
      fm.visible = false;
      scene.add(fm);
      this.flares.push({ mesh: fm, life: 0, maxLife: 0.14 });
    }

    const markGeo = new THREE.CircleGeometry(0.055, 8);
    const markMat = new THREE.MeshBasicMaterial({
      color: 0x16181c,
      transparent: true,
      opacity: 0.72,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.disposables.push(markGeo, markMat);
    for (let i = 0; i < 32; i++) {
      const mm = new THREE.Mesh(markGeo, markMat);
      mm.visible = false;
      scene.add(mm);
      this.impactMarks.push(mm);
    }

    this.rocketGeo = new THREE.CylinderGeometry(0.055, 0.065, 0.42, 10);
    this.rocketGeo.rotateX(Math.PI / 2);
    this.rocketMat = new THREE.MeshBasicMaterial({ color: 0xff9d3b });
    this.expGeo = new THREE.SphereGeometry(1, 16, 12);
    this.expMat = new THREE.MeshBasicMaterial({
      color: 0xff6b1a,
      transparent: true,
      opacity: 0.68,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.expCoreMat = new THREE.MeshBasicMaterial({
      color: 0xfff1c2,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.disposables.push(
      this.rocketGeo,
      this.rocketMat,
      this.expGeo,
      this.expMat,
      this.expCoreMat
    );
  }

  public setSettings(fov: number, sensitivity: number): void {
    this.baseFov = fov;
    this.sensitivity = sensitivity;
  }

  public setBotManager(bots: BotManager | null): void {
    this.botManager = bots;
  }

  public setOnPlayerDeath(
    cb: ((killerName: string, weaponShort: string) => void) | undefined
  ): void {
    this.onPlayerDeath = cb;
  }

  public isAlive(): boolean {
    return !this.isDead;
  }

  public getHealth(): number {
    return this.health;
  }

  public getArmor(): number {
    return this.armor;
  }

  public getSpawnProtection(): number {
    return this.spawnProtection;
  }

  public takeDamage(
    amount: number,
    attackerPos: THREE.Vector3,
    attackerName: string,
    weaponId: WeaponId
  ): boolean {
    if (this.isDead || this.spawnProtection > 0 || amount <= 0) {
      return false;
    }

    const res = applyArmorDamage(this.health, this.armor, amount);
    this.health = res.health;
    this.armor = res.armor;
    this.damageFlash = 1.0;
    this.cameraShake = Math.min(0.14, this.cameraShake + 0.075);

    // Directional hit angle relative to camera forward
    const dx = attackerPos.x - this.position.x;
    const dz = attackerPos.z - this.position.z;
    const fwdX = -Math.sin(this.yaw);
    const fwdZ = -Math.cos(this.yaw);
    const rgtX = Math.cos(this.yaw);
    const rgtZ = -Math.sin(this.yaw);
    const fwdDot = dx * fwdX + dz * fwdZ;
    const rgtDot = dx * rgtX + dz * rgtZ;
    this.damageDirDeg = (Math.atan2(rgtDot, fwdDot) * 180) / Math.PI;

    this.audio.playPlayerHurt();

    if (res.killed) {
      this.isDead = true;
      this.respawnTimer = RESPAWN_DELAY_SEC;
      this.deaths++;
      this.clearInputs();
      this.burstRemaining = 0;
      this.reloading = false;
      this.onPlayerDeath?.(attackerName, WEAPON_SPECS[weaponId].shortName);
    }
    return true;
  }

  public respawnAt(sp: SpawnPoint): void {
    this.position.set(sp.x, sp.y, sp.z);
    this.spawnPoint.set(sp.x, sp.y, sp.z);
    this.velocity.set(0, 0, 0);
    this.yaw = sp.yaw;
    this.pitch = -0.02;
    this.health = MAX_HEALTH;
    this.armor = MAX_ARMOR;
    this.isDead = false;
    this.respawnTimer = 0;
    this.spawnProtection = SPAWN_PROTECTION_SEC;
    this.damageFlash = 0;
    this.hitMarker = 'none';
    this.hitMarkerTimer = 0;
    this.reloading = false;
    this.burstRemaining = 0;
    const spec = WEAPON_SPECS[this.activeWeapon];
    if (this.magAmmo[this.activeWeapon] <= 0) {
      this.magAmmo[this.activeWeapon] = spec.magSize;
    }
    this.clearInputs();
  }

  public resetForMatch(sp: SpawnPoint): void {
    this.shotsFired = 0;
    this.shotsHit = 0;
    this.headshots = 0;
    this.deaths = 0;
    for (const id of WEAPON_ORDER) {
      this.magAmmo[id] = WEAPON_SPECS[id].magSize;
      this.reserveAmmo[id] = WEAPON_SPECS[id].maxReserve;
    }
    this.activeWeapon = 'ar';
    this.switchTimer = 0;
    this.pickupNotice = null;
    this.pickupNoticeTimer = 0;
    this.respawnAt(sp);
  }

  public setSpawnPoint(x: number, y: number, z: number): void {
    this.spawnPoint.set(x, y, z);
  }

  public switchWeapon(id: WeaponId): void {
    if (id === this.activeWeapon) return;
    this.activeWeapon = id;
    this.reloading = false;
    this.reloadTimer = 0;
    this.burstRemaining = 0;
    this.switchDuration = WEAPON_SPECS[id].switchDuration;
    this.switchTimer = this.switchDuration;
    this.audio.playSwitch();
  }

  public cycleWeapon(dir: 1 | -1): void {
    const idx = WEAPON_ORDER.indexOf(this.activeWeapon);
    const nextIdx = (idx + dir + WEAPON_ORDER.length) % WEAPON_ORDER.length;
    this.switchWeapon(WEAPON_ORDER[nextIdx]);
  }

  public handleKeyDown(code: string): void {
    this.keys.add(code);
    if (code === 'Space') this.jumpBufferTimer = JUMP_BUFFER_TIME;
    if (code === 'KeyR') this.startReload();
    if (code.startsWith('Digit')) {
      const n = parseInt(code.slice(5), 10);
      if (n >= 1 && n <= WEAPON_ORDER.length) {
        this.switchWeapon(WEAPON_ORDER[n - 1]);
      }
    }
  }

  public handleKeyUp(code: string): void {
    this.keys.delete(code);
  }

  public clearInputs(): void {
    this.keys.clear();
    this.mouseFireHeld = false;
    this.mouseFireJustPressed = false;
    this.mouseAdsHeld = false;
    this.touchFireHeld = false;
    this.touchFireJustPressed = false;
    this.touchAdsHeld = false;
    this.touchMoveX = 0;
    this.touchMoveY = 0;
  }

  public handleMouseMove(dx: number, dy: number): void {
    const fovRatio = WEAPON_SPECS[this.activeWeapon].adsFovRatio;
    const adsScale = THREE.MathUtils.lerp(
      1.0,
      Math.max(0.28, fovRatio * 0.85),
      this.weapon.getAdsFactor()
    );
    const factor = 0.0021 * this.sensitivity * adsScale;
    this.yaw -= dx * factor;
    this.pitch = THREE.MathUtils.clamp(
      this.pitch - dy * factor,
      -Math.PI * 0.47,
      Math.PI * 0.47
    );
    this.pendingLookX += dx;
    this.pendingLookY += dy;
  }

  public setMouseButton(button: number, down: boolean): void {
    if (button === 0) {
      if (down && !this.mouseFireHeld) this.mouseFireJustPressed = true;
      this.mouseFireHeld = down;
    }
    if (button === 2) this.mouseAdsHeld = down;
  }

  public setTouchMove(x: number, y: number): void {
    this.touchMoveX = x;
    this.touchMoveY = y;
  }

  public addTouchLook(dx: number, dy: number): void {
    const fovRatio = WEAPON_SPECS[this.activeWeapon].adsFovRatio;
    const adsScale = THREE.MathUtils.lerp(
      1.0,
      Math.max(0.3, fovRatio * 0.85),
      this.weapon.getAdsFactor()
    );
    const factor = 0.0042 * this.sensitivity * adsScale;
    this.yaw -= dx * factor;
    this.pitch = THREE.MathUtils.clamp(
      this.pitch - dy * factor,
      -Math.PI * 0.47,
      Math.PI * 0.47
    );
    this.pendingLookX += dx * 1.4;
    this.pendingLookY += dy * 1.4;
  }

  public setTouchFire(down: boolean): void {
    if (down && !this.touchFireHeld) this.touchFireJustPressed = true;
    this.touchFireHeld = down;
  }

  public setTouchAds(down: boolean): void {
    this.touchAdsHeld = down;
  }

  public triggerJump(): void {
    this.jumpBufferTimer = JUMP_BUFFER_TIME;
  }

  public startReload(): void {
    const spec = WEAPON_SPECS[this.activeWeapon];
    if (
      this.reloading ||
      this.switchTimer > 0 ||
      this.magAmmo[this.activeWeapon] >= spec.magSize ||
      this.reserveAmmo[this.activeWeapon] <= 0
    ) {
      return;
    }
    this.reloading = true;
    this.burstRemaining = 0;
    this.reloadTimer = 0;
    this.reloadStagePlayed = 0;
  }

  private sampleSupportHeight(
    x: number,
    z: number,
    prevY: number,
    nextY: number
  ): { height: number; metal: boolean } {
    let supportY = -25.0;
    let metal = false;
    const minBoundY = Math.min(prevY, nextY);
    const maxBoundY = Math.max(prevY, nextY);

    for (const r of this.arena.collision.ramps) {
      if (
        x >= r.minX - 0.22 &&
        x <= r.maxX + 0.22 &&
        z >= r.minZ - 0.22 &&
        z <= r.maxZ + 0.22
      ) {
        const t =
          r.axis === 'x'
            ? THREE.MathUtils.clamp((x - r.minX) / (r.maxX - r.minX), 0, 1)
            : THREE.MathUtils.clamp((z - r.minZ) / (r.maxZ - r.minZ), 0, 1);
        const h = THREE.MathUtils.lerp(r.yStart, r.yEnd, t);
        if (h <= maxBoundY + 0.72 && h >= minBoundY - 0.45 && h > supportY) {
          supportY = h;
          metal = h > 0.2;
        }
      }
    }

    for (const b of this.arena.collision.boxes) {
      if (
        x + PLAYER_RADIUS > b.minX &&
        x - PLAYER_RADIUS < b.maxX &&
        z + PLAYER_RADIUS > b.minZ &&
        z - PLAYER_RADIUS < b.maxZ
      ) {
        if (
          b.maxY <= maxBoundY + 0.62 &&
          b.maxY >= minBoundY - 0.35 &&
          b.maxY > supportY
        ) {
          supportY = b.maxY;
          metal = b.maxY > 1.8;
        }
      }
    }

    // Playable ground plane safety backstop: ground at y=0 is solid everywhere inside arenaBounds
    const bnd = this.arena.collision.arenaBounds;
    if (
      x >= bnd.minX - 1.5 &&
      x <= bnd.maxX + 1.5 &&
      z >= bnd.minZ - 1.5 &&
      z <= bnd.maxZ + 1.5 &&
      supportY < 0
    ) {
      supportY = 0;
    }

    return { height: supportY, metal };
  }

  private resolveVerticalHeadCollision(prevY: number): void {
    for (const b of this.arena.collision.boxes) {
      if (
        this.position.x + PLAYER_RADIUS > b.minX &&
        this.position.x - PLAYER_RADIUS < b.maxX &&
        this.position.z + PLAYER_RADIUS > b.minZ &&
        this.position.z - PLAYER_RADIUS < b.maxZ
      ) {
        if (
          this.velocity.y > 0 &&
          this.position.y + PLAYER_HEIGHT > b.minY &&
          prevY + PLAYER_HEIGHT <= b.maxY + 0.15 &&
          prevY < b.minY
        ) {
          this.position.y = b.minY - PLAYER_HEIGHT;
          this.velocity.y = 0;
        }
      }
    }
  }

  private resolveHorizontalCollisions(): void {
    const bnd = this.arena.collision.arenaBounds;
    this.position.x = THREE.MathUtils.clamp(this.position.x, bnd.minX, bnd.maxX);
    this.position.z = THREE.MathUtils.clamp(this.position.z, bnd.minZ, bnd.maxZ);

    for (const b of this.arena.collision.boxes) {
      if (
        b.maxY <= this.position.y + 0.45 ||
        b.minY >= this.position.y + PLAYER_HEIGHT
      ) {
        continue;
      }

      const closestX = THREE.MathUtils.clamp(this.position.x, b.minX, b.maxX);
      const closestZ = THREE.MathUtils.clamp(this.position.z, b.minZ, b.maxZ);
      const dx = this.position.x - closestX;
      const dz = this.position.z - closestZ;
      const distSq = dx * dx + dz * dz;

      if (distSq < PLAYER_RADIUS * PLAYER_RADIUS) {
        if (distSq > 0.000001) {
          const dist = Math.sqrt(distSq);
          const overlap = PLAYER_RADIUS - dist;
          this.position.x += (dx / dist) * overlap;
          this.position.z += (dz / dist) * overlap;
        } else {
          const pushLeft = Math.abs(this.position.x - b.minX);
          const pushRight = Math.abs(b.maxX - this.position.x);
          const pushFront = Math.abs(this.position.z - b.minZ);
          const pushBack = Math.abs(b.maxZ - this.position.z);
          const minPush = Math.min(pushLeft, pushRight, pushFront, pushBack);
          if (minPush === pushLeft) this.position.x = b.minX - PLAYER_RADIUS;
          else if (minPush === pushRight) this.position.x = b.maxX + PLAYER_RADIUS;
          else if (minPush === pushFront) this.position.z = b.minZ - PLAYER_RADIUS;
          else this.position.z = b.maxZ + PLAYER_RADIUS;
        }
      }
    }
  }

  private spawnSparks(pt: THREE.Vector3, count: number): void {
    let spawned = 0;
    for (const s of this.sparks) {
      if (s.life <= 0 && spawned < count) {
        s.life = 0.22 + Math.random() * 0.2;
        s.mesh.position.copy(pt);
        s.mesh.visible = true;
        s.vel.set(
          (Math.random() - 0.5) * 6.5,
          2.0 + Math.random() * 4.8,
          (Math.random() - 0.5) * 6.5
        );
        spawned++;
      }
    }
  }

  private spawnImpactFlare(pt: THREE.Vector3, normal: THREE.Vector3): void {
    for (const f of this.flares) {
      if (f.life <= 0) {
        f.life = f.maxLife;
        f.mesh.position.copy(pt).addScaledVector(normal, 0.03);
        _lookTarget.copy(f.mesh.position).add(normal);
        f.mesh.lookAt(_lookTarget);
        f.mesh.scale.setScalar(1.0);
        f.mesh.visible = true;
        return;
      }
    }
  }

  private spawnImpactMark(pt: THREE.Vector3, normal: THREE.Vector3): void {
    const m = this.impactMarks[this.nextImpactMarkIdx];
    this.nextImpactMarkIdx = (this.nextImpactMarkIdx + 1) % this.impactMarks.length;
    m.position.copy(pt).addScaledVector(normal, 0.014);
    _lookTarget.copy(m.position).add(normal);
    m.lookAt(_lookTarget);
    m.visible = true;
  }

  private spawnTracer(start: THREE.Vector3, end: THREE.Vector3): void {
    for (const t of this.tracers) {
      if (t.life <= 0) {
        t.positions[0] = start.x;
        t.positions[1] = start.y;
        t.positions[2] = start.z;
        t.positions[3] = end.x;
        t.positions[4] = end.y;
        t.positions[5] = end.z;
        t.line.geometry.attributes.position.needsUpdate = true;
        t.line.visible = true;
        t.life = 0.045;
        return;
      }
    }
  }

  private triggerExplosion(
    center: THREE.Vector3,
    radius: number,
    damage: number
  ): void {
    this.audio.playExplosion();
    this.spawnSparks(center, 22);

    const dist = center.distanceTo(this.camera.position);
    if (dist < 28) {
      this.cameraShake = Math.min(
        0.16,
        this.cameraShake + (1 - dist / 28) * 0.14
      );
    }

    const outer = new THREE.Mesh(this.expGeo, this.expMat);
    outer.position.copy(center);
    outer.scale.setScalar(0.5);
    this.scene.add(outer);
    this.explosions.push({
      mesh: outer,
      life: 0.3,
      maxLife: 0.3,
      maxRadius: radius * 0.88,
    });

    const core = new THREE.Mesh(this.expGeo, this.expCoreMat);
    core.position.copy(center);
    core.scale.setScalar(0.4);
    this.scene.add(core);
    this.explosions.push({
      mesh: core,
      life: 0.16,
      maxLife: 0.16,
      maxRadius: radius * 0.42,
    });

    for (const b of this.arena.barrels) {
      if (b.alive && b.position.distanceTo(center) <= radius) {
        this.damageBarrel(b, damage);
      }
    }

    if (this.botManager) {
      const botHits = this.botManager.applySplashDamage(
        center,
        radius,
        damage,
        'EXPLOSIVE',
        true
      );
      if (botHits.length > 0) {
        this.shotsHit++;
        const anyKill = botHits.some((r) => r.killed);
        this.hitMarker = anyKill ? 'kill' : 'body';
        this.hitMarkerTimer = anyKill ? 0.34 : 0.22;
        this.audio.playHitmarker(false);
        if (anyKill) this.audio.playKillConfirm();
      }
    }

    // Self / player splash damage check
    if (!this.isDead && this.spawnProtection <= 0) {
      const playerCenter = _stepVec.set(
        this.position.x,
        this.position.y + 0.9,
        this.position.z
      );
      const pDist = playerCenter.distanceTo(center);
      if (pDist <= radius) {
        const falloff = Math.max(0.2, 1 - pDist / radius);
        const splashDmg = Math.round(damage * falloff * 0.55);
        if (splashDmg > 0) {
          this.takeDamage(splashDmg, center, 'EXPLOSION', 'rocket');
        }
      }
    }
  }

  private damageBarrel(barrel: ExplosiveBarrel, dmg: number): void {
    if (!barrel.alive) return;
    barrel.hp -= dmg;
    if (barrel.hp <= 0) {
      barrel.alive = false;
      barrel.respawnTimer = 16.0;
      barrel.mesh.visible = false;
      barrel.collider.minY = 999;
      barrel.collider.maxY = 999;
      this.triggerExplosion(barrel.position, 6.5, 110);
    }
  }

  private fireSingleRound(): void {
    const spec = WEAPON_SPECS[this.activeWeapon];
    if (this.magAmmo[this.activeWeapon] <= 0) {
      this.audio.playDryFire();
      this.fireCooldown = 0.22;
      this.burstRemaining = 0;
      this.startReload();
      return;
    }

    this.magAmmo[this.activeWeapon]--;
    this.shotsFired++;
    this.muzzleFlashTimer = 0.045;
    this.recoilKick = Math.min(1.0, this.recoilKick + spec.recoilKick);
    this.recoilPitch = Math.min(0.09, this.recoilPitch + spec.recoilPitch);
    this.yaw += (Math.random() - 0.5) * spec.recoilYaw;
    this.audio.playWeaponFire(this.activeWeapon);

    _rayOrigin.copy(this.camera.position);
    const muzzleOffset = _right
      .set(0.14 * (1 - this.weapon.getAdsFactor()), -0.09, -0.58)
      .applyQuaternion(this.camera.quaternion)
      .add(this.camera.position);

    if (spec.projectileSpeed) {
      // Launch physical flying rocket
      _rayDir
        .set(0, 0, -1)
        .applyQuaternion(this.camera.quaternion)
        .normalize();
      const rocketGroup = new THREE.Group();
      const body = new THREE.Mesh(this.rocketGeo, this.rocketMat);
      rocketGroup.add(body);
      rocketGroup.position.copy(muzzleOffset);
      rocketGroup.lookAt(muzzleOffset.clone().add(_rayDir));
      this.scene.add(rocketGroup);

      this.rockets.push({
        mesh: rocketGroup,
        pos: muzzleOffset.clone(),
        vel: _rayDir.clone().multiplyScalar(spec.projectileSpeed),
        life: 4.0,
      });
      return;
    }

    // Hitscan pellets / bullet raycast
    const spread = THREE.MathUtils.lerp(
      spec.hipSpread,
      spec.adsSpread,
      this.weapon.getAdsFactor()
    );

    let shotConnected = false;
    let headshotConnected = false;
    let anyKill = false;
    let protectedHit = false;

    for (let p = 0; p < spec.pellets; p++) {
      _rayDir
        .set(0, 0, -1)
        .applyQuaternion(this.camera.quaternion)
        .normalize();
      _rayDir.x += (Math.random() - 0.5) * spread;
      _rayDir.y += (Math.random() - 0.5) * spread;
      _rayDir.z += (Math.random() - 0.5) * spread;
      _rayDir.normalize();

      this.raycaster.set(_rayOrigin, _rayDir);
      this.raycaster.far = 260;
      const hits = this.raycaster.intersectObjects(this.arena.shootables, false);

      const endPoint =
        hits.length > 0
          ? hits[0].point
          : _rayOrigin.clone().addScaledVector(_rayDir, 120);

      this.spawnTracer(muzzleOffset, endPoint);

      if (hits.length > 0) {
        const hitObj = hits[0].object;
        const botId = hitObj.userData?.botId as string | undefined;
        if (botId && this.botManager) {
          const zone = hitObj.userData?.hitZone === 'head' ? 'head' : 'body';
          const rep = this.botManager.applyHitToBot(
            botId,
            zone,
            this.activeWeapon,
            this.position,
            true
          );
          if (rep) {
            if (rep.blockedBySpawnProtection) {
              protectedHit = true;
            } else {
              shotConnected = true;
              if (rep.headshot) headshotConnected = true;
              if (rep.killed) anyKill = true;
            }
          }
          this.spawnSparks(hits[0].point, spec.pellets > 1 ? 2 : 4);
          continue;
        }

        const barrelId = hitObj.userData?.barrelId;
        if (typeof barrelId === 'number') {
          const barrel = this.arena.barrels[barrelId];
          if (barrel) this.damageBarrel(barrel, spec.damage);
        }
        if (hits[0].face) {
          _hitNormal
            .copy(hits[0].face.normal)
            .transformDirection(hitObj.matrixWorld);
        } else {
          _hitNormal.copy(_rayDir).negate();
        }
        if (p === 0) {
          this.audio.playHitImpact(
            Boolean(hitObj.userData?.isMetal),
            hits[0].distance
          );
        }
        this.spawnImpactMark(hits[0].point, _hitNormal);
        this.spawnImpactFlare(hits[0].point, _hitNormal);
        this.spawnSparks(hits[0].point, spec.pellets > 1 ? 2 : 5);
      }
    }

    if (shotConnected) {
      this.shotsHit++;
      if (headshotConnected) this.headshots++;
      this.hitMarker = anyKill
        ? 'kill'
        : headshotConnected
          ? 'head'
          : 'body';
      this.hitMarkerTimer = anyKill ? 0.34 : 0.2;
      this.audio.playHitmarker(headshotConnected);
      if (anyKill) this.audio.playKillConfirm();
    } else if (protectedHit) {
      this.pickupNotice = 'TARGET SPAWN PROTECTED';
      this.pickupNoticeTimer = 1.0;
    }
  }

  public update(dt: number, elapsed: number, allowInput: boolean): void {
    // Combat indicator timers tick even while dead or paused
    if (this.damageFlash > 0) {
      this.damageFlash = Math.max(0, this.damageFlash - dt * 2.2);
    }
    if (this.hitMarkerTimer > 0) {
      this.hitMarkerTimer -= dt;
      if (this.hitMarkerTimer <= 0) this.hitMarker = 'none';
    }
    if (this.pickupNoticeTimer > 0) {
      this.pickupNoticeTimer -= dt;
      if (this.pickupNoticeTimer <= 0) this.pickupNotice = null;
    }
    // 1. Update pooled sparks, flares, tracers, explosions & rockets
    for (const t of this.tracers) {
      if (t.life > 0) {
        t.life -= dt;
        if (t.life <= 0) t.line.visible = false;
      }
    }
    for (const f of this.flares) {
      if (f.life > 0) {
        f.life -= dt;
        if (f.life <= 0) {
          f.mesh.visible = false;
        } else {
          const s = 0.65 + (1 - f.life / f.maxLife) * 1.1;
          f.mesh.scale.setScalar(s);
        }
      }
    }
    for (const s of this.sparks) {
      if (s.life > 0) {
        s.life -= dt;
        s.vel.y -= 16 * dt;
        s.mesh.position.addScaledVector(s.vel, dt);
        if (s.life <= 0) s.mesh.visible = false;
      }
    }
    for (let i = this.explosions.length - 1; i >= 0; i--) {
      const e = this.explosions[i];
      e.life -= dt;
      if (e.life <= 0) {
        this.scene.remove(e.mesh);
        this.explosions.splice(i, 1);
      } else {
        const p = 1 - e.life / e.maxLife;
        e.mesh.scale.setScalar(0.5 + p * e.maxRadius);
      }
    }
    for (let i = this.rockets.length - 1; i >= 0; i--) {
      const r = this.rockets[i];
      r.life -= dt;
      _stepVec.copy(r.vel).multiplyScalar(dt);
      const stepLen = _stepVec.length();
      _rayDir.copy(_stepVec).normalize();
      this.raycaster.set(r.pos, _rayDir);
      this.raycaster.far = stepLen + 0.25;
      const hits = this.raycaster.intersectObjects(this.arena.shootables, false);

      if (hits.length > 0 || r.life <= 0) {
        const impactPos = hits.length > 0 ? hits[0].point : r.pos;
        this.scene.remove(r.mesh);
        this.rockets.splice(i, 1);
        this.triggerExplosion(
          impactPos,
          WEAPON_SPECS.rocket.splashRadius ?? 6.2,
          WEAPON_SPECS.rocket.damage
        );
      } else {
        r.pos.add(_stepVec);
        r.mesh.position.copy(r.pos);
        this.spawnSparks(r.pos, 1);
      }
    }

    // Handle Death & Respawn state before active movement/shooting
    if (this.isDead) {
      this.respawnTimer = Math.max(0, this.respawnTimer - dt);
      this.camera.position.set(
        this.position.x,
        this.position.y + 0.45,
        this.position.z
      );
      this.camera.rotation.set(-0.22, this.yaw, 0.28);
      if (this.camera.fov !== this.baseFov) {
        this.camera.fov = this.baseFov;
        this.camera.updateProjectionMatrix();
      }
      if (this.respawnTimer <= 0) {
        const threats = this.botManager
          ? this.botManager.getBotPositions().map((p) => ({ x: p.x, z: p.z }))
          : [];
        const sp = pickSafeSpawnPoint(this.arena.spawnPoints, threats, 26);
        this.respawnAt(sp);
      }
      return;
    }

    if (this.spawnProtection > 0) {
      this.spawnProtection = Math.max(0, this.spawnProtection - dt);
    }

    // 2. Gather movement input
    let moveForward = 0;
    let moveRight = 0;
    if (allowInput) {
      if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) moveForward += 1;
      if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) moveForward -= 1;
      if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) moveRight += 1;
      if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) moveRight -= 1;
      moveRight += this.touchMoveX;
      moveForward += this.touchMoveY;
    }

    const wantsSprint =
      allowInput &&
      (this.keys.has('ShiftLeft') ||
        this.keys.has('ShiftRight') ||
        Math.hypot(this.touchMoveX, this.touchMoveY) > 0.88) &&
      moveForward > 0.25 &&
      !(this.mouseAdsHeld || this.touchAdsHeld);

    if (wantsSprint && this.stamina > 4) {
      this.sprinting = true;
      this.stamina = Math.max(0, this.stamina - 20 * dt);
    } else {
      this.sprinting = false;
      this.stamina = Math.min(100, this.stamina + 28 * dt);
    }

    _forward.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    _right.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
    _wishDir.set(0, 0, 0);
    _wishDir.addScaledVector(_forward, moveForward);
    _wishDir.addScaledVector(_right, moveRight);
    if (_wishDir.lengthSq() > 1) _wishDir.normalize();

    const targetSpeed = this.sprinting ? SPRINT_SPEED : WALK_SPEED;
    const accel = this.grounded ? 14.0 : 5.5;
    this.velocity.x = THREE.MathUtils.damp(
      this.velocity.x,
      _wishDir.x * targetSpeed,
      accel,
      dt
    );
    this.velocity.z = THREE.MathUtils.damp(
      this.velocity.z,
      _wishDir.z * targetSpeed,
      accel,
      dt
    );

    if (this.grounded) this.coyoteTimer = COYOTE_TIME;
    else this.coyoteTimer = Math.max(0, this.coyoteTimer - dt);
    this.jumpBufferTimer = Math.max(0, this.jumpBufferTimer - dt);

    if (allowInput && this.jumpBufferTimer > 0 && this.coyoteTimer > 0) {
      this.velocity.y = JUMP_VELOCITY;
      this.grounded = false;
      this.coyoteTimer = 0;
      this.jumpBufferTimer = 0;
      this.audio.playJump();
    }

    // Jump Pad kinetic boost check
    this.jumpPadCooldown = Math.max(0, this.jumpPadCooldown - dt);
    if (this.jumpPadCooldown <= 0) {
      for (const pad of this.arena.collision.jumpPads) {
        const dx = this.position.x - pad.x;
        const dz = this.position.z - pad.z;
        if (
          dx * dx + dz * dz < pad.radius * pad.radius &&
          Math.abs(this.position.y - pad.y) < 0.85
        ) {
          this.velocity.y = pad.boostY;
          this.velocity.x += pad.boostHorizX;
          this.velocity.z += pad.boostHorizZ;
          this.grounded = false;
          this.jumpPadCooldown = 0.45;
          this.audio.playJumpPad();
          break;
        }
      }
    }

    this.velocity.y -= GRAVITY * dt;
    this.position.x += this.velocity.x * dt;
    this.position.z += this.velocity.z * dt;
    this.resolveHorizontalCollisions();

    const prevGrounded = this.grounded;
    const totalDy = this.velocity.y * dt;
    const subSteps = Math.max(1, Math.min(16, Math.ceil(Math.abs(totalDy) / 0.14)));
    const subDy = totalDy / subSteps;
    let landedThisStep = false;
    let supportMetal = this.onMetalSurface;

    for (let s = 0; s < subSteps; s++) {
      const prevY = this.position.y;
      this.position.y += subDy;
      this.resolveVerticalHeadCollision(prevY);

      const support = this.sampleSupportHeight(
        this.position.x,
        this.position.z,
        prevY,
        this.position.y
      );
      if (this.position.y <= support.height) {
        if (!prevGrounded && this.velocity.y < -5.5) this.audio.playLand();
        this.position.y = support.height;
        this.velocity.y = 0;
        landedThisStep = true;
        supportMetal = support.metal;
        break;
      }
    }

    if (landedThisStep) {
      this.grounded = true;
      this.onMetalSurface = supportMetal;
    } else {
      this.grounded = false;
    }

    // Hard ground floor clamp + horizontal re-projection to guarantee zero map fall-throughs
    if (this.position.y < 0) {
      this.position.y = 0;
      if (this.velocity.y < 0) this.velocity.y = 0;
      this.grounded = true;
    }
    this.resolveHorizontalCollisions();

    // Safety void recovery in case of extreme edge displacement
    if (this.position.y < -8.0) {
      this.position.copy(this.spawnPoint);
      this.velocity.set(0, 0, 0);
      this.grounded = true;
      this.coyoteTimer = COYOTE_TIME;
      this.pickupNotice = 'REPOSITIONED TO DEPLOYMENT';
      this.pickupNoticeTimer = 2.0;
    }

    // Medkit, Armor & Weapon Pickups check
    for (const p of this.arena.pickups) {
      if (p.cooldown > 0 || this.position.distanceTo(p.position) >= 1.75) {
        continue;
      }
      if (p.kind === 'medkit') {
        if (this.health < MAX_HEALTH) {
          this.health = Math.min(MAX_HEALTH, this.health + 45);
          p.cooldown = 12.0;
          this.audio.playPickup();
          this.pickupNotice = '+45 HEALTH RESTORED';
          this.pickupNoticeTimer = 2.2;
        }
      } else if (p.kind === 'armor') {
        if (this.armor < MAX_ARMOR) {
          this.armor = Math.min(MAX_ARMOR, this.armor + 50);
          p.cooldown = 14.0;
          this.audio.playPickup();
          this.pickupNotice = '+50 ARMOR EQUIPPED';
          this.pickupNoticeTimer = 2.2;
        }
      } else if (p.kind === 'weapon' && p.weaponId) {
        const spec = WEAPON_SPECS[p.weaponId];
        if (!spec) continue;
        this.magAmmo[p.weaponId] = spec.magSize;
        this.reserveAmmo[p.weaponId] = spec.maxReserve;
        p.cooldown = 10.0;
        this.audio.playPickup();
        this.pickupNotice = `${spec.name} RESUPPLIED`;
        this.pickupNoticeTimer = 2.6;
        if (this.activeWeapon !== p.weaponId) {
          this.switchWeapon(p.weaponId);
        }
      }
    }

    // Footsteps
    const horizSpeed = Math.hypot(this.velocity.x, this.velocity.z);
    if (this.grounded && horizSpeed > 1.8) {
      this.stepTimer -= dt * (this.sprinting ? 1.45 : 1.0);
      if (this.stepTimer <= 0) {
        this.audio.playFootstep(this.onMetalSurface);
        this.stepTimer = 0.42;
      }
    } else {
      this.stepTimer = 0.12;
    }

    // Weapon switching timer
    if (this.switchTimer > 0) {
      this.switchTimer = Math.max(0, this.switchTimer - dt);
    }

    // Reload timer
    const spec = WEAPON_SPECS[this.activeWeapon];
    if (this.reloading) {
      this.reloadTimer += dt;
      const p = this.reloadTimer / spec.reloadDuration;
      if (p > 0.12 && this.reloadStagePlayed < 1) {
        this.audio.playReloadStage('out');
        this.reloadStagePlayed = 1;
      } else if (p > 0.56 && this.reloadStagePlayed < 2) {
        this.audio.playReloadStage('in');
        this.reloadStagePlayed = 2;
      } else if (p > 0.8 && this.reloadStagePlayed < 3) {
        this.audio.playReloadStage('bolt');
        this.reloadStagePlayed = 3;
      }

      if (this.reloadTimer >= spec.reloadDuration) {
        const needed = spec.magSize - this.magAmmo[this.activeWeapon];
        const loaded = Math.min(needed, this.reserveAmmo[this.activeWeapon]);
        this.magAmmo[this.activeWeapon] += loaded;
        this.reserveAmmo[this.activeWeapon] -= loaded;
        if (this.reserveAmmo[this.activeWeapon] === 0) {
          this.reserveAmmo[this.activeWeapon] = spec.maxReserve;
        }
        this.reloading = false;
        this.reloadTimer = 0;
      }
    }

    // Sync camera pose before firing so flick shots have zero 1-frame latency
    this.camera.position.set(
      this.position.x,
      this.position.y + EYE_HEIGHT,
      this.position.z
    );
    this.camera.rotation.set(this.pitch + this.recoilPitch, this.yaw, 0);

    // Fire handling (supports AUTO, BURST, SEMI/PUMP/BOLT/ROCKET)
    this.fireCooldown = Math.max(0, this.fireCooldown - dt);
    this.muzzleFlashTimer = Math.max(0, this.muzzleFlashTimer - dt);

    const canFire =
      allowInput && !this.reloading && this.switchTimer <= 0;
    const held = this.mouseFireHeld || this.touchFireHeld;
    const justPressed = this.mouseFireJustPressed || this.touchFireJustPressed;
    this.mouseFireJustPressed = false;
    this.touchFireJustPressed = false;

    if (canFire && this.burstRemaining > 0) {
      this.burstTimer -= dt;
      if (this.burstTimer <= 0) {
        this.fireSingleRound();
        this.burstRemaining--;
        this.burstTimer = spec.burstInterval ?? 0.06;
      }
    } else if (canFire && this.fireCooldown <= 0) {
      const wantShot =
        spec.fireMode === 'AUTO' ? held : justPressed;
      if (wantShot) {
        if (spec.fireMode === 'BURST') {
          this.fireSingleRound();
          this.burstRemaining = (spec.burstCount ?? 3) - 1;
          this.burstTimer = spec.burstInterval ?? 0.06;
          this.fireCooldown = spec.fireInterval;
        } else {
          this.fireSingleRound();
          this.fireCooldown = spec.fireInterval;
        }
      }
    }

    this.recoilKick = THREE.MathUtils.damp(this.recoilKick, 0, 15, dt);
    this.recoilPitch = THREE.MathUtils.damp(this.recoilPitch, 0, 11, dt);
    this.cameraShake = THREE.MathUtils.damp(this.cameraShake, 0, 12, dt);

    const shakeX = (Math.random() - 0.5) * this.cameraShake;
    const shakeY = (Math.random() - 0.5) * this.cameraShake;
    this.camera.position.set(
      this.position.x + shakeX,
      this.position.y + EYE_HEIGHT + shakeY,
      this.position.z
    );
    this.camera.rotation.set(this.pitch + this.recoilPitch, this.yaw, 0);

    const adsHeld = allowInput && (this.mouseAdsHeld || this.touchAdsHeld);
    this.weapon.update({
      dt,
      elapsed,
      weaponId: this.activeWeapon,
      moveSpeed: horizSpeed,
      maxSpeed: SPRINT_SPEED,
      grounded: this.grounded,
      sprinting: this.sprinting,
      adsHeld,
      lookDeltaX: this.pendingLookX,
      lookDeltaY: this.pendingLookY,
      recoilKick: this.recoilKick,
      reloadProgress: this.reloading ? this.reloadTimer / spec.reloadDuration : 0,
      reloading: this.reloading,
      switchProgress:
        this.switchTimer > 0 ? this.switchTimer / this.switchDuration : 0,
      muzzleFlashTimer: this.muzzleFlashTimer,
      ammo: this.magAmmo[this.activeWeapon],
      magSize: spec.magSize,
    });
    this.pendingLookX = 0;
    this.pendingLookY = 0;

    const targetFov = THREE.MathUtils.lerp(
      this.baseFov,
      this.baseFov * spec.adsFovRatio,
      this.weapon.getAdsFactor()
    );
    if (Math.abs(this.camera.fov - targetFov) > 0.05) {
      this.camera.fov = targetFov;
      this.camera.updateProjectionMatrix();
    }
  }

  public getHudState(): Omit<
    HudSnapshot,
    | 'fps'
    | 'pointerLocked'
    | 'isTouchDevice'
    | 'playerKills'
    | 'topBotKills'
    | 'matchTimeRemaining'
    | 'matchKillLimit'
    | 'killFeed'
    | 'scoreboard'
    | 'scoreboardOpen'
    | 'botDifficulty'
  > {
    const spec = WEAPON_SPECS[this.activeWeapon];
    const speed = Math.hypot(this.velocity.x, this.velocity.z);
    const ads = this.weapon.getAdsFactor();
    const spread =
      (spec.hipSpread * 950 +
        speed * 1.4 +
        this.recoilKick * 18 +
        (this.grounded ? 0 : 10)) *
      (1 - ads * 0.85);

    const headingDeg =
      (((-this.yaw * 180) / Math.PI) % 360 + 360) % 360;
    const dxAir = 160 - this.position.x;
    const dzAir = 0 - this.position.z;
    const airportDistance = Math.round(Math.hypot(dxAir, dzAir));
    const airportBearingDeg =
      (((Math.atan2(dxAir, -dzAir) * 180) / Math.PI) % 360 + 360) % 360;

    return {
      weaponId: this.activeWeapon,
      weaponName: spec.name,
      fireMode: spec.fireMode,
      slot: spec.slot,
      ammo: this.magAmmo[this.activeWeapon],
      magSize: spec.magSize,
      reserveAmmo: this.reserveAmmo[this.activeWeapon],
      reloading: this.reloading,
      reloadProgress: this.reloading
        ? this.reloadTimer / spec.reloadDuration
        : 0,
      adsFactor: ads,
      sprinting: this.sprinting,
      grounded: this.grounded,
      speed,
      stamina: this.stamina,
      health: Math.round(this.health),
      maxHealth: MAX_HEALTH,
      armor: Math.round(this.armor),
      maxArmor: MAX_ARMOR,
      shield: Math.round(this.armor),
      crosshairSpread: spread,
      zoneName: this.arena.getZoneName(
        this.position.x,
        this.position.y,
        this.position.z
      ),
      pickupNotice: this.pickupNotice,
      slotAmmos: WEAPON_ORDER.map((id) => this.magAmmo[id]),
      isDead: this.isDead,
      respawnTimer: this.respawnTimer,
      spawnProtection: this.spawnProtection,
      damageFlash: this.damageFlash,
      damageDirDeg: this.damageDirDeg,
      hitMarker: this.hitMarker,
      playerDeaths: this.deaths,
      headingDeg,
      airportBearingDeg,
      airportDistance,
    };
  }

  public dispose(): void {
    for (const r of this.rockets) this.scene.remove(r.mesh);
    for (const e of this.explosions) this.scene.remove(e.mesh);
    for (const t of this.tracers) this.scene.remove(t.line);
    for (const f of this.flares) this.scene.remove(f.mesh);
    for (const m of this.impactMarks) this.scene.remove(m);
    for (const s of this.sparks) this.scene.remove(s.mesh);
    for (const d of this.disposables) d.dispose();
  }
}

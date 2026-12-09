import * as THREE from 'three';
import type { AudioSynth } from '../engine/AudioSynth';
import type {
  DamagePopupEvent,
  HudSnapshot,
  PlayerLoadout,
  SpawnPoint,
  WeaponAttachmentLoadout,
  WeaponId,
  WeaponSpec,
} from '../types/game';
import type { ArenaInstance, ExplosiveBarrel, WeaponPickup } from './ArenaBuilder';
import type { BotManager } from './BotController';
import {
  DEFAULT_ATTACHMENTS,
} from './CharacterDefinitions';
import {
  applyArmorDamage,
  MAX_ARMOR,
  MAX_HEALTH,
  pickSafeSpawnPoint,
  RESPAWN_DELAY_SEC,
  SPAWN_PROTECTION_SEC,
} from './CombatRules';
import { DEFAULT_LOADOUT } from './LoadoutStore';
import {
  resolveEffectiveWeaponSpec,
  WEAPON_ORDER,
  WEAPON_SPECS,
} from './WeaponDefinitions';
import type { WeaponViewmodel } from './WeaponViewmodel';

const PLAYER_RADIUS = 0.42;
const STAND_HEIGHT = 1.78;
const CROUCH_HEIGHT = 1.18;
const STAND_EYE_HEIGHT = 1.6;
const CROUCH_EYE_HEIGHT = 1.02;
const WALK_SPEED = 7.2;
const SPRINT_SPEED = 10.8;
const CROUCH_SPEED = 4.35;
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
  mat: THREE.LineBasicMaterial;
  positions: Float32Array;
  life: number;
}

interface LightningArc {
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

interface FlyingGrenade {
  mesh: THREE.Group;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  fuse: number;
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
  private onRemotePlayerHit?: (
    targetId: string,
    hitZone: 'head' | 'body',
    weaponId: WeaponId,
    hitPoint: THREE.Vector3
  ) => void;
  private onLocalWeaponFire?: (
    weaponId: WeaponId,
    start: THREE.Vector3,
    end: THREE.Vector3
  ) => void;
  private onRemoteSplash?: (
    center: THREE.Vector3,
    radius: number,
    damage: number,
    weaponId: WeaponId
  ) => void;

  private loadout: PlayerLoadout = {
    ...DEFAULT_LOADOUT,
    outfit: { ...DEFAULT_LOADOUT.outfit },
    weaponSkins: { ...DEFAULT_LOADOUT.weaponSkins },
    weaponAttachments: {},
  };
  private fieldUpgrades: Partial<Record<WeaponId, WeaponAttachmentLoadout>> = {};

  // Combat vitals & match stats
  private health = MAX_HEALTH;
  private armor = MAX_ARMOR;
  private currentMaxArmor = MAX_ARMOR;
  private isDead = false;
  private isEliminated = false;
  private allowRespawn = true;
  private respawnTimer = 0;
  private spawnProtection = SPAWN_PROTECTION_SEC;
  private damageFlash = 0;
  private damageDirDeg = 0;
  private hitMarker: 'none' | 'body' | 'head' | 'kill' = 'none';
  private hitMarkerTimer = 0;
  private killStreak = 0;
  private bestKillStreak = 0;
  private killStreakTimer = 0;
  private killStreakLabel: string | null = null;
  private readonly damagePopups: DamagePopupEvent[] = [];
  private nextDamagePopupId = 1;
  private zoneDamageCarry = 0;
  public shotsFired = 0;
  public shotsHit = 0;
  public headshots = 0;
  public deaths = 0;
  public damageDealt = 0;

  // Backpack & Tactical Utility Belt (Free Fire-inspired scavenging depth)
  private backpackLevel: 1 | 2 | 3 = 1;
  private medkits = 1;
  private grenades = 1;
  private grenadeThrowCooldown = 0;
  private meleeCooldown = 0;
  private lootPrompt: string | null = null;
  private nearbyLoot: WeaponPickup | null = null;

  // Pooled combat VFX
  private readonly sparks: ImpactSpark[] = [];
  private readonly flares: ImpactFlare[] = [];
  private readonly impactMarks: THREE.Mesh[] = [];
  private nextImpactMarkIdx = 0;
  private readonly tracers: TracerStreak[] = [];
  private readonly lightningArcs: LightningArc[] = [];
  private readonly rockets: FlyingRocket[] = [];
  private readonly activeGrenades: FlyingGrenade[] = [];
  private readonly explosions: ExplosionRing[] = [];
  private readonly rocketGeo: THREE.CylinderGeometry;
  private readonly rocketMat: THREE.MeshBasicMaterial;
  private readonly grenadeBodyGeo: THREE.SphereGeometry;
  private readonly grenadeBodyMat: THREE.MeshStandardMaterial;
  private readonly grenadePinGeo: THREE.CylinderGeometry;
  private readonly grenadePinMat: THREE.MeshStandardMaterial;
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
  private crouching = false;
  private crouchFactor = 0;
  private coyoteTimer = 0;
  private jumpBufferTimer = 0;
  private jumpPadCooldown = 0;
  private stepTimer = 0;
  private stamina = 100;
  private sprinting = false;
  private cameraShake = 0;

  // 11-Weapon Futuristic Arsenal state (10 Guns + Slot 11 Tactical Knife)
  private activeWeapon: WeaponId = 'ar';
  private dualShotLeft = false;
  private readonly magAmmo: Record<WeaponId, number> = {
    ar: WEAPON_SPECS.ar.magSize,
    sniper: WEAPON_SPECS.sniper.magSize,
    shotgun: WEAPON_SPECS.shotgun.magSize,
    plasma: WEAPON_SPECS.plasma.magSize,
    pistol: WEAPON_SPECS.pistol.magSize,
    minigun: WEAPON_SPECS.minigun.magSize,
    rocket: WEAPON_SPECS.rocket.magSize,
    thunderbolt: WEAPON_SPECS.thunderbolt.magSize,
    burst: WEAPON_SPECS.burst.magSize,
    smg: WEAPON_SPECS.smg.magSize,
    knife: WEAPON_SPECS.knife.magSize,
  };
  private readonly reserveAmmo: Record<WeaponId, number> = {
    ar: WEAPON_SPECS.ar.maxReserve,
    sniper: WEAPON_SPECS.sniper.maxReserve,
    shotgun: WEAPON_SPECS.shotgun.maxReserve,
    plasma: WEAPON_SPECS.plasma.maxReserve,
    pistol: WEAPON_SPECS.pistol.maxReserve,
    minigun: WEAPON_SPECS.minigun.maxReserve,
    rocket: WEAPON_SPECS.rocket.maxReserve,
    thunderbolt: WEAPON_SPECS.thunderbolt.maxReserve,
    burst: WEAPON_SPECS.burst.maxReserve,
    smg: WEAPON_SPECS.smg.maxReserve,
    knife: 0,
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

    for (let i = 0; i < 12; i++) {
      const mat = new THREE.LineBasicMaterial({
        color: 0xffd28a,
        transparent: true,
        opacity: 0.85,
      });
      this.disposables.push(mat);
      const positions = new Float32Array(6);
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      this.disposables.push(geo);
      const line = new THREE.Line(geo, mat);
      line.visible = false;
      line.frustumCulled = false;
      scene.add(line);
      this.tracers.push({ line, mat, positions, life: 0 });
    }

    const lightningMat = new THREE.LineBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.96,
    });
    this.disposables.push(lightningMat);
    for (let i = 0; i < 8; i++) {
      const positions = new Float32Array(7 * 3);
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      this.disposables.push(geo);
      const line = new THREE.Line(geo, lightningMat);
      line.visible = false;
      line.frustumCulled = false;
      scene.add(line);
      this.lightningArcs.push({ line, positions, life: 0 });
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
    this.grenadeBodyGeo = new THREE.SphereGeometry(0.11, 10, 8);
    this.grenadeBodyMat = new THREE.MeshStandardMaterial({
      color: 0x455638,
      roughness: 0.65,
      metalness: 0.2,
    });
    this.grenadePinGeo = new THREE.CylinderGeometry(0.035, 0.04, 0.06, 8);
    this.grenadePinMat = new THREE.MeshStandardMaterial({
      color: 0xd49b38,
      roughness: 0.4,
      metalness: 0.7,
    });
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
      this.grenadeBodyGeo,
      this.grenadeBodyMat,
      this.grenadePinGeo,
      this.grenadePinMat,
      this.expGeo,
      this.expMat,
      this.expCoreMat
    );
  }

  private getEffectiveAttachments(id: WeaponId): WeaponAttachmentLoadout {
    return {
      ...DEFAULT_ATTACHMENTS,
      ...(this.loadout.weaponAttachments[id] ?? {}),
      ...(this.fieldUpgrades[id] ?? {}),
    };
  }

  private getEffectiveSpec(id: WeaponId): WeaponSpec {
    return resolveEffectiveWeaponSpec(id, this.getEffectiveAttachments(id));
  }

  private getMaxMedkits(): number {
    return this.backpackLevel === 3 ? 6 : this.backpackLevel === 2 ? 4 : 2;
  }

  private getMaxGrenades(): number {
    return this.backpackLevel === 3 ? 4 : this.backpackLevel === 2 ? 3 : 2;
  }

  private syncActiveWeaponVisual(): void {
    const skin = this.loadout.weaponSkins[this.activeWeapon] ?? 'standard';
    const att = this.getEffectiveAttachments(this.activeWeapon);
    this.weapon.applyCustomization(
      this.activeWeapon,
      skin,
      att,
      this.loadout.outfit.jacket
    );
  }

  public setLoadout(loadout: PlayerLoadout): void {
    this.loadout = {
      ...loadout,
      outfit: { ...loadout.outfit },
      weaponSkins: { ...loadout.weaponSkins },
      weaponAttachments: { ...loadout.weaponAttachments },
    };
    this.syncActiveWeaponVisual();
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

  public setMultiplayerCallbacks(callbacks: {
    onRemotePlayerHit?: (
      targetId: string,
      hitZone: 'head' | 'body',
      weaponId: WeaponId,
      hitPoint: THREE.Vector3
    ) => void;
    onLocalWeaponFire?: (
      weaponId: WeaponId,
      start: THREE.Vector3,
      end: THREE.Vector3
    ) => void;
    onRemoteSplash?: (
      center: THREE.Vector3,
      radius: number,
      damage: number,
      weaponId: WeaponId
    ) => void;
  }): void {
    this.onRemotePlayerHit = callbacks.onRemotePlayerHit;
    this.onLocalWeaponFire = callbacks.onLocalWeaponFire;
    this.onRemoteSplash = callbacks.onRemoteSplash;
  }

  public setAllowRespawn(enabled: boolean): void {
    this.allowRespawn = enabled;
  }

  public isPlayerEliminated(): boolean {
    return this.isEliminated;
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

  public getBestKillStreak(): number {
    return this.bestKillStreak;
  }

  public getActiveWeaponId(): WeaponId {
    return this.activeWeapon;
  }

  public isCrouching(): boolean {
    return this.crouching;
  }

  public registerKill(killsDelta = 1): void {
    if (killsDelta <= 0) return;
    this.killStreak += killsDelta;
    if (this.killStreak > this.bestKillStreak) {
      this.bestKillStreak = this.killStreak;
    }
    this.killStreakTimer = 5.5;
    if (this.killStreak >= 5) {
      this.killStreakLabel = `TITAN RAMPAGE ×${this.killStreak}`;
    } else if (this.killStreak === 4) {
      this.killStreakLabel = 'MEGA KILL';
    } else if (this.killStreak === 3) {
      this.killStreakLabel = 'TRIPLE KILL';
    } else if (this.killStreak === 2) {
      this.killStreakLabel = 'DOUBLE KILL';
    } else {
      this.killStreakLabel = null;
    }
  }

  public notifyRemoteHitConfirmed(
    amount: number,
    headshot: boolean,
    killed: boolean,
    worldPos?: THREE.Vector3
  ): void {
    if (amount > 0) {
      this.shotsHit++;
      this.damageDealt += amount;
      if (headshot) this.headshots++;
      if (worldPos) {
        this.spawnDamagePopup(worldPos, amount, headshot);
      }
    }
    if (killed) {
      this.registerKill(1);
    }
    this.hitMarker = killed ? 'kill' : headshot ? 'head' : 'body';
    this.hitMarkerTimer = killed ? 0.34 : 0.22;
    this.audio.playHitmarker(headshot);
    if (killed) this.audio.playKillConfirm();
  }

  public spawnDamagePopup(
    worldPos: THREE.Vector3,
    amount: number,
    headshot: boolean
  ): void {
    if (amount <= 0) return;
    const projected = worldPos.clone().project(this.camera);
    let xPct = 50 + (Math.random() - 0.5) * 6;
    let yPct = 45 + (Math.random() - 0.5) * 5;
    if (projected.z < 1) {
      xPct = THREE.MathUtils.clamp((projected.x * 0.5 + 0.5) * 100 + (Math.random() - 0.5) * 3, 18, 82);
      yPct = THREE.MathUtils.clamp((-projected.y * 0.5 + 0.5) * 100 - 3, 16, 76);
    }
    this.damagePopups.push({
      id: this.nextDamagePopupId++,
      amount: Math.round(amount),
      headshot,
      xPct,
      yPct,
      ttl: 0.85,
    });
    if (this.damagePopups.length > 8) {
      this.damagePopups.shift();
    }
  }

  public applyZoneDamage(rawAmount: number): boolean {
    if (this.isDead || rawAmount <= 0) return false;
    this.zoneDamageCarry += rawAmount;
    if (this.zoneDamageCarry < 1) return false;
    const dmg = Math.floor(this.zoneDamageCarry);
    this.zoneDamageCarry -= dmg;
    this.health = Math.max(0, this.health - dmg);
    this.damageFlash = Math.max(this.damageFlash, 0.42);
    if (this.health <= 0) {
      this.isDead = true;
      this.isEliminated = !this.allowRespawn;
      this.respawnTimer = this.allowRespawn ? RESPAWN_DELAY_SEC : 999;
      this.deaths++;
      this.killStreak = 0;
      this.killStreakLabel = null;
      this.crouching = false;
      this.crouchFactor = 0;
      this.clearInputs();
      this.burstRemaining = 0;
      this.reloading = false;
      this.onPlayerDeath?.('SAFE ZONE', 'RADIATION');
      return true;
    }
    return false;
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
      this.isEliminated = !this.allowRespawn;
      this.respawnTimer = this.allowRespawn ? RESPAWN_DELAY_SEC : 999;
      this.deaths++;
      this.killStreak = 0;
      this.killStreakLabel = null;
      this.crouching = false;
      this.crouchFactor = 0;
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
    this.currentMaxArmor = MAX_ARMOR;
    this.isDead = false;
    this.isEliminated = false;
    this.respawnTimer = 0;
    this.spawnProtection = SPAWN_PROTECTION_SEC;
    this.damageFlash = 0;
    this.hitMarker = 'none';
    this.hitMarkerTimer = 0;
    this.reloading = false;
    this.burstRemaining = 0;
    this.crouching = false;
    this.crouchFactor = 0;
    const spec = this.getEffectiveSpec(this.activeWeapon);
    if (this.magAmmo[this.activeWeapon] <= 0 && spec.fireMode !== 'MELEE') {
      this.magAmmo[this.activeWeapon] = spec.magSize;
    }
    this.syncActiveWeaponVisual();
    this.clearInputs();
  }

  public resetForMatch(sp: SpawnPoint): void {
    this.shotsFired = 0;
    this.shotsHit = 0;
    this.headshots = 0;
    this.deaths = 0;
    this.damageDealt = 0;
    this.killStreak = 0;
    this.bestKillStreak = 0;
    this.killStreakTimer = 0;
    this.killStreakLabel = null;
    this.damagePopups.length = 0;
    this.zoneDamageCarry = 0;
    this.isEliminated = false;
    this.fieldUpgrades = {};
    this.backpackLevel = 1;
    this.medkits = 1;
    this.grenades = 1;
    this.currentMaxArmor = MAX_ARMOR;
    for (const id of WEAPON_ORDER) {
      const spec = this.getEffectiveSpec(id);
      this.magAmmo[id] = spec.magSize;
      this.reserveAmmo[id] = spec.maxReserve;
    }
    this.activeWeapon = this.loadout.primaryWeapon || 'ar';
    this.switchTimer = 0;
    this.pickupNotice = null;
    this.pickupNoticeTimer = 0;
    this.lootPrompt = null;
    this.nearbyLoot = null;
    for (const g of this.activeGrenades) {
      this.scene.remove(g.mesh);
    }
    this.activeGrenades.length = 0;
    this.respawnAt(sp);
  }

  public setSpawnPoint(x: number, y: number, z: number): void {
    this.spawnPoint.set(x, y, z);
  }

  public switchWeapon(id: WeaponId): void {
    if (id === this.activeWeapon) return;
    const spec = this.getEffectiveSpec(id);
    this.activeWeapon = id;
    this.reloading = false;
    this.reloadTimer = 0;
    this.burstRemaining = 0;
    this.switchDuration = spec.switchDuration;
    this.switchTimer = this.switchDuration;
    this.syncActiveWeaponVisual();
    this.audio.playSwitch();
  }

  public cycleWeapon(dir: 1 | -1): void {
    const idx = WEAPON_ORDER.indexOf(this.activeWeapon);
    const nextIdx = (idx + dir + WEAPON_ORDER.length) % WEAPON_ORDER.length;
    this.switchWeapon(WEAPON_ORDER[nextIdx]);
  }

  public toggleCrouch(): void {
    if (this.crouching) {
      if (this.hasHeadroomForStand()) {
        this.crouching = false;
      }
    } else {
      this.crouching = true;
    }
  }

  private hasHeadroomForStand(): boolean {
    for (const b of this.arena.collision.boxes) {
      if (
        this.position.x + PLAYER_RADIUS > b.minX &&
        this.position.x - PLAYER_RADIUS < b.maxX &&
        this.position.z + PLAYER_RADIUS > b.minZ &&
        this.position.z - PLAYER_RADIUS < b.maxZ
      ) {
        if (b.minY >= this.position.y + 0.5 && b.minY < this.position.y + STAND_HEIGHT) {
          return false;
        }
      }
    }
    return true;
  }

  public triggerMelee(): void {
    if (this.isDead || this.meleeCooldown > 0) return;
    if (this.activeWeapon !== 'knife') {
      this.switchWeapon('knife');
      this.switchTimer = 0.08;
    }
    this.performMeleeSlash();
  }

  private performMeleeSlash(): void {
    if (this.meleeCooldown > 0) return;
    const spec = WEAPON_SPECS.knife;
    this.meleeCooldown = spec.fireInterval;
    this.fireCooldown = spec.fireInterval;
    this.weapon.triggerMeleeSwing();
    this.audio.playKnifeSlash();

    _rayOrigin.copy(this.camera.position);
    _rayDir.set(0, 0, -1).applyQuaternion(this.camera.quaternion).normalize();
    this.raycaster.set(_rayOrigin, _rayDir);
    this.raycaster.far = spec.meleeRange ?? 2.85;
    const hits = this.raycaster.intersectObjects(this.arena.shootables, false);
    if (hits.length > 0) {
      const hitObj = hits[0].object;
      const remoteId = hitObj.userData?.remotePlayerId as string | undefined;
      if (remoteId && this.onRemotePlayerHit) {
        const zone = hitObj.userData?.hitZone === 'head' ? 'head' : 'body';
        this.onRemotePlayerHit(remoteId, zone, 'knife', hits[0].point);
        this.spawnSparks(hits[0].point, 6);
        return;
      }
      const botId = hitObj.userData?.botId as string | undefined;
      if (botId && this.botManager) {
        const zone = hitObj.userData?.hitZone === 'head' ? 'head' : 'body';
        const rep = this.botManager.applyHitToBot(
          botId,
          zone,
          'knife',
          this.position,
          true
        );
        if (rep && !rep.blockedBySpawnProtection) {
          this.shotsHit++;
          this.damageDealt += rep.damageApplied;
          if (rep.headshot) this.headshots++;
          this.spawnDamagePopup(hits[0].point, rep.damageApplied, rep.headshot);
          if (rep.killed) this.registerKill(1);
          this.hitMarker = rep.killed ? 'kill' : rep.headshot ? 'head' : 'body';
          this.hitMarkerTimer = rep.killed ? 0.34 : 0.22;
          this.audio.playHitmarker(rep.headshot);
          if (rep.killed) this.audio.playKillConfirm();
          this.spawnSparks(hits[0].point, 6);
        }
        return;
      }
      const barrelId = hitObj.userData?.barrelId;
      if (typeof barrelId === 'number') {
        const barrel = this.arena.barrels[barrelId];
        if (barrel) this.damageBarrel(barrel, spec.damage);
      }
      this.audio.playHitImpact(Boolean(hitObj.userData?.isMetal), hits[0].distance);
      this.spawnSparks(hits[0].point, 4);
    }
  }

  public throwGrenade(): void {
    if (this.isDead || this.grenades <= 0 || this.grenadeThrowCooldown > 0) return;
    this.grenades--;
    this.grenadeThrowCooldown = 0.65;
    this.audio.playGrenadePin();

    const gGroup = new THREE.Group();
    const body = new THREE.Mesh(this.grenadeBodyGeo, this.grenadeBodyMat);
    const cap = new THREE.Mesh(this.grenadePinGeo, this.grenadePinMat);
    cap.position.y = 0.11;
    gGroup.add(body, cap);

    _rayDir.set(0, 0, -1).applyQuaternion(this.camera.quaternion).normalize();
    const startPos = this.camera.position.clone().addScaledVector(_rayDir, 0.55);
    gGroup.position.copy(startPos);
    this.scene.add(gGroup);

    const throwVel = _rayDir.clone().multiplyScalar(19.5);
    throwVel.y += 3.6;

    this.activeGrenades.push({
      mesh: gGroup,
      pos: startPos,
      vel: throwVel,
      fuse: 2.0,
    });
    this.pickupNotice = `FRAG THROWN · ${this.grenades} LEFT`;
    this.pickupNoticeTimer = 1.4;
  }

  public useMedkit(): void {
    if (this.isDead) return;
    if (this.medkits <= 0) {
      this.pickupNotice = 'NO MEDKITS IN BACKPACK';
      this.pickupNoticeTimer = 1.3;
      return;
    }
    if (this.health >= MAX_HEALTH) {
      this.pickupNotice = 'HEALTH ALREADY FULL';
      this.pickupNoticeTimer = 1.2;
      return;
    }
    this.medkits--;
    this.health = Math.min(MAX_HEALTH, this.health + 45);
    this.audio.playHeal();
    this.pickupNotice = `+45 HP MEDKIT USED (${this.medkits} LEFT)`;
    this.pickupNoticeTimer = 1.8;
  }

  public interactLoot(): void {
    if (this.isDead || !this.nearbyLoot) return;
    this.collectPickup(this.nearbyLoot, true);
  }

  public handleKeyDown(code: string): void {
    this.keys.add(code);
    if (code === 'Space') this.jumpBufferTimer = JUMP_BUFFER_TIME;
    if (code === 'KeyR') this.startReload();
    if (code === 'KeyC' || code === 'ControlLeft') this.toggleCrouch();
    if (code === 'KeyG') this.throwGrenade();
    if (code === 'KeyH') this.useMedkit();
    if (code === 'KeyV') this.triggerMelee();
    if (code === 'KeyF') this.interactLoot();
    if (code === 'Digit1') this.switchWeapon(WEAPON_ORDER[0]);
    if (code === 'Digit2') this.switchWeapon(WEAPON_ORDER[1]);
    if (code === 'Digit3') this.switchWeapon(WEAPON_ORDER[2]);
    if (code === 'Digit4') this.switchWeapon(WEAPON_ORDER[3]);
    if (code === 'Digit5') this.switchWeapon(WEAPON_ORDER[4]);
    if (code === 'Digit6') this.switchWeapon(WEAPON_ORDER[5]);
    if (code === 'Digit7') this.switchWeapon(WEAPON_ORDER[6]);
    if (code === 'Digit8') this.switchWeapon(WEAPON_ORDER[7]);
    if (code === 'Digit9') this.switchWeapon(WEAPON_ORDER[8]);
    if (code === 'Digit0') this.switchWeapon(WEAPON_ORDER[9]);
    if (code === 'Minus') this.switchWeapon(WEAPON_ORDER[10]);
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
    const fovRatio = this.getEffectiveSpec(this.activeWeapon).adsFovRatio;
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
    const fovRatio = this.getEffectiveSpec(this.activeWeapon).adsFovRatio;
    const adsScale = THREE.MathUtils.lerp(
      1.0,
      Math.max(0.3, fovRatio * 0.85),
      this.weapon.getAdsFactor()
    );
    const yawFactor = 0.0052 * this.sensitivity * adsScale;
    const pitchFactor = 0.0040 * this.sensitivity * adsScale;
    this.yaw -= dx * yawFactor;
    this.pitch = THREE.MathUtils.clamp(
      this.pitch - dy * pitchFactor,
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
    const spec = this.getEffectiveSpec(this.activeWeapon);
    if (
      spec.fireMode === 'MELEE' ||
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

  private getCurrentHeight(): number {
    return THREE.MathUtils.lerp(STAND_HEIGHT, CROUCH_HEIGHT, this.crouchFactor);
  }

  private getCurrentEyeHeight(): number {
    return THREE.MathUtils.lerp(STAND_EYE_HEIGHT, CROUCH_EYE_HEIGHT, this.crouchFactor);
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
    const curH = this.getCurrentHeight();
    for (const b of this.arena.collision.boxes) {
      if (
        this.position.x + PLAYER_RADIUS > b.minX &&
        this.position.x - PLAYER_RADIUS < b.maxX &&
        this.position.z + PLAYER_RADIUS > b.minZ &&
        this.position.z - PLAYER_RADIUS < b.maxZ
      ) {
        if (
          this.velocity.y > 0 &&
          this.position.y + curH > b.minY &&
          prevY + curH <= b.maxY + 0.15 &&
          prevY < b.minY
        ) {
          this.position.y = b.minY - curH;
          this.velocity.y = 0;
        }
      }
    }
  }

  private resolveHorizontalCollisions(): void {
    const bnd = this.arena.collision.arenaBounds;
    const curH = this.getCurrentHeight();

    for (let iter = 0; iter < 3; iter++) {
      this.position.x = THREE.MathUtils.clamp(this.position.x, bnd.minX, bnd.maxX);
      this.position.z = THREE.MathUtils.clamp(this.position.z, bnd.minZ, bnd.maxZ);

      for (const b of this.arena.collision.boxes) {
        if (b.maxY <= this.position.y + 0.32 || b.minY >= this.position.y + curH) {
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
  }

  private collectPickup(p: WeaponPickup, explicitInteract: boolean): void {
    if (p.cooldown > 0) return;

    if (p.kind === 'medkit') {
      const maxMed = this.getMaxMedkits();
      if (this.health < MAX_HEALTH) {
        this.health = Math.min(MAX_HEALTH, this.health + 45);
        p.cooldown = 12.0;
        this.audio.playHeal();
        this.pickupNotice = '+45 HEALTH RESTORED';
        this.pickupNoticeTimer = 2.2;
      } else if (this.medkits < maxMed) {
        this.medkits++;
        p.cooldown = 12.0;
        this.audio.playPickup();
        this.pickupNotice = `MEDKIT STORED (${this.medkits}/${maxMed})`;
        this.pickupNoticeTimer = 2.0;
      }
    } else if (p.kind === 'armor') {
      const tier = p.tier ?? 1;
      const cap = tier === 3 ? 150 : tier === 2 ? 125 : MAX_ARMOR;
      const gain = tier === 3 ? 85 : tier === 2 ? 65 : 50;
      if (cap > this.currentMaxArmor) this.currentMaxArmor = cap;
      if (this.armor < this.currentMaxArmor) {
        this.armor = Math.min(this.currentMaxArmor, this.armor + gain);
        p.cooldown = 14.0;
        this.audio.playPickup();
        this.pickupNotice = `LVL ${tier} ARMOR EQUIPPED (${Math.round(this.armor)})`;
        this.pickupNoticeTimer = 2.2;
      }
    } else if (p.kind === 'ammo') {
      let refilled = false;
      for (const id of WEAPON_ORDER) {
        const sp = this.getEffectiveSpec(id);
        if (sp.maxReserve > 0 && this.reserveAmmo[id] < sp.maxReserve) {
          this.reserveAmmo[id] = sp.maxReserve;
          refilled = true;
        }
      }
      if (refilled || explicitInteract) {
        p.cooldown = 10.0;
        this.audio.playPickup();
        this.pickupNotice = 'ARSENAL AMMO RESUPPLIED';
        this.pickupNoticeTimer = 2.0;
      }
    } else if (p.kind === 'grenade') {
      const maxG = this.getMaxGrenades();
      if (this.grenades < maxG) {
        this.grenades = Math.min(maxG, this.grenades + 2);
        p.cooldown = 14.0;
        this.audio.playPickup();
        this.pickupNotice = `+2 FRAG GRENADES (${this.grenades}/${maxG})`;
        this.pickupNoticeTimer = 2.0;
      }
    } else if (p.kind === 'backpack') {
      const tier = p.tier ?? 2;
      if (tier > this.backpackLevel || explicitInteract) {
        if (tier > this.backpackLevel) this.backpackLevel = tier;
        this.medkits = Math.min(this.getMaxMedkits(), this.medkits + 1);
        this.grenades = Math.min(this.getMaxGrenades(), this.grenades + 1);
        p.cooldown = 18.0;
        this.audio.playLootOpen();
        this.pickupNotice = `BACKPACK LV.${this.backpackLevel} (+MEDKIT & FRAG)`;
        this.pickupNoticeTimer = 2.4;
      }
    } else if (p.kind === 'attachment') {
      const wid = this.activeWeapon === 'knife' ? this.loadout.primaryWeapon : this.activeWeapon;
      const cur = this.getEffectiveAttachments(wid);
      this.fieldUpgrades[wid] = {
        optic: cur.optic === 'standard' ? 'holo' : 'scope2x',
        grip: 'foregrip',
        magazine: 'extended',
        stock: 'tactical',
      };
      const updatedSpec = this.getEffectiveSpec(wid);
      this.magAmmo[wid] = Math.min(updatedSpec.magSize, this.magAmmo[wid] + 6);
      this.syncActiveWeaponVisual();
      p.cooldown = 16.0;
      this.audio.playLootOpen();
      this.pickupNotice = `${updatedSpec.shortName} TACTICAL UPGRADE`;
      this.pickupNoticeTimer = 2.4;
    } else if (p.kind === 'supply_crate') {
      if (this.backpackLevel < 2) this.backpackLevel = 2;
      this.currentMaxArmor = Math.max(this.currentMaxArmor, 125);
      this.armor = Math.min(this.currentMaxArmor, this.armor + 45);
      this.health = Math.min(MAX_HEALTH, this.health + 25);
      this.medkits = Math.min(this.getMaxMedkits(), this.medkits + 1);
      this.grenades = Math.min(this.getMaxGrenades(), this.grenades + 1);
      const sp = this.getEffectiveSpec(this.activeWeapon);
      if (sp.maxReserve > 0) {
        this.reserveAmmo[this.activeWeapon] = sp.maxReserve;
      }
      p.cooldown = 20.0;
      this.audio.playLootOpen();
      this.pickupNotice = 'SUPPLY CRATE LOOTED (+ARMOR +MEDKIT +FRAG)';
      this.pickupNoticeTimer = 2.5;
    } else if (p.kind === 'weapon' && p.weaponId) {
      const spec = this.getEffectiveSpec(p.weaponId);
      if (!spec) return;
      this.magAmmo[p.weaponId] = spec.magSize;
      this.reserveAmmo[p.weaponId] = spec.maxReserve;
      p.cooldown = 10.0;
      this.audio.playPickup();
      this.pickupNotice = `${spec.name} RESUPPLIED`;
      this.pickupNoticeTimer = 2.4;
      if (this.activeWeapon !== p.weaponId) {
        this.switchWeapon(p.weaponId);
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

  private spawnTracer(
    start: THREE.Vector3,
    end: THREE.Vector3,
    colorHex = 0xffd28a
  ): void {
    for (const t of this.tracers) {
      if (t.life <= 0) {
        t.mat.color.setHex(colorHex);
        t.positions[0] = start.x;
        t.positions[1] = start.y;
        t.positions[2] = start.z;
        t.positions[3] = end.x;
        t.positions[4] = end.y;
        t.positions[5] = end.z;
        t.line.geometry.attributes.position.needsUpdate = true;
        t.line.visible = true;
        t.life = 0.055;
        return;
      }
    }
  }

  private spawnLightningArc(start: THREE.Vector3, end: THREE.Vector3): void {
    for (const arc of this.lightningArcs) {
      if (arc.life <= 0) {
        const segments = 6;
        for (let i = 0; i <= segments; i++) {
          const t = i / segments;
          const jitter = i === 0 || i === segments ? 0 : 0.28;
          arc.positions[i * 3] =
            THREE.MathUtils.lerp(start.x, end.x, t) + (Math.random() - 0.5) * jitter;
          arc.positions[i * 3 + 1] =
            THREE.MathUtils.lerp(start.y, end.y, t) + (Math.random() - 0.5) * jitter;
          arc.positions[i * 3 + 2] =
            THREE.MathUtils.lerp(start.z, end.z, t) + (Math.random() - 0.5) * jitter;
        }
        arc.line.geometry.attributes.position.needsUpdate = true;
        arc.line.visible = true;
        arc.life = 0.14;
        return;
      }
    }
  }

  private triggerExplosion(
    center: THREE.Vector3,
    radius: number,
    damage: number,
    weaponLabel = 'EXPLOSIVE'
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
        weaponLabel,
        true
      );
      if (botHits.length > 0) {
        this.shotsHit++;
        let killsThisBlast = 0;
        for (const r of botHits) {
          this.damageDealt += r.damageApplied;
          if (r.killed) killsThisBlast++;
          this.spawnDamagePopup(center, r.damageApplied, false);
        }
        if (killsThisBlast > 0) this.registerKill(killsThisBlast);
        const anyKill = killsThisBlast > 0;
        this.hitMarker = anyKill ? 'kill' : 'body';
        this.hitMarkerTimer = anyKill ? 0.34 : 0.22;
        this.audio.playHitmarker(false);
        if (anyKill) this.audio.playKillConfirm();
      }
    }
    this.onRemoteSplash?.(
      center.clone(),
      radius,
      damage,
      weaponLabel === 'M67 FRAG' ? 'rocket' : 'rocket'
    );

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
      this.triggerExplosion(barrel.position, 6.5, 110, 'BARREL');
    }
  }

  private fireSingleRound(): void {
    const spec = this.getEffectiveSpec(this.activeWeapon);
    if (spec.fireMode === 'MELEE') {
      this.performMeleeSlash();
      return;
    }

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
    let muzzleX = 0.14 * (1 - this.weapon.getAdsFactor());
    if (spec.isDualWield) {
      this.dualShotLeft = !this.dualShotLeft;
      muzzleX = this.dualShotLeft ? -0.15 : 0.15;
    }
    const muzzleOffset = _right
      .set(muzzleX, -0.09, -0.58)
      .applyQuaternion(this.camera.quaternion)
      .add(this.camera.position);

    if (spec.projectileSpeed) {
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
      this.onLocalWeaponFire?.(
        this.activeWeapon,
        muzzleOffset.clone(),
        muzzleOffset.clone().addScaledVector(_rayDir, 45)
      );
      return;
    }

    const crouchTighten = this.crouching ? 0.72 : 1.0;
    const spread =
      THREE.MathUtils.lerp(spec.hipSpread, spec.adsSpread, this.weapon.getAdsFactor()) *
      crouchTighten;

    let shotConnected = false;
    let headshotConnected = false;
    let killsThisShot = 0;
    let protectedHit = false;
    let totalHitDmg = 0;
    let popupWorldPt: THREE.Vector3 | null = null;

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

      if (this.activeWeapon === 'thunderbolt') {
        this.spawnLightningArc(muzzleOffset, endPoint);
      } else {
        this.spawnTracer(muzzleOffset, endPoint, spec.glowColor);
      }
      if (p === 0) {
        this.onLocalWeaponFire?.(this.activeWeapon, muzzleOffset.clone(), endPoint.clone());
      }

      if (hits.length > 0) {
        const hitObj = hits[0].object;
        const remoteId = hitObj.userData?.remotePlayerId as string | undefined;
        if (remoteId && this.onRemotePlayerHit) {
          const zone = hitObj.userData?.hitZone === 'head' ? 'head' : 'body';
          this.onRemotePlayerHit(remoteId, zone, this.activeWeapon, hits[0].point);
          this.spawnSparks(hits[0].point, spec.pellets > 1 ? 2 : 5);
          continue;
        }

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
              this.damageDealt += rep.damageApplied;
              totalHitDmg += rep.damageApplied;
              popupWorldPt = hits[0].point.clone();
              if (rep.headshot) headshotConnected = true;
              if (rep.killed) killsThisShot++;

              // Thunderbolt Chain Lightning arcs to nearest enemy within 7.5m
              if (
                this.activeWeapon === 'thunderbolt' &&
                spec.chainLightningRange &&
                spec.chainLightningDamage
              ) {
                const chainTarget = this.botManager.findNearestLivingEnemyBot(
                  hits[0].point,
                  spec.chainLightningRange,
                  botId
                );
                if (chainTarget) {
                  this.spawnLightningArc(hits[0].point, chainTarget.centerPos);
                  const chainRep = this.botManager.applyChainLightningDamage(
                    chainTarget.botId,
                    spec.chainLightningDamage,
                    this.position
                  );
                  if (chainRep) {
                    this.damageDealt += chainRep.damageApplied;
                    this.spawnDamagePopup(
                      chainTarget.centerPos,
                      chainRep.damageApplied,
                      false
                    );
                    if (chainRep.killed) killsThisShot++;
                  }
                }
              }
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
      if (popupWorldPt && totalHitDmg > 0) {
        this.spawnDamagePopup(popupWorldPt, totalHitDmg, headshotConnected);
      }
      if (killsThisShot > 0) {
        this.registerKill(killsThisShot);
      }
      const anyKill = killsThisShot > 0;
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
    this.grenadeThrowCooldown = Math.max(0, this.grenadeThrowCooldown - dt);
    this.meleeCooldown = Math.max(0, this.meleeCooldown - dt);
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
    if (this.killStreakTimer > 0) {
      this.killStreakTimer -= dt;
      if (this.killStreakTimer <= 0) {
        this.killStreak = 0;
        this.killStreakLabel = null;
      }
    }
    for (let i = this.damagePopups.length - 1; i >= 0; i--) {
      this.damagePopups[i].ttl -= dt;
      this.damagePopups[i].yPct -= dt * 7;
      if (this.damagePopups[i].ttl <= 0) {
        this.damagePopups.splice(i, 1);
      }
    }

    // Update pooled combat VFX & thrown Frag Grenades
    for (const t of this.tracers) {
      if (t.life > 0) {
        t.life -= dt;
        if (t.life <= 0) t.line.visible = false;
      }
    }
    for (const arc of this.lightningArcs) {
      if (arc.life > 0) {
        arc.life -= dt;
        if (arc.life <= 0) arc.line.visible = false;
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
          WEAPON_SPECS.rocket.damage,
          'HYDRA AT4'
        );
      } else {
        r.pos.add(_stepVec);
        r.mesh.position.copy(r.pos);
        this.spawnSparks(r.pos, 1);
      }
    }

    // Frag Grenade bounce physics & fuse detonation
    for (let i = this.activeGrenades.length - 1; i >= 0; i--) {
      const g = this.activeGrenades[i];
      g.fuse -= dt;
      g.vel.y -= 18.5 * dt;
      g.pos.addScaledVector(g.vel, dt);
      g.mesh.rotation.x += dt * 7;
      g.mesh.rotation.z += dt * 5;

      if (g.pos.y <= 0.12) {
        g.pos.y = 0.12;
        if (Math.abs(g.vel.y) > 1.2) {
          this.audio.playGrenadeBounce();
          g.vel.y = Math.abs(g.vel.y) * 0.42;
        } else {
          g.vel.y = 0;
        }
        g.vel.x *= 0.72;
        g.vel.z *= 0.72;
      }

      for (const b of this.arena.collision.boxes) {
        if (
          g.pos.x + 0.14 > b.minX &&
          g.pos.x - 0.14 < b.maxX &&
          g.pos.y + 0.14 > b.minY &&
          g.pos.y - 0.14 < b.maxY &&
          g.pos.z + 0.14 > b.minZ &&
          g.pos.z - 0.14 < b.maxZ
        ) {
          g.vel.x *= -0.45;
          g.vel.z *= -0.45;
          g.pos.addScaledVector(g.vel, dt * 2);
          this.audio.playGrenadeBounce();
          break;
        }
      }

      g.mesh.position.copy(g.pos);
      if (g.fuse <= 0) {
        this.scene.remove(g.mesh);
        this.activeGrenades.splice(i, 1);
        this.triggerExplosion(g.pos, 6.8, 125, 'M67 FRAG');
      }
    }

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
      if (this.allowRespawn && this.respawnTimer <= 0) {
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

    this.crouchFactor = THREE.MathUtils.damp(
      this.crouchFactor,
      this.crouching ? 1 : 0,
      14,
      dt
    );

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
      !this.crouching &&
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

    const activeMoveMult = this.getEffectiveSpec(this.activeWeapon).moveSpeedMult ?? 1.0;
    const targetSpeed =
      (this.crouching
        ? CROUCH_SPEED
        : this.sprinting
          ? SPRINT_SPEED
          : WALK_SPEED) * activeMoveMult;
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
      if (this.crouching && this.hasHeadroomForStand()) {
        this.crouching = false;
      }
      this.velocity.y = JUMP_VELOCITY;
      this.grounded = false;
      this.coyoteTimer = 0;
      this.jumpBufferTimer = 0;
      this.audio.playJump();
    }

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
    const hMoveDist = Math.hypot(this.velocity.x * dt, this.velocity.z * dt);
    const hSteps = Math.max(1, Math.min(8, Math.ceil(hMoveDist / 0.12)));
    const hDx = (this.velocity.x * dt) / hSteps;
    const hDz = (this.velocity.z * dt) / hSteps;
    for (let hs = 0; hs < hSteps; hs++) {
      this.position.x += hDx;
      this.position.z += hDz;
      this.resolveHorizontalCollisions();
    }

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

    if (this.position.y < 0) {
      this.position.y = 0;
      if (this.velocity.y < 0) this.velocity.y = 0;
      this.grounded = true;
    }
    this.resolveHorizontalCollisions();

    if (this.position.y < -8.0) {
      this.position.copy(this.spawnPoint);
      this.velocity.set(0, 0, 0);
      this.grounded = true;
      this.coyoteTimer = COYOTE_TIME;
      this.pickupNotice = 'REPOSITIONED TO DEPLOYMENT';
      this.pickupNoticeTimer = 2.0;
    }

    // Loot Scanner ([F] prompt within 2.75m + seamless auto-collect within 1.5m)
    let nearest: WeaponPickup | null = null;
    let nearestDist = 2.75;
    for (const p of this.arena.pickups) {
      if (p.cooldown > 0) continue;
      const dist = this.position.distanceTo(p.position);
      if (dist < nearestDist) {
        nearestDist = dist;
        nearest = p;
      }
      if (dist < 1.55) {
        this.collectPickup(p, false);
      }
    }
    this.nearbyLoot = nearest;
    this.lootPrompt = nearest ? `[F] ${nearest.label}` : null;

    const horizSpeed = Math.hypot(this.velocity.x, this.velocity.z);
    if (this.grounded && horizSpeed > 1.8) {
      this.stepTimer -= dt * (this.sprinting ? 1.45 : this.crouching ? 0.72 : 1.0);
      if (this.stepTimer <= 0) {
        this.audio.playFootstep(this.onMetalSurface);
        this.stepTimer = 0.42;
      }
    } else {
      this.stepTimer = 0.12;
    }

    if (this.switchTimer > 0) {
      this.switchTimer = Math.max(0, this.switchTimer - dt);
    }

    const spec = this.getEffectiveSpec(this.activeWeapon);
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
        if (this.reserveAmmo[this.activeWeapon] === 0 && spec.maxReserve > 0) {
          this.reserveAmmo[this.activeWeapon] = spec.maxReserve;
        }
        this.reloading = false;
        this.reloadTimer = 0;
      }
    }

    const eyeH = this.getCurrentEyeHeight();
    this.camera.position.set(
      this.position.x,
      this.position.y + eyeH,
      this.position.z
    );
    this.camera.rotation.set(this.pitch + this.recoilPitch, this.yaw, 0);

    this.fireCooldown = Math.max(0, this.fireCooldown - dt);
    this.muzzleFlashTimer = Math.max(0, this.muzzleFlashTimer - dt);

    const canFire = allowInput && !this.reloading && this.switchTimer <= 0;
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
      const wantShot = spec.fireMode === 'AUTO' ? held : justPressed;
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
      this.position.y + eyeH + shakeY,
      this.position.z
    );
    this.camera.rotation.set(this.pitch + this.recoilPitch, this.yaw, 0);

    const adsHeld =
      allowInput &&
      spec.fireMode !== 'MELEE' &&
      (this.mouseAdsHeld || this.touchAdsHeld);
    this.weapon.update({
      dt,
      elapsed,
      weaponId: this.activeWeapon,
      moveSpeed: horizSpeed,
      maxSpeed: SPRINT_SPEED,
      grounded: this.grounded,
      sprinting: this.sprinting,
      crouching: this.crouching,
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
    | 'alphaScore'
    | 'bravoScore'
    | 'topBotKills'
    | 'matchTimeRemaining'
    | 'matchKillLimit'
    | 'matchCountdown'
    | 'matchStartBannerTimer'
    | 'gameMode'
    | 'killFeed'
    | 'scoreboard'
    | 'scoreboardOpen'
    | 'botDifficulty'
    | 'safeZone'
    | 'outsideSafeZone'
    | 'survivorsRemaining'
    | 'multiplayerRoomCode'
    | 'multiplayerOnlineCount'
  > {
    const spec = this.getEffectiveSpec(this.activeWeapon);
    const speed = Math.hypot(this.velocity.x, this.velocity.z);
    const ads = this.weapon.getAdsFactor();
    const spread =
      (spec.hipSpread * 950 +
        speed * 1.4 +
        this.recoilKick * 18 +
        (this.grounded ? 0 : 10)) *
      (1 - ads * 0.85) *
      (this.crouching ? 0.72 : 1.0);

    const headingDeg = (((-this.yaw * 180) / Math.PI) % 360 + 360) % 360;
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
      reloadProgress: this.reloading ? this.reloadTimer / spec.reloadDuration : 0,
      adsFactor: ads,
      sprinting: this.sprinting,
      crouching: this.crouching,
      grounded: this.grounded,
      speed,
      stamina: this.stamina,
      health: Math.round(this.health),
      maxHealth: MAX_HEALTH,
      armor: Math.round(this.armor),
      maxArmor: this.currentMaxArmor,
      shield: Math.round(this.armor),
      backpackLevel: this.backpackLevel,
      medkits: this.medkits,
      maxMedkits: this.getMaxMedkits(),
      grenades: this.grenades,
      maxGrenades: this.getMaxGrenades(),
      lootPrompt: this.lootPrompt,
      crosshairSpread: spread,
      zoneName: this.arena.getZoneName(
        this.position.x,
        this.position.y,
        this.position.z
      ),
      pickupNotice: this.pickupNotice,
      slotAmmos: WEAPON_ORDER.map((id) => this.magAmmo[id]),
      isDead: this.isDead,
      isEliminated: this.isEliminated,
      respawnTimer: this.respawnTimer,
      spawnProtection: this.spawnProtection,
      damageFlash: this.damageFlash,
      damageDirDeg: this.damageDirDeg,
      hitMarker: this.hitMarker,
      playerDeaths: this.deaths,
      killStreak: this.killStreak,
      killStreakLabel: this.killStreakLabel,
      damagePopups: this.damagePopups.map((d) => ({ ...d })),
      headingDeg,
      airportBearingDeg,
      airportDistance,
      playerX: this.position.x,
      playerZ: this.position.z,
      radarBlips: [],
    };
  }

  public dispose(): void {
    for (const g of this.activeGrenades) this.scene.remove(g.mesh);
    for (const r of this.rockets) this.scene.remove(r.mesh);
    for (const e of this.explosions) this.scene.remove(e.mesh);
    for (const t of this.tracers) this.scene.remove(t.line);
    for (const arc of this.lightningArcs) this.scene.remove(arc.line);
    for (const f of this.flares) this.scene.remove(f.mesh);
    for (const m of this.impactMarks) this.scene.remove(m);
    for (const s of this.sparks) this.scene.remove(s.mesh);
    for (const d of this.disposables) d.dispose();
  }
}

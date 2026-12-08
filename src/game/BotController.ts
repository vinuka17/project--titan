import * as THREE from 'three';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import type { AssetPipeline } from '../engine/AssetPipeline';
import type { AudioSynth } from '../engine/AudioSynth';
import type { PBRMaterialLibrary } from '../engine/PBRMaterialLibrary';
import type {
  BotDifficulty,
  ScoreboardRow,
  SpawnPoint,
  WeaponId,
} from '../types/game';
import type { ArenaInstance, BotWaypoint } from './ArenaBuilder';
import {
  applyArmorDamage,
  getWeaponHitDamage,
  MAX_ARMOR,
  MAX_HEALTH,
  pickSafeSpawnPoint,
  RESPAWN_DELAY_SEC,
  resolveBotDifficultyTuning,
  SPAWN_PROTECTION_SEC,
  type BotDifficultyTuning,
} from './CombatRules';
import { WEAPON_SPECS } from './WeaponDefinitions';

const BOT_RADIUS = 0.42;
const BOT_HEIGHT = 1.78;
const BOT_BASE_SPEED = 6.35;
const BOT_NAMES = ['VANGUARD-1', 'SPECTRE-2', 'SENTINEL-3'];
const BOT_LOADOUTS: WeaponId[] = ['ar', 'smg', 'dmr'];

const _dir = new THREE.Vector3();
const _eyeA = new THREE.Vector3();
const _eyeB = new THREE.Vector3();
const _muzzle = new THREE.Vector3();
const _tmpTarget = new THREE.Vector3();

export interface BotKillEvent {
  killerId: string;
  killerName: string;
  killerIsPlayer: boolean;
  victimId: string;
  victimName: string;
  victimIsPlayer: boolean;
  weaponShort: string;
  headshot: boolean;
}

export interface PlayerHitReport {
  botId: string;
  botName: string;
  headshot: boolean;
  damageApplied: number;
  killed: boolean;
  blockedBySpawnProtection: boolean;
}

interface BotTracer {
  line: THREE.Line;
  positions: Float32Array;
  life: number;
}

export interface TacticalBot {
  id: string;
  name: string;
  weaponId: WeaponId;
  root: THREE.Group;
  visualGroup: THREE.Group;
  fallbackRig: THREE.Group;
  leftLeg?: THREE.Mesh;
  rightLeg?: THREE.Mesh;
  leftArm?: THREE.Mesh;
  rightArm?: THREE.Mesh;
  bodyHitbox: THREE.Mesh;
  headHitbox: THREE.Mesh;
  muzzleFlash: THREE.Mesh;
  hpCanvas: HTMLCanvasElement;
  hpCtx: CanvasRenderingContext2D;
  hpTex: THREE.CanvasTexture;
  hpSprite: THREE.Sprite;
  mixer: THREE.AnimationMixer | null;
  idleAction: THREE.AnimationAction | null;
  runAction: THREE.AnimationAction | null;
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  yaw: number;
  health: number;
  armor: number;
  alive: boolean;
  respawnTimer: number;
  spawnProtection: number;
  kills: number;
  deaths: number;
  headshots: number;
  state: 'patrol' | 'engage' | 'cover' | 'pursue' | 'dead';
  waypointIdx: number;
  lastKnownPlayerPos: THREE.Vector3 | null;
  memoryTimer: number;
  reactionTimer: number;
  burstTimer: number;
  burstCooldown: number;
  shotCooldown: number;
  strafeDir: 1 | -1;
  strafeTimer: number;
  stuckTimer: number;
  lastProgressPos: THREE.Vector3;
  flashTimer: number;
  walkPhase: number;
  lastRenderedHp: number;
}

export class BotManager {
  private readonly scene: THREE.Scene;
  private readonly arena: ArenaInstance;
  private readonly audio: AudioSynth;
  private readonly raycaster = new THREE.Raycaster();
  private readonly bots: TacticalBot[] = [];
  private readonly tracers: BotTracer[] = [];
  private readonly disposables: { dispose: () => void }[] = [];
  private readonly hitboxMat: THREE.MeshBasicMaterial;
  private readonly botsParent = new THREE.Group();

  private tuning: BotDifficultyTuning;
  private difficulty: BotDifficulty;
  private botCount: number;
  private disposed = false;

  private onPlayerDamaged?: (
    damage: number,
    attackerPos: THREE.Vector3,
    attackerName: string,
    weaponId: WeaponId
  ) => void;
  private onKillEvent?: (ev: BotKillEvent) => void;

  constructor(
    scene: THREE.Scene,
    arena: ArenaInstance,
    mats: PBRMaterialLibrary,
    assets: AssetPipeline,
    audio: AudioSynth,
    difficulty: BotDifficulty,
    botCount: number,
    callbacks?: {
      onPlayerDamaged?: (
        damage: number,
        attackerPos: THREE.Vector3,
        attackerName: string,
        weaponId: WeaponId
      ) => void;
      onKillEvent?: (ev: BotKillEvent) => void;
    }
  ) {
    this.scene = scene;
    this.arena = arena;
    this.audio = audio;
    this.difficulty = difficulty;
    this.botCount = Math.max(1, Math.min(3, botCount));
    this.tuning = resolveBotDifficultyTuning(difficulty);
    this.onPlayerDamaged = callbacks?.onPlayerDamaged;
    this.onKillEvent = callbacks?.onKillEvent;

    this.scene.add(this.botsParent);

    // Invisible raycast-only material (object.visible stays true so Raycaster hits 100%)
    this.hitboxMat = new THREE.MeshBasicMaterial({ visible: false });
    this.disposables.push(this.hitboxMat);

    const tracerMat = new THREE.LineBasicMaterial({
      color: 0xff8f40,
      transparent: true,
      opacity: 0.8,
    });
    this.disposables.push(tracerMat);
    for (let i = 0; i < 12; i++) {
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

    const bodyGeo = new THREE.BoxGeometry(0.68, 1.24, 0.5);
    const headGeo = new THREE.BoxGeometry(0.38, 0.38, 0.38);
    const flashGeo = new THREE.SphereGeometry(0.09, 6, 6);
    const flashMat = new THREE.MeshBasicMaterial({ color: 0xffc864 });
    this.disposables.push(bodyGeo, headGeo, flashGeo, flashMat);

    // Shared procedural soldier piece geometries for instant availability before GLB finishes
    const torsoGeo = new THREE.BoxGeometry(0.5, 0.62, 0.28);
    const vestGeo = new THREE.BoxGeometry(0.54, 0.44, 0.33);
    const helmGeo = new THREE.SphereGeometry(0.16, 12, 10);
    const visorGeo = new THREE.BoxGeometry(0.22, 0.09, 0.14);
    const legGeo = new THREE.BoxGeometry(0.18, 0.72, 0.2);
    const armGeo = new THREE.BoxGeometry(0.14, 0.54, 0.15);
    const gunGeo = new THREE.BoxGeometry(0.08, 0.14, 0.68);
    this.disposables.push(
      torsoGeo,
      vestGeo,
      helmGeo,
      visorGeo,
      legGeo,
      armGeo,
      gunGeo
    );

    const visorMat = new THREE.MeshStandardMaterial({
      color: 0x0ea5e9,
      emissive: 0x0284c7,
      emissiveIntensity: 0.75,
      roughness: 0.15,
      metalness: 0.7,
    });
    this.disposables.push(visorMat);

    for (let i = 0; i < this.botCount; i++) {
      const id = `bot_${i + 1}`;
      const name = BOT_NAMES[i] ?? `OPERATIVE-${i + 1}`;
      const weaponId = BOT_LOADOUTS[i % BOT_LOADOUTS.length];
      const spawn = this.arena.spawnPoints[(i + 1) % this.arena.spawnPoints.length];

      const root = new THREE.Group();
      root.position.set(spawn.x, spawn.y, spawn.z);

      const visualGroup = new THREE.Group();
      root.add(visualGroup);

      // Articulated PBR Tactical Soldier (immediate visual; upgrades cleanly to Soldier.glb when loaded)
      const fallbackRig = new THREE.Group();
      const torso = new THREE.Mesh(torsoGeo, mats.oliveArmor);
      torso.position.y = 1.05;
      torso.castShadow = true;
      fallbackRig.add(torso);

      const vest = new THREE.Mesh(vestGeo, mats.darkAnodized);
      vest.position.y = 1.09;
      fallbackRig.add(vest);

      const helmet = new THREE.Mesh(helmGeo, mats.cobaltArmor);
      helmet.position.y = 1.57;
      helmet.castShadow = true;
      fallbackRig.add(helmet);

      const visor = new THREE.Mesh(visorGeo, visorMat);
      visor.position.set(0, 1.56, 0.12);
      fallbackRig.add(visor);

      const leftLeg = new THREE.Mesh(legGeo, mats.tanArmor);
      leftLeg.position.set(-0.14, 0.36, 0);
      leftLeg.castShadow = true;
      fallbackRig.add(leftLeg);

      const rightLeg = new THREE.Mesh(legGeo, mats.tanArmor);
      rightLeg.position.set(0.14, 0.36, 0);
      rightLeg.castShadow = true;
      fallbackRig.add(rightLeg);

      const leftArm = new THREE.Mesh(armGeo, mats.oliveArmor);
      leftArm.position.set(-0.33, 1.04, 0.12);
      leftArm.rotation.x = -0.6;
      fallbackRig.add(leftArm);

      const rightArm = new THREE.Mesh(armGeo, mats.oliveArmor);
      rightArm.position.set(0.32, 1.04, 0.16);
      rightArm.rotation.x = -0.9;
      fallbackRig.add(rightArm);

      const rifle = new THREE.Mesh(gunGeo, mats.parkerizedSteel);
      rifle.position.set(0.18, 1.12, 0.44);
      fallbackRig.add(rifle);

      visualGroup.add(fallbackRig);

      // Raycastable Body & Head Hitboxes (parented to bot root so they always track movement)
      const bodyHitbox = new THREE.Mesh(bodyGeo, this.hitboxMat);
      bodyHitbox.position.set(0, 0.72, 0);
      bodyHitbox.userData = { botId: id, hitZone: 'body' };
      root.add(bodyHitbox);

      const headHitbox = new THREE.Mesh(headGeo, this.hitboxMat);
      headHitbox.position.set(0, 1.56, 0);
      headHitbox.userData = { botId: id, hitZone: 'head' };
      root.add(headHitbox);

      this.arena.shootables.push(bodyHitbox, headHitbox);

      const muzzleFlash = new THREE.Mesh(flashGeo, flashMat);
      muzzleFlash.position.set(0.18, 1.16, 0.82);
      muzzleFlash.visible = false;
      root.add(muzzleFlash);

      // Overhead tactical nameplate & HP bar
      const hpCanvas = document.createElement('canvas');
      hpCanvas.width = 192;
      hpCanvas.height = 48;
      const hpCtx = hpCanvas.getContext('2d')!;
      const hpTex = new THREE.CanvasTexture(hpCanvas);
      hpTex.colorSpace = THREE.SRGBColorSpace;
      this.disposables.push(hpTex);
      const hpMat = new THREE.SpriteMaterial({
        map: hpTex,
        transparent: true,
        depthTest: false,
      });
      this.disposables.push(hpMat);
      const hpSprite = new THREE.Sprite(hpMat);
      hpSprite.position.set(0, 2.15, 0);
      hpSprite.scale.set(1.5, 0.38, 1);
      root.add(hpSprite);

      this.botsParent.add(root);

      const bot: TacticalBot = {
        id,
        name,
        weaponId,
        root,
        visualGroup,
        fallbackRig,
        leftLeg,
        rightLeg,
        leftArm,
        rightArm,
        bodyHitbox,
        headHitbox,
        muzzleFlash,
        hpCanvas,
        hpCtx,
        hpTex,
        hpSprite,
        mixer: null,
        idleAction: null,
        runAction: null,
        position: new THREE.Vector3(spawn.x, spawn.y, spawn.z),
        velocity: new THREE.Vector3(),
        yaw: spawn.yaw,
        health: MAX_HEALTH,
        armor: MAX_ARMOR,
        alive: true,
        respawnTimer: 0,
        spawnProtection: SPAWN_PROTECTION_SEC,
        kills: 0,
        deaths: 0,
        headshots: 0,
        state: 'patrol',
        waypointIdx: (i * 5 + 3) % Math.max(1, this.arena.botWaypoints.length),
        lastKnownPlayerPos: null,
        memoryTimer: 0,
        reactionTimer: this.tuning.reactionDelay,
        burstTimer: 0,
        burstCooldown: 0,
        shotCooldown: 0,
        strafeDir: i % 2 === 0 ? 1 : -1,
        strafeTimer: 1.5,
        stuckTimer: 0,
        lastProgressPos: new THREE.Vector3(spawn.x, spawn.y, spawn.z),
        flashTimer: 0,
        walkPhase: i * 1.3,
        lastRenderedHp: -1,
      };
      this.drawBotPlate(bot);
      this.bots.push(bot);
    }

    // Load rigged Soldier.glb in browser runtime and swap cleanly onto each bot
    if (typeof window !== 'undefined') {
      assets
        .loadGLB('/assets/models/Soldier.glb', {
          castShadow: true,
          receiveShadow: true,
          envMapIntensity: 0.95,
        })
        .then(({ scene: baseModel, animations }) => {
          if (this.disposed) return;

          const validateSkinnedClone = (rootObj: THREE.Group): boolean => {
            const nodes = new Set<THREE.Object3D>();
            rootObj.traverse((o) => nodes.add(o));
            let meshCount = 0;
            let valid = true;
            rootObj.traverse((o) => {
              if ((o as THREE.Mesh).isMesh) {
                meshCount++;
              }
              if ((o as THREE.SkinnedMesh).isSkinnedMesh) {
                const sm = o as THREE.SkinnedMesh;
                if (
                  !sm.skeleton ||
                  sm.skeleton.bones.length === 0 ||
                  !sm.skeleton.bones.every((b) => Boolean(b) && nodes.has(b))
                ) {
                  valid = false;
                }
              }
            });
            return meshCount > 0 && valid;
          };

          for (const bot of this.bots) {
            const cloned = cloneSkinned(baseModel) as THREE.Group;
            if (!validateSkinnedClone(cloned)) {
              continue;
            }

            cloned.traverse((obj) => {
              if ((obj as THREE.Mesh).isMesh) {
                const mesh = obj as THREE.Mesh;
                mesh.visible = true;
                mesh.frustumCulled = false;
                mesh.castShadow = true;
                mesh.receiveShadow = true;
                if (mesh.material && !Array.isArray(mesh.material)) {
                  const mat = mesh.material.clone() as THREE.MeshStandardMaterial;
                  if (/visor/i.test(mesh.name) || /visor/i.test(mat.name)) {
                    mat.emissive = new THREE.Color(0xef4444);
                    mat.emissiveIntensity = 0.85;
                  } else {
                    mat.emissive = new THREE.Color(0x1e293b);
                    mat.emissiveIntensity = 0.28;
                    mat.envMapIntensity = 0.95;
                  }
                  mat.needsUpdate = true;
                  mesh.material = mat;
                  this.disposables.push(mat);
                }
              }
            });

            // Soldier.glb faces -Z in local space; rotate Y by Math.PI so it faces +Z like fallbackRig
            cloned.rotation.y = Math.PI;
            bot.visualGroup.remove(bot.fallbackRig);
            bot.visualGroup.add(cloned);

            if (animations.length > 0) {
              const mixer = new THREE.AnimationMixer(cloned);
              const idleClip =
                animations.find((c) => /idle/i.test(c.name)) || animations[0];
              const runClip =
                animations.find((c) => /run|walk/i.test(c.name)) || idleClip;
              const idleAction = mixer.clipAction(idleClip);
              const runAction = mixer.clipAction(runClip);
              idleAction.play();
              if (runAction !== idleAction) {
                runAction.play();
                runAction.setEffectiveWeight(0);
              }
              bot.mixer = mixer;
              bot.idleAction = idleAction;
              bot.runAction = runAction;
            }
            bot.root.updateMatrixWorld(true);
          }
        })
        .catch(() => {
          // Keep articulated PBR fallback soldier cleanly if GLB unavailable
        });
    }
  }

  public setDifficulty(difficulty: BotDifficulty): void {
    this.difficulty = difficulty;
    this.tuning = resolveBotDifficultyTuning(difficulty);
  }

  public getDifficulty(): BotDifficulty {
    return this.difficulty;
  }

  public getBotPositions(): THREE.Vector3[] {
    return this.bots.filter((b) => b.alive).map((b) => b.position);
  }

  public getScoreboardRows(): ScoreboardRow[] {
    return this.bots.map((b) => ({
      id: b.id,
      name: `BOT ${b.name}`,
      isPlayer: false,
      kills: b.kills,
      deaths: b.deaths,
      headshots: b.headshots,
      alive: b.alive,
    }));
  }

  public resetForMatch(playerPos: THREE.Vector3): void {
    for (let i = 0; i < this.bots.length; i++) {
      const bot = this.bots[i];
      bot.kills = 0;
      bot.deaths = 0;
      bot.headshots = 0;
      const threats = [{ x: playerPos.x, z: playerPos.z }];
      const spawn = pickSafeSpawnPoint(this.arena.spawnPoints, threats, 34);
      this.respawnBotAt(bot, spawn, i);
    }
  }

  private respawnBotAt(
    bot: TacticalBot,
    spawn: SpawnPoint,
    offsetIdx = 0
  ): void {
    const jitterX = ((offsetIdx % 3) - 1) * 1.4;
    bot.position.set(spawn.x + jitterX, spawn.y, spawn.z);
    bot.velocity.set(0, 0, 0);
    bot.yaw = spawn.yaw;
    bot.health = MAX_HEALTH;
    bot.armor = MAX_ARMOR;
    bot.alive = true;
    bot.respawnTimer = 0;
    bot.spawnProtection = SPAWN_PROTECTION_SEC;
    bot.state = 'patrol';
    bot.lastKnownPlayerPos = null;
    bot.memoryTimer = 0;
    bot.reactionTimer = this.tuning.reactionDelay;
    bot.root.visible = true;
    bot.root.position.copy(bot.position);
    bot.bodyHitbox.visible = true;
    bot.headHitbox.visible = true;
    bot.root.updateMatrixWorld(true);
    bot.lastRenderedHp = -1;
    this.drawBotPlate(bot);
  }

  private drawBotPlate(bot: TacticalBot): void {
    const total = Math.round(bot.health + bot.armor);
    if (total === bot.lastRenderedHp && bot.spawnProtection <= 0) return;
    bot.lastRenderedHp = total;

    const ctx = bot.hpCtx;
    ctx.clearRect(0, 0, 192, 48);
    ctx.fillStyle = 'rgba(12, 16, 22, 0.85)';
    ctx.fillRect(8, 4, 176, 40);
    ctx.strokeStyle = bot.spawnProtection > 0 ? '#38bdf8' : '#ef4444';
    ctx.lineWidth = 2;
    ctx.strokeRect(8, 4, 176, 40);

    ctx.fillStyle = '#f1f5f9';
    ctx.font = 'bold 14px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(bot.name, 96, 20);

    // Health bar
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(18, 27, 156, 7);
    ctx.fillStyle = '#ef4444';
    ctx.fillRect(18, 27, Math.round(156 * (bot.health / MAX_HEALTH)), 7);

    // Armor bar sliver
    if (bot.armor > 0) {
      ctx.fillStyle = '#38bdf8';
      ctx.fillRect(18, 35, Math.round(156 * (bot.armor / MAX_ARMOR)), 4);
    }

    bot.hpTex.needsUpdate = true;
  }

  public applyHitToBot(
    botId: string,
    hitZone: 'head' | 'body',
    weaponId: WeaponId,
    attackerPos: THREE.Vector3,
    isPlayerAttacker = true
  ): PlayerHitReport | null {
    const bot = this.bots.find((b) => b.id === botId);
    if (!bot || !bot.alive) return null;

    if (bot.spawnProtection > 0) {
      return {
        botId: bot.id,
        botName: bot.name,
        headshot: hitZone === 'head',
        damageApplied: 0,
        killed: false,
        blockedBySpawnProtection: true,
      };
    }

    const dmg = getWeaponHitDamage(weaponId, hitZone === 'head');
    return this.applyRawDamageToBot(
      bot,
      dmg,
      hitZone === 'head',
      WEAPON_SPECS[weaponId].shortName,
      attackerPos,
      isPlayerAttacker
    );
  }

  public applySplashDamage(
    center: THREE.Vector3,
    radius: number,
    maxDamage: number,
    weaponShort: string,
    isPlayerAttacker = true
  ): PlayerHitReport[] {
    const results: PlayerHitReport[] = [];
    for (const bot of this.bots) {
      if (!bot.alive || bot.spawnProtection > 0) continue;
      _tmpTarget.set(bot.position.x, bot.position.y + 0.9, bot.position.z);
      const dist = _tmpTarget.distanceTo(center);
      if (dist <= radius) {
        const falloff = Math.max(0.2, 1 - dist / radius);
        const dmg = Math.round(maxDamage * falloff);
        const rep = this.applyRawDamageToBot(
          bot,
          dmg,
          false,
          weaponShort,
          center,
          isPlayerAttacker
        );
        if (rep) results.push(rep);
      }
    }
    return results;
  }

  private applyRawDamageToBot(
    bot: TacticalBot,
    rawDmg: number,
    isHeadshot: boolean,
    weaponShort: string,
    attackerPos: THREE.Vector3,
    isPlayerAttacker: boolean
  ): PlayerHitReport {
    const res = applyArmorDamage(bot.health, bot.armor, rawDmg);
    bot.health = res.health;
    bot.armor = res.armor;
    this.drawBotPlate(bot);

    // Alert bot to threat immediately when shot
    bot.lastKnownPlayerPos = attackerPos.clone();
    bot.memoryTimer = 5.0;
    if (bot.state === 'patrol') bot.state = 'cover';

    if (res.killed) {
      bot.alive = false;
      bot.deaths++;
      bot.state = 'dead';
      bot.respawnTimer = RESPAWN_DELAY_SEC;
      bot.root.visible = false;
      bot.bodyHitbox.visible = false;
      bot.headHitbox.visible = false;

      this.onKillEvent?.({
        killerId: isPlayerAttacker ? 'player' : 'environment',
        killerName: isPlayerAttacker ? 'YOU' : 'EXPLOSION',
        killerIsPlayer: isPlayerAttacker,
        victimId: bot.id,
        victimName: `BOT ${bot.name}`,
        victimIsPlayer: false,
        weaponShort,
        headshot: isHeadshot,
      });
    }

    return {
      botId: bot.id,
      botName: bot.name,
      headshot: isHeadshot,
      damageApplied: rawDmg,
      killed: res.killed,
      blockedBySpawnProtection: false,
    };
  }

  public recordBotKillOnPlayer(botName: string): void {
    const b = this.bots.find((x) => `BOT ${x.name}` === botName || x.name === botName);
    if (b) b.kills++;
  }

  private hasLineOfSight(
    from: THREE.Vector3,
    to: THREE.Vector3
  ): boolean {
    _dir.subVectors(to, from);
    const dist = _dir.length();
    if (dist < 0.2) return true;
    _dir.divideScalar(dist);

    this.raycaster.set(from, _dir);
    this.raycaster.far = dist;
    const hits = this.raycaster.intersectObjects(this.arena.shootables, false);
    for (const h of hits) {
      if (h.object.userData?.botId) continue;
      if (h.distance < dist - 0.35) {
        return false;
      }
    }
    return true;
  }

  private resolveBotPhysics(bot: TacticalBot, dt: number): void {
    const bounds = this.arena.collision.arenaBounds;
    bot.velocity.y -= 22.0 * dt;

    bot.position.x += bot.velocity.x * dt;
    bot.position.z += bot.velocity.z * dt;
    bot.position.x = THREE.MathUtils.clamp(
      bot.position.x,
      bounds.minX + 0.5,
      bounds.maxX - 0.5
    );
    bot.position.z = THREE.MathUtils.clamp(
      bot.position.z,
      bounds.minZ + 0.5,
      bounds.maxZ - 0.5
    );

    // Horizontal AABB collision resolution
    for (const b of this.arena.collision.boxes) {
      if (b.maxY <= bot.position.y + 0.45 || b.minY >= bot.position.y + BOT_HEIGHT) {
        continue;
      }
      const cx = THREE.MathUtils.clamp(bot.position.x, b.minX, b.maxX);
      const cz = THREE.MathUtils.clamp(bot.position.z, b.minZ, b.maxZ);
      const dx = bot.position.x - cx;
      const dz = bot.position.z - cz;
      const d2 = dx * dx + dz * dz;
      if (d2 < BOT_RADIUS * BOT_RADIUS) {
        if (d2 > 0.000001) {
          const dist = Math.sqrt(d2);
          const overlap = BOT_RADIUS - dist;
          bot.position.x += (dx / dist) * overlap;
          bot.position.z += (dz / dist) * overlap;
        } else {
          const pl = Math.abs(bot.position.x - b.minX);
          const pr = Math.abs(b.maxX - bot.position.x);
          const pf = Math.abs(bot.position.z - b.minZ);
          const pb = Math.abs(b.maxZ - bot.position.z);
          const mp = Math.min(pl, pr, pf, pb);
          if (mp === pl) bot.position.x = b.minX - BOT_RADIUS;
          else if (mp === pr) bot.position.x = b.maxX + BOT_RADIUS;
          else if (mp === pf) bot.position.z = b.minZ - BOT_RADIUS;
          else bot.position.z = b.maxZ + BOT_RADIUS;
        }
      }
    }

    // Vertical support check (ramps + boxes + solid y=0 ground backstop)
    const prevY = bot.position.y;
    const nextY = prevY + bot.velocity.y * dt;
    let supportY = -20;
    for (const r of this.arena.collision.ramps) {
      if (
        bot.position.x >= r.minX - 0.15 &&
        bot.position.x <= r.maxX + 0.15 &&
        bot.position.z >= r.minZ - 0.15 &&
        bot.position.z <= r.maxZ + 0.15
      ) {
        const t =
          r.axis === 'x'
            ? THREE.MathUtils.clamp((bot.position.x - r.minX) / (r.maxX - r.minX), 0, 1)
            : THREE.MathUtils.clamp((bot.position.z - r.minZ) / (r.maxZ - r.minZ), 0, 1);
        const h = THREE.MathUtils.lerp(r.yStart, r.yEnd, t);
        if (h <= Math.max(prevY, nextY) + 0.65 && h > supportY) supportY = h;
      }
    }
    for (const b of this.arena.collision.boxes) {
      if (
        bot.position.x + BOT_RADIUS > b.minX &&
        bot.position.x - BOT_RADIUS < b.maxX &&
        bot.position.z + BOT_RADIUS > b.minZ &&
        bot.position.z - BOT_RADIUS < b.maxZ
      ) {
        if (
          b.maxY <= Math.max(prevY, nextY) + 0.55 &&
          b.maxY >= Math.min(prevY, nextY) - 0.3 &&
          b.maxY > supportY
        ) {
          supportY = b.maxY;
        }
      }
    }
    if (supportY < 0) supportY = 0;

    if (nextY <= supportY) {
      bot.position.y = supportY;
      bot.velocity.y = 0;
    } else {
      bot.position.y = nextY;
    }
    if (bot.position.y < 0) {
      bot.position.y = 0;
      bot.velocity.y = 0;
    }
  }

  private spawnBotTracer(start: THREE.Vector3, end: THREE.Vector3): void {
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
        t.life = 0.055;
        return;
      }
    }
  }

  private fireBotWeapon(
    bot: TacticalBot,
    playerPos: THREE.Vector3,
    playerAlive: boolean
  ): void {
    const spec = WEAPON_SPECS[bot.weaponId];
    bot.shotCooldown = spec.fireInterval * (bot.weaponId === 'dmr' ? 1.35 : 1.15);
    bot.flashTimer = 0.05;
    bot.muzzleFlash.visible = true;

    _muzzle.set(bot.position.x, bot.position.y + 1.32, bot.position.z);
    const distToPlayer = _muzzle.distanceTo(playerPos);
    this.audio.playBotWeaponFire(bot.weaponId, distToPlayer);

    if (!playerAlive) return;

    const aimHead = Math.random() < this.tuning.headshotChance;
    _tmpTarget.set(
      playerPos.x,
      playerPos.y + (aimHead ? 1.56 : 1.08),
      playerPos.z
    );
    _dir.subVectors(_tmpTarget, _muzzle).normalize();

    const spread = this.tuning.aimSpread + (distToPlayer > 35 ? 0.018 : 0);
    _dir.x += (Math.random() - 0.5) * spread;
    _dir.y += (Math.random() - 0.5) * spread * 0.85;
    _dir.z += (Math.random() - 0.5) * spread;
    _dir.normalize();

    // Check world obstruction first
    this.raycaster.set(_muzzle, _dir);
    this.raycaster.far = 120;
    const worldHits = this.raycaster.intersectObjects(this.arena.shootables, false);
    let wallDist = 120;
    for (const h of worldHits) {
      if (!h.object.userData?.botId) {
        wallDist = h.distance;
        break;
      }
    }

    // Ray-to-capsule/cylinder check against player body (radius ~0.44m, y: playerPos.y..playerPos.y+1.75)
    let hitPlayer = false;
    let hitDist = wallDist;
    const toPlayerX = playerPos.x - _muzzle.x;
    const toPlayerZ = playerPos.z - _muzzle.z;
    const horizDirLen = Math.hypot(_dir.x, _dir.z);
    if (horizDirLen > 0.001) {
      const projT =
        (toPlayerX * _dir.x +
          (playerPos.y + 1.0 - _muzzle.y) * _dir.y +
          toPlayerZ * _dir.z);
      if (projT > 0.4 && projT < wallDist) {
        const closestX = _muzzle.x + _dir.x * projT;
        const closestY = _muzzle.y + _dir.y * projT;
        const closestZ = _muzzle.z + _dir.z * projT;
        const radialErr = Math.hypot(closestX - playerPos.x, closestZ - playerPos.z);
        if (
          radialErr <= 0.46 &&
          closestY >= playerPos.y - 0.1 &&
          closestY <= playerPos.y + 1.82
        ) {
          hitPlayer = true;
          hitDist = projT;
        }
      }
    }

    const endPt = _muzzle.clone().addScaledVector(_dir, hitDist);
    this.spawnBotTracer(_muzzle, endPt);

    if (hitPlayer) {
      const baseDmg = spec.damage * this.tuning.damageMultiplier * (aimHead ? 1.35 : 0.9);
      this.onPlayerDamaged?.(
        Math.round(baseDmg),
        bot.position,
        `BOT ${bot.name}`,
        bot.weaponId
      );
    }
  }

  public update(
    dt: number,
    playerPos: THREE.Vector3,
    playerAlive: boolean
  ): void {
    // Update bot tracers
    for (const t of this.tracers) {
      if (t.life > 0) {
        t.life -= dt;
        if (t.life <= 0) t.line.visible = false;
      }
    }

    const waypoints: BotWaypoint[] = this.arena.botWaypoints;

    for (let i = 0; i < this.bots.length; i++) {
      const bot = this.bots[i];

      if (!bot.alive) {
        bot.respawnTimer -= dt;
        if (bot.respawnTimer <= 0) {
          const threats = [{ x: playerPos.x, z: playerPos.z }];
          for (const other of this.bots) {
            if (other !== bot && other.alive) {
              threats.push({ x: other.position.x, z: other.position.z });
            }
          }
          const sp = pickSafeSpawnPoint(this.arena.spawnPoints, threats, 26);
          this.respawnBotAt(bot, sp, i);
        }
        continue;
      }

      if (bot.spawnProtection > 0) {
        bot.spawnProtection = Math.max(0, bot.spawnProtection - dt);
        if (bot.spawnProtection <= 0) {
          this.drawBotPlate(bot);
        }
      }

      if (bot.flashTimer > 0) {
        bot.flashTimer -= dt;
        if (bot.flashTimer <= 0) bot.muzzleFlash.visible = false;
      }

      bot.shotCooldown = Math.max(0, bot.shotCooldown - dt);
      bot.strafeTimer -= dt;
      if (bot.strafeTimer <= 0) {
        bot.strafeDir = bot.strafeDir === 1 ? -1 : 1;
        bot.strafeTimer = 1.1 + Math.random() * 1.4;
      }

      // Visibility / Detection check
      _eyeA.set(bot.position.x, bot.position.y + 1.55, bot.position.z);
      _eyeB.set(playerPos.x, playerPos.y + 1.48, playerPos.z);
      const distToPlayer = _eyeA.distanceTo(_eyeB);
      const canSeePlayer =
        playerAlive &&
        distToPlayer <= this.tuning.sightRange &&
        this.hasLineOfSight(_eyeA, _eyeB);

      if (canSeePlayer) {
        bot.lastKnownPlayerPos = playerPos.clone();
        bot.memoryTimer = 4.5;
        if (bot.health < 40 && bot.armor <= 0) {
          bot.state = 'cover';
        } else {
          bot.state = 'engage';
        }
      } else if (bot.memoryTimer > 0 && playerAlive) {
        bot.memoryTimer -= dt;
        bot.state = 'pursue';
      } else {
        bot.state = 'patrol';
      }

      // Compute movement desire & target yaw
      let moveX = 0;
      let moveZ = 0;
      let targetYaw = bot.yaw;
      const moveSpeed = BOT_BASE_SPEED * this.tuning.speedMultiplier;

      if (bot.state === 'engage' || bot.state === 'cover') {
        const dx = playerPos.x - bot.position.x;
        const dz = playerPos.z - bot.position.z;
        targetYaw = Math.atan2(dx, dz);

        const len = Math.max(0.01, Math.hypot(dx, dz));
        const fx = dx / len;
        const fz = dz / len;
        const rx = -fz;
        const rz = fx;

        const strafeAmt = 0.72 * this.tuning.strafeRate * bot.strafeDir;
        const idealDist = bot.weaponId === 'smg' ? 14 : bot.weaponId === 'dmr' ? 30 : 22;
        const radial =
          bot.state === 'cover'
            ? -0.65
            : distToPlayer > idealDist + 5
              ? 0.55
              : distToPlayer < idealDist - 5
                ? -0.55
                : 0;

        moveX = fx * radial + rx * strafeAmt;
        moveZ = fz * radial + rz * strafeAmt;

        // Reaction + Burst Shooting
        if (bot.reactionTimer > 0) {
          bot.reactionTimer -= dt;
        } else {
          if (bot.burstTimer > 0) {
            bot.burstTimer -= dt;
            if (bot.shotCooldown <= 0) {
              this.fireBotWeapon(bot, playerPos, playerAlive);
            }
            if (bot.burstTimer <= 0) {
              bot.burstCooldown = this.tuning.burstPause;
            }
          } else {
            bot.burstCooldown -= dt;
            if (bot.burstCooldown <= 0) {
              bot.burstTimer = this.tuning.burstDuration;
            }
          }
        }
      } else if (bot.state === 'pursue' && bot.lastKnownPlayerPos) {
        bot.reactionTimer = this.tuning.reactionDelay * 0.5;
        const dx = bot.lastKnownPlayerPos.x - bot.position.x;
        const dz = bot.lastKnownPlayerPos.z - bot.position.z;
        const d = Math.hypot(dx, dz);
        if (d < 1.8) {
          bot.memoryTimer = 0;
          bot.state = 'patrol';
        } else {
          targetYaw = Math.atan2(dx, dz);
          moveX = dx / d;
          moveZ = dz / d;
        }
      } else if (waypoints.length > 0) {
        bot.reactionTimer = this.tuning.reactionDelay;
        const wp = waypoints[bot.waypointIdx % waypoints.length];
        const dx = wp.x - bot.position.x;
        const dz = wp.z - bot.position.z;
        const d = Math.hypot(dx, dz);
        if (d < 2.2) {
          // Advance to another waypoint (prefer nearby or interesting tactical sector)
          bot.waypointIdx =
            (bot.waypointIdx + 1 + Math.floor(Math.random() * 3)) %
            waypoints.length;
        } else {
          targetYaw = Math.atan2(dx, dz);
          moveX = dx / d;
          moveZ = dz / d;
        }
      }

      // Anti-stuck waypoint recovery when blocked by cover
      bot.stuckTimer += dt;
      if (bot.stuckTimer >= 0.9) {
        const moved = bot.position.distanceTo(bot.lastProgressPos);
        bot.lastProgressPos.copy(bot.position);
        bot.stuckTimer = 0;
        if (moved < 0.45 && (bot.state === 'patrol' || bot.state === 'pursue')) {
          if (waypoints.length > 0) {
            bot.waypointIdx = Math.floor(Math.random() * waypoints.length);
          }
          bot.strafeDir = bot.strafeDir === 1 ? -1 : 1;
        }
      }

      // Apply movement velocity + separation between bots
      const wishLen = Math.hypot(moveX, moveZ);
      if (wishLen > 0.01) {
        moveX /= wishLen;
        moveZ /= wishLen;
      }
      for (const other of this.bots) {
        if (other === bot || !other.alive) continue;
        const sx = bot.position.x - other.position.x;
        const sz = bot.position.z - other.position.z;
        const sd = Math.hypot(sx, sz);
        if (sd > 0.01 && sd < 2.1) {
          moveX += (sx / sd) * 0.9;
          moveZ += (sz / sd) * 0.9;
        }
      }

      bot.velocity.x = THREE.MathUtils.damp(bot.velocity.x, moveX * moveSpeed, 10, dt);
      bot.velocity.z = THREE.MathUtils.damp(bot.velocity.z, moveZ * moveSpeed, 10, dt);
      this.resolveBotPhysics(bot, dt);

      // Smooth yaw interpolation
      let yawDiff = targetYaw - bot.yaw;
      while (yawDiff > Math.PI) yawDiff -= Math.PI * 2;
      while (yawDiff < -Math.PI) yawDiff += Math.PI * 2;
      bot.yaw += yawDiff * Math.min(1, dt * 10);

      bot.root.position.copy(bot.position);
      bot.visualGroup.rotation.y = bot.yaw;
      bot.root.updateMatrixWorld(true);

      const horizSpeed = Math.hypot(bot.velocity.x, bot.velocity.z);
      if (bot.mixer) {
        bot.mixer.update(dt);
        if (bot.idleAction && bot.runAction && bot.idleAction !== bot.runAction) {
          const runWeight = THREE.MathUtils.clamp(horizSpeed / 4.2, 0, 1);
          bot.runAction.setEffectiveWeight(runWeight);
          bot.idleAction.setEffectiveWeight(1 - runWeight);
        }
      } else if (bot.leftLeg && bot.rightLeg) {
        bot.walkPhase += dt * (horizSpeed * 1.9);
        const swing = Math.sin(bot.walkPhase) * Math.min(0.65, horizSpeed * 0.11);
        bot.leftLeg.rotation.x = swing;
        bot.rightLeg.rotation.x = -swing;
      }
    }
  }

  public dispose(): void {
    this.disposed = true;
    for (const b of this.bots) {
      const idxBody = this.arena.shootables.indexOf(b.bodyHitbox);
      if (idxBody !== -1) this.arena.shootables.splice(idxBody, 1);
      const idxHead = this.arena.shootables.indexOf(b.headHitbox);
      if (idxHead !== -1) this.arena.shootables.splice(idxHead, 1);
    }
    this.scene.remove(this.botsParent);
    for (const t of this.tracers) this.scene.remove(t.line);
    for (const d of this.disposables) d.dispose();
  }
}

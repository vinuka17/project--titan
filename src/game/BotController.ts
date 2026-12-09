import * as THREE from 'three';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import type { AssetPipeline } from '../engine/AssetPipeline';
import type { AudioSynth } from '../engine/AudioSynth';
import type { PBRMaterialLibrary } from '../engine/PBRMaterialLibrary';
import type {
  BotDifficulty,
  GameModeId,
  RadarBlip,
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
const BOT_NAMES = ['VANGUARD-1', 'SPECTRE-2', 'SENTINEL-3', 'FALCON-4', 'WARDEN-5'];
const BOT_LOADOUTS: WeaponId[] = ['ar', 'smg', 'plasma', 'burst', 'shotgun', 'thunderbolt'];

const _dir = new THREE.Vector3();
const _eyeA = new THREE.Vector3();
const _eyeB = new THREE.Vector3();
const _muzzle = new THREE.Vector3();
const _tmpTarget = new THREE.Vector3();

export interface BotKillEvent {
  killerId: string;
  killerName: string;
  killerTeam: 'alpha' | 'bravo';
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
  team: 'alpha' | 'bravo';
  weaponId: WeaponId;
  root: THREE.Group;
  visualGroup: THREE.Group;
  fallbackRig: THREE.Group;
  visorMat: THREE.MeshStandardMaterial;
  fallbackBodyMeshes: THREE.Mesh[];
  fallbackHelmMesh?: THREE.Mesh;
  glbUniformMats: THREE.MeshStandardMaterial[];
  enemyOutlines: THREE.Object3D[];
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
  lastKnownTargetPos: THREE.Vector3 | null;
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
  lastShotRadarTimer: number;
  walkPhase: number;
  lastRenderedHp: number;
  lastRenderedTeam: string;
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
  private readonly blueShirtMat: THREE.MeshStandardMaterial;
  private readonly blueHelmMat: THREE.MeshStandardMaterial;
  private readonly redShirtMat: THREE.MeshStandardMaterial;
  private readonly redHelmMat: THREE.MeshStandardMaterial;
  private readonly enemyOutlineMat: THREE.MeshBasicMaterial;

  private tuning: BotDifficultyTuning;
  private difficulty: BotDifficulty;
  private gameMode: GameModeId;
  private botCount: number;
  private allowRespawn = true;
  private enabled = true;
  private zoneDamageCarry = new Map<string, number>();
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
      gameMode?: GameModeId;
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
    this.gameMode = callbacks?.gameMode ?? 'offline_practice';
    this.botCount = Math.max(1, Math.min(5, botCount));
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
    for (let i = 0; i < 16; i++) {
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

    // Bright unmistakable full-body team uniform materials (head-to-toe Blue vs Red)
    const blueShirtMat = new THREE.MeshStandardMaterial({
      color: 0x1d7bff,
      emissive: 0x0a3d91,
      emissiveIntensity: 0.42,
      roughness: 0.46,
      metalness: 0.12,
    });
    const blueHelmMat = new THREE.MeshStandardMaterial({
      color: 0x3b9eff,
      emissive: 0x0c4a9e,
      emissiveIntensity: 0.38,
      roughness: 0.38,
      metalness: 0.18,
    });
    const redShirtMat = new THREE.MeshStandardMaterial({
      color: 0xf22222,
      emissive: 0x9e0e0e,
      emissiveIntensity: 0.44,
      roughness: 0.46,
      metalness: 0.12,
    });
    const redHelmMat = new THREE.MeshStandardMaterial({
      color: 0xff4545,
      emissive: 0xb91c1c,
      emissiveIntensity: 0.4,
      roughness: 0.38,
      metalness: 0.18,
    });
    // Red BackSide outline material for enemies only (visible even through atmospheric haze)
    const enemyOutlineMat = new THREE.MeshBasicMaterial({
      color: 0xff2222,
      side: THREE.BackSide,
      transparent: true,
      opacity: 0.9,
      fog: false,
    });
    enemyOutlineMat.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\ntransformed += objectNormal * 0.032;'
      );
    };
    this.blueShirtMat = blueShirtMat;
    this.blueHelmMat = blueHelmMat;
    this.redShirtMat = redShirtMat;
    this.redHelmMat = redHelmMat;
    this.enemyOutlineMat = enemyOutlineMat;
    this.disposables.push(blueShirtMat, blueHelmMat, redShirtMat, redHelmMat, enemyOutlineMat);

    const addEnemyOutlineClone = (
      mesh: THREE.Mesh,
      parent: THREE.Object3D,
      outlines: THREE.Object3D[],
      visible: boolean
    ) => {
      const outline = new THREE.Mesh(mesh.geometry, enemyOutlineMat);
      outline.position.copy(mesh.position);
      outline.rotation.copy(mesh.rotation);
      outline.scale.copy(mesh.scale);
      outline.visible = visible;
      outline.raycast = () => {};
      parent.add(outline);
      outlines.push(outline);
    };

    for (let i = 0; i < this.botCount; i++) {
      const id = `bot_${i + 1}`;
      const name = BOT_NAMES[i] ?? `OPERATIVE-${i + 1}`;
      const team: 'alpha' | 'bravo' =
        this.gameMode === 'team_deathmatch' && i % 2 === 1 ? 'alpha' : 'bravo';
      const isEnemy = team === 'bravo';
      const weaponId = BOT_LOADOUTS[i % BOT_LOADOUTS.length];
      const spawn = this.arena.spawnPoints[(i + 1) % this.arena.spawnPoints.length];

      const root = new THREE.Group();
      root.position.set(spawn.x, spawn.y, spawn.z);

      const visualGroup = new THREE.Group();
      root.add(visualGroup);

      const visorMat = new THREE.MeshStandardMaterial({
        color: isEnemy ? 0xff4444 : 0x38bdf8,
        emissive: isEnemy ? 0xef4444 : 0x0284c7,
        emissiveIntensity: 0.85,
        roughness: 0.15,
        metalness: 0.7,
      });
      this.disposables.push(visorMat);

      const shirtMat = isEnemy ? redShirtMat : blueShirtMat;
      const helmMat = isEnemy ? redHelmMat : blueHelmMat;

      const fallbackRig = new THREE.Group();
      const torso = new THREE.Mesh(torsoGeo, shirtMat);
      torso.position.y = 1.05;
      torso.castShadow = true;
      fallbackRig.add(torso);

      const vest = new THREE.Mesh(vestGeo, shirtMat);
      vest.position.y = 1.09;
      fallbackRig.add(vest);

      const helmet = new THREE.Mesh(helmGeo, helmMat);
      helmet.position.y = 1.57;
      helmet.castShadow = true;
      fallbackRig.add(helmet);

      const visor = new THREE.Mesh(visorGeo, visorMat);
      visor.position.set(0, 1.56, 0.12);
      fallbackRig.add(visor);

      const leftLeg = new THREE.Mesh(legGeo, shirtMat);
      leftLeg.position.set(-0.14, 0.36, 0);
      leftLeg.castShadow = true;
      fallbackRig.add(leftLeg);

      const rightLeg = new THREE.Mesh(legGeo, shirtMat);
      rightLeg.position.set(0.14, 0.36, 0);
      rightLeg.castShadow = true;
      fallbackRig.add(rightLeg);

      const leftArm = new THREE.Mesh(armGeo, shirtMat);
      leftArm.position.set(-0.33, 1.04, 0.12);
      leftArm.rotation.x = -0.6;
      fallbackRig.add(leftArm);

      const rightArm = new THREE.Mesh(armGeo, shirtMat);
      rightArm.position.set(0.32, 1.04, 0.16);
      rightArm.rotation.x = -0.9;
      fallbackRig.add(rightArm);

      const rifle = new THREE.Mesh(gunGeo, mats.parkerizedSteel);
      rifle.position.set(0.18, 1.12, 0.44);
      fallbackRig.add(rifle);

      const enemyOutlines: THREE.Object3D[] = [];
      addEnemyOutlineClone(torso, fallbackRig, enemyOutlines, isEnemy);
      addEnemyOutlineClone(helmet, fallbackRig, enemyOutlines, isEnemy);
      addEnemyOutlineClone(leftArm, fallbackRig, enemyOutlines, isEnemy);
      addEnemyOutlineClone(rightArm, fallbackRig, enemyOutlines, isEnemy);
      addEnemyOutlineClone(leftLeg, fallbackRig, enemyOutlines, isEnemy);
      addEnemyOutlineClone(rightLeg, fallbackRig, enemyOutlines, isEnemy);

      visualGroup.add(fallbackRig);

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
        team,
        weaponId,
        root,
        visualGroup,
        fallbackRig,
        visorMat,
        fallbackBodyMeshes: [torso, vest, leftLeg, rightLeg, leftArm, rightArm],
        fallbackHelmMesh: helmet,
        glbUniformMats: [],
        enemyOutlines,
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
        lastKnownTargetPos: null,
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
        lastShotRadarTimer: 0,
        walkPhase: i * 1.3,
        lastRenderedHp: -1,
        lastRenderedTeam: '',
      };
      this.drawBotPlate(bot);
      this.bots.push(bot);
    }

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

            const outlineClones: { src: THREE.Mesh; parent: THREE.Object3D }[] = [];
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
                    mat.map = null;
                    mat.color = new THREE.Color(bot.team === 'alpha' ? 0x38bdf8 : 0xff3b3b);
                    mat.emissive = new THREE.Color(bot.team === 'alpha' ? 0x38bdf8 : 0xef4444);
                    mat.emissiveIntensity = 0.95;
                  } else {
                    // Strip camo/diffuse texture so entire outfit renders pure Blue or Red
                    mat.map = null;
                    mat.vertexColors = false;
                    mat.color = new THREE.Color(bot.team === 'alpha' ? 0x1d7bff : 0xf22222);
                    mat.emissive = new THREE.Color(bot.team === 'alpha' ? 0x0a3d91 : 0x9e0e0e);
                    mat.emissiveIntensity = 0.46;
                    mat.roughness = 0.48;
                    mat.metalness = 0.12;
                    mat.envMapIntensity = 0.9;
                    bot.glbUniformMats.push(mat);
                  }
                  mat.needsUpdate = true;
                  mesh.material = mat;
                  this.disposables.push(mat);
                }
                if (mesh.parent) {
                  outlineClones.push({ src: mesh, parent: mesh.parent });
                }
              }
            });

            const showEnemy = bot.team === 'bravo';
            for (const { src, parent } of outlineClones) {
              if ((src as THREE.SkinnedMesh).isSkinnedMesh) {
                const srcSkin = src as THREE.SkinnedMesh;
                const oSkin = new THREE.SkinnedMesh(srcSkin.geometry, enemyOutlineMat);
                oSkin.frustumCulled = false;
                oSkin.visible = showEnemy;
                oSkin.bind(srcSkin.skeleton, srcSkin.bindMatrix);
                oSkin.raycast = () => {};
                parent.add(oSkin);
                bot.enemyOutlines.push(oSkin);
              } else {
                addEnemyOutlineClone(src, parent, bot.enemyOutlines, showEnemy);
              }
            }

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

  public setGameMode(gameMode: GameModeId): void {
    this.gameMode = gameMode;
    this.bots.forEach((bot, i) => {
      bot.team =
        this.gameMode === 'team_deathmatch' && i % 2 === 1 ? 'alpha' : 'bravo';
      const isAlly = bot.team === 'alpha';
      bot.visorMat.color.setHex(isAlly ? 0x38bdf8 : 0xef4444);
      bot.visorMat.emissive.setHex(isAlly ? 0x0284c7 : 0xb91c1c);
      const bodyMat = isAlly ? this.blueShirtMat : this.redShirtMat;
      const helmMat = isAlly ? this.blueHelmMat : this.redHelmMat;
      for (const m of bot.fallbackBodyMeshes) m.material = bodyMat;
      if (bot.fallbackHelmMesh) bot.fallbackHelmMesh.material = helmMat;
      for (const mat of bot.glbUniformMats) {
        mat.color.setHex(isAlly ? 0x1d7bff : 0xf22222);
        mat.emissive.setHex(isAlly ? 0x0a3d91 : 0x9e0e0e);
        mat.needsUpdate = true;
      }
      for (const ol of bot.enemyOutlines) ol.visible = !isAlly;
      bot.lastShotRadarTimer = 0;
      this.drawBotPlate(bot);
    });
  }

  public setAllowRespawn(enabled: boolean): void {
    this.allowRespawn = enabled;
  }

  public setEnabled(enabled: boolean): void {
    if (this.enabled === enabled) return;
    this.enabled = enabled;
    this.botsParent.visible = enabled;
    for (const b of this.bots) {
      b.alive = enabled;
      b.root.visible = enabled;
      b.bodyHitbox.visible = enabled;
      b.headHitbox.visible = enabled;
      if (enabled) {
        if (!this.arena.shootables.includes(b.bodyHitbox)) {
          this.arena.shootables.push(b.bodyHitbox);
        }
        if (!this.arena.shootables.includes(b.headHitbox)) {
          this.arena.shootables.push(b.headHitbox);
        }
      } else {
        const idxB = this.arena.shootables.indexOf(b.bodyHitbox);
        if (idxB !== -1) this.arena.shootables.splice(idxB, 1);
        const idxH = this.arena.shootables.indexOf(b.headHitbox);
        if (idxH !== -1) this.arena.shootables.splice(idxH, 1);
      }
    }
  }

  public applySafeZoneDamage(
    centerX: number,
    centerZ: number,
    radius: number,
    dps: number,
    dt: number
  ): void {
    if (!this.enabled || dps <= 0) return;
    for (const bot of this.bots) {
      if (!bot.alive) continue;
      const dist = Math.hypot(bot.position.x - centerX, bot.position.z - centerZ);
      if (dist > radius) {
        bot.lastKnownTargetPos = new THREE.Vector3(centerX, 0, centerZ);
        bot.memoryTimer = 2.5;
        const nextCarry = (this.zoneDamageCarry.get(bot.id) ?? 0) + dps * dt;
        if (nextCarry >= 1) {
          const dmg = Math.floor(nextCarry);
          this.zoneDamageCarry.set(bot.id, nextCarry - dmg);
          this.applyRawDamageToBot(
            bot,
            dmg,
            false,
            'RADIATION',
            new THREE.Vector3(centerX, 0, centerZ),
            'zone',
            'SAFE ZONE',
            'bravo',
            false
          );
        } else {
          this.zoneDamageCarry.set(bot.id, nextCarry);
        }
      }
    }
  }

  public getAliveBotCount(): number {
    let count = 0;
    for (const b of this.bots) {
      if (b.alive) count++;
    }
    return count;
  }

  public findNearestLivingEnemyBot(
    fromPos: THREE.Vector3,
    maxRange: number,
    excludeBotId?: string
  ): { botId: string; centerPos: THREE.Vector3 } | null {
    let best: TacticalBot | null = null;
    let bestDistSq = maxRange * maxRange;
    for (const b of this.bots) {
      if (!b.alive || b.id === excludeBotId || b.team === 'alpha' || b.spawnProtection > 0) {
        continue;
      }
      const dx = b.position.x - fromPos.x;
      const dy = b.position.y + 1.15 - fromPos.y;
      const dz = b.position.z - fromPos.z;
      const d2 = dx * dx + dy * dy + dz * dz;
      if (d2 < bestDistSq) {
        bestDistSq = d2;
        best = b;
      }
    }
    if (!best) return null;
    return {
      botId: best.id,
      centerPos: new THREE.Vector3(best.position.x, best.position.y + 1.15, best.position.z),
    };
  }

  public applyChainLightningDamage(
    botId: string,
    damage: number,
    attackerPos: THREE.Vector3
  ): PlayerHitReport | null {
    const bot = this.bots.find((b) => b.id === botId);
    if (!bot || !bot.alive || bot.team === 'alpha' || bot.spawnProtection > 0) {
      return null;
    }
    return this.applyRawDamageToBot(
      bot,
      damage,
      false,
      'THUNDERBOLT',
      attackerPos,
      'player',
      'YOU',
      'alpha',
      true
    );
  }

  public getBotPositions(): THREE.Vector3[] {
    return this.bots.filter((b) => b.alive).map((b) => b.position);
  }

  public getTeamScores(playerKills: number): { alpha: number; bravo: number } {
    let alpha = playerKills;
    let bravo = 0;
    for (const b of this.bots) {
      if (b.team === 'alpha') alpha += b.kills;
      else bravo += b.kills;
    }
    return { alpha, bravo };
  }

  public getRadarBlips(): RadarBlip[] {
    const out: RadarBlip[] = [];
    for (const b of this.bots) {
      if (!b.alive) continue;
      if (b.team === 'alpha' || b.lastShotRadarTimer > 0) {
        out.push({
          id: b.id,
          x: b.position.x,
          z: b.position.z,
          team: b.team,
        });
      }
    }
    return out;
  }

  public getScoreboardRows(): ScoreboardRow[] {
    return this.bots.map((b) => ({
      id: b.id,
      name: b.team === 'alpha' ? `ALLY ${b.name}` : `BOT ${b.name}`,
      team: b.team,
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
    bot.lastKnownTargetPos = null;
    bot.memoryTimer = 0;
    bot.lastShotRadarTimer = 0;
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
    if (
      total === bot.lastRenderedHp &&
      bot.lastRenderedTeam === bot.team &&
      bot.spawnProtection <= 0
    ) {
      return;
    }
    bot.lastRenderedHp = total;
    bot.lastRenderedTeam = bot.team;

    const isAlly = bot.team === 'alpha';
    const ctx = bot.hpCtx;
    ctx.clearRect(0, 0, 192, 48);
    ctx.fillStyle = isAlly ? 'rgba(10, 28, 56, 0.9)' : 'rgba(42, 10, 12, 0.9)';
    ctx.fillRect(8, 4, 176, 40);
    ctx.strokeStyle = isAlly ? '#38bdf8' : '#ef4444';
    ctx.lineWidth = 2.5;
    ctx.strokeRect(8, 4, 176, 40);

    ctx.fillStyle = isAlly ? '#7dd3fc' : '#ff6b6b';
    ctx.font = 'bold 13px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(isAlly ? `[BLUE] ${bot.name}` : `[RED] ${bot.name}`, 96, 20);

    ctx.fillStyle = '#1e293b';
    ctx.fillRect(18, 27, 156, 7);
    ctx.fillStyle = isAlly ? '#3b82f6' : '#ef4444';
    ctx.fillRect(18, 27, Math.round(156 * (bot.health / MAX_HEALTH)), 7);

    if (bot.armor > 0) {
      ctx.fillStyle = isAlly ? '#93c5fd' : '#fca5a5';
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

    // Full friendly-fire immunity in Team Deathmatch
    if (isPlayerAttacker && bot.team === 'alpha') {
      return null;
    }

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
      isPlayerAttacker ? 'player' : 'bot',
      isPlayerAttacker ? 'YOU' : 'EXPLOSION',
      isPlayerAttacker ? 'alpha' : 'bravo',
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
      if (isPlayerAttacker && bot.team === 'alpha') continue;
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
          isPlayerAttacker ? 'player' : 'environment',
          isPlayerAttacker ? 'YOU' : 'EXPLOSION',
          isPlayerAttacker ? 'alpha' : 'bravo',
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
    killerId: string,
    killerName: string,
    killerTeam: 'alpha' | 'bravo',
    killerIsPlayer: boolean
  ): PlayerHitReport {
    const res = applyArmorDamage(bot.health, bot.armor, rawDmg);
    bot.health = res.health;
    bot.armor = res.armor;
    this.drawBotPlate(bot);

    bot.lastKnownTargetPos = attackerPos.clone();
    bot.memoryTimer = 5.0;
    if (bot.state === 'patrol') bot.state = 'cover';

    if (res.killed) {
      bot.alive = false;
      bot.deaths++;
      bot.state = 'dead';
      bot.lastShotRadarTimer = 0;
      bot.respawnTimer = RESPAWN_DELAY_SEC;
      bot.root.visible = false;
      bot.bodyHitbox.visible = false;
      bot.headHitbox.visible = false;

      // Spawn tactical supply drop crate on eliminated operative location
      this.arena.spawnDroppedLoot(bot.position);

      if (!killerIsPlayer) {
        const killerBot = this.bots.find((b) => b.id === killerId);
        if (killerBot) {
          killerBot.kills++;
          if (isHeadshot) killerBot.headshots++;
        }
      }

      this.onKillEvent?.({
        killerId,
        killerName,
        killerTeam,
        killerIsPlayer,
        victimId: bot.id,
        victimName: bot.team === 'alpha' ? `ALLY ${bot.name}` : `BOT ${bot.name}`,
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
    const b = this.bots.find(
      (x) =>
        `BOT ${x.name}` === botName ||
        `ALLY ${x.name}` === botName ||
        x.name === botName
    );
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
    for (let iter = 0; iter < 2; iter++) {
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

      for (const b of this.arena.collision.boxes) {
        if (b.maxY <= bot.position.y + 0.32 || b.minY >= bot.position.y + BOT_HEIGHT) {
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
    }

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

  private fireBotAtTarget(
    bot: TacticalBot,
    targetPos: THREE.Vector3,
    targetBot: TacticalBot | null,
    playerPos: THREE.Vector3
  ): void {
    const spec = WEAPON_SPECS[bot.weaponId];
    bot.shotCooldown = spec.fireInterval * (bot.weaponId === 'plasma' ? 1.35 : 1.15);
    bot.flashTimer = 0.05;
    bot.lastShotRadarTimer = 0.85;
    bot.muzzleFlash.visible = true;

    _muzzle.set(bot.position.x, bot.position.y + 1.32, bot.position.z);
    const distToPlayer = _muzzle.distanceTo(playerPos);
    this.audio.playBotWeaponFire(bot.weaponId, distToPlayer);

    const distToTarget = _muzzle.distanceTo(targetPos);
    const aimHead = Math.random() < this.tuning.headshotChance;
    _tmpTarget.set(
      targetPos.x,
      targetPos.y + (aimHead ? 1.56 : 1.08),
      targetPos.z
    );
    _dir.subVectors(_tmpTarget, _muzzle).normalize();

    const spread = this.tuning.aimSpread + (distToTarget > 35 ? 0.018 : 0);
    _dir.x += (Math.random() - 0.5) * spread;
    _dir.y += (Math.random() - 0.5) * spread * 0.85;
    _dir.z += (Math.random() - 0.5) * spread;
    _dir.normalize();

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

    let hitTarget = false;
    let hitDist = wallDist;
    const toTX = targetPos.x - _muzzle.x;
    const toTZ = targetPos.z - _muzzle.z;
    const horizDirLen = Math.hypot(_dir.x, _dir.z);
    if (horizDirLen > 0.001) {
      const projT =
        toTX * _dir.x +
        (targetPos.y + 1.0 - _muzzle.y) * _dir.y +
        toTZ * _dir.z;
      if (projT > 0.4 && projT < wallDist) {
        const closestX = _muzzle.x + _dir.x * projT;
        const closestY = _muzzle.y + _dir.y * projT;
        const closestZ = _muzzle.z + _dir.z * projT;
        const radialErr = Math.hypot(closestX - targetPos.x, closestZ - targetPos.z);
        if (
          radialErr <= 0.46 &&
          closestY >= targetPos.y - 0.1 &&
          closestY <= targetPos.y + 1.82
        ) {
          hitTarget = true;
          hitDist = projT;
        }
      }
    }

    const endPt = _muzzle.clone().addScaledVector(_dir, hitDist);
    this.spawnBotTracer(_muzzle, endPt);

    if (hitTarget) {
      const baseDmg = Math.round(
        spec.damage * this.tuning.damageMultiplier * (aimHead ? 1.35 : 0.9)
      );
      if (targetBot) {
        if (targetBot.alive && targetBot.spawnProtection <= 0) {
          this.applyRawDamageToBot(
            targetBot,
            baseDmg,
            aimHead,
            spec.shortName,
            bot.position,
            bot.id,
            bot.team === 'alpha' ? `ALLY ${bot.name}` : `BOT ${bot.name}`,
            bot.team,
            false
          );
        }
      } else {
        this.onPlayerDamaged?.(
          baseDmg,
          bot.position,
          `BOT ${bot.name}`,
          bot.weaponId
        );
      }
    }
  }

  public update(
    dt: number,
    playerPos: THREE.Vector3,
    playerAlive: boolean,
    countdownBlocked = false
  ): void {
    if (!this.enabled) return;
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
        if (!this.allowRespawn) continue;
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

      if (countdownBlocked) {
        bot.root.position.copy(bot.position);
        bot.visualGroup.rotation.y = bot.yaw;
        bot.mixer?.update(dt);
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
      if (bot.lastShotRadarTimer > 0) {
        bot.lastShotRadarTimer = Math.max(0, bot.lastShotRadarTimer - dt);
      }

      bot.shotCooldown = Math.max(0, bot.shotCooldown - dt);
      bot.strafeTimer -= dt;
      if (bot.strafeTimer <= 0) {
        bot.strafeDir = bot.strafeDir === 1 ? -1 : 1;
        bot.strafeTimer = 1.1 + Math.random() * 1.4;
      }

      // Select closest visible hostile target (Player if bot is Bravo; opposing bots in TDM)
      _eyeA.set(bot.position.x, bot.position.y + 1.55, bot.position.z);
      let activeTargetPos: THREE.Vector3 | null = null;
      let activeTargetBot: TacticalBot | null = null;
      let bestDist = Infinity;

      if (bot.team === 'bravo' && playerAlive) {
        _eyeB.set(playerPos.x, playerPos.y + 1.48, playerPos.z);
        const dp = _eyeA.distanceTo(_eyeB);
        if (dp <= this.tuning.sightRange && this.hasLineOfSight(_eyeA, _eyeB)) {
          bestDist = dp;
          activeTargetPos = playerPos;
          activeTargetBot = null;
        }
      }

      if (this.gameMode === 'team_deathmatch' || this.gameMode === 'battle_royale') {
        for (const other of this.bots) {
          if (other === bot || !other.alive) continue;
          if (this.gameMode === 'team_deathmatch' && other.team === bot.team) continue;
          _eyeB.set(other.position.x, other.position.y + 1.48, other.position.z);
          const d = _eyeA.distanceTo(_eyeB);
          if (
            d < bestDist &&
            d <= this.tuning.sightRange &&
            this.hasLineOfSight(_eyeA, _eyeB)
          ) {
            bestDist = d;
            activeTargetPos = other.position;
            activeTargetBot = other;
          }
        }
      }

      if (activeTargetPos) {
        bot.lastKnownTargetPos = activeTargetPos.clone();
        bot.memoryTimer = 4.5;
        bot.state = bot.health < 40 && bot.armor <= 0 ? 'cover' : 'engage';
      } else if (
        bot.memoryTimer > 0 &&
        (playerAlive || this.gameMode === 'team_deathmatch' || this.gameMode === 'battle_royale')
      ) {
        bot.memoryTimer -= dt;
        bot.state = 'pursue';
      } else {
        bot.state = 'patrol';
      }

      let moveX = 0;
      let moveZ = 0;
      let targetYaw = bot.yaw;
      const moveSpeed = BOT_BASE_SPEED * this.tuning.speedMultiplier;

      if ((bot.state === 'engage' || bot.state === 'cover') && activeTargetPos) {
        const dx = activeTargetPos.x - bot.position.x;
        const dz = activeTargetPos.z - bot.position.z;
        targetYaw = Math.atan2(dx, dz);

        const len = Math.max(0.01, Math.hypot(dx, dz));
        const fx = dx / len;
        const fz = dz / len;
        const rx = -fz;
        const rz = fx;

        const strafeAmt = 0.72 * this.tuning.strafeRate * bot.strafeDir;
        const idealDist =
          bot.weaponId === 'smg'
            ? 14
            : bot.weaponId === 'plasma' || bot.weaponId === 'thunderbolt'
              ? 28
              : 22;
        const radial =
          bot.state === 'cover'
            ? -0.65
            : bestDist > idealDist + 5
              ? 0.55
              : bestDist < idealDist - 5
                ? -0.55
                : 0;

        moveX = fx * radial + rx * strafeAmt;
        moveZ = fz * radial + rz * strafeAmt;

        if (bot.reactionTimer > 0) {
          bot.reactionTimer -= dt;
        } else {
          if (bot.burstTimer > 0) {
            bot.burstTimer -= dt;
            if (bot.shotCooldown <= 0) {
              this.fireBotAtTarget(bot, activeTargetPos, activeTargetBot, playerPos);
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
      } else if (bot.state === 'pursue' && bot.lastKnownTargetPos) {
        bot.reactionTimer = this.tuning.reactionDelay * 0.5;
        const dx = bot.lastKnownTargetPos.x - bot.position.x;
        const dz = bot.lastKnownTargetPos.z - bot.position.z;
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
          bot.waypointIdx =
            (bot.waypointIdx + 1 + Math.floor(Math.random() * 3)) %
            waypoints.length;
        } else {
          targetYaw = Math.atan2(dx, dz);
          moveX = dx / d;
          moveZ = dz / d;
        }
      }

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

import * as THREE from 'three';
import type { PBRMaterialLibrary } from '../engine/PBRMaterialLibrary';
import type {
  JacketStyle,
  WeaponAttachmentLoadout,
  WeaponId,
  WeaponSkinId,
} from '../types/game';
import {
  DEFAULT_ATTACHMENTS,
  JACKET_OPTIONS,
  WEAPON_SKINS,
} from './CharacterDefinitions';
import { WEAPON_SPECS } from './WeaponDefinitions';

export interface WeaponUpdateParams {
  dt: number;
  elapsed: number;
  weaponId: WeaponId;
  moveSpeed: number;
  maxSpeed: number;
  grounded: boolean;
  sprinting: boolean;
  crouching?: boolean;
  adsHeld: boolean;
  lookDeltaX: number;
  lookDeltaY: number;
  recoilKick: number;
  reloadProgress: number;
  reloading: boolean;
  switchProgress: number;
  muzzleFlashTimer: number;
  ammo: number;
  magSize: number;
}

interface WeaponRig {
  group: THREE.Group;
  movingPart?: THREE.Object3D;
  movingPartBaseZ?: number;
  magazine?: THREE.Object3D;
  magBaseY?: number;
  spinRotor?: THREE.Object3D;
  dualLeftGun?: THREE.Group;
  dualRightGun?: THREE.Group;
  hipPos: THREE.Vector3;
  adsPos: THREE.Vector3;
  muzzlePos: THREE.Vector3;
  dualMuzzleLeftPos?: THREE.Vector3;
  reloadStyle: 'mag' | 'pump' | 'rocket' | 'pistol' | 'sniper' | 'melee';
  twoHandPistol?: boolean;
  dualWield?: boolean;
  shoulderMount?: boolean;
  isMelee?: boolean;
}

function buildTaperedLimb(
  rStart: number,
  rMid: number,
  rEnd: number,
  length: number
): THREE.LatheGeometry {
  const pts = [
    new THREE.Vector2(0, 0),
    new THREE.Vector2(rStart, 0.01),
    new THREE.Vector2(rMid, length * 0.45),
    new THREE.Vector2(rEnd, length * 0.94),
    new THREE.Vector2(rEnd * 0.85, length),
    new THREE.Vector2(0, length),
  ];
  const geo = new THREE.LatheGeometry(pts, 14);
  geo.rotateX(-Math.PI / 2);
  return geo;
}

/**
 * Builds a truly hollow double-walled optical scope housing via LatheGeometry so
 * the center bore is 100% open air (no opaque end-cap cylinders blocking ADS).
 */
function buildHollowScopeGeo(
  rInnerOcular: number,
  rOuterOcular: number,
  rInnerTube: number,
  rOuterTube: number,
  rInnerObj: number,
  rOuterObj: number,
  len: number,
  segments = 24
): THREE.LatheGeometry {
  const pts = [
    new THREE.Vector2(rInnerOcular, 0),
    new THREE.Vector2(rOuterOcular, 0),
    new THREE.Vector2(rOuterOcular, len * 0.2),
    new THREE.Vector2(rOuterTube, len * 0.3),
    new THREE.Vector2(rOuterTube, len * 0.66),
    new THREE.Vector2(rOuterObj, len * 0.8),
    new THREE.Vector2(rOuterObj, len),
    new THREE.Vector2(rInnerObj, len),
    new THREE.Vector2(rInnerObj, len * 0.8),
    new THREE.Vector2(rInnerTube, len * 0.66),
    new THREE.Vector2(rInnerTube, len * 0.3),
    new THREE.Vector2(rInnerOcular, len * 0.2),
    new THREE.Vector2(rInnerOcular, 0),
  ];
  const geo = new THREE.LatheGeometry(pts, segments);
  geo.rotateX(-Math.PI / 2);
  return geo;
}

/**
 * Builds a side-profile ExtrudeGeometry centered along X (thickness along X),
 * oriented so +X in Shape maps to -Z forward (muzzle) and +Y maps to +Y up.
 */
function buildSideProfileGeo(
  shape: THREE.Shape,
  width: number,
  bevel = 0.0022
): THREE.ExtrudeGeometry {
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: width,
    bevelEnabled: bevel > 0,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 2,
  });
  geo.translate(0, 0, -width * 0.5);
  geo.rotateY(Math.PI / 2);
  return geo;
}

/**
 * Realistic Military 8-Weapon Arsenal:
 * - Authentic firearm proportions: forged receivers, Picatinny/M-LOK handguards,
 *   multi-step fluted barrels, gas blocks, muzzle brakes/suppressors, collapsible/precision stocks,
 *   textured polymer grips, curved magazines, and verified hollow ADS optics.
 */
export class WeaponViewmodel {
  public readonly root = new THREE.Group();
  private readonly weaponPivot = new THREE.Group();
  private readonly rigs: Record<WeaponId, WeaponRig>;
  private readonly leftArmGroup = new THREE.Group();
  private readonly rightArmGroup = new THREE.Group();
  private readonly muzzleFlashGroup = new THREE.Group();
  private readonly flashMat: THREE.MeshBasicMaterial;
  private readonly flashCoreMat: THREE.MeshBasicMaterial;
  private readonly muzzleLight = new THREE.PointLight(0xffb454, 0, 8, 2);

  private readonly ammoCanvas: HTMLCanvasElement;
  private readonly ammoCtx: CanvasRenderingContext2D;
  private readonly ammoTex: THREE.CanvasTexture;
  private lastRenderedAmmo = -1;

  private readonly disposables: { dispose: () => void }[] = [];

  private readonly sleeveMat: THREE.MeshStandardMaterial;
  private readonly skinBodyMat: THREE.MeshStandardMaterial;
  private readonly skinAccentMat: THREE.MeshStandardMaterial;
  private readonly neonGlowMat: THREE.MeshStandardMaterial;
  private readonly whiteChassisMat: THREE.MeshStandardMaterial;
  private readonly attachGroup = new THREE.Group();
  private readonly attachForegrip: THREE.Group;
  private readonly attachHolo: THREE.Group;
  private readonly attachScope2x: THREE.Group;
  private readonly attachTacStock: THREE.Mesh;
  private meleeSwingTimer = 0;

  private activeWeapon: WeaponId = 'ar';
  private adsFactor = 0;
  private swayX = 0;
  private swayY = 0;
  private bobPhase = 0;
  private sprintBlend = 0;
  private slideTravel = 0;
  private dualLeftKick = 0;
  private dualRightKick = 0;
  private dualToggle = false;
  private prevMuzzleFlash = 0;
  private rotorAngle = 0;
  private rotorSpeed = 0;
  private landDip = 0;
  private wasGrounded = true;

  constructor(mats: PBRMaterialLibrary) {
    const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
      this.disposables.push(g);
      return g;
    };
    const trackMat = <T extends THREE.Material>(m: T): T => {
      this.disposables.push(m);
      return m;
    };

    this.sleeveMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x4b573d,
        roughness: 0.72,
        metalness: 0.12,
      })
    );
    this.skinBodyMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xd8e2ee,
        roughness: 0.3,
        metalness: 0.65,
      })
    );
    this.skinAccentMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x1f2733,
        roughness: 0.45,
        metalness: 0.52,
      })
    );
    this.neonGlowMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x2b8cff,
        emissive: 0x2b8cff,
        emissiveIntensity: 1.45,
        roughness: 0.18,
        metalness: 0.25,
      })
    );
    this.whiteChassisMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xe6edf5,
        roughness: 0.28,
        metalness: 0.35,
      })
    );

    const reticleRed = trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xff4d24,
        transparent: true,
        opacity: 0.96,
        depthTest: false,
        depthWrite: false,
      })
    );
    const reticleCyan = trackMat(
      new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.96,
        depthTest: false,
        depthWrite: false,
      })
    );
    const reticleGreen = trackMat(
      new THREE.MeshBasicMaterial({
        color: 0x4ade80,
        transparent: true,
        opacity: 0.96,
        depthTest: false,
        depthWrite: false,
      })
    );
    const glowGreenDot = trackMat(
      new THREE.MeshBasicMaterial({ color: 0x4ade80 })
    );

    this.flashMat = trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xffb854,
        transparent: true,
        opacity: 0.9,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      })
    );
    this.flashCoreMat = trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xfff5dc,
        transparent: true,
        opacity: 0.96,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      })
    );

    // Tactical Side-Mounted Round Counter Micro-HUD
    this.ammoCanvas = document.createElement('canvas');
    this.ammoCanvas.width = 128;
    this.ammoCanvas.height = 64;
    this.ammoCtx = this.ammoCanvas.getContext('2d')!;
    this.ammoTex = new THREE.CanvasTexture(this.ammoCanvas);
    this.ammoTex.colorSpace = THREE.SRGBColorSpace;
    this.disposables.push(this.ammoTex);
    this.drawAmmoDisplay(32, 32);
    const lcdMat = trackMat(new THREE.MeshBasicMaterial({ map: this.ammoTex }));

    const makeGrip = (h: number, angle = -0.32): THREE.Mesh => {
      const p = new THREE.Shape();
      p.moveTo(0, 0);
      p.lineTo(0.036, 0);
      p.lineTo(0.056, -h);
      p.lineTo(0.025, -h - 0.008);
      p.lineTo(0.01, -h * 0.42);
      p.closePath();
      const geo = trackGeo(
        new THREE.ExtrudeGeometry(p, {
          depth: 0.024,
          bevelEnabled: true,
          bevelThickness: 0.0025,
          bevelSize: 0.0025,
          bevelSegments: 2,
        })
      );
      geo.rotateY(-Math.PI / 2);
      geo.translate(0.012, 0, 0);
      const m = new THREE.Mesh(geo, mats.gripKnurl);
      m.rotation.x = angle * 0.1;
      return m;
    };

    const makeVertForegrip = (y: number, z: number): THREE.Group => {
      const fg = new THREE.Group();
      fg.position.set(0, y, z);
      const collar = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.026, 0.012, 0.036)),
        mats.darkAnodized
      );
      fg.add(collar);
      const stub = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(0.012, 0.014, 0.068, 10)),
        mats.gripKnurl
      );
      stub.position.y = -0.038;
      fg.add(stub);
      return fg;
    };

    const makeTriggerGuard = (y: number, z: number): THREE.Group => {
      const tg = new THREE.Group();
      tg.position.set(0, y, z);
      const guard = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.011, 0.005, 0.04)),
        mats.parkerizedSteel
      );
      guard.position.set(0, -0.022, 0);
      tg.add(guard);
      const frontPost = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.011, 0.024, 0.006)),
        mats.parkerizedSteel
      );
      frontPost.position.set(0, -0.011, -0.019);
      tg.add(frontPost);
      const trigger = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.0045, 0.017, 0.0055)),
        mats.stainlessSteel
      );
      trigger.position.set(0, -0.009, 0.003);
      trigger.rotation.x = 0.25;
      tg.add(trigger);
      return tg;
    };

    const makeHoloSight = (
      yBase: number,
      zPos: number,
      reticleMat: THREE.Material,
      accentMat: THREE.Material
    ) => {
      const optic = new THREE.Group();
      optic.position.set(0, yBase, zPos);

      const base = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.033, 0.01, 0.064)),
        mats.darkAnodized
      );
      base.position.y = 0.005;
      optic.add(base);

      const hs = new THREE.Shape();
      hs.moveTo(-0.022, 0.009);
      hs.lineTo(-0.022, 0.046);
      hs.lineTo(-0.012, 0.056);
      hs.lineTo(0.012, 0.056);
      hs.lineTo(0.022, 0.046);
      hs.lineTo(0.022, 0.009);
      hs.lineTo(0.0155, 0.009);
      hs.lineTo(0.0155, 0.042);
      hs.lineTo(0.0105, 0.048);
      hs.lineTo(-0.0105, 0.048);
      hs.lineTo(-0.0155, 0.042);
      hs.lineTo(-0.0155, 0.009);
      hs.closePath();
      const hg = trackGeo(
        new THREE.ExtrudeGeometry(hs, {
          depth: 0.05,
          bevelEnabled: true,
          bevelThickness: 0.0014,
          bevelSize: 0.0014,
          bevelSegments: 2,
        })
      );
      hg.translate(0, 0, -0.025);
      optic.add(new THREE.Mesh(hg, accentMat));

      const lens = new THREE.Mesh(
        trackGeo(new THREE.PlaneGeometry(0.03, 0.034)),
        mats.opticLens
      );
      lens.position.set(0, 0.033, -0.014);
      lens.renderOrder = 10;
      optic.add(lens);

      const ring = new THREE.Mesh(
        trackGeo(new THREE.RingGeometry(0.0052, 0.0063, 20)),
        reticleMat
      );
      ring.position.set(0, 0.0335, -0.002);
      ring.renderOrder = 11;
      optic.add(ring);

      const dot = new THREE.Mesh(
        trackGeo(new THREE.CircleGeometry(0.0012, 10)),
        reticleMat
      );
      dot.position.set(0, 0.0335, -0.002);
      dot.renderOrder = 11;
      optic.add(dot);

      return { optic, centerY: yBase + 0.0335 };
    };

    const makeHollowMountRing = (
      outerR: number,
      innerR: number,
      yCenter: number,
      zPos: number,
      riserHeight: number,
      ringMat: THREE.Material
    ) => {
      const mount = new THREE.Group();
      mount.position.set(0, yCenter, zPos);

      const collarPts = [
        new THREE.Vector2(innerR, 0),
        new THREE.Vector2(outerR, 0),
        new THREE.Vector2(outerR, 0.018),
        new THREE.Vector2(innerR, 0.018),
        new THREE.Vector2(innerR, 0),
      ];
      const collarGeo = trackGeo(new THREE.LatheGeometry(collarPts, 20));
      collarGeo.rotateX(-Math.PI / 2);
      collarGeo.translate(0, 0, 0.009);
      mount.add(new THREE.Mesh(collarGeo, ringMat));

      const riser = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.022, riserHeight, 0.02)),
        mats.darkAnodized
      );
      riser.position.set(0, -innerR - riserHeight * 0.5, 0);
      mount.add(riser);
      return mount;
    };

    const makeRails = (count: number, y: number, zStart: number, step: number) => {
      const geo = trackGeo(new THREE.BoxGeometry(0.021, 0.0055, 0.0095));
      const inst = new THREE.InstancedMesh(geo, mats.darkAnodized, count);
      const d = new THREE.Object3D();
      for (let i = 0; i < count; i++) {
        d.position.set(0, y, zStart - i * step);
        d.updateMatrix();
        inst.setMatrixAt(i, d.matrix);
      }
      inst.instanceMatrix.needsUpdate = true;
      inst.computeBoundingSphere();
      return inst;
    };

    // =========================================================
    // 1. M4A1 / SCAR-L TACTICAL CARBINE (AR)
    // =========================================================
    const buildAR = (): WeaponRig => {
      const g = new THREE.Group();

      // Forged Upper & Lower Receiver
      const upperShape = new THREE.Shape();
      upperShape.moveTo(-0.08, 0.004);
      upperShape.lineTo(0.14, 0.004);
      upperShape.lineTo(0.14, 0.044);
      upperShape.lineTo(-0.075, 0.044);
      upperShape.closePath();
      g.add(new THREE.Mesh(trackGeo(buildSideProfileGeo(upperShape, 0.038)), mats.parkerizedSteel));

      const lowerShape = new THREE.Shape();
      lowerShape.moveTo(-0.08, -0.026);
      lowerShape.lineTo(0.03, -0.026);
      lowerShape.lineTo(0.04, -0.042);
      lowerShape.lineTo(0.12, -0.042);
      lowerShape.lineTo(0.135, 0.004);
      lowerShape.lineTo(-0.08, 0.004);
      lowerShape.closePath();
      g.add(new THREE.Mesh(trackGeo(buildSideProfileGeo(lowerShape, 0.036)), mats.polymerBlack));

      // Buffer tube + Collapsible FDE Crane Stock
      const bufferTube = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(0.014, 0.014, 0.16, 14)),
        mats.parkerizedSteel
      );
      bufferTube.rotation.x = Math.PI / 2;
      bufferTube.position.set(0, 0.022, 0.155);
      g.add(bufferTube);

      const stockShape = new THREE.Shape();
      stockShape.moveTo(-0.25, -0.052);
      stockShape.lineTo(-0.25, 0.032);
      stockShape.lineTo(-0.1, 0.034);
      stockShape.lineTo(-0.12, -0.008);
      stockShape.lineTo(-0.21, -0.056);
      stockShape.closePath();
      g.add(new THREE.Mesh(trackGeo(buildSideProfileGeo(stockShape, 0.038)), mats.fdeTan));

      const buttpad = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.04, 0.088, 0.016)),
        mats.gripKnurl
      );
      buttpad.position.set(0, -0.01, 0.255);
      g.add(buttpad);

      // Quad-Rail Free-Float Handguard + Rail Covers + Vertical Foregrip + PEQ Laser Box
      const handguard = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.044, 0.044, 0.25)),
        mats.fdeTan
      );
      handguard.position.set(0, 0.02, -0.265);
      g.add(handguard);

      for (const sx of [-0.024, 0.024]) {
        const railPlate = new THREE.Mesh(
          trackGeo(new THREE.BoxGeometry(0.004, 0.018, 0.21)),
          mats.polymerBlack
        );
        railPlate.position.set(sx, 0.02, -0.265);
        g.add(railPlate);
      }

      const peq = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.032, 0.018, 0.068)),
        mats.fdeTan
      );
      peq.position.set(0.02, 0.034, -0.33);
      g.add(peq);
      const peqLed = new THREE.Mesh(
        trackGeo(new THREE.CircleGeometry(0.0035, 8)),
        glowGreenDot
      );
      peqLed.position.set(0.02, 0.034, -0.365);
      peqLed.rotation.y = Math.PI;
      g.add(peqLed);

      g.add(makeVertForegrip(-0.005, -0.29));

      // Gas Block + Heavy Fluted Barrel + 3-Prong Flash Hider
      const gasBlock = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.024, 0.032, 0.036)),
        mats.darkAnodized
      );
      gasBlock.position.set(0, 0.024, -0.42);
      g.add(gasBlock);

      const barrelPts = [
        new THREE.Vector2(0, 0),
        new THREE.Vector2(0.01, 0),
        new THREE.Vector2(0.01, 0.14),
        new THREE.Vector2(0.0085, 0.16),
        new THREE.Vector2(0.0125, 0.175),
        new THREE.Vector2(0.0125, 0.22),
        new THREE.Vector2(0.006, 0.225),
      ];
      const bGeo = trackGeo(new THREE.LatheGeometry(barrelPts, 16));
      bGeo.rotateX(-Math.PI / 2);
      const barrel = new THREE.Mesh(bGeo, mats.parkerizedSteel);
      barrel.position.set(0, 0.022, -0.39);
      g.add(barrel);

      // Bolt Carrier Group (ejection port side) + Charging Handle
      const bolt = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.008, 0.015, 0.062)),
        mats.stainlessSteel
      );
      bolt.position.set(0.02, 0.026, -0.03);
      g.add(bolt);

      // T-Charging Handle, Brass Deflector & Fire Selector
      const chHandle = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.034, 0.008, 0.014)),
        mats.darkAnodized
      );
      chHandle.position.set(0, 0.04, 0.135);
      g.add(chHandle);

      const deflector = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.012, 0.016, 0.018)),
        mats.parkerizedSteel
      );
      deflector.position.set(0.022, 0.026, 0.02);
      g.add(deflector);

      const selector = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.006, 0.007, 0.022)),
        mats.rustOrangeArmor
      );
      selector.position.set(-0.021, -0.006, 0.055);
      selector.rotation.x = 0.45;
      g.add(selector);

      // Flip-up Backup Iron Front Post + 3-Prong Flash Hider Tines
      const frontFlip = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.012, 0.014, 0.018)),
        mats.darkAnodized
      );
      frontFlip.position.set(0, 0.048, -0.37);
      g.add(frontFlip);

      for (let ti = 0; ti < 3; ti++) {
        const ang = (ti * Math.PI * 2) / 3;
        const tine = new THREE.Mesh(
          trackGeo(new THREE.BoxGeometry(0.004, 0.004, 0.032)),
          mats.darkAnodized
        );
        tine.position.set(Math.cos(ang) * 0.009, 0.022 + Math.sin(ang) * 0.009, -0.618);
        g.add(tine);
      }

      const lcd = new THREE.Mesh(
        trackGeo(new THREE.PlaneGeometry(0.022, 0.011)),
        lcdMat
      );
      lcd.position.set(-0.021, 0.026, 0.02);
      lcd.rotation.y = -Math.PI / 2;
      g.add(lcd);

      g.add(makeRails(20, 0.047, 0.06, 0.021));
      const { optic, centerY } = makeHoloSight(
        0.05,
        -0.02,
        reticleRed,
        mats.darkAnodized
      );
      g.add(optic);

      const grip = makeGrip(0.095);
      grip.position.set(0, -0.022, 0.045);
      g.add(grip);
      g.add(makeTriggerGuard(-0.024, 0.0));

      // Curved 30-Round Polymer Magazine + Floorplate Bumper
      const magShape = new THREE.Shape();
      magShape.moveTo(-0.026, 0);
      magShape.lineTo(0.026, 0);
      magShape.lineTo(0.042, -0.135);
      magShape.lineTo(-0.01, -0.145);
      magShape.closePath();
      const mag = new THREE.Mesh(
        trackGeo(buildSideProfileGeo(magShape, 0.022, 0.0014)),
        mats.fdeTan
      );
      mag.position.set(0, -0.038, -0.085);
      const magPad = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.026, 0.014, 0.056)),
        mats.polymerBlack
      );
      magPad.position.set(0, -0.142, -0.016);
      mag.add(magPad);
      g.add(mag);

      // Futuristic Blue Neon Energy Strips + White Upper Shroud (PHANTOM AR)
      for (const sx of [-0.022, 0.022]) {
        const neonRail = new THREE.Mesh(
          trackGeo(new THREE.BoxGeometry(0.004, 0.008, 0.34)),
          this.neonGlowMat
        );
        neonRail.position.set(sx, 0.032, -0.14);
        g.add(neonRail);
      }
      const upperShroud = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.041, 0.018, 0.28)),
        this.whiteChassisMat
      );
      upperShroud.position.set(0, 0.038, -0.08);
      g.add(upperShroud);

      return {
        group: g,
        movingPart: bolt,
        movingPartBaseZ: -0.03,
        magazine: mag,
        magBaseY: -0.038,
        hipPos: new THREE.Vector3(0.195, -0.175, -0.4),
        adsPos: new THREE.Vector3(0, -centerY, -0.37),
        muzzlePos: new THREE.Vector3(0, 0.022, -0.62),
        reloadStyle: 'mag',
      };
    };

    // =========================================================
    // 2. MPX / UMP TACTICAL SUBMACHINE GUN (SMG)
    // =========================================================
    const buildSMG = (): WeaponRig => {
      const g = new THREE.Group();

      const recShape = new THREE.Shape();
      recShape.moveTo(-0.08, -0.022);
      recShape.lineTo(0.14, -0.022);
      recShape.lineTo(0.16, 0.038);
      recShape.lineTo(-0.08, 0.038);
      recShape.closePath();
      g.add(new THREE.Mesh(trackGeo(buildSideProfileGeo(recShape, 0.038)), mats.polymerBlack));

      // Folding Skeleton Brace Stock
      const topBar = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.016, 0.014, 0.14)),
        mats.parkerizedSteel
      );
      topBar.position.set(0, 0.024, 0.15);
      g.add(topBar);
      const lowBar = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.014, 0.012, 0.145)),
        mats.parkerizedSteel
      );
      lowBar.position.set(0, -0.012, 0.15);
      lowBar.rotation.x = 0.14;
      g.add(lowBar);
      const bracePad = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.03, 0.072, 0.018)),
        mats.gripKnurl
      );
      bracePad.position.set(0, 0.002, 0.22);
      g.add(bracePad);

      // Vented M-LOK Handguard + Angled Handstop
      const shroud = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.04, 0.042, 0.15)),
        mats.brushedGunmetal
      );
      shroud.position.set(0, 0.012, -0.225);
      g.add(shroud);

      // Angled Handstop + Left-Side Cocking Lever
      const handstop = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.022, 0.022, 0.034)),
        mats.polymerBlack
      );
      handstop.position.set(0, -0.014, -0.24);
      handstop.rotation.x = 0.35;
      g.add(handstop);

      const cockingKnob = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.022, 0.01, 0.014)),
        mats.stainlessSteel
      );
      cockingKnob.position.set(-0.026, 0.026, -0.21);
      g.add(cockingKnob);

      // Threaded Suppressor with Locking Collar & Rib Rings
      const suppPts = [
        new THREE.Vector2(0, 0),
        new THREE.Vector2(0.0175, 0),
        new THREE.Vector2(0.0175, 0.04),
        new THREE.Vector2(0.0155, 0.046),
        new THREE.Vector2(0.0175, 0.052),
        new THREE.Vector2(0.0175, 0.18),
        new THREE.Vector2(0.014, 0.186),
        new THREE.Vector2(0.006, 0.186),
      ];
      const suppGeo = trackGeo(new THREE.LatheGeometry(suppPts, 16));
      suppGeo.rotateX(-Math.PI / 2);
      const supp = new THREE.Mesh(suppGeo, mats.parkerizedSteel);
      supp.position.set(0, 0.012, -0.295);
      g.add(supp);

      for (const rz of [-0.36, -0.41, -0.45]) {
        const rib = new THREE.Mesh(
          trackGeo(new THREE.TorusGeometry(0.018, 0.0018, 6, 16)),
          mats.darkAnodized
        );
        rib.position.set(0, 0.012, rz);
        g.add(rib);
      }

      const bolt = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.01, 0.014, 0.042)),
        mats.stainlessSteel
      );
      bolt.position.set(0.02, 0.02, -0.05);
      g.add(bolt);

      const grip = makeGrip(0.088);
      grip.position.set(0, -0.022, 0.032);
      g.add(grip);
      g.add(makeTriggerGuard(-0.024, -0.008));

      // Long Stick 9mm Magazine + Baseplate Bumper
      const stickMag = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.02, 0.16, 0.032)),
        mats.polymerBlack
      );
      stickMag.position.set(0, -0.095, -0.085);
      stickMag.rotation.x = -0.14;
      const stickPad = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.024, 0.016, 0.036)),
        mats.darkAnodized
      );
      stickPad.position.set(0, -0.082, 0);
      stickMag.add(stickPad);
      g.add(stickMag);

      g.add(makeRails(14, 0.041, 0.04, 0.02));
      const { optic, centerY } = makeHoloSight(
        0.044,
        -0.02,
        reticleGreen,
        mats.parkerizedSteel
      );
      g.add(optic);

      // Violet/Purple Neon Strips (SHADOW SMG)
      for (const sx of [-0.021, 0.021]) {
        const smgNeon = new THREE.Mesh(
          trackGeo(new THREE.BoxGeometry(0.004, 0.008, 0.24)),
          this.neonGlowMat
        );
        smgNeon.position.set(sx, 0.024, -0.08);
        g.add(smgNeon);
      }

      return {
        group: g,
        movingPart: bolt,
        movingPartBaseZ: -0.05,
        magazine: stickMag,
        magBaseY: -0.095,
        hipPos: new THREE.Vector3(0.18, -0.165, -0.37),
        adsPos: new THREE.Vector3(0, -centerY, -0.35),
        muzzlePos: new THREE.Vector3(0, 0.012, -0.49),
        reloadStyle: 'mag',
      };
    };

    // =========================================================
    // 3. M1014 / 590 TACTICAL COMBAT SHOTGUN
    // =========================================================
    const buildShotgun = (): WeaponRig => {
      const g = new THREE.Group();

      const recShape = new THREE.Shape();
      recShape.moveTo(-0.26, -0.044);
      recShape.lineTo(-0.26, 0.024);
      recShape.lineTo(-0.1, 0.04);
      recShape.lineTo(0.14, 0.04);
      recShape.lineTo(0.16, -0.022);
      recShape.lineTo(-0.1, -0.022);
      recShape.lineTo(-0.19, -0.048);
      recShape.closePath();
      g.add(new THREE.Mesh(trackGeo(buildSideProfileGeo(recShape, 0.046)), mats.parkerizedSteel));

      const butt = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.04, 0.078, 0.018)),
        mats.gripKnurl
      );
      butt.position.set(0, -0.01, 0.265);
      g.add(butt);

      const topRail = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.026, 0.008, 0.22)),
        mats.darkAnodized
      );
      topRail.position.set(0, 0.043, -0.02);
      g.add(topRail);

      // Side 4-Shell Saddle
      const shellMat = trackMat(
        new THREE.MeshStandardMaterial({
          color: 0xa4241a,
          roughness: 0.45,
          metalness: 0.15,
        })
      );
      const brassMat = trackMat(
        new THREE.MeshStandardMaterial({
          color: 0xc29838,
          roughness: 0.3,
          metalness: 0.85,
        })
      );
      for (let i = 0; i < 4; i++) {
        const sx = -0.028;
        const sz = -0.055 + i * 0.022;
        const sh = new THREE.Mesh(
          trackGeo(new THREE.CylinderGeometry(0.0072, 0.0072, 0.034, 10)),
          shellMat
        );
        sh.position.set(sx, 0.012, sz);
        g.add(sh);
        const cap = new THREE.Mesh(
          trackGeo(new THREE.CylinderGeometry(0.0075, 0.0075, 0.01, 10)),
          brassMat
        );
        cap.position.set(sx, -0.008, sz);
        g.add(cap);
      }

      const barrel = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(0.014, 0.015, 0.48, 16)),
        mats.parkerizedSteel
      );
      barrel.rotation.x = Math.PI / 2;
      barrel.position.set(0, 0.025, -0.38);
      g.add(barrel);

      const choke = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(0.0185, 0.016, 0.055, 8)),
        mats.darkAnodized
      );
      choke.rotation.x = Math.PI / 2;
      choke.position.set(0, 0.025, -0.62);
      g.add(choke);

      // Ventilated Steel Heatshield + Barrel-to-Tube Clamp + Cooling Ports
      const heatShield = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.028, 0.011, 0.34)),
        mats.brushedGunmetal
      );
      heatShield.position.set(0, 0.037, -0.32);
      g.add(heatShield);

      const barrelClamp = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.036, 0.048, 0.026)),
        mats.darkAnodized
      );
      barrelClamp.position.set(0, 0.01, -0.52);
      g.add(barrelClamp);

      for (let hi = 0; hi < 6; hi++) {
        const slot = new THREE.Mesh(
          trackGeo(new THREE.BoxGeometry(0.03, 0.004, 0.014)),
          mats.darkAnodized
        );
        slot.position.set(0, 0.038, -0.2 - hi * 0.045);
        g.add(slot);
      }

      const magTube = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(0.0128, 0.0128, 0.44, 14)),
        mats.darkAnodized
      );
      magTube.rotation.x = Math.PI / 2;
      magTube.position.set(0, -0.004, -0.35);
      g.add(magTube);

      const pumpPts = [
        new THREE.Vector2(0.017, 0),
        new THREE.Vector2(0.024, 0.015),
        new THREE.Vector2(0.021, 0.04),
        new THREE.Vector2(0.025, 0.065),
        new THREE.Vector2(0.021, 0.09),
        new THREE.Vector2(0.025, 0.115),
        new THREE.Vector2(0.021, 0.14),
        new THREE.Vector2(0.017, 0.155),
      ];
      const pumpGeo = trackGeo(new THREE.LatheGeometry(pumpPts, 14));
      pumpGeo.rotateX(-Math.PI / 2);
      const pump = new THREE.Mesh(pumpGeo, mats.polymerBlack);
      pump.position.set(0, -0.004, -0.22);
      g.add(pump);

      // Ghost-Ring Tritium Iron Sights (center y = 0.056)
      const rearRing = new THREE.Mesh(
        trackGeo(new THREE.TorusGeometry(0.01, 0.0022, 8, 18)),
        mats.darkAnodized
      );
      rearRing.position.set(0, 0.056, 0.05);
      g.add(rearRing);

      const frontBase = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.01, 0.009, 0.014)),
        mats.darkAnodized
      );
      frontBase.position.set(0, 0.043, -0.57);
      g.add(frontBase);

      const frontPost = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.0028, 0.011, 0.006)),
        reticleRed
      );
      frontPost.position.set(0, 0.053, -0.57);
      g.add(frontPost);

      const grip = makeGrip(0.092);
      grip.position.set(0, -0.02, 0.075);
      g.add(grip);
      g.add(makeTriggerGuard(-0.024, 0.032));

      // Orange Neon Heat-Coil Strips (THUNDER SHOTGUN)
      for (const sx of [-0.025, 0.025]) {
        const sgNeon = new THREE.Mesh(
          trackGeo(new THREE.BoxGeometry(0.005, 0.009, 0.36)),
          this.neonGlowMat
        );
        sgNeon.position.set(sx, 0.024, -0.18);
        g.add(sgNeon);
      }

      return {
        group: g,
        movingPart: pump,
        movingPartBaseZ: -0.22,
        hipPos: new THREE.Vector3(0.2, -0.185, -0.4),
        adsPos: new THREE.Vector3(0, -0.056, -0.38),
        muzzlePos: new THREE.Vector3(0, 0.025, -0.65),
        reloadStyle: 'pump',
      };
    };

    // =========================================================
    // 4. MSR / AWM PRECISION BOLT-ACTION SNIPER
    // =========================================================
    const buildSniper = (): WeaponRig => {
      const g = new THREE.Group();

      // FDE Tan Modular Sniper Chassis + Skeleton Precision Stock
      const sniperShape = new THREE.Shape();
      sniperShape.moveTo(-0.21, -0.042);
      sniperShape.lineTo(-0.21, 0.022);
      sniperShape.lineTo(-0.1, 0.038);
      sniperShape.lineTo(0.27, 0.038);
      sniperShape.lineTo(0.35, 0.014);
      sniperShape.lineTo(0.33, -0.018);
      sniperShape.lineTo(-0.08, -0.024);
      sniperShape.lineTo(-0.16, -0.046);
      sniperShape.closePath();
      g.add(new THREE.Mesh(trackGeo(buildSideProfileGeo(sniperShape, 0.044)), mats.fdeTan));

      const cheekRiser = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.034, 0.018, 0.11)),
        mats.polymerBlack
      );
      cheekRiser.position.set(0, 0.032, 0.155);
      g.add(cheekRiser);

      const upperRail = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.028, 0.012, 0.44)),
        mats.darkAnodized
      );
      upperRail.position.set(0, 0.04, -0.09);
      g.add(upperRail);

      // Free-Floating Heavy Fluted Match Barrel + Multi-Baffle Tank Brake
      const barrel = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(0.0115, 0.016, 0.64, 16)),
        mats.parkerizedSteel
      );
      barrel.rotation.x = Math.PI / 2;
      barrel.position.set(0, 0.022, -0.61);
      g.add(barrel);

      const brake = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.044, 0.032, 0.088)),
        mats.darkAnodized
      );
      brake.position.set(0, 0.022, -0.94);
      g.add(brake);

      for (const bz of [-0.915, -0.94, -0.965]) {
        const port = new THREE.Mesh(
          trackGeo(new THREE.BoxGeometry(0.046, 0.016, 0.009)),
          mats.stainlessSteel
        );
        port.position.set(0, 0.022, bz);
        g.add(port);
      }

      // Folded Precision Bipod Legs + Rubber Feet
      for (const bx of [-0.028, 0.028]) {
        const leg = new THREE.Mesh(
          trackGeo(new THREE.CylinderGeometry(0.006, 0.008, 0.22, 8)),
          mats.parkerizedSteel
        );
        leg.rotation.x = Math.PI / 2;
        leg.position.set(bx, -0.022, -0.39);
        g.add(leg);
        const foot = new THREE.Mesh(
          trackGeo(new THREE.CylinderGeometry(0.011, 0.011, 0.024, 8)),
          mats.gripKnurl
        );
        foot.rotation.x = Math.PI / 2;
        foot.position.set(bx, -0.022, -0.5);
        g.add(foot);
      }

      // TRUE HOLLOW Telephoto Sniper Scope (100% clear open bore!)
      const scopeGeo = trackGeo(
        buildHollowScopeGeo(0.023, 0.027, 0.018, 0.021, 0.027, 0.032, 0.27, 24)
      );
      const scope = new THREE.Mesh(scopeGeo, mats.polymerBlack);
      scope.position.set(0, 0.074, 0.03);
      g.add(scope);

      g.add(
        makeHollowMountRing(0.025, 0.021, 0.074, -0.055, 0.015, mats.darkAnodized)
      );
      g.add(
        makeHollowMountRing(0.025, 0.021, 0.074, -0.125, 0.015, mats.darkAnodized)
      );

      const topTurret = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(0.009, 0.009, 0.012, 12)),
        mats.fdeTan
      );
      topTurret.position.set(0, 0.1, -0.09);
      g.add(topTurret);

      const windTurret = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(0.008, 0.008, 0.012, 10)),
        mats.fdeTan
      );
      windTurret.rotation.z = Math.PI / 2;
      windTurret.position.set(0.025, 0.074, -0.09);
      g.add(windTurret);

      const ocularLens = new THREE.Mesh(
        trackGeo(new THREE.CircleGeometry(0.022, 20)),
        mats.opticLens
      );
      ocularLens.position.set(0, 0.074, 0.022);
      ocularLens.renderOrder = 10;
      g.add(ocularLens);

      const objLens = new THREE.Mesh(
        trackGeo(new THREE.CircleGeometry(0.026, 20)),
        mats.opticLens
      );
      objLens.position.set(0, 0.074, -0.232);
      objLens.renderOrder = 10;
      g.add(objLens);

      for (const [w, h] of [
        [0.038, 0.0008],
        [0.0008, 0.038],
      ]) {
        const wire = new THREE.Mesh(
          trackGeo(new THREE.PlaneGeometry(w, h)),
          reticleRed
        );
        wire.position.set(0, 0.074, -0.01);
        wire.renderOrder = 11;
        g.add(wire);
      }

      const boltHandle = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(0.005, 0.008, 0.04, 10)),
        mats.stainlessSteel
      );
      boltHandle.rotation.z = Math.PI / 2;
      boltHandle.position.set(0.032, 0.024, 0.02);
      const boltKnob = new THREE.Mesh(
        trackGeo(new THREE.SphereGeometry(0.009, 10, 8)),
        mats.darkAnodized
      );
      boltKnob.position.set(0, -0.022, 0);
      boltHandle.add(boltKnob);
      g.add(boltHandle);

      const mag = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.026, 0.082, 0.082)),
        mats.darkAnodized
      );
      mag.position.set(0, -0.064, -0.08);
      g.add(mag);

      const grip = makeGrip(0.095);
      grip.position.set(0, -0.025, 0.08);
      g.add(grip);
      g.add(makeTriggerGuard(-0.028, 0.032));

      // White/Silver Shroud + Purple Neon Core (VIPER SNIPER)
      const snpShroud = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.046, 0.022, 0.34)),
        this.whiteChassisMat
      );
      snpShroud.position.set(0, 0.026, -0.12);
      g.add(snpShroud);
      for (const sx of [-0.025, 0.025]) {
        const snpNeon = new THREE.Mesh(
          trackGeo(new THREE.BoxGeometry(0.004, 0.008, 0.42)),
          this.neonGlowMat
        );
        snpNeon.position.set(sx, 0.02, -0.16);
        g.add(snpNeon);
      }

      return {
        group: g,
        movingPart: boltHandle,
        movingPartBaseZ: 0.02,
        magazine: mag,
        magBaseY: -0.064,
        hipPos: new THREE.Vector3(0.21, -0.185, -0.45),
        adsPos: new THREE.Vector3(0, -0.074, -0.3),
        muzzlePos: new THREE.Vector3(0, 0.022, -0.98),
        reloadStyle: 'sniper',
      };
    };

    // =========================================================
    // 5. M41-H HYDRA SHOULDER ROCKET LAUNCHER
    // =========================================================
    const buildRocket = (): WeaponRig => {
      const g = new THREE.Group();

      const tubePts = [
        new THREE.Vector2(0.042, 0),
        new THREE.Vector2(0.038, 0.04),
        new THREE.Vector2(0.038, 0.72),
        new THREE.Vector2(0.047, 0.76),
        new THREE.Vector2(0.047, 0.8),
        new THREE.Vector2(0.036, 0.8),
        new THREE.Vector2(0.036, 0.72),
      ];
      const tubeGeo = trackGeo(new THREE.LatheGeometry(tubePts, 20));
      tubeGeo.rotateX(-Math.PI / 2);

      for (const tx of [-0.042, 0.042]) {
        const tube = new THREE.Mesh(tubeGeo, mats.oliveArmor);
        tube.position.set(tx, 0.03, 0.26);
        g.add(tube);

        // Loaded Rocket Warhead Tip inside Tube + Rear Blast Collar
        const warhead = new THREE.Mesh(
          trackGeo(new THREE.ConeGeometry(0.024, 0.09, 12)),
          mats.rustOrangeArmor
        );
        warhead.rotation.x = -Math.PI / 2;
        warhead.position.set(tx, 0.03, -0.46);
        g.add(warhead);

        const exhaustRing = new THREE.Mesh(
          trackGeo(new THREE.TorusGeometry(0.04, 0.006, 8, 16)),
          mats.darkAnodized
        );
        exhaustRing.position.set(tx, 0.03, 0.25);
        g.add(exhaustRing);
      }

      // Top Carry Handle Rail
      const carryRail = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.032, 0.018, 0.26)),
        mats.darkAnodized
      );
      carryRail.position.set(0, 0.095, -0.02);
      g.add(carryRail);

      const shroud = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.175, 0.095, 0.22)),
        mats.hazardStripe
      );
      shroud.position.set(0, 0.03, -0.18);
      g.add(shroud);

      const bridge = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.168, 0.088, 0.32)),
        mats.darkAnodized
      );
      bridge.position.set(0, 0.03, 0.04);
      g.add(bridge);

      const podGeo = trackGeo(
        buildHollowScopeGeo(0.022, 0.028, 0.021, 0.026, 0.023, 0.029, 0.15, 20)
      );
      const pod = new THREE.Mesh(podGeo, mats.brushedGunmetal);
      pod.position.set(-0.105, 0.098, -0.06);
      g.add(pod);

      const podMount = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.042, 0.022, 0.06)),
        mats.darkAnodized
      );
      podMount.position.set(-0.082, 0.074, -0.13);
      podMount.rotation.z = -0.58;
      g.add(podMount);

      const podLens = new THREE.Mesh(
        trackGeo(new THREE.CircleGeometry(0.021, 18)),
        mats.opticLens
      );
      podLens.position.set(-0.105, 0.098, -0.065);
      podLens.renderOrder = 10;
      g.add(podLens);

      const podReticle = new THREE.Mesh(
        trackGeo(new THREE.RingGeometry(0.0085, 0.0105, 4)),
        reticleGreen
      );
      podReticle.position.set(-0.105, 0.098, -0.072);
      podReticle.renderOrder = 11;
      g.add(podReticle);

      const grip = makeGrip(0.09);
      grip.position.set(0, -0.02, -0.06);
      g.add(grip);

      return {
        group: g,
        movingPart: shroud,
        movingPartBaseZ: -0.18,
        hipPos: new THREE.Vector3(0.24, -0.16, -0.36),
        adsPos: new THREE.Vector3(0.105, -0.098, -0.35),
        muzzlePos: new THREE.Vector3(0, 0.03, -0.56),
        reloadStyle: 'rocket',
        shoulderMount: true,
      };
    };

    // =========================================================
    // 5. TWIN VIPERS — DUAL WIELD ACID-GREEN PISTOLS (PISTOL)
    // =========================================================
    const buildSingleViper = (): THREE.Group => {
      const vg = new THREE.Group();
      const frameShape = new THREE.Shape();
      frameShape.moveTo(-0.045, -0.018);
      frameShape.lineTo(0.135, -0.018);
      frameShape.lineTo(0.14, 0.008);
      frameShape.lineTo(-0.04, 0.008);
      frameShape.closePath();
      vg.add(new THREE.Mesh(trackGeo(buildSideProfileGeo(frameShape, 0.027)), mats.polymerBlack));

      const slideShape = new THREE.Shape();
      slideShape.moveTo(-0.014, 0);
      slideShape.lineTo(0.014, 0);
      slideShape.lineTo(0.014, 0.022);
      slideShape.lineTo(0.0095, 0.028);
      slideShape.lineTo(-0.0095, 0.028);
      slideShape.lineTo(-0.014, 0.022);
      slideShape.closePath();
      const slideGeo = trackGeo(
        new THREE.ExtrudeGeometry(slideShape, {
          depth: 0.195,
          bevelEnabled: true,
          bevelThickness: 0.0014,
          bevelSize: 0.0014,
          bevelSegments: 2,
        })
      );
      slideGeo.translate(0, 0.006, -0.15);
      vg.add(new THREE.Mesh(slideGeo, mats.brushedGunmetal));

      for (const nx of [-0.0155, 0.0155]) {
        const strip = new THREE.Mesh(
          trackGeo(new THREE.BoxGeometry(0.003, 0.006, 0.14)),
          this.neonGlowMat
        );
        strip.position.set(nx, 0.022, -0.06);
        vg.add(strip);
      }

      const muzzleTip = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.026, 0.024, 0.024)),
        mats.darkAnodized
      );
      muzzleTip.position.set(0, 0.018, -0.164);
      vg.add(muzzleTip);

      const frontDot = new THREE.Mesh(
        trackGeo(new THREE.CircleGeometry(0.002, 8)),
        this.neonGlowMat
      );
      frontDot.position.set(0, 0.0365, -0.136);
      vg.add(frontDot);

      const grip = makeGrip(0.092);
      grip.position.set(0, -0.018, 0.016);
      vg.add(grip);
      vg.add(makeTriggerGuard(-0.02, -0.022));
      return vg;
    };

    const buildPistol = (): WeaponRig => {
      const g = new THREE.Group();

      const rightPistol = buildSingleViper();
      rightPistol.position.set(0.145, -0.01, -0.02);
      rightPistol.rotation.set(0.02, 0.06, -0.05);
      g.add(rightPistol);

      const leftPistol = buildSingleViper();
      leftPistol.position.set(-0.285, -0.01, -0.02);
      leftPistol.rotation.set(0.02, -0.06, 0.05);
      g.add(leftPistol);

      return {
        group: g,
        dualLeftGun: leftPistol,
        dualRightGun: rightPistol,
        dualWield: true,
        hipPos: new THREE.Vector3(0.07, -0.155, -0.44),
        adsPos: new THREE.Vector3(0.07, -0.115, -0.41),
        muzzlePos: new THREE.Vector3(0.145, 0.01, -0.2),
        dualMuzzleLeftPos: new THREE.Vector3(-0.285, 0.01, -0.2),
        reloadStyle: 'pistol',
      };
    };

    // =========================================================
    // 7. AUG / VHS BULLPUP BURST CARBINE (BURST)
    // =========================================================
    const buildBurst = (): WeaponRig => {
      const g = new THREE.Group();

      const burstShape = new THREE.Shape();
      burstShape.moveTo(-0.22, -0.036);
      burstShape.lineTo(-0.22, 0.036);
      burstShape.lineTo(-0.08, 0.042);
      burstShape.lineTo(0.27, 0.038);
      burstShape.lineTo(0.39, 0.018);
      burstShape.lineTo(0.37, -0.012);
      burstShape.lineTo(-0.06, -0.022);
      burstShape.lineTo(-0.15, -0.042);
      burstShape.closePath();
      g.add(new THREE.Mesh(trackGeo(buildSideProfileGeo(burstShape, 0.042)), mats.oliveArmor));

      const handguard = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.044, 0.04, 0.22)),
        mats.polymerBlack
      );
      handguard.position.set(0, 0.008, -0.32);
      g.add(handguard);

      g.add(makeVertForegrip(-0.014, -0.31));

      const barrel = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(0.01, 0.012, 0.23, 14)),
        mats.parkerizedSteel
      );
      barrel.rotation.x = Math.PI / 2;
      barrel.position.set(0, 0.014, -0.52);
      g.add(barrel);

      const burstMuzzle = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(0.014, 0.013, 0.044, 8)),
        mats.darkAnodized
      );
      burstMuzzle.rotation.x = Math.PI / 2;
      burstMuzzle.position.set(0, 0.014, -0.635);
      g.add(burstMuzzle);

      g.add(makeRails(16, 0.042, 0.05, 0.022));

      // TRUE HOLLOW ACOG Prism Optic
      const prismGeo = trackGeo(
        buildHollowScopeGeo(0.018, 0.023, 0.017, 0.021, 0.02, 0.025, 0.125, 20)
      );
      const prism = new THREE.Mesh(prismGeo, mats.darkAnodized);
      prism.position.set(0, 0.066, 0.015);
      g.add(prism);

      g.add(
        makeHollowMountRing(0.024, 0.021, 0.066, -0.045, 0.014, mats.darkAnodized)
      );

      const pRearLens = new THREE.Mesh(
        trackGeo(new THREE.CircleGeometry(0.0175, 18)),
        mats.opticLens
      );
      pRearLens.position.set(0, 0.066, 0.01);
      pRearLens.renderOrder = 10;
      g.add(pRearLens);

      const pFrontLens = new THREE.Mesh(
        trackGeo(new THREE.CircleGeometry(0.0195, 18)),
        mats.opticLens
      );
      pFrontLens.position.set(0, 0.066, -0.105);
      pFrontLens.renderOrder = 10;
      g.add(pFrontLens);

      const pChevron = new THREE.Mesh(
        trackGeo(new THREE.RingGeometry(0.0045, 0.0056, 3)),
        reticleGreen
      );
      pChevron.position.set(0, 0.066, -0.006);
      pChevron.renderOrder = 11;
      g.add(pChevron);

      const bolt = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.01, 0.015, 0.052)),
        mats.stainlessSteel
      );
      bolt.position.set(0.023, 0.018, -0.04);
      g.add(bolt);

      const grip = makeGrip(0.092);
      grip.position.set(0, -0.02, 0.055);
      g.add(grip);
      g.add(makeTriggerGuard(-0.024, 0.016));

      const mag = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.024, 0.118, 0.052)),
        mats.polymerBlack
      );
      mag.position.set(0, -0.08, 0.145);
      mag.rotation.x = 0.12;
      g.add(mag);

      // Neon Pink Burst Demon Rails
      for (const sx of [-0.023, 0.023]) {
        const bNeon = new THREE.Mesh(
          trackGeo(new THREE.BoxGeometry(0.004, 0.009, 0.3)),
          this.neonGlowMat
        );
        bNeon.position.set(sx, 0.026, -0.09);
        g.add(bNeon);
      }

      return {
        group: g,
        movingPart: bolt,
        movingPartBaseZ: -0.04,
        magazine: mag,
        magBaseY: -0.08,
        hipPos: new THREE.Vector3(0.195, -0.175, -0.4),
        adsPos: new THREE.Vector3(0, -0.066, -0.33),
        muzzlePos: new THREE.Vector3(0, 0.014, -0.64),
        reloadStyle: 'mag',
      };
    };

    // =========================================================
    // 8. PLASMA BLASTER — ENERGY RIFLE (PLASMA)
    // =========================================================
    const buildPlasma = (): WeaponRig => {
      const g = new THREE.Group();

      const bodyShape = new THREE.Shape();
      bodyShape.moveTo(-0.22, -0.038);
      bodyShape.lineTo(-0.22, 0.03);
      bodyShape.lineTo(-0.07, 0.04);
      bodyShape.lineTo(0.28, 0.04);
      bodyShape.lineTo(0.32, 0.005);
      bodyShape.lineTo(0.27, -0.022);
      bodyShape.lineTo(-0.1, -0.022);
      bodyShape.lineTo(-0.17, -0.044);
      bodyShape.closePath();
      g.add(new THREE.Mesh(trackGeo(buildSideProfileGeo(bodyShape, 0.044)), this.whiteChassisMat));

      const coreTube = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(0.015, 0.015, 0.24, 14)),
        this.neonGlowMat
      );
      coreTube.rotation.x = Math.PI / 2;
      coreTube.position.set(0, 0.014, -0.22);
      g.add(coreTube);

      const shroud = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.052, 0.034, 0.3)),
        mats.darkAnodized
      );
      shroud.position.set(0, 0.012, -0.32);
      g.add(shroud);

      const emitterTip = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(0.016, 0.019, 0.08, 12)),
        this.neonGlowMat
      );
      emitterTip.rotation.x = Math.PI / 2;
      emitterTip.position.set(0, 0.014, -0.5);
      g.add(emitterTip);

      g.add(makeRails(16, 0.042, 0.05, 0.022));
      const { optic, centerY } = makeHoloSight(
        0.045,
        -0.02,
        reticleCyan,
        mats.darkAnodized
      );
      g.add(optic);

      const grip = makeGrip(0.095);
      grip.position.set(0, -0.02, 0.07);
      g.add(grip);
      g.add(makeTriggerGuard(-0.024, 0.026));

      const cell = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.026, 0.09, 0.064)),
        this.neonGlowMat
      );
      cell.position.set(0, -0.068, -0.06);
      g.add(cell);

      return {
        group: g,
        movingPart: coreTube,
        movingPartBaseZ: -0.22,
        magazine: cell,
        magBaseY: -0.068,
        hipPos: new THREE.Vector3(0.2, -0.175, -0.42),
        adsPos: new THREE.Vector3(0, -centerY, -0.35),
        muzzlePos: new THREE.Vector3(0, 0.014, -0.55),
        reloadStyle: 'mag',
      };
    };

    // =========================================================
    // 9. TITAN MINIGUN — 6-BARREL SPINNING ROTARY (MINIGUN)
    // =========================================================
    const buildMinigun = (): WeaponRig => {
      const g = new THREE.Group();

      const motor = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(0.062, 0.068, 0.28, 16)),
        mats.darkAnodized
      );
      motor.rotation.x = Math.PI / 2;
      motor.position.set(0, 0.01, 0.02);
      g.add(motor);

      const handleBar = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.09, 0.016, 0.14)),
        this.neonGlowMat
      );
      handleBar.position.set(0, 0.092, -0.02);
      g.add(handleBar);

      for (const sx of [-0.04, 0.04]) {
        const post = new THREE.Mesh(
          trackGeo(new THREE.BoxGeometry(0.012, 0.045, 0.018)),
          mats.polymerBlack
        );
        post.position.set(sx, 0.072, -0.02);
        g.add(post);
      }

      const rotor = new THREE.Group();
      rotor.position.set(0, 0.01, -0.36);
      for (let bi = 0; bi < 6; bi++) {
        const ang = (bi * Math.PI * 2) / 6;
        const barrel = new THREE.Mesh(
          trackGeo(new THREE.CylinderGeometry(0.008, 0.008, 0.52, 8)),
          mats.parkerizedSteel
        );
        barrel.rotation.x = Math.PI / 2;
        barrel.position.set(Math.cos(ang) * 0.028, Math.sin(ang) * 0.028, 0);
        rotor.add(barrel);
      }
      for (const rz of [-0.14, 0.08]) {
        const clamp = new THREE.Mesh(
          trackGeo(new THREE.CylinderGeometry(0.044, 0.044, 0.02, 14)),
          this.neonGlowMat
        );
        clamp.rotation.x = Math.PI / 2;
        clamp.position.z = rz;
        rotor.add(clamp);
      }
      g.add(rotor);

      const drumMag = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(0.065, 0.065, 0.12, 16)),
        mats.polymerBlack
      );
      drumMag.rotation.z = Math.PI / 2;
      drumMag.position.set(0.06, -0.055, -0.06);
      g.add(drumMag);

      const drumBand = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(0.068, 0.068, 0.025, 16)),
        this.neonGlowMat
      );
      drumBand.rotation.z = Math.PI / 2;
      drumBand.position.set(0.06, -0.055, -0.06);
      g.add(drumBand);

      return {
        group: g,
        spinRotor: rotor,
        magazine: drumMag,
        magBaseY: -0.055,
        hipPos: new THREE.Vector3(0.22, -0.22, -0.38),
        adsPos: new THREE.Vector3(0.06, -0.14, -0.34),
        muzzlePos: new THREE.Vector3(0, 0.01, -0.64),
        reloadStyle: 'mag',
      };
    };

    // =========================================================
    // 10. THUNDERBOLT — CHAIN LIGHTNING COIL RIFLE (THUNDERBOLT)
    // =========================================================
    const buildThunderbolt = (): WeaponRig => {
      const g = new THREE.Group();

      const recShape = new THREE.Shape();
      recShape.moveTo(-0.2, -0.036);
      recShape.lineTo(-0.2, 0.032);
      recShape.lineTo(0.24, 0.036);
      recShape.lineTo(0.29, 0.008);
      recShape.lineTo(0.26, -0.02);
      recShape.lineTo(-0.1, -0.024);
      recShape.closePath();
      g.add(new THREE.Mesh(trackGeo(buildSideProfileGeo(recShape, 0.042)), mats.parkerizedSteel));

      const barrelCore = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(0.013, 0.013, 0.36, 12)),
        mats.darkAnodized
      );
      barrelCore.rotation.x = Math.PI / 2;
      barrelCore.position.set(0, 0.012, -0.44);
      g.add(barrelCore);

      for (let ci = 0; ci < 5; ci++) {
        const coil = new THREE.Mesh(
          trackGeo(new THREE.TorusGeometry(0.022, 0.0045, 8, 16)),
          this.neonGlowMat
        );
        coil.position.set(0, 0.012, -0.3 - ci * 0.065);
        g.add(coil);
      }

      for (const sx of [-0.018, 0.018]) {
        const prong = new THREE.Mesh(
          trackGeo(new THREE.BoxGeometry(0.006, 0.012, 0.1)),
          this.neonGlowMat
        );
        prong.position.set(sx, 0.012, -0.63);
        g.add(prong);
      }

      const { optic, centerY } = makeHoloSight(
        0.038,
        -0.02,
        reticleCyan,
        mats.darkAnodized
      );
      g.add(optic);

      const grip = makeGrip(0.095);
      grip.position.set(0, -0.02, 0.06);
      g.add(grip);
      g.add(makeTriggerGuard(-0.024, 0.015));

      const mag = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.024, 0.11, 0.05)),
        mats.polymerBlack
      );
      mag.position.set(0, -0.075, -0.08);
      mag.rotation.x = -0.14;
      g.add(mag);

      return {
        group: g,
        movingPart: barrelCore,
        movingPartBaseZ: -0.44,
        magazine: mag,
        magBaseY: -0.075,
        hipPos: new THREE.Vector3(0.2, -0.175, -0.42),
        adsPos: new THREE.Vector3(0, -centerY, -0.35),
        muzzlePos: new THREE.Vector3(0, 0.012, -0.68),
        reloadStyle: 'mag',
      };
    };

    const buildKnife = (): WeaponRig => {
      const g = new THREE.Group();

      // Ergonomic stacked-leather / rubberized tactical handle
      const pommel = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(0.015, 0.013, 0.014, 10)),
        mats.darkAnodized
      );
      pommel.rotation.x = Math.PI / 2;
      pommel.position.set(0, 0, 0.068);
      g.add(pommel);

      const handle = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(0.0135, 0.0145, 0.115, 10)),
        mats.gripKnurl
      );
      handle.rotation.x = Math.PI / 2;
      handle.position.set(0, 0, 0.005);
      g.add(handle);

      const guard = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.014, 0.048, 0.012)),
        this.skinAccentMat
      );
      guard.position.set(0, 0.004, -0.056);
      g.add(guard);

      // Clip-point Bowie tactical blade
      const bladeShape = new THREE.Shape();
      bladeShape.moveTo(0, -0.012);
      bladeShape.lineTo(0.165, -0.012);
      bladeShape.lineTo(0.195, 0.002);
      bladeShape.lineTo(0.155, 0.016);
      bladeShape.lineTo(0, 0.016);
      bladeShape.closePath();
      const blade = new THREE.Mesh(
        trackGeo(buildSideProfileGeo(bladeShape, 0.0045, 0.0012)),
        mats.stainlessSteel
      );
      blade.position.set(0, 0.002, -0.062);
      g.add(blade);

      const spine = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.006, 0.006, 0.14)),
        this.neonGlowMat
      );
      spine.position.set(0, 0.014, -0.13);
      g.add(spine);

      g.rotation.set(0.28, 0.25, -0.35);

      return {
        group: g,
        hipPos: new THREE.Vector3(0.21, -0.17, -0.32),
        adsPos: new THREE.Vector3(0.14, -0.14, -0.36),
        muzzlePos: new THREE.Vector3(0, 0, -0.22),
        reloadStyle: 'melee',
        isMelee: true,
      };
    };

    this.rigs = {
      ar: buildAR(),
      sniper: buildSniper(),
      shotgun: buildShotgun(),
      plasma: buildPlasma(),
      pistol: buildPistol(),
      minigun: buildMinigun(),
      rocket: buildRocket(),
      thunderbolt: buildThunderbolt(),
      burst: buildBurst(),
      smg: buildSMG(),
      knife: buildKnife(),
    };

    for (const id of Object.keys(this.rigs) as WeaponId[]) {
      const rig = this.rigs[id];
      rig.group.visible = id === 'ar';
      this.weaponPivot.add(rig.group);
    }

    // Modular Skin Shroud + Tactical Attachments overlay mounted cleanly on active firearm
    const shroud = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.044, 0.016, 0.18)),
      this.skinBodyMat
    );
    shroud.position.set(0, 0.036, -0.14);
    this.attachGroup.add(shroud);

    this.attachForegrip = new THREE.Group();
    const fgStem = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.011, 0.013, 0.085, 8)),
      this.skinAccentMat
    );
    fgStem.position.set(0, -0.052, -0.22);
    this.attachForegrip.add(fgStem);
    this.attachGroup.add(this.attachForegrip);

    this.attachHolo = new THREE.Group();
    const holoFrame = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.028, 0.024, 0.045)),
      this.skinAccentMat
    );
    holoFrame.position.set(0, 0.06, -0.02);
    const holoLens = new THREE.Mesh(
      trackGeo(new THREE.CircleGeometry(0.008, 10)),
      reticleRed
    );
    holoLens.position.set(0, 0.062, -0.02);
    this.attachHolo.add(holoFrame, holoLens);
    this.attachGroup.add(this.attachHolo);

    this.attachScope2x = new THREE.Group();
    const s2xTube = new THREE.Mesh(
      trackGeo(buildHollowScopeGeo(0.014, 0.018, 0.013, 0.016, 0.016, 0.02, 0.11, 16)),
      this.skinBodyMat
    );
    s2xTube.position.set(0, 0.064, 0.01);
    this.attachScope2x.add(s2xTube);
    this.attachGroup.add(this.attachScope2x);

    this.attachTacStock = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.026, 0.042, 0.12)),
      this.skinBodyMat
    );
    this.attachTacStock.position.set(0, -0.008, 0.21);
    this.attachGroup.add(this.attachTacStock);

    this.attachForegrip.visible = false;
    this.attachHolo.visible = false;
    this.attachScope2x.visible = false;
    this.attachTacStock.visible = false;
    this.weaponPivot.add(this.attachGroup);

    // Tactical Sleeved Forearms & Gloved Hands
    const buildGlovedHand = (isRight: boolean): THREE.Group => {
      const hand = new THREE.Group();
      const palm = new THREE.Mesh(
        trackGeo(new THREE.SphereGeometry(0.025, 12, 10)),
        mats.polymerBlack
      );
      palm.scale.set(0.85, 1.05, 1.25);
      hand.add(palm);

      const knucklePlate = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(0.019, 0.021, 0.042, 10)),
        mats.carbonWeave
      );
      knucklePlate.rotation.z = Math.PI / 2;
      knucklePlate.position.set(isRight ? 0.012 : -0.012, 0.014, -0.012);
      hand.add(knucklePlate);

      for (let f = 0; f < 4; f++) {
        const finger = new THREE.Mesh(
          trackGeo(new THREE.CapsuleGeometry(0.0066, 0.026, 4, 8)),
          mats.polymerBlack
        );
        finger.position.set(
          isRight ? -0.015 : 0.015,
          0.015 - f * 0.013,
          -0.025
        );
        finger.rotation.z = isRight ? 1.25 : -1.25;
        finger.rotation.x = 0.25;
        hand.add(finger);
      }
      return hand;
    };

    const rightForearm = new THREE.Mesh(
      trackGeo(buildTaperedLimb(0.044, 0.039, 0.029, 0.26)),
      this.sleeveMat
    );
    rightForearm.position.set(0.068, -0.155, 0.31);
    rightForearm.rotation.set(0.26, 0.22, -0.08);
    this.rightArmGroup.add(rightForearm);

    const rightGauntlet = new THREE.Mesh(
      trackGeo(buildTaperedLimb(0.042, 0.038, 0.032, 0.14)),
      mats.carbonWeave
    );
    rightGauntlet.position.set(0.044, -0.118, 0.21);
    rightGauntlet.rotation.set(0.26, 0.22, -0.08);
    this.rightArmGroup.add(rightGauntlet);

    const rightHand = buildGlovedHand(true);
    rightHand.position.set(0.008, -0.072, 0.088);
    rightHand.rotation.x = -0.32;
    this.rightArmGroup.add(rightHand);
    this.weaponPivot.add(this.rightArmGroup);

    const leftForearm = new THREE.Mesh(
      trackGeo(buildTaperedLimb(0.045, 0.04, 0.03, 0.3)),
      this.sleeveMat
    );
    leftForearm.position.set(-0.155, -0.175, 0.07);
    leftForearm.rotation.set(0.32, -0.48, 0.22);
    this.leftArmGroup.add(leftForearm);

    const leftBracer = new THREE.Mesh(
      trackGeo(buildTaperedLimb(0.042, 0.038, 0.031, 0.14)),
      mats.carbonWeave
    );
    leftBracer.position.set(-0.082, -0.112, -0.095);
    leftBracer.rotation.set(0.32, -0.48, 0.22);
    this.leftArmGroup.add(leftBracer);

    const leftHand = buildGlovedHand(false);
    leftHand.position.set(-0.01, -0.04, -0.235);
    leftHand.rotation.set(0.25, -0.35, 0.45);
    this.leftArmGroup.add(leftHand);
    this.weaponPivot.add(this.leftArmGroup);

    // 2-Layer Muzzle Flash Star + Bright Core
    for (let i = 0; i < 4; i++) {
      const petal = new THREE.Mesh(
        trackGeo(new THREE.PlaneGeometry(0.17, 0.034)),
        this.flashMat
      );
      petal.rotation.z = (i * Math.PI) / 4;
      this.muzzleFlashGroup.add(petal);
    }
    this.muzzleFlashGroup.add(
      new THREE.Mesh(
        trackGeo(new THREE.CircleGeometry(0.048, 12)),
        this.flashCoreMat
      )
    );
    this.muzzleFlashGroup.visible = false;
    this.weaponPivot.add(this.muzzleFlashGroup);
    this.weaponPivot.add(this.muzzleLight);

    this.root.add(this.weaponPivot);
  }

  private drawAmmoDisplay(ammo: number, magSize: number): void {
    const ctx = this.ammoCtx;
    ctx.fillStyle = '#091118';
    ctx.fillRect(0, 0, 128, 64);

    ctx.strokeStyle = ammo === 0 ? '#ef4444' : '#38bdf8';
    ctx.lineWidth = 3;
    ctx.strokeRect(4, 4, 120, 56);

    ctx.fillStyle =
      ammo === 0 ? '#ef4444' : ammo <= 8 ? '#f59e0b' : '#7dd3fc';
    ctx.font = 'bold 40px monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(ammo).padStart(2, '0'), 44, 34);

    const pct = magSize > 0 ? ammo / magSize : 0;
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(86, 14, 24, 36);
    ctx.fillStyle = ammo <= 8 ? '#f59e0b' : '#38bdf8';
    const fillH = Math.round(32 * pct);
    ctx.fillRect(88, 16 + (32 - fillH), 20, fillH);

    this.ammoTex.needsUpdate = true;
    this.lastRenderedAmmo = ammo;
  }

  public update(params: WeaponUpdateParams): void {
    const {
      dt,
      elapsed,
      weaponId,
      moveSpeed,
      maxSpeed,
      grounded,
      sprinting,
      adsHeld,
      lookDeltaX,
      lookDeltaY,
      recoilKick,
      reloadProgress,
      reloading,
      switchProgress,
      muzzleFlashTimer,
      ammo,
      magSize,
    } = params;

    if (weaponId !== this.activeWeapon) {
      this.rigs[this.activeWeapon].group.visible = false;
      this.rigs[weaponId].group.visible = true;
      this.activeWeapon = weaponId;
      this.adsFactor = 0;
    }

    const rig = this.rigs[weaponId];
    const spec = WEAPON_SPECS[weaponId];

    if (weaponId === 'ar' && ammo !== this.lastRenderedAmmo) {
      this.drawAmmoDisplay(ammo, magSize);
    }

    if (grounded && !this.wasGrounded) {
      this.landDip = 0.028;
    }
    this.wasGrounded = grounded;
    this.landDip = THREE.MathUtils.damp(this.landDip, 0, 12, dt);

    const targetAds =
      adsHeld && !sprinting && !reloading && switchProgress <= 0.01 ? 1 : 0;
    this.adsFactor = THREE.MathUtils.damp(this.adsFactor, targetAds, 14, dt);

    const targetSprint = sprinting && !reloading ? 1 : 0;
    this.sprintBlend = THREE.MathUtils.damp(this.sprintBlend, targetSprint, 10, dt);

    const swayScale = THREE.MathUtils.lerp(1.0, 0.16, this.adsFactor);
    this.swayX = THREE.MathUtils.damp(
      this.swayX,
      THREE.MathUtils.clamp(-lookDeltaX * 0.0018 * swayScale, -0.03, 0.03),
      14,
      dt
    );
    this.swayY = THREE.MathUtils.damp(
      this.swayY,
      THREE.MathUtils.clamp(lookDeltaY * 0.0018 * swayScale, -0.03, 0.03),
      14,
      dt
    );

    const speedRatio = grounded ? Math.min(1.25, moveSpeed / maxSpeed) : 0;
    this.bobPhase += dt * (4.5 + speedRatio * 7.5);
    const bobAmp =
      speedRatio * THREE.MathUtils.lerp(0.011, 0.0015, this.adsFactor);
    const bobX = Math.cos(this.bobPhase * 0.5) * bobAmp;
    const bobY = Math.abs(Math.sin(this.bobPhase)) * -bobAmp * 1.15;
    const idleBreath =
      Math.sin(elapsed * 1.7) * 0.0014 * (1 - this.adsFactor * 0.78);

    let posX =
      THREE.MathUtils.lerp(rig.hipPos.x, rig.adsPos.x, this.adsFactor) +
      this.swayX +
      bobX;
    let posY =
      THREE.MathUtils.lerp(rig.hipPos.y, rig.adsPos.y, this.adsFactor) +
      this.swayY +
      bobY +
      idleBreath -
      this.landDip;
    let posZ =
      THREE.MathUtils.lerp(rig.hipPos.z, rig.adsPos.z, this.adsFactor) +
      recoilKick * 0.042;

    let rotX = recoilKick * 0.095 - this.swayY * 1.8;
    let rotY = this.swayX * 1.9;
    let rotZ = -this.swayX * 1.2;

    if (switchProgress > 0) {
      const dip = Math.sin(switchProgress * Math.PI);
      posY -= dip * 0.22;
      rotX -= dip * 0.52;
    }

    posX += this.sprintBlend * -0.055;
    posY += this.sprintBlend * -0.045;
    rotX += this.sprintBlend * -0.14;
    rotY += this.sprintBlend * 0.44;
    rotZ += this.sprintBlend * 0.18;

    if (rig.isMelee) {
      this.leftArmGroup.visible = false;
      this.attachGroup.visible = false;
    } else if (rig.dualWield) {
      this.leftArmGroup.visible = true;
      this.attachGroup.visible = false;
    } else {
      this.leftArmGroup.visible = true;
      this.attachGroup.visible = weaponId !== 'rocket' && weaponId !== 'minigun';
    }

    if (this.meleeSwingTimer > 0) {
      this.meleeSwingTimer = Math.max(0, this.meleeSwingTimer - dt);
      const t = 1 - this.meleeSwingTimer / 0.26;
      const swing = Math.sin(t * Math.PI);
      posX -= swing * 0.18;
      posY -= swing * 0.05;
      posZ -= swing * 0.16;
      rotY += swing * 1.15;
      rotX -= swing * 0.55;
      rotZ += swing * 0.65;
    }

    if (rig.dualWield) {
      this.rightArmGroup.position.set(0.12, -0.02, -0.02);
      this.leftArmGroup.position.set(-0.22, -0.02, 0.18);
    } else if (rig.twoHandPistol) {
      this.rightArmGroup.position.set(0, 0.005, -0.04);
      this.leftArmGroup.position.set(0.02, -0.032, 0.26);
    } else if (rig.shoulderMount) {
      this.rightArmGroup.position.set(0, 0.005, -0.11);
      this.leftArmGroup.position.set(-0.04, 0.02, 0.1);
    } else {
      this.rightArmGroup.position.set(0, 0, 0);
      this.leftArmGroup.position.set(0, 0, 0);
    }

    // Dual-Wield Twin Vipers alternating recoil kick
    const justFiredFlash = muzzleFlashTimer > this.prevMuzzleFlash && muzzleFlashTimer > 0;
    this.prevMuzzleFlash = muzzleFlashTimer;
    if (rig.dualWield && justFiredFlash) {
      this.dualToggle = !this.dualToggle;
      if (this.dualToggle) this.dualLeftKick = 1.0;
      else this.dualRightKick = 1.0;
    }
    this.dualLeftKick = THREE.MathUtils.damp(this.dualLeftKick, 0, 18, dt);
    this.dualRightKick = THREE.MathUtils.damp(this.dualRightKick, 0, 18, dt);
    if (rig.dualLeftGun && rig.dualRightGun) {
      rig.dualLeftGun.position.z = -0.02 + this.dualLeftKick * 0.045;
      rig.dualLeftGun.rotation.x = 0.02 + this.dualLeftKick * 0.22;
      rig.dualRightGun.position.z = -0.02 + this.dualRightKick * 0.045;
      rig.dualRightGun.rotation.x = 0.02 + this.dualRightKick * 0.22;
    }

    // Titan Minigun spinning rotary barrel assembly
    if (rig.spinRotor) {
      const targetSpin = muzzleFlashTimer > 0 || recoilKick > 0.08 ? 24.0 : 1.4;
      this.rotorSpeed = THREE.MathUtils.damp(this.rotorSpeed, targetSpin, 10, dt);
      this.rotorAngle += this.rotorSpeed * dt;
      rig.spinRotor.rotation.z = this.rotorAngle;
    }

    this.slideTravel = THREE.MathUtils.damp(
      this.slideTravel,
      recoilKick > 0.12 ? 0.045 : 0,
      26,
      dt
    );
    if (rig.movingPart && !reloading && rig.movingPartBaseZ !== undefined) {
      rig.movingPart.position.z = rig.movingPartBaseZ + this.slideTravel;
      if (rig.reloadStyle === 'sniper') {
        rig.movingPart.rotation.z = Math.PI / 2;
      }
    }

    const baseMagY = rig.magBaseY ?? -0.04;
    if (reloading) {
      const p = reloadProgress;
      const tilt = Math.sin(p * Math.PI);
      if (rig.reloadStyle === 'rocket') {
        rotX += tilt * 0.38;
        rotZ -= tilt * 0.28;
        posY -= tilt * 0.08;
        if (rig.movingPart) rig.movingPart.position.z = -0.18 + tilt * 0.14;
      } else if (rig.reloadStyle === 'pump') {
        rotZ += tilt * 0.65;
        rotY -= tilt * 0.25;
        const pumpOsc = Math.sin(p * Math.PI * 4) * 0.035;
        if (rig.movingPart) rig.movingPart.position.z = -0.22 + Math.abs(pumpOsc);
      } else if (rig.reloadStyle === 'sniper') {
        rotZ += tilt * 0.42;
        rotX += tilt * 0.18;
        if (rig.movingPart) {
          const cycle = Math.sin(p * Math.PI * 2);
          rig.movingPart.position.z = 0.02 + Math.max(0, cycle) * 0.055;
          rig.movingPart.rotation.z = Math.PI / 2 + Math.max(0, cycle) * 0.55;
        }
      } else if (rig.reloadStyle === 'pistol') {
        rotZ += tilt * 0.42;
        rotX += tilt * 0.25;
        const drop =
          p < 0.45 ? (p / 0.45) * 0.18 : (1 - (p - 0.45) / 0.55) * 0.18;
        if (rig.magazine) rig.magazine.position.y = baseMagY - drop;
      } else {
        rotZ += tilt * 0.48;
        rotX += tilt * 0.16;
        posY -= tilt * 0.05;
        if (rig.magazine) {
          const drop =
            p < 0.45 ? (p / 0.45) * 0.2 : (1 - (p - 0.45) / 0.55) * 0.2;
          rig.magazine.position.y = baseMagY - drop;
        }
      }
    } else if (rig.magazine) {
      rig.magazine.position.y = baseMagY;
    }

    this.weaponPivot.position.set(posX, posY, posZ);
    this.weaponPivot.rotation.set(rotX, rotY, rotZ);

    if (muzzleFlashTimer > 0) {
      this.muzzleFlashGroup.visible = true;
      const activeMuzzle =
        rig.dualWield && this.dualToggle && rig.dualMuzzleLeftPos
          ? rig.dualMuzzleLeftPos
          : rig.muzzlePos;
      this.muzzleFlashGroup.position
        .copy(rig.group.position)
        .add(activeMuzzle);
      this.muzzleFlashGroup.rotation.z = elapsed * 47.0;
      const pulse =
        (0.75 + Math.sin(elapsed * 90) * 0.25) * spec.flashScale;
      this.muzzleFlashGroup.scale.setScalar(pulse);
      this.flashMat.color.setHex(spec.flashColor);
      this.muzzleLight.color.setHex(spec.flashColor);
      this.muzzleLight.position.copy(this.muzzleFlashGroup.position);
      this.muzzleLight.intensity = 4.6 * spec.flashScale;
    } else {
      this.muzzleFlashGroup.visible = false;
      this.muzzleLight.intensity = 0;
    }
  }

  public triggerMeleeSwing(): void {
    this.meleeSwingTimer = 0.26;
  }

  public applyCustomization(
    weaponId: WeaponId,
    skinId: WeaponSkinId,
    attachments: WeaponAttachmentLoadout = DEFAULT_ATTACHMENTS,
    jacketStyle?: JacketStyle
  ): void {
    const skin = WEAPON_SKINS.find((s) => s.id === skinId) ?? WEAPON_SKINS[0];
    this.skinBodyMat.color.setHex(skin.bodyHex);
    this.skinAccentMat.color.setHex(skin.accentHex);

    const baseGlow = WEAPON_SPECS[weaponId]?.glowColor ?? 0x38bdf8;
    const glowHex = skin.emissiveHex !== 0 ? skin.emissiveHex : baseGlow;
    this.neonGlowMat.color.setHex(glowHex);
    this.neonGlowMat.emissive.setHex(glowHex);

    if (jacketStyle) {
      const jacket = JACKET_OPTIONS.find((j) => j.id === jacketStyle);
      if (jacket) this.sleeveMat.color.setHex(jacket.primaryColor);
    }

    const rig = this.rigs[weaponId];
    if (rig?.magazine) {
      rig.magazine.scale.y = attachments.magazine === 'extended' ? 1.28 : 1.0;
    }

    const allowAttach =
      weaponId !== 'knife' &&
      weaponId !== 'rocket' &&
      weaponId !== 'pistol' &&
      weaponId !== 'minigun';
    this.attachForegrip.visible = allowAttach && attachments.grip === 'foregrip';
    this.attachHolo.visible =
      allowAttach &&
      weaponId !== 'sniper' &&
      weaponId !== 'plasma' &&
      weaponId !== 'thunderbolt' &&
      attachments.optic === 'holo';
    this.attachScope2x.visible =
      allowAttach &&
      weaponId !== 'sniper' &&
      weaponId !== 'plasma' &&
      weaponId !== 'thunderbolt' &&
      attachments.optic === 'scope2x';
    this.attachTacStock.visible = allowAttach && attachments.stock === 'tactical';
  }

  public setShowcaseMode(
    enabled: boolean,
    weaponId?: WeaponId,
    skinId: WeaponSkinId = 'standard',
    attachments: WeaponAttachmentLoadout = DEFAULT_ATTACHMENTS
  ): void {
    if (enabled && weaponId) {
      for (const id of Object.keys(this.rigs) as WeaponId[]) {
        this.rigs[id].group.visible = id === weaponId;
      }
      this.activeWeapon = weaponId;
      this.leftArmGroup.visible = false;
      this.rightArmGroup.visible = false;
      this.muzzleFlashGroup.visible = false;
      this.muzzleLight.intensity = 0;
      this.applyCustomization(weaponId, skinId, attachments);
      this.weaponPivot.position.set(0, 0, 0);
      this.weaponPivot.rotation.set(0, 0, 0);
    } else {
      this.rightArmGroup.visible = true;
      this.leftArmGroup.visible = !this.rigs[this.activeWeapon]?.isMelee;
    }
  }

  public getAdsFactor(): number {
    return this.adsFactor;
  }

  public dispose(): void {
    for (const d of this.disposables) d.dispose();
  }
}

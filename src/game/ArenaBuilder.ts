import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';
import type { AssetPipeline } from '../engine/AssetPipeline';
import type { PBRMaterialLibrary } from '../engine/PBRMaterialLibrary';
import type {
  AABBCollider,
  GraphicsQuality,
  RampCollider,
  SpawnPoint,
  WeaponId,
  WorldCollisionData,
} from '../types/game';

export interface ExplosiveBarrel {
  id: number;
  mesh: THREE.Group;
  hitProxy: THREE.Mesh;
  position: THREE.Vector3;
  collider: AABBCollider;
  hp: number;
  alive: boolean;
  respawnTimer: number;
}

export interface SlidingDoor {
  leftLeaf: THREE.Mesh;
  rightLeaf: THREE.Mesh;
  center: THREE.Vector3;
  axis: 'x' | 'z';
  collider: AABBCollider;
  openFactor: number;
  wasOpen: boolean;
}

export type PickupKind =
  | 'weapon'
  | 'medkit'
  | 'armor'
  | 'ammo'
  | 'grenade'
  | 'backpack'
  | 'attachment'
  | 'supply_crate';

export interface WeaponPickup {
  id: number;
  kind: PickupKind;
  weaponId?: WeaponId;
  tier?: 1 | 2 | 3;
  label: string;
  position: THREE.Vector3;
  displayGroup: THREE.Group;
  ringMesh: THREE.Mesh;
  cooldown: number;
  oneShot?: boolean;
  despawnTimer?: number;
}

export interface BotWaypoint {
  x: number;
  y: number;
  z: number;
  zone: string;
}

export interface ArenaInstance {
  root: THREE.Group;
  shootables: THREE.Object3D[];
  collision: WorldCollisionData;
  barrels: ExplosiveBarrel[];
  doors: SlidingDoor[];
  pickups: WeaponPickup[];
  spawnPoints: SpawnPoint[];
  botWaypoints: BotWaypoint[];
  sunLight: THREE.DirectionalLight;
  hemiLight: THREE.HemisphereLight;
  getZoneName: (x: number, y: number, z: number) => string;
  spawnDroppedLoot: (pos: THREE.Vector3) => void;
  setSafeZone: (centerX: number, centerZ: number, radius: number, visible: boolean) => void;
  update: (
    dt: number,
    elapsed: number,
    playerPos: THREE.Vector3,
    onDoorToggle: () => void
  ) => void;
  dispose: () => void;
}

export function buildEnvironmentMap(
  renderer: THREE.WebGLRenderer,
  sunDirection: THREE.Vector3
): THREE.Texture {
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();

  const envScene = new THREE.Scene();
  const sky = new Sky();
  sky.scale.setScalar(450);
  const uniforms = sky.material.uniforms;
  uniforms['turbidity'].value = 3.8;
  uniforms['rayleigh'].value = 1.9;
  uniforms['mieCoefficient'].value = 0.005;
  uniforms['mieDirectionalG'].value = 0.8;
  uniforms['sunPosition'].value.copy(sunDirection).multiplyScalar(100);
  envScene.add(sky);

  const envTex = pmrem.fromScene(envScene, 0.04).texture;
  sky.geometry.dispose();
  sky.material.dispose();
  pmrem.dispose();
  return envTex;
}

/**
 * IRONFRONT VALLEY — 320x210m Military Operation Zone (No Underground Tunnels)
 * Inspired by tactical military battlefield architecture + REPULS.io competitive combat:
 * - West Container Depot: 50+ multi-colored shipping containers, red overhead gantry crane, loading bays & forklifts
 * - Center & Flanks: Military Camp, Helipad Ops Building (H), Central Checkpoint, Perimeter Compound Gates & Watchtowers
 * - North & East Base: Playable Radar Station, Ordnance & Logistics Warehouses, 3-Tank Fuel Depot
 * - East Military Airfield: Long Runway 09-27, 3 Hangars (incl. Quonset), Transport Plane, Fighter Jet, Helicopter & ATC Tower
 */
export function buildArena(
  scene: THREE.Scene,
  mats: PBRMaterialLibrary,
  assets: AssetPipeline,
  quality: GraphicsQuality,
  isSoftwareGl: boolean
): ArenaInstance {
  const root = new THREE.Group();
  const shootables: THREE.Object3D[] = [];
  const disposables: { dispose: () => void }[] = [];
  const mixers: THREE.AnimationMixer[] = [];
  const animatedSpinners: {
    obj: THREE.Object3D;
    speed: number;
    axis: 'x' | 'y' | 'z';
  }[] = [];
  const jumpPadColumns: THREE.Mesh[] = [];
  let disposed = false;

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    disposables.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    disposables.push(m);
    return m;
  };
  const trackTex = <T extends THREE.Texture>(t: T): T => {
    disposables.push(t);
    return t;
  };

  const boxes: AABBCollider[] = [];
  const ramps: RampCollider[] = [];
  const jumpPads: WorldCollisionData['jumpPads'] = [];
  const barrels: ExplosiveBarrel[] = [];
  const doors: SlidingDoor[] = [];
  const pickups: WeaponPickup[] = [];

  const shadowsEnabled = !isSoftwareGl && quality !== 'low';

  const metalMats = new Set<THREE.Material>([
    mats.corrugatedSteel,
    mats.containerRed,
    mats.containerBlue,
    mats.containerOrange,
    mats.containerOlive,
    mats.containerTan,
    mats.containerBrown,
    mats.containerGrey,
    mats.fuelTank,
    mats.ammoCrate,
    mats.oliveArmor,
    mats.cobaltArmor,
    mats.rustOrangeArmor,
    mats.tanArmor,
    mats.diamondPlate,
    mats.brushedGunmetal,
    mats.darkAnodized,
    mats.titaniumTrim,
    mats.catwalkGrate,
    mats.hazardStripe,
    mats.aircraftFuselage,
  ]);

  const registerShootable = (obj: THREE.Object3D, mat?: THREE.Material) => {
    if (mat && metalMats.has(mat)) {
      obj.userData.isMetal = true;
    }
    shootables.push(obj);
  };

  // Tactical emissives & light fixtures
  const cyanEmissiveMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x0e7490,
      emissive: 0x22d3ee,
      emissiveIntensity: 1.35,
      roughness: 0.25,
      metalness: 0.25,
    })
  );
  const amberEmissiveMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x92400e,
      emissive: 0xf59e0b,
      emissiveIntensity: 1.35,
      roughness: 0.25,
      metalness: 0.25,
    })
  );
  const jumpColumnMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.24,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    })
  );
  const warmFixtureMat = trackMat(
    new THREE.MeshBasicMaterial({ color: 0xffe4b8 })
  );
  const coolFixtureMat = trackMat(
    new THREE.MeshBasicMaterial({ color: 0xc2ecff })
  );

  const addBoxCollider = (
    cx: number,
    cy: number,
    cz: number,
    sx: number,
    sy: number,
    sz: number,
    id?: string
  ): AABBCollider => {
    const col: AABBCollider = {
      minX: cx - sx * 0.5,
      maxX: cx + sx * 0.5,
      minY: cy - sy * 0.5,
      maxY: cy + sy * 0.5,
      minZ: cz - sz * 0.5,
      maxZ: cz + sz * 0.5,
      id,
    };
    boxes.push(col);
    return col;
  };

  /**
   * Adds tight axis-aligned or multi-segment colliders for any Y-rotated box so
   * diagonal vehicles, walls, barriers, and fences never allow walk-through gaps.
   */
  const addRotatedBoxCollider = (
    cx: number,
    cy: number,
    cz: number,
    sx: number,
    sy: number,
    sz: number,
    rotY: number,
    localOffsetX = 0,
    localOffsetZ = 0,
    id?: string
  ) => {
    const cosR = Math.cos(rotY);
    const sinR = Math.sin(rotY);
    const wcx = cx + localOffsetX * cosR + localOffsetZ * sinR;
    const wcz = cz - localOffsetX * sinR + localOffsetZ * cosR;

    if (Math.abs(sinR) < 0.08) {
      addBoxCollider(wcx, cy, wcz, sx, sy, sz, id);
      return;
    }
    if (Math.abs(cosR) < 0.08) {
      addBoxCollider(wcx, cy, wcz, sz, sy, sx, id);
      return;
    }

    const majorIsZ = sz >= sx;
    const majorLen = majorIsZ ? sz : sx;
    const minorThick = majorIsZ ? sx : sz;
    const segCount = Math.max(2, Math.min(8, Math.ceil(majorLen / Math.max(1.2, minorThick * 1.15))));
    const segMajor = majorLen / segCount;
    const segAxX = Math.abs(cosR) * (majorIsZ ? minorThick : segMajor) + Math.abs(sinR) * (majorIsZ ? segMajor : minorThick);
    const segAxZ = Math.abs(sinR) * (majorIsZ ? minorThick : segMajor) + Math.abs(cosR) * (majorIsZ ? segMajor : minorThick);

    for (let i = 0; i < segCount; i++) {
      const t = -majorLen * 0.5 + (i + 0.5) * segMajor;
      const lx = localOffsetX + (majorIsZ ? 0 : t);
      const lz = localOffsetZ + (majorIsZ ? t : 0);
      addBoxCollider(
        cx + lx * cosR + lz * sinR,
        cy,
        cz - lx * sinR + lz * cosR,
        segAxX,
        sy,
        segAxZ,
        id
      );
    }
  };

  const addSolidBlock = (
    cx: number,
    cy: number,
    cz: number,
    sx: number,
    sy: number,
    sz: number,
    mat: THREE.Material,
    cast = shadowsEnabled
  ): THREE.Mesh => {
    const m = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(sx, sy, sz)), mat);
    m.position.set(cx, cy, cz);
    m.castShadow = cast;
    m.receiveShadow = true;
    root.add(m);
    registerShootable(m, mat);
    addBoxCollider(cx, cy, cz, sx, sy, sz);
    return m;
  };

  const addDecorMesh = (
    cx: number,
    cy: number,
    cz: number,
    sx: number,
    sy: number,
    sz: number,
    mat: THREE.Material,
    cast = false
  ): THREE.Mesh => {
    const m = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(sx, sy, sz)), mat);
    m.position.set(cx, cy, cz);
    m.castShadow = cast;
    m.receiveShadow = true;
    root.add(m);
    return m;
  };

  // --- 1. OUTDOOR DAYLIGHT SKY, ATMOSPHERE & LIGHTING ---
  const sunDirection = new THREE.Vector3(0.65, 0.42, 0.62).normalize();
  const sky = new Sky();
  sky.scale.setScalar(1400);
  const skyUniforms = sky.material.uniforms;
  skyUniforms['turbidity'].value = 3.8;
  skyUniforms['rayleigh'].value = 1.9;
  skyUniforms['mieCoefficient'].value = 0.005;
  skyUniforms['mieDirectionalG'].value = 0.8;
  skyUniforms['sunPosition'].value.copy(sunDirection).multiplyScalar(500);
  root.add(sky);
  disposables.push(sky.geometry, sky.material);

  scene.fog = new THREE.FogExp2(0xc4d4e0, 0.00105);

  const hemiLight = new THREE.HemisphereLight(0xd8ecff, 0x9c9684, 1.12);
  hemiLight.position.set(0, 80, 0);
  root.add(hemiLight);

  const sunLight = new THREE.DirectionalLight(0xfff5e4, 2.95);
  sunLight.position.copy(sunDirection).multiplyScalar(140).add(new THREE.Vector3(52, 0, 0));
  sunLight.target.position.set(52, 0, 0);
  root.add(sunLight.target);
  sunLight.castShadow = shadowsEnabled;
  if (shadowsEnabled) {
    const mapRes = quality === 'ultra' ? 2048 : quality === 'high' ? 2048 : 1024;
    sunLight.shadow.mapSize.set(mapRes, mapRes);
    const d = 175;
    sunLight.shadow.camera.left = -d;
    sunLight.shadow.camera.right = d;
    sunLight.shadow.camera.top = d;
    sunLight.shadow.camera.bottom = -d;
    sunLight.shadow.camera.near = 20;
    sunLight.shadow.camera.far = 390;
    sunLight.shadow.bias = -0.0005;
    sunLight.shadow.normalBias = 0.028;
  }
  root.add(sunLight);

  const fillLight = new THREE.DirectionalLight(0xbfd8f2, 0.78);
  fillLight.position.set(-75, 42, -70);
  root.add(fillLight);

  // Warehouse interior tactical lighting
  const fixtureGeo = trackGeo(new THREE.BoxGeometry(2.6, 0.14, 0.46));
  const warehouseLights: [number, number, number, number][] = [
    [58, 6.1, 25, 0xffdfb0],
    [58, 6.1, 35, 0xbfeaff],
    [58, 6.1, -25, 0xffdfb0],
    [58, 6.1, -35, 0xbfeaff],
  ];
  for (const [lx, ly, lz, col] of warehouseLights) {
    const pl = new THREE.PointLight(col, 8.5, 28, 1.65);
    pl.position.set(lx, ly - 0.5, lz);
    root.add(pl);
    const fix = new THREE.Mesh(
      fixtureGeo,
      col === 0xbfeaff ? coolFixtureMat : warmFixtureMat
    );
    fix.position.set(lx, ly, lz);
    root.add(fix);
  }

  // --- 2. CONTINUOUS 320x210m BATTLEFIELD GROUND, SURROUNDING HILLS & COASTAL SCENERY ---
  const terrainGeo = trackGeo(new THREE.PlaneGeometry(780, 640, 118, 98));
  terrainGeo.rotateX(-Math.PI / 2);
  terrainGeo.translate(55, 0, 0);
  const posAttr = terrainGeo.attributes.position;
  for (let i = 0; i < posAttr.count; i++) {
    const x = posAttr.getX(i);
    const z = posAttr.getZ(i);
    const overX = x < -102 ? -102 - x : x > 212 ? x - 212 : 0;
    const overZ = Math.max(0, Math.abs(z) - 102);
    const dist = Math.max(overX, overZ);
    if (dist > 0) {
      const t = Math.min(1, dist / 120);
      const ridge1 = Math.sin(x * 0.025) * Math.cos(z * 0.024) * 15.0;
      const ridge2 = Math.sin(x * 0.062 + z * 0.058) * 4.5;
      const hill = Math.max(0, Math.sin(dist * 0.018)) * 18.0;
      // Dip slightly toward far NE coast so coastal water plane shows nicely
      const coastDip = x > 245 && z < -40 ? -14.0 * Math.min(1, (x - 245) / 80) : 0;
      posAttr.setY(i, (ridge1 + ridge2 + hill + 7.5) * t * t + coastDip - 0.35);
    } else {
      // Safely under solid battlefield ground slab
      posAttr.setY(i, -0.65);
    }
  }
  terrainGeo.computeVertexNormals();
  const terrainMesh = new THREE.Mesh(terrainGeo, mats.grassGround);
  terrainMesh.receiveShadow = true;
  root.add(terrainMesh);

  // Distant Coastal Water Horizon (outside battlefield bounds, non-playable scenic horizon)
  const oceanEast = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(340, 620)),
    mats.coolantWater
  );
  oceanEast.rotation.x = -Math.PI / 2;
  oceanEast.position.set(390, -1.6, -30);
  root.add(oceanEast);

  const oceanNorth = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(680, 260)),
    mats.coolantWater
  );
  oceanNorth.rotation.x = -Math.PI / 2;
  oceanNorth.position.set(60, -1.8, -280);
  root.add(oceanNorth);

  // Solid uninterrupted 320x210m ground plane with deep 6m collider (x: -105..+215, z: -105..+105)
  addDecorMesh(55, -0.175, 0, 320, 0.35, 210, mats.grassGround, false);
  const groundMeshTop = root.children[root.children.length - 1];
  registerShootable(groundMeshTop, mats.grassGround);
  addBoxCollider(55, -3.0, 0, 320, 6.0, 210, 'ground');

  // Outer Perimeter Boulders, Distant Hilltop Landmarks & Tall Red/White Coastal Radio Mast
  const rockGeo = trackGeo(new THREE.DodecahedronGeometry(2.6, 1));
  const rockPos = rockGeo.attributes.position;
  for (let i = 0; i < rockPos.count; i++) {
    const vx = rockPos.getX(i);
    const vy = rockPos.getY(i);
    const vz = rockPos.getZ(i);
    const warp = 1 + 0.24 * Math.sin(vx * 2.1 + vy * 2.4) * Math.cos(vz * 2.3);
    rockPos.setXYZ(i, vx * warp, vy * 0.72 * warp, vz * warp);
  }
  rockGeo.computeVertexNormals();
  const rockCount = quality === 'low' ? 36 : 72;
  const rockInst = new THREE.InstancedMesh(rockGeo, mats.desertRock, rockCount);
  rockInst.castShadow = shadowsEnabled;
  rockInst.receiveShadow = true;
  const dummy = new THREE.Object3D();
  for (let i = 0; i < rockCount; i++) {
    const angle = (i / rockCount) * Math.PI * 2 + (i % 4) * 0.06;
    const rx = 182 + (i % 6) * 18;
    const rz = 122 + (i % 6) * 16;
    const sc = 2.2 + (i % 5) * 1.1;
    dummy.position.set(
      55 + Math.cos(angle) * rx,
      sc * 0.45,
      Math.sin(angle) * rz
    );
    dummy.rotation.set((i % 3) * 0.3, angle * 1.4, (i % 5) * 0.22);
    dummy.scale.set(sc * 1.4, sc * 0.85, sc);
    dummy.updateMatrix();
    rockInst.setMatrixAt(i, dummy.matrix);
  }
  rockInst.instanceMatrix.needsUpdate = true;
  rockInst.computeBoundingSphere();
  root.add(rockInst);

  // Distant Hilltop Radome Observatory & Industrial Cooling Tower Silhouettes on Far North Ridge
  const farHillRadar = new THREE.Group();
  farHillRadar.position.set(-14, 15, -162);
  const farBase = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(8, 10, 12, 8)), mats.concreteWall);
  farBase.position.y = 6;
  const farDome = new THREE.Mesh(trackGeo(new THREE.IcosahedronGeometry(9.5, 1)), mats.arcticWhiteArmor);
  farDome.position.y = 17.5;
  farHillRadar.add(farBase, farDome);
  root.add(farHillRadar);

  const farCoolingTower = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(7.5, 11.5, 28, 12)),
    mats.concreteWall
  );
  farCoolingTower.position.set(132, 19, -172);
  root.add(farCoolingTower);

  // Tall Red-and-White Coastal Lattice Radio Mast at NE Airfield Corner (198, 0, -78)
  const buildRadioLatticeMast = (mx: number, mz: number) => {
    const grp = new THREE.Group();
    grp.position.set(mx, 0, mz);
    const pad = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(5.4, 0.7, 5.4)), mats.concreteWall);
    pad.position.y = 0.35;
    grp.add(pad);
    const redMastMat = trackMat(
      new THREE.MeshStandardMaterial({ color: 0xc23b2b, roughness: 0.45, metalness: 0.5 })
    );
    const segCount = 6;
    const segH = 6.2;
    for (let s = 0; s < segCount; s++) {
      const yBase = 0.7 + s * segH;
      const wBot = 2.0 - s * 0.24;
      const wTop = 2.0 - (s + 1) * 0.24;
      const segMat = s % 2 === 0 ? redMastMat : mats.arcticWhiteArmor;
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          const leg = new THREE.Mesh(
            trackGeo(new THREE.CylinderGeometry(0.09, 0.11, segH + 0.15, 6)),
            segMat
          );
          leg.position.set(sx * (wBot + wTop) * 0.25, yBase + segH * 0.5, sz * (wBot + wTop) * 0.25);
          leg.rotation.z = sx * 0.038;
          leg.rotation.x = -sz * 0.038;
          grp.add(leg);
        }
      }
      const collar = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(wTop * 1.15, 0.18, wTop * 1.15)),
        segMat
      );
      collar.position.y = yBase + segH;
      grp.add(collar);
    }
    const spire = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.04, 0.12, 6.5, 6)), mats.arcticWhiteArmor);
    spire.position.y = 0.7 + segCount * segH + 3.2;
    grp.add(spire);
    const beacon = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.45, 8, 8)), amberEmissiveMat);
    beacon.position.y = 0.7 + segCount * segH + 6.5;
    grp.add(beacon);
    root.add(grp);
    addBoxCollider(mx, 3.0, mz, 4.6, 6.0, 4.6);
  };
  buildRadioLatticeMast(198, -78);

  const relayCoords: [number, number, boolean][] = [
    [-132, -124, true],
    [-132, 124, false],
    [232, 126, true],
  ];
  for (const [tx, tz, cool] of relayCoords) {
    const tg = new THREE.Group();
    tg.position.set(tx, 6.0, tz);
    const mast = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.9, 2.5, 34, 6)),
      mats.darkAnodized
    );
    mast.position.y = 17;
    tg.add(mast);
    const collar = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(5.0, 1.4, 5.0)),
      cool ? mats.cobaltArmor : mats.rustOrangeArmor
    );
    collar.position.y = 28;
    tg.add(collar);
    const beacon = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(1.5, 1.5, 1.5)),
      cool ? cyanEmissiveMat : amberEmissiveMat
    );
    beacon.position.y = 34.8;
    tg.add(beacon);
    root.add(tg);
  }

  // --- 3. PAVED DAMAGED ROADS, CONCRETE APRONS & TACTICAL SIGNAGE ---
  const addRoadSurface = (
    x: number,
    z: number,
    sx: number,
    sz: number,
    mat: THREE.Material,
    y = 0.012
  ) => {
    const m = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(sx, 0.024, sz)), mat);
    m.position.set(x, y, z);
    m.receiveShadow = true;
    root.add(m);
    registerShootable(m, mat);
  };

  // Main North-South Damaged Highway connecting Bravo Entry <-> Alpha Entry
  addRoadSurface(0, 0, 13.0, 192, mats.damagedRoad, 0.012);
  // East-West Crossroad connecting West Container Depot <-> Central Highway <-> Airfield Runway
  addRoadSurface(36, 0, 260, 11.0, mats.damagedRoad, 0.014);
  // Substantially Expanded Container Yard Concrete Pad (x: -94..-22, z: -61..+61)
  addRoadSurface(-58, 0, 72, 122, mats.concreteFloor, 0.01);
  // Military Base, Helipad Ops & Camp Courtyard Asphalt Apron (x: 24..88, z: -76..+76)
  addRoadSurface(56, 0, 64, 152, mats.asphaltDeck, 0.011);

  const addSignPanel = (
    text: string,
    subtext: string,
    accentHex: string,
    x: number,
    y: number,
    z: number,
    rotY: number,
    w = 3.4,
    h = 0.9
  ) => {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 128;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#11161d';
    ctx.fillRect(0, 0, 512, 128);
    ctx.fillStyle = accentHex;
    ctx.fillRect(0, 0, 18, 128);
    ctx.strokeStyle = '#394554';
    ctx.lineWidth = 4;
    ctx.strokeRect(2, 2, 508, 124);

    ctx.fillStyle = '#f1f5f9';
    ctx.font = 'bold 42px monospace';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, 36, 46);

    ctx.fillStyle = accentHex;
    ctx.font = 'bold 22px monospace';
    ctx.fillText(subtext, 36, 94);

    const tex = trackTex(new THREE.CanvasTexture(canvas));
    tex.colorSpace = THREE.SRGBColorSpace;
    const mat = trackMat(
      new THREE.MeshStandardMaterial({
        map: tex,
        roughness: 0.5,
        metalness: 0.2,
      })
    );
    const plate = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(w, h)), mat);
    plate.position.set(x, y, z);
    plate.rotation.y = rotY;
    root.add(plate);
  };

  // Shared geometry & batched frame/stair/fence transforms so dense geometry stays fast on Low settings
  const unitFrameBoxGeo = trackGeo(new THREE.BoxGeometry(1, 1, 1));
  const trimDummy = new THREE.Object3D();
  const containerTrimMatrices: THREE.Matrix4[] = [];
  const stairStepMatrices: THREE.Matrix4[] = [];
  const guardRailDarkMatrices: THREE.Matrix4[] = [];
  const guardRailHazardMatrices: THREE.Matrix4[] = [];
  const fencePostMatrices: THREE.Matrix4[] = [];
  const fenceBarMatrices: THREE.Matrix4[] = [];

  // --- 4. ARCHITECTURAL HELPERS (Ramps, Containers, Sandbags, Barriers, Crates, Fences, Vehicles, Towers) ---
  const buildRamp = (
    x1: number,
    x2: number,
    z1: number,
    z2: number,
    yStart: number,
    yEnd: number,
    axis: 'x' | 'z',
    mat: THREE.Material = mats.diamondPlate,
    withStairs = false
  ) => {
    const minX = Math.min(x1, x2);
    const maxX = Math.max(x1, x2);
    const minZ = Math.min(z1, z2);
    const maxZ = Math.max(z1, z2);
    const len = axis === 'x' ? maxX - minX : maxZ - minZ;
    const width = axis === 'x' ? maxZ - minZ : maxX - minX;
    const minY = Math.min(yStart, yEnd);
    const rise = Math.abs(yEnd - yStart);
    const asc = yEnd > yStart;

    if (withStairs) {
      const steps = Math.max(8, Math.round(rise * 3.4));
      const stepH = rise / steps;
      const stepD = len / steps;
      const batchDiamondStairs = mat === mats.diamondPlate;
      for (let i = 0; i < steps; i++) {
        const t = asc ? i : steps - 1 - i;
        const h = (t + 1) * stepH;
        const sx = axis === 'x' ? stepD : width;
        const sz = axis === 'z' ? stepD : width;
        const cx = axis === 'x' ? minX + (i + 0.5) * stepD : (minX + maxX) * 0.5;
        const cz = axis === 'z' ? minZ + (i + 0.5) * stepD : (minZ + maxZ) * 0.5;
        if (batchDiamondStairs) {
          trimDummy.position.set(cx, minY + h * 0.5, cz);
          trimDummy.rotation.set(0, 0, 0);
          trimDummy.scale.set(sx, h, sz);
          trimDummy.updateMatrix();
          stairStepMatrices.push(trimDummy.matrix.clone());
        } else {
          const stepMesh = new THREE.Mesh(
            trackGeo(new THREE.BoxGeometry(sx, h, sz)),
            mat
          );
          stepMesh.position.set(cx, minY + h * 0.5, cz);
          stepMesh.castShadow = shadowsEnabled;
          stepMesh.receiveShadow = true;
          root.add(stepMesh);
          registerShootable(stepMesh, mat);
        }
      }
    } else {
      const wedge = new THREE.Shape();
      if (asc) {
        wedge.moveTo(0, 0);
        wedge.lineTo(len, 0);
        wedge.lineTo(len, rise);
        wedge.lineTo(0, 0.08);
      } else {
        wedge.moveTo(0, 0);
        wedge.lineTo(len, 0);
        wedge.lineTo(len, 0.08);
        wedge.lineTo(0, rise);
      }
      wedge.closePath();

      const rampGeo = trackGeo(
        new THREE.ExtrudeGeometry(wedge, { depth: width, bevelEnabled: false })
      );
      if (axis === 'x') {
        rampGeo.translate(minX, minY, minZ);
      } else {
        rampGeo.rotateY(-Math.PI / 2);
        rampGeo.translate(maxX, minY, minZ);
      }
      const mesh = new THREE.Mesh(rampGeo, mat);
      mesh.castShadow = shadowsEnabled;
      mesh.receiveShadow = true;
      root.add(mesh);
      registerShootable(mesh, mat);
    }

    ramps.push({ minX, maxX, minZ, maxZ, axis, yStart, yEnd });
  };

  const buildGuardRail = (
    cx: number,
    yBase: number,
    cz: number,
    len: number,
    axis: 'x' | 'z'
  ) => {
    trimDummy.position.set(cx, yBase + 0.92, cz);
    trimDummy.rotation.set(0, 0, 0);
    trimDummy.scale.set(axis === 'x' ? len : 0.12, 0.1, axis === 'z' ? len : 0.12);
    trimDummy.updateMatrix();
    guardRailDarkMatrices.push(trimDummy.matrix.clone());

    trimDummy.position.set(cx, yBase + 0.48, cz);
    trimDummy.scale.set(axis === 'x' ? len : 0.07, 0.06, axis === 'z' ? len : 0.07);
    trimDummy.updateMatrix();
    guardRailHazardMatrices.push(trimDummy.matrix.clone());

    const posts = Math.max(2, Math.floor(len / 2.4) + 1);
    for (let i = 0; i < posts; i++) {
      const t = posts === 1 ? 0 : i / (posts - 1) - 0.5;
      trimDummy.position.set(
        cx + (axis === 'x' ? t * len : 0),
        yBase + 0.48,
        cz + (axis === 'z' ? t * len : 0)
      );
      trimDummy.scale.set(0.1, 0.96, 0.1);
      trimDummy.updateMatrix();
      guardRailDarkMatrices.push(trimDummy.matrix.clone());
    }
  };

  // Shared geometry & container shell transforms
  const containerShellGeo = trackGeo(new THREE.BoxGeometry(2.62, 2.58, 6.3));

  const pushContainerTrim = (
    cx: number,
    cy: number,
    cz: number,
    rotY: number,
    lx: number,
    ly: number,
    lz: number,
    sx: number,
    sy: number,
    sz: number
  ) => {
    const cosR = Math.cos(rotY);
    const sinR = Math.sin(rotY);
    trimDummy.position.set(cx + lx * cosR + lz * sinR, cy + ly, cz - lx * sinR + lz * cosR);
    trimDummy.rotation.set(0, rotY, 0);
    trimDummy.scale.set(sx, sy, sz);
    trimDummy.updateMatrix();
    containerTrimMatrices.push(trimDummy.matrix.clone());
  };

  const buildShippingContainer = (
    cx: number,
    cy: number,
    cz: number,
    rotY: number,
    paintMat: THREE.Material
  ) => {
    const w = 2.7;
    const h = 2.7;
    const l = 6.4;

    const shell = new THREE.Mesh(containerShellGeo, paintMat);
    shell.position.set(cx, cy + h * 0.5, cz);
    shell.rotation.y = rotY;
    shell.castShadow = shadowsEnabled;
    shell.receiveShadow = true;
    root.add(shell);
    registerShootable(shell, paintMat);

    // Collect corner steel posts & top/bottom rails into single InstancedMesh pass
    for (const px of [-w * 0.48, w * 0.48]) {
      for (const pz of [-l * 0.48, l * 0.48]) {
        pushContainerTrim(cx, cy, cz, rotY, px, h * 0.5, pz, 0.16, h, 0.16);
      }
      for (const py of [0.08, h - 0.08]) {
        pushContainerTrim(cx, cy, cz, rotY, px, py, 0, 0.12, 0.16, l);
      }
    }

    const rotated = Math.abs(Math.sin(rotY)) > 0.7;
    addBoxCollider(
      cx,
      cy + h * 0.5,
      cz,
      rotated ? l : w,
      h,
      rotated ? w : l
    );
  };

  // Sculpted Jersey Concrete Barrier (tapered base + sloped face)
  const jerseyShape = new THREE.Shape();
  jerseyShape.moveTo(-0.34, 0);
  jerseyShape.lineTo(0.34, 0);
  jerseyShape.lineTo(0.28, 0.28);
  jerseyShape.lineTo(0.14, 1.05);
  jerseyShape.lineTo(-0.14, 1.05);
  jerseyShape.lineTo(-0.28, 0.28);
  jerseyShape.closePath();

  const buildJerseyBarrier = (
    cx: number,
    cz: number,
    length: number,
    rotY: number,
    withHazardTop = false
  ) => {
    const geo = trackGeo(
      new THREE.ExtrudeGeometry(jerseyShape, {
        depth: length,
        bevelEnabled: true,
        bevelThickness: 0.02,
        bevelSize: 0.02,
        bevelSegments: 1,
      })
    );
    geo.translate(0, 0, -length * 0.5);
    const mesh = new THREE.Mesh(geo, mats.concreteWall);
    mesh.position.set(cx, 0, cz);
    mesh.rotation.y = rotY;
    mesh.castShadow = shadowsEnabled;
    mesh.receiveShadow = true;
    root.add(mesh);
    registerShootable(mesh, mats.concreteWall);

    if (withHazardTop) {
      const cap = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.28, 0.1, length - 0.06)),
        mats.hazardStripe
      );
      cap.position.set(cx, 1.09, cz);
      cap.rotation.y = rotY;
      root.add(cap);
    }

    addRotatedBoxCollider(cx, 0.54, cz, 0.72, 1.08, length, rotY);
  };

  const buildSandbagWall = (
    cx: number,
    cz: number,
    length: number,
    height: number,
    rotY: number
  ) => {
    const base = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.95, height, length)),
      mats.sandbagMat
    );
    base.position.set(cx, height * 0.5, cz);
    base.rotation.y = rotY;
    base.castShadow = shadowsEnabled;
    base.receiveShadow = true;
    root.add(base);
    registerShootable(base, mats.sandbagMat);

    // Top rounded sandbag course
    const topCourse = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.76, 0.28, length - 0.12)),
      mats.sandbagMat
    );
    topCourse.position.set(cx, height + 0.12, cz);
    topCourse.rotation.y = rotY;
    topCourse.castShadow = shadowsEnabled;
    root.add(topCourse);

    addRotatedBoxCollider(cx, (height + 0.24) * 0.5, cz, 0.96, height + 0.24, length, rotY);
  };

  const buildCrateStack = (
    cx: number,
    cy: number,
    cz: number,
    sx: number,
    sy: number,
    sz: number
  ) => {
    addSolidBlock(cx, cy + sy * 0.5, cz, sx, sy, sz, mats.woodCrate);
  };

  const buildChainFenceLine = (
    cx: number,
    cz: number,
    length: number,
    rotY: number,
    height = 3.1,
    withBarbedTop = true
  ) => {
    const grp = new THREE.Group();
    grp.position.set(cx, 0, cz);
    grp.rotation.y = rotY;

    const mesh = new THREE.Mesh(
      trackGeo(new THREE.PlaneGeometry(length, height)),
      mats.chainFence
    );
    mesh.position.y = height * 0.5;
    grp.add(mesh);

    const postCount = Math.max(2, Math.floor(length / 4.2) + 1);
    const cosF = Math.cos(rotY);
    const sinF = Math.sin(rotY);
    for (let i = 0; i < postCount; i++) {
      const px = -length * 0.5 + (i / (postCount - 1)) * length;
      trimDummy.position.set(cx + px * cosF, (height + 0.45) * 0.5, cz - px * sinF);
      trimDummy.rotation.set(0, rotY, 0);
      trimDummy.scale.set(1, height + 0.45, 1);
      trimDummy.updateMatrix();
      fencePostMatrices.push(trimDummy.matrix.clone());
    }

    trimDummy.position.set(cx, height, cz);
    trimDummy.rotation.set(0, rotY, Math.PI / 2);
    trimDummy.scale.set(1, length, 1);
    trimDummy.updateMatrix();
    fenceBarMatrices.push(trimDummy.matrix.clone());

    if (withBarbedTop) {
      const barb = new THREE.Mesh(
        trackGeo(new THREE.PlaneGeometry(length, 0.42)),
        mats.barbedWire
      );
      barb.position.y = height + 0.24;
      grp.add(barb);
    }

    root.add(grp);
    const totalFenceH = height + (withBarbedTop ? 0.4 : 0);
    addRotatedBoxCollider(cx, totalFenceH * 0.5, cz, length, totalFenceH, 0.45, rotY);
  };

  const buildMilitaryVehicle = (
    cx: number,
    cz: number,
    rotY: number,
    type: 'apc' | 'truck' | 'jeep'
  ) => {
    const grp = new THREE.Group();
    grp.position.set(cx, 0, cz);
    grp.rotation.y = rotY;

    if (type === 'apc') {
      // 8-wheel Armored Personnel Carrier
      const hullShape = new THREE.Shape();
      hullShape.moveTo(-3.1, 0.55);
      hullShape.lineTo(2.4, 0.55);
      hullShape.lineTo(3.25, 1.15);
      hullShape.lineTo(2.65, 2.05);
      hullShape.lineTo(-2.75, 2.05);
      hullShape.lineTo(-3.15, 1.45);
      hullShape.closePath();

      const hullGeo = trackGeo(
        new THREE.ExtrudeGeometry(hullShape, {
          depth: 2.5,
          bevelEnabled: true,
          bevelThickness: 0.06,
          bevelSize: 0.06,
          bevelSegments: 1,
        })
      );
      hullGeo.translate(0, 0, -1.25);
      hullGeo.rotateY(Math.PI / 2); // +X -> -Z forward
      const hull = new THREE.Mesh(hullGeo, mats.oliveArmor);
      hull.castShadow = shadowsEnabled;
      hull.receiveShadow = true;
      grp.add(hull);
      registerShootable(hull, mats.oliveArmor);

      // Roof turret + autocannon barrel
      const turret = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(0.65, 0.82, 0.52, 8)),
        mats.tanArmor
      );
      turret.position.set(0, 2.32, -0.35);
      turret.castShadow = shadowsEnabled;
      grp.add(turret);
      registerShootable(turret, mats.tanArmor);

      const cannon = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(0.065, 0.09, 2.1, 8)),
        mats.darkAnodized
      );
      cannon.rotation.x = Math.PI / 2;
      cannon.position.set(0, 2.38, -1.7);
      grp.add(cannon);

      // 8 Heavy Tires
      const wheelGeo = trackGeo(new THREE.CylinderGeometry(0.56, 0.56, 0.36, 12));
      wheelGeo.rotateZ(Math.PI / 2);
      for (const wx of [-1.22, 1.22]) {
        for (const wz of [-2.1, -0.7, 0.7, 2.1]) {
          const w = new THREE.Mesh(wheelGeo, mats.gripKnurl);
          w.position.set(wx, 0.56, wz);
          w.castShadow = shadowsEnabled;
          grp.add(w);
        }
      }
      addRotatedBoxCollider(cx, 1.15, cz, 2.8, 2.3, 6.4, rotY);
    } else if (type === 'jeep') {
      // Tactical 4x4 Light Recon Jeep
      const chassis = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(1.92, 0.34, 4.15)),
        mats.darkAnodized
      );
      chassis.position.set(0, 0.52, 0);
      grp.add(chassis);

      const body = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(1.96, 0.72, 4.05)),
        mats.oliveArmor
      );
      body.position.set(0, 0.96, 0);
      body.castShadow = shadowsEnabled;
      body.receiveShadow = true;
      grp.add(body);
      registerShootable(body, mats.oliveArmor);

      const hood = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(1.88, 0.36, 1.35)),
        mats.tanArmor
      );
      hood.position.set(0, 1.34, -1.25);
      hood.castShadow = shadowsEnabled;
      grp.add(hood);
      registerShootable(hood, mats.tanArmor);

      const windshield = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(1.78, 0.58, 0.1)),
        mats.architecturalGlass
      );
      windshield.position.set(0, 1.62, -0.45);
      windshield.rotation.x = -0.25;
      grp.add(windshield);

      // Roll cage & roof rack
      for (const rx of [-0.88, 0.88]) {
        const bar = new THREE.Mesh(
          trackGeo(new THREE.CylinderGeometry(0.055, 0.055, 1.0, 6)),
          mats.darkAnodized
        );
        bar.position.set(rx, 1.68, 1.35);
        grp.add(bar);
        const topRail = new THREE.Mesh(
          trackGeo(new THREE.CylinderGeometry(0.05, 0.05, 2.0, 6)),
          mats.darkAnodized
        );
        topRail.rotation.x = Math.PI / 2;
        topRail.position.set(rx, 2.12, 0.45);
        grp.add(topRail);
      }
      const canopyTop = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(1.84, 0.12, 2.1)),
        mats.camoCloth
      );
      canopyTop.position.set(0, 2.15, 0.48);
      canopyTop.castShadow = shadowsEnabled;
      grp.add(canopyTop);
      registerShootable(canopyTop, mats.camoCloth);

      // Spare tire on rear tailgate + whip antenna
      const wheelGeo = trackGeo(new THREE.CylinderGeometry(0.42, 0.42, 0.28, 12));
      wheelGeo.rotateZ(Math.PI / 2);
      for (const wx of [-0.96, 0.96]) {
        for (const wz of [-1.32, 1.32]) {
          const w = new THREE.Mesh(wheelGeo, mats.gripKnurl);
          w.position.set(wx, 0.42, wz);
          w.castShadow = shadowsEnabled;
          grp.add(w);
        }
      }
      const spare = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(0.38, 0.38, 0.24, 12)),
        mats.gripKnurl
      );
      spare.rotation.x = Math.PI / 2;
      spare.position.set(0, 1.04, 2.1);
      grp.add(spare);

      const antenna = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(0.015, 0.025, 1.9, 5)),
        mats.brushedGunmetal
      );
      antenna.position.set(-0.85, 2.2, 1.85);
      grp.add(antenna);

      addRotatedBoxCollider(cx, 1.1, cz, 2.15, 2.2, 4.3, rotY);
    } else {
      // Tactical Military Supply Truck
      const chassis = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(2.35, 0.45, 6.2)),
        mats.darkAnodized
      );
      chassis.position.set(0, 0.72, 0);
      grp.add(chassis);

      // Front Engine Hood & Cab
      const hood = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(2.2, 0.92, 1.55)),
        mats.tanArmor
      );
      hood.position.set(0, 1.35, -2.25);
      hood.castShadow = shadowsEnabled;
      grp.add(hood);
      registerShootable(hood, mats.tanArmor);

      const cab = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(2.28, 1.55, 1.45)),
        mats.tanArmor
      );
      cab.position.set(0, 1.72, -0.85);
      cab.castShadow = shadowsEnabled;
      grp.add(cab);
      registerShootable(cab, mats.tanArmor);

      const windshield = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(1.96, 0.58, 0.08)),
        mats.architecturalGlass
      );
      windshield.position.set(0, 2.02, -1.58);
      grp.add(windshield);

      // Rear Cargo Canopy
      const bed = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(2.42, 1.72, 3.2)),
        mats.oliveArmor
      );
      bed.position.set(0, 1.82, 1.48);
      bed.castShadow = shadowsEnabled;
      bed.receiveShadow = true;
      grp.add(bed);
      registerShootable(bed, mats.oliveArmor);

      // 6 Heavy Wheels
      const wheelGeo = trackGeo(new THREE.CylinderGeometry(0.52, 0.52, 0.34, 12));
      wheelGeo.rotateZ(Math.PI / 2);
      for (const wx of [-1.18, 1.18]) {
        for (const wz of [-2.1, 0.85, 2.2]) {
          const w = new THREE.Mesh(wheelGeo, mats.gripKnurl);
          w.position.set(wx, 0.52, wz);
          w.castShadow = shadowsEnabled;
          grp.add(w);
        }
      }
      addRotatedBoxCollider(cx, 1.32, cz, 2.6, 2.64, 6.2, rotY);
    }

    root.add(grp);
  };

  // Instanced Battlefield Trees (trunks + foliage cones batched into 2 InstancedMeshes for Low FPS!)
  const treePlacements: { x: number; y: number; z: number; scale: number; solid: boolean }[] = [];
  const addBattlefieldTree = (x: number, z: number, scale = 1.0, solid = true, y = 0) => {
    treePlacements.push({ x, y, z, scale, solid });
    if (solid) {
      addBoxCollider(x, y + 1.6 * scale, z, 0.8 * scale, 3.2 * scale, 0.8 * scale);
    }
  };

  // Interactive Sliding Blast Doors
  const buildSlidingDoor = (
    cx: number,
    cz: number,
    axis: 'x' | 'z',
    accentMat: THREE.Material
  ) => {
    const leafW = 3.2;
    const leafH = 3.7;
    const leafT = 0.26;
    const sx = axis === 'x' ? leafW : leafT;
    const sz = axis === 'z' ? leafW : leafT;

    const leftLeaf = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(sx, leafH, sz)),
      mats.corrugatedSteel
    );
    const rightLeaf = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(sx, leafH, sz)),
      mats.corrugatedSteel
    );

    const off = leafW * 0.5;
    leftLeaf.position.set(
      cx - (axis === 'x' ? off : 0),
      leafH * 0.5,
      cz - (axis === 'z' ? off : 0)
    );
    rightLeaf.position.set(
      cx + (axis === 'x' ? off : 0),
      leafH * 0.5,
      cz + (axis === 'z' ? off : 0)
    );
    leftLeaf.castShadow = shadowsEnabled;
    rightLeaf.castShadow = shadowsEnabled;
    leftLeaf.receiveShadow = true;
    rightLeaf.receiveShadow = true;
    root.add(leftLeaf, rightLeaf);
    registerShootable(leftLeaf, mats.corrugatedSteel);
    registerShootable(rightLeaf, mats.corrugatedSteel);

    const header = new THREE.Mesh(
      trackGeo(
        new THREE.BoxGeometry(
          axis === 'x' ? 6.6 : 0.95,
          0.28,
          axis === 'z' ? 6.6 : 0.95
        )
      ),
      accentMat
    );
    header.position.set(cx, leafH + 0.14, cz);
    root.add(header);

    const threshold = new THREE.Mesh(
      trackGeo(
        new THREE.BoxGeometry(
          axis === 'x' ? 6.4 : 0.75,
          0.03,
          axis === 'z' ? 6.4 : 0.75
        )
      ),
      mats.hazardStripe
    );
    threshold.position.set(cx, 0.015, cz);
    root.add(threshold);

    const col = addBoxCollider(
      cx,
      leafH * 0.5,
      cz,
      axis === 'x' ? 6.4 : 0.4,
      leafH,
      axis === 'z' ? 6.4 : 0.4,
      'door'
    );

    doors.push({
      leftLeaf,
      rightLeaf,
      center: new THREE.Vector3(cx, 1.8, cz),
      axis,
      collider: col,
      openFactor: 0,
      wasOpen: false,
    });
  };

  // --- 4B. MILITARY CARGO & OUTPOST BUILDERS (Open Containers, Forklift, Loading Bay, Tents, Camo Nets, Fuel Depot, Floodlights) ---
  const addAmmoCrateCluster = (cx: number, cy: number, cz: number, rotY = 0) => {
    const grp = new THREE.Group();
    grp.position.set(cx, cy, cz);
    grp.rotation.y = rotY;
    const pallet = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(1.5, 0.14, 1.3)),
      mats.woodCrate
    );
    pallet.position.y = 0.07;
    pallet.receiveShadow = true;
    grp.add(pallet);

    const boxA = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.68, 0.42, 0.52)),
      mats.ammoCrate
    );
    boxA.position.set(-0.34, 0.35, -0.22);
    boxA.castShadow = shadowsEnabled;
    grp.add(boxA);
    registerShootable(boxA, mats.ammoCrate);

    const boxB = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.68, 0.42, 0.52)),
      mats.ammoCrate
    );
    boxB.position.set(0.36, 0.35, 0.24);
    boxB.castShadow = shadowsEnabled;
    grp.add(boxB);
    registerShootable(boxB, mats.ammoCrate);

    const boxC = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.62, 0.38, 0.48)),
      mats.ammoCrate
    );
    boxC.position.set(-0.18, 0.75, 0.02);
    boxC.rotation.y = 0.18;
    boxC.castShadow = shadowsEnabled;
    grp.add(boxC);
    registerShootable(boxC, mats.ammoCrate);

    root.add(grp);
    addBoxCollider(cx, cy + 0.48, cz, 1.5, 0.96, 1.3);
  };

  // Walk-In Open-Door Shipping Container (solid side/back walls, floor, walk-on roof, visible cargo)
  const buildOpenContainer = (
    cx: number,
    cy: number,
    cz: number,
    rotY: number,
    paintMat: THREE.Material,
    openEnd: 1 | -1 = 1
  ) => {
    const w = 2.7;
    const h = 2.7;
    const l = 6.4;
    const wallT = 0.16;
    const floorH = 0.12;
    const roofH = 0.26;
    const grp = new THREE.Group();
    grp.position.set(cx, cy, cz);
    grp.rotation.y = rotY;

    // Walkable steel/wood floor
    const floor = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(w, floorH, l)),
      mats.diamondPlate
    );
    floor.position.y = floorH * 0.5;
    floor.receiveShadow = true;
    grp.add(floor);
    registerShootable(floor, mats.diamondPlate);

    // Solid Roof
    const roof = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(w, roofH, l)),
      paintMat
    );
    roof.position.y = h - roofH * 0.5;
    roof.castShadow = shadowsEnabled;
    roof.receiveShadow = true;
    grp.add(roof);
    registerShootable(roof, paintMat);

    // Left & Right corrugated side walls
    const sideGeo = trackGeo(new THREE.BoxGeometry(wallT, h - floorH - roofH, l));
    for (const sx of [-w * 0.5 + wallT * 0.5, w * 0.5 - wallT * 0.5]) {
      const side = new THREE.Mesh(sideGeo, paintMat);
      side.position.set(sx, floorH + (h - floorH - roofH) * 0.5, 0);
      side.castShadow = shadowsEnabled;
      side.receiveShadow = true;
      grp.add(side);
      registerShootable(side, paintMat);
    }

    // Closed back wall
    const backZ = -openEnd * (l * 0.5 - wallT * 0.5);
    const backWall = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(w - wallT * 2, h - floorH - roofH, wallT)),
      paintMat
    );
    backWall.position.set(0, floorH + (h - floorH - roofH) * 0.5, backZ);
    backWall.castShadow = shadowsEnabled;
    backWall.receiveShadow = true;
    grp.add(backWall);
    registerShootable(backWall, paintMat);

    // Corner structural posts
    const postGeo = trackGeo(new THREE.BoxGeometry(0.16, h, 0.16));
    for (const px of [-w * 0.48, w * 0.48]) {
      for (const pz of [-l * 0.48, l * 0.48]) {
        const post = new THREE.Mesh(postGeo, mats.darkAnodized);
        post.position.set(px, h * 0.5, pz);
        grp.add(post);
      }
    }

    // Swung-open double steel cargo doors at openEnd (angled 125 deg outward so entry stays clear)
    const doorEndZ = openEnd * (l * 0.5);
    const leafW = (w - 0.34) * 0.5;
    const leafGeo = trackGeo(new THREE.BoxGeometry(leafW, h - 0.24, 0.1));
    for (const sideSign of [-1, 1] as const) {
      const pivot = new THREE.Group();
      pivot.position.set(sideSign * (w * 0.5 - 0.14), h * 0.5, doorEndZ);
      pivot.rotation.y = sideSign * openEnd * 2.15;
      const leaf = new THREE.Mesh(leafGeo, paintMat);
      leaf.position.x = -sideSign * leafW * 0.5;
      leaf.castShadow = shadowsEnabled;
      pivot.add(leaf);
      registerShootable(leaf, paintMat);
      grp.add(pivot);
    }

    // Interior Cargo inside back half (wooden supply crate + military ammo cases)
    const innerCrate = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(1.15, 1.05, 1.25)),
      mats.woodCrate
    );
    innerCrate.position.set(-0.42, floorH + 0.525, -openEnd * 1.85);
    innerCrate.castShadow = shadowsEnabled;
    innerCrate.receiveShadow = true;
    grp.add(innerCrate);
    registerShootable(innerCrate, mats.woodCrate);

    const innerAmmo = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.85, 0.65, 0.95)),
      mats.ammoCrate
    );
    innerAmmo.position.set(0.56, floorH + 0.325, -openEnd * 1.45);
    innerAmmo.castShadow = shadowsEnabled;
    grp.add(innerAmmo);
    registerShootable(innerAmmo, mats.ammoCrate);

    root.add(grp);

    // Axis-aligned world colliders matching rotation (0 or PI/2)
    const rotated = Math.abs(Math.sin(rotY)) > 0.7;
    const cosR = Math.round(Math.cos(rotY));
    const sinR = Math.round(Math.sin(rotY));
    const toWorld = (lx: number, lz: number): [number, number] => [
      cx + lx * cosR + lz * sinR,
      cz - lx * sinR + lz * cosR,
    ];

    // Floor & Roof colliders
    addRotatedBoxCollider(cx, cy + floorH * 0.5, cz, w, floorH, l, rotY);
    addRotatedBoxCollider(cx, cy + h - roofH * 0.5, cz, w, roofH, l, rotY);

    // Thickened Left & Right Wall colliders (0.34m thick so zero wall tunneling)
    for (const lx of [-w * 0.5 + 0.16, w * 0.5 - 0.16]) {
      addRotatedBoxCollider(cx, cy + h * 0.5, cz, 0.34, h, l, rotY, lx, 0);
    }

    // Back Wall collider
    addRotatedBoxCollider(cx, cy + h * 0.5, cz, w, h, 0.36, rotY, 0, backZ);

    // Open Cargo Door leaf colliders so players cannot walk through swung-open steel doors
    for (const sideSign of [-1, 1] as const) {
      const doorWorldYaw = rotY + sideSign * openEnd * 2.15;
      const hingeX = cx + sideSign * (w * 0.5 - 0.14) * cosR + doorEndZ * sinR;
      const hingeZ = cz - sideSign * (w * 0.5 - 0.14) * sinR + doorEndZ * cosR;
      addRotatedBoxCollider(
        hingeX,
        cy + h * 0.5,
        hingeZ,
        leafW,
        h - 0.24,
        0.28,
        doorWorldYaw,
        -sideSign * leafW * 0.5,
        0
      );
    }

    // Interior cargo colliders matching both innerCrate & innerAmmo
    addRotatedBoxCollider(cx, cy + floorH + 0.525, cz, 1.25, 1.05, 1.35, rotY, -0.42, -openEnd * 1.85);
    addRotatedBoxCollider(cx, cy + floorH + 0.325, cz, 0.95, 0.65, 1.05, rotY, 0.56, -openEnd * 1.45);
  };

  const buildForklift = (cx: number, cz: number, rotY: number) => {
    const grp = new THREE.Group();
    grp.position.set(cx, 0, cz);
    grp.rotation.y = rotY;

    const body = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(1.42, 0.85, 2.25)),
      mats.oliveArmor
    );
    body.position.set(0, 0.72, 0.15);
    body.castShadow = shadowsEnabled;
    body.receiveShadow = true;
    grp.add(body);
    registerShootable(body, mats.oliveArmor);

    const counterWeight = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(1.44, 0.92, 0.65)),
      mats.hazardStripe
    );
    counterWeight.position.set(0, 0.76, 1.18);
    grp.add(counterWeight);

    // ROPS overhead cage
    for (const px of [-0.58, 0.58]) {
      for (const pz of [-0.45, 0.72]) {
        const pillar = new THREE.Mesh(
          trackGeo(new THREE.CylinderGeometry(0.045, 0.045, 1.28, 6)),
          mats.darkAnodized
        );
        pillar.position.set(px, 1.74, pz);
        grp.add(pillar);
      }
    }
    const roof = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(1.26, 0.08, 1.32)),
      mats.darkAnodized
    );
    roof.position.set(0, 2.38, 0.14);
    grp.add(roof);

    // Twin vertical masts + forks carrying ammo pallet
    for (const mx of [-0.46, 0.46]) {
      const mast = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.14, 2.75, 0.16)),
        mats.darkAnodized
      );
      mast.position.set(mx, 1.48, -1.08);
      mast.castShadow = shadowsEnabled;
      grp.add(mast);

      const fork = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.12, 0.06, 1.25)),
        mats.titaniumTrim
      );
      fork.position.set(mx * 0.8, 0.34, -1.72);
      grp.add(fork);
    }

    const carriedCrate = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(1.18, 0.82, 1.05)),
      mats.ammoCrate
    );
    carriedCrate.position.set(0, 0.78, -1.74);
    carriedCrate.castShadow = shadowsEnabled;
    grp.add(carriedCrate);
    registerShootable(carriedCrate, mats.ammoCrate);

    const wheelGeo = trackGeo(new THREE.CylinderGeometry(0.32, 0.32, 0.24, 10));
    wheelGeo.rotateZ(Math.PI / 2);
    for (const wx of [-0.72, 0.72]) {
      for (const wz of [-0.72, 0.85]) {
        const w = new THREE.Mesh(wheelGeo, mats.gripKnurl);
        w.position.set(wx, 0.32, wz);
        grp.add(w);
      }
    }

    root.add(grp);
    addRotatedBoxCollider(cx, 1.18, cz, 1.65, 2.36, 3.85, rotY, 0, -0.32);
  };

  const buildFloodlightTower = (cx: number, cz: number, rotY: number) => {
    const grp = new THREE.Group();
    grp.position.set(cx, 0, cz);
    grp.rotation.y = rotY;

    const base = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(1.2, 0.55, 1.2)),
      mats.concreteWall
    );
    base.position.y = 0.275;
    grp.add(base);

    const pole = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.12, 0.22, 9.2, 8)),
      mats.darkAnodized
    );
    pole.position.y = 4.9;
    pole.castShadow = shadowsEnabled;
    grp.add(pole);

    const crossBar = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(2.3, 0.14, 0.18)),
      mats.darkAnodized
    );
    crossBar.position.y = 9.45;
    grp.add(crossBar);

    for (const lx of [-0.8, 0, 0.8]) {
      const pod = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.48, 0.34, 0.28)),
        mats.brushedGunmetal
      );
      pod.position.set(lx, 9.52, 0.16);
      pod.rotation.x = 0.38;
      grp.add(pod);

      const lens = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.38, 0.24, 0.04)),
        warmFixtureMat
      );
      lens.position.set(lx, 9.47, 0.29);
      lens.rotation.x = 0.38;
      grp.add(lens);
    }

    root.add(grp);
    addBoxCollider(cx, 1.5, cz, 1.25, 3.0, 1.25);
  };

  const buildCamoCanopy = (
    cx: number,
    cz: number,
    sx: number,
    sz: number,
    h = 3.7,
    rotY = 0
  ) => {
    const grp = new THREE.Group();
    grp.position.set(cx, 0, cz);
    grp.rotation.y = rotY;

    const postGeo = trackGeo(new THREE.CylinderGeometry(0.08, 0.09, h, 6));
    for (const px of [-sx * 0.46, sx * 0.46]) {
      for (const pz of [-sz * 0.46, sz * 0.46]) {
        const post = new THREE.Mesh(postGeo, mats.darkAnodized);
        post.position.set(px, h * 0.5, pz);
        grp.add(post);
      }
    }

    const net = new THREE.Mesh(
      trackGeo(new THREE.PlaneGeometry(sx, sz, 4, 4)),
      mats.camoNet
    );
    net.rotation.x = -Math.PI / 2;
    net.position.y = h;
    // Slight natural central sag
    const pAttr = net.geometry.attributes.position;
    for (let i = 0; i < pAttr.count; i++) {
      const vx = pAttr.getX(i);
      const vy = pAttr.getY(i);
      const edgeDist =
        (1 - Math.abs(vx) / (sx * 0.5)) * (1 - Math.abs(vy) / (sz * 0.5));
      pAttr.setZ(i, -edgeDist * 0.28);
    }
    net.geometry.computeVertexNormals();
    grp.add(net);
    root.add(grp);
  };

  const buildMilitaryTent = (
    cx: number,
    cz: number,
    rotY: number,
    tag: string
  ) => {
    const w = 6.0;
    const l = 8.4;
    const wallH = 2.1;
    const ridgeH = 3.45;
    const grp = new THREE.Group();
    grp.position.set(cx, 0, cz);
    grp.rotation.y = rotY;

    // Ground mat
    const floor = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(w - 0.3, 0.05, l - 0.2)),
      mats.concreteFloor
    );
    floor.position.y = 0.025;
    floor.receiveShadow = true;
    grp.add(floor);

    // Side canvas walls
    const sideWallGeo = trackGeo(new THREE.BoxGeometry(0.14, wallH, l));
    for (const sx of [-w * 0.5 + 0.07, w * 0.5 - 0.07]) {
      const sw = new THREE.Mesh(sideWallGeo, mats.camoCloth);
      sw.position.set(sx, wallH * 0.5, 0);
      sw.castShadow = shadowsEnabled;
      sw.receiveShadow = true;
      grp.add(sw);
      registerShootable(sw, mats.camoCloth);
    }

    // Pitched canvas roof slopes
    const slopeLen = Math.hypot(w * 0.5 + 0.15, ridgeH - wallH);
    const slopeAng = Math.atan2(ridgeH - wallH, w * 0.5);
    const roofGeo = trackGeo(new THREE.BoxGeometry(slopeLen, 0.1, l + 0.4));
    for (const sideSign of [-1, 1] as const) {
      const rMesh = new THREE.Mesh(roofGeo, mats.camoCloth);
      rMesh.position.set(sideSign * w * 0.25, (wallH + ridgeH) * 0.5, 0);
      rMesh.rotation.z = -sideSign * slopeAng;
      rMesh.castShadow = shadowsEnabled;
      rMesh.receiveShadow = true;
      grp.add(rMesh);
      registerShootable(rMesh, mats.camoCloth);
    }

    // Interior Tactical Command Table + Radio Equipment
    const table = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(1.4, 0.86, 2.6)),
      mats.woodCrate
    );
    table.position.set(0.85, 0.43, 0);
    table.castShadow = shadowsEnabled;
    grp.add(table);
    registerShootable(table, mats.woodCrate);

    const radioBox = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.5, 0.36, 0.6)),
      mats.darkAnodized
    );
    radioBox.position.set(0.95, 1.04, -0.5);
    grp.add(radioBox);
    const screen = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.06, 0.24, 0.42)),
      cyanEmissiveMat
    );
    screen.position.set(0.7, 1.06, -0.5);
    grp.add(screen);

    root.add(grp);

    for (const lx of [-w * 0.5 + 0.12, w * 0.5 - 0.12]) {
      addRotatedBoxCollider(cx, (wallH + 0.8) * 0.5, cz, 0.36, wallH + 0.8, l, rotY, lx, 0);
    }
    addRotatedBoxCollider(cx, ridgeH - 0.3, cz, w, 0.8, l, rotY);
    addRotatedBoxCollider(cx, 0.45, cz, 1.45, 0.9, 2.65, rotY, 0.85, 0);
    addSignPanel(tag, 'FIELD COMMAND', '#84cc16', cx, 2.5, cz, rotY, 2.4, 0.55);
  };

  const buildLoadingWarehouse = (cx: number, cz: number) => {
    const hw = 6.0; // 12m wide (x: cx-6..cx+6)
    const hd = 6.0; // 12m deep (z: cz-6..cz+6)
    const h = 4.6;
    addRoadSurface(cx, cz, hw * 2 - 0.2, hd * 2 - 0.2, mats.concreteFloor, 0.016);

    // West solid wall
    addSolidBlock(cx - hw, h * 0.5, cz, 0.5, h, hd * 2, mats.corrugatedSteel);
    // North solid wall
    addSolidBlock(cx, h * 0.5, cz - hd, hw * 2, h, 0.5, mats.corrugatedSteel);
    // South wall with 2.8m personnel door
    addSolidBlock(cx - 3.7, h * 0.5, cz + hd, 4.6, h, 0.5, mats.corrugatedSteel);
    addSolidBlock(cx + 3.7, h * 0.5, cz + hd, 4.6, h, 0.5, mats.corrugatedSteel);
    addSolidBlock(cx, 3.85, cz + hd, 2.8, 1.5, 0.5, mats.corrugatedSteel);
    // East facade with 5.4m open loading bay
    addSolidBlock(cx + hw, h * 0.5, cz - 4.35, 0.5, h, 3.3, mats.corrugatedSteel);
    addSolidBlock(cx + hw, h * 0.5, cz + 4.35, 0.5, h, 3.3, mats.corrugatedSteel);
    addSolidBlock(cx + hw, 4.0, cz, 0.5, 1.2, 5.4, mats.rustOrangeArmor);

    // Solid Roof + Camo Net Awning over East Loading Dock
    addSolidBlock(cx, h + 0.18, cz, hw * 2 + 0.8, 0.36, hd * 2 + 0.8, mats.corrugatedSteel);
    buildCamoCanopy(cx + hw + 2.8, cz, 5.2, 7.6, 3.8, 0);

    // Interior cargo pallets & ammo
    addAmmoCrateCluster(cx - 3.2, 0, cz - 3.0, 0.2);
    buildCrateStack(cx - 3.2, 0, cz + 2.8, 1.8, 1.4, 1.8);
    addSignPanel('DEPOT BAY 03', 'CARGO LOADING DOCK', '#f59e0b', cx + hw + 0.35, 3.9, cz, Math.PI / 2, 3.6, 0.85);
  };

  const buildFuelDepot = (cx: number, cz: number) => {
    // Concrete containment bund pad + sandbag perimeter matching reference Fuel Depot
    addRoadSurface(cx, cz, 15.6, 10.6, mats.concreteFloor, 0.02);
    buildSandbagWall(cx, cz - 5.1, 15.0, 0.9, Math.PI / 2);
    buildSandbagWall(cx, cz + 5.1, 15.0, 0.9, Math.PI / 2);
    buildJerseyBarrier(cx - 7.5, cz, 9.6, 0, true);

    // 3 Vertical White Cylindrical Fuel Storage Tanks with Hazard Bands & Steel Manifold Piping
    const tankGeo = trackGeo(new THREE.CylinderGeometry(1.75, 1.82, 4.4, 16));
    const capGeo = trackGeo(new THREE.ConeGeometry(1.78, 0.55, 16));
    const bandGeoTank = trackGeo(new THREE.CylinderGeometry(1.78, 1.78, 0.36, 16));
    for (const tx of [cx - 4.4, cx, cx + 4.4]) {
      const tank = new THREE.Mesh(tankGeo, mats.arcticWhiteArmor);
      tank.position.set(tx, 2.2, cz);
      tank.castShadow = shadowsEnabled;
      tank.receiveShadow = true;
      root.add(tank);
      registerShootable(tank, mats.arcticWhiteArmor);

      const cap = new THREE.Mesh(capGeo, mats.brushedGunmetal);
      cap.position.set(tx, 4.67, cz);
      root.add(cap);

      const stripe = new THREE.Mesh(bandGeoTank, mats.hazardStripe);
      stripe.position.set(tx, 3.35, cz);
      root.add(stripe);

      addBoxCollider(tx, 2.3, cz, 3.6, 4.6, 3.6);
    }

    // Interconnecting overhead fuel manifold pipe & pump box
    const pipe = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.14, 0.14, 9.6, 8)),
      mats.darkAnodized
    );
    pipe.rotation.z = Math.PI / 2;
    pipe.position.set(cx, 1.15, cz + 2.35);
    root.add(pipe);
    addSolidBlock(cx - 5.2, 0.65, cz + 2.5, 1.2, 1.3, 1.2, mats.rustOrangeArmor);

    addSignPanel('FUEL DEPOT', 'AVIATION JP-8 // FLAMMABLE', '#ef4444', cx, 2.2, cz - 5.55, Math.PI, 4.2, 0.85);
  };

  const buildDragonTeethRow = (
    startX: number,
    startZ: number,
    stepX: number,
    stepZ: number,
    count: number
  ) => {
    const toothGeo = trackGeo(new THREE.CylinderGeometry(0.08, 0.46, 0.96, 4));
    for (let i = 0; i < count; i++) {
      const tx = startX + i * stepX;
      const tz = startZ + i * stepZ;
      const tooth = new THREE.Mesh(toothGeo, mats.concreteWall);
      tooth.position.set(tx, 0.48, tz);
      tooth.rotation.y = Math.PI / 4;
      tooth.castShadow = shadowsEnabled;
      tooth.receiveShadow = true;
      root.add(tooth);
      registerShootable(tooth, mats.concreteWall);
      addBoxCollider(tx, 0.48, tz, 0.85, 0.96, 0.85);
    }
  };

  const buildBarbedWireBarrier = (cx: number, cz: number, length: number, rotY: number) => {
    const grp = new THREE.Group();
    grp.position.set(cx, 0, cz);
    grp.rotation.y = rotY;
    const wire = new THREE.Mesh(
      trackGeo(new THREE.PlaneGeometry(length, 0.95)),
      mats.barbedWire
    );
    wire.position.y = 0.55;
    grp.add(wire);
    const wireCross = new THREE.Mesh(
      trackGeo(new THREE.PlaneGeometry(length, 0.95)),
      mats.barbedWire
    );
    wireCross.position.y = 0.55;
    wireCross.rotation.x = 0.55;
    grp.add(wireCross);
    for (const sx of [-length * 0.48, 0, length * 0.48]) {
      const stake = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(0.04, 0.05, 1.05, 6)),
        mats.darkAnodized
      );
      stake.position.set(sx, 0.525, 0);
      grp.add(stake);
    }
    root.add(grp);
    addRotatedBoxCollider(cx, 0.52, cz, length, 1.04, 0.65, rotY);
  };

  // --- 5. ZONE 1: SUBSTANTIALLY EXPANDED WEST CONTAINER DEPOT & LOGISTICS YARD (x: -92..-22, z: -60..+60) ---
  // Row A (East inner lane x = -30): clean flanking cover facing Central Highway (clear of z=0 & z=±54 roads)
  buildShippingContainer(-30, 0, 12, 0, mats.containerTan);
  buildShippingContainer(-30, 0, 23, 0, mats.containerOlive);
  buildOpenContainer(-30, 0, 34, 0, mats.containerRed, 1);
  buildShippingContainer(-30, 0, -12, 0, mats.containerRed);
  buildShippingContainer(-30, 0, -23, 0, mats.containerBlue);
  buildOpenContainer(-30, 0, -34, 0, mats.containerOrange, 1);
  buildShippingContainer(-31, 0, -45, Math.PI / 2, mats.containerTan);

  // Row B (x = -41): Climbable South 2-Tier Combat Complex + North Storage Row
  buildShippingContainer(-41, 0, 10.5, Math.PI / 2, mats.containerBrown);
  buildShippingContainer(-41, 0, 22, 0, mats.containerBlue);
  buildShippingContainer(-41, 2.7, 22, 0, mats.containerOrange);
  buildShippingContainer(-41, 0, 34, 0, mats.containerGrey);
  buildOpenContainer(-41, 0, -10.5, 0, mats.containerOlive, 1);
  buildShippingContainer(-41, 0, -23, 0, mats.containerRed);
  buildShippingContainer(-41, 2.7, -23, 0, mats.containerBlue);
  buildShippingContainer(-41, 0, -35, Math.PI / 2, mats.containerOrange);
  buildShippingContainer(-42, 0, -45, Math.PI / 2, mats.containerGrey);
  buildShippingContainer(-42, 2.7, -45, Math.PI / 2, mats.containerOlive);

  // Row C (x = -52): Central Double-Stacked Logistics Spine
  buildShippingContainer(-51, 0, 10, Math.PI / 2, mats.containerGrey);
  buildShippingContainer(-51, 2.7, 10, Math.PI / 2, mats.containerBrown);
  buildShippingContainer(-50, 0, 22, 0, mats.containerBrown);
  buildShippingContainer(-50, 2.7, 22, 0, mats.containerTan);
  buildShippingContainer(-49, 0, 32, Math.PI / 2, mats.containerOlive);
  buildShippingContainer(-51, 0, 41, 0, mats.containerBrown);
  buildShippingContainer(-51, 2.7, 41, 0, mats.containerBlue);
  buildShippingContainer(-52, 0, -11, 0, mats.containerBlue);
  buildShippingContainer(-53, 0, -24, Math.PI / 2, mats.containerRed);
  buildShippingContainer(-53, 2.7, -24, Math.PI / 2, mats.containerTan);
  buildShippingContainer(-54, 0, -45, Math.PI / 2, mats.containerBrown);

  // Row D (x = -63): Deep Storage Rows + Walk-In Cargo Containers
  buildOpenContainer(-62, 0, 11, 0, mats.containerTan, 1);
  buildOpenContainer(-61, 0, 22, 0, mats.containerGrey, -1);
  buildOpenContainer(-63, 0, 40, 0, mats.containerRed, -1);
  buildShippingContainer(-63, 0, 29, 0, mats.containerOlive);
  buildShippingContainer(-63, 2.7, 29, 0, mats.containerRed);
  buildShippingContainer(-64, 0, -11, 0, mats.containerOlive);
  buildShippingContainer(-64, 0, -22, 0, mats.containerGrey);
  buildShippingContainer(-64, 2.7, -22, 0, mats.containerOrange);
  buildOpenContainer(-64, 0, -34, 0, mats.containerBlue, 1);

  // Row E (x = -73): West Outer Container Flank
  buildShippingContainer(-73, 0, 11, 0, mats.containerRed);
  buildShippingContainer(-73, 0, 44, Math.PI / 2, mats.containerBlue);
  buildShippingContainer(-73, 0, -11, 0, mats.containerBrown);
  buildShippingContainer(-73, 0, -45, Math.PI / 2, mats.containerOlive);

  // Climbable Steel Stairs, Catwalks & Crate-Steps linking Container Roofs (y = 2.7 & y = 5.4)
  addSolidBlock(-38.2, 2.55, 22, 2.6, 0.3, 4.6, mats.diamondPlate);
  buildRamp(-37, -31.5, 20.5, 23.5, 2.7, 0, 'x', mats.diamondPlate, true);
  addSolidBlock(-38.2, 2.55, 16.0, 2.6, 0.3, 7.6, mats.diamondPlate);
  addSolidBlock(-41.0, 2.55, 13.0, 3.0, 0.3, 2.6, mats.diamondPlate);
  buildRamp(-42.2, -39.8, 13.0, 18.8, 2.7, 5.4, 'z', mats.diamondPlate, true);
  addSolidBlock(-45.5, 5.25, 22, 6.2, 0.3, 3.2, mats.diamondPlate);
  buildGuardRail(-45.5, 5.4, 23.55, 6.0, 'x');
  buildGuardRail(-45.5, 5.4, 20.45, 6.0, 'x');
  buildCrateStack(-55.2, 0, 22, 1.5, 1.15, 1.5);
  buildCrateStack(-53.2, 0, 22, 1.5, 2.0, 1.5);
  buildCrateStack(-46.5, 0, 10, 1.4, 1.15, 1.4);
  buildCrateStack(-48.0, 0, 10, 1.4, 2.0, 1.4);

  // North Container Staircase onto (-41, 2.7, -23)
  addSolidBlock(-38.2, 2.55, -23, 2.6, 0.3, 4.4, mats.diamondPlate);
  buildRamp(-37, -31.5, -24.4, -21.6, 2.7, 0, 'x', mats.diamondPlate, true);
  buildCrateStack(-58.2, 0, -21.5, 1.8, 0.9, 1.8);
  buildCrateStack(-56.8, 0, -21.5, 1.8, 1.8, 1.8);

  // West Supply Logistics: 2 Loading Warehouses, 3 Forklifts, 3 Supply Trucks & Ammo/Pallet Clusters
  buildLoadingWarehouse(-84, -32);
  buildLoadingWarehouse(-84, 32);
  buildForklift(-58, -36, -0.55);
  buildForklift(-36, 30, 0.72);
  buildForklift(-70, 17, -1.2);
  buildMilitaryVehicle(-73, 22, 0.08, 'truck');
  buildMilitaryVehicle(-69, -18, Math.PI - 0.18, 'truck');
  buildMilitaryVehicle(-35, -49, Math.PI * 0.48, 'truck');
  addAmmoCrateCluster(-59.5, 0, -31.5, 0.35);
  addAmmoCrateCluster(-58.5, 0, 15.5, -0.2);
  addAmmoCrateCluster(-46.5, 0, 37, 0.15);
  addAmmoCrateCluster(-69, 0, 34, 0.4);
  addAmmoCrateCluster(-69, 0, -28, -0.35);
  addAmmoCrateCluster(-35, 0, -16, 0.2);
  buildCrateStack(-36, 0, -3.5, 1.5, 1.2, 1.5);
  buildCrateStack(-54, 0, -15.5, 1.7, 1.35, 1.7);
  buildCrateStack(-69, 0, 48, 1.8, 1.3, 1.8);
  buildCrateStack(-45, 0, 47, 1.8, 1.35, 1.8);

  // Prominent Red Steel Overhead Gantry Crane spanning West Yard Crossroad (reference image focal landmark!)
  const buildContainerGantryCrane = (gx: number, gz: number) => {
    const legH = 10.6;
    const spanZ = 15.6; // Legs sit at gz ± 7.8 (completely clear of z = -5.5..+5.5 road!)
    const spanX = 9.4;
    for (const lx of [gx - spanX * 0.5, gx + spanX * 0.5]) {
      for (const lz of [gz - spanZ * 0.5, gz + spanZ * 0.5]) {
        addSolidBlock(lx, legH * 0.5, lz, 0.85, legH, 0.85, mats.containerRed);
        addSolidBlock(lx, 0.55, lz, 1.45, 1.1, 1.45, mats.hazardStripe);
      }
      // Side longitudinal steel beams tying North-South crane legs together
      addDecorMesh(lx, legH + 0.45, gz, 0.9, 0.95, spanZ + 2.4, mats.containerRed, shadowsEnabled);
    }
    // Twin Main Overhead Bridge Girders + Trolley Cabin + Suspended Spreader Frame
    addDecorMesh(gx - 2.6, legH + 1.05, gz, 0.85, 1.1, spanZ + 4.8, mats.containerRed, shadowsEnabled);
    addDecorMesh(gx + 2.6, legH + 1.05, gz, 0.85, 1.1, spanZ + 4.8, mats.containerRed, shadowsEnabled);
    addDecorMesh(gx, legH + 1.35, gz - 2.2, 6.2, 0.9, 2.4, mats.rustOrangeArmor, false);
    addDecorMesh(gx, legH - 1.2, gz - 2.2, 2.5, 0.55, 5.4, mats.hazardStripe, false);
    for (const cx of [gx - 1.0, gx + 1.0]) {
      for (const cz of [gz - 4.2, gz - 0.2]) {
        addDecorMesh(cx, legH - 0.1, cz, 0.08, 2.2, 0.08, mats.darkAnodized, false);
      }
    }
  };
  buildContainerGantryCrane(-52, 0);

  // Yard Perimeter Fencing, Floodlight Towers, Checkpoints & Warning Signage
  buildSandbagWall(-24, 15, 4.8, 1.05, 0);
  buildSandbagWall(-24, -15, 4.8, 1.05, 0);
  buildJerseyBarrier(-23.5, 8.5, 3.8, 0, true);
  buildJerseyBarrier(-23.5, -8.5, 3.8, 0, true);
  buildChainFenceLine(-91, -30, 38, Math.PI / 2);
  buildChainFenceLine(-91, 30, 38, Math.PI / 2);
  buildFloodlightTower(-87, -56, Math.PI * 0.25);
  buildFloodlightTower(-87, 56, Math.PI * 0.75);
  buildFloodlightTower(-23, -50, -Math.PI * 0.25);
  buildFloodlightTower(-23, 50, -Math.PI * 0.75);
  addSignPanel('SECTOR 01 // CARGO DEPOT', 'CONTAINERS & GANTRY BAY', '#f59e0b', -25, 3.2, -14.8, Math.PI / 2);

  // --- 6. ZONE 2: MILITARY BASE, WAREHOUSES, HELIPAD OPS, RADAR STATION & MILITARY CAMP ---
  const buildWarehouse = (
    cx: number,
    cz: number,
    tag: string,
    subTag: string,
    accentMat: THREE.Material,
    accentHex: string
  ) => {
    const hw = 13.0; // X half-width (26m wide)
    const hd = 14.0; // Z half-depth (28m deep)
    const h = 6.4;

    // Concrete warehouse interior slab
    addRoadSurface(cx, cz, hw * 2 - 0.4, hd * 2 - 0.4, mats.concreteFloor, 0.016);

    // West Facade (x = cx - hw) with 6.6m sliding bay doorway at center
    addSolidBlock(cx - hw, h * 0.5, cz - 8.75, 0.7, h, 10.5, mats.corrugatedSteel);
    addSolidBlock(cx - hw, h * 0.5, cz + 8.75, 0.7, h, 10.5, mats.corrugatedSteel);
    addSolidBlock(cx - hw, 5.15, cz, 0.7, 2.5, 7.0, accentMat);
    buildSlidingDoor(cx - hw, cz, 'z', accentMat);

    // East Rear Wall (x = cx + hw) with center service doorway
    addSolidBlock(cx + hw, h * 0.5, cz - 8.5, 0.7, h, 11.0, mats.corrugatedSteel);
    addSolidBlock(cx + hw, h * 0.5, cz + 8.5, 0.7, h, 11.0, mats.corrugatedSteel);
    addSolidBlock(cx + hw, 5.15, cz, 0.7, 2.5, 6.0, mats.corrugatedSteel);

    // North & South Walls (with 6.6m sliding doorway facing Courtyard & open back doorway)
    const courtZ = cz > 0 ? cz - hd : cz + hd;
    const outerZ = cz > 0 ? cz + hd : cz - hd;

    addSolidBlock(cx - 8.25, h * 0.5, courtZ, 9.5, h, 0.7, mats.corrugatedSteel);
    addSolidBlock(cx + 8.25, h * 0.5, courtZ, 9.5, h, 0.7, mats.corrugatedSteel);
    addSolidBlock(cx, 5.15, courtZ, 7.0, 2.5, 0.7, accentMat);
    buildSlidingDoor(cx, courtZ, 'x', accentMat);

    addSolidBlock(cx - 8.0, h * 0.5, outerZ, 10.0, h, 0.7, mats.corrugatedSteel);
    addSolidBlock(cx + 8.0, h * 0.5, outerZ, 10.0, h, 0.7, mats.corrugatedSteel);
    addSolidBlock(cx, 5.15, outerZ, 6.0, 2.5, 0.7, mats.corrugatedSteel);

    // Structural Steel Corner Columns & Sloped Gable Roof (with 3 stepped colliders matching slopes!)
    for (const sx of [cx - hw, cx + hw]) {
      for (const sz of [cz - hd, cz + hd]) {
        addSolidBlock(sx, h * 0.5, sz, 1.0, h + 0.3, 1.0, mats.darkAnodized, false);
      }
    }
    const leftSlope = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(13.8, 0.35, hd * 2 + 1.2)),
      mats.corrugatedSteel
    );
    leftSlope.position.set(cx - 6.6, h + 0.85, cz);
    leftSlope.rotation.z = 0.14;
    leftSlope.castShadow = shadowsEnabled;
    leftSlope.receiveShadow = true;
    root.add(leftSlope);
    registerShootable(leftSlope, mats.corrugatedSteel);

    const rightSlope = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(13.8, 0.35, hd * 2 + 1.2)),
      mats.corrugatedSteel
    );
    rightSlope.position.set(cx + 6.6, h + 0.85, cz);
    rightSlope.rotation.z = -0.14;
    rightSlope.castShadow = shadowsEnabled;
    rightSlope.receiveShadow = true;
    root.add(rightSlope);
    registerShootable(rightSlope, mats.corrugatedSteel);

    // 3 stepped AABB colliders accurately tracking eaves -> ridge peak
    addBoxCollider(cx - 9.0, h + 0.25, cz, 8.8, 0.6, hd * 2 + 0.8);
    addBoxCollider(cx + 9.0, h + 0.25, cz, 8.8, 0.6, hd * 2 + 0.8);
    addBoxCollider(cx, h + 1.15, cz, 9.6, 1.1, hd * 2 + 0.8);

    // Interior Steel Loft Catwalk (y = 3.2m) along East wall + Climbable Steel Stairs
    addSolidBlock(cx + 8.6, 3.05, cz, 5.4, 0.3, 21.0, mats.diamondPlate);
    buildGuardRail(cx + 5.95, 3.2, cz, 20.6, 'z');
    buildRamp(cx + 2.2, cx + 6.0, cz - 7.8, cz - 5.2, 0, 3.2, 'x', mats.diamondPlate, true);

    // Interior Supply Crates, Ammo Cases & Tactical Cover
    buildCrateStack(cx - 4.5, 0, cz - 5.5, 2.0, 1.6, 2.0);
    buildCrateStack(cx - 4.5, 0, cz + 5.5, 2.2, 1.4, 2.2);
    buildCrateStack(cx + 8.2, 3.2, cz + 6.0, 1.6, 1.2, 1.6);
    addAmmoCrateCluster(cx - 8.5, 0, cz - 8.5, 0.25);

    addSignPanel(tag, subTag, accentHex, cx - hw - 0.42, 4.9, cz, -Math.PI / 2, 4.2, 1.0);
  };

  buildWarehouse(58, 30, 'ORDNANCE BAY 01', 'SOUTH HANGAR', mats.rustOrangeArmor, '#f59e0b');
  buildWarehouse(58, -30, 'LOGISTICS BAY 02', 'NORTH HANGAR', mats.cobaltArmor, '#38bdf8');

  // Tactical Helipad (H) Ops Building at (18, 0, 28) — CQC interior + Climbable Rooftop Helipad
  const buildHelipadOpsBuilding = (hx: number, hz: number) => {
    const hw = 7.0; // 14m x 14m footprint
    const hd = 7.0;
    const roofY = 3.6;
    addRoadSurface(hx, hz, hw * 2 - 0.2, hd * 2 - 0.2, mats.concreteFloor, 0.016);

    // 4 Concrete Perimeter Walls with 3 wide doorways (West, North, South) for multi-route CQC
    addSolidBlock(hx - hw + 0.25, roofY * 0.5, hz - 4.5, 0.5, roofY, 5.0, mats.concreteWall);
    addSolidBlock(hx - hw + 0.25, roofY * 0.5, hz + 4.5, 0.5, roofY, 5.0, mats.concreteWall);
    addSolidBlock(hx + hw - 0.25, roofY * 0.5, hz, 0.5, roofY, hd * 2, mats.concreteWall);
    addSolidBlock(hx - 4.5, roofY * 0.5, hz - hd + 0.25, 5.0, roofY, 0.5, mats.concreteWall);
    addSolidBlock(hx + 4.5, roofY * 0.5, hz - hd + 0.25, 5.0, roofY, 0.5, mats.concreteWall);
    addSolidBlock(hx - 4.5, roofY * 0.5, hz + hd - 0.25, 5.0, roofY, 0.5, mats.concreteWall);
    addSolidBlock(hx + 4.5, roofY * 0.5, hz + hd - 0.25, 5.0, roofY, 0.5, mats.concreteWall);

    // Solid Rooftop Helipad Deck (y = 3.2..3.6)
    addSolidBlock(hx, roofY - 0.2, hz, hw * 2 + 0.6, 0.4, hd * 2 + 0.6, mats.asphaltDeck);
    // Low parapet edge curbs + tactical HVAC units for rooftop cover (with opening on East stair side)
    addSolidBlock(hx, roofY + 0.42, hz - hd, hw * 2, 0.84, 0.35, mats.concreteWall);
    addSolidBlock(hx, roofY + 0.42, hz + hd, hw * 2, 0.84, 0.35, mats.concreteWall);
    addSolidBlock(hx - hw, roofY + 0.42, hz, 0.35, 0.84, hd * 2, mats.concreteWall);
    addSolidBlock(hx + hw, roofY + 0.42, hz + 3.2, 0.35, 0.84, 7.6, mats.concreteWall);
    addSolidBlock(hx + hw, roofY + 0.42, hz - 5.2, 0.35, 0.84, 3.6, mats.concreteWall);
    addSolidBlock(hx - 4.6, roofY + 0.55, hz - 4.6, 2.0, 1.1, 1.4, mats.brushedGunmetal);

    // Crisp Yellow Helipad Circle + "H" Decal Canvas on Roof
    const hc = document.createElement('canvas');
    hc.width = 512;
    hc.height = 512;
    const hctx = hc.getContext('2d')!;
    hctx.clearRect(0, 0, 512, 512);
    hctx.strokeStyle = '#eab308';
    hctx.lineWidth = 22;
    hctx.beginPath();
    hctx.arc(256, 256, 198, 0, Math.PI * 2);
    hctx.stroke();
    hctx.fillStyle = '#eab308';
    hctx.fillRect(156, 134, 44, 244);
    hctx.fillRect(312, 134, 44, 244);
    hctx.fillRect(156, 234, 200, 44);
    const hTex = trackTex(new THREE.CanvasTexture(hc));
    hTex.colorSpace = THREE.SRGBColorSpace;
    const hPad = new THREE.Mesh(
      trackGeo(new THREE.PlaneGeometry(10.8, 10.8)),
      trackMat(new THREE.MeshStandardMaterial({ map: hTex, transparent: true, roughness: 0.78 }))
    );
    hPad.rotation.x = -Math.PI / 2;
    hPad.position.set(hx, roofY + 0.02, hz);
    root.add(hPad);

    // Exterior Steel Staircase on East wall rising 0 -> 3.6m (x = hx+hw .. hx+hw+8.2)
    buildRamp(hx + hw, hx + hw + 8.2, hz - 3.3, hz - 0.7, roofY, 0, 'x', mats.diamondPlate, true);
    addAmmoCrateCluster(hx, 0, hz, 0.35);
    buildCamoCanopy(hx, hz - hd - 3.8, 7.6, 5.2, 3.5, 0);
    buildMilitaryVehicle(hx - 3.2, hz - hd - 3.8, -Math.PI * 0.42, 'jeep');
    addSignPanel('HELIPAD OPS', 'TACTICAL LZ & BRIEFING', '#eab308', hx - hw - 0.15, 2.8, hz + 4.4, -Math.PI / 2, 3.4, 0.75);
  };
  buildHelipadOpsBuilding(18, 28);

  // Playable Military Radar Station at (56, 0, -73) — climbable sandbag deck + white Geodesic Radome Sphere!
  const buildRadarStation = (rx: number, rz: number) => {
    const deckY = 3.8;
    const size = 10.6;
    addRoadSurface(rx, rz, size + 2.4, size + 2.4, mats.concreteFloor, 0.016);

    // Lower bunker pillars & concrete walls (open courtyard underneath with crates!)
    for (const px of [rx - 4.4, rx + 4.4]) {
      for (const pz of [rz - 4.4, rz + 4.4]) {
        addSolidBlock(px, (deckY - 0.4) * 0.5, pz, 1.3, deckY - 0.4, 1.3, mats.concreteWall);
      }
    }
    addSolidBlock(rx, deckY - 0.2, rz, size, 0.4, size, mats.diamondPlate);

    // Sandbag parapet cover around Radar Deck (clear entrance gap on West stair side)
    buildSandbagWall(rx, rz - 4.8, 8.6, 0.9, Math.PI / 2);
    buildSandbagWall(rx, rz + 4.8, 8.6, 0.9, Math.PI / 2);
    buildSandbagWall(rx + 4.8, rz, 8.6, 0.9, 0);
    // Elevate sandbag colliders & meshes? Wait — buildSandbagWall sits at y=0, so use solid olive armor parapet on deck!
    addSolidBlock(rx, deckY + 0.48, rz - 4.9, 9.8, 0.96, 0.4, mats.oliveArmor);
    addSolidBlock(rx, deckY + 0.48, rz + 4.9, 9.8, 0.96, 0.4, mats.oliveArmor);
    addSolidBlock(rx + 4.9, deckY + 0.48, rz, 0.4, 0.96, 9.8, mats.oliveArmor);

    // 4 Steel Struts supporting Elevated White Geodesic Radome Sphere above deck (clear walk/cover space below)
    for (const px of [rx - 2.2, rx + 2.2]) {
      for (const pz of [rz - 2.2, rz + 2.2]) {
        addSolidBlock(px, deckY + 1.9, pz, 0.42, 3.8, 0.42, mats.darkAnodized);
      }
    }
    addSolidBlock(rx, deckY + 3.9, rz, 5.4, 0.35, 5.4, mats.brushedGunmetal);

    const radome = new THREE.Mesh(
      trackGeo(new THREE.IcosahedronGeometry(3.45, 2)),
      mats.arcticWhiteArmor
    );
    radome.position.set(rx, deckY + 7.1, rz);
    radome.castShadow = shadowsEnabled;
    radome.receiveShadow = true;
    root.add(radome);
    registerShootable(radome, mats.arcticWhiteArmor);

    // Rotating Radar Dish Scanner beside radome
    const dishSpin = new THREE.Group();
    dishSpin.position.set(rx + 3.6, deckY + 4.2, rz - 3.6);
    const pole = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.18, 0.25, 2.2, 8)), mats.darkAnodized);
    pole.position.y = 1.1;
    const bar = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.6, 0.45, 0.22)), mats.cobaltArmor);
    bar.position.y = 2.3;
    dishSpin.add(pole, bar);
    root.add(dishSpin);
    animatedSpinners.push({ obj: dishSpin, speed: 1.1, axis: 'y' });

    // Wide West Climbable Stairs 0 -> 3.8m
    buildRamp(rx - size * 0.5 - 8.5, rx - size * 0.5, rz - 1.4, rz + 1.4, 0, deckY, 'x', mats.diamondPlate, true);
    addAmmoCrateCluster(rx, 0, rz, 0.2);
    addSignPanel('SECTOR 03 // RADAR ARRAY', 'EARLY WARNING STATION', '#38bdf8', rx - size * 0.5 - 0.12, 2.9, rz + 3.2, -Math.PI / 2, 3.8, 0.85);
  };
  buildRadarStation(56, -73);

  // Courtyard Medical Tent & Guardhouses (clear of z=-7..+7 Airfield Boulevard)
  buildMilitaryTent(36, 14, Math.PI / 2, 'BASE MEDICAL OPS');

  const buildGuardhouse = (cx: number, cz: number, doorFaceZ: -1 | 1) => {
    addSolidBlock(cx - 2.3, 1.65, cz, 0.4, 3.3, 4.8, mats.concreteWall);
    addSolidBlock(cx + 2.3, 1.65, cz, 0.4, 3.3, 4.8, mats.concreteWall);
    addSolidBlock(cx, 1.65, cz - doorFaceZ * 2.2, 4.6, 3.3, 0.4, mats.concreteWall);
    addSolidBlock(cx - 1.5, 1.65, cz + doorFaceZ * 2.2, 1.6, 3.3, 0.4, mats.concreteWall);
    addSolidBlock(cx, 3.45, cz, 5.2, 0.35, 5.4, mats.oliveArmor);
  };
  buildGuardhouse(36, -12, 1);

  // Base Chain-Link Security Fencing with Wide Open Airfield Gateways
  buildChainFenceLine(25, -42, 12, Math.PI / 2);
  buildChainFenceLine(25, 42, 12, Math.PI / 2);
  buildChainFenceLine(82, -28, 22, Math.PI / 2);
  buildChainFenceLine(82, 28, 22, Math.PI / 2);
  buildCamoCanopy(74, 13.5, 7.6, 8.6, 3.9, 0);

  // Military Vehicles across Camp, Courtyard & Highway
  buildMilitaryVehicle(37, -23, 0.45, 'apc');
  buildMilitaryVehicle(74, 13.5, -0.22, 'truck');
  buildMilitaryVehicle(42, -37, 0.55, 'jeep');
  buildMilitaryVehicle(-7, 17, 0.14, 'apc');
  buildMilitaryVehicle(7, -19, Math.PI - 0.12, 'truck');
  buildMilitaryVehicle(8.5, 42, -0.32, 'jeep');
  buildMilitaryVehicle(-8.5, -42, Math.PI - 0.32, 'jeep');
  buildMilitaryVehicle(9.5, 68, -0.1, 'truck');
  buildMilitaryVehicle(-9.5, -68, Math.PI + 0.1, 'truck');

  // --- 7. ZONE 3: CENTRAL CHECKPOINT, EXPANDED MILITARY CAMP, WATCHTOWERS, BARRIERS & TREES ---
  // Central Highway Checkpoint Bunker at (0, 0, 0) — blocks spawn-to-spawn sniping!
  addSolidBlock(0, 1.6, 0, 8.2, 3.2, 1.2, mats.concreteWall);
  addSolidBlock(-6.2, 2.0, -3.5, 0.75, 4.0, 4.5, mats.concreteWall);
  addSolidBlock(-6.2, 2.0, 3.5, 0.75, 4.0, 4.5, mats.concreteWall);
  addSolidBlock(6.2, 2.0, -3.5, 0.75, 4.0, 4.5, mats.concreteWall);
  addSolidBlock(6.2, 2.0, 3.5, 0.75, 4.0, 4.5, mats.concreteWall);
  addSolidBlock(0, 4.15, 0, 13.6, 0.4, 12.6, mats.asphaltDeck);
  buildSandbagWall(0, 4.85, 9.5, 0.9, Math.PI / 2);
  buildSandbagWall(0, -4.85, 9.5, 0.9, Math.PI / 2);
  addSignPanel('CENTRAL CHECKPOINT', 'CONTESTED HIGHWAY', '#38bdf8', 0, 2.55, 0.66, 0);
  addSignPanel('CENTRAL CHECKPOINT', 'CONTESTED HIGHWAY', '#38bdf8', 0, 2.55, -0.66, Math.PI);

  // Expanded Military Camps (4 Field Tents + Camo Canopies + Supply Props)
  buildMilitaryTent(17, 66, 0, 'ALPHA FIELD HQ');
  buildMilitaryTent(-17, 66, 0, 'SW CAMP BARRACKS');
  buildMilitaryTent(-17, -66, 0, 'BRAVO FIELD HQ');
  buildMilitaryTent(17, -66, 0, 'NW CAMP BARRACKS');
  buildCamoCanopy(-15, 11, 5.6, 5.6, 3.6, 0);
  buildCamoCanopy(15, -11, 5.6, 5.6, 3.6, 0);
  buildCamoCanopy(-16, 32, 6.4, 5.8, 3.6, 0);
  addAmmoCrateCluster(-15, 0, 11, 0.4);
  addAmmoCrateCluster(15, 0, -11, -0.4);
  addAmmoCrateCluster(-16, 0, 32, 0.15);

  // Climbable Elevated Military Watchtowers (4) — solid 0.4m deck + solid canopy roof + smooth steel stairs!
  const buildWatchtower = (
    wx: number,
    wz: number,
    stairDir: 'x+' | 'x-' | 'z+' | 'z-'
  ) => {
    const deckY = 5.4;
    const deckSize = 6.2;
    const half = deckSize * 0.5;

    // Thick solid deck platform (y = 5.0 .. 5.4)
    addSolidBlock(wx, deckY - 0.2, wz, deckSize, 0.4, deckSize, mats.diamondPlate);

    // 4 Corner Braced Legs
    for (const lx of [wx - 2.6, wx + 2.6]) {
      for (const lz of [wz - 2.6, wz + 2.6]) {
        addSolidBlock(lx, (deckY - 0.4) * 0.5, lz, 0.55, deckY - 0.4, 0.55, mats.darkAnodized);
      }
    }

    // Chest-high steel armor parapets with clear entrance gap on stairDir side
    const pH = 0.9;
    if (stairDir !== 'z-') addSolidBlock(wx, deckY + pH * 0.5, wz - half + 0.15, deckSize, pH, 0.3, mats.oliveArmor);
    if (stairDir !== 'z+') addSolidBlock(wx, deckY + pH * 0.5, wz + half - 0.15, deckSize, pH, 0.3, mats.oliveArmor);
    if (stairDir !== 'x-') addSolidBlock(wx - half + 0.15, deckY + pH * 0.5, wz, 0.3, pH, deckSize, mats.oliveArmor);
    if (stairDir !== 'x+') addSolidBlock(wx + half - 0.15, deckY + pH * 0.5, wz, 0.3, pH, deckSize, mats.oliveArmor);

    // Solid Overhanging Canopy Roof (y = 8.45) + Support Posts
    for (const lx of [wx - 2.6, wx + 2.6]) {
      for (const lz of [wz - 2.6, wz + 2.6]) {
        addSolidBlock(lx, deckY + 1.5, lz, 0.26, 3.0, 0.26, mats.darkAnodized, false);
      }
    }
    addSolidBlock(wx, deckY + 3.05, wz, deckSize + 1.0, 0.32, deckSize + 1.0, mats.corrugatedSteel, shadowsEnabled);

    // Wide smooth climbable staircase (11.5m run rising 0 -> 5.4m) + sloped safety stringers
    const run = 11.5;
    const stairLen = Math.hypot(run, deckY);
    const stairSlope = Math.atan2(deckY, run);
    const addStairSideRail = (rx: number, ry: number, rz: number, dirAxis: 'x' | 'z', sign: number) => {
      const rail = new THREE.Mesh(
        trackGeo(
          new THREE.BoxGeometry(
            dirAxis === 'x' ? stairLen : 0.08,
            0.12,
            dirAxis === 'z' ? stairLen : 0.08
          )
        ),
        mats.hazardStripe
      );
      rail.position.set(rx, ry + 0.72, rz);
      if (dirAxis === 'x') rail.rotation.z = sign * stairSlope;
      else rail.rotation.x = -sign * stairSlope;
      root.add(rail);
    };

    if (stairDir === 'x+') {
      buildRamp(wx + half, wx + half + run, wz - 1.25, wz + 1.25, deckY, 0, 'x', mats.diamondPlate, true);
      addStairSideRail(wx + half + run * 0.5, deckY * 0.5, wz - 1.28, 'x', -1);
      addStairSideRail(wx + half + run * 0.5, deckY * 0.5, wz + 1.28, 'x', -1);
    } else if (stairDir === 'x-') {
      buildRamp(wx - half - run, wx - half, wz - 1.25, wz + 1.25, 0, deckY, 'x', mats.diamondPlate, true);
      addStairSideRail(wx - half - run * 0.5, deckY * 0.5, wz - 1.28, 'x', 1);
      addStairSideRail(wx - half - run * 0.5, deckY * 0.5, wz + 1.28, 'x', 1);
    } else if (stairDir === 'z+') {
      buildRamp(wx - 1.25, wx + 1.25, wz + half, wz + half + run, deckY, 0, 'z', mats.diamondPlate, true);
      addStairSideRail(wx - 1.28, deckY * 0.5, wz + half + run * 0.5, 'z', -1);
      addStairSideRail(wx + 1.28, deckY * 0.5, wz + half + run * 0.5, 'z', -1);
    } else {
      buildRamp(wx - 1.25, wx + 1.25, wz - half - run, wz - half, 0, deckY, 'z', mats.diamondPlate, true);
      addStairSideRail(wx - 1.28, deckY * 0.5, wz - half - run * 0.5, 'z', 1);
      addStairSideRail(wx + 1.28, deckY * 0.5, wz - half - run * 0.5, 'z', 1);
    }
  };

  buildWatchtower(-22, 42, 'x-');
  buildWatchtower(22, -34, 'x+');
  buildWatchtower(-86, -16, 'x+');
  buildWatchtower(84, 72, 'x-');

  // Tactical Highway Jersey Barriers, Sandbag Bunkers, Dragon's Teeth & Barbed Wire Coils
  const highwayBarriers: [number, number, number, number, boolean][] = [
    [-5.5, 34, 4.2, 0.18, true],
    [5.5, 32, 4.2, -0.18, true],
    [-5.5, -34, 4.2, -0.18, true],
    [5.5, -32, 4.2, 0.18, true],
    [-13, 18, 4.8, Math.PI / 2, false],
    [13, -18, 4.8, Math.PI / 2, false],
    [14, 44, 4.6, 0.25, true],
    [-16, -36, 4.6, 0.25, true],
    [35, 5.8, 4.0, Math.PI / 2, true],
    [35, -5.8, 4.0, Math.PI / 2, true],
  ];
  for (const [bx, bz, len, rot, haz] of highwayBarriers) {
    buildJerseyBarrier(bx, bz, len, rot, haz);
  }

  buildSandbagWall(-11, 46, 5.2, 1.05, Math.PI / 2);
  buildSandbagWall(11, -46, 5.2, 1.05, Math.PI / 2);
  buildSandbagWall(18, 12, 5.4, 1.1, 0.3);
  buildSandbagWall(-18, -12, 5.4, 1.1, 0.3);
  buildDragonTeethRow(-18, 36, 0, 2.1, 5);
  buildDragonTeethRow(18, -44, 0, 2.1, 5);
  buildBarbedWireBarrier(-18.5, 22, 5.5, Math.PI / 2);
  buildBarbedWireBarrier(18.5, -22, 5.5, Math.PI / 2);

  // Painted Road Crosswalk & Checkpoint Stop Markings
  const roadStripeMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xd4cbb4,
      roughness: 0.85,
      metalness: 0.05,
    })
  );
  for (const stopZ of [-10.5, 10.5, -62, 62]) {
    for (let sx = -4.5; sx <= 4.5; sx += 1.5) {
      const stripe = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.75, 0.015, 2.4)),
        roadStripeMat
      );
      stripe.position.set(sx, 0.025, stopZ);
      stripe.receiveShadow = true;
      root.add(stripe);
    }
  }

  // Roadside & Perimeter Military Trees (clear of roads/taxiways/runway; outer ring forested hills!)
  const treeCoords: [number, number, number][] = [
    [-25, 68, 1.1],
    [28, 66, 1.0],
    [-25, -68, 1.15],
    [26, -68, 0.95],
    [-93, 62, 1.2],
    [-93, -62, 1.1],
    [76, 80, 1.15],
    [76, -80, 1.2],
    [-16, 23, 0.9],
    [16, -26, 0.9],
    [-94, -8, 1.05],
    [82, 14, 1.05],
    [-36, 76, 1.15],
    [40, 76, 1.1],
    [-38, -76, 1.2],
    [40, -76, 1.05],
  ];
  for (const [tx, tz, sc] of treeCoords) {
    addBattlefieldTree(tx, tz, sc, true, 0);
  }
  // Lush Non-Colliding Outer Hillside Pines (matches green hillside foliage around compound)
  const outerTreeCount = quality === 'low' ? 24 : 52;
  for (let i = 0; i < outerTreeCount; i++) {
    const angle = (i / outerTreeCount) * Math.PI * 2;
    const rx = 166 + (i % 5) * 14;
    const rz = 108 + (i % 4) * 12;
    const tx = 55 + Math.cos(angle) * rx;
    const tz = Math.sin(angle) * rz;
    const sc = 1.25 + (i % 4) * 0.25;
    addBattlefieldTree(tx, tz, sc, false, 1.4);
  }

  // --- 7B. ZONE 4: SUBSTANTIALLY EXPANDED EAST MILITARY AIRFIELD (x: 84..206, z: -86..+86) ---
  // Wide Paved Apron (x: 90..168) + Continuous East Taxiways & Perimeter Roads -> Runway (x: 184)
  addRoadSurface(129, 0, 78, 166, mats.asphaltDeck, 0.011);
  addRoadSurface(130, 0, 88, 11.5, mats.damagedRoad, 0.014);
  addRoadSurface(78, -54, 186, 10.0, mats.damagedRoad, 0.013);
  addRoadSurface(78, 54, 186, 10.0, mats.damagedRoad, 0.013);

  // Airfield Gateway Overhead Arch (x = 84, z = 0) + Directional Airport Signs
  addSolidBlock(84, 3.2, -10.2, 1.1, 6.4, 1.1, mats.darkAnodized);
  addSolidBlock(84, 3.2, 10.2, 1.1, 6.4, 1.1, mats.darkAnodized);
  addDecorMesh(84, 6.65, 0, 1.35, 1.25, 22.0, mats.cobaltArmor, shadowsEnabled);
  addDecorMesh(84, 7.45, -8.5, 0.45, 0.45, 0.45, cyanEmissiveMat, false);
  addDecorMesh(84, 7.45, 8.5, 0.45, 0.45, 0.45, amberEmissiveMat, false);
  addSignPanel('MILITARY AIRPORT ->', 'RUNWAY 09-27 · ATC · HANGARS', '#38bdf8', 83.25, 6.65, 0, -Math.PI / 2, 7.2, 1.2);
  addSignPanel('<- MILITARY BASE', 'HIGHWAY · CARGO DEPOT', '#f59e0b', 84.75, 6.65, 0, Math.PI / 2, 7.2, 1.2);

  // Alpha FOB, Bravo FOB & Central Highway Airport Wayfinding Signs
  addSignPanel('MILITARY AIRPORT ->', 'EAST ROAD · RUNWAY & JETS', '#38bdf8', 11.0, 2.5, 58.5, 0, 4.4, 1.0);
  addSignPanel('<- MILITARY AIRPORT', 'EAST ROAD · RUNWAY & JETS', '#38bdf8', -11.0, 2.5, -58.5, Math.PI, 4.4, 1.0);
  addSignPanel('MILITARY AIRPORT ->', 'STRAIGHT EAST TO RUNWAY', '#38bdf8', 18.0, 2.9, -6.2, -Math.PI / 2, 4.4, 1.0);

  // Taxiway Approach Lead-in Ground Beacons guiding toward Runway (x = 86..162, z = ±5.8)
  const approachPodGeo = trackGeo(new THREE.BoxGeometry(0.65, 0.12, 0.35));
  for (let ax = 88; ax <= 162; ax += 18) {
    for (const az of [-5.8, 5.8]) {
      const lead = new THREE.Mesh(approachPodGeo, amberEmissiveMat);
      lead.position.set(ax, 0.06, az);
      root.add(lead);
    }
  }

  // Main Runway (x = 184, 26m wide x 168m long)
  addRoadSurface(184, 0, 26, 168, mats.runwayAsphalt, 0.015);
  const runwayPaintMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xe6dfd0,
      roughness: 0.82,
      metalness: 0.04,
    })
  );
  const taxiYellowMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xdca428,
      roughness: 0.78,
      metalness: 0.06,
    })
  );

  // Batch Runway Centerline Dashes & Threshold Piano Keys via single InstancedMesh
  const dashMatrices: THREE.Matrix4[] = [];
  for (let rz = -66; rz <= 66; rz += 12) {
    trimDummy.position.set(184, 0.025, rz);
    trimDummy.rotation.set(0, 0, 0);
    trimDummy.scale.set(0.7, 0.016, 6.2);
    trimDummy.updateMatrix();
    dashMatrices.push(trimDummy.matrix.clone());
  }
  for (const tz of [-78, 78]) {
    for (let kx = -9; kx <= 9; kx += 3.0) {
      trimDummy.position.set(184 + kx, 0.025, tz);
      trimDummy.rotation.set(0, 0, 0);
      trimDummy.scale.set(1.4, 0.016, 5.4);
      trimDummy.updateMatrix();
      dashMatrices.push(trimDummy.matrix.clone());
    }
  }
  const dashInst = new THREE.InstancedMesh(unitFrameBoxGeo, runwayPaintMat, dashMatrices.length);
  dashMatrices.forEach((m, i) => dashInst.setMatrixAt(i, m));
  dashInst.instanceMatrix.needsUpdate = true;
  dashInst.computeBoundingSphere();
  dashInst.receiveShadow = true;
  root.add(dashInst);

  for (const ex of [171.8, 196.2]) {
    const edge = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.45, 0.014, 164)), runwayPaintMat);
    edge.position.set(ex, 0.024, 0);
    root.add(edge);
  }
  // Yellow Taxiway Centerlines linking Base Apron <-> Hangars <-> Runway
  for (const tz of [-54, 0, 54]) {
    const tLine = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(82, 0.014, 0.42)), taxiYellowMat);
    tLine.position.set(130, 0.024, tz);
    root.add(tLine);
  }

  // Runway Stencil Numbers ("09" South & "27" North)
  const addRunwayStencil = (label: string, zPos: number, rotZ: number) => {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 256;
    const ctx = c.getContext('2d')!;
    ctx.clearRect(0, 0, 256, 256);
    ctx.fillStyle = '#ebe5d5';
    ctx.font = 'bold 148px monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, 128, 134);
    const tex = trackTex(new THREE.CanvasTexture(c));
    tex.colorSpace = THREE.SRGBColorSpace;
    const mat = trackMat(
      new THREE.MeshStandardMaterial({
        map: tex,
        transparent: true,
        alphaTest: 0.3,
        roughness: 0.85,
      })
    );
    const m = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(7.6, 7.6)), mat);
    m.rotation.x = -Math.PI / 2;
    m.rotation.z = rotZ;
    m.position.set(184, 0.032, zPos);
    root.add(m);
  };
  addRunwayStencil('09', 69, 0);
  addRunwayStencil('27', -69, Math.PI);

  // Runway Edge Navigation Light Pods
  const edgePodGeo = trackGeo(new THREE.CylinderGeometry(0.18, 0.24, 0.22, 8));
  for (let lz = -75; lz <= 75; lz += 25) {
    for (const lx of [170.4, 197.6]) {
      const pod = new THREE.Mesh(
        edgePodGeo,
        Math.abs(lz) >= 75 ? amberEmissiveMat : cyanEmissiveMat
      );
      pod.position.set(lx, 0.11, lz);
      root.add(pod);
    }
  }

  // Heavy Aircraft Hangar 01 at (116, 0, -34) — large drive-through CQC steel bay with 3-step roof collider
  const buildMainAircraftHangar = (hx: number, hz: number) => {
    const hw = 12.0; // 24m wide
    const hd = 13.0; // 26m deep
    const wallH = 7.4;
    addRoadSurface(hx, hz, hw * 2 - 0.3, hd * 2 - 0.3, mats.concreteFloor, 0.016);

    addSolidBlock(hx - hw, wallH * 0.5, hz - 7.5, 0.7, wallH, 11.0, mats.corrugatedSteel);
    addSolidBlock(hx - hw, wallH * 0.5, hz + 7.5, 0.7, wallH, 11.0, mats.corrugatedSteel);
    addSolidBlock(hx - hw, 5.8, hz, 0.7, 3.2, 4.2, mats.cobaltArmor);

    addSolidBlock(hx + hw, wallH * 0.5, hz - 7.5, 0.7, wallH, 11.0, mats.corrugatedSteel);
    addSolidBlock(hx + hw, wallH * 0.5, hz + 7.5, 0.7, wallH, 11.0, mats.corrugatedSteel);
    addSolidBlock(hx + hw, 5.8, hz, 0.7, 3.2, 4.2, mats.cobaltArmor);

    for (const zSide of [hz - hd, hz + hd]) {
      addSolidBlock(hx - 9.75, wallH * 0.5, zSide, 4.5, wallH, 0.75, mats.corrugatedSteel);
      addSolidBlock(hx + 9.75, wallH * 0.5, zSide, 4.5, wallH, 0.75, mats.corrugatedSteel);
      addSolidBlock(hx, 6.45, zSide, 15.0, 1.9, 0.75, mats.rustOrangeArmor);
    }

    const leftR = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(13.2, 0.36, hd * 2 + 1.2)),
      mats.corrugatedSteel
    );
    leftR.position.set(hx - 6.1, wallH + 1.0, hz);
    leftR.rotation.z = 0.16;
    leftR.castShadow = shadowsEnabled;
    leftR.receiveShadow = true;
    root.add(leftR);
    registerShootable(leftR, mats.corrugatedSteel);

    const rightR = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(13.2, 0.36, hd * 2 + 1.2)),
      mats.corrugatedSteel
    );
    rightR.position.set(hx + 6.1, wallH + 1.0, hz);
    rightR.rotation.z = -0.16;
    rightR.castShadow = shadowsEnabled;
    rightR.receiveShadow = true;
    root.add(rightR);
    registerShootable(rightR, mats.corrugatedSteel);

    addBoxCollider(hx - 8.2, wallH + 0.35, hz, 8.2, 0.65, hd * 2 + 0.8);
    addBoxCollider(hx + 8.2, wallH + 0.35, hz, 8.2, 0.65, hd * 2 + 0.8);
    addBoxCollider(hx, wallH + 1.35, hz, 8.8, 1.15, hd * 2 + 0.8);

    // Interior Elevated Maintenance Gantry along West Wall (y = 3.2m)
    addSolidBlock(hx - 9.0, 3.05, hz, 4.4, 0.3, 19.0, mats.diamondPlate);
    buildGuardRail(hx - 6.85, 3.2, hz, 18.6, 'z');
    buildRamp(hx - 6.8, hx - 3.6, hz + 5.0, hz + 7.6, 3.2, 0, 'x', mats.diamondPlate, true);

    buildCrateStack(hx + 6.2, 0, hz - 5.2, 2.0, 1.5, 2.0);
    buildCrateStack(hx + 6.2, 0, hz + 5.2, 2.2, 1.35, 2.2);
    addAmmoCrateCluster(hx - 8.5, 3.2, hz - 5.5, 0.2);
    buildJerseyBarrier(hx, hz - 3.5, 3.8, Math.PI / 2, true);
    addSignPanel('AIRFIELD HANGAR 01', 'HEAVY AIRCRAFT BAY', '#38bdf8', hx, 6.5, hz + hd + 0.42, 0, 5.0, 1.05);
  };
  buildMainAircraftHangar(116, -34);

  // Arched Quonset Hangar 02 at (116, 0, +34) — curved steel barrel hangar matching reference image!
  const buildQuonsetHangar = (qx: number, qz: number) => {
    const hw = 10.5; // 21m wide (X)
    const hd = 11.5; // 23m deep (Z)
    const wallH = 3.6;
    addRoadSurface(qx, qz, hw * 2 - 0.3, hd * 2 - 0.3, mats.concreteFloor, 0.016);

    // Lower concrete/steel side walls with 3.8m doorway
    for (const zSide of [qz - hd, qz + hd]) {
      addSolidBlock(qx - 6.5, wallH * 0.5, zSide, 8.0, wallH, 0.65, mats.concreteWall);
      addSolidBlock(qx + 6.5, wallH * 0.5, zSide, 8.0, wallH, 0.65, mats.concreteWall);
      addSolidBlock(qx, 3.1, zSide, 5.0, 1.0, 0.65, mats.corrugatedSteel);
    }
    // West & East wide open 14m aircraft portals
    for (const xSide of [qx - hw, qx + hw]) {
      addSolidBlock(xSide, wallH * 0.5, qz - 9.25, 0.7, wallH, 4.5, mats.concreteWall);
      addSolidBlock(xSide, wallH * 0.5, qz + 9.25, 0.7, wallH, 4.5, mats.concreteWall);
    }

    // Curved Corrugated Barrel-Vault Roof Shell (open tunnel shape along X axis!)
    const archGeo = trackGeo(
      new THREE.CylinderGeometry(hd, hd, hw * 2 + 1.0, 18, 1, true, 0, Math.PI)
    );
    archGeo.rotateZ(Math.PI / 2); // cylinder axis along X, arch spans along Z from -hd..+hd
    const archMat = mats.corrugatedSteel.clone();
    archMat.side = THREE.DoubleSide;
    trackMat(archMat);
    const archRoof = new THREE.Mesh(archGeo, archMat);
    archRoof.position.set(qx, wallH, qz);
    archRoof.scale.set(1, 0.42, 1); // rise ~4.8m above wallH -> peak y ~8.4m
    archRoof.castShadow = shadowsEnabled;
    archRoof.receiveShadow = true;
    root.add(archRoof);
    registerShootable(archRoof, mats.corrugatedSteel);

    // 3 stepped colliders accurately tracing curved vault roof
    addBoxCollider(qx, wallH + 1.6, qz - 7.8, hw * 2 + 0.8, 0.65, 7.2);
    addBoxCollider(qx, wallH + 1.6, qz + 7.8, hw * 2 + 0.8, 0.65, 7.2);
    addBoxCollider(qx, wallH + 4.3, qz, hw * 2 + 0.8, 0.9, 8.8);

    buildCrateStack(qx - 4.2, 0, qz - 5.2, 1.8, 1.4, 1.8);
    buildCrateStack(qx + 4.2, 0, qz + 5.2, 1.8, 1.5, 1.8);
    addAmmoCrateCluster(qx + 4.5, 0, qz - 5.0, -0.3);
    addSignPanel('QUONSET HANGAR 02', 'AIRCRAFT SERVICE BAY', '#f59e0b', qx - hw - 0.35, 3.6, qz - 9.2, -Math.PI / 2, 3.8, 0.85);
  };
  buildQuonsetHangar(116, 34);

  // Maintenance Hangar 03 at (146, 0, -69) along North Apron
  const buildMaintenanceHangar = (mx: number, mz: number) => {
    const hw = 9.0; // 18m wide
    const hd = 7.5; // 15m deep
    const wallH = 5.4;
    addRoadSurface(mx, mz, hw * 2 - 0.3, hd * 2 - 0.3, mats.concreteFloor, 0.016);

    addSolidBlock(mx, wallH * 0.5, mz - hd, hw * 2, wallH, 0.65, mats.oliveArmor);
    addSolidBlock(mx - 6.0, wallH * 0.5, mz + hd, 6.0, wallH, 0.65, mats.oliveArmor);
    addSolidBlock(mx + 6.0, wallH * 0.5, mz + hd, 6.0, wallH, 0.65, mats.oliveArmor);
    addSolidBlock(mx, 4.6, mz + hd, 6.0, 1.6, 0.65, mats.rustOrangeArmor);

    for (const xSide of [mx - hw, mx + hw]) {
      addSolidBlock(xSide, wallH * 0.5, mz - 5.0, 0.65, wallH, 5.0, mats.oliveArmor);
      addSolidBlock(xSide, wallH * 0.5, mz + 5.0, 0.65, wallH, 5.0, mats.oliveArmor);
      addSolidBlock(xSide, 4.6, mz, 0.65, 1.6, 5.0, mats.corrugatedSteel);
    }
    addSolidBlock(mx, wallH + 0.22, mz, hw * 2 + 0.8, 0.44, hd * 2 + 0.8, mats.corrugatedSteel);

    buildCrateStack(mx - 4.0, 0, mz - 3.5, 1.8, 1.35, 1.8);
    addAmmoCrateCluster(mx + 4.5, 0, mz - 3.2, -0.3);
    addSignPanel('MAINTENANCE BAY 03', 'ENGINE & AVIONICS SHOP', '#f59e0b', mx, 4.6, mz + hd + 0.38, 0, 4.0, 0.85);
  };
  buildMaintenanceHangar(146, -69);

  // Expanded 3-Tank Airfield Fuel Depot at (98, 0, +68)
  buildFuelDepot(98, 68);

  // Air Traffic Control (ATC) Tower at (96, 0, -14) — 8.4m climbable observation cab
  const buildAtcTower = (ax: number, az: number) => {
    const baseHalf = 4.2;
    const deckY = 8.4;
    addRoadSurface(ax, az, baseHalf * 2, baseHalf * 2, mats.concreteFloor, 0.016);

    // Lower concrete base walls (with open North/South/East portals)
    addSolidBlock(ax - baseHalf + 0.3, 4.1, az, 0.6, 8.2, baseHalf * 2, mats.concreteWall);
    addSolidBlock(ax + baseHalf - 0.3, 4.1, az - 2.9, 0.6, 8.2, 2.6, mats.concreteWall);
    addSolidBlock(ax + baseHalf - 0.3, 4.1, az + 2.9, 0.6, 8.2, 2.6, mats.concreteWall);
    addSolidBlock(ax + baseHalf - 0.3, 5.9, az, 0.6, 4.6, 3.2, mats.concreteWall);
    addSolidBlock(ax - 2.6, 4.1, az - baseHalf + 0.3, 3.2, 8.2, 0.6, mats.concreteWall);
    addSolidBlock(ax + 2.6, 4.1, az - baseHalf + 0.3, 3.2, 8.2, 0.6, mats.concreteWall);
    addSolidBlock(ax, 5.9, az - baseHalf + 0.3, 2.0, 4.6, 0.6, mats.concreteWall);
    addSolidBlock(ax - 2.6, 4.1, az + baseHalf - 0.3, 3.2, 8.2, 0.6, mats.concreteWall);
    addSolidBlock(ax + 2.6, 4.1, az + baseHalf - 0.3, 3.2, 8.2, 0.6, mats.concreteWall);
    addSolidBlock(ax, 5.9, az + baseHalf - 0.3, 2.0, 4.6, 0.6, mats.concreteWall);

    // Mid-tier Steel Landing (y = 4.2m) + East Turn Landing + Two-Flight Interior Switchback Staircase
    addSolidBlock(ax, 4.05, az + 2.55, 6.8, 0.3, 2.5, mats.diamondPlate);
    addSolidBlock(ax + 3.2, 4.05, az, 0.8, 0.3, 3.2, mats.diamondPlate);
    buildRamp(ax - 2.8, ax + 2.8, az + 0.2, az + 1.4, 0, 4.2, 'x', mats.diamondPlate, true);
    buildRamp(ax - 2.8, ax + 2.8, az - 1.4, az - 0.2, 8.4, 4.2, 'x', mats.diamondPlate, true);

    // Observation Deck Floor (y = 8.4m) with stairwell hatch cutout on North side (az - 1.4 .. az - 0.2)
    addSolidBlock(ax, deckY - 0.2, az + 2.2, 9.6, 0.4, 5.2, mats.diamondPlate);
    addSolidBlock(ax - 3.9, deckY - 0.2, az - 2.6, 1.8, 0.4, 4.4, mats.diamondPlate);
    addSolidBlock(ax + 3.9, deckY - 0.2, az - 2.6, 1.8, 0.4, 4.4, mats.diamondPlate);
    addSolidBlock(ax, deckY - 0.2, az - 3.3, 6.0, 0.4, 3.0, mats.diamondPlate);
    buildGuardRail(ax, deckY, az - 1.65, 5.6, 'x');

    // Armored Window Sills (chest height 1.05m) + Open Glass Observation Windows + Roof
    const cabHalf = 4.6;
    const sillH = 1.05;
    addSolidBlock(ax, deckY + sillH * 0.5, az - cabHalf, cabHalf * 2, sillH, 0.35, mats.cleanTitaniumWall);
    addSolidBlock(ax, deckY + sillH * 0.5, az + cabHalf, cabHalf * 2, sillH, 0.35, mats.cleanTitaniumWall);
    addSolidBlock(ax - cabHalf, deckY + sillH * 0.5, az, 0.35, sillH, cabHalf * 2, mats.cleanTitaniumWall);
    addSolidBlock(ax + cabHalf, deckY + sillH * 0.5, az, 0.35, sillH, cabHalf * 2, mats.cleanTitaniumWall);

    // Corner Cab Mullions & Solid ATC Roof (y = 11.45)
    for (const cx of [ax - cabHalf, ax + cabHalf]) {
      for (const cz of [az - cabHalf, az + cabHalf]) {
        addSolidBlock(cx, deckY + 1.5, cz, 0.42, 3.0, 0.42, mats.darkAnodized);
      }
    }
    addSolidBlock(ax, deckY + 3.1, az, cabHalf * 2 + 1.1, 0.35, cabHalf * 2 + 1.1, mats.darkAnodized);

    // Non-colliding tinted angled glass strips near top of window frames (clear firing sightlines!)
    for (const gz of [az - cabHalf, az + cabHalf]) {
      const gPane = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(cabHalf * 1.9, 0.75, 0.06)),
        mats.architecturalGlass
      );
      gPane.position.set(ax, deckY + 2.55, gz);
      root.add(gPane);
    }
    for (const gx of [ax - cabHalf, ax + cabHalf]) {
      const gPane = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.06, 0.75, cabHalf * 1.9)),
        mats.architecturalGlass
      );
      gPane.position.set(gx, deckY + 2.55, az);
      root.add(gPane);
    }

    // ATC Roof Comms Mast & Tall Rotating Airport Surveillance Radar + Aviation Beacon
    const atcRadar = new THREE.Group();
    atcRadar.position.set(ax, deckY + 3.3, az);
    const mast = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.28, 0.48, 5.4, 8)), mats.darkAnodized);
    mast.position.y = 2.7;
    atcRadar.add(mast);
    const collar = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.4, 0.45, 1.4)), mats.cobaltArmor);
    collar.position.y = 4.5;
    atcRadar.add(collar);
    const bar = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(4.8, 0.65, 0.42)), mats.rustOrangeArmor);
    bar.position.y = 5.55;
    atcRadar.add(bar);
    const beacon = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.42, 10, 10)), cyanEmissiveMat);
    beacon.position.y = 6.35;
    atcRadar.add(beacon);
    root.add(atcRadar);
    animatedSpinners.push({ obj: atcRadar, speed: 0.75, axis: 'y' });

    addSignPanel('ATC TOWER 01', 'AIRFIELD CONTROL', '#38bdf8', ax - baseHalf - 0.12, 6.2, az, -Math.PI / 2, 3.8, 0.85);
  };
  buildAtcTower(96, -14);

  // Static Multi-Part Military Transport Aircraft (Cover & Ground Fighting Landmark)
  const buildTransportAircraft = (px: number, pz: number) => {
    const grp = new THREE.Group();
    grp.position.set(px, 0, pz);

    // Main Cylindrical Cargo Fuselage
    const hull = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(2.05, 2.05, 15.5, 16)),
      mats.aircraftFuselage
    );
    hull.rotation.x = Math.PI / 2;
    hull.position.set(0, 2.85, 0);
    hull.castShadow = shadowsEnabled;
    hull.receiveShadow = true;
    grp.add(hull);
    registerShootable(hull, mats.aircraftFuselage);

    // Tapered Cockpit Nose & Radome
    const nose = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.55, 2.02, 3.8, 16)),
      mats.aircraftFuselage
    );
    nose.rotation.x = Math.PI / 2;
    nose.position.set(0, 2.55, -9.55);
    nose.castShadow = shadowsEnabled;
    grp.add(nose);
    registerShootable(nose, mats.aircraftFuselage);

    const cockpitGlass = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(2.1, 0.72, 1.35)),
      mats.darkAnodized
    );
    cockpitGlass.position.set(0, 3.35, -8.5);
    cockpitGlass.rotation.x = 0.25;
    grp.add(cockpitGlass);

    // High-Mounted Swept Wings (y = 4.6m — players can move underneath & take cover behind landing gear!)
    const wingSpan = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(24.0, 0.42, 4.0)),
      mats.aircraftFuselage
    );
    wingSpan.position.set(0, 4.65, -0.8);
    wingSpan.castShadow = shadowsEnabled;
    wingSpan.receiveShadow = true;
    grp.add(wingSpan);
    registerShootable(wingSpan, mats.aircraftFuselage);

    // 4 Wing-Mounted Turboprop Nacelles + Prop Spinners
    const nacGeo = trackGeo(new THREE.CylinderGeometry(0.52, 0.46, 3.2, 10));
    nacGeo.rotateX(Math.PI / 2);
    const bladeGeo = trackGeo(new THREE.BoxGeometry(2.6, 0.16, 0.08));
    for (const wx of [-8.2, -4.4, 4.4, 8.2]) {
      const nac = new THREE.Mesh(nacGeo, mats.brushedGunmetal);
      nac.position.set(wx, 4.35, -1.9);
      nac.castShadow = shadowsEnabled;
      grp.add(nac);
      registerShootable(nac, mats.brushedGunmetal);

      const prop1 = new THREE.Mesh(bladeGeo, mats.darkAnodized);
      prop1.position.set(wx, 4.35, -3.55);
      prop1.rotation.z = wx * 0.4;
      grp.add(prop1);
      const prop2 = new THREE.Mesh(bladeGeo, mats.darkAnodized);
      prop2.position.set(wx, 4.35, -3.55);
      prop2.rotation.z = wx * 0.4 + Math.PI / 2;
      grp.add(prop2);
    }

    // Tall T-Tail Fin + Horizontal Stabilizer
    const tailCone = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.9, 2.02, 4.6, 14)),
      mats.aircraftFuselage
    );
    tailCone.rotation.x = Math.PI / 2;
    tailCone.position.set(0, 3.1, 9.8);
    grp.add(tailCone);

    const vTail = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.38, 4.6, 3.2)),
      mats.aircraftFuselage
    );
    vTail.position.set(0, 5.8, 10.2);
    vTail.rotation.x = -0.22;
    vTail.castShadow = shadowsEnabled;
    grp.add(vTail);
    registerShootable(vTail, mats.aircraftFuselage);

    const hTail = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(8.6, 0.28, 2.0)),
      mats.aircraftFuselage
    );
    hTail.position.set(0, 7.9, 10.8);
    grp.add(hTail);

    // Tricycle Landing Gear Pods & Heavy Bogie Wheels
    const wheelGeo = trackGeo(new THREE.CylinderGeometry(0.58, 0.58, 0.42, 12));
    wheelGeo.rotateZ(Math.PI / 2);
    for (const [gx, gz] of [
      [-1.75, 0.4],
      [1.75, 0.4],
      [0, -7.8],
    ]) {
      const strut = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.14, 0.16, 1.4, 8)), mats.darkAnodized);
      strut.position.set(gx, 0.95, gz);
      grp.add(strut);
      const w1 = new THREE.Mesh(wheelGeo, mats.gripKnurl);
      w1.position.set(gx, 0.58, gz);
      grp.add(w1);
    }

    // Tactical Olive Belly Accent Stripe
    const stripe = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(4.15, 0.35, 14.5)),
      mats.oliveArmor
    );
    stripe.position.set(0, 2.85, 0);
    grp.add(stripe);

    root.add(grp);
    // Solid Fuselage & Nose & Gear Colliders (wings at 4.65m allow walking underneath!)
    addBoxCollider(px, 2.8, pz, 4.1, 3.8, 16.5);
    addBoxCollider(px, 2.3, pz - 9.4, 3.0, 2.8, 3.6);
    addBoxCollider(px, 3.1, pz + 9.6, 2.8, 4.0, 4.2);
    addBoxCollider(px, 4.65, pz - 0.8, 24.0, 0.55, 4.0);
  };
  buildTransportAircraft(150, 32);

  // Static Parked Fighter Jet at (150, 0, -24) — sleek tactical interceptor cover
  const buildFighterJet = (jx: number, jz: number, rotY: number) => {
    const grp = new THREE.Group();
    grp.position.set(jx, 0, jz);
    grp.rotation.y = rotY;

    const body = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(1.7, 1.25, 10.6)),
      mats.aircraftFuselage
    );
    body.position.set(0, 1.42, 0);
    body.castShadow = shadowsEnabled;
    body.receiveShadow = true;
    grp.add(body);
    registerShootable(body, mats.aircraftFuselage);

    const nose = new THREE.Mesh(
      trackGeo(new THREE.ConeGeometry(0.75, 4.2, 12)),
      mats.darkAnodized
    );
    nose.rotation.x = Math.PI / 2;
    nose.position.set(0, 1.38, 7.2);
    nose.castShadow = shadowsEnabled;
    grp.add(nose);
    registerShootable(nose, mats.darkAnodized);

    const canopy = new THREE.Mesh(
      trackGeo(new THREE.SphereGeometry(0.74, 14, 10)),
      mats.architecturalGlass
    );
    canopy.scale.set(0.85, 0.72, 2.65);
    canopy.position.set(0, 2.05, 3.4);
    grp.add(canopy);

    for (const side of [-1, 1] as const) {
      const wing = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(5.1, 0.16, 4.2)),
        mats.aircraftFuselage
      );
      wing.position.set(side * 3.1, 1.26, -0.6);
      wing.rotation.y = side * -0.44;
      wing.castShadow = shadowsEnabled;
      wing.receiveShadow = true;
      grp.add(wing);
      registerShootable(wing, mats.aircraftFuselage);

      const fin = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.14, 2.1, 2.2)),
        mats.cobaltArmor
      );
      fin.position.set(side * 1.05, 2.75, -4.1);
      fin.rotation.z = side * -0.25;
      fin.castShadow = shadowsEnabled;
      grp.add(fin);
      registerShootable(fin, mats.cobaltArmor);

      const nozzle = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(0.42, 0.36, 1.2, 12)),
        mats.brushedGunmetal
      );
      nozzle.rotation.x = Math.PI / 2;
      nozzle.position.set(side * 0.48, 1.38, -5.6);
      grp.add(nozzle);
    }

    const gearGeo = trackGeo(new THREE.CylinderGeometry(0.32, 0.32, 0.24, 10));
    gearGeo.rotateZ(Math.PI / 2);
    for (const [gx, gz] of [
      [-1.35, -0.5],
      [1.35, -0.5],
      [0, 4.6],
    ]) {
      const strut = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.08, 0.09, 0.9, 6)), mats.darkAnodized);
      strut.position.set(gx, 0.65, gz);
      grp.add(strut);
      const wheel = new THREE.Mesh(gearGeo, mats.gripKnurl);
      wheel.position.set(gx, 0.32, gz);
      grp.add(wheel);
    }

    root.add(grp);
    addRotatedBoxCollider(jx, 1.4, jz, 3.4, 2.6, 13.5, rotY);
    addRotatedBoxCollider(jx, 1.3, jz, 9.6, 0.9, 6.0, rotY);
  };
  buildFighterJet(150, -24, 0.22);

  // Military Helicopter parked on Apron Pad at (136, 0, 14)
  const buildMilitaryHelicopter = (hx: number, hz: number, rotY: number) => {
    const grp = new THREE.Group();
    grp.position.set(hx, 0, hz);
    grp.rotation.y = rotY;

    const hull = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.3, 1.75, 5.8)), mats.oliveArmor);
    hull.position.set(0, 1.45, 0);
    hull.castShadow = shadowsEnabled;
    hull.receiveShadow = true;
    grp.add(hull);
    registerShootable(hull, mats.oliveArmor);

    const cockpit = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.9, 1.15, 1.8)), mats.architecturalGlass);
    cockpit.position.set(0, 1.45, -3.2);
    cockpit.rotation.x = 0.35;
    grp.add(cockpit);

    const tailBoom = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.65, 0.65, 5.2)), mats.oliveArmor);
    tailBoom.position.set(0, 1.8, 5.2);
    tailBoom.castShadow = shadowsEnabled;
    grp.add(tailBoom);
    registerShootable(tailBoom, mats.oliveArmor);

    const tailFin = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.2, 1.6, 1.1)), mats.darkAnodized);
    tailFin.position.set(0, 2.5, 7.6);
    grp.add(tailFin);

    // Turbine Pods + Rotor Hub + 4 Main Rotor Blades
    const pod = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.45, 0.45, 2.6, 10)), mats.brushedGunmetal);
    pod.rotation.x = Math.PI / 2;
    pod.position.set(0, 2.55, -0.3);
    grp.add(pod);

    const mast = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.16, 0.2, 0.7, 8)), mats.darkAnodized);
    mast.position.set(0, 3.05, -0.2);
    grp.add(mast);

    const rotorGeo = trackGeo(new THREE.BoxGeometry(9.6, 0.06, 0.34));
    for (const ang of [0.35, 0.35 + Math.PI / 2]) {
      const blade = new THREE.Mesh(rotorGeo, mats.darkAnodized);
      blade.position.set(0, 3.4, -0.2);
      blade.rotation.y = ang;
      grp.add(blade);
    }

    // Stub Weapon Wings & Skids
    const wing = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(4.4, 0.14, 0.9)), mats.oliveArmor);
    wing.position.set(0, 1.45, -0.4);
    grp.add(wing);
    for (const sx of [-1.1, 1.1]) {
      const skid = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.08, 0.08, 4.6, 8)), mats.darkAnodized);
      skid.rotation.x = Math.PI / 2;
      skid.position.set(sx, 0.12, -0.4);
      grp.add(skid);
    }

    root.add(grp);
    addRotatedBoxCollider(hx, 1.4, hz, 3.8, 2.6, 9.2, rotY, 0, 0.8);
  };
  buildMilitaryHelicopter(136, 14, -0.55);

  // Ground Support Equipment: Tow Tug, Rolling Boarding Stairs (climbable onto Transport!), Refuel Truck & Carts
  const buildGroundSupportEquip = (tx: number, tz: number) => {
    // Yellow/Orange Tow Tug
    const tug = new THREE.Group();
    tug.position.set(tx, 0, tz);
    tug.rotation.y = 0.4;
    const body = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.8, 0.95, 3.1)), mats.rustOrangeArmor);
    body.position.y = 0.65;
    body.castShadow = shadowsEnabled;
    tug.add(body);
    registerShootable(body, mats.rustOrangeArmor);
    const cab = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.6, 0.85, 1.3)), mats.darkAnodized);
    cab.position.set(0, 1.45, -0.3);
    tug.add(cab);
    root.add(tug);
    addRotatedBoxCollider(tx, 0.9, tz, 2.1, 1.8, 3.2, 0.4);
  };
  buildGroundSupportEquip(138, 26);
  buildGroundSupportEquip(141, -14);

  // Rolling Aircraft Boarding Stairs next to Transport Aircraft (climbable y = 0 -> 2.4m)
  buildRamp(141.5, 146.5, 29.8, 31.8, 0, 2.4, 'x', mats.diamondPlate, true);

  buildMilitaryVehicle(126, -12, -0.35, 'truck'); // Refueling bowser truck
  buildForklift(134, -22, 0.75); // Ordnance forklift near Fighter Jet
  buildCrateStack(133, 0, -34, 2.0, 1.4, 2.0);
  addAmmoCrateCluster(128, 0, -44, 0.2);
  addAmmoCrateCluster(128, 0, 22, -0.15);
  buildJerseyBarrier(140, 6.8, 4.5, Math.PI / 2, true);
  buildJerseyBarrier(140, -6.8, 4.5, Math.PI / 2, true);
  buildSandbagWall(128, 0, 5.0, 1.05, 0);
  buildGuardhouse(80, -15, 1);

  buildFloodlightTower(166, -78, Math.PI * 0.75);
  buildFloodlightTower(166, 78, Math.PI * 0.25);
  buildChainFenceLine(201, -44, 72, Math.PI / 2);
  buildChainFenceLine(201, 44, 72, Math.PI / 2);
  buildChainFenceLine(146, -84, 108, 0);
  buildChainFenceLine(146, 84, 108, 0);

  // --- 8. ENTRY CHECKPOINT BOOM GATES, PERIMETER COMPOUND WALLS & OPPOSITE SPAWN FOBS ---
  const buildCheckpointBoomGate = (cx: number, cz: number, zSign: -1 | 1) => {
    const post = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.95, 1.65, 0.95)), mats.hazardStripe);
    post.position.set(cx, 0.825, cz);
    post.castShadow = shadowsEnabled;
    root.add(post);
    addBoxCollider(cx, 0.85, cz, 1.0, 1.7, 1.0);

    // Raised red/white striped barrier arm pitched 40 deg upward so highway traffic flows cleanly underneath!
    const armGrp = new THREE.Group();
    armGrp.position.set(cx, 1.45, cz);
    armGrp.rotation.z = cx < 0 ? 0.68 : -0.68;
    const redSegMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.45 }));
    for (let s = 0; s < 6; s++) {
      const seg = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(1.1, 0.16, 0.16)),
        s % 2 === 0 ? redSegMat : mats.arcticWhiteArmor
      );
      seg.position.x = (cx < 0 ? 1 : -1) * (0.65 + s * 1.1);
      armGrp.add(seg);
    }
    root.add(armGrp);
    addSignPanel('MILITARY CHECKPOINT', zSign === 1 ? 'ALPHA GATE // ENTRY' : 'BRAVO GATE // ENTRY', '#ef4444', cx, 2.35, cz - zSign * 0.55, zSign === 1 ? Math.PI : 0, 2.8, 0.62);
  };

  const buildSpawnFOB = (zSign: -1 | 1) => {
    const bz = zSign * 86;
    const isAlpha = zSign === 1;
    const accentMat = isAlpha ? mats.rustOrangeArmor : mats.cobaltArmor;
    const signColor = isAlpha ? '#f59e0b' : '#38bdf8';

    // Perimeter Fortified Concrete Back & Side Walls
    addSolidBlock(0, 2.4, bz + zSign * 3.8, 34, 4.8, 1.4, mats.concreteWall);
    addSolidBlock(-17, 2.4, bz - zSign * 2.5, 1.4, 4.8, 13.6, mats.concreteWall);
    addSolidBlock(17, 2.4, bz - zSign * 2.5, 1.4, 4.8, 13.6, mats.concreteWall);
    addDecorMesh(0, 4.85, bz + zSign * 3.0, 34.0, 0.35, 0.3, accentMat);

    // Entry Checkpoint Guardhouses + Raised Red/White Security Boom Gates
    buildGuardhouse(-10.5, zSign * 78, isAlpha ? -1 : 1);
    buildGuardhouse(10.5, zSign * 78, isAlpha ? -1 : 1);
    buildCheckpointBoomGate(-7.2, zSign * 74, zSign);
    buildCheckpointBoomGate(7.2, zSign * 74, zSign);

    // Spawn Protection Sandbags & Jersey Barriers (3 clear exit lanes)
    buildSandbagWall(0, zSign * 70, 6.8, 1.1, Math.PI / 2);
    buildJerseyBarrier(-11.5, zSign * 66, 4.6, Math.PI / 2, true);
    buildJerseyBarrier(11.5, zSign * 66, 4.6, Math.PI / 2, true);

    // Compound Concrete Lower Wall + Chain-link Upper Fence along North & South Perimeter
    addSolidBlock(-56, 1.0, zSign * 89, 76, 2.0, 0.85, mats.concreteWall);
    addSolidBlock(56, 1.0, zSign * 89, 76, 2.0, 0.85, mats.concreteWall);
    buildChainFenceLine(-56, zSign * 89, 76, 0, 2.4, true);
    buildChainFenceLine(56, zSign * 89, 76, 0, 2.4, true);

    addSignPanel(
      isAlpha ? 'ALPHA FOB' : 'BRAVO FOB',
      isAlpha ? 'SOUTH ENTRY CHECKPOINT' : 'NORTH ENTRY CHECKPOINT',
      signColor,
      0,
      3.4,
      bz + zSign * 2.95,
      isAlpha ? Math.PI : 0,
      5.2,
      1.15
    );
  };
  buildSpawnFOB(1);
  buildSpawnFOB(-1);

  // West Compound Concrete + Chain-Link Perimeter Wall (x = -96)
  addSolidBlock(-96, 1.0, 0, 0.85, 2.0, 174, mats.concreteWall);
  buildChainFenceLine(-96, 0, 174, Math.PI / 2, 2.4, true);

  // Flush Batched InstancedMesh Passes (Container Frames + Stairs + Guard Rails + Fence Posts + Pine Trees)
  const allDarkAnodizedMatrices = [...containerTrimMatrices, ...guardRailDarkMatrices];
  if (allDarkAnodizedMatrices.length > 0) {
    const trimInst = new THREE.InstancedMesh(
      unitFrameBoxGeo,
      mats.darkAnodized,
      allDarkAnodizedMatrices.length
    );
    allDarkAnodizedMatrices.forEach((m, i) => trimInst.setMatrixAt(i, m));
    trimInst.instanceMatrix.needsUpdate = true;
    trimInst.computeBoundingSphere();
    root.add(trimInst);
  }
  if (guardRailHazardMatrices.length > 0) {
    const hazardInst = new THREE.InstancedMesh(
      unitFrameBoxGeo,
      mats.hazardStripe,
      guardRailHazardMatrices.length
    );
    guardRailHazardMatrices.forEach((m, i) => hazardInst.setMatrixAt(i, m));
    hazardInst.instanceMatrix.needsUpdate = true;
    hazardInst.computeBoundingSphere();
    root.add(hazardInst);
  }
  if (stairStepMatrices.length > 0) {
    const stairInst = new THREE.InstancedMesh(
      unitFrameBoxGeo,
      mats.diamondPlate,
      stairStepMatrices.length
    );
    stairStepMatrices.forEach((m, i) => stairInst.setMatrixAt(i, m));
    stairInst.instanceMatrix.needsUpdate = true;
    stairInst.computeBoundingSphere();
    stairInst.castShadow = shadowsEnabled;
    stairInst.receiveShadow = true;
    root.add(stairInst);
    registerShootable(stairInst, mats.diamondPlate);
  }
  if (fencePostMatrices.length > 0) {
    const fPostGeo = trackGeo(new THREE.CylinderGeometry(0.065, 0.075, 1, 6));
    const fPostInst = new THREE.InstancedMesh(
      fPostGeo,
      mats.brushedGunmetal,
      fencePostMatrices.length
    );
    fencePostMatrices.forEach((m, i) => fPostInst.setMatrixAt(i, m));
    fPostInst.instanceMatrix.needsUpdate = true;
    fPostInst.computeBoundingSphere();
    root.add(fPostInst);
  }
  if (fenceBarMatrices.length > 0) {
    const fBarGeo = trackGeo(new THREE.CylinderGeometry(0.04, 0.04, 1, 6));
    const fBarInst = new THREE.InstancedMesh(
      fBarGeo,
      mats.brushedGunmetal,
      fenceBarMatrices.length
    );
    fenceBarMatrices.forEach((m, i) => fBarInst.setMatrixAt(i, m));
    fBarInst.instanceMatrix.needsUpdate = true;
    fBarInst.computeBoundingSphere();
    root.add(fBarInst);
  }
  if (treePlacements.length > 0) {
    const trunkGeo = trackGeo(new THREE.CylinderGeometry(0.18, 0.32, 3.2, 7));
    const canopyGeo = trackGeo(new THREE.ConeGeometry(1.7, 3.4, 7));
    const trunkInst = new THREE.InstancedMesh(trunkGeo, mats.barkWood, treePlacements.length);
    const canopyInst = new THREE.InstancedMesh(canopyGeo, mats.foliageLeaf, treePlacements.length * 2);
    trunkInst.castShadow = shadowsEnabled;
    canopyInst.castShadow = shadowsEnabled;
    canopyInst.receiveShadow = true;
    treePlacements.forEach((t, i) => {
      trimDummy.position.set(t.x, t.y + 1.6 * t.scale, t.z);
      trimDummy.rotation.set(0, i * 0.7, 0);
      trimDummy.scale.setScalar(t.scale);
      trimDummy.updateMatrix();
      trunkInst.setMatrixAt(i, trimDummy.matrix);

      trimDummy.position.set(t.x, t.y + 3.6 * t.scale, t.z);
      trimDummy.scale.set(t.scale * 1.1, t.scale, t.scale * 1.1);
      trimDummy.updateMatrix();
      canopyInst.setMatrixAt(i * 2, trimDummy.matrix);

      trimDummy.position.set(t.x, t.y + 5.1 * t.scale, t.z);
      trimDummy.scale.set(t.scale * 0.8, t.scale * 0.85, t.scale * 0.8);
      trimDummy.updateMatrix();
      canopyInst.setMatrixAt(i * 2 + 1, trimDummy.matrix);
    });
    trunkInst.instanceMatrix.needsUpdate = true;
    canopyInst.instanceMatrix.needsUpdate = true;
    trunkInst.computeBoundingSphere();
    canopyInst.computeBoundingSphere();
    root.add(trunkInst, canopyInst);
  }

  // --- 9. KINETIC JUMP PADS (4 Tactical Boost Launchers) ---
  const buildJumpPad = (
    jx: number,
    jy: number,
    jz: number,
    boostY: number,
    hx: number,
    hz: number
  ) => {
    const pad = new THREE.Group();
    pad.position.set(jx, jy, jz);

    const base = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(1.45, 1.78, 0.22, 8)),
      mats.darkAnodized
    );
    base.position.y = 0.11;
    base.receiveShadow = true;
    pad.add(base);

    const trim = new THREE.Mesh(
      trackGeo(new THREE.TorusGeometry(1.22, 0.085, 6, 8)),
      mats.rustOrangeArmor
    );
    trim.rotation.x = Math.PI / 2;
    trim.position.y = 0.22;
    pad.add(trim);

    const core = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.98, 0.98, 0.26, 8)),
      cyanEmissiveMat
    );
    core.position.y = 0.13;
    pad.add(core);

    const beam = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(1.08, 0.86, 2.8, 8, 1, true)),
      jumpColumnMat
    );
    beam.position.y = 1.55;
    beam.renderOrder = 3;
    pad.add(beam);
    jumpPadColumns.push(beam);

    root.add(pad);
    jumpPads.push({
      x: jx,
      y: jy,
      z: jz,
      radius: 1.6,
      boostY,
      boostHorizX: hx,
      boostHorizZ: hz,
    });
  };

  buildJumpPad(-11, 0, -10, 14.5, 4.2, 4.2); // Launch to Central Checkpoint rooftop
  buildJumpPad(11, 0, 10, 14.5, -4.2, -4.2); // Launch to Central Checkpoint rooftop
  buildJumpPad(-34, 0, 18, 14.2, -4.5, 3.2); // Launch onto Container Stack Tier 1/2
  buildJumpPad(41, 0, 30, 14.8, 5.8, 0); // Launch onto South Hangar roof

  // --- 10. EXPLOSIVE BARRELS (18 Red Hazard Drums across all zones) ---
  const barrelMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xb8281e,
      roughness: 0.38,
      metalness: 0.55,
    })
  );
  const drumPts = [
    new THREE.Vector2(0, 0),
    new THREE.Vector2(0.42, 0),
    new THREE.Vector2(0.44, 0.06),
    new THREE.Vector2(0.41, 0.12),
    new THREE.Vector2(0.41, 0.42),
    new THREE.Vector2(0.45, 0.45),
    new THREE.Vector2(0.41, 0.48),
    new THREE.Vector2(0.41, 0.84),
    new THREE.Vector2(0.45, 0.87),
    new THREE.Vector2(0.41, 0.9),
    new THREE.Vector2(0.41, 1.24),
    new THREE.Vector2(0.44, 1.28),
    new THREE.Vector2(0, 1.28),
  ];
  const drumGeo = trackGeo(new THREE.LatheGeometry(drumPts, 16));
  const bandGeo = trackGeo(new THREE.CylinderGeometry(0.425, 0.425, 0.2, 16));

  const barrelCoords: [number, number, number][] = [
    [-34, 0, 4],
    [-48, 0, 14],
    [-45, 2.7, 25],
    [-51, 0, -16],
    [-66, 0, 26],
    [-60, 0, -44],
    [71, 0, -14],
    [32, 0, 4],
    [54, 0, 22],
    [54, 0, -22],
    [66, 0, 9],
    [-4, 0, 12],
    [4, 0, -12],
    [0, 4.35, 0],
    [116, 0, -24],
    [116, 0, 26],
    [142, 0, 18],
    [144, 0, -45],
  ];

  barrelCoords.forEach(([bx, by, bz], idx) => {
    const grp = new THREE.Group();
    grp.position.set(bx, by, bz);

    const drum = new THREE.Mesh(drumGeo, barrelMat);
    drum.castShadow = shadowsEnabled;
    drum.receiveShadow = true;
    drum.userData.barrelId = idx;
    drum.userData.isMetal = true;
    grp.add(drum);

    const band = new THREE.Mesh(bandGeo, mats.hazardStripe);
    band.position.y = 0.66;
    band.userData.barrelId = idx;
    band.userData.isMetal = true;
    grp.add(band);

    root.add(grp);
    shootables.push(drum, band);

    const col = addBoxCollider(bx, by + 0.64, bz, 0.88, 1.28, 0.88);
    barrels.push({
      id: idx,
      mesh: grp,
      hitProxy: drum,
      position: new THREE.Vector3(bx, by + 0.64, bz),
      collider: col,
      hp: 50,
      alive: true,
      respawnTimer: 0,
    });
  });

  // --- 11. WEAPON, ARMOR, BACKPACK, GRENADE, ATTACHMENT & SUPPLY CRATE LOOT SYSTEM ---
  const pickupLocations: {
    kind: PickupKind;
    weaponId?: WeaponId;
    tier?: 1 | 2 | 3;
    label: string;
    pos: [number, number, number];
  }[] = [
    { kind: 'weapon', weaponId: 'shotgun', label: 'THUNDER SHOTGUN', pos: [52, 0, 32] },
    { kind: 'weapon', weaponId: 'sniper', label: 'VIPER SNIPER', pos: [-22, 5.4, 42] },
    { kind: 'weapon', weaponId: 'rocket', label: 'ROCKET X LAUNCHER', pos: [0, 0, -3.5] },
    { kind: 'weapon', weaponId: 'smg', label: 'SHADOW SMG', pos: [-45.5, 5.4, 22] },
    { kind: 'weapon', weaponId: 'burst', label: 'BURST DEMON', pos: [66, 3.2, -30] },
    { kind: 'weapon', weaponId: 'plasma', label: 'PLASMA BLASTER', pos: [22, 5.4, -34] },
    { kind: 'weapon', weaponId: 'sniper', label: 'VIPER SNIPER', pos: [96, 8.4, -11.6] },
    { kind: 'weapon', weaponId: 'ar', label: 'PHANTOM AR', pos: [18, 3.6, 28] },
    { kind: 'weapon', weaponId: 'thunderbolt', label: 'THUNDERBOLT', pos: [52.5, 3.8, -73] },
    { kind: 'weapon', weaponId: 'minigun', label: 'TITAN MINIGUN', pos: [118, 0, 0] },
    { kind: 'weapon', weaponId: 'pistol', label: 'TWIN VIPERS', pos: [-34, 0, -14] },
    { kind: 'medkit', label: 'TACTICAL MEDKIT (+45 HP)', pos: [36, 0, 14] },
    { kind: 'medkit', label: 'TACTICAL MEDKIT (+45 HP)', pos: [-60, 0, -39] },
    { kind: 'medkit', label: 'TACTICAL MEDKIT (+45 HP)', pos: [134, 0, 0] },
    { kind: 'medkit', label: 'FIELD HOSPITAL MEDKIT', pos: [-16, 0, 62] },
    { kind: 'armor', tier: 2, label: 'LVL 2 BALLISTIC VEST', pos: [116, 0, 34] },
    { kind: 'armor', tier: 2, label: 'LVL 2 BALLISTIC VEST', pos: [116, 0, -34] },
    { kind: 'armor', tier: 3, label: 'LVL 3 HEAVY EXO VEST', pos: [56, 0, -64] },
    { kind: 'ammo', label: 'MILITARY AMMO BOX', pos: [-34, 0, 22] },
    { kind: 'ammo', label: 'AIRFIELD AMMO CRATE', pos: [148, 0, 10] },
    { kind: 'grenade', label: 'M67 FRAG GRENADES (x2)', pos: [26, 0, 22] },
    { kind: 'grenade', label: 'M67 FRAG GRENADES (x2)', pos: [-46, 0, -14] },
    { kind: 'backpack', tier: 2, label: 'TACTICAL BACKPACK LV.2', pos: [-18, 0, 56] },
    { kind: 'backpack', tier: 3, label: 'HEAVY SUPPLY RUCKSACK LV.3', pos: [146, 0, -66] },
    { kind: 'attachment', label: 'TACTICAL ATTACHMENT KIT', pos: [58, 0, 26] },
    { kind: 'supply_crate', label: 'AIRDROP SUPPLY CRATE', pos: [138, 0, -18] },
    { kind: 'supply_crate', label: 'CARGO SUPPLY CRATE', pos: [-54, 0, 6] },
  ];

  const pickupRingMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xf59e0b,
      transparent: true,
      opacity: 0.92,
      side: THREE.DoubleSide,
    })
  );
  const medRingMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0x22c55e,
      transparent: true,
      opacity: 0.92,
      side: THREE.DoubleSide,
    })
  );
  const armorRingMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.92,
      side: THREE.DoubleSide,
    })
  );
  const crateRingMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xf97316,
      transparent: true,
      opacity: 0.94,
      side: THREE.DoubleSide,
    })
  );

  let nextPickupId = 1;
  const createPickupStation = (spec: {
    kind: PickupKind;
    weaponId?: WeaponId;
    tier?: 1 | 2 | 3;
    label: string;
    pos: [number, number, number];
    oneShot?: boolean;
  }) => {
    const [px, py, pz] = spec.pos;
    const base = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.85, 1.0, 0.14, 12)),
      mats.darkAnodized
    );
    base.position.set(px, py + 0.07, pz);
    root.add(base);

    const ringMat =
      spec.kind === 'medkit'
        ? medRingMat
        : spec.kind === 'armor' || spec.kind === 'backpack'
          ? armorRingMat
          : spec.kind === 'supply_crate'
            ? crateRingMat
            : pickupRingMat;

    const ringMesh = new THREE.Mesh(
      trackGeo(new THREE.RingGeometry(0.68, 0.86, 20)),
      ringMat
    );
    ringMesh.rotation.x = -Math.PI / 2;
    ringMesh.position.set(px, py + 0.16, pz);
    root.add(ringMesh);

    const displayGroup = new THREE.Group();
    displayGroup.position.set(px, py + 0.95, pz);

    if (spec.kind === 'medkit') {
      const box = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.56, 0.36, 0.42)), mats.arcticWhiteArmor);
      displayGroup.add(box);
      const c1 = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.24, 0.08, 0.44)), medRingMat);
      const c2 = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.08, 0.24, 0.44)), medRingMat);
      displayGroup.add(c1, c2);
    } else if (spec.kind === 'armor') {
      const vest = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.5, 0.58, 0.28)),
        spec.tier === 3 ? mats.darkAnodized : mats.cobaltArmor
      );
      displayGroup.add(vest);
      const plate = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.34, 0.38, 0.32)),
        spec.tier === 3 ? pickupRingMat : mats.cyanWeaponArmor
      );
      displayGroup.add(plate);
    } else if (spec.kind === 'ammo') {
      const can = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.54, 0.34, 0.32)), mats.oliveArmor);
      const latch = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.58, 0.08, 0.35)), mats.hazardStripe);
      latch.position.y = 0.08;
      displayGroup.add(can, latch);
    } else if (spec.kind === 'grenade') {
      const body = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.18, 10, 8)), mats.oliveArmor);
      body.scale.set(0.95, 1.18, 0.95);
      const spoon = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.06, 0.14, 0.09)), mats.darkAnodized);
      spoon.position.set(0, 0.2, 0.03);
      displayGroup.add(body, spoon);
    } else if (spec.kind === 'backpack') {
      const pack = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.46, 0.56, 0.28)),
        spec.tier === 3 ? mats.cobaltArmor : mats.tanArmor
      );
      const flap = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.48, 0.16, 0.3)), mats.darkAnodized);
      flap.position.y = 0.16;
      displayGroup.add(pack, flap);
    } else if (spec.kind === 'attachment') {
      const caseBox = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.56, 0.18, 0.36)), mats.darkAnodized);
      const stripe = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.58, 0.04, 0.12)), pickupRingMat);
      displayGroup.add(caseBox, stripe);
    } else if (spec.kind === 'supply_crate') {
      displayGroup.position.y = py + 0.56;
      const crate = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.1, 0.82, 0.82)), mats.oliveArmor);
      const lid = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.16, 0.14, 0.88)), mats.rustOrangeArmor);
      lid.position.y = 0.42;
      const beacon = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.08, 0.12, 0.25, 8)), crateRingMat);
      beacon.position.y = 0.58;
      displayGroup.add(crate, lid, beacon);
    } else {
      const wid = spec.weaponId ?? 'ar';
      const body = new THREE.Mesh(
        trackGeo(
          new THREE.BoxGeometry(
            wid === 'rocket' ? 0.22 : 0.11,
            0.16,
            wid === 'sniper' ? 1.15 : 0.72
          )
        ),
        wid === 'sniper' || wid === 'thunderbolt'
          ? mats.cobaltArmor
          : wid === 'plasma'
            ? mats.cyanWeaponArmor
            : mats.parkerizedSteel
      );
      displayGroup.add(body);
      const barrel = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(0.035, 0.04, 0.45, 10)),
        mats.stainlessSteel
      );
      barrel.rotation.x = Math.PI / 2;
      barrel.position.set(0, 0.04, -0.35);
      displayGroup.add(barrel);
    }
    root.add(displayGroup);

    pickups.push({
      id: nextPickupId++,
      kind: spec.kind,
      weaponId: spec.weaponId,
      tier: spec.tier,
      label: spec.label,
      position: new THREE.Vector3(px, py + 0.8, pz),
      displayGroup,
      ringMesh,
      cooldown: 0,
      oneShot: spec.oneShot,
      despawnTimer: spec.oneShot ? 28.0 : undefined,
    });
  };

  for (const p of pickupLocations) {
    createPickupStation(p);
  }

  const spawnDroppedLoot = (pos: THREE.Vector3) => {
    if (pickups.length > 48) return;
    createPickupStation({
      kind: 'supply_crate',
      label: 'ELIMINATED OPERATIVE LOOT',
      pos: [pos.x, Math.max(0, pos.y), pos.z],
      oneShot: true,
    });
  };

  // --- 12. VERIFIED LOCAL GLB SHOWCASE ASSETS ---
  const soldierPad = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(1.2, 1.35, 0.16, 24)),
    mats.cobaltArmor
  );
  soldierPad.position.set(36, 0.08, 8.5);
  soldierPad.receiveShadow = true;
  root.add(soldierPad);
  addBoxCollider(36, 0.9, 8.5, 0.9, 1.8, 0.9);

  assets
    .loadGLB('/assets/models/Soldier.glb', {
      castShadow: shadowsEnabled,
      receiveShadow: true,
      envMapIntensity: 0.78,
    })
    .then(({ scene: soldierScene, animations }) => {
      if (disposed) return;
      soldierScene.position.set(36, 0.16, 8.5);
      soldierScene.rotation.y = -Math.PI * 0.45;
      root.add(soldierScene);
      if (animations.length > 0) {
        const mixer = new THREE.AnimationMixer(soldierScene);
        const idleClip =
          animations.find((c) => /idle/i.test(c.name)) || animations[0];
        mixer.clipAction(idleClip).play();
        mixers.push(mixer);
      }
    })
    .catch((err) => console.warn('Soldier.glb error:', err));

  const helmetStand = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.45, 0.58, 1.05, 16)),
    mats.darkAnodized
  );
  helmetStand.position.set(60, 0.525, 32);
  helmetStand.receiveShadow = true;
  root.add(helmetStand);
  addBoxCollider(60, 0.6, 32, 0.95, 1.5, 0.95);

  let helmetRoot: THREE.Group | null = null;
  assets
    .loadGLB('/assets/models/DamagedHelmet.glb', {
      castShadow: shadowsEnabled,
      receiveShadow: true,
      envMapIntensity: 1.0,
    })
    .then(({ scene: helmetScene }) => {
      if (disposed) return;
      helmetScene.position.set(60, 1.48, 32);
      helmetScene.scale.setScalar(0.42);
      helmetRoot = helmetScene;
      root.add(helmetScene);
    })
    .catch((err) => console.warn('DamagedHelmet.glb error:', err));

  // Rotating Base Comms Radar on North Warehouse Roof
  const radarGroup = new THREE.Group();
  radarGroup.position.set(58, 7.8, -30);
  const radarMast = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.45, 0.7, 2.2, 8)),
    mats.darkAnodized
  );
  radarMast.position.y = 1.1;
  radarGroup.add(radarMast);
  const radarDish = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(4.2, 1.1, 0.45)),
    mats.tanArmor
  );
  radarDish.position.y = 2.4;
  radarDish.rotation.x = -0.35;
  radarGroup.add(radarDish);
  root.add(radarGroup);
  animatedSpinners.push({ obj: radarGroup, speed: 0.42, axis: 'y' });

  scene.add(root);

  const getZoneName = (x: number, y: number, z: number): string => {
    if (x >= 84) {
      if (x >= 170) return 'AIRFIELD RUNWAY';
      if (x >= 89 && x <= 107 && z >= 60) return 'AIRFIELD FUEL DEPOT';
      if (Math.abs(x - 96) <= 6 && Math.abs(z + 14) <= 6) {
        return y > 6.5 ? 'ATC CONTROL TOWER' : 'ATC BASE';
      }
      if (z <= -20 && z >= -48 && Math.abs(x - 116) <= 13) return 'AIRFIELD HANGAR 01';
      if (z >= 22 && z <= 48 && Math.abs(x - 116) <= 12) return 'QUONSET HANGAR 02';
      if (z <= -60 && Math.abs(x - 146) <= 10) return 'MAINTENANCE BAY 03';
      return 'AIRFIELD APRON';
    }
    if (x >= 49 && x <= 63 && z <= -66) {
      return y > 2.5 ? 'RADAR ARRAY DECK' : 'RADAR STATION';
    }
    if (x >= 10 && x <= 26 && z >= 20 && z <= 36) {
      return y > 2.5 ? 'HELIPAD ROOFTOP' : 'HELIPAD OPS';
    }
    if (z > 72) return 'ALPHA CHECKPOINT';
    if (z < -72) return 'BRAVO CHECKPOINT';
    if (x <= -22) {
      if (x <= -74 && (Math.abs(z - 32) <= 9 || Math.abs(z + 32) <= 9)) {
        return 'DEPOT LOADING BAY';
      }
      return y > 2.4 ? 'CONTAINER STACKS' : 'CARGO DEPOT';
    }
    if (x >= 24) {
      if (z > 15 && z < 46) return y > 2.8 ? 'ORDNANCE LOFT' : 'ORDNANCE HANGAR';
      if (z < -15 && z > -46) return y > 2.8 ? 'LOGISTICS LOFT' : 'LOGISTICS HANGAR';
      return 'MILITARY BASE';
    }
    if (y > 4.2) return 'OVERWATCH TOWER';
    if (Math.abs(x) < 15 && Math.abs(z) < 12) return 'CENTRAL CHECKPOINT';
    if (Math.abs(z) > 54 && Math.abs(x) < 24) return 'MILITARY CAMP';
    return 'HIGHWAY BATTLEFIELD';
  };

  const spawnPoints: SpawnPoint[] = [
    { x: 0, y: 0, z: 79, yaw: 0, label: 'ALPHA CHECKPOINT' },
    { x: 0, y: 0, z: -79, yaw: Math.PI, label: 'BRAVO CHECKPOINT' },
    { x: -34, y: 0, z: 54, yaw: -0.4, label: 'CARGO DEPOT SOUTH' },
    { x: -34, y: 0, z: -56, yaw: -2.6, label: 'CARGO DEPOT NORTH' },
    { x: 40, y: 0, z: 4, yaw: Math.PI * 0.5, label: 'MILITARY BASE COURTYARD' },
    { x: 92, y: 0, z: -54, yaw: -Math.PI * 0.5, label: 'AIRFIELD NORTH TAXIWAY' },
    { x: 92, y: 0, z: 54, yaw: -Math.PI * 0.5, label: 'AIRFIELD SOUTH TAXIWAY' },
    { x: 162, y: 0, z: 18, yaw: Math.PI * 0.5, label: 'AIRFIELD RUNWAY' },
  ];

  const botWaypoints: BotWaypoint[] = [
    { x: 0, y: 0, z: 58, zone: 'ALPHA HIGHWAY' },
    { x: 0, y: 0, z: -58, zone: 'BRAVO HIGHWAY' },
    { x: -12, y: 0, z: 24, zone: 'SOUTH HIGHWAY' },
    { x: 12, y: 0, z: -24, zone: 'NORTH HIGHWAY' },
    { x: 0, y: 0, z: -12, zone: 'CENTRAL CHECKPOINT' },
    { x: -14, y: 0, z: 0, zone: 'WEST CROSSROAD' },
    { x: 16, y: 0, z: 0, zone: 'EAST CROSSROAD' },
    { x: -32, y: 0, z: 0, zone: 'CARGO CROSSROAD' },
    { x: -34, y: 0, z: 32, zone: 'DEPOT SOUTH' },
    { x: -51, y: 0, z: 16, zone: 'CONTAINER PASSAGE' },
    { x: -50, y: 0, z: -34, zone: 'DEPOT NORTH' },
    { x: -70, y: 0, z: -12, zone: 'LOADING APRON' },
    { x: 18, y: 0, z: 28, zone: 'HELIPAD OPS' },
    { x: 56, y: 0, z: -64, zone: 'RADAR STATION' },
    { x: 38, y: 0, z: 4, zone: 'BASE COURTYARD' },
    { x: 58, y: 0, z: 30, zone: 'ORDNANCE HANGAR' },
    { x: 58, y: 0, z: -30, zone: 'LOGISTICS HANGAR' },
    { x: 74, y: 0, z: 0, zone: 'BASE GATE' },
    { x: 92, y: 0, z: 0, zone: 'AIRFIELD WEST GATE' },
    { x: 116, y: 0, z: -34, zone: 'HANGAR 01' },
    { x: 116, y: 0, z: 34, zone: 'QUONSET HANGAR 02' },
    { x: 130, y: 0, z: 0, zone: 'AIRFIELD APRON' },
    { x: 176, y: 0, z: -28, zone: 'RUNWAY NORTH' },
    { x: 176, y: 0, z: 28, zone: 'RUNWAY SOUTH' },
  ];

  // Battle Royale Safe Zone Energy Dome
  const safeZoneWallGeo = trackGeo(new THREE.CylinderGeometry(1, 1, 80, 48, 1, true));
  const safeZoneWallMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0x06b6d4,
      transparent: true,
      opacity: 0.22,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
  );
  const safeZoneWall = new THREE.Mesh(safeZoneWallGeo, safeZoneWallMat);
  safeZoneWall.position.set(24, 38, 0);
  safeZoneWall.visible = false;
  safeZoneWall.raycast = () => {};
  root.add(safeZoneWall);

  const safeZoneRingGeo = trackGeo(new THREE.RingGeometry(0.992, 1.0, 64));
  const safeZoneRingMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0x22d3ee,
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
  );
  const safeZoneGroundRing = new THREE.Mesh(safeZoneRingGeo, safeZoneRingMat);
  safeZoneGroundRing.rotation.x = -Math.PI / 2;
  safeZoneGroundRing.position.set(24, 0.12, 0);
  safeZoneGroundRing.visible = false;
  safeZoneGroundRing.raycast = () => {};
  root.add(safeZoneGroundRing);

  const setSafeZone = (
    centerX: number,
    centerZ: number,
    radius: number,
    visible: boolean
  ) => {
    safeZoneWall.visible = visible;
    safeZoneGroundRing.visible = visible;
    if (visible) {
      safeZoneWall.position.set(centerX, 38, centerZ);
      safeZoneWall.scale.set(radius, 1, radius);
      safeZoneGroundRing.position.set(centerX, 0.12, centerZ);
      safeZoneGroundRing.scale.set(radius, radius, 1);
    }
  };

  return {
    root,
    shootables,
    collision: {
      boxes,
      ramps,
      jumpPads,
      arenaHalfExtent: 98.0,
      arenaBounds: {
        minX: -98.0,
        maxX: 208.0,
        minZ: -96.0,
        maxZ: 96.0,
      },
    },
    barrels,
    doors,
    pickups,
    spawnPoints,
    botWaypoints,
    sunLight,
    hemiLight,
    getZoneName,
    spawnDroppedLoot,
    setSafeZone,
    update: (
      dt: number,
      elapsed: number,
      playerPos: THREE.Vector3,
      onDoorToggle: () => void
    ) => {
      if (helmetRoot) {
        helmetRoot.rotation.y = Math.PI + Math.sin(elapsed * 0.7) * 0.35;
      }
      for (const m of mixers) m.update(dt);
      for (const s of animatedSpinners) {
        s.obj.rotation[s.axis] += dt * s.speed;
      }
      for (let i = 0; i < jumpPadColumns.length; i++) {
        jumpPadColumns[i].rotation.y = elapsed * 1.4 + i;
      }

      for (const b of barrels) {
        if (!b.alive) {
          b.respawnTimer -= dt;
          if (b.respawnTimer <= 0) {
            b.alive = true;
            b.hp = 50;
            b.mesh.visible = true;
            b.collider.minY = b.position.y - 0.64;
            b.collider.maxY = b.position.y + 0.64;
          }
        }
      }

      for (const d of doors) {
        const dist = playerPos.distanceTo(d.center);
        const shouldOpen = dist < 5.2;
        if (shouldOpen !== d.wasOpen) {
          d.wasOpen = shouldOpen;
          onDoorToggle();
        }
        d.openFactor = THREE.MathUtils.damp(
          d.openFactor,
          shouldOpen ? 1 : 0,
          9,
          dt
        );
        const slideOffset = 1.6 + d.openFactor * 2.6;
        if (d.axis === 'x') {
          d.leftLeaf.position.x = d.center.x - slideOffset;
          d.rightLeaf.position.x = d.center.x + slideOffset;
        } else {
          d.leftLeaf.position.z = d.center.z - slideOffset;
          d.rightLeaf.position.z = d.center.z + slideOffset;
        }
        if (d.openFactor > 0.6) {
          d.collider.minY = 999;
          d.collider.maxY = 999;
        } else {
          d.collider.minY = 0;
          d.collider.maxY = 3.7;
        }
      }

      for (let i = pickups.length - 1; i >= 0; i--) {
        const p = pickups[i];
        if (p.oneShot && p.cooldown > 0) {
          p.displayGroup.visible = false;
          p.ringMesh.visible = false;
          root.remove(p.displayGroup, p.ringMesh);
          pickups.splice(i, 1);
          continue;
        }
        if (p.despawnTimer !== undefined) {
          p.despawnTimer -= dt;
          if (p.despawnTimer <= 0) {
            root.remove(p.displayGroup, p.ringMesh);
            pickups.splice(i, 1);
            continue;
          }
        }
        if (p.cooldown > 0) {
          p.cooldown = Math.max(0, p.cooldown - dt);
          p.displayGroup.visible = false;
          p.ringMesh.visible = false;
        } else {
          p.displayGroup.visible = true;
          p.ringMesh.visible = true;
          p.displayGroup.rotation.y = elapsed * (p.kind === 'supply_crate' ? 0.55 : 1.65);
          if (p.kind !== 'supply_crate') {
            p.displayGroup.position.y =
              p.position.y + 0.15 + Math.sin(elapsed * 2.4) * 0.08;
          }
        }
      }
    },
    dispose: () => {
      disposed = true;
      for (const d of disposables) d.dispose();
      scene.remove(root);
    },
  };
}

import * as THREE from 'three';
import type { GraphicsQuality } from '../types/game';

interface PBRTextureSet {
  map: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  metalnessMap: THREE.CanvasTexture;
}

function createRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function heightToNormalCanvas(
  heightCanvas: HTMLCanvasElement,
  strength: number
): HTMLCanvasElement {
  const w = heightCanvas.width;
  const h = heightCanvas.height;
  const srcCtx = heightCanvas.getContext('2d')!;
  const srcData = srcCtx.getImageData(0, 0, w, h).data;

  const outCanvas = document.createElement('canvas');
  outCanvas.width = w;
  outCanvas.height = h;
  const outCtx = outCanvas.getContext('2d')!;
  const outImg = outCtx.createImageData(w, h);
  const dst = outImg.data;

  const sample = (x: number, y: number): number => {
    const wx = ((x % w) + w) % w;
    const wy = ((y % h) + h) % h;
    return srcData[(wy * w + wx) * 4] / 255;
  };

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const tl = sample(x - 1, y - 1);
      const t = sample(x, y - 1);
      const tr = sample(x + 1, y - 1);
      const l = sample(x - 1, y);
      const r = sample(x + 1, y);
      const bl = sample(x - 1, y + 1);
      const b = sample(x, y + 1);
      const br = sample(x + 1, y + 1);

      const dx = (tr + 2 * r + br - (tl + 2 * l + bl)) * strength;
      const dy = (bl + 2 * b + br - (tl + 2 * t + tr)) * strength;
      const dz = 1.0;

      const invLen = 1 / Math.sqrt(dx * dx + dy * dy + dz * dz);
      const nx = -dx * invLen;
      const ny = -dy * invLen;
      const nz = dz * invLen;

      const idx = (y * w + x) * 4;
      dst[idx] = Math.round((nx * 0.5 + 0.5) * 255);
      dst[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      dst[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      dst[idx + 3] = 255;
    }
  }

  outCtx.putImageData(outImg, 0, 0);
  return outCanvas;
}

function makeCanvas(
  size: number
): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  return [canvas, canvas.getContext('2d')!];
}

/**
 * Procedural 4-map PBR Material Library tailored for a Free Fire / REPULS.io
 * outdoor military battlefield & realistic firearm materials:
 * - Natural grass & earth terrain, weathered asphalt roads, concrete slabs
 * - Corrugated shipping containers in crimson red, cobalt blue, rust orange, olive & tan
 * - Burlap sandbags, military wooden crates, chain-link perimeter fencing
 * - Realistic rifle polymer, FDE Cerakote, parkerized steel, stainless steel, carbon weave & hollow optics
 */
export class PBRMaterialLibrary {
  private readonly textures: THREE.Texture[] = [];
  private readonly materials: THREE.Material[] = [];
  private readonly maxAnisotropy: number;
  private readonly texSize: number;

  public readonly concreteWall: THREE.MeshStandardMaterial;
  public readonly cleanTitaniumWall: THREE.MeshStandardMaterial;
  public readonly terracottaWall: THREE.MeshStandardMaterial;
  public readonly concreteFloor: THREE.MeshStandardMaterial;
  public readonly asphaltDeck: THREE.MeshStandardMaterial;
  public readonly grassGround: THREE.MeshStandardMaterial;
  public readonly damagedRoad: THREE.MeshStandardMaterial;
  public readonly sandbagMat: THREE.MeshStandardMaterial;
  public readonly woodCrate: THREE.MeshStandardMaterial;
  public readonly chainFence: THREE.MeshStandardMaterial;
  public readonly diamondPlate: THREE.MeshStandardMaterial;
  public readonly corrugatedSteel: THREE.MeshStandardMaterial;
  public readonly containerRed: THREE.MeshStandardMaterial;
  public readonly containerBlue: THREE.MeshStandardMaterial;
  public readonly containerOrange: THREE.MeshStandardMaterial;
  public readonly containerOlive: THREE.MeshStandardMaterial;
  public readonly containerTan: THREE.MeshStandardMaterial;
  public readonly containerBrown: THREE.MeshStandardMaterial;
  public readonly containerGrey: THREE.MeshStandardMaterial;
  public readonly camoNet: THREE.MeshStandardMaterial;
  public readonly camoCloth: THREE.MeshStandardMaterial;
  public readonly barbedWire: THREE.MeshStandardMaterial;
  public readonly ammoCrate: THREE.MeshStandardMaterial;
  public readonly fuelTank: THREE.MeshStandardMaterial;
  public readonly oliveArmor: THREE.MeshStandardMaterial;
  public readonly cobaltArmor: THREE.MeshStandardMaterial;
  public readonly rustOrangeArmor: THREE.MeshStandardMaterial;
  public readonly tanArmor: THREE.MeshStandardMaterial;
  public readonly tealLabPanel: THREE.MeshStandardMaterial;
  public readonly cyanWeaponArmor: THREE.MeshPhysicalMaterial;
  public readonly arcticWhiteArmor: THREE.MeshPhysicalMaterial;
  public readonly polymerBlack: THREE.MeshStandardMaterial;
  public readonly fdeTan: THREE.MeshPhysicalMaterial;
  public readonly parkerizedSteel: THREE.MeshPhysicalMaterial;
  public readonly stainlessSteel: THREE.MeshPhysicalMaterial;
  public readonly brushedGunmetal: THREE.MeshPhysicalMaterial;
  public readonly darkAnodized: THREE.MeshStandardMaterial;
  public readonly titaniumTrim: THREE.MeshPhysicalMaterial;
  public readonly carbonWeave: THREE.MeshPhysicalMaterial;
  public readonly gripKnurl: THREE.MeshStandardMaterial;
  public readonly hazardStripe: THREE.MeshStandardMaterial;
  public readonly catwalkGrate: THREE.MeshStandardMaterial;
  public readonly exoArmorPlate: THREE.MeshPhysicalMaterial;
  public readonly opticLens: THREE.MeshPhysicalMaterial;
  public readonly architecturalGlass: THREE.MeshPhysicalMaterial;
  public readonly coolantWater: THREE.MeshPhysicalMaterial;
  public readonly desertRock: THREE.MeshStandardMaterial;
  public readonly foliageLeaf: THREE.MeshStandardMaterial;
  public readonly barkWood: THREE.MeshStandardMaterial;
  public readonly runwayAsphalt: THREE.MeshStandardMaterial;
  public readonly aircraftFuselage: THREE.MeshStandardMaterial;

  constructor(
    renderer: THREE.WebGLRenderer,
    quality: GraphicsQuality,
    isSoftwareGl: boolean
  ) {
    this.maxAnisotropy =
      quality === 'low'
        ? 1
        : quality === 'medium'
          ? Math.min(4, renderer.capabilities.getMaxAnisotropy())
          : quality === 'high'
            ? Math.min(8, renderer.capabilities.getMaxAnisotropy())
            : Math.min(16, renderer.capabilities.getMaxAnisotropy());
    this.texSize = quality === 'low' ? 256 : quality === 'medium' ? 512 : 1024;

    const concreteSet = this.buildConcreteMaps(this.texSize, 4, 4, false);
    this.concreteWall = this.registerMat(
      new THREE.MeshStandardMaterial({
        map: concreteSet.map,
        normalMap: concreteSet.normalMap,
        normalScale: new THREE.Vector2(1.0, 1.0),
        roughnessMap: concreteSet.roughnessMap,
        metalnessMap: concreteSet.metalnessMap,
        roughness: 1.0,
        metalness: 1.0,
        envMapIntensity: 0.45,
      })
    );

    const tiWallSet = this.buildLabPanelMaps(
      this.texSize,
      '#9da8b4',
      '#748290',
      '#24303c',
      2,
      2
    );
    this.cleanTitaniumWall = this.registerMat(
      new THREE.MeshStandardMaterial({
        map: tiWallSet.map,
        normalMap: tiWallSet.normalMap,
        normalScale: new THREE.Vector2(0.85, 0.85),
        roughnessMap: tiWallSet.roughnessMap,
        metalnessMap: tiWallSet.metalnessMap,
        roughness: 1.0,
        metalness: 1.0,
        envMapIntensity: 0.55,
      })
    );

    const terraSet = this.buildLabPanelMaps(
      this.texSize,
      '#8f5e42',
      '#6d432c',
      '#422516',
      2,
      2
    );
    this.terracottaWall = this.registerMat(
      new THREE.MeshStandardMaterial({
        map: terraSet.map,
        normalMap: terraSet.normalMap,
        normalScale: new THREE.Vector2(0.95, 0.95),
        roughnessMap: terraSet.roughnessMap,
        metalnessMap: terraSet.metalnessMap,
        roughness: 1.0,
        metalness: 1.0,
        envMapIntensity: 0.4,
      })
    );

    const floorSet = this.buildCourtyardTileMaps(this.texSize, 6, 6);
    this.concreteFloor = this.registerMat(
      new THREE.MeshStandardMaterial({
        map: floorSet.map,
        normalMap: floorSet.normalMap,
        normalScale: new THREE.Vector2(0.95, 0.95),
        roughnessMap: floorSet.roughnessMap,
        metalnessMap: floorSet.metalnessMap,
        roughness: 1.0,
        metalness: 1.0,
        envMapIntensity: 0.42,
      })
    );

    const asphaltSet = this.buildDeckPlateMaps(this.texSize, 12, 12);
    this.asphaltDeck = this.registerMat(
      new THREE.MeshStandardMaterial({
        map: asphaltSet.map,
        normalMap: asphaltSet.normalMap,
        normalScale: new THREE.Vector2(0.9, 0.9),
        roughnessMap: asphaltSet.roughnessMap,
        metalnessMap: asphaltSet.metalnessMap,
        roughness: 1.0,
        metalness: 1.0,
        envMapIntensity: 0.45,
      })
    );

    const grassSet = this.buildGrassGroundMaps(this.texSize, 26, 26);
    this.grassGround = this.registerMat(
      new THREE.MeshStandardMaterial({
        map: grassSet.map,
        normalMap: grassSet.normalMap,
        normalScale: new THREE.Vector2(1.1, 1.1),
        roughnessMap: grassSet.roughnessMap,
        metalnessMap: grassSet.metalnessMap,
        roughness: 1.0,
        metalness: 1.0,
        envMapIntensity: 0.28,
      })
    );

    const roadSet = this.buildDamagedRoadMaps(this.texSize, 2, 14);
    this.damagedRoad = this.registerMat(
      new THREE.MeshStandardMaterial({
        map: roadSet.map,
        normalMap: roadSet.normalMap,
        normalScale: new THREE.Vector2(1.05, 1.05),
        roughnessMap: roadSet.roughnessMap,
        metalnessMap: roadSet.metalnessMap,
        roughness: 1.0,
        metalness: 1.0,
        envMapIntensity: 0.35,
      })
    );

    const sandbagSet = this.buildSandbagMaps(this.texSize, 4, 2);
    this.sandbagMat = this.registerMat(
      new THREE.MeshStandardMaterial({
        map: sandbagSet.map,
        normalMap: sandbagSet.normalMap,
        normalScale: new THREE.Vector2(1.35, 1.35),
        roughnessMap: sandbagSet.roughnessMap,
        metalnessMap: sandbagSet.metalnessMap,
        roughness: 1.0,
        metalness: 1.0,
        envMapIntensity: 0.26,
      })
    );

    const woodCrateSet = this.buildWoodCrateMaps(this.texSize, 1, 1);
    this.woodCrate = this.registerMat(
      new THREE.MeshStandardMaterial({
        map: woodCrateSet.map,
        normalMap: woodCrateSet.normalMap,
        normalScale: new THREE.Vector2(1.15, 1.15),
        roughnessMap: woodCrateSet.roughnessMap,
        metalnessMap: woodCrateSet.metalnessMap,
        roughness: 1.0,
        metalness: 1.0,
        envMapIntensity: 0.32,
      })
    );

    const fenceTex = this.buildChainFenceTexture(this.texSize, 6, 3);
    this.chainFence = this.registerMat(
      new THREE.MeshStandardMaterial({
        map: fenceTex,
        alphaTest: 0.45,
        transparent: true,
        side: THREE.DoubleSide,
        roughness: 0.38,
        metalness: 0.72,
        envMapIntensity: 0.8,
      })
    );

    const diamondSet = this.buildDiamondPlateMaps(this.texSize, 6, 6);
    this.diamondPlate = this.registerMat(
      new THREE.MeshStandardMaterial({
        map: diamondSet.map,
        normalMap: diamondSet.normalMap,
        normalScale: new THREE.Vector2(1.2, 1.2),
        roughnessMap: diamondSet.roughnessMap,
        metalnessMap: diamondSet.metalnessMap,
        roughness: 1.0,
        metalness: 1.0,
        envMapIntensity: 0.8,
      })
    );

    const corrSet = this.buildCorrugatedMaps(this.texSize, '#9da6b0', '#c2cbd4', 4, 2, 707);
    this.corrugatedSteel = this.registerMat(
      new THREE.MeshStandardMaterial({
        map: corrSet.map,
        normalMap: corrSet.normalMap,
        normalScale: new THREE.Vector2(1.25, 1.25),
        roughnessMap: corrSet.roughnessMap,
        metalnessMap: corrSet.metalnessMap,
        roughness: 1.0,
        metalness: 1.0,
        envMapIntensity: 0.72,
      })
    );

    const cRedSet = this.buildCorrugatedMaps(this.texSize, '#dc3535', '#9e2323', 3, 1, 711);
    this.containerRed = this.registerMat(
      new THREE.MeshStandardMaterial({
        map: cRedSet.map,
        normalMap: cRedSet.normalMap,
        normalScale: new THREE.Vector2(1.25, 1.25),
        roughnessMap: cRedSet.roughnessMap,
        metalnessMap: cRedSet.metalnessMap,
        roughness: 1.0,
        metalness: 1.0,
        envMapIntensity: 0.65,
      })
    );

    const cBlueSet = this.buildCorrugatedMaps(this.texSize, '#38bdf8', '#1d7db8', 3, 1, 712);
    this.containerBlue = this.registerMat(
      new THREE.MeshStandardMaterial({
        map: cBlueSet.map,
        normalMap: cBlueSet.normalMap,
        normalScale: new THREE.Vector2(1.25, 1.25),
        roughnessMap: cBlueSet.roughnessMap,
        metalnessMap: cBlueSet.metalnessMap,
        roughness: 1.0,
        metalness: 1.0,
        envMapIntensity: 0.68,
      })
    );

    const cOrangeSet = this.buildCorrugatedMaps(this.texSize, '#f97316', '#c25010', 3, 1, 713);
    this.containerOrange = this.registerMat(
      new THREE.MeshStandardMaterial({
        map: cOrangeSet.map,
        normalMap: cOrangeSet.normalMap,
        normalScale: new THREE.Vector2(1.25, 1.25),
        roughnessMap: cOrangeSet.roughnessMap,
        metalnessMap: cOrangeSet.metalnessMap,
        roughness: 1.0,
        metalness: 1.0,
        envMapIntensity: 0.65,
      })
    );

    const cOliveSet = this.buildCorrugatedMaps(this.texSize, '#658c4a', '#466434', 3, 1, 714);
    this.containerOlive = this.registerMat(
      new THREE.MeshStandardMaterial({
        map: cOliveSet.map,
        normalMap: cOliveSet.normalMap,
        normalScale: new THREE.Vector2(1.25, 1.25),
        roughnessMap: cOliveSet.roughnessMap,
        metalnessMap: cOliveSet.metalnessMap,
        roughness: 1.0,
        metalness: 1.0,
        envMapIntensity: 0.6,
      })
    );

    const cTanSet = this.buildCorrugatedMaps(this.texSize, '#eab308', '#b58410', 3, 1, 715);
    this.containerTan = this.registerMat(
      new THREE.MeshStandardMaterial({
        map: cTanSet.map,
        normalMap: cTanSet.normalMap,
        normalScale: new THREE.Vector2(1.25, 1.25),
        roughnessMap: cTanSet.roughnessMap,
        metalnessMap: cTanSet.metalnessMap,
        roughness: 1.0,
        metalness: 1.0,
        envMapIntensity: 0.58,
      })
    );

    const cBrownSet = this.buildCorrugatedMaps(this.texSize, '#c99766', '#946a42', 3, 1, 716);
    this.containerBrown = this.registerMat(
      new THREE.MeshStandardMaterial({
        map: cBrownSet.map,
        normalMap: cBrownSet.normalMap,
        normalScale: new THREE.Vector2(1.25, 1.25),
        roughnessMap: cBrownSet.roughnessMap,
        metalnessMap: cBrownSet.metalnessMap,
        roughness: 1.0,
        metalness: 1.0,
        envMapIntensity: 0.58,
      })
    );

    const cGreySet = this.buildCorrugatedMaps(this.texSize, '#b6bec8', '#8c96a2', 3, 1, 717);
    this.containerGrey = this.registerMat(
      new THREE.MeshStandardMaterial({
        map: cGreySet.map,
        normalMap: cGreySet.normalMap,
        normalScale: new THREE.Vector2(1.25, 1.25),
        roughnessMap: cGreySet.roughnessMap,
        metalnessMap: cGreySet.metalnessMap,
        roughness: 1.0,
        metalness: 1.0,
        envMapIntensity: 0.64,
      })
    );

    const camoNetTex = this.buildCamoNetTexture(this.texSize, 4, 4);
    this.camoNet = this.registerMat(
      new THREE.MeshStandardMaterial({
        map: camoNetTex,
        alphaTest: 0.42,
        transparent: true,
        side: THREE.DoubleSide,
        roughness: 0.88,
        metalness: 0.04,
        envMapIntensity: 0.35,
      })
    );

    const camoClothSet = this.buildCamoClothMaps(this.texSize, 2, 2);
    this.camoCloth = this.registerMat(
      new THREE.MeshStandardMaterial({
        map: camoClothSet.map,
        normalMap: camoClothSet.normalMap,
        normalScale: new THREE.Vector2(0.95, 0.95),
        roughnessMap: camoClothSet.roughnessMap,
        metalnessMap: camoClothSet.metalnessMap,
        roughness: 1.0,
        metalness: 1.0,
        side: THREE.DoubleSide,
        envMapIntensity: 0.3,
      })
    );

    const barbedTex = this.buildBarbedWireTexture(this.texSize, 8, 1);
    this.barbedWire = this.registerMat(
      new THREE.MeshStandardMaterial({
        map: barbedTex,
        alphaTest: 0.38,
        transparent: true,
        side: THREE.DoubleSide,
        roughness: 0.36,
        metalness: 0.78,
        envMapIntensity: 0.85,
      })
    );

    const ammoCrateSet = this.buildAmmoCrateMaps(this.texSize, 1, 1);
    this.ammoCrate = this.registerMat(
      new THREE.MeshStandardMaterial({
        map: ammoCrateSet.map,
        normalMap: ammoCrateSet.normalMap,
        normalScale: new THREE.Vector2(1.1, 1.1),
        roughnessMap: ammoCrateSet.roughnessMap,
        metalnessMap: ammoCrateSet.metalnessMap,
        roughness: 1.0,
        metalness: 1.0,
        envMapIntensity: 0.48,
      })
    );

    const fuelSet = this.buildPaintedArmorMaps(
      this.texSize,
      '#8b7c5e',
      '#a89a7a',
      2,
      1
    );
    this.fuelTank = this.registerMat(
      new THREE.MeshStandardMaterial({
        map: fuelSet.map,
        normalMap: fuelSet.normalMap,
        normalScale: new THREE.Vector2(0.95, 0.95),
        roughnessMap: fuelSet.roughnessMap,
        metalnessMap: fuelSet.metalnessMap,
        roughness: 1.0,
        metalness: 1.0,
        envMapIntensity: 0.62,
      })
    );

    const oliveSet = this.buildPaintedArmorMaps(
      this.texSize,
      '#465d40',
      '#7d8a76',
      2,
      2
    );
    this.oliveArmor = this.registerMat(
      new THREE.MeshStandardMaterial({
        map: oliveSet.map,
        normalMap: oliveSet.normalMap,
        normalScale: new THREE.Vector2(0.85, 0.85),
        roughnessMap: oliveSet.roughnessMap,
        metalnessMap: oliveSet.metalnessMap,
        roughness: 1.0,
        metalness: 1.0,
        envMapIntensity: 0.62,
      })
    );

    const cobaltSet = this.buildPaintedArmorMaps(
      this.texSize,
      '#245484',
      '#6895be',
      2,
      2
    );
    this.cobaltArmor = this.registerMat(
      new THREE.MeshStandardMaterial({
        map: cobaltSet.map,
        normalMap: cobaltSet.normalMap,
        normalScale: new THREE.Vector2(0.85, 0.85),
        roughnessMap: cobaltSet.roughnessMap,
        metalnessMap: cobaltSet.metalnessMap,
        roughness: 1.0,
        metalness: 1.0,
        envMapIntensity: 0.68,
      })
    );

    const rustOrangeSet = this.buildPaintedArmorMaps(
      this.texSize,
      '#b85422',
      '#d98b5f',
      2,
      2
    );
    this.rustOrangeArmor = this.registerMat(
      new THREE.MeshStandardMaterial({
        map: rustOrangeSet.map,
        normalMap: rustOrangeSet.normalMap,
        normalScale: new THREE.Vector2(0.85, 0.85),
        roughnessMap: rustOrangeSet.roughnessMap,
        metalnessMap: rustOrangeSet.metalnessMap,
        roughness: 1.0,
        metalness: 1.0,
        envMapIntensity: 0.62,
      })
    );

    const tanArmorSet = this.buildPaintedArmorMaps(
      this.texSize,
      '#a68e68',
      '#cab695',
      2,
      2
    );
    this.tanArmor = this.registerMat(
      new THREE.MeshStandardMaterial({
        map: tanArmorSet.map,
        normalMap: tanArmorSet.normalMap,
        normalScale: new THREE.Vector2(0.85, 0.85),
        roughnessMap: tanArmorSet.roughnessMap,
        metalnessMap: tanArmorSet.metalnessMap,
        roughness: 1.0,
        metalness: 1.0,
        envMapIntensity: 0.56,
      })
    );

    const tealLabSet = this.buildPaintedArmorMaps(
      this.texSize,
      '#1f5c6e',
      '#63a0b0',
      2,
      2
    );
    this.tealLabPanel = this.registerMat(
      new THREE.MeshStandardMaterial({
        map: tealLabSet.map,
        normalMap: tealLabSet.normalMap,
        normalScale: new THREE.Vector2(0.85, 0.85),
        roughnessMap: tealLabSet.roughnessMap,
        metalnessMap: tealLabSet.metalnessMap,
        roughness: 1.0,
        metalness: 1.0,
        envMapIntensity: 0.72,
      })
    );

    const cyanWeaponSet = this.buildPaintedArmorMaps(
      this.texSize,
      '#246d94',
      '#6db5d8',
      1,
      1
    );
    this.cyanWeaponArmor = this.registerMat(
      new THREE.MeshPhysicalMaterial({
        map: cyanWeaponSet.map,
        normalMap: cyanWeaponSet.normalMap,
        normalScale: new THREE.Vector2(0.6, 0.6),
        roughnessMap: cyanWeaponSet.roughnessMap,
        metalnessMap: cyanWeaponSet.metalnessMap,
        roughness: 1.0,
        metalness: 1.0,
        clearcoat: 0.35,
        clearcoatRoughness: 0.28,
        envMapIntensity: 0.85,
      })
    );

    const arcticSet = this.buildPaintedArmorMaps(
      this.texSize,
      '#b7c0ca',
      '#dde4ec',
      1,
      1
    );
    this.arcticWhiteArmor = this.registerMat(
      new THREE.MeshPhysicalMaterial({
        map: arcticSet.map,
        normalMap: arcticSet.normalMap,
        normalScale: new THREE.Vector2(0.55, 0.55),
        roughnessMap: arcticSet.roughnessMap,
        metalnessMap: arcticSet.metalnessMap,
        roughness: 1.0,
        metalness: 1.0,
        clearcoat: 0.3,
        clearcoatRoughness: 0.3,
        envMapIntensity: 0.72,
      })
    );

    // Realistic Military Weapon Materials
    const polymerSet = this.buildPolymerMaps(this.texSize);
    this.polymerBlack = this.registerMat(
      new THREE.MeshStandardMaterial({
        map: polymerSet.map,
        normalMap: polymerSet.normalMap,
        normalScale: new THREE.Vector2(0.8, 0.8),
        roughnessMap: polymerSet.roughnessMap,
        metalnessMap: polymerSet.metalnessMap,
        roughness: 1.0,
        metalness: 1.0,
        envMapIntensity: 0.52,
      })
    );

    const fdeSet = this.buildPaintedArmorMaps(
      this.texSize,
      '#9a8361',
      '#bfa987',
      1,
      1
    );
    this.fdeTan = this.registerMat(
      new THREE.MeshPhysicalMaterial({
        map: fdeSet.map,
        normalMap: fdeSet.normalMap,
        normalScale: new THREE.Vector2(0.6, 0.6),
        roughnessMap: fdeSet.roughnessMap,
        metalnessMap: fdeSet.metalnessMap,
        roughness: 1.0,
        metalness: 1.0,
        clearcoat: 0.18,
        clearcoatRoughness: 0.42,
        envMapIntensity: 0.76,
      })
    );

    const parkSet = this.buildBrushedMetalMaps(this.texSize, '#2c333d', 216);
    this.parkerizedSteel = this.registerMat(
      new THREE.MeshPhysicalMaterial({
        map: parkSet.map,
        normalMap: parkSet.normalMap,
        normalScale: new THREE.Vector2(0.6, 0.6),
        roughnessMap: parkSet.roughnessMap,
        metalnessMap: parkSet.metalnessMap,
        roughness: 1.0,
        metalness: 1.0,
        anisotropy: isSoftwareGl ? 0 : 0.65,
        envMapIntensity: 0.95,
      })
    );

    const stainSet = this.buildBrushedMetalMaps(this.texSize, '#8a95a3', 240);
    this.stainlessSteel = this.registerMat(
      new THREE.MeshPhysicalMaterial({
        map: stainSet.map,
        normalMap: stainSet.normalMap,
        normalScale: new THREE.Vector2(0.45, 0.45),
        roughnessMap: stainSet.roughnessMap,
        metalnessMap: stainSet.metalnessMap,
        roughness: 1.0,
        metalness: 1.0,
        anisotropy: isSoftwareGl ? 0 : 0.85,
        envMapIntensity: 1.15,
      })
    );

    const exoSet = this.buildPaintedArmorMaps(
      this.texSize,
      '#465642',
      '#8a9986',
      1,
      1
    );
    this.exoArmorPlate = this.registerMat(
      new THREE.MeshPhysicalMaterial({
        map: exoSet.map,
        normalMap: exoSet.normalMap,
        normalScale: new THREE.Vector2(0.7, 0.7),
        roughnessMap: exoSet.roughnessMap,
        metalnessMap: exoSet.metalnessMap,
        roughness: 1.0,
        metalness: 1.0,
        clearcoat: 0.24,
        clearcoatRoughness: 0.38,
        envMapIntensity: 0.82,
      })
    );

    const gunmetalSet = this.buildBrushedMetalMaps(this.texSize, '#2e3642', 220);
    this.brushedGunmetal = this.registerMat(
      new THREE.MeshPhysicalMaterial({
        map: gunmetalSet.map,
        normalMap: gunmetalSet.normalMap,
        normalScale: new THREE.Vector2(0.55, 0.55),
        roughnessMap: gunmetalSet.roughnessMap,
        metalnessMap: gunmetalSet.metalnessMap,
        roughness: 1.0,
        metalness: 1.0,
        anisotropy: isSoftwareGl ? 0 : 0.75,
        envMapIntensity: 1.0,
      })
    );

    const darkMetalSet = this.buildBrushedMetalMaps(this.texSize, '#171c23', 210);
    this.darkAnodized = this.registerMat(
      new THREE.MeshStandardMaterial({
        map: darkMetalSet.map,
        normalMap: darkMetalSet.normalMap,
        normalScale: new THREE.Vector2(0.45, 0.45),
        roughnessMap: darkMetalSet.roughnessMap,
        metalnessMap: darkMetalSet.metalnessMap,
        roughness: 1.0,
        metalness: 1.0,
        envMapIntensity: 0.88,
      })
    );

    const tiSet = this.buildBrushedMetalMaps(this.texSize, '#7b8794', 238);
    this.titaniumTrim = this.registerMat(
      new THREE.MeshPhysicalMaterial({
        map: tiSet.map,
        normalMap: tiSet.normalMap,
        normalScale: new THREE.Vector2(0.45, 0.45),
        roughnessMap: tiSet.roughnessMap,
        metalnessMap: tiSet.metalnessMap,
        roughness: 1.0,
        metalness: 1.0,
        anisotropy: isSoftwareGl ? 0 : 0.8,
        envMapIntensity: 1.1,
      })
    );

    const carbonSet = this.buildCarbonMaps(this.texSize, 3, 3);
    this.carbonWeave = this.registerMat(
      new THREE.MeshPhysicalMaterial({
        map: carbonSet.map,
        normalMap: carbonSet.normalMap,
        normalScale: new THREE.Vector2(0.6, 0.6),
        roughnessMap: carbonSet.roughnessMap,
        metalnessMap: carbonSet.metalnessMap,
        roughness: 1.0,
        metalness: 1.0,
        clearcoat: 0.5,
        clearcoatRoughness: 0.25,
        envMapIntensity: 0.85,
      })
    );

    const knurlSet = this.buildKnurlMaps(this.texSize, 4, 4);
    this.gripKnurl = this.registerMat(
      new THREE.MeshStandardMaterial({
        map: knurlSet.map,
        normalMap: knurlSet.normalMap,
        normalScale: new THREE.Vector2(1.1, 1.1),
        roughnessMap: knurlSet.roughnessMap,
        metalnessMap: knurlSet.metalnessMap,
        roughness: 1.0,
        metalness: 1.0,
        envMapIntensity: 0.45,
      })
    );

    const hazardSet = this.buildHazardMaps(this.texSize, 4, 1);
    this.hazardStripe = this.registerMat(
      new THREE.MeshStandardMaterial({
        map: hazardSet.map,
        normalMap: hazardSet.normalMap,
        normalScale: new THREE.Vector2(0.7, 0.7),
        roughnessMap: hazardSet.roughnessMap,
        metalnessMap: hazardSet.metalnessMap,
        roughness: 1.0,
        metalness: 1.0,
        envMapIntensity: 0.65,
      })
    );

    const grateSet = this.buildGrateMaps(this.texSize, 4, 4);
    this.catwalkGrate = this.registerMat(
      new THREE.MeshStandardMaterial({
        map: grateSet.map,
        normalMap: grateSet.normalMap,
        normalScale: new THREE.Vector2(1.15, 1.15),
        roughnessMap: grateSet.roughnessMap,
        metalnessMap: grateSet.metalnessMap,
        roughness: 1.0,
        metalness: 1.0,
        envMapIntensity: 0.85,
      })
    );

    this.opticLens = this.registerMat(
      new THREE.MeshPhysicalMaterial({
        color: 0x38bdf8,
        roughness: 0.05,
        metalness: 0.04,
        transparent: true,
        opacity: 0.13,
        clearcoat: 0.35,
        clearcoatRoughness: 0.08,
        depthWrite: false,
        side: THREE.DoubleSide,
        envMapIntensity: 0.32,
      })
    );

    this.architecturalGlass = this.registerMat(
      new THREE.MeshPhysicalMaterial({
        color: 0x38bdf8,
        emissive: 0x0e7490,
        emissiveIntensity: 0.22,
        roughness: 0.08,
        metalness: 0.12,
        transparent: true,
        opacity: 0.4,
        clearcoat: 0.85,
        clearcoatRoughness: 0.08,
        depthWrite: false,
        side: THREE.DoubleSide,
        envMapIntensity: 0.9,
      })
    );

    const waterSet = this.buildWaterMaps(this.texSize, 4, 16);
    this.coolantWater = this.registerMat(
      new THREE.MeshPhysicalMaterial({
        map: waterSet.map,
        normalMap: waterSet.normalMap,
        normalScale: new THREE.Vector2(0.7, 0.7),
        roughness: 0.1,
        metalness: 0.12,
        emissive: 0x0d9488,
        emissiveIntensity: 0.32,
        clearcoat: 0.9,
        clearcoatRoughness: 0.1,
        envMapIntensity: 1.0,
      })
    );

    const rockSet = this.buildRockMaps(this.texSize, 16, 16);
    this.desertRock = this.registerMat(
      new THREE.MeshStandardMaterial({
        map: rockSet.map,
        normalMap: rockSet.normalMap,
        normalScale: new THREE.Vector2(1.2, 1.2),
        roughnessMap: rockSet.roughnessMap,
        metalnessMap: rockSet.metalnessMap,
        roughness: 1.0,
        metalness: 1.0,
        envMapIntensity: 0.34,
      })
    );

    this.foliageLeaf = this.registerMat(
      new THREE.MeshStandardMaterial({
        color: 0x39693d,
        roughness: 0.78,
        metalness: 0.02,
        envMapIntensity: 0.36,
      })
    );

    this.barkWood = this.registerMat(
      new THREE.MeshStandardMaterial({
        color: 0x523929,
        roughness: 0.9,
        metalness: 0.02,
        envMapIntensity: 0.25,
      })
    );

    const runwaySet = this.buildRunwayAsphaltMaps(this.texSize, 4, 24);
    this.runwayAsphalt = this.registerMat(
      new THREE.MeshStandardMaterial({
        map: runwaySet.map,
        normalMap: runwaySet.normalMap,
        normalScale: new THREE.Vector2(0.95, 0.95),
        roughnessMap: runwaySet.roughnessMap,
        metalnessMap: runwaySet.metalnessMap,
        roughness: 1.0,
        metalness: 1.0,
        envMapIntensity: 0.36,
      })
    );

    const aircraftSet = this.buildLabPanelMaps(
      this.texSize,
      '#6c7680',
      '#565f69',
      '#2d353e',
      3,
      3
    );
    this.aircraftFuselage = this.registerMat(
      new THREE.MeshStandardMaterial({
        map: aircraftSet.map,
        normalMap: aircraftSet.normalMap,
        normalScale: new THREE.Vector2(0.65, 0.65),
        roughnessMap: aircraftSet.roughnessMap,
        metalnessMap: aircraftSet.metalnessMap,
        roughness: 1.0,
        metalness: 1.0,
        envMapIntensity: 0.68,
      })
    );
  }

  private registerMat<T extends THREE.Material>(mat: T): T {
    this.materials.push(mat);
    return mat;
  }

  private finalizeSet(
    albedoCanvas: HTMLCanvasElement,
    heightCanvas: HTMLCanvasElement,
    roughCanvas: HTMLCanvasElement,
    metalCanvas: HTMLCanvasElement,
    normalStrength: number,
    repeatX: number,
    repeatY: number
  ): PBRTextureSet {
    const normalCanvas = heightToNormalCanvas(heightCanvas, normalStrength);

    const map = new THREE.CanvasTexture(albedoCanvas);
    map.colorSpace = THREE.SRGBColorSpace;
    const normalMap = new THREE.CanvasTexture(normalCanvas);
    const roughnessMap = new THREE.CanvasTexture(roughCanvas);
    const metalnessMap = new THREE.CanvasTexture(metalCanvas);

    for (const tex of [map, normalMap, roughnessMap, metalnessMap]) {
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      tex.repeat.set(repeatX, repeatY);
      tex.anisotropy = this.maxAnisotropy;
      tex.needsUpdate = true;
      this.textures.push(tex);
    }

    return { map, normalMap, roughnessMap, metalnessMap };
  }

  private buildGrassGroundMaps(
    s: number,
    rx: number,
    ry: number
  ): PBRTextureSet {
    const [aC, a] = makeCanvas(s);
    const [hC, h] = makeCanvas(s);
    const [rC, r] = makeCanvas(s);
    const [mC, m] = makeCanvas(s);
    const rng = createRng(4242);

    // Sun-lit light sand & warm meadow battlefield terrain
    a.fillStyle = '#7b8f54';
    a.fillRect(0, 0, s, s);
    h.fillStyle = '#7e7e7e';
    h.fillRect(0, 0, s, s);
    r.fillStyle = '#e4e4e4';
    r.fillRect(0, 0, s, s);
    m.fillStyle = '#080808';
    m.fillRect(0, 0, s, s);

    // Light sand & dry grass mottling patches
    for (let i = 0; i < 60; i++) {
      const x = rng() * s;
      const y = rng() * s;
      const rad = s * (0.04 + rng() * 0.1);
      const isEarth = rng() > 0.5;
      a.fillStyle = isEarth
        ? 'rgba(182,162,126,0.42)'
        : 'rgba(116,144,78,0.34)';
      a.beginPath();
      a.arc(x, y, rad, 0, Math.PI * 2);
      a.fill();
    }

    // Crisp grass tufts & light pebble detail
    for (let i = 0; i < s * 14; i++) {
      const x = rng() * s;
      const y = rng() * s;
      const w = 1 + rng() * 2.2;
      const len = 2 + rng() * 4.5;
      const shade = rng();
      if (shade < 0.35) a.fillStyle = 'rgba(96,120,66,0.38)';
      else if (shade < 0.7) a.fillStyle = 'rgba(154,174,108,0.36)';
      else a.fillStyle = 'rgba(202,184,148,0.36)';
      a.fillRect(x, y, w, len);

      const hv = Math.floor(105 + rng() * 68);
      h.fillStyle = `rgba(${hv},${hv},${hv},0.35)`;
      h.fillRect(x, y, w, len);

      const rv = Math.floor(215 + rng() * 35);
      r.fillStyle = `rgba(${rv},${rv},${rv},0.25)`;
      r.fillRect(x, y, w * 1.4, len);
    }

    return this.finalizeSet(aC, hC, rC, mC, 2.8, rx, ry);
  }

  private buildDamagedRoadMaps(
    s: number,
    rx: number,
    ry: number
  ): PBRTextureSet {
    const [aC, a] = makeCanvas(s);
    const [hC, h] = makeCanvas(s);
    const [rC, r] = makeCanvas(s);
    const [mC, m] = makeCanvas(s);
    const rng = createRng(8844);

    a.fillStyle = '#7e8690';
    a.fillRect(0, 0, s, s);
    h.fillStyle = '#828282';
    h.fillRect(0, 0, s, s);
    r.fillStyle = '#dcdcdc';
    r.fillRect(0, 0, s, s);
    m.fillStyle = '#121212';
    m.fillRect(0, 0, s, s);

    // Light grey asphalt aggregate grain
    for (let i = 0; i < s * 16; i++) {
      const x = rng() * s;
      const y = rng() * s;
      const sz = 1 + rng() * 2.0;
      const v = Math.floor(108 + rng() * 38);
      a.fillStyle = `rgba(${v},${v + 2},${v + 4},0.32)`;
      a.fillRect(x, y, sz, sz);
      const hv = Math.floor(108 + rng() * 48);
      h.fillStyle = `rgba(${hv},${hv},${hv},0.3)`;
      h.fillRect(x, y, sz, sz);
    }

    // Subtle dirt shoulders & worn dashed tactical center stripe
    a.fillStyle = 'rgba(92,80,62,0.45)';
    a.fillRect(0, 0, s * 0.04, s);
    a.fillRect(s * 0.96, 0, s * 0.04, s);

    a.fillStyle = 'rgba(202,162,74,0.72)';
    const dashW = Math.max(3, s * 0.028);
    a.fillRect(s * 0.5 - dashW * 0.5, s * 0.1, dashW, s * 0.34);
    a.fillRect(s * 0.5 - dashW * 0.5, s * 0.6, dashW, s * 0.34);

    // Weathered cracks
    a.strokeStyle = 'rgba(14,17,22,0.72)';
    h.strokeStyle = '#2a2a2a';
    a.lineWidth = Math.max(1.5, s * 0.006);
    h.lineWidth = Math.max(1.5, s * 0.006);
    for (let c = 0; c < 6; c++) {
      let cx = rng() * s;
      let cy = rng() * s;
      a.beginPath();
      h.beginPath();
      a.moveTo(cx, cy);
      h.moveTo(cx, cy);
      for (let seg = 0; seg < 6; seg++) {
        cx += (rng() - 0.5) * s * 0.16;
        cy += (rng() - 0.5) * s * 0.16;
        a.lineTo(cx, cy);
        h.lineTo(cx, cy);
      }
      a.stroke();
      h.stroke();
    }

    return this.finalizeSet(aC, hC, rC, mC, 2.9, rx, ry);
  }

  private buildSandbagMaps(s: number, rx: number, ry: number): PBRTextureSet {
    const [aC, a] = makeCanvas(s);
    const [hC, h] = makeCanvas(s);
    const [rC, r] = makeCanvas(s);
    const [mC, m] = makeCanvas(s);
    const rng = createRng(5150);

    a.fillStyle = '#9c8867';
    a.fillRect(0, 0, s, s);
    h.fillStyle = '#7c7c7c';
    h.fillRect(0, 0, s, s);
    r.fillStyle = '#e8e8e8';
    r.fillRect(0, 0, s, s);
    m.fillStyle = '#080808';
    m.fillRect(0, 0, s, s);

    // Stacked pillowy burlap sandbag courses
    const rows = 4;
    const cols = 2;
    const rw = s / cols;
    const rh = s / rows;
    for (let row = 0; row < rows; row++) {
      const xShift = (row % 2) * (rw * 0.5);
      for (let col = -1; col <= cols; col++) {
        const bx = col * rw + xShift;
        const by = row * rh;
        const grad = a.createRadialGradient(
          bx + rw * 0.5,
          by + rh * 0.5,
          rh * 0.1,
          bx + rw * 0.5,
          by + rh * 0.5,
          rw * 0.65
        );
        grad.addColorStop(0, '#b39e79');
        grad.addColorStop(0.75, '#95805d');
        grad.addColorStop(1, '#584933');
        a.fillStyle = grad;
        a.fillRect(bx + 2, by + 2, rw - 4, rh - 4);

        const hGrad = h.createRadialGradient(
          bx + rw * 0.5,
          by + rh * 0.5,
          rh * 0.08,
          bx + rw * 0.5,
          by + rh * 0.5,
          rw * 0.62
        );
        hGrad.addColorStop(0, '#ececec');
        hGrad.addColorStop(0.7, '#a8a8a8');
        hGrad.addColorStop(1, '#262626');
        h.fillStyle = hGrad;
        h.fillRect(bx + 2, by + 2, rw - 4, rh - 4);
      }
    }

    // Fine burlap weave cross-threads
    const step = Math.max(3, Math.floor(s / 48));
    a.fillStyle = 'rgba(55,44,30,0.16)';
    for (let i = 0; i < s; i += step) {
      a.fillRect(i, 0, 1, s);
      a.fillRect(0, i, s, 1);
    }
    for (let i = 0; i < s * 3; i++) {
      const x = rng() * s;
      const y = rng() * s;
      a.fillStyle = rng() > 0.5 ? 'rgba(220,200,165,0.1)' : 'rgba(40,32,20,0.12)';
      a.fillRect(x, y, 2, 2);
    }

    return this.finalizeSet(aC, hC, rC, mC, 3.6, rx, ry);
  }

  private buildWoodCrateMaps(s: number, rx: number, ry: number): PBRTextureSet {
    const [aC, a] = makeCanvas(s);
    const [hC, h] = makeCanvas(s);
    const [rC, r] = makeCanvas(s);
    const [mC, m] = makeCanvas(s);
    const rng = createRng(6262);

    a.fillStyle = '#6e5a3b';
    a.fillRect(0, 0, s, s);
    h.fillStyle = '#848484';
    h.fillRect(0, 0, s, s);
    r.fillStyle = '#d8d8d8';
    r.fillRect(0, 0, s, s);
    m.fillStyle = '#121212';
    m.fillRect(0, 0, s, s);

    const planks = 6;
    const ph = s / planks;
    for (let p = 0; p < planks; p++) {
      const py = p * ph;
      const tone = Math.floor(96 + rng() * 24);
      a.fillStyle = `rgb(${tone},${Math.floor(tone * 0.82)},${Math.floor(tone * 0.54)})`;
      a.fillRect(0, py + 2, s, ph - 4);
      a.fillStyle = 'rgba(24,18,10,0.65)';
      a.fillRect(0, py, s, 2);
      h.fillStyle = '#2e2e2e';
      h.fillRect(0, py, s, 3);
    }

    // Wood grain streaks
    for (let i = 0; i < s * 2; i++) {
      const x = rng() * s;
      const y = rng() * s;
      const w = 14 + rng() * (s * 0.25);
      a.fillStyle = rng() > 0.5 ? 'rgba(35,25,14,0.15)' : 'rgba(195,165,120,0.1)';
      a.fillRect(x, y, w, 1.5);
    }

    // Outer crate reinforcement frame + diagonal brace
    const fw = Math.max(4, s * 0.11);
    a.strokeStyle = '#53432c';
    a.lineWidth = fw;
    a.strokeRect(fw * 0.5, fw * 0.5, s - fw, s - fw);
    h.strokeStyle = '#c8c8c8';
    h.lineWidth = fw;
    h.strokeRect(fw * 0.5, fw * 0.5, s - fw, s - fw);

    // Tactical white military stencil band
    a.fillStyle = 'rgba(235,228,210,0.58)';
    a.fillRect(s * 0.22, s * 0.44, s * 0.56, s * 0.08);
    a.fillStyle = 'rgba(28,24,18,0.75)';
    a.fillRect(s * 0.26, s * 0.46, s * 0.18, s * 0.04);
    a.fillRect(s * 0.48, s * 0.46, s * 0.24, s * 0.04);

    return this.finalizeSet(aC, hC, rC, mC, 3.0, rx, ry);
  }

  private buildChainFenceTexture(
    s: number,
    rx: number,
    ry: number
  ): THREE.CanvasTexture {
    const [c, ctx] = makeCanvas(s);
    ctx.clearRect(0, 0, s, s);

    const cells = 12;
    const step = s / cells;
    ctx.lineWidth = Math.max(2, s * 0.012);
    ctx.strokeStyle = '#8b95a2';

    for (let i = -cells; i <= cells * 2; i++) {
      ctx.beginPath();
      ctx.moveTo(i * step, 0);
      ctx.lineTo((i + cells) * step, s);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(i * step, 0);
      ctx.lineTo((i - cells) * step, s);
      ctx.stroke();
    }

    // Top & bottom tension wire highlights
    ctx.fillStyle = '#6f7986';
    ctx.fillRect(0, 0, s, Math.max(3, s * 0.025));
    ctx.fillRect(0, s - Math.max(3, s * 0.025), s, Math.max(3, s * 0.025));

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(rx, ry);
    tex.anisotropy = this.maxAnisotropy;
    tex.needsUpdate = true;
    this.textures.push(tex);
    return tex;
  }

  private buildPolymerMaps(s: number): PBRTextureSet {
    const [aC, a] = makeCanvas(s);
    const [hC, h] = makeCanvas(s);
    const [rC, r] = makeCanvas(s);
    const [mC, m] = makeCanvas(s);
    const rng = createRng(1911);

    a.fillStyle = '#181c22';
    a.fillRect(0, 0, s, s);
    h.fillStyle = '#808080';
    h.fillRect(0, 0, s, s);
    r.fillStyle = '#c2c2c2';
    r.fillRect(0, 0, s, s);
    m.fillStyle = '#161616';
    m.fillRect(0, 0, s, s);

    for (let i = 0; i < s * 10; i++) {
      const x = rng() * s;
      const y = rng() * s;
      const bright = rng() > 0.5;
      a.fillStyle = bright ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.05)';
      a.fillRect(x, y, 2, 2);
      const hv = bright ? 142 : 114;
      h.fillStyle = `rgb(${hv},${hv},${hv})`;
      h.fillRect(x, y, 2, 2);
    }

    return this.finalizeSet(aC, hC, rC, mC, 2.0, 2, 2);
  }

  private buildConcreteMaps(
    s: number,
    rx: number,
    ry: number,
    floorSeams: boolean
  ): PBRTextureSet {
    const [aC, a] = makeCanvas(s);
    const [hC, h] = makeCanvas(s);
    const [rC, r] = makeCanvas(s);
    const [mC, m] = makeCanvas(s);
    const rng = createRng(floorSeams ? 1041 : 911);

    a.fillStyle = floorSeams ? '#b2b6bc' : '#bfc4ca';
    a.fillRect(0, 0, s, s);
    h.fillStyle = '#808080';
    h.fillRect(0, 0, s, s);
    r.fillStyle = '#d4d4d4';
    r.fillRect(0, 0, s, s);
    m.fillStyle = '#141414';
    m.fillRect(0, 0, s, s);

    for (let y = 0; y < s; y += Math.max(8, Math.floor(s / 8))) {
      a.fillStyle = 'rgba(70,76,82,0.12)';
      a.fillRect(0, y, s, 2);
    }

    for (let i = 0; i < s * 9; i++) {
      const x = rng() * s;
      const y = rng() * s;
      const rad = 0.8 + rng() * 2.5;
      const v = Math.floor(156 + rng() * 38);
      a.fillStyle = `rgba(${v},${v + 2},${v + 4},0.24)`;
      a.fillRect(x, y, rad, rad);

      const hv = Math.floor(108 + rng() * 40);
      h.fillStyle = `rgba(${hv},${hv},${hv},0.28)`;
      h.fillRect(x, y, rad, rad);

      const rv = Math.floor(192 + rng() * 52);
      r.fillStyle = `rgba(${rv},${rv},${rv},0.22)`;
      r.fillRect(x, y, rad * 1.4, rad * 1.4);
    }

    const step = s / 2;
    const seamW = Math.max(2, s * 0.01);
    a.fillStyle = 'rgba(110,116,122,0.45)';
    h.fillStyle = '#2d2d2d';
    r.fillStyle = '#ececec';
    for (let i = 0; i < 2; i++) {
      const p = i * step;
      a.fillRect(p, 0, seamW, s);
      a.fillRect(0, p, s, seamW);
      h.fillRect(p, 0, seamW, s);
      h.fillRect(0, p, s, seamW);
      r.fillRect(p, 0, seamW, s);
      r.fillRect(0, p, s, seamW);
    }

    return this.finalizeSet(aC, hC, rC, mC, 2.7, rx, ry);
  }

  private buildLabPanelMaps(
    s: number,
    baseHex: string,
    midHex: string,
    seamHex: string,
    rx: number,
    ry: number
  ): PBRTextureSet {
    const [aC, a] = makeCanvas(s);
    const [hC, h] = makeCanvas(s);
    const [rC, r] = makeCanvas(s);
    const [mC, m] = makeCanvas(s);
    const rng = createRng(1337);

    a.fillStyle = baseHex;
    a.fillRect(0, 0, s, s);
    h.fillStyle = '#848484';
    h.fillRect(0, 0, s, s);
    r.fillStyle = '#b4b4b4';
    r.fillRect(0, 0, s, s);
    m.fillStyle = '#383838';
    m.fillRect(0, 0, s, s);

    const cols = 2;
    const rows = 4;
    const cw = s / cols;
    const ch = s / rows;
    const seam = Math.max(2, s * 0.009);

    for (let row = 0; row < rows; row++) {
      for (let col = 0; col < cols; col++) {
        const px = col * cw;
        const py = row * ch;
        if ((row + col) % 2 === 1) {
          a.fillStyle = midHex;
          a.globalAlpha = 0.24;
          a.fillRect(px + seam, py + seam, cw - seam * 2, ch - seam * 2);
          a.globalAlpha = 1;
        }
        a.fillStyle = 'rgba(255,255,255,0.12)';
        a.fillRect(px + seam, py + seam, cw - seam * 2, seam * 0.6);
        h.fillStyle = '#bababa';
        h.fillRect(px + seam, py + seam, cw - seam * 2, seam * 0.6);

        a.fillStyle = seamHex;
        a.fillRect(px, py, cw, seam);
        a.fillRect(px, py, seam, ch);
        h.fillStyle = '#282828';
        h.fillRect(px, py, cw, seam);
        h.fillRect(px, py, seam, ch);
      }
    }

    for (let i = 0; i < s * 3; i++) {
      const x = rng() * s;
      const y = rng() * s;
      a.fillStyle = rng() > 0.5 ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.045)';
      a.fillRect(x, y, 2, 2);
    }

    return this.finalizeSet(aC, hC, rC, mC, 2.3, rx, ry);
  }

  private buildCourtyardTileMaps(
    s: number,
    rx: number,
    ry: number
  ): PBRTextureSet {
    const [aC, a] = makeCanvas(s);
    const [hC, h] = makeCanvas(s);
    const [rC, r] = makeCanvas(s);
    const [mC, m] = makeCanvas(s);
    const rng = createRng(2025);

    a.fillStyle = '#c8ccd2';
    a.fillRect(0, 0, s, s);
    h.fillStyle = '#888888';
    h.fillRect(0, 0, s, s);
    r.fillStyle = '#cacaca';
    r.fillRect(0, 0, s, s);
    m.fillStyle = '#181818';
    m.fillRect(0, 0, s, s);

    const tiles = 4;
    const step = s / tiles;
    const grout = Math.max(2, s * 0.012);

    for (let y = 0; y < tiles; y++) {
      for (let x = 0; x < tiles; x++) {
        const shade = Math.floor(188 + rng() * 20);
        a.fillStyle = `rgb(${shade},${shade + 2},${shade + 2})`;
        a.fillRect(x * step + grout, y * step + grout, step - grout * 2, step - grout * 2);

        const rv = Math.floor(185 + rng() * 42);
        r.fillStyle = `rgb(${rv},${rv},${rv})`;
        r.fillRect(x * step + grout, y * step + grout, step - grout * 2, step - grout * 2);
      }
    }

    a.fillStyle = '#9aa1aa';
    h.fillStyle = '#252525';
    for (let i = 0; i < tiles; i++) {
      const p = i * step;
      a.fillRect(p, 0, grout, s);
      a.fillRect(0, p, s, grout);
      h.fillRect(p, 0, grout, s);
      h.fillRect(0, p, s, grout);
    }

    return this.finalizeSet(aC, hC, rC, mC, 2.8, rx, ry);
  }

  private buildDeckPlateMaps(s: number, rx: number, ry: number): PBRTextureSet {
    const [aC, a] = makeCanvas(s);
    const [hC, h] = makeCanvas(s);
    const [rC, r] = makeCanvas(s);
    const [mC, m] = makeCanvas(s);
    const rng = createRng(404);

    a.fillStyle = '#a4abb4';
    a.fillRect(0, 0, s, s);
    h.fillStyle = '#808080';
    h.fillRect(0, 0, s, s);
    r.fillStyle = '#c4c4c4';
    r.fillRect(0, 0, s, s);
    m.fillStyle = '#242424';
    m.fillRect(0, 0, s, s);

    for (let i = 0; i < s * 10; i++) {
      const x = rng() * s;
      const y = rng() * s;
      const sz = 1 + rng() * 2.2;
      const c = Math.floor(148 + rng() * 28);
      a.fillStyle = `rgb(${c},${c + 2},${c + 2})`;
      a.fillRect(x, y, sz, sz);
      const hv = Math.floor(104 + rng() * 52);
      h.fillStyle = `rgb(${hv},${hv},${hv})`;
      h.fillRect(x, y, sz, sz);
    }

    const jw = Math.max(2, s * 0.01);
    a.fillStyle = '#828992';
    a.fillRect(0, s * 0.5, s, jw);
    a.fillRect(s * 0.5, 0, jw, s);
    h.fillStyle = '#2a2a2a';
    h.fillRect(0, s * 0.5, s, jw);
    h.fillRect(s * 0.5, 0, jw, s);

    return this.finalizeSet(aC, hC, rC, mC, 2.5, rx, ry);
  }

  private buildDiamondPlateMaps(
    s: number,
    rx: number,
    ry: number
  ): PBRTextureSet {
    const [aC, a] = makeCanvas(s);
    const [hC, h] = makeCanvas(s);
    const [rC, r] = makeCanvas(s);
    const [mC, m] = makeCanvas(s);

    a.fillStyle = '#8d96a0';
    a.fillRect(0, 0, s, s);
    h.fillStyle = '#555555';
    h.fillRect(0, 0, s, s);
    r.fillStyle = '#9c9c9c';
    r.fillRect(0, 0, s, s);
    m.fillStyle = '#c8c8c8';
    m.fillRect(0, 0, s, s);

    const cells = 8;
    const step = s / cells;
    for (let row = 0; row < cells; row++) {
      for (let col = 0; col < cells; col++) {
        const cx = (col + 0.5) * step;
        const cy = (row + 0.5) * step;
        const rot = (row + col) % 2 === 0 ? Math.PI / 4 : -Math.PI / 4;

        for (const [ctx, color] of [
          [a, '#b8c2cc'],
          [h, '#eaeaea'],
          [r, '#505050'],
          [m, '#f2f2f2'],
        ] as const) {
          ctx.save();
          ctx.translate(cx, cy);
          ctx.rotate(rot);
          ctx.fillStyle = color;
          ctx.beginPath();
          ctx.ellipse(0, 0, step * 0.44, step * 0.14, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
      }
    }

    return this.finalizeSet(aC, hC, rC, mC, 3.8, rx, ry);
  }

  private buildCorrugatedMaps(
    s: number,
    baseHex: string,
    shadowHex: string,
    rx: number,
    ry: number,
    seed: number
  ): PBRTextureSet {
    const [aC, a] = makeCanvas(s);
    const [hC, h] = makeCanvas(s);
    const [rC, r] = makeCanvas(s);
    const [mC, m] = makeCanvas(s);
    const rng = createRng(seed);

    const cBase = new THREE.Color(baseHex);
    const cShad = new THREE.Color(shadowHex);
    const cMix = new THREE.Color();

    const ribs = 10;
    for (let x = 0; x < s; x++) {
      const wave = Math.sin((x / s) * ribs * Math.PI * 2) * 0.5 + 0.5;
      cMix.copy(cShad).lerp(cBase, 0.35 + wave * 0.65);
      a.fillStyle = `#${cMix.getHexString()}`;
      a.fillRect(x, 0, 1, s);

      const hv = Math.floor(55 + wave * 165);
      h.fillStyle = `rgb(${hv},${hv},${hv})`;
      h.fillRect(x, 0, 1, s);

      const rv = Math.floor(158 - wave * 42);
      r.fillStyle = `rgb(${rv},${rv},${rv})`;
      r.fillRect(x, 0, 1, s);

      const mv = Math.floor(145 + wave * 60);
      m.fillStyle = `rgb(${mv},${mv},${mv})`;
      m.fillRect(x, 0, 1, s);
    }

    // Weathering rust streaks & edge scuffs
    for (let i = 0; i < 75; i++) {
      const x = rng() * s;
      const y = rng() * s;
      const len = 5 + rng() * 20;
      a.fillStyle =
        rng() > 0.45 ? 'rgba(130,85,55,0.26)' : 'rgba(205,212,220,0.18)';
      a.fillRect(x, y, 1.5, len);
      r.fillStyle = 'rgba(72,72,72,0.38)';
      r.fillRect(x, y, 1.5, len);
      m.fillStyle = 'rgba(235,235,235,0.45)';
      m.fillRect(x, y, 1.5, len);
    }

    return this.finalizeSet(aC, hC, rC, mC, 3.3, rx, ry);
  }

  private buildPaintedArmorMaps(
    s: number,
    paintHex: string,
    chipHex: string,
    rx: number,
    ry: number
  ): PBRTextureSet {
    const [aC, a] = makeCanvas(s);
    const [hC, h] = makeCanvas(s);
    const [rC, r] = makeCanvas(s);
    const [mC, m] = makeCanvas(s);
    const rng = createRng(808);

    a.fillStyle = paintHex;
    a.fillRect(0, 0, s, s);
    h.fillStyle = '#808080';
    h.fillRect(0, 0, s, s);
    r.fillStyle = '#9c9c9c';
    r.fillRect(0, 0, s, s);
    m.fillStyle = '#484848';
    m.fillRect(0, 0, s, s);

    for (let i = 0; i < s * 5; i++) {
      const x = rng() * s;
      const y = rng() * s;
      a.fillStyle =
        rng() > 0.5 ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.05)';
      a.fillRect(x, y, 2, 2);
      const hv = Math.floor(120 + rng() * 16);
      h.fillStyle = `rgb(${hv},${hv},${hv})`;
      h.fillRect(x, y, 2, 2);
    }

    const pad = s * 0.04;
    a.strokeStyle = 'rgba(15,18,22,0.7)';
    a.lineWidth = Math.max(2, s * 0.009);
    a.strokeRect(pad, pad, s - pad * 2, s - pad * 2);

    a.strokeStyle = 'rgba(255,255,255,0.08)';
    a.lineWidth = Math.max(1, s * 0.004);
    a.strokeRect(pad * 2.5, pad * 2.5, s - pad * 5, s - pad * 5);

    h.strokeStyle = '#323232';
    h.lineWidth = Math.max(2, s * 0.009);
    h.strokeRect(pad, pad, s - pad * 2, s - pad * 2);

    for (let i = 0; i < 38; i++) {
      const sx = pad + rng() * (s - pad * 2);
      const sy = rng() > 0.5 ? pad : s - pad;
      const w = 3 + rng() * 14;
      a.fillStyle = chipHex;
      a.fillRect(sx, sy - 1, w, 2);
      r.fillStyle = '#525252';
      r.fillRect(sx, sy - 1, w, 2);
      m.fillStyle = '#dedede';
      m.fillRect(sx, sy - 1, w, 2);
    }

    for (const rxPos of [pad * 2.1, s - pad * 2.1]) {
      for (const ryPos of [pad * 2.1, s - pad * 2.1]) {
        for (const [ctx, fill] of [
          [a, '#8f98a4'],
          [h, '#dadada'],
          [r, '#585858'],
          [m, '#e8e8e8'],
        ] as const) {
          ctx.fillStyle = fill;
          ctx.beginPath();
          ctx.arc(rxPos, ryPos, s * 0.013, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    return this.finalizeSet(aC, hC, rC, mC, 2.4, rx, ry);
  }

  private buildBrushedMetalMaps(
    s: number,
    hex: string,
    metalVal: number
  ): PBRTextureSet {
    const [aC, a] = makeCanvas(s);
    const [hC, h] = makeCanvas(s);
    const [rC, r] = makeCanvas(s);
    const [mC, m] = makeCanvas(s);
    const rng = createRng(555);

    a.fillStyle = hex;
    a.fillRect(0, 0, s, s);
    h.fillStyle = '#808080';
    h.fillRect(0, 0, s, s);
    r.fillStyle = '#6c6c6c';
    r.fillRect(0, 0, s, s);
    m.fillStyle = `rgb(${metalVal},${metalVal},${metalVal})`;
    m.fillRect(0, 0, s, s);

    for (let i = 0; i < s * 2.5; i++) {
      const y = rng() * s;
      const x = rng() * s;
      const w = 16 + rng() * (s * 0.35);
      const bright = rng() > 0.5;
      a.fillStyle = bright
        ? 'rgba(255,255,255,0.05)'
        : 'rgba(0,0,0,0.06)';
      a.fillRect(x, y, w, 1);

      const hv = bright ? 138 : 118;
      h.fillStyle = `rgb(${hv},${hv},${hv})`;
      h.fillRect(x, y, w, 1);

      const rv = bright ? 82 : 128;
      r.fillStyle = `rgb(${rv},${rv},${rv})`;
      r.fillRect(x, y, w, 1);
    }

    return this.finalizeSet(aC, hC, rC, mC, 1.5, 1, 1);
  }

  private buildCarbonMaps(s: number, rx: number, ry: number): PBRTextureSet {
    const [aC, a] = makeCanvas(s);
    const [hC, h] = makeCanvas(s);
    const [rC, r] = makeCanvas(s);
    const [mC, m] = makeCanvas(s);

    const cell = Math.max(4, Math.floor(s / 32));
    for (let y = 0; y < s; y += cell) {
      for (let x = 0; x < s; x += cell) {
        const even = (Math.floor(x / cell) + Math.floor(y / cell)) % 2 === 0;
        a.fillStyle = even ? '#171b21' : '#282e38';
        a.fillRect(x, y, cell, cell);
        h.fillStyle = even ? '#6b6b6b' : '#acacac';
        h.fillRect(x, y, cell, cell);
        r.fillStyle = even ? '#4c4c4c' : '#808080';
        r.fillRect(x, y, cell, cell);
        m.fillStyle = even ? '#262626' : '#5a5a5a';
        m.fillRect(x, y, cell, cell);
      }
    }

    return this.finalizeSet(aC, hC, rC, mC, 1.6, rx, ry);
  }

  private buildKnurlMaps(s: number, rx: number, ry: number): PBRTextureSet {
    const [aC, a] = makeCanvas(s);
    const [hC, h] = makeCanvas(s);
    const [rC, r] = makeCanvas(s);
    const [mC, m] = makeCanvas(s);

    a.fillStyle = '#1a1d22';
    a.fillRect(0, 0, s, s);
    h.fillStyle = '#404040';
    h.fillRect(0, 0, s, s);
    r.fillStyle = '#c8c8c8';
    r.fillRect(0, 0, s, s);
    m.fillStyle = '#181818';
    m.fillRect(0, 0, s, s);

    const step = Math.max(6, Math.floor(s / 24));
    for (let y = 0; y < s; y += step) {
      for (let x = 0; x < s; x += step) {
        for (const [ctx, fill] of [
          [a, '#2a2f38'],
          [h, '#dedede'],
        ] as const) {
          ctx.fillStyle = fill;
          ctx.beginPath();
          ctx.moveTo(x + step * 0.5, y + 1);
          ctx.lineTo(x + step - 1, y + step * 0.5);
          ctx.lineTo(x + step * 0.5, y + step - 1);
          ctx.lineTo(x + 1, y + step * 0.5);
          ctx.closePath();
          ctx.fill();
        }
      }
    }

    return this.finalizeSet(aC, hC, rC, mC, 2.8, rx, ry);
  }

  private buildHazardMaps(s: number, rx: number, ry: number): PBRTextureSet {
    const [aC, a] = makeCanvas(s);
    const [hC, h] = makeCanvas(s);
    const [rC, r] = makeCanvas(s);
    const [mC, m] = makeCanvas(s);
    const rng = createRng(909);

    a.fillStyle = '#de9420';
    a.fillRect(0, 0, s, s);
    h.fillStyle = '#888888';
    h.fillRect(0, 0, s, s);
    r.fillStyle = '#989898';
    r.fillRect(0, 0, s, s);
    m.fillStyle = '#484848';
    m.fillRect(0, 0, s, s);

    a.fillStyle = '#1b1f24';
    const stripeW = s / 4;
    for (let i = -s; i < s * 2; i += stripeW) {
      a.beginPath();
      a.moveTo(i, 0);
      a.lineTo(i + stripeW * 0.5, 0);
      a.lineTo(i + stripeW * 0.5 - s, s);
      a.lineTo(i - s, s);
      a.closePath();
      a.fill();
    }

    for (let i = 0; i < 110; i++) {
      const x = rng() * s;
      const y = rng() * s;
      const w = 2 + rng() * 12;
      a.fillStyle = 'rgba(120,128,136,0.34)';
      a.fillRect(x, y, w, 2);
      m.fillStyle = 'rgba(220,220,220,0.45)';
      m.fillRect(x, y, w, 2);
    }

    return this.finalizeSet(aC, hC, rC, mC, 1.5, rx, ry);
  }

  private buildGrateMaps(s: number, rx: number, ry: number): PBRTextureSet {
    const [aC, a] = makeCanvas(s);
    const [hC, h] = makeCanvas(s);
    const [rC, r] = makeCanvas(s);
    const [mC, m] = makeCanvas(s);

    a.fillStyle = '#15181d';
    a.fillRect(0, 0, s, s);
    h.fillStyle = '#202020';
    h.fillRect(0, 0, s, s);
    r.fillStyle = '#e0e0e0';
    r.fillRect(0, 0, s, s);
    m.fillStyle = '#242424';
    m.fillRect(0, 0, s, s);

    const bars = 12;
    const step = s / bars;
    const bw = Math.max(2, step * 0.24);
    for (const [ctx, fill] of [
      [a, '#67707c'],
      [h, '#d6d6d6'],
      [r, '#646464'],
      [m, '#dadada'],
    ] as const) {
      ctx.fillStyle = fill;
      for (let i = 0; i < bars; i++) {
        ctx.fillRect(i * step, 0, bw, s);
        ctx.fillRect(0, i * step, s, bw);
      }
    }

    return this.finalizeSet(aC, hC, rC, mC, 3.0, rx, ry);
  }

  private buildWaterMaps(s: number, rx: number, ry: number): PBRTextureSet {
    const [aC, a] = makeCanvas(s);
    const [hC, h] = makeCanvas(s);
    const [rC, r] = makeCanvas(s);
    const [mC, m] = makeCanvas(s);

    a.fillStyle = '#16878e';
    a.fillRect(0, 0, s, s);
    h.fillStyle = '#808080';
    h.fillRect(0, 0, s, s);
    r.fillStyle = '#181818';
    r.fillRect(0, 0, s, s);
    m.fillStyle = '#242424';
    m.fillRect(0, 0, s, s);

    for (let y = 0; y < s; y += 2) {
      for (let x = 0; x < s; x += 2) {
        const w =
          Math.sin((x / s) * Math.PI * 6 + Math.cos((y / s) * Math.PI * 4)) *
            0.5 +
          0.5;
        const hv = Math.floor(90 + w * 90);
        h.fillStyle = `rgb(${hv},${hv},${hv})`;
        h.fillRect(x, y, 2, 2);
        a.fillStyle =
          w > 0.65 ? 'rgba(110,240,235,0.22)' : 'rgba(10,60,72,0.16)';
        a.fillRect(x, y, 2, 2);
      }
    }

    return this.finalizeSet(aC, hC, rC, mC, 1.8, rx, ry);
  }

  private buildRockMaps(s: number, rx: number, ry: number): PBRTextureSet {
    const [aC, a] = makeCanvas(s);
    const [hC, h] = makeCanvas(s);
    const [rC, r] = makeCanvas(s);
    const [mC, m] = makeCanvas(s);
    const rng = createRng(303);

    a.fillStyle = '#7b644a';
    a.fillRect(0, 0, s, s);
    h.fillStyle = '#808080';
    h.fillRect(0, 0, s, s);
    r.fillStyle = '#eaeaea';
    r.fillRect(0, 0, s, s);
    m.fillStyle = '#0a0a0a';
    m.fillRect(0, 0, s, s);

    for (let y = 0; y < s; y += 5) {
      const band = Math.sin(y * 0.14) * 18;
      a.fillStyle =
        band > 0 ? 'rgba(150,126,95,0.22)' : 'rgba(65,52,38,0.24)';
      a.fillRect(0, y, s, 4);
    }

    for (let i = 0; i < s * 10; i++) {
      const x = rng() * s;
      const y = rng() * s;
      const rad = 1 + rng() * 4;
      const rCol = Math.floor(108 + rng() * 48);
      const gCol = Math.floor(rCol * 0.84);
      const bCol = Math.floor(rCol * 0.64);
      a.fillStyle = `rgba(${rCol},${gCol},${bCol},0.24)`;
      a.fillRect(x, y, rad, rad);

      const hv = Math.floor(92 + rng() * 72);
      h.fillStyle = `rgba(${hv},${hv},${hv},0.26)`;
      h.fillRect(x, y, rad, rad);
    }

    return this.finalizeSet(aC, hC, rC, mC, 3.0, rx, ry);
  }

  private buildCamoNetTexture(
    s: number,
    rx: number,
    ry: number
  ): THREE.CanvasTexture {
    const [c, ctx] = makeCanvas(s);
    const rng = createRng(7711);
    ctx.clearRect(0, 0, s, s);

    // Base woven military camo net strands & mottled patches
    const patches = 140;
    const palette = ['#445433', '#566741', '#6f6142', '#333d28', '#7e704f'];
    for (let i = 0; i < patches; i++) {
      const px = rng() * s;
      const py = rng() * s;
      const rw = s * (0.06 + rng() * 0.14);
      const rh = s * (0.04 + rng() * 0.1);
      ctx.fillStyle = palette[Math.floor(rng() * palette.length)];
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate((rng() - 0.5) * 1.4);
      ctx.fillRect(-rw * 0.5, -rh * 0.5, rw, rh);
      ctx.restore();
    }

    // Punch perforated diamond/oval camouflage cutouts
    ctx.globalCompositeOperation = 'destination-out';
    const holeCols = 14;
    const step = s / holeCols;
    for (let y = 0; y < holeCols; y++) {
      for (let x = 0; x < holeCols; x++) {
        if (rng() > 0.28) {
          const hx = (x + 0.5 + (rng() - 0.5) * 0.25) * step;
          const hy = (y + 0.5 + (rng() - 0.5) * 0.25) * step;
          ctx.beginPath();
          ctx.ellipse(
            hx,
            hy,
            step * (0.22 + rng() * 0.12),
            step * (0.14 + rng() * 0.1),
            rng() * Math.PI,
            0,
            Math.PI * 2
          );
          ctx.fill();
        }
      }
    }
    ctx.globalCompositeOperation = 'source-over';

    // Thin reinforcing cord grid across net
    ctx.strokeStyle = 'rgba(42,48,34,0.85)';
    ctx.lineWidth = Math.max(1.5, s * 0.008);
    for (let i = 0; i <= 8; i++) {
      const p = (i / 8) * s;
      ctx.beginPath();
      ctx.moveTo(p, 0);
      ctx.lineTo(p, s);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, p);
      ctx.lineTo(s, p);
      ctx.stroke();
    }

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(rx, ry);
    tex.anisotropy = this.maxAnisotropy;
    tex.needsUpdate = true;
    this.textures.push(tex);
    return tex;
  }

  private buildCamoClothMaps(s: number, rx: number, ry: number): PBRTextureSet {
    const [aC, a] = makeCanvas(s);
    const [hC, h] = makeCanvas(s);
    const [rC, r] = makeCanvas(s);
    const [mC, m] = makeCanvas(s);
    const rng = createRng(9901);

    a.fillStyle = '#4e5c3b';
    a.fillRect(0, 0, s, s);
    h.fillStyle = '#808080';
    h.fillRect(0, 0, s, s);
    r.fillStyle = '#e6e6e6';
    r.fillRect(0, 0, s, s);
    m.fillStyle = '#080808';
    m.fillRect(0, 0, s, s);

    // Subtle matte woodland tarp mottling
    const colors = ['rgba(58,72,42,0.45)', 'rgba(92,86,58,0.38)', 'rgba(38,46,28,0.42)'];
    for (let i = 0; i < 42; i++) {
      a.fillStyle = colors[i % colors.length];
      a.beginPath();
      a.ellipse(
        rng() * s,
        rng() * s,
        s * (0.06 + rng() * 0.14),
        s * (0.05 + rng() * 0.1),
        rng() * Math.PI,
        0,
        Math.PI * 2
      );
      a.fill();
    }

    // Canvas seams & ribs
    for (let i = 1; i < 4; i++) {
      const y = (i / 4) * s;
      a.fillStyle = 'rgba(26,30,20,0.55)';
      a.fillRect(0, y - 2, s, 4);
      h.fillStyle = '#c8c8c8';
      h.fillRect(0, y - 2, s, 4);
    }

    // Fine canvas weave
    const step = Math.max(3, Math.floor(s / 64));
    a.fillStyle = 'rgba(255,255,255,0.025)';
    for (let i = 0; i < s; i += step) {
      a.fillRect(i, 0, 1, s);
      a.fillRect(0, i, s, 1);
    }

    return this.finalizeSet(aC, hC, rC, mC, 2.2, rx, ry);
  }

  private buildBarbedWireTexture(
    s: number,
    rx: number,
    ry: number
  ): THREE.CanvasTexture {
    const [c, ctx] = makeCanvas(s);
    ctx.clearRect(0, 0, s, s);

    // Interlaced concertina wire loops
    ctx.strokeStyle = '#9aa3ad';
    ctx.lineWidth = Math.max(2.5, s * 0.018);
    const loops = 4;
    for (let i = 0; i < loops; i++) {
      const cx = ((i + 0.5) / loops) * s;
      ctx.beginPath();
      ctx.ellipse(cx, s * 0.5, s * 0.22, s * 0.4, 0.22, 0, Math.PI * 2);
      ctx.stroke();

      ctx.beginPath();
      ctx.ellipse(cx + s * 0.08, s * 0.5, s * 0.2, s * 0.38, -0.22, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Sharp barbs along horizontal tension wires
    ctx.strokeStyle = '#6c7580';
    ctx.lineWidth = Math.max(2, s * 0.012);
    for (const wy of [s * 0.25, s * 0.72]) {
      ctx.beginPath();
      ctx.moveTo(0, wy);
      ctx.lineTo(s, wy);
      ctx.stroke();
      for (let bx = s * 0.08; bx < s; bx += s * 0.16) {
        ctx.beginPath();
        ctx.moveTo(bx - 5, wy - 7);
        ctx.lineTo(bx + 5, wy + 7);
        ctx.moveTo(bx + 5, wy - 7);
        ctx.lineTo(bx - 5, wy + 7);
        ctx.stroke();
      }
    }

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(rx, ry);
    tex.anisotropy = this.maxAnisotropy;
    tex.needsUpdate = true;
    this.textures.push(tex);
    return tex;
  }

  private buildAmmoCrateMaps(s: number, rx: number, ry: number): PBRTextureSet {
    const [aC, a] = makeCanvas(s);
    const [hC, h] = makeCanvas(s);
    const [rC, r] = makeCanvas(s);
    const [mC, m] = makeCanvas(s);

    a.fillStyle = '#38462c';
    a.fillRect(0, 0, s, s);
    h.fillStyle = '#7e7e7e';
    h.fillRect(0, 0, s, s);
    r.fillStyle = '#b4b4b4';
    r.fillRect(0, 0, s, s);
    m.fillStyle = '#5a5a5a';
    m.fillRect(0, 0, s, s);

    // Lid recessed panel & metal hinges
    const pad = s * 0.1;
    a.strokeStyle = '#202819';
    a.lineWidth = Math.max(3, s * 0.03);
    a.strokeRect(pad, pad, s - pad * 2, s - pad * 2);
    h.strokeStyle = '#404040';
    h.lineWidth = Math.max(3, s * 0.03);
    h.strokeRect(pad, pad, s - pad * 2, s - pad * 2);

    // Yellow military ammunition stencil stripe
    a.fillStyle = '#d4a12a';
    a.fillRect(s * 0.18, s * 0.42, s * 0.64, s * 0.12);
    a.fillStyle = '#1f261a';
    a.fillRect(s * 0.24, s * 0.45, s * 0.2, s * 0.05);
    a.fillRect(s * 0.5, s * 0.45, s * 0.24, s * 0.05);

    // Steel corner latches
    a.fillStyle = '#6c747e';
    m.fillStyle = '#dcdcdc';
    r.fillStyle = '#666666';
    for (const lx of [s * 0.14, s * 0.78]) {
      a.fillRect(lx, s * 0.16, s * 0.08, s * 0.12);
      m.fillRect(lx, s * 0.16, s * 0.08, s * 0.12);
      r.fillRect(lx, s * 0.16, s * 0.08, s * 0.12);
    }

    return this.finalizeSet(aC, hC, rC, mC, 2.5, rx, ry);
  }

  private buildRunwayAsphaltMaps(
    s: number,
    rx: number,
    ry: number
  ): PBRTextureSet {
    const [aC, a] = makeCanvas(s);
    const [hC, h] = makeCanvas(s);
    const [rC, r] = makeCanvas(s);
    const [mC, m] = makeCanvas(s);
    const rng = createRng(2709);

    a.fillStyle = '#707780';
    a.fillRect(0, 0, s, s);
    h.fillStyle = '#808080';
    h.fillRect(0, 0, s, s);
    r.fillStyle = '#d4d4d4';
    r.fillRect(0, 0, s, s);
    m.fillStyle = '#141414';
    m.fillRect(0, 0, s, s);

    for (let i = 0; i < s * 14; i++) {
      const x = rng() * s;
      const y = rng() * s;
      const sz = 1 + rng() * 2;
      const v = Math.floor(96 + rng() * 28);
      a.fillStyle = `rgba(${v},${v + 2},${v + 4},0.35)`;
      a.fillRect(x, y, sz, sz);
      const hv = Math.floor(108 + rng() * 42);
      h.fillStyle = `rgba(${hv},${hv},${hv},0.28)`;
      h.fillRect(x, y, sz, sz);
    }

    // Light tire marks near center
    for (let i = 0; i < 16; i++) {
      const sx = s * (0.34 + rng() * 0.32);
      a.fillStyle = 'rgba(42,46,52,0.24)';
      a.fillRect(sx, rng() * s * 0.5, 2 + rng() * 3, s * (0.25 + rng() * 0.35));
    }

    // Crisp concrete expansion grid joints
    a.fillStyle = 'rgba(72,78,84,0.42)';
    h.fillStyle = '#383838';
    a.fillRect(0, s * 0.5, s, Math.max(2, s * 0.008));
    h.fillRect(0, s * 0.5, s, Math.max(2, s * 0.008));

    return this.finalizeSet(aC, hC, rC, mC, 2.4, rx, ry);
  }

  public dispose(): void {
    for (const tex of this.textures) tex.dispose();
    for (const mat of this.materials) mat.dispose();
  }
}

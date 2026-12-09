import * as THREE from 'three';
import type {
  OutfitLoadout,
  WeaponAttachmentLoadout,
  WeaponId,
  WeaponSkinId,
} from '../types/game';
import {
  BACKPACK_OPTIONS,
  BOOTS_OPTIONS,
  HELMET_OPTIONS,
  JACKET_OPTIONS,
  TROUSERS_OPTIONS,
  WEAPON_SKINS,
} from './CharacterDefinitions';

export interface SoldierRigInstance {
  root: THREE.Group;
  setLoadout: (
    outfit: OutfitLoadout,
    weaponId: WeaponId,
    skinId: WeaponSkinId,
    attachments: WeaponAttachmentLoadout
  ) => void;
  updateIdle: (elapsed: number) => void;
  dispose: () => void;
}

/**
 * Builds a customized, articulated PBR military soldier rig with:
 * - Modular Helmet, Accessory (Headset / Goggles / NVG), Jacket & Plate Carrier,
 *   Trousers + Knee Guards, Combat Boots, and Tactical Backpack
 * - Held primary weapon matching skin & attachments
 * - Smooth procedural idle breathing & head scanning
 */
export function buildCustomSoldierRig(shadows = false): SoldierRigInstance {
  const root = new THREE.Group();
  const disposables: { dispose: () => void }[] = [];
  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    disposables.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    disposables.push(m);
    return m;
  };

  // Dynamic PBR materials updated cleanly when outfit/skin changes
  const jacketMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x4b573d, roughness: 0.72, metalness: 0.08 })
  );
  const vestMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x2a3127, roughness: 0.65, metalness: 0.2 })
  );
  const trousersMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x3b4432, roughness: 0.78, metalness: 0.05 })
  );
  const bootsMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x191d22, roughness: 0.62, metalness: 0.16 })
  );
  const helmetMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x3f4c36, roughness: 0.48, metalness: 0.28 })
  );
  const backpackMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x3b4238, roughness: 0.76, metalness: 0.1 })
  );
  const skinMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xc69c78, roughness: 0.72, metalness: 0.02 })
  );
  const darkMetalMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x1e242c, roughness: 0.35, metalness: 0.8 })
  );
  const visorMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x0ea5e9,
      emissive: 0x0369a1,
      emissiveIntensity: 0.55,
      roughness: 0.14,
      metalness: 0.85,
    })
  );
  const weaponBodyMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xd8e2ee, roughness: 0.32, metalness: 0.68 })
  );
  const weaponAccentMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x1f2733, roughness: 0.45, metalness: 0.55 })
  );
  const weaponGlowMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x38bdf8,
      emissiveIntensity: 1.4,
      roughness: 0.2,
      metalness: 0.3,
    })
  );

  // Pelvis & Legs (grounded at y = 0)
  const lowerBody = new THREE.Group();
  root.add(lowerBody);

  const pelvis = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.38, 0.18, 0.24)),
    trousersMat
  );
  pelvis.position.y = 0.86;
  pelvis.castShadow = shadows;
  lowerBody.add(pelvis);

  const belt = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.4, 0.06, 0.26)),
    darkMetalMat
  );
  belt.position.y = 0.94;
  lowerBody.add(belt);

  for (const side of [-1, 1]) {
    const thigh = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.16, 0.42, 0.18)),
      trousersMat
    );
    thigh.position.set(side * 0.125, 0.62, 0);
    thigh.rotation.z = side * -0.04;
    thigh.castShadow = shadows;
    lowerBody.add(thigh);

    const kneePad = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.14, 0.11, 0.05)),
      darkMetalMat
    );
    kneePad.position.set(side * 0.13, 0.44, 0.09);
    lowerBody.add(kneePad);

    const shin = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.14, 0.34, 0.16)),
      trousersMat
    );
    shin.position.set(side * 0.135, 0.28, -0.01);
    shin.castShadow = shadows;
    lowerBody.add(shin);

    const boot = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.15, 0.14, 0.26)),
      bootsMat
    );
    boot.position.set(side * 0.135, 0.07, 0.04);
    boot.castShadow = shadows;
    lowerBody.add(boot);
  }

  // Articulated Upper Torso
  const torsoPivot = new THREE.Group();
  torsoPivot.position.y = 0.96;
  root.add(torsoPivot);

  const jacket = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.44, 0.52, 0.25)),
    jacketMat
  );
  jacket.position.y = 0.26;
  jacket.castShadow = shadows;
  torsoPivot.add(jacket);

  const plateCarrier = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.4, 0.38, 0.29)),
    vestMat
  );
  plateCarrier.position.y = 0.29;
  plateCarrier.castShadow = shadows;
  torsoPivot.add(plateCarrier);

  // Chest mag pouches
  for (const px of [-0.1, 0, 0.1]) {
    const pouch = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.08, 0.13, 0.05)),
      darkMetalMat
    );
    pouch.position.set(px, 0.2, 0.16);
    torsoPivot.add(pouch);
  }

  // Modular Backpacks
  const packGroup = new THREE.Group();
  packGroup.position.set(0, 0.28, -0.19);
  torsoPivot.add(packGroup);

  const packLight = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.3, 0.36, 0.14)),
    backpackMat
  );
  packGroup.add(packLight);

  const packComms = new THREE.Group();
  const commsBox = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.34, 0.42, 0.16)),
    backpackMat
  );
  const antenna = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.008, 0.012, 0.42, 6)),
    darkMetalMat
  );
  antenna.position.set(0.12, 0.36, -0.02);
  packComms.add(commsBox, antenna);
  packGroup.add(packComms);

  const packHeavy = new THREE.Group();
  const heavyMain = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.38, 0.48, 0.22)),
    backpackMat
  );
  const heavyRoll = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.07, 0.07, 0.36, 10)),
    vestMat
  );
  heavyRoll.rotation.z = Math.PI / 2;
  heavyRoll.position.set(0, 0.28, 0);
  packHeavy.add(heavyMain, heavyRoll);
  packGroup.add(packHeavy);

  // Head & Modular Helmets + Accessories
  const headPivot = new THREE.Group();
  headPivot.position.y = 0.56;
  torsoPivot.add(headPivot);

  const neck = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.075, 0.085, 0.1, 10)),
    skinMat
  );
  neck.position.y = 0.03;
  headPivot.add(neck);

  const faceHead = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.21, 0.23, 0.22)),
    skinMat
  );
  faceHead.position.y = 0.16;
  faceHead.castShadow = shadows;
  headPivot.add(faceHead);

  // Helmet Variants
  const helmBallistic = new THREE.Group();
  const helmDome = new THREE.Mesh(
    trackGeo(new THREE.SphereGeometry(0.145, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.58)),
    helmetMat
  );
  helmDome.position.set(0, 0.2, 0);
  helmBallistic.add(helmDome);
  headPivot.add(helmBallistic);

  const helmExo = new THREE.Group();
  const exoShell = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.25, 0.26, 0.26)),
    helmetMat
  );
  exoShell.position.y = 0.17;
  const exoVisor = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.21, 0.09, 0.04)),
    visorMat
  );
  exoVisor.position.set(0, 0.18, 0.125);
  helmExo.add(exoShell, exoVisor);
  headPivot.add(helmExo);

  const helmCap = new THREE.Group();
  const capCrown = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.125, 0.135, 0.1, 12)),
    helmetMat
  );
  capCrown.position.y = 0.25;
  const capBrim = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.2, 0.02, 0.14)),
    helmetMat
  );
  capBrim.position.set(0, 0.22, 0.12);
  helmCap.add(capCrown, capBrim);
  headPivot.add(helmCap);

  const helmBreacher = new THREE.Group();
  const breachDome = new THREE.Mesh(
    trackGeo(new THREE.SphereGeometry(0.148, 12, 10)),
    helmetMat
  );
  breachDome.position.y = 0.18;
  const breachPlate = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.2, 0.16, 0.05)),
    darkMetalMat
  );
  breachPlate.position.set(0, 0.15, 0.125);
  const breachSlit = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.16, 0.03, 0.02)),
    visorMat
  );
  breachSlit.position.set(0, 0.19, 0.148);
  helmBreacher.add(breachDome, breachPlate, breachSlit);
  headPivot.add(helmBreacher);

  // Accessories
  const accHeadset = new THREE.Group();
  for (const s of [-1, 1]) {
    const cup = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.048, 0.048, 0.04, 10)),
      darkMetalMat
    );
    cup.rotation.z = Math.PI / 2;
    cup.position.set(s * 0.135, 0.16, 0);
    accHeadset.add(cup);
  }
  const mic = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.015, 0.015, 0.11)),
    darkMetalMat
  );
  mic.position.set(0.1, 0.11, 0.08);
  accHeadset.add(mic);
  headPivot.add(accHeadset);

  const accGoggles = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.19, 0.065, 0.05)),
    visorMat
  );
  accGoggles.position.set(0, 0.19, 0.115);
  headPivot.add(accGoggles);

  const accNvg = new THREE.Group();
  const nvgBridge = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.12, 0.04, 0.06)),
    darkMetalMat
  );
  nvgBridge.position.set(0, 0.27, 0.13);
  accNvg.add(nvgBridge);
  for (const s of [-0.04, 0.04]) {
    const tube = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.02, 0.02, 0.09, 8)),
      darkMetalMat
    );
    tube.rotation.x = Math.PI / 2;
    tube.position.set(s, 0.26, 0.16);
    accNvg.add(tube);
  }
  headPivot.add(accNvg);

  // Arms & Held Showcase Weapon
  const rightArm = new THREE.Group();
  rightArm.position.set(0.27, 0.44, 0.02);
  torsoPivot.add(rightArm);

  const rUpper = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.13, 0.26, 0.13)),
    jacketMat
  );
  rUpper.position.set(0, -0.1, 0.04);
  rUpper.rotation.x = -0.45;
  rightArm.add(rUpper);
  const rFore = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.11, 0.24, 0.11)),
    darkMetalMat
  );
  rFore.position.set(-0.04, -0.18, 0.18);
  rFore.rotation.x = -1.2;
  rightArm.add(rFore);

  const leftArm = new THREE.Group();
  leftArm.position.set(-0.27, 0.44, 0.02);
  torsoPivot.add(leftArm);

  const lUpper = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.13, 0.26, 0.13)),
    jacketMat
  );
  lUpper.position.set(0, -0.1, 0.05);
  lUpper.rotation.x = -0.55;
  lUpper.rotation.z = -0.2;
  leftArm.add(lUpper);
  const lFore = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.11, 0.25, 0.11)),
    darkMetalMat
  );
  lFore.position.set(0.1, -0.16, 0.24);
  lFore.rotation.x = -1.25;
  lFore.rotation.z = -0.45;
  leftArm.add(lFore);

  // Held Rifle / Weapon Group positioned in front of torso
  const heldWeaponGroup = new THREE.Group();
  heldWeaponGroup.position.set(0.08, 0.23, 0.34);
  heldWeaponGroup.rotation.set(0.12, -0.45, -0.12);
  torsoPivot.add(heldWeaponGroup);

  const wReceiver = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.065, 0.1, 0.36)),
    weaponBodyMat
  );
  const wBarrel = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.018, 0.018, 0.34, 8)),
    darkMetalMat
  );
  wBarrel.rotation.x = Math.PI / 2;
  wBarrel.position.set(0, 0.02, 0.3);
  const wStock = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.05, 0.09, 0.22)),
    weaponAccentMat
  );
  wStock.position.set(0, -0.01, -0.25);
  const wMag = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.04, 0.16, 0.075)),
    weaponAccentMat
  );
  wMag.position.set(0, -0.1, 0.04);
  wMag.rotation.x = 0.18;
  const wOptic = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.045, 0.045, 0.14)),
    darkMetalMat
  );
  wOptic.position.set(0, 0.075, 0.02);
  const wGrip = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.036, 0.1, 0.042)),
    darkMetalMat
  );
  wGrip.position.set(0, -0.08, 0.18);
  const wGlowStrip = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.072, 0.02, 0.32)),
    weaponGlowMat
  );
  wGlowStrip.position.set(0, 0.032, 0.04);

  heldWeaponGroup.add(wReceiver, wBarrel, wStock, wMag, wOptic, wGrip, wGlowStrip);

  const setLoadout = (
    outfit: OutfitLoadout,
    weaponId: WeaponId,
    skinId: WeaponSkinId,
    attachments: WeaponAttachmentLoadout
  ) => {
    const helm = HELMET_OPTIONS.find((h) => h.id === outfit.helmet) ?? HELMET_OPTIONS[0];
    const jack = JACKET_OPTIONS.find((j) => j.id === outfit.jacket) ?? JACKET_OPTIONS[0];
    const trou = TROUSERS_OPTIONS.find((t) => t.id === outfit.trousers) ?? TROUSERS_OPTIONS[0];
    const boot = BOOTS_OPTIONS.find((b) => b.id === outfit.boots) ?? BOOTS_OPTIONS[0];
    const pack = BACKPACK_OPTIONS.find((p) => p.id === outfit.backpack) ?? BACKPACK_OPTIONS[0];
    const skin = WEAPON_SKINS.find((s) => s.id === skinId) ?? WEAPON_SKINS[0];

    helmetMat.color.setHex(helm.color);
    jacketMat.color.setHex(jack.primaryColor);
    vestMat.color.setHex(jack.vestColor);
    trousersMat.color.setHex(trou.color);
    bootsMat.color.setHex(boot.color);
    backpackMat.color.setHex(pack.color);
    weaponBodyMat.color.setHex(skin.bodyHex);
    weaponAccentMat.color.setHex(skin.accentHex);

    const glowMap: Record<WeaponId, number> = {
      ar: 0x2b8cff,
      sniper: 0xa855f7,
      shotgun: 0xf97316,
      plasma: 0x06e6ff,
      pistol: 0x65ff3b,
      minigun: 0xfacc15,
      rocket: 0xef4444,
      thunderbolt: 0x38bdf8,
      burst: 0xec4899,
      smg: 0x9333ea,
      knife: 0x94a3b8,
    };
    const glowHex =
      skin.emissiveHex !== 0 ? skin.emissiveHex : glowMap[weaponId] ?? 0x38bdf8;
    weaponGlowMat.color.setHex(glowHex);
    weaponGlowMat.emissive.setHex(glowHex);

    helmBallistic.visible = outfit.helmet === 'ballistic';
    helmExo.visible = outfit.helmet === 'exo_visor';
    helmCap.visible = outfit.helmet === 'recon_cap';
    helmBreacher.visible = outfit.helmet === 'breacher';

    packLight.visible = outfit.backpack === 'assault_light';
    packComms.visible = outfit.backpack === 'comms_rig';
    packHeavy.visible = outfit.backpack === 'heavy_ruck';

    accHeadset.visible = outfit.accessory === 'headset';
    accGoggles.visible = outfit.accessory === 'goggles';
    accNvg.visible = outfit.accessory === 'nvg_mount';

    // Scale held weapon proportions by weapon type + attachments
    wBarrel.visible = weaponId !== 'pistol' && weaponId !== 'knife';
    wStock.visible = weaponId !== 'pistol' && weaponId !== 'knife';
    wMag.visible = weaponId !== 'rocket' && weaponId !== 'knife';
    wOptic.visible =
      weaponId !== 'knife' &&
      (attachments.optic !== 'standard' ||
        weaponId === 'sniper' ||
        weaponId === 'plasma');
    wGrip.visible =
      attachments.grip === 'foregrip' &&
      weaponId !== 'pistol' &&
      weaponId !== 'knife';
    wMag.scale.y = attachments.magazine === 'extended' ? 1.32 : 1.0;
    wBarrel.scale.y =
      weaponId === 'sniper'
        ? 1.55
        : weaponId === 'smg'
          ? 0.55
          : weaponId === 'rocket' || weaponId === 'minigun'
            ? 1.4
            : 1.0;
    wReceiver.scale.set(
      weaponId === 'rocket' || weaponId === 'minigun' ? 1.65 : 1.0,
      weaponId === 'rocket' || weaponId === 'minigun' ? 1.4 : 1.0,
      weaponId === 'pistol' ? 0.55 : weaponId === 'knife' ? 0.45 : 1.0
    );
  };

  const updateIdle = (elapsed: number) => {
    const breath = Math.sin(elapsed * 2.1);
    torsoPivot.position.y = 0.96 + breath * 0.009;
    torsoPivot.rotation.x = breath * 0.018;
    torsoPivot.rotation.y = Math.sin(elapsed * 0.75) * 0.04;
    headPivot.rotation.y = Math.sin(elapsed * 0.55) * 0.14;
    headPivot.rotation.x = Math.sin(elapsed * 1.1) * 0.03;
    heldWeaponGroup.position.y = 0.23 + breath * 0.008;
    heldWeaponGroup.rotation.z = -0.12 + Math.sin(elapsed * 1.4) * 0.025;
  };

  return {
    root,
    setLoadout,
    updateIdle,
    dispose: () => {
      for (const d of disposables) d.dispose();
    },
  };
}

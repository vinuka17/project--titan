import type {
  AccessoryStyle,
  BackpackStyle,
  BootsStyle,
  CharacterId,
  GripAttachment,
  HelmetStyle,
  JacketStyle,
  MagAttachment,
  OpticAttachment,
  OutfitLoadout,
  StockAttachment,
  TrousersStyle,
  WeaponAttachmentLoadout,
  WeaponSkinId,
} from '../types/game';

export interface CharacterPreset {
  id: CharacterId;
  name: string;
  callsign: string;
  division: string;
  bio: string;
  accentColor: string;
  defaultOutfit: OutfitLoadout;
  abilityNote: string;
}

export const CHARACTER_PRESETS: CharacterPreset[] = [
  {
    id: 'vanguard',
    name: 'SGT. MARCUS COLE',
    callsign: 'VANGUARD',
    division: '1ST INFANTRY ASSAULT',
    bio: 'Frontline tactical rifleman outfitted for sustained depot and airfield engagements.',
    accentColor: '#d49b38',
    defaultOutfit: {
      helmet: 'ballistic',
      jacket: 'olive_rig',
      trousers: 'olive_cargo',
      boots: 'combat_black',
      backpack: 'assault_light',
      accessory: 'headset',
    },
    abilityNote: 'Cosmetic Operator Preset · Balanced Combat Kit',
  },
  {
    id: 'spectre',
    name: 'LT. NORA VANCE',
    callsign: 'SPECTRE',
    division: 'RECON & OVERWATCH',
    bio: 'Long-range reconnaissance specialist built for watchtower and ridge overwatch.',
    accentColor: '#38bdf8',
    defaultOutfit: {
      helmet: 'recon_cap',
      jacket: 'desert_parka',
      trousers: 'coyote_tan',
      boots: 'desert_suede',
      backpack: 'comms_rig',
      accessory: 'goggles',
    },
    abilityNote: 'Cosmetic Operator Preset · Recon Equipment',
  },
  {
    id: 'titan',
    name: 'CPL. DAVID RUIZ',
    callsign: 'TITAN',
    division: 'HEAVY EXO BREACH',
    bio: 'Armored close-quarters breacher carrying heavy plate carrier and supply pack.',
    accentColor: '#60a5fa',
    defaultOutfit: {
      helmet: 'exo_visor',
      jacket: 'cobalt_plate',
      trousers: 'urban_slate',
      boots: 'steel_gunmetal',
      backpack: 'heavy_ruck',
      accessory: 'nvg_mount',
    },
    abilityNote: 'Cosmetic Operator Preset · Heavy Exo Styling',
  },
  {
    id: 'apex',
    name: 'SPEC. KAI TANAKA',
    callsign: 'APEX',
    division: 'AIRFIELD STRIKE TEAM',
    bio: 'Rapid-deployment hangar assault operator specializing in fast flanks.',
    accentColor: '#f87171',
    defaultOutfit: {
      helmet: 'breacher',
      jacket: 'obsidian_ops',
      trousers: 'woodland',
      boots: 'combat_black',
      backpack: 'assault_light',
      accessory: 'nvg_mount',
    },
    abilityNote: 'Cosmetic Operator Preset · Night-Ops Gear',
  },
];

export const HELMET_OPTIONS: { id: HelmetStyle; label: string; color: number }[] = [
  { id: 'ballistic', label: 'Ballistic Helm', color: 0x3f4c36 },
  { id: 'exo_visor', label: 'Exo Visor Helm', color: 0x264b70 },
  { id: 'recon_cap', label: 'Recon Cap', color: 0x8c7758 },
  { id: 'breacher', label: 'Breacher Mask', color: 0x1e242c },
];

export const JACKET_OPTIONS: {
  id: JacketStyle;
  label: string;
  primaryColor: number;
  vestColor: number;
  sleeveHex: string;
}[] = [
  { id: 'olive_rig', label: 'Olive Plate Rig', primaryColor: 0x4b573d, vestColor: 0x2a3127, sleeveHex: '#4b573d' },
  { id: 'cobalt_plate', label: 'Cobalt Exo Vest', primaryColor: 0x294461, vestColor: 0x192534, sleeveHex: '#294461' },
  { id: 'desert_parka', label: 'Desert Coyote', primaryColor: 0x8c785c, vestColor: 0x4b4134, sleeveHex: '#8c785c' },
  { id: 'obsidian_ops', label: 'Obsidian Spec-Ops', primaryColor: 0x242a32, vestColor: 0x15191e, sleeveHex: '#242a32' },
];

export const TROUSERS_OPTIONS: { id: TrousersStyle; label: string; color: number }[] = [
  { id: 'olive_cargo', label: 'Olive Cargo', color: 0x3b4432 },
  { id: 'coyote_tan', label: 'Coyote Tan', color: 0x7b684f },
  { id: 'urban_slate', label: 'Urban Slate', color: 0x2b3440 },
  { id: 'woodland', label: 'Woodland Dark', color: 0x2c3c2f },
];

export const BOOTS_OPTIONS: { id: BootsStyle; label: string; color: number }[] = [
  { id: 'combat_black', label: 'Combat Black', color: 0x191d22 },
  { id: 'desert_suede', label: 'Desert Suede', color: 0x6f5d45 },
  { id: 'steel_gunmetal', label: 'Steel Toe', color: 0x343c47 },
];

export const BACKPACK_OPTIONS: { id: BackpackStyle; label: string; color: number }[] = [
  { id: 'assault_light', label: 'Assault Pack', color: 0x3b4238 },
  { id: 'comms_rig', label: 'Radio Comms', color: 0x5c5141 },
  { id: 'heavy_ruck', label: 'Supply Ruck', color: 0x263241 },
];

export const ACCESSORY_OPTIONS: { id: AccessoryStyle; label: string }[] = [
  { id: 'none', label: 'None' },
  { id: 'headset', label: 'Comms Headset' },
  { id: 'goggles', label: 'Tactical Goggles' },
  { id: 'nvg_mount', label: 'NVG Flip Mount' },
];

export interface WeaponSkinSpec {
  id: WeaponSkinId;
  label: string;
  bodyHex: number;
  accentHex: number;
  emissiveHex: number;
  swatchCss: string;
  unlockCost: number;
}

export const WEAPON_SKINS: WeaponSkinSpec[] = [
  {
    id: 'standard',
    label: 'Factory Neon',
    bodyHex: 0xd8e2ee,
    accentHex: 0x1f2733,
    emissiveHex: 0x000000,
    swatchCss: '#94a3b8',
    unlockCost: 0,
  },
  {
    id: 'cobalt_neon',
    label: 'Cobalt Pulse',
    bodyHex: 0x1e3552,
    accentHex: 0x0f1927,
    emissiveHex: 0x38bdf8,
    swatchCss: '#38bdf8',
    unlockCost: 150,
  },
  {
    id: 'violet_plasma',
    label: 'Viper Violet',
    bodyHex: 0x2f2546,
    accentHex: 0x161224,
    emissiveHex: 0xa855f7,
    swatchCss: '#a855f7',
    unlockCost: 250,
  },
  {
    id: 'ember_core',
    label: 'Solar Ember',
    bodyHex: 0x3c271c,
    accentHex: 0x1c1410,
    emissiveHex: 0xf97316,
    swatchCss: '#f97316',
    unlockCost: 300,
  },
  {
    id: 'plasma_cyan',
    label: 'Cryo Plasma',
    bodyHex: 0xe6f6ff,
    accentHex: 0x162a3a,
    emissiveHex: 0x06e6ff,
    swatchCss: '#06e6ff',
    unlockCost: 400,
  },
  {
    id: 'acid_bio',
    label: 'Biohazard Venom',
    bodyHex: 0x1f2b22,
    accentHex: 0x101712,
    emissiveHex: 0x65ff3b,
    swatchCss: '#65ff3b',
    unlockCost: 450,
  },
  {
    id: 'magenta_rush',
    label: 'Demon Magenta',
    bodyHex: 0x261d2f,
    accentHex: 0x130e19,
    emissiveHex: 0xec4899,
    swatchCss: '#ec4899',
    unlockCost: 550,
  },
  {
    id: 'titan_gold',
    label: 'Titan Gold',
    bodyHex: 0x2b281c,
    accentHex: 0x15140e,
    emissiveHex: 0xfacc15,
    swatchCss: '#facc15',
    unlockCost: 800,
  },
];

export const OPTIC_OPTIONS: { id: OpticAttachment; label: string; spreadMult: number; adsZoomBoost: number }[] = [
  { id: 'standard', label: 'Factory Optic', spreadMult: 1.0, adsZoomBoost: 0 },
  { id: 'holo', label: 'Red Dot Holo', spreadMult: 0.85, adsZoomBoost: 0.05 },
  { id: 'scope2x', label: '2x Tactical', spreadMult: 0.68, adsZoomBoost: 0.14 },
];

export const GRIP_OPTIONS: { id: GripAttachment; label: string; recoilMult: number }[] = [
  { id: 'none', label: 'No Grip', recoilMult: 1.0 },
  { id: 'foregrip', label: 'Vertical Foregrip', recoilMult: 0.8 },
];

export const MAG_OPTIONS: { id: MagAttachment; label: string; magBonusRatio: number; reloadMult: number }[] = [
  { id: 'standard', label: 'Standard Mag', magBonusRatio: 0, reloadMult: 1.0 },
  { id: 'extended', label: 'Extended Mag', magBonusRatio: 0.25, reloadMult: 0.88 },
];

export const STOCK_OPTIONS: { id: StockAttachment; label: string; hipSpreadMult: number; switchMult: number }[] = [
  { id: 'standard', label: 'Standard Stock', hipSpreadMult: 1.0, switchMult: 1.0 },
  { id: 'tactical', label: 'Light Tac Stock', hipSpreadMult: 0.86, switchMult: 0.82 },
];

export const DEFAULT_ATTACHMENTS: WeaponAttachmentLoadout = {
  optic: 'standard',
  grip: 'none',
  magazine: 'standard',
  stock: 'standard',
};

export function getCharacterPreset(id: CharacterId): CharacterPreset {
  return CHARACTER_PRESETS.find((c) => c.id === id) ?? CHARACTER_PRESETS[0];
}

export function getWeaponSkinSpec(id: WeaponSkinId): WeaponSkinSpec {
  return WEAPON_SKINS.find((s) => s.id === id) ?? WEAPON_SKINS[0];
}

export type GamePhase = 'title' | 'cutscene' | 'playing' | 'victory' | 'gameover';

export type WeaponId = 'smg' | 'pistol';

export interface WeaponStats {
  id: WeaponId;
  name: string;
  shortName: string;
  magSize: number;
  fireInterval: number; // seconds between shots
  reloadDuration: number; // seconds
  damage: number;
  headshotMultiplier: number;
  spread: number; // radians
  range: number; // meters
}

export const WEAPONS: Record<WeaponId, WeaponStats> = {
  smg: {
    id: 'smg',
    name: 'Compact SMG',
    shortName: 'SMG',
    magSize: 30,
    fireInterval: 0.105,
    reloadDuration: 1.15,
    damage: 28,
    headshotMultiplier: 1.6,
    spread: 0.028,
    range: 48,
  },
  pistol: {
    id: 'pistol',
    name: '9mm Tactical Pistol',
    shortName: '9MM',
    magSize: 12,
    fireInterval: 0.24,
    reloadDuration: 0.95,
    damage: 52,
    headshotMultiplier: 2.5,
    spread: 0.006,
    range: 75,
  },
};

export interface HudState {
  phase: GamePhase;
  isLoading: boolean;
  loadProgress: number;
  playerKevlar: number; // 0 to 100
  vipHealth: number; // 0 to 100
  distanceMeters: number; // 0 to 260
  totalDistance: number; // 260
  currentZone: 1 | 2 | 3;
  zoneName: string;
  activeWeapon: WeaponId;
  ammo: Record<WeaponId, number>;
  isReloading: boolean;
  reloadProgress: number; // 0 to 1
  inCover: boolean;
  canTakeCover: boolean;
  isPeekingFromCover: boolean;
  vipCommand: 'FOLLOW' | 'HOLD';
  vipInCover: boolean;
  focusEnergy: number; // 0 to 100
  isFocusActive: boolean;
  activeEnemiesCount: number;
  kills: number;
  headshots: number;
  bodyBlocks: number;
  sniperWarning: boolean;
  isBodyBlockingLaser: boolean;
  cutsceneSubtitle: string;
  gameOverReason: string;
  hitMarker: 'none' | 'body' | 'head';
  statusBanner: string;
}

export const INITIAL_HUD_STATE: HudState = {
  phase: 'title',
  isLoading: true,
  loadProgress: 0,
  playerKevlar: 100,
  vipHealth: 100,
  distanceMeters: 0,
  totalDistance: 260,
  currentZone: 1,
  zoneName: 'Sector Alpha · Wet Alley Entry',
  activeWeapon: 'smg',
  ammo: {
    smg: WEAPONS.smg.magSize,
    pistol: WEAPONS.pistol.magSize,
  },
  isReloading: false,
  reloadProgress: 0,
  inCover: false,
  canTakeCover: false,
  isPeekingFromCover: false,
  vipCommand: 'FOLLOW',
  vipInCover: false,
  focusEnergy: 100,
  isFocusActive: false,
  activeEnemiesCount: 0,
  kills: 0,
  headshots: 0,
  bodyBlocks: 0,
  sniperWarning: false,
  isBodyBlockingLaser: false,
  cutsceneSubtitle: '',
  gameOverReason: '',
  hitMarker: 'none',
  statusBanner: '',
};

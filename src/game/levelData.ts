export interface CoverSpec {
  id: string;
  type: 'concrete_barrier' | 'dumpster' | 'car';
  x: number;
  z: number;
  rotationY: number;
  isAmbushCar?: boolean;
  isExtractionSuv?: boolean;
}

export interface PropSpec {
  type: 'streetlight' | 'construction_barrier' | 'trash_bags';
  x: number;
  z: number;
  rotationY: number;
}

export interface EnemySpawnSpec {
  id: string;
  role: 'flanker' | 'sniper';
  spawnX: number;
  spawnZ: number; // Hidden behind ambush car or distant cover
  targetX: number;
  targetZ: number; // Tactical firing position they run out to
  maxHealth: number;
}

export interface WaveSpec {
  id: number;
  zone: 1 | 2 | 3;
  zoneName: string;
  triggerZ: number;
  bannerText: string;
  enemies: EnemySpawnSpec[];
}

export const COVER_SPECS: CoverSpec[] = [
  // Opening cutscene cover & Zone 1
  { id: 'cov_01', type: 'concrete_barrier', x: -1.6, z: 2.2, rotationY: 0.08 },
  { id: 'cov_02', type: 'concrete_barrier', x: 1.8, z: 14.0, rotationY: -0.1 },
  { id: 'cov_03', type: 'dumpster', x: -3.2, z: 21.0, rotationY: 0.45 },
  { id: 'car_ambush_1', type: 'car', x: 2.3, z: 29.0, rotationY: -0.22, isAmbushCar: true },
  { id: 'cov_04', type: 'concrete_barrier', x: -1.8, z: 38.0, rotationY: 0.05 },
  { id: 'cov_05', type: 'dumpster', x: 3.1, z: 46.0, rotationY: -0.35 },
  { id: 'car_ambush_2', type: 'car', x: -2.2, z: 57.0, rotationY: 0.18, isAmbushCar: true },
  { id: 'cov_06', type: 'concrete_barrier', x: 1.5, z: 66.0, rotationY: -0.05 },
  { id: 'cov_07', type: 'concrete_barrier', x: -2.0, z: 75.0, rotationY: 0.12 },
  { id: 'car_ambush_3', type: 'car', x: 2.4, z: 85.0, rotationY: -0.28, isAmbushCar: true },

  // Zone 2: Sector Bravo (85m - 175m)
  { id: 'cov_08', type: 'dumpster', x: -3.3, z: 96.0, rotationY: 0.5 },
  { id: 'cov_09', type: 'concrete_barrier', x: 1.4, z: 106.0, rotationY: 0 },
  { id: 'car_ambush_4', type: 'car', x: -2.3, z: 119.0, rotationY: 0.25, isAmbushCar: true },
  { id: 'cov_10', type: 'concrete_barrier', x: 2.0, z: 129.0, rotationY: -0.12 },
  { id: 'cov_11', type: 'dumpster', x: -3.0, z: 139.0, rotationY: 0.35 },
  { id: 'car_ambush_5', type: 'car', x: 2.2, z: 151.0, rotationY: -0.2, isAmbushCar: true },
  { id: 'cov_12', type: 'concrete_barrier', x: -1.7, z: 161.0, rotationY: 0.06 },
  { id: 'cov_13', type: 'concrete_barrier', x: 1.9, z: 170.0, rotationY: -0.08 },

  // Zone 3: Sector Charlie (175m - 260m)
  { id: 'car_ambush_6', type: 'car', x: -2.4, z: 179.0, rotationY: 0.22, isAmbushCar: true },
  { id: 'cov_14', type: 'dumpster', x: 3.2, z: 190.0, rotationY: -0.4 },
  { id: 'cov_15', type: 'concrete_barrier', x: -1.5, z: 199.0, rotationY: 0.04 },
  { id: 'car_ambush_7', type: 'car', x: 2.3, z: 209.0, rotationY: -0.26, isAmbushCar: true },
  { id: 'cov_16', type: 'concrete_barrier', x: -1.9, z: 220.0, rotationY: 0.1 },
  { id: 'cov_17', type: 'dumpster', x: -3.2, z: 230.0, rotationY: 0.3 },
  { id: 'car_ambush_8', type: 'car', x: 2.1, z: 241.0, rotationY: -0.18, isAmbushCar: true },
  { id: 'cov_18', type: 'concrete_barrier', x: -1.6, z: 249.0, rotationY: 0 },

  // Final Extraction SUV at 260m
  { id: 'extraction_suv', type: 'car', x: 0.0, z: 262.0, rotationY: 1.35, isExtractionSuv: true },
];

export const ENV_PROPS: PropSpec[] = (() => {
  const props: PropSpec[] = [];

  // Streetlights every 20 meters on both sides of the alley
  for (let z = 0; z <= 265; z += 20) {
    props.push({
      type: 'streetlight',
      x: -5.1,
      z,
      rotationY: Math.PI / 2,
    });
    props.push({
      type: 'streetlight',
      x: 5.1,
      z: z + 10,
      rotationY: -Math.PI / 2,
    });
  }

  // Construction barriers & trash bag clutter near walls
  const clutterZ = [6, 18, 33, 50, 71, 89, 111, 134, 155, 174, 195, 214, 235, 253];
  clutterZ.forEach((z, idx) => {
    const side = idx % 2 === 0 ? -4.3 : 4.3;
    props.push({
      type: 'trash_bags',
      x: side,
      z,
      rotationY: (idx * 1.1) % Math.PI,
    });
    props.push({
      type: 'construction_barrier',
      x: -side * 0.92,
      z: z + 4,
      rotationY: idx % 2 === 0 ? 0.25 : -0.25,
    });
  });

  return props;
})();

export const ENCOUNTER_WAVES: WaveSpec[] = [
  {
    id: 1,
    zone: 1,
    zoneName: 'Sector Alpha · Wet Alley Entry',
    triggerZ: 5,
    bannerText: 'AMBUSH AHEAD — TAKE COVER OR ENGAGE',
    enemies: [
      {
        id: 'w1_e1',
        role: 'flanker',
        spawnX: 2.7,
        spawnZ: 31.8, // Hidden behind car_ambush_1 (z=29)
        targetX: -0.6,
        targetZ: 25.5,
        maxHealth: 80,
      },
      {
        id: 'w1_e2',
        role: 'flanker',
        spawnX: 2.9,
        spawnZ: 32.5,
        targetX: 2.1,
        targetZ: 27.0,
        maxHealth: 80,
      },
    ],
  },
  {
    id: 2,
    zone: 1,
    zoneName: 'Sector Alpha · Wet Alley Entry',
    triggerZ: 30,
    bannerText: 'SNIPER LASER DETECTED — BODY-BLOCK OR ELIMINATE',
    enemies: [
      {
        id: 'w2_e1',
        role: 'sniper',
        spawnX: 1.5,
        spawnZ: 68.5,
        targetX: 1.5,
        targetZ: 64.5,
        maxHealth: 75,
      },
      {
        id: 'w2_e2',
        role: 'flanker',
        spawnX: -2.6,
        spawnZ: 60.0, // Hidden behind car_ambush_2 (z=57)
        targetX: -0.4,
        targetZ: 53.5,
        maxHealth: 85,
      },
      {
        id: 'w2_e3',
        role: 'flanker',
        spawnX: -2.9,
        spawnZ: 60.6,
        targetX: -2.4,
        targetZ: 55.0,
        maxHealth: 85,
      },
    ],
  },
  {
    id: 3,
    zone: 1,
    zoneName: 'Sector Alpha · Wet Alley Entry',
    triggerZ: 58,
    bannerText: 'SECTOR ALPHA PERIMETER — FLANKERS EMERGING',
    enemies: [
      {
        id: 'w3_e1',
        role: 'flanker',
        spawnX: 2.7,
        spawnZ: 88.2, // Hidden behind car_ambush_3 (z=85)
        targetX: 0.4,
        targetZ: 81.5,
        maxHealth: 90,
      },
      {
        id: 'w3_e2',
        role: 'flanker',
        spawnX: 2.9,
        spawnZ: 88.8,
        targetX: 2.5,
        targetZ: 83.2,
        maxHealth: 90,
      },
      {
        id: 'w3_e3',
        role: 'sniper',
        spawnX: -2.4,
        spawnZ: 98.5,
        targetX: -2.0,
        targetZ: 93.5,
        maxHealth: 85,
      },
    ],
  },
  {
    id: 4,
    zone: 2,
    zoneName: 'Sector Bravo · Construction Chokepoint',
    triggerZ: 88,
    bannerText: 'ENTERING SECTOR BRAVO — HOLD VIP COVER IN CROSSFIRE',
    enemies: [
      {
        id: 'w4_e1',
        role: 'flanker',
        spawnX: -2.7,
        spawnZ: 122.2, // Hidden behind car_ambush_4 (z=119)
        targetX: -0.3,
        targetZ: 115.0,
        maxHealth: 95,
      },
      {
        id: 'w4_e2',
        role: 'flanker',
        spawnX: -2.9,
        spawnZ: 122.8,
        targetX: -2.4,
        targetZ: 117.0,
        maxHealth: 95,
      },
      {
        id: 'w4_e3',
        role: 'sniper',
        spawnX: 2.1,
        spawnZ: 132.0,
        targetX: 1.9,
        targetZ: 127.5,
        maxHealth: 90,
      },
    ],
  },
  {
    id: 5,
    zone: 2,
    zoneName: 'Sector Bravo · Construction Chokepoint',
    triggerZ: 121,
    bannerText: 'DUAL SNIPER LOCK — SHIELD THE VIP',
    enemies: [
      {
        id: 'w5_e1',
        role: 'flanker',
        spawnX: 2.5,
        spawnZ: 154.2, // Hidden behind car_ambush_5 (z=151)
        targetX: 0.2,
        targetZ: 147.0,
        maxHealth: 100,
      },
      {
        id: 'w5_e2',
        role: 'flanker',
        spawnX: 2.8,
        spawnZ: 154.8,
        targetX: 2.3,
        targetZ: 149.0,
        maxHealth: 100,
      },
      {
        id: 'w5_e3',
        role: 'sniper',
        spawnX: -2.2,
        spawnZ: 164.0,
        targetX: -1.7,
        targetZ: 159.5,
        maxHealth: 90,
      },
      {
        id: 'w5_e4',
        role: 'sniper',
        spawnX: 2.4,
        spawnZ: 172.5,
        targetX: 1.9,
        targetZ: 168.0,
        maxHealth: 90,
      },
    ],
  },
  {
    id: 6,
    zone: 3,
    zoneName: 'Sector Charlie · Final Extraction Gauntlet',
    triggerZ: 154,
    bannerText: 'SECTOR CHARLIE — 100M TO EXTRACTION SUV',
    enemies: [
      {
        id: 'w6_e1',
        role: 'flanker',
        spawnX: -2.7,
        spawnZ: 182.2, // Hidden behind car_ambush_6 (z=179)
        targetX: -0.4,
        targetZ: 175.0,
        maxHealth: 105,
      },
      {
        id: 'w6_e2',
        role: 'flanker',
        spawnX: -2.9,
        spawnZ: 182.8,
        targetX: -2.5,
        targetZ: 177.2,
        maxHealth: 105,
      },
      {
        id: 'w6_e3',
        role: 'sniper',
        spawnX: 2.6,
        spawnZ: 193.0,
        targetX: 2.2,
        targetZ: 188.0,
        maxHealth: 95,
      },
    ],
  },
  {
    id: 7,
    zone: 3,
    zoneName: 'Sector Charlie · Final Extraction Gauntlet',
    triggerZ: 184,
    bannerText: 'HEAVY AMBUSH — CLEAR THE ROADBLOCK',
    enemies: [
      {
        id: 'w7_e1',
        role: 'flanker',
        spawnX: 2.6,
        spawnZ: 212.2, // Hidden behind car_ambush_7 (z=209)
        targetX: 0.3,
        targetZ: 205.0,
        maxHealth: 110,
      },
      {
        id: 'w7_e2',
        role: 'flanker',
        spawnX: 2.8,
        spawnZ: 212.8,
        targetX: 2.4,
        targetZ: 207.2,
        maxHealth: 110,
      },
      {
        id: 'w7_e3',
        role: 'sniper',
        spawnX: -2.3,
        spawnZ: 223.0,
        targetX: -1.9,
        targetZ: 218.5,
        maxHealth: 100,
      },
      {
        id: 'w7_e4',
        role: 'sniper',
        spawnX: 2.2,
        spawnZ: 227.0,
        targetX: 1.8,
        targetZ: 222.5,
        maxHealth: 100,
      },
    ],
  },
  {
    id: 8,
    zone: 3,
    zoneName: 'Sector Charlie · Final Extraction Gauntlet',
    triggerZ: 215,
    bannerText: 'FINAL STANDOFF — SECURE THE EXTRACTION SUV!',
    enemies: [
      {
        id: 'w8_e1',
        role: 'flanker',
        spawnX: 2.4,
        spawnZ: 244.2, // Hidden behind car_ambush_8 (z=241)
        targetX: 0.2,
        targetZ: 237.0,
        maxHealth: 115,
      },
      {
        id: 'w8_e2',
        role: 'flanker',
        spawnX: 2.7,
        spawnZ: 244.8,
        targetX: 2.2,
        targetZ: 239.0,
        maxHealth: 115,
      },
      {
        id: 'w8_e3',
        role: 'sniper',
        spawnX: -2.0,
        spawnZ: 253.0,
        targetX: -1.6,
        targetZ: 247.5,
        maxHealth: 105,
      },
      {
        id: 'w8_e4',
        role: 'sniper',
        spawnX: 2.3,
        spawnZ: 255.0,
        targetX: 1.9,
        targetZ: 250.5,
        maxHealth: 105,
      },
    ],
  },
];

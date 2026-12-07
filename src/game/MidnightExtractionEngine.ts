import {
  AbstractMesh,
  AnimationGroup,
  AssetContainer,
  Color3,
  Color4,
  DefaultRenderingPipeline,
  DirectionalLight,
  Engine,
  HemisphericLight,
  ImageProcessingConfiguration,
  Matrix,
  Mesh,
  MeshBuilder,
  Node,
  PBRMaterial,
  PointLight,
  Quaternion,
  Ray,
  Scene,
  SceneLoader,
  ShadowGenerator,
  StandardMaterial,
  Texture,
  TransformNode,
  UniversalCamera,
  Vector3,
} from '@babylonjs/core';
import '@babylonjs/loaders/glTF';
import { soundEngine } from '../audio/soundEngine';
import {
  GamePhase,
  HudState,
  INITIAL_HUD_STATE,
  WEAPONS,
  WeaponId,
} from '../types/game';
import { CharacterAnimator } from './CharacterAnimator';
import {
  COVER_SPECS,
  CoverSpec,
  ENCOUNTER_WAVES,
  ENV_PROPS,
  EnemySpawnSpec,
} from './levelData';

interface CoverNode {
  spec: CoverSpec;
  position: Vector3;
  playerSpot: Vector3;
  vipSpot: Vector3;
  radius: number;
}

interface ActiveEnemy {
  id: string;
  role: 'flanker' | 'sniper';
  root: TransformNode;
  meshes: AbstractMesh[];
  animator: CharacterAnimator;
  health: number;
  maxHealth: number;
  isDead: boolean;
  deathTimer: number;
  targetPos: Vector3;
  hasReachedTarget: boolean;
  fireTimer: number;
  laserLockTimer: number;
  laserBeam: Mesh | null;
  laserDot: Mesh | null;
  muzzleFlash: Mesh;
}

interface BulletTracer {
  mesh: Mesh;
  life: number;
}

export class MidnightExtractionEngine {
  private canvas: HTMLCanvasElement;
  private engine: Engine;
  private scene: Scene;
  private camera: UniversalCamera;
  private shadowGenerator: ShadowGenerator;
  private onHudUpdate: (state: HudState) => void;
  private hudState: HudState = { ...INITIAL_HUD_STATE };

  // Dynamic light pool for 60 FPS mobile performance along the 260m streetlight alley
  private sodiumLightPool: PointLight[] = [];
  private streetlightPositions: Vector3[] = [];

  // Asset containers
  private enemyContainer: AssetContainer | null = null;
  private propContainers: Map<string, AssetContainer> = new Map();

  // Player
  private playerRoot: TransformNode;
  private playerAnimator: CharacterAnimator | null = null;
  private playerHandSocket: TransformNode;
  private smgNode: TransformNode | null = null;
  private pistolNode: TransformNode | null = null;
  private playerMuzzleFlash: Mesh;
  private playerPos = new Vector3(0.9, 0, 0);
  private playerYaw = 0;

  // VIP
  private vipRoot: TransformNode;
  private vipAnimator: CharacterAnimator | null = null;
  private vipPos = new Vector3(-0.6, 0, 3.2);
  private vipYaw = 0;
  private vipTargetCover: CoverNode | null = null;

  // Opening standoff enemy (separate from wave pool for scripted 5s cutscene)
  private cutsceneEnemyRoot: TransformNode | null = null;
  private cutsceneEnemyAnimator: CharacterAnimator | null = null;
  private cutsceneTime = 0;
  private cutsceneShotFired = false;

  // Extraction beacon
  private extractionBeacon: Mesh | null = null;

  // Gameplay & AI state
  private coverNodes: CoverNode[] = [];
  private activeCover: CoverNode | null = null;
  private closestCover: CoverNode | null = null;
  private activeEnemies: ActiveEnemy[] = [];
  private pendingSpawns: EnemySpawnSpec[] = [];
  private triggeredWaves: Set<number> = new Set();
  private tracers: BulletTracer[] = [];

  // Input & Controls
  private moveInput = { x: 0, y: 0 };
  private keyboardState: Record<string, boolean> = {};
  private aimYawOffset = 0;
  private aimPitchOffset = 0.06;
  private isFiringHeld = false;
  private fireCooldown = 0;
  private reloadTimer = 0;
  private weaponDipOffset = 0;
  private hitMarkerTimer = 0;
  private bannerTimer = 0;
  private muzzleFlashTimer = 0;

  // Materials cache
  private enemyBodyMat!: PBRMaterial;
  private enemyAccentMat!: PBRMaterial;
  private laserMat!: StandardMaterial;
  private tracerMat!: StandardMaterial;
  private enemyTracerMat!: StandardMaterial;

  private isDisposed = false;

  constructor(canvas: HTMLCanvasElement, onHudUpdate: (state: HudState) => void) {
    this.canvas = canvas;
    this.onHudUpdate = onHudUpdate;

    this.engine = new Engine(canvas, true, {
      preserveDrawingBuffer: false,
      stencil: false,
      powerPreference: 'high-performance',
    });

    // 2. Mobile GPU Optimization: Cap hardware scaling level
    const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
    this.engine.setHardwareScalingLevel(Math.max(1, dpr > 2 ? 1.5 : 1));

    this.scene = new Scene(this.engine);
    this.scene.clearColor = new Color4(0.02, 0.03, 0.055, 1);

    // Atmospheric midnight fog (Scene.FOGMODE_EXP2)
    this.scene.fogMode = Scene.FOGMODE_EXP2;
    this.scene.fogColor = new Color3(0.025, 0.035, 0.065);
    this.scene.fogDensity = 0.0115;

    // Camera setup
    this.camera = new UniversalCamera('tacticalCam', new Vector3(0, 2.4, -4.5), this.scene);
    this.camera.minZ = 0.15;
    this.camera.maxZ = 160;
    this.camera.fov = 0.92;

    // Ambient midnight fill
    const hemiLight = new HemisphericLight('midnightHemi', new Vector3(0, 1, 0), this.scene);
    hemiLight.intensity = 0.55;
    hemiLight.diffuse = new Color3(0.38, 0.48, 0.68);
    hemiLight.groundColor = new Color3(0.12, 0.14, 0.2);

    // Single DirectionalLight with 1024x1024 shadow map strictly for Player, VIP, and active Enemies
    const dirLight = new DirectionalLight('moonDirLight', new Vector3(-0.35, -1.0, 0.45).normalize(), this.scene);
    dirLight.position = new Vector3(10, 28, -10);
    dirLight.intensity = 1.45;
    dirLight.diffuse = new Color3(0.88, 0.92, 1.0);

    this.shadowGenerator = new ShadowGenerator(1024, dirLight);
    this.shadowGenerator.usePercentageCloserFiltering = true;
    this.shadowGenerator.filteringQuality = ShadowGenerator.QUALITY_LOW;
    this.shadowGenerator.bias = 0.0015;

    // Pool of 4 warm sodium PointLights that dynamically track the 4 nearest streetlights
    for (let i = 0; i < 4; i++) {
      const sodium = new PointLight(`sodiumLight_${i}`, new Vector3(0, 4.2, i * 20), this.scene);
      sodium.diffuse = new Color3(1.0, 0.68, 0.28);
      sodium.specular = new Color3(1.0, 0.72, 0.35);
      sodium.intensity = 14.0;
      sodium.range = 24;
      this.sodiumLightPool.push(sodium);
    }

    // Lightweight DefaultRenderingPipeline with subtle bloom and ACES tone mapping
    const pipeline = new DefaultRenderingPipeline('midnightPipeline', true, this.scene, [this.camera]);
    pipeline.samples = 1;
    pipeline.fxaaEnabled = true;
    pipeline.bloomEnabled = true;
    pipeline.bloomThreshold = 0.72;
    pipeline.bloomWeight = 0.32;
    pipeline.bloomKernel = 48;
    pipeline.bloomScale = 0.5;
    pipeline.imageProcessingEnabled = true;
    pipeline.imageProcessing.toneMappingEnabled = true;
    pipeline.imageProcessing.toneMappingType = ImageProcessingConfiguration.TONEMAPPING_ACES;
    pipeline.imageProcessing.exposure = 1.22;
    pipeline.imageProcessing.contrast = 1.15;

    // Character root nodes
    this.playerRoot = new TransformNode('playerRoot', this.scene);
    this.playerHandSocket = new TransformNode('playerHandSocket', this.scene);
    this.playerHandSocket.parent = this.playerRoot;

    this.vipRoot = new TransformNode('vipRoot', this.scene);

    // Muzzle flash mesh for player
    this.playerMuzzleFlash = MeshBuilder.CreateSphere('playerMuzzleFlash', { diameter: 0.24, segments: 6 }, this.scene);
    const flashMat = new StandardMaterial('flashMat', this.scene);
    flashMat.emissiveColor = new Color3(1.0, 0.78, 0.28);
    flashMat.disableLighting = true;
    this.playerMuzzleFlash.material = flashMat;
    this.playerMuzzleFlash.isVisible = false;
    this.playerMuzzleFlash.isPickable = false;

    this.initSharedMaterials();
    this.buildAlleyArchitecture();
    this.setupKeyboardListeners();

    this.loadAllAssets().catch((err) => {
      console.error('Failed to load 3D assets:', err);
    });

    this.engine.runRenderLoop(() => {
      if (this.isDisposed) return;
      const rawDt = Math.min(0.05, this.engine.getDeltaTime() / 1000);
      this.update(rawDt);
      this.scene.render();
    });

    window.addEventListener('resize', this.handleResize);
  }

  private handleResize = () => {
    if (!this.isDisposed) {
      this.engine.resize();
    }
  };

  private initSharedMaterials() {
    this.enemyBodyMat = new PBRMaterial('enemyBodyMat', this.scene);
    this.enemyBodyMat.albedoColor = new Color3(0.11, 0.12, 0.14);
    this.enemyBodyMat.metallic = 0.35;
    this.enemyBodyMat.roughness = 0.42;
    this.enemyBodyMat.maxSimultaneousLights = 6;

    this.enemyAccentMat = new PBRMaterial('enemyAccentMat', this.scene);
    this.enemyAccentMat.albedoColor = new Color3(0.24, 0.04, 0.06);
    this.enemyAccentMat.emissiveColor = new Color3(0.75, 0.08, 0.12);
    this.enemyAccentMat.metallic = 0.45;
    this.enemyAccentMat.roughness = 0.32;
    this.enemyAccentMat.maxSimultaneousLights = 6;

    this.laserMat = new StandardMaterial('sniperLaserMat', this.scene);
    this.laserMat.emissiveColor = new Color3(1.0, 0.08, 0.14);
    this.laserMat.diffuseColor = new Color3(1.0, 0.08, 0.14);
    this.laserMat.alpha = 0.85;
    this.laserMat.disableLighting = true;

    this.tracerMat = new StandardMaterial('playerTracerMat', this.scene);
    this.tracerMat.emissiveColor = new Color3(1.0, 0.82, 0.35);
    this.tracerMat.disableLighting = true;

    this.enemyTracerMat = new StandardMaterial('enemyTracerMat', this.scene);
    this.enemyTracerMat.emissiveColor = new Color3(1.0, 0.25, 0.2);
    this.enemyTracerMat.disableLighting = true;
  }

  private buildAlleyArchitecture() {
    // 1. Wet Midnight Asphalt Road (290m long covering z = -15 to z = 275, width = 11.5m)
    const road = MeshBuilder.CreateGround(
      'wetAsphaltRoad',
      { width: 11.5, height: 290, subdivisions: 4 },
      this.scene
    );
    road.position.set(0, 0, 130);
    road.receiveShadows = true;
    road.isPickable = false;

    const asphaltMat = new PBRMaterial('asphaltPBR', this.scene);
    const asphaltColor = new Texture('/textures/Asphalt019_1K-JPG_Color.jpg', this.scene);
    const asphaltNormal = new Texture('/textures/Asphalt019_1K-JPG_NormalGL.jpg', this.scene);
    const asphaltRough = new Texture('/textures/Asphalt019_1K-JPG_Roughness.jpg', this.scene);

    for (const tex of [asphaltColor, asphaltNormal, asphaltRough]) {
      tex.uScale = 3.5;
      tex.vScale = 85;
    }

    asphaltMat.albedoTexture = asphaltColor;
    asphaltMat.albedoColor = new Color3(0.75, 0.78, 0.85);
    asphaltMat.bumpTexture = asphaltNormal;
    asphaltMat.invertNormalMapX = false;
    asphaltMat.invertNormalMapY = false;
    asphaltMat.metallicTexture = asphaltRough;
    asphaltMat.useRoughnessFromMetallicTextureAlpha = false;
    asphaltMat.useRoughnessFromMetallicTextureGreen = true;
    // Wet pavement low roughness multiplier (~0.35) so streetlights & red sniper lasers reflect
    asphaltMat.roughness = 0.35;
    asphaltMat.metallic = 0.1;
    asphaltMat.maxSimultaneousLights = 6;
    road.material = asphaltMat;

    // 2. Flanking Weathered Concrete Alley Walls & Sidewalk Curbs
    const concreteMat = new PBRMaterial('concreteWallPBR', this.scene);
    const concColor = new Texture('/textures/Concrete043A_1K-JPG_Color.jpg', this.scene);
    const concNormal = new Texture('/textures/Concrete043A_1K-JPG_NormalGL.jpg', this.scene);
    const concRough = new Texture('/textures/Concrete043A_1K-JPG_Roughness.jpg', this.scene);

    for (const tex of [concColor, concNormal, concRough]) {
      tex.uScale = 75;
      tex.vScale = 3.2;
    }

    concreteMat.albedoTexture = concColor;
    concreteMat.albedoColor = new Color3(0.62, 0.65, 0.72);
    concreteMat.bumpTexture = concNormal;
    concreteMat.invertNormalMapX = false;
    concreteMat.invertNormalMapY = false;
    concreteMat.metallicTexture = concRough;
    concreteMat.useRoughnessFromMetallicTextureAlpha = false;
    concreteMat.useRoughnessFromMetallicTextureGreen = true;
    concreteMat.roughness = 0.78;
    concreteMat.metallic = 0.05;
    concreteMat.maxSimultaneousLights = 6;

    const leftWall = MeshBuilder.CreateBox('leftAlleyWall', { width: 1.5, height: 11, depth: 290 }, this.scene);
    leftWall.position.set(-6.4, 5.5, 130);
    leftWall.material = concreteMat;
    leftWall.isPickable = false;

    const rightWall = MeshBuilder.CreateBox('rightAlleyWall', { width: 1.5, height: 11, depth: 290 }, this.scene);
    rightWall.position.set(6.4, 5.5, 130);
    rightWall.material = concreteMat;
    rightWall.isPickable = false;

    // Raised sidewalk curbs along left and right edges
    const leftCurb = MeshBuilder.CreateBox('leftCurb', { width: 1.4, height: 0.16, depth: 290 }, this.scene);
    leftCurb.position.set(-5.15, 0.08, 130);
    leftCurb.material = concreteMat;
    leftCurb.isPickable = false;

    const rightCurb = MeshBuilder.CreateBox('rightCurb', { width: 1.4, height: 0.16, depth: 290 }, this.scene);
    rightCurb.position.set(5.15, 0.08, 130);
    rightCurb.material = concreteMat;
    rightCurb.isPickable = false;

    // Extraction Zone Visual Beacon Ring at z = 260m
    this.extractionBeacon = MeshBuilder.CreateTorus(
      'extractionBeacon',
      { diameter: 5.2, thickness: 0.14, tessellation: 32 },
      this.scene
    );
    this.extractionBeacon.position.set(0, 0.08, 259.5);
    const beaconMat = new StandardMaterial('beaconMat', this.scene);
    beaconMat.emissiveColor = new Color3(0.06, 0.85, 0.55);
    beaconMat.disableLighting = true;
    this.extractionBeacon.material = beaconMat;
    this.extractionBeacon.isPickable = false;
  }

  private async loadAllAssets() {
    const modelFiles: Array<{ key: string; file: string }> = [
      { key: 'player', file: 'player.glb' },
      { key: 'vip', file: 'vip.glb' },
      { key: 'enemy', file: 'enemy.glb' },
      { key: 'smg', file: 'smg.glb' },
      { key: 'pistol', file: 'pistol.glb' },
      { key: 'car', file: 'car.glb' },
      { key: 'streetlight', file: 'streetlight.glb' },
      { key: 'concrete_barrier', file: 'concrete_barrier.glb' },
      { key: 'construction_barrier', file: 'construction_barrier.glb' },
      { key: 'dumpster', file: 'dumpster.glb' },
      { key: 'trash_bags', file: 'trash_bags.glb' },
    ];

    let loadedCount = 0;
    const containers: Record<string, AssetContainer> = {};

    await Promise.all(
      modelFiles.map(async ({ key, file }) => {
        const container = await SceneLoader.LoadAssetContainerAsync('/models/', file, this.scene);
        containers[key] = container;
        loadedCount++;
        this.emitHud({
          loadProgress: Math.round((loadedCount / modelFiles.length) * 100),
        });
      })
    );

    this.enemyContainer = containers.enemy;
    for (const key of ['car', 'streetlight', 'concrete_barrier', 'construction_barrier', 'dumpster', 'trash_bags']) {
      this.propContainers.set(key, containers[key]);
    }

    // 1. Setup Player bodyguard rig + tactical charcoal PBR suit + weapon attachments
    this.setupPlayer(containers.player, containers.smg, containers.pistol);

    // 2. Setup VIP rig + stylish crimson/navy coat PBR material
    this.setupVip(containers.vip);

    // 3. Populate 260m Alley cover nodes, ambush cars, streetlights, and clutter
    this.populateAlleyProps();

    // 4. Spawn Opening Cutscene Standoff Enemy
    this.setupOpeningCutsceneEnemy();

    this.emitHud({
      isLoading: false,
      loadProgress: 100,
    });
  }

  private fitNodeToHeightAndGround(node: TransformNode, targetHeight: number) {
    node.computeWorldMatrix(true);
    for (const child of node.getChildMeshes(false)) {
      child.computeWorldMatrix(true);
    }
    const bounds = node.getHierarchyBoundingVectors(true);
    const currentHeight = bounds.max.y - bounds.min.y;
    if (currentHeight > 0.00001) {
      const scaleFactor = targetHeight / currentHeight;
      node.scaling.scaleInPlace(scaleFactor);
      node.computeWorldMatrix(true);
      for (const child of node.getChildMeshes(false)) {
        child.computeWorldMatrix(true);
      }
      const newBounds = node.getHierarchyBoundingVectors(true);
      node.position.y -= newBounds.min.y;
    }
  }

  private setupPlayer(playerContainer: AssetContainer, smgContainer: AssetContainer, pistolContainer: AssetContainer) {
    const instantiated = playerContainer.instantiateModelsToScene((name) => `player_${name}`, false);
    const rootMesh = instantiated.rootNodes[0] as TransformNode;
    rootMesh.parent = this.playerRoot;

    // Distinct dark charcoal tactical suit PBR material for Player
    const playerSuitMat = new PBRMaterial('playerSuitMat', this.scene);
    playerSuitMat.albedoColor = new Color3(0.11, 0.14, 0.19);
    playerSuitMat.metallic = 0.28;
    playerSuitMat.roughness = 0.42;
    playerSuitMat.maxSimultaneousLights = 6;

    const playerTrimMat = new PBRMaterial('playerTrimMat', this.scene);
    playerTrimMat.albedoColor = new Color3(0.06, 0.08, 0.12);
    playerTrimMat.emissiveColor = new Color3(0.02, 0.1, 0.18);
    playerTrimMat.metallic = 0.45;
    playerTrimMat.roughness = 0.32;
    playerTrimMat.maxSimultaneousLights = 6;

    const meshes = rootMesh.getChildMeshes(false);
    meshes.forEach((m, idx) => {
      m.material = idx % 2 === 0 ? playerSuitMat : playerTrimMat;
      m.isPickable = false;
      this.shadowGenerator.addShadowCaster(m, false);
    });

    this.playerAnimator = new CharacterAnimator(instantiated.animationGroups);

    // Find right-hand bone/transform node ('hand_r' or fallback to 'lowerarm_r' / 'upperarm_r')
    let handNode: TransformNode | null = null;
    const allDescendants = rootMesh.getDescendants(false);
    for (const node of allDescendants) {
      const lower = node.name.toLowerCase();
      if (lower.includes('hand_r') || lower.includes('righthand')) {
        handNode = node as TransformNode;
        break;
      }
    }
    if (!handNode) {
      for (const node of allDescendants) {
        const lower = node.name.toLowerCase();
        if (lower.includes('arm_r') || lower.includes('rightarm')) {
          handNode = node as TransformNode;
          break;
        }
      }
    }

    if (handNode) {
      this.playerHandSocket.parent = handNode;
      this.playerHandSocket.position.set(0, 0.08, 0.04);
      this.playerHandSocket.rotation.set(Math.PI / 2, 0, 0);
    } else {
      this.playerHandSocket.parent = this.playerRoot;
      this.playerHandSocket.position.set(0.28, 1.35, 0.35);
    }

    // Gunmetal PBR material for weapons
    const gunmetalMat = new PBRMaterial('gunmetalMat', this.scene);
    gunmetalMat.albedoColor = new Color3(0.16, 0.18, 0.22);
    gunmetalMat.metallic = 0.82;
    gunmetalMat.roughness = 0.28;
    gunmetalMat.maxSimultaneousLights = 6;

    // Attach Compact SMG (/models/smg.glb)
    const smgInst = smgContainer.instantiateModelsToScene((name) => `player_smg_${name}`, false);
    this.smgNode = new TransformNode('smgWrapper', this.scene);
    const smgRoot = smgInst.rootNodes[0] as TransformNode;
    smgRoot.parent = this.smgNode;
    this.normalizeWeaponSize(this.smgNode, 0.48);
    for (const m of this.smgNode.getChildMeshes(false)) {
      if (!m.material) m.material = gunmetalMat;
      m.isPickable = false;
    }
    this.smgNode.parent = this.playerHandSocket;
    this.smgNode.position.set(0, 0, 0);

    // Attach 9mm Pistol (/models/pistol.glb)
    const pistolInst = pistolContainer.instantiateModelsToScene((name) => `player_pistol_${name}`, false);
    this.pistolNode = new TransformNode('pistolWrapper', this.scene);
    const pistolRoot = pistolInst.rootNodes[0] as TransformNode;
    pistolRoot.parent = this.pistolNode;
    this.normalizeWeaponSize(this.pistolNode, 0.25);
    for (const m of this.pistolNode.getChildMeshes(false)) {
      if (!m.material) m.material = gunmetalMat;
      m.isPickable = false;
    }
    this.pistolNode.parent = this.playerHandSocket;
    this.pistolNode.position.set(0, 0, 0);

    this.setEquippedWeaponVisibility('smg', true);
    this.playerRoot.position.copyFrom(this.playerPos);
  }

  private normalizeWeaponSize(weaponWrapper: TransformNode, targetMaxExtent: number) {
    weaponWrapper.computeWorldMatrix(true);
    for (const m of weaponWrapper.getChildMeshes(false)) {
      m.computeWorldMatrix(true);
    }
    const bounds = weaponWrapper.getHierarchyBoundingVectors(true);
    const size = bounds.max.subtract(bounds.min);
    const maxDim = Math.max(size.x, size.y, size.z);
    if (maxDim > 0.00001) {
      const factor = targetMaxExtent / maxDim;
      weaponWrapper.scaling.scaleInPlace(factor);
    }
  }

  private setEquippedWeaponVisibility(weaponId: WeaponId, visible: boolean) {
    if (this.smgNode) {
      this.smgNode.setEnabled(visible && weaponId === 'smg');
      for (const m of this.smgNode.getChildMeshes(false)) {
        m.isVisible = visible && weaponId === 'smg';
      }
    }
    if (this.pistolNode) {
      this.pistolNode.setEnabled(visible && weaponId === 'pistol');
      for (const m of this.pistolNode.getChildMeshes(false)) {
        m.isVisible = visible && weaponId === 'pistol';
      }
    }
  }

  private setupVip(vipContainer: AssetContainer) {
    const instantiated = vipContainer.instantiateModelsToScene((name) => `vip_${name}`, false);
    const rootMesh = instantiated.rootNodes[0] as TransformNode;
    rootMesh.parent = this.vipRoot;

    // Distinct stylish crimson coat & navy trim PBR materials for VIP
    const vipCoatMat = new PBRMaterial('vipCoatMat', this.scene);
    vipCoatMat.albedoColor = new Color3(0.68, 0.11, 0.2);
    vipCoatMat.metallic = 0.12;
    vipCoatMat.roughness = 0.36;
    vipCoatMat.maxSimultaneousLights = 6;

    const vipNavyMat = new PBRMaterial('vipNavyMat', this.scene);
    vipNavyMat.albedoColor = new Color3(0.08, 0.13, 0.26);
    vipNavyMat.metallic = 0.22;
    vipNavyMat.roughness = 0.32;
    vipNavyMat.maxSimultaneousLights = 6;

    const meshes = rootMesh.getChildMeshes(false);
    meshes.forEach((m, idx) => {
      m.material = idx % 2 === 0 ? vipCoatMat : vipNavyMat;
      m.isPickable = false;
      this.shadowGenerator.addShadowCaster(m, false);
    });

    this.vipAnimator = new CharacterAnimator(instantiated.animationGroups);
    this.vipRoot.position.copyFrom(this.vipPos);
  }

  private populateAlleyProps() {
    // 1. Tactical Cover Props (concrete_barrier, dumpster, car)
    for (const spec of COVER_SPECS) {
      const container = this.propContainers.get(spec.type);
      if (!container) continue;

      const wrapper = new TransformNode(`cover_${spec.id}`, this.scene);
      const inst = container.instantiateModelsToScene((name) => `${spec.id}_${name}`, false);
      const modelRoot = inst.rootNodes[0] as TransformNode;
      modelRoot.parent = wrapper;

      const targetHeight =
        spec.type === 'car' ? 1.52 : spec.type === 'dumpster' ? 1.32 : 0.96;
      this.fitNodeToHeightAndGround(modelRoot, targetHeight);

      wrapper.position.set(spec.x, 0, spec.z);
      wrapper.rotation.y = spec.rotationY;

      // Ensure static cover props do not cast expensive shadows on mobile GPU
      for (const m of wrapper.getChildMeshes(false)) {
        m.receiveShadows = true;
        m.isPickable = false;
      }

      // Extraction SUV headlights glow at z = 262m
      if (spec.isExtractionSuv) {
        const beaconOrb = MeshBuilder.CreateSphere('suvBeacon', { diameter: 0.45 }, this.scene);
        beaconOrb.position.set(spec.x, 1.9, spec.z);
        const orbMat = new StandardMaterial('orbMat', this.scene);
        orbMat.emissiveColor = new Color3(0.1, 0.95, 0.6);
        orbMat.disableLighting = true;
        beaconOrb.material = orbMat;
        beaconOrb.isPickable = false;
      }

      const zOffset = spec.type === 'car' ? 1.85 : spec.type === 'dumpster' ? 1.25 : 0.95;
      this.coverNodes.push({
        spec,
        position: new Vector3(spec.x, 0, spec.z),
        playerSpot: new Vector3(spec.x, 0, spec.z - zOffset),
        vipSpot: new Vector3(
          spec.x + (spec.x >= 0 ? -0.65 : 0.65),
          0,
          spec.z - zOffset - 0.25
        ),
        radius: spec.type === 'car' ? 3.2 : 2.6,
      });
    }

    // 2. Streetlights, Construction Barriers, and Trash Bags
    const bulbMat = new StandardMaterial('sodiumBulbMat', this.scene);
    bulbMat.emissiveColor = new Color3(1.0, 0.72, 0.32);
    bulbMat.disableLighting = true;

    ENV_PROPS.forEach((prop, idx) => {
      const container = this.propContainers.get(prop.type);
      if (!container) return;

      const wrapper = new TransformNode(`prop_${prop.type}_${idx}`, this.scene);
      const inst = container.instantiateModelsToScene((name) => `prop_${idx}_${name}`, false);
      const modelRoot = inst.rootNodes[0] as TransformNode;
      modelRoot.parent = wrapper;

      const targetHeight =
        prop.type === 'streetlight'
          ? 4.4
          : prop.type === 'construction_barrier'
          ? 0.95
          : 0.52;
      this.fitNodeToHeightAndGround(modelRoot, targetHeight);

      wrapper.position.set(prop.x, 0, prop.z);
      wrapper.rotation.y = prop.rotationY;

      for (const m of wrapper.getChildMeshes(false)) {
        m.isPickable = false;
      }

      if (prop.type === 'streetlight') {
        const inwardX = prop.x < 0 ? prop.x + 0.95 : prop.x - 0.95;
        const lampPos = new Vector3(inwardX, 4.15, prop.z);
        this.streetlightPositions.push(lampPos);

        const bulb = MeshBuilder.CreateSphere(`bulb_${idx}`, { diameter: 0.22, segments: 6 }, this.scene);
        bulb.position.copyFrom(lampPos);
        bulb.material = bulbMat;
        bulb.isPickable = false;
      }
    });
  }

  private setupOpeningCutsceneEnemy() {
    if (!this.enemyContainer) return;
    const inst = this.enemyContainer.instantiateModelsToScene((name) => `cutscene_enemy_${name}`, false);
    const root = new TransformNode('cutsceneEnemyWrapper', this.scene);
    const modelRoot = inst.rootNodes[0] as TransformNode;
    modelRoot.parent = root;

    const meshes = root.getChildMeshes(false);
    meshes.forEach((m, idx) => {
      m.material = idx % 2 === 0 ? this.enemyBodyMat : this.enemyAccentMat;
      m.isPickable = false;
      this.shadowGenerator.addShadowCaster(m, false);
    });

    // Attach glowing red mercenary visor
    const visor = MeshBuilder.CreateBox('cutsceneEnemyVisor', { width: 0.22, height: 0.06, depth: 0.14 }, this.scene);
    visor.material = this.laserMat;
    visor.parent = root;
    visor.position.set(0, 1.64, 0.12);
    visor.isPickable = false;

    root.position.set(0.2, 0, 11.5);
    root.rotation.y = Math.PI; // Facing down-alley (-Z) toward VIP

    this.cutsceneEnemyRoot = root;
    this.cutsceneEnemyAnimator = new CharacterAnimator(inst.animationGroups);
    this.cutsceneEnemyAnimator.play('aim');
  }

  // ============================================================================
  // PUBLIC CONTROLS & GAME LIFECYCLE
  // ============================================================================

  public startDeployment() {
    if (this.hudState.isLoading) return;

    this.resetMissionState();
    this.cutsceneTime = 0;
    this.cutsceneShotFired = false;

    // Opening Standoff initial setup:
    // Player starts unarmed (Idle, weapon meshes hidden)
    this.playerPos.set(0.85, 0, -0.5);
    this.playerRoot.position.copyFrom(this.playerPos);
    this.playerRoot.rotation.y = 0;
    this.playerAnimator?.resetAlive();
    this.playerAnimator?.play('idle');
    this.setEquippedWeaponVisibility(this.hudState.activeWeapon, false);

    // VIP starts walking down the wet alley
    this.vipPos.set(-0.35, 0, 2.6);
    this.vipRoot.position.copyFrom(this.vipPos);
    this.vipRoot.rotation.y = 0;
    this.vipAnimator?.resetAlive();
    this.vipAnimator?.play('walk');

    // First standoff enemy aiming at VIP
    if (this.cutsceneEnemyRoot && this.cutsceneEnemyAnimator) {
      this.cutsceneEnemyRoot.setEnabled(true);
      this.cutsceneEnemyRoot.position.set(0.15, 0, 11.2);
      this.cutsceneEnemyRoot.rotation.y = Math.PI;
      this.cutsceneEnemyAnimator.resetAlive();
      this.cutsceneEnemyAnimator.play('aim');
    }

    this.emitHud({
      phase: 'cutscene',
      cutsceneSubtitle: '00:00 · VIP advancing down midnight alley...',
    });
  }

  public skipCutscene() {
    if (this.hudState.phase !== 'cutscene') return;

    // Snap cutscene actors to their post-cutscene state
    const firstCover = this.coverNodes[0];
    if (firstCover) {
      this.vipPos.copyFrom(firstCover.vipSpot);
    } else {
      this.vipPos.set(-1.5, 0, 1.5);
    }
    this.vipRoot.position.copyFrom(this.vipPos);
    this.vipRoot.rotation.y = 0;
    this.vipAnimator?.play('crouch');

    this.playerPos.set(0.4, 0, 1.6);
    this.playerRoot.position.copyFrom(this.playerPos);
    this.playerRoot.rotation.y = 0;
    this.setEquippedWeaponVisibility(this.hudState.activeWeapon, true);
    this.playerAnimator?.play('aim');

    if (this.cutsceneEnemyAnimator) {
      this.cutsceneEnemyAnimator.play('death');
    }

    this.aimYawOffset = 0;
    this.aimPitchOffset = 0.05;

    this.emitHud({
      phase: 'playing',
      cutsceneSubtitle: '',
      vipInCover: true,
      kills: 1,
      statusBanner: 'ESCORT VIP 260M TO EXTRACTION SUV',
    });
    this.bannerTimer = 4.0;
  }

  private resetMissionState() {
    // Clear active enemies
    for (const enemy of this.activeEnemies) {
      this.disposeEnemy(enemy);
    }
    this.activeEnemies = [];
    this.pendingSpawns = [];
    this.triggeredWaves.clear();

    this.activeCover = null;
    this.closestCover = null;
    this.vipTargetCover = this.coverNodes[0] || null;
    this.reloadTimer = 0;
    this.fireCooldown = 0;
    this.aimYawOffset = 0;
    this.aimPitchOffset = 0.05;

    this.hudState = {
      ...INITIAL_HUD_STATE,
      isLoading: false,
      loadProgress: 100,
      ammo: {
        smg: WEAPONS.smg.magSize,
        pistol: WEAPONS.pistol.magSize,
      },
    };
  }

  public setMoveInput(x: number, y: number) {
    this.moveInput.x = Math.max(-1, Math.min(1, x));
    this.moveInput.y = Math.max(-1, Math.min(1, y));
  }

  public addAimDelta(deltaX: number, deltaY: number) {
    if (this.hudState.phase !== 'playing') return;
    this.aimYawOffset = Math.max(-1.15, Math.min(1.15, this.aimYawOffset + deltaX * 0.0045));
    this.aimPitchOffset = Math.max(-0.35, Math.min(0.45, this.aimPitchOffset + deltaY * 0.0035));
  }

  public setFiring(held: boolean) {
    this.isFiringHeld = held;
  }

  public toggleCover() {
    if (this.hudState.phase !== 'playing') return;

    if (this.activeCover) {
      this.activeCover = null;
      soundEngine.playCoverSnap();
      this.emitHud({
        inCover: false,
        isPeekingFromCover: false,
      });
    } else if (this.closestCover) {
      this.activeCover = this.closestCover;
      this.playerPos.copyFrom(this.activeCover.playerSpot);
      this.playerRoot.position.copyFrom(this.playerPos);
      this.playerRoot.rotation.y = 0;
      soundEngine.playCoverSnap();
      this.emitHud({
        inCover: true,
        isPeekingFromCover: false,
      });
    }
  }

  public switchWeapon() {
    if (this.hudState.phase !== 'playing') return;
    const nextWeapon: WeaponId = this.hudState.activeWeapon === 'smg' ? 'pistol' : 'smg';
    this.reloadTimer = 0;
    this.weaponDipOffset = 0;
    this.setEquippedWeaponVisibility(nextWeapon, true);
    soundEngine.playCoverSnap();
    this.emitHud({
      activeWeapon: nextWeapon,
      isReloading: false,
      reloadProgress: 0,
    });
  }

  public triggerReload() {
    if (this.hudState.phase !== 'playing' || this.hudState.isReloading) return;
    const weapon = WEAPONS[this.hudState.activeWeapon];
    if (this.hudState.ammo[weapon.id] >= weapon.magSize) return;

    this.reloadTimer = 0.001;
    soundEngine.playReloadClickClack();
    this.emitHud({
      isReloading: true,
      reloadProgress: 0,
    });
  }

  public toggleVipCommand() {
    if (this.hudState.phase !== 'playing') return;
    const nextCmd = this.hudState.vipCommand === 'FOLLOW' ? 'HOLD' : 'FOLLOW';
    soundEngine.playCoverSnap();
    this.emitHud({
      vipCommand: nextCmd,
      statusBanner:
        nextCmd === 'HOLD'
          ? 'VIP COMMAND: HOLDING COVER'
          : 'VIP COMMAND: ADVANCING WITH ESCORT',
    });
    this.bannerTimer = 2.5;
  }

  public toggleFocusSlowMo() {
    if (this.hudState.phase !== 'playing') return;
    if (!this.hudState.isFocusActive && this.hudState.focusEnergy < 20) return;
    this.emitHud({
      isFocusActive: !this.hudState.isFocusActive,
    });
  }

  // ============================================================================
  // MAIN FRAME UPDATE LOOP
  // ============================================================================

  private update(rawDt: number) {
    // Rotate extraction beacon
    if (this.extractionBeacon) {
      this.extractionBeacon.rotation.y += rawDt * 1.5;
    }

    // Update dynamic streetlight sodium pool around current focal Z
    this.updateStreetlightPool();

    if (this.hudState.phase === 'title') {
      this.updateTitleCamera(rawDt);
      this.playerAnimator?.update(rawDt);
      this.vipAnimator?.update(rawDt);
      return;
    }

    if (this.hudState.phase === 'cutscene') {
      this.updateOpeningCutscene(rawDt);
      return;
    }

    if (this.hudState.phase !== 'playing') {
      this.playerAnimator?.update(rawDt);
      this.vipAnimator?.update(rawDt);
      for (const e of this.activeEnemies) {
        e.animator.update(rawDt);
      }
      return;
    }

    // Focus Slow-Mo time dilation
    let dt = rawDt;
    if (this.hudState.isFocusActive) {
      dt = rawDt * 0.42;
      const nextEnergy = Math.max(0, this.hudState.focusEnergy - rawDt * 24);
      if (nextEnergy <= 0) {
        this.emitHud({ focusEnergy: 0, isFocusActive: false });
      } else {
        this.hudState.focusEnergy = nextEnergy;
      }
    } else if (this.hudState.focusEnergy < 100) {
      this.hudState.focusEnergy = Math.min(100, this.hudState.focusEnergy + rawDt * 9);
    }

    this.updateTimers(rawDt);
    this.updatePlayerMovementAndCover(dt);
    this.updatePlayerWeaponAndReload(rawDt);
    this.updateVipEscortAI(dt);
    this.updateWavesAndSpawns();
    this.updateEnemiesAndLasers(dt);
    this.updateThirdPersonCamera(rawDt);

    this.playerAnimator?.update(dt);
    this.vipAnimator?.update(dt);
    this.cutsceneEnemyAnimator?.update(dt);
  }

  private updateStreetlightPool() {
    if (this.streetlightPositions.length === 0) return;
    const refZ = this.playerPos.z;
    const sorted = [...this.streetlightPositions].sort(
      (a, b) => Math.abs(a.z - refZ) - Math.abs(b.z - refZ)
    );
    for (let i = 0; i < this.sodiumLightPool.length; i++) {
      if (sorted[i]) {
        this.sodiumLightPool[i].position.copyFrom(sorted[i]);
      }
    }
  }

  private updateTitleCamera(dt: number) {
    const t = performance.now() * 0.00035;
    const camPos = new Vector3(Math.sin(t) * 2.2, 2.1, -3.5 + Math.cos(t) * 0.8);
    this.camera.position.copyFrom(camPos);
    this.camera.setTarget(new Vector3(0, 1.3, 8));
  }

  // ============================================================================
  // 4. SCRIPTED 5-SECOND OPENING STANDOFF CUTSCENE
  // ============================================================================

  private updateOpeningCutscene(dt: number) {
    this.cutsceneTime += dt;
    const t = this.cutsceneTime;

    if (t < 1.65) {
      // Phase 1: Camera frames the VIP walking down the wet alley (Walk), spotting the first enemy aiming at her (Aim)
      this.vipPos.z = 2.6 + t * 1.45;
      this.vipRoot.position.copyFrom(this.vipPos);
      this.vipAnimator?.play('walk');
      this.cutsceneEnemyAnimator?.play('aim');

      const camTargetPos = new Vector3(1.65, 1.45, this.vipPos.z + 2.6);
      const lookAtPos = new Vector3(-0.1, 1.35, this.vipPos.z + 1.8);
      this.camera.position = Vector3.Lerp(this.camera.position, camTargetPos, Math.min(1, dt * 6));
      this.camera.setTarget(lookAtPos);

      if (this.hudState.cutsceneSubtitle !== 'VIP walks down the midnight alley — armed threat ahead!') {
        this.emitHud({
          cutsceneSubtitle: 'VIP walks down the midnight alley — armed threat ahead!',
        });
      }
    } else if (t < 3.25) {
      // Phase 2: VIP reacts in fear using her Walk Backwards animation clip, then ducks into Crouch Idle behind nearby cover
      const phaseT = (t - 1.65) / 1.6;
      const firstCover = this.coverNodes[0];
      const coverGoal = firstCover ? firstCover.vipSpot : new Vector3(-1.5, 0, 1.5);

      if (phaseT < 0.72) {
        this.vipAnimator?.play('walkBack', 1.15);
        this.vipPos = Vector3.Lerp(this.vipPos, coverGoal, Math.min(1, dt * 3.8));
        this.vipRoot.position.copyFrom(this.vipPos);
      } else {
        this.vipPos.copyFrom(coverGoal);
        this.vipRoot.position.copyFrom(this.vipPos);
        this.vipAnimator?.play('crouch');
      }

      const camTargetPos = new Vector3(-2.1, 1.3, 4.8);
      this.camera.position = Vector3.Lerp(this.camera.position, camTargetPos, Math.min(1, dt * 5));
      this.camera.setTarget(new Vector3(this.vipPos.x, 1.15, this.vipPos.z + 0.5));

      if (this.hudState.cutsceneSubtitle !== 'VIP retreats in fear and ducks into tactical cover!') {
        this.emitHud({
          cutsceneSubtitle: 'VIP retreats in fear and ducks into tactical cover!',
        });
      }
    } else if (t < 4.35) {
      // Phase 3: Player starts unarmed, steps forward, draws his weapon (isVisible = true, Aim + Shoot clip), eliminates first threat (Death clip)
      const phaseT = (t - 3.25) / 1.1;
      this.vipAnimator?.play('crouch');

      if (phaseT < 0.35) {
        this.playerPos.z = -0.5 + (phaseT / 0.35) * 2.1;
        this.playerPos.x = 0.85 - (phaseT / 0.35) * 0.45;
        this.playerRoot.position.copyFrom(this.playerPos);
        this.playerAnimator?.play('walk', 1.25);
      } else {
        this.setEquippedWeaponVisibility(this.hudState.activeWeapon, true);
        if (!this.cutsceneShotFired) {
          this.cutsceneShotFired = true;
          this.playerAnimator?.triggerShootPulse();
          soundEngine.playPistolShot();
          this.spawnBulletTracer(
            new Vector3(this.playerPos.x + 0.15, 1.45, this.playerPos.z + 0.5),
            new Vector3(0.15, 1.45, 11.2),
            false
          );
          this.cutsceneEnemyAnimator?.play('death');
        } else {
          this.playerAnimator?.play('aim');
        }
      }

      const camTargetPos = new Vector3(1.45, 1.5, 0.2);
      this.camera.position = Vector3.Lerp(this.camera.position, camTargetPos, Math.min(1, dt * 7));
      this.camera.setTarget(new Vector3(0.2, 1.4, 7.5));

      if (this.hudState.cutsceneSubtitle !== 'Close-protection bodyguard draws weapon — target neutralized!') {
        this.emitHud({
          cutsceneSubtitle: 'Close-protection bodyguard draws weapon — target neutralized!',
        });
      }
    } else if (t < 5.05) {
      // Phase 4: Camera smoothly interpolates behind the Player's right shoulder into gameplay
      const otsCamPos = new Vector3(this.playerPos.x + 0.65, 1.75, this.playerPos.z - 2.65);
      const otsLookAt = new Vector3(this.playerPos.x + 0.3, 1.45, this.playerPos.z + 12);
      this.camera.position = Vector3.Lerp(this.camera.position, otsCamPos, Math.min(1, dt * 8));
      this.camera.setTarget(otsLookAt);
    } else {
      this.skipCutscene();
      return;
    }

    this.playerAnimator?.update(dt);
    this.vipAnimator?.update(dt);
    this.cutsceneEnemyAnimator?.update(dt);
    this.updateTracers(dt);
  }

  // ============================================================================
  // 5. CORE GAMEPLAY: PLAYER COVER, MOVEMENT, WEAPONS & RELOAD
  // ============================================================================

  private updatePlayerMovementAndCover(dt: number) {
    // Combine virtual joystick and WASD/Arrow keys
    let mx = this.moveInput.x;
    let my = this.moveInput.y;
    if (this.keyboardState['KeyW'] || this.keyboardState['ArrowUp']) my += 1;
    if (this.keyboardState['KeyS'] || this.keyboardState['ArrowDown']) my -= 1;
    if (this.keyboardState['KeyD'] || this.keyboardState['ArrowRight']) mx += 1;
    if (this.keyboardState['KeyA'] || this.keyboardState['ArrowLeft']) mx -= 1;

    const mag = Math.hypot(mx, my);
    if (mag > 1) {
      mx /= mag;
      my /= mag;
    }

    // If in cover and player pushes joystick firmly away (> 0.65), exit cover smoothly
    if (this.activeCover && mag > 0.65) {
      this.activeCover = null;
      this.hudState.inCover = false;
      this.hudState.isPeekingFromCover = false;
    }

    if (this.activeCover) {
      // Snapped behind cover: holding FIRE / AIM pops Player up (Aim + Shoot) and ducks back into Crouch Idle upon release
      this.playerPos = Vector3.Lerp(this.playerPos, this.activeCover.playerSpot, Math.min(1, dt * 12));
      this.playerRoot.position.copyFrom(this.playerPos);
      this.playerRoot.rotation.y = this.aimYawOffset * 0.65;

      const isPeeking = this.isFiringHeld && !this.hudState.isReloading;
      this.hudState.isPeekingFromCover = isPeeking;

      if (isPeeking) {
        if (this.playerAnimator?.getCurrentKey() !== 'shoot') {
          this.playerAnimator?.play('aim');
        }
      } else {
        this.playerAnimator?.play('crouch');
      }
    } else {
      // Free movement down/across the wet alley
      const moveSpeed = this.isFiringHeld ? 3.4 : 5.4;
      if (mag > 0.08) {
        this.playerPos.x += mx * moveSpeed * dt;
        this.playerPos.z += my * moveSpeed * dt;

        // Clamp within alley walls (-4.4m to +4.4m) and longitudinal bounds (-2m to 260m)
        this.playerPos.x = Math.max(-4.35, Math.min(4.35, this.playerPos.x));
        this.playerPos.z = Math.max(-2.0, Math.min(261.0, this.playerPos.z));

        // Avoid walking inside cover obstacles
        for (const cov of this.coverNodes) {
          const dx = this.playerPos.x - cov.position.x;
          const dz = this.playerPos.z - cov.position.z;
          const minR = cov.spec.type === 'car' ? 1.35 : 0.85;
          const dist = Math.hypot(dx, dz);
          if (dist < minR && dist > 0.001) {
            this.playerPos.x = cov.position.x + (dx / dist) * minR;
            this.playerPos.z = cov.position.z + (dz / dist) * minR;
          }
        }

        this.playerRoot.position.copyFrom(this.playerPos);

        if (this.isFiringHeld) {
          this.playerRoot.rotation.y = this.aimYawOffset * 0.7;
          if (this.playerAnimator?.getCurrentKey() !== 'shoot') {
            this.playerAnimator?.play('aim');
          }
        } else {
          const targetYaw = Math.atan2(mx, my);
          this.playerYaw = this.lerpAngle(this.playerYaw, targetYaw, Math.min(1, dt * 10));
          this.playerRoot.rotation.y = this.playerYaw;
          this.playerAnimator?.play(mag > 0.55 ? 'run' : 'walk');
        }
      } else {
        this.playerRoot.rotation.y = this.aimYawOffset * 0.7;
        if (this.isFiringHeld) {
          if (this.playerAnimator?.getCurrentKey() !== 'shoot') {
            this.playerAnimator?.play('aim');
          }
        } else {
          this.playerAnimator?.play('aim');
        }
      }
    }

    // Detect nearest cover node within 2.7m for COVER button highlight
    let bestCover: CoverNode | null = null;
    let bestDist = 2.75;
    for (const cov of this.coverNodes) {
      if (cov.spec.isExtractionSuv) continue;
      const d = Vector3.Distance(this.playerPos, cov.playerSpot);
      if (d < bestDist) {
        bestDist = d;
        bestCover = cov;
      }
    }
    this.closestCover = bestCover;
    this.hudState.canTakeCover = Boolean(bestCover) || Boolean(this.activeCover);

    // Update distance-to-extraction meter (based on VIP progress toward 260m)
    const progressMeters = Math.max(0, Math.min(260, Math.round(Math.max(this.vipPos.z, this.playerPos.z - 4))));
    this.hudState.distanceMeters = progressMeters;
    if (progressMeters >= 175) {
      this.hudState.currentZone = 3;
      this.hudState.zoneName = 'Sector Charlie · Final Extraction Gauntlet';
    } else if (progressMeters >= 85) {
      this.hudState.currentZone = 2;
      this.hudState.zoneName = 'Sector Bravo · Construction Chokepoint';
    } else {
      this.hudState.currentZone = 1;
      this.hudState.zoneName = 'Sector Alpha · Wet Alley Entry';
    }

    // Check Victory condition: VIP and Player reach 256m with no active enemies remaining
    if (this.vipPos.z >= 254 && this.playerPos.z >= 254 && this.activeEnemies.filter((e) => !e.isDead).length === 0) {
      this.emitHud({
        phase: 'victory',
        distanceMeters: 260,
        statusBanner: 'VIP EXTRACTED SAFELY!',
      });
    }
  }

  private updatePlayerWeaponAndReload(rawDt: number) {
    const weapon = WEAPONS[this.hudState.activeWeapon];

    if (this.fireCooldown > 0) {
      this.fireCooldown = Math.max(0, this.fireCooldown - rawDt);
    }

    if (this.muzzleFlashTimer > 0) {
      this.muzzleFlashTimer -= rawDt;
      if (this.muzzleFlashTimer <= 0) {
        this.playerMuzzleFlash.isVisible = false;
      }
    }

    // Procedural reload animation (weapon dip + metallic progress ring)
    if (this.hudState.isReloading) {
      this.reloadTimer += rawDt;
      const progress = Math.min(1, this.reloadTimer / weapon.reloadDuration);
      this.hudState.reloadProgress = progress;

      // Smooth sinusoidal weapon dip during reload
      this.weaponDipOffset = Math.sin(progress * Math.PI) * 0.45;
      this.playerHandSocket.rotation.x = Math.PI / 2 + this.weaponDipOffset;

      if (progress >= 1) {
        this.hudState.ammo[weapon.id] = weapon.magSize;
        this.hudState.isReloading = false;
        this.hudState.reloadProgress = 0;
        this.reloadTimer = 0;
        this.weaponDipOffset = 0;
        this.playerHandSocket.rotation.x = Math.PI / 2;
      }
      return;
    }

    // Fire weapon when holding FIRE
    if (this.isFiringHeld && this.fireCooldown <= 0) {
      const currentAmmo = this.hudState.ammo[weapon.id];
      if (currentAmmo <= 0) {
        this.triggerReload();
        return;
      }

      this.fireCooldown = weapon.fireInterval;
      this.hudState.ammo[weapon.id] = currentAmmo - 1;

      if (weapon.id === 'smg') {
        soundEngine.playSmgShot();
      } else {
        soundEngine.playPistolShot();
      }

      this.playerAnimator?.triggerShootPulse();
      this.performPlayerShot(weapon);

      if (this.hudState.ammo[weapon.id] <= 0) {
        this.triggerReload();
      }
    }
  }

  private performPlayerShot(weapon: (typeof WEAPONS)[WeaponId]) {
    // Muzzle world position
    const muzzlePos = new Vector3(
      this.playerPos.x + 0.22,
      this.activeCover && !this.hudState.isPeekingFromCover ? 1.05 : 1.48,
      this.playerPos.z + 0.55
    );
    this.playerMuzzleFlash.position.copyFrom(muzzlePos);
    this.playerMuzzleFlash.isVisible = true;
    this.muzzleFlashTimer = 0.045;

    // Calculate aim ray direction from camera center with soft target-assist near reticle
    const spreadX = (Math.random() - 0.5) * weapon.spread;
    const spreadY = (Math.random() - 0.5) * weapon.spread;

    const forward = this.camera.getForwardRay(weapon.range).direction.normalize();
    const aimDir = new Vector3(
      forward.x + spreadX,
      forward.y + spreadY,
      forward.z
    ).normalize();

    const rayOrigin = this.camera.position.clone();
    const ray = new Ray(rayOrigin, aimDir, weapon.range);

    // Check intersection against living active enemies
    let hitEnemy: ActiveEnemy | null = null;
    let hitDist = weapon.range;
    let isHeadshot = false;
    let hitPoint = rayOrigin.add(aimDir.scale(35));

    for (const enemy of this.activeEnemies) {
      if (enemy.isDead) continue;

      const ePos = enemy.root.position;
      const toEnemy = ePos.add(new Vector3(0, 1.15, 0)).subtract(rayOrigin);
      const proj = Vector3.Dot(toEnemy, aimDir);
      if (proj < 1 || proj > hitDist) continue;

      const closestPt = rayOrigin.add(aimDir.scale(proj));
      const horizDist = Math.hypot(closestPt.x - ePos.x, closestPt.z - ePos.z);
      const localY = closestPt.y - ePos.y;

      // Generous mobile tactical hit cylinder (radius 0.58m, height 0..1.95m)
      if (horizDist <= 0.58 && localY >= -0.1 && localY <= 2.05) {
        hitDist = proj;
        hitEnemy = enemy;
        hitPoint = closestPt;
        isHeadshot = localY >= 1.42;
      }
    }

    this.spawnBulletTracer(muzzlePos, hitPoint, false);

    if (hitEnemy) {
      const dmg = isHeadshot
        ? Math.round(weapon.damage * weapon.headshotMultiplier)
        : weapon.damage;
      hitEnemy.health -= dmg;
      soundEngine.playHitMarker(isHeadshot);
      this.hudState.hitMarker = isHeadshot ? 'head' : 'body';
      this.hitMarkerTimer = 0.18;

      if (hitEnemy.health <= 0 && !hitEnemy.isDead) {
        hitEnemy.isDead = true;
        hitEnemy.animator.play('death');
        if (hitEnemy.laserBeam) {
          hitEnemy.laserBeam.isVisible = false;
        }
        if (hitEnemy.laserDot) {
          hitEnemy.laserDot.isVisible = false;
        }
        this.hudState.kills += 1;
        if (isHeadshot) {
          this.hudState.headshots += 1;
        }
      }
    }
  }

  // ============================================================================
  // TACTICAL VIP ESCORT AI & COVER COMMANDS
  // ============================================================================

  private updateVipEscortAI(dt: number) {
    const aliveEnemies = this.activeEnemies.filter((e) => !e.isDead);
    const underFire = aliveEnemies.length > 0;

    // If VIP Command is HOLD, or if enemies are active and VIP is near cover, VIP seeks nearest cover behind Player
    if (this.hudState.vipCommand === 'HOLD') {
      const nearestCover = this.findBestCoverForVip(this.vipPos.z + 2.5);
      if (nearestCover) {
        const dist = Vector3.Distance(this.vipPos, nearestCover.vipSpot);
        if (dist > 0.35) {
          this.moveVipToward(nearestCover.vipSpot, 3.6, dt, true);
          this.hudState.vipInCover = false;
        } else {
          this.vipRoot.rotation.y = 0;
          this.vipAnimator?.play('crouch');
          this.hudState.vipInCover = true;
        }
      } else {
        this.vipAnimator?.play('crouch');
        this.hudState.vipInCover = true;
      }
      return;
    }

    // VIP Command is FOLLOW: advance behind Player, utilizing cover spots during active firefights
    if (underFire) {
      const coverBehindPlayer = this.findBestCoverForVip(this.playerPos.z + 0.5);
      if (coverBehindPlayer && coverBehindPlayer.vipSpot.z >= this.vipPos.z - 3.5) {
        const dist = Vector3.Distance(this.vipPos, coverBehindPlayer.vipSpot);
        if (dist > 0.35) {
          this.moveVipToward(coverBehindPlayer.vipSpot, 4.1, dt, true);
          this.hudState.vipInCover = false;
        } else {
          this.vipRoot.rotation.y = 0;
          this.vipAnimator?.play('crouch');
          this.hudState.vipInCover = true;
        }
        return;
      }
    }

    // Follow 2.6m behind and slightly left of Player
    const followGoal = new Vector3(
      Math.max(-3.6, Math.min(3.6, this.playerPos.x - 0.65)),
      0,
      Math.max(0, this.playerPos.z - 2.4)
    );
    const distToGoal = Vector3.Distance(this.vipPos, followGoal);
    if (distToGoal > 0.45) {
      this.moveVipToward(followGoal, distToGoal > 4.5 ? 4.8 : 3.4, dt, distToGoal > 3.2);
      this.hudState.vipInCover = false;
    } else {
      this.vipRoot.rotation.y = 0;
      this.vipAnimator?.play(this.hudState.inCover ? 'crouch' : 'idle');
      this.hudState.vipInCover = this.hudState.inCover;
    }
  }

  private findBestCoverForVip(maxZ: number): CoverNode | null {
    let best: CoverNode | null = null;
    let bestScore = Infinity;
    for (const cov of this.coverNodes) {
      if (cov.spec.isExtractionSuv) continue;
      if (cov.vipSpot.z > maxZ + 1.5) continue;
      const dist = Vector3.Distance(this.vipPos, cov.vipSpot);
      if (dist < bestScore) {
        bestScore = dist;
        best = cov;
      }
    }
    return best;
  }

  private moveVipToward(target: Vector3, speed: number, dt: number, run: boolean) {
    const dir = target.subtract(this.vipPos);
    dir.y = 0;
    const dist = dir.length();
    if (dist < 0.05) return;

    dir.normalize();
    this.vipPos.addInPlace(dir.scale(Math.min(dist, speed * dt)));
    this.vipRoot.position.copyFrom(this.vipPos);

    const targetYaw = Math.atan2(dir.x, dir.z);
    this.vipYaw = this.lerpAngle(this.vipYaw, targetYaw, Math.min(1, dt * 10));
    this.vipRoot.rotation.y = this.vipYaw;
    this.vipAnimator?.play(run ? 'run' : 'walk');
  }

  // ============================================================================
  // AMBUSH CAR SPAWNS, ENEMY AI & SNIPER LASER BODY-BLOCKING
  // ============================================================================

  private updateWavesAndSpawns() {
    const leadZ = Math.max(this.playerPos.z, this.vipPos.z);

    for (const wave of ENCOUNTER_WAVES) {
      if (!this.triggeredWaves.has(wave.id) && leadZ >= wave.triggerZ) {
        this.triggeredWaves.add(wave.id);
        this.pendingSpawns.push(...wave.enemies);
        this.hudState.statusBanner = wave.bannerText;
        this.bannerTimer = 3.6;
      }
    }

    // Mobile GPU Guardrail: Never spawn more than 4 active enemies simultaneously
    const aliveCount = this.activeEnemies.filter((e) => !e.isDead).length;
    const availableSlots = Math.max(0, 4 - aliveCount);

    for (let i = 0; i < availableSlots && this.pendingSpawns.length > 0; i++) {
      const spec = this.pendingSpawns.shift()!;
      this.spawnEnemyFromAmbush(spec);
    }

    this.hudState.activeEnemiesCount = this.activeEnemies.filter((e) => !e.isDead).length;
  }

  private spawnEnemyFromAmbush(spec: EnemySpawnSpec) {
    if (!this.enemyContainer) return;

    // Clone enemy via instantiateModelsToScene (which uses instantiateHierarchy under the hood)
    const inst = this.enemyContainer.instantiateModelsToScene(
      (name) => `${spec.id}_${name}`,
      false
    );
    const root = new TransformNode(`enemy_${spec.id}`, this.scene);
    const modelRoot = inst.rootNodes[0] as TransformNode;
    modelRoot.parent = root;

    const meshes = root.getChildMeshes(false);
    meshes.forEach((m, idx) => {
      m.material = idx % 2 === 0 ? this.enemyBodyMat : this.enemyAccentMat;
      m.isPickable = false;
      this.shadowGenerator.addShadowCaster(m, false);
    });

    // Glowing red mercenary visor accent
    const visor = MeshBuilder.CreateBox(`${spec.id}_visor`, { width: 0.24, height: 0.065, depth: 0.14 }, this.scene);
    visor.material = this.laserMat;
    visor.parent = root;
    visor.position.set(0, 1.64, 0.12);
    visor.isPickable = false;

    const muzzleFlash = MeshBuilder.CreateSphere(`${spec.id}_flash`, { diameter: 0.2, segments: 5 }, this.scene);
    muzzleFlash.material = this.enemyTracerMat;
    muzzleFlash.parent = root;
    muzzleFlash.position.set(-0.18, 1.42, 0.52);
    muzzleFlash.isVisible = false;
    muzzleFlash.isPickable = false;

    // Sniper red laser beam mesh (cylinder aligned along Z axis)
    let laserBeam: Mesh | null = null;
    let laserDot: Mesh | null = null;
    if (spec.role === 'sniper') {
      laserBeam = MeshBuilder.CreateCylinder(
        `${spec.id}_laser`,
        { height: 1, diameter: 0.032, tessellation: 6 },
        this.scene
      );
      laserBeam.material = this.laserMat;
      laserBeam.isPickable = false;
      laserBeam.isVisible = false;

      laserDot = MeshBuilder.CreateSphere(`${spec.id}_laserDot`, { diameter: 0.14, segments: 6 }, this.scene);
      laserDot.material = this.laserMat;
      laserDot.isPickable = false;
      laserDot.isVisible = false;
    }

    root.position.set(spec.spawnX, 0, spec.spawnZ);
    root.rotation.y = Math.PI;

    const animator = new CharacterAnimator(inst.animationGroups);
    animator.play('run');

    this.activeEnemies.push({
      id: spec.id,
      role: spec.role,
      root,
      meshes,
      animator,
      health: spec.maxHealth,
      maxHealth: spec.maxHealth,
      isDead: false,
      deathTimer: 0,
      targetPos: new Vector3(spec.targetX, 0, spec.targetZ),
      hasReachedTarget: false,
      fireTimer: 1.1 + Math.random() * 0.9,
      laserLockTimer: 0,
      laserBeam,
      laserDot,
      muzzleFlash,
    });
  }

  private updateEnemiesAndLasers(dt: number) {
    let anySniperLocking = false;
    let anyBodyBlocked = false;

    for (let i = this.activeEnemies.length - 1; i >= 0; i--) {
      const enemy = this.activeEnemies[i];
      enemy.animator.update(dt);

      if (enemy.isDead) {
        enemy.deathTimer += dt;
        if (enemy.deathTimer > 3.2) {
          this.disposeEnemy(enemy);
          this.activeEnemies.splice(i, 1);
        }
        continue;
      }

      // 1. Run out from behind ambush cars into tactical firing position
      if (!enemy.hasReachedTarget) {
        const toTarget = enemy.targetPos.subtract(enemy.root.position);
        toTarget.y = 0;
        const dist = toTarget.length();
        if (dist > 0.25) {
          toTarget.normalize();
          enemy.root.position.addInPlace(toTarget.scale(Math.min(dist, 4.5 * dt)));
          enemy.root.rotation.y = Math.atan2(toTarget.x, toTarget.z);
          enemy.animator.play('run');
          continue;
        } else {
          enemy.hasReachedTarget = true;
          enemy.animator.play('aim');
        }
      }

      // Face toward VIP or Player
      const aimTargetPos =
        enemy.role === 'sniper'
          ? new Vector3(this.vipPos.x, this.hudState.vipInCover ? 0.95 : 1.38, this.vipPos.z)
          : new Vector3(this.playerPos.x, 1.35, this.playerPos.z);

      const dirToTarget = aimTargetPos.subtract(enemy.root.position);
      enemy.root.rotation.y = Math.atan2(dirToTarget.x, dirToTarget.z);

      // 2. Sniper Red Laser Sight & Body-Blocking Mechanic
      if (enemy.role === 'sniper' && enemy.laserBeam && enemy.laserDot) {
        anySniperLocking = true;
        enemy.laserLockTimer += dt;

        if (enemy.laserLockTimer > 0.1 && enemy.laserLockTimer - dt <= 0.1) {
          soundEngine.playSniperLaserWarning();
        }

        const startPt = enemy.root.position.add(new Vector3(0, 1.48, -0.35));
        const vipChestPt = new Vector3(
          this.vipPos.x,
          this.hudState.vipInCover ? 1.05 : 1.38,
          this.vipPos.z
        );

        // Check if Player is physically stepping into the laser line between sniper and VIP!
        const beamVec = vipChestPt.subtract(startPt);
        const beamLen = beamVec.length();
        const beamDir = beamVec.normalize();

        const playerChestPt = new Vector3(
          this.playerPos.x,
          this.hudState.inCover && !this.hudState.isPeekingFromCover ? 0.95 : 1.36,
          this.playerPos.z
        );
        const toPlayer = playerChestPt.subtract(startPt);
        const projOnBeam = Vector3.Dot(toPlayer, beamDir);

        let isPlayerBodyBlocking = false;
        let endPt = vipChestPt;

        if (projOnBeam > 0.5 && projOnBeam < beamLen) {
          const closestOnBeam = startPt.add(beamDir.scale(projOnBeam));
          const lateralDist = Math.hypot(
            closestOnBeam.x - playerChestPt.x,
            closestOnBeam.z - playerChestPt.z
          );
          if (lateralDist < 0.68) {
            isPlayerBodyBlocking = true;
            anyBodyBlocked = true;
            endPt = closestOnBeam;
          }
        }

        // Position & orient the glowing red laser cylinder between startPt and endPt
        this.positionCylinderBetween(enemy.laserBeam, startPt, endPt);
        enemy.laserBeam.isVisible = true;
        enemy.laserDot.position.copyFrom(endPt);
        enemy.laserDot.isVisible = true;

        // Fire sniper round every 2.5 seconds
        if (enemy.laserLockTimer >= 2.5) {
          enemy.laserLockTimer = 0;
          enemy.animator.triggerShootPulse();
          soundEngine.playEnemyShot();
          this.spawnBulletTracer(startPt, endPt, true);

          if (isPlayerBodyBlocking) {
            // Player body-blocks the sniper shot with Kevlar vest!
            soundEngine.playKevlarBlock();
            this.hudState.bodyBlocks += 1;
            const kevlarDmg = this.hudState.inCover ? 4 : 9;
            this.applyPlayerKevlarDamage(kevlarDmg);
            this.hudState.statusBanner = 'SNIPER SHOT BODY-BLOCKED WITH KEVLAR!';
            this.bannerTimer = 1.8;
          } else if (this.hudState.vipInCover && this.hudState.vipCommand === 'HOLD') {
            // VIP crouched tightly in cover takes reduced grazing damage
            this.applyVipDamage(5);
          } else {
            this.applyVipDamage(16);
          }
        }
      } else {
        // 3. Flanker Assault Rifleman behavior
        enemy.fireTimer -= dt;
        if (enemy.fireTimer <= 0) {
          enemy.fireTimer = 1.35 + Math.random() * 0.75;
          enemy.animator.triggerShootPulse();
          soundEngine.playEnemyShot();

          const startPt = enemy.root.position.add(new Vector3(0, 1.42, -0.3));
          const targetPlayer = Math.random() < 0.72;

          if (targetPlayer) {
            const endPt = new Vector3(
              this.playerPos.x + (Math.random() - 0.5) * 0.4,
              1.25,
              this.playerPos.z
            );
            this.spawnBulletTracer(startPt, endPt, true);

            // If Player is crouched behind cover and NOT peeking, incoming fire is blocked by cover!
            if (this.hudState.inCover && !this.hudState.isPeekingFromCover) {
              soundEngine.playKevlarBlock();
            } else {
              this.applyPlayerKevlarDamage(this.hudState.inCover ? 3 : 6);
            }
          } else {
            const endPt = new Vector3(
              this.vipPos.x + (Math.random() - 0.5) * 0.4,
              1.2,
              this.vipPos.z
            );
            this.spawnBulletTracer(startPt, endPt, true);
            if (!this.hudState.vipInCover) {
              this.applyVipDamage(6);
            }
          }
        }
      }
    }

    this.hudState.sniperWarning = anySniperLocking;
    this.hudState.isBodyBlockingLaser = anyBodyBlocked;
  }

  private applyPlayerKevlarDamage(amount: number) {
    this.hudState.playerKevlar = Math.max(0, this.hudState.playerKevlar - amount);
    if (this.hudState.playerKevlar <= 0 && this.hudState.phase === 'playing') {
      this.playerAnimator?.play('death');
      this.emitHud({
        phase: 'gameover',
        playerKevlar: 0,
        gameOverReason: 'Bodyguard Kevlar armor depleted in the crossfire.',
      });
    }
  }

  private applyVipDamage(amount: number) {
    this.hudState.vipHealth = Math.max(0, this.hudState.vipHealth - amount);
    if (this.hudState.vipHealth <= 0 && this.hudState.phase === 'playing') {
      this.emitHud({
        phase: 'gameover',
        vipHealth: 0,
        gameOverReason: 'The VIP took critical sniper fire before reaching the extraction SUV.',
      });
    }
  }

  private positionCylinderBetween(cylinder: Mesh, start: Vector3, end: Vector3) {
    const delta = end.subtract(start);
    const len = delta.length();
    cylinder.position.copyFrom(start.add(end).scale(0.5));
    cylinder.scaling.set(1, len, 1);

    const up = new Vector3(0, 1, 0);
    const dir = delta.normalize();
    const axis = Vector3.Cross(up, dir);
    const dot = Vector3.Dot(up, dir);
    if (axis.lengthSquared() > 0.00001) {
      axis.normalize();
      const angle = Math.acos(Math.max(-1, Math.min(1, dot)));
      cylinder.rotationQuaternion = Quaternion.RotationAxis(axis, angle);
    }
  }

  private spawnBulletTracer(start: Vector3, end: Vector3, isEnemy: boolean) {
    const tracer = MeshBuilder.CreateCylinder(
      'bulletTracer',
      { height: 1, diameter: isEnemy ? 0.045 : 0.038, tessellation: 5 },
      this.scene
    );
    tracer.material = isEnemy ? this.enemyTracerMat : this.tracerMat;
    tracer.isPickable = false;
    this.positionCylinderBetween(tracer, start, end);
    this.tracers.push({ mesh: tracer, life: 0.075 });
  }

  private updateTracers(dt: number) {
    for (let i = this.tracers.length - 1; i >= 0; i--) {
      this.tracers[i].life -= dt;
      if (this.tracers[i].life <= 0) {
        this.tracers[i].mesh.dispose();
        this.tracers.splice(i, 1);
      }
    }
  }

  private updateTimers(rawDt: number) {
    this.updateTracers(rawDt);

    if (this.hitMarkerTimer > 0) {
      this.hitMarkerTimer -= rawDt;
      if (this.hitMarkerTimer <= 0) {
        this.hudState.hitMarker = 'none';
      }
    }

    if (this.bannerTimer > 0) {
      this.bannerTimer -= rawDt;
      if (this.bannerTimer <= 0) {
        this.hudState.statusBanner = '';
      }
    }

    // Broadcast throttled HUD sync every frame
    this.onHudUpdate({
      ...this.hudState,
      ammo: { ...this.hudState.ammo },
    });
  }

  private updateThirdPersonCamera(dt: number) {
    // Over-the-shoulder tactical camera tracking Player and framing the alley ahead
    const shoulderOffsetX = 0.68;
    const camHeight = this.hudState.inCover && !this.hudState.isPeekingFromCover ? 1.48 : 1.78;
    const camBackDist = this.isFiringHeld ? 2.15 : 2.75;

    const desiredCamPos = new Vector3(
      Math.max(-4.1, Math.min(4.1, this.playerPos.x + shoulderOffsetX)),
      camHeight,
      this.playerPos.z - camBackDist
    );

    this.camera.position = Vector3.Lerp(this.camera.position, desiredCamPos, Math.min(1, dt * 11));

    const lookDist = 18;
    const targetLookAt = new Vector3(
      this.playerPos.x + Math.sin(this.aimYawOffset) * lookDist,
      1.35 + this.aimPitchOffset * 6.5,
      this.playerPos.z + Math.cos(this.aimYawOffset) * lookDist
    );
    this.camera.setTarget(targetLookAt);
  }

  private setupKeyboardListeners() {
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
  }

  private handleKeyDown = (e: KeyboardEvent) => {
    this.keyboardState[e.code] = true;
    if (e.code === 'Space' || e.code === 'KeyC') {
      this.toggleCover();
    } else if (e.code === 'KeyR') {
      this.triggerReload();
    } else if (e.code === 'KeyQ') {
      this.switchWeapon();
    } else if (e.code === 'KeyE') {
      this.toggleVipCommand();
    } else if (e.code === 'KeyF') {
      this.toggleFocusSlowMo();
    }
  };

  private handleKeyUp = (e: KeyboardEvent) => {
    this.keyboardState[e.code] = false;
  };

  private lerpAngle(a: number, b: number, t: number): number {
    let diff = b - a;
    while (diff < -Math.PI) diff += Math.PI * 2;
    while (diff > Math.PI) diff -= Math.PI * 2;
    return a + diff * t;
  }

  private disposeEnemy(enemy: ActiveEnemy) {
    if (enemy.laserBeam) enemy.laserBeam.dispose();
    if (enemy.laserDot) enemy.laserDot.dispose();
    enemy.root.dispose();
  }

  private emitHud(partial: Partial<HudState>) {
    this.hudState = {
      ...this.hudState,
      ...partial,
    };
    this.onHudUpdate({
      ...this.hudState,
      ammo: { ...this.hudState.ammo },
    });
  }

  public dispose() {
    this.isDisposed = true;
    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    this.scene.dispose();
    this.engine.dispose();
  }
}

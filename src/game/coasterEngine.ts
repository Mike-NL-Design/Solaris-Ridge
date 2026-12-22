import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { Sky } from 'three/addons/objects/Sky.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

import type {
  AudioMix,
  CameraMode,
  CoasterSimState,
  GameMode,
  GhostFrame,
  GhostRun,
  LiveTelemetry,
  RideResults,
  SeasonMode,
  ThrillRingDef,
  TimeOfDay,
  TrackDefinition,
  TrackSample,
  TrailConfig,
  WeatherMode,
} from './types';
import {
  createInitialSimState,
  sampleAtDistance,
  sampleTrack,
  stepCoasterPhysics,
} from './trackMath';
import {
  computeRideGrade,
  computeRingBonus,
  computeTickScore,
  getWeatherMultiplier,
} from './scoring';
import {
  computeGhostDeltaM,
  generatePaceGhostRun,
  getSavedGhostForTrack,
  GHOST_SAMPLE_INTERVAL,
  sampleGhostAtTime,
  saveBestGhostRun,
} from './ghost';
import {
  computeTrailSpawnParams,
  DEFAULT_TRAIL_CONFIG,
  getTrailStyleDef,
  sampleTrailRgb,
} from './trails';
import { computeSpeedFxParams, SpeedFxShader } from './speedFx';
import { LAKE_LEVEL, terrainHeightAt } from './terrain';
import { createProceduralTextures, type ProceduralTextures } from './textures';
import {
  buildAlpineScenery,
  buildCoasterTrain,
  buildFerrisWheel,
  buildGhostTrain,
  buildStationHouse,
  buildTrackMeshGroup,
  type AlpineSceneryBuild,
  type GhostTrainRig,
  type StationHouseBuild,
  type TrackMeshBuild,
  type TrainRig,
} from './models';
import { blendHexColor, getTerrainHex, SEASON_INFO } from './seasons';
import { CoasterAudio } from './audio';

export interface EngineCallbacks {
  onTelemetry: (t: LiveTelemetry) => void;
  onLapComplete: (results: RideResults) => void;
  onSelectNode: (nodeId: string | null) => void;
}

interface Particle {
  active: boolean;
  life: number;
  maxLife: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  r: number;
  g: number;
  b: number;
  gravity: number;
  drag: number;
}

const PARTICLE_POOL_SIZE = 380;
const SMOKE_POOL_SIZE = 240;
const RAIN_COUNT = 1300;
const SNOW_COUNT = 1350;
const SEASON_PARTICLE_MAX = 520;
const WEATHER_BOX_XZ = 96;
const WEATHER_BOX_Y = 54;

// Pre-allocated scratch math helpers (zero GC inside render loop)
const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();
const _xAxis = new THREE.Vector3();
const _yAxis = new THREE.Vector3();
const _zAxis = new THREE.Vector3();
const _mat4 = new THREE.Matrix4();
const _quat = new THREE.Quaternion();
const _camDesiredPos = new THREE.Vector3();
const _camDesiredLook = new THREE.Vector3();
const _camCurrentLook = new THREE.Vector3();
const _camUp = new THREE.Vector3(0, 1, 0);

function detectSoftwareGl(): boolean {
  try {
    const probe = document.createElement('canvas');
    const gl = probe.getContext('webgl2') || probe.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export class CoasterEngine {
  private container: HTMLElement;
  private callbacks: EngineCallbacks;
  private isSoftwareGl: boolean;

  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private controls: OrbitControls;
  private composer: EffectComposer | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private speedFxPass: ShaderPass | null = null;
  private smoothBlurFx = 0;
  private smoothChromaticFx = 0;
  private smoothVignetteFx = 0;
  private wasInverted = false;
  private sky: Sky;
  private sunLight: THREE.DirectionalLight;
  private hemiLight: THREE.HemisphereLight;
  private rimLight: THREE.DirectionalLight;
  private waterUniforms = { uTime: { value: 0 }, uWaveAmp: { value: 1.0 } };
  private waterMat: THREE.MeshPhysicalMaterial | null = null;
  private cloudsGroup: THREE.Group;
  private cloudMat: THREE.MeshBasicMaterial | null = null;
  private ferrisWheel: THREE.Group | null = null;
  private textures: ProceduralTextures;
  private audio = new CoasterAudio();

  // 3D Weather particle systems & lightning bolt
  private rainLines!: THREE.LineSegments;
  private rainOffsets!: Float32Array;
  private rainPositions!: Float32Array;
  private rainMat!: THREE.LineBasicMaterial;
  private snowPoints!: THREE.Points;
  private snowOffsets!: Float32Array;
  private snowSeeds!: Float32Array;
  private snowPositions!: Float32Array;
  private snowMat!: THREE.PointsMaterial;
  private seasonPoints!: THREE.Points;
  private seasonOffsets!: Float32Array;
  private seasonSeeds!: Float32Array;
  private seasonPositions!: Float32Array;
  private seasonColors!: Float32Array;
  private seasonMat!: THREE.PointsMaterial;
  private terrainGeo: THREE.PlaneGeometry | null = null;
  private stationBuild: StationHouseBuild | null = null;
  private sceneryBuild: AlpineSceneryBuild | null = null;
  private lightningLight!: THREE.DirectionalLight;
  private lightningBolt!: THREE.Line;
  private baseFogDensity = 0.00145;
  private baseFogColor = new THREE.Color(0xd4a97d);
  private baseSunIntensity = 2.45;
  private baseExposure = 1.02;

  // Dynamic track / train assets
  private track: TrackDefinition;
  private samples: TrackSample[] = [];
  private totalLength = 0;
  private ringDefs: ThrillRingDef[] = [];
  private trackBuild: TrackMeshBuild | null = null;
  private sceneryGroup: THREE.Group | null = null;
  private trainRig: TrainRig | null = null;
  private ghostRig: GhostTrainRig | null = null;
  private ghostEnabled = true;
  private activeGhost: GhostRun | null = null;
  private ghostFramesRecorded: GhostFrame[] = [];
  private nextGhostSampleT = GHOST_SAMPLE_INTERVAL;
  private lastGhostDeltaM: number | null = null;
  private ghostCurrentlyVisible = false;

  // Photo Mode camera state backup & parameters
  private photoFov = 54;
  private photoRollDeg = 0;
  private prePhotoState: {
    pos: THREE.Vector3;
    quat: THREE.Quaternion;
    up: THREE.Vector3;
    target: THREE.Vector3;
    fov: number;
    prevMode: GameMode;
  } | null = null;

  // Builder node handles
  private builderGroup = new THREE.Group();
  private nodeHandleMeshes: THREE.Mesh[] = [];
  private selectedNodeId: string | null = null;
  private raycaster = new THREE.Raycaster();
  private pointerNdc = new THREE.Vector2();

  // Pooled additive particles (Neon Sparks, Plasma Comet, Ring Bursts, Carve Sparks)
  private particles: Particle[] = [];
  private particleCursor = 0;
  private particlePositions: Float32Array;
  private particleColors: Float32Array;
  private particleGeo: THREE.BufferGeometry;
  private particleMat: THREE.PointsMaterial;
  private particlePoints: THREE.Points;

  // Dedicated normal-blended volumetric smoke/mist pool (Smoke Flares, Frost Mist)
  private smokeParticles: Particle[] = [];
  private smokeCursor = 0;
  private smokePositions: Float32Array;
  private smokeColors: Float32Array;
  private smokeGeo: THREE.BufferGeometry;
  private smokeMat: THREE.PointsMaterial;
  private smokePoints: THREE.Points;

  // Custom cart trail configuration & spawn accumulator
  private trailConfig: TrailConfig = { ...DEFAULT_TRAIL_CONFIG };
  private trailEmitAccum = 0;

  // Simulation & input state
  private mode: GameMode = 'title';
  private cameraMode: CameraMode = 'first_person';
  private timeOfDay: TimeOfDay = 'golden';
  private weather: WeatherMode = 'clear';
  private season: SeasonMode = 'summer';
  private windGust = 0;
  private lightningTimer = 5.5;
  private lightningFlash = 0;
  private lightningBoltLife = 0;
  private thunderPendingTimer = -1;
  private thunderDistance = 0.7;
  private peakWeatherMultiplier = 1.0;
  private weatherDominantTime = { clear: 0, rainstorm: 0, snowstorm: 0 };
  private sim: CoasterSimState = createInitialSimState();
  private score = 0;
  private combo = 1;
  private maxCombo = 1;
  private comboTimer = 0;
  private ringsCollected = 0;
  private activeCallout: string | null = null;
  private calloutTimer = 0;
  private cameraTrauma = 0;
  private hitstopTimer = 0;
  private lastTelemetryTime = 0;
  private tourTime = 2.85;
  private animTime = 0;
  private keys = new Set<string>();
  private pointerDownPos = { x: 0, y: 0 };

  // Loop & lifecycle
  private frameId = 0;
  private lastFrameTime = 0;
  private disposed = false;
  private resizeObserver: ResizeObserver | null = null;
  private cleanups: Array<() => void> = [];

  constructor(
    container: HTMLElement,
    initialTrack: TrackDefinition,
    callbacks: EngineCallbacks,
    initialSeason: SeasonMode = 'summer',
    initialTrail: TrailConfig = DEFAULT_TRAIL_CONFIG
  ) {
    this.container = container;
    this.track = initialTrack;
    this.callbacks = callbacks;
    this.season = initialSeason;
    this.trailConfig = { ...initialTrail };
    this.isSoftwareGl = detectSoftwareGl();

    // 1. Renderer
    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const w = Math.max(1, container.clientWidth || window.innerWidth);
    const h = Math.max(1, container.clientHeight || window.innerHeight);
    this.renderer.setSize(w, h);
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    container.appendChild(this.renderer.domElement);

    // 2. Scene & Studio RoomEnvironment
    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.FogExp2(0xddbfa0, 0.0024);

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.42;
    pmrem.dispose();

    // 3. Camera & OrbitControls
    this.camera = new THREE.PerspectiveCamera(62, w / h, 0.12, 950);
    this.camera.position.set(112, 54, 108);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = !this.isSoftwareGl;
    this.controls.dampingFactor = 0.07;
    this.controls.maxPolarAngle = Math.PI * 0.485;
    this.controls.minDistance = 14;
    this.controls.maxDistance = 320;
    this.controls.target.set(18, 18, -22);
    this.controls.enabled = false;

    // 4. Procedural Textures
    this.textures = createProceduralTextures(this.renderer.capabilities.getMaxAnisotropy());

    // 5. Sky Dome + Three-Point Outdoor Lighting Rig
    this.sky = new Sky();
    this.sky.scale.setScalar(900);
    this.scene.add(this.sky);

    this.hemiLight = new THREE.HemisphereLight(0x9bc4f2, 0x4b4238, 0.92);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xffdca8, 2.75);
    this.sunLight.position.set(115, 78, 86);
    this.sunLight.castShadow = !this.isSoftwareGl;
    if (!this.isSoftwareGl) {
      this.sunLight.shadow.mapSize.width = 2048;
      this.sunLight.shadow.mapSize.height = 2048;
      const d = 140;
      this.sunLight.shadow.camera.left = -d;
      this.sunLight.shadow.camera.right = d;
      this.sunLight.shadow.camera.top = d;
      this.sunLight.shadow.camera.bottom = -d;
      this.sunLight.shadow.camera.near = 10;
      this.sunLight.shadow.camera.far = 380;
      this.sunLight.shadow.bias = -0.00045;
      this.sunLight.shadow.normalBias = 0.03;
    }
    this.scene.add(this.sunLight);

    this.rimLight = new THREE.DirectionalLight(0x78a8e6, 0.72);
    this.rimLight.position.set(-120, 48, -95);
    this.scene.add(this.rimLight);

    // 6. Terrain, Animated Alpine Lake, Station, Ferris Wheel, Clouds
    this.buildTerrainAndLake();
    this.cloudsGroup = this.buildCloudWisps();
    this.scene.add(this.cloudsGroup);

    this.stationBuild = buildStationHouse(this.textures, !this.isSoftwareGl);
    this.scene.add(this.stationBuild.group);

    const ferris = buildFerrisWheel(76, 44, !this.isSoftwareGl);
    this.ferrisWheel = ferris.wheel;
    this.scene.add(ferris.group);

    this.scene.add(this.builderGroup);

    // 7. Pooled Additive Particle System (Neon Sparks, Plasma Comet, Bursts)
    for (let i = 0; i < PARTICLE_POOL_SIZE; i++) {
      this.particles.push({
        active: false,
        life: 0,
        maxLife: 1,
        x: 0,
        y: -999,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        r: 1,
        g: 1,
        b: 1,
        gravity: -4.2,
        drag: 0,
      });
    }
    this.particlePositions = new Float32Array(PARTICLE_POOL_SIZE * 3);
    this.particleColors = new Float32Array(PARTICLE_POOL_SIZE * 3);
    this.particleGeo = new THREE.BufferGeometry();
    this.particleGeo.setAttribute('position', new THREE.BufferAttribute(this.particlePositions, 3));
    this.particleGeo.setAttribute('color', new THREE.BufferAttribute(this.particleColors, 3));
    this.particleMat = new THREE.PointsMaterial({
      size: 0.9,
      map: this.textures.glowSprite,
      vertexColors: true,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.particlePoints = new THREE.Points(this.particleGeo, this.particleMat);
    this.particlePoints.frustumCulled = false;
    this.scene.add(this.particlePoints);

    // 7a. Dedicated Normal-Blended Volumetric Smoke/Mist Pool (visible in bright daylight)
    for (let i = 0; i < SMOKE_POOL_SIZE; i++) {
      this.smokeParticles.push({
        active: false,
        life: 0,
        maxLife: 1,
        x: 0,
        y: -999,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        r: 1,
        g: 1,
        b: 1,
        gravity: 2.8,
        drag: 2.4,
      });
    }
    this.smokePositions = new Float32Array(SMOKE_POOL_SIZE * 3);
    this.smokeColors = new Float32Array(SMOKE_POOL_SIZE * 3);
    this.smokeGeo = new THREE.BufferGeometry();
    this.smokeGeo.setAttribute('position', new THREE.BufferAttribute(this.smokePositions, 3));
    this.smokeGeo.setAttribute('color', new THREE.BufferAttribute(this.smokeColors, 3));
    this.smokeMat = new THREE.PointsMaterial({
      size: 4.2,
      map: this.textures.snowSprite,
      vertexColors: true,
      transparent: true,
      opacity: 0.72,
      blending: THREE.NormalBlending,
      depthWrite: false,
    });
    this.smokePoints = new THREE.Points(this.smokeGeo, this.smokeMat);
    this.smokePoints.frustumCulled = false;
    this.scene.add(this.smokePoints);
    this.syncTrailMaterial();

    // 7b. 3D Weather systems (falling rain streaks, drifting snow, lightning bolt)
    this.buildWeatherSystems();

    // 8. Load initial track + scenery + train + active season
    this.applySeasonVisuals();
    this.applyAtmosphere();
    this.loadTrack(initialTrack, true);

    // 9. Optional GPU Bloom Post-Processing (skipped on software WebGL)
    if (!this.isSoftwareGl) {
      this.composer = new EffectComposer(this.renderer);
      this.composer.addPass(new RenderPass(this.scene, this.camera));
      this.bloomPass = new UnrealBloomPass(new THREE.Vector2(w, h), 0.24, 0.42, 0.9);
      this.composer.addPass(this.bloomPass);
      this.speedFxPass = new ShaderPass(SpeedFxShader);
      this.composer.addPass(this.speedFxPass);
      this.composer.addPass(new OutputPass());
      this.renderer.compile(this.scene, this.camera);
    }

    // 10. Event listeners & resize observer
    this.bindEvents();

    // 11. Position camera and paint frame 0 immediately so the title screen is never blank
    const initSample = sampleAtDistance(
      this.samples,
      this.totalLength,
      this.track.closed,
      this.sim.distanceM
    );
    this.updateCamera(initSample, 0);
    if (this.composer && !this.isSoftwareGl) {
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }

    // 12. Start simulation loop
    this.lastFrameTime = performance.now();
    this.scheduleNextFrame();
  }

  private buildTerrainAndLake(): void {
    // High-resolution alpine terrain with vertex biome coloring
    const size = 680;
    const segs = 128;
    const geo = new THREE.PlaneGeometry(size, size, segs, segs);
    geo.rotateX(-Math.PI / 2);

    const pos = geo.attributes.position;
    const colors = new Float32Array(pos.count * 3);
    const col = new THREE.Color();

    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const y = terrainHeightAt(x, z);
      pos.setY(i, y);

      if (y < LAKE_LEVEL - 0.5) {
        col.setHex(0x16323a); // Lakebed deep teal silt
      } else if (y < LAKE_LEVEL + 0.95) {
        col.setHex(0x7c7158); // Shoreline pebble sand
      } else if (y < 14) {
        const n = 0.5 + 0.5 * Math.sin(x * 0.08 + z * 0.06);
        col.setHex(0x264821).lerp(new THREE.Color(0x3b6127), n); // Rich valley alpine meadow
      } else if (y < 32) {
        const t = (y - 14) / 18;
        col.setHex(0x2c4a26).lerp(new THREE.Color(0x474c48), t); // Forested slopes to slate rock
      } else if (y < 52) {
        const t = (y - 32) / 20;
        col.setHex(0x474c48).lerp(new THREE.Color(0x646b73), t); // Granite alpine cliff
      } else {
        const t = Math.min(1, (y - 52) / 18);
        col.setHex(0x737b85).lerp(new THREE.Color(0xe6edf5), t); // Snow-dusted summits
      }
      colors[i * 3] = col.r;
      colors[i * 3 + 1] = col.g;
      colors[i * 3 + 2] = col.b;
    }

    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    this.terrainGeo = geo;

    const terrainMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.94,
      metalness: 0.02,
      bumpMap: this.textures.terrainBump,
      bumpScale: 0.22,
      roughnessMap: this.textures.terrainRoughness,
    });
    const terrain = new THREE.Mesh(geo, terrainMat);
    terrain.receiveShadow = true;
    this.scene.add(terrain);

    // Animated Emerald Alpine Lake using MeshPhysicalMaterial + onBeforeCompile ripples
    const waterGeo = new THREE.PlaneGeometry(190, 150, 48, 48);
    waterGeo.rotateX(-Math.PI / 2);
    const waterMat = new THREE.MeshPhysicalMaterial({
      color: 0x094456,
      metalness: 0.06,
      roughness: 0.36,
      clearcoat: 0.16,
      clearcoatRoughness: 0.45,
      transparent: true,
      opacity: 0.9,
      reflectivity: 0.32,
      envMapIntensity: 0.42,
    });
    waterMat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = this.waterUniforms.uTime;
      shader.uniforms.uWaveAmp = this.waterUniforms.uWaveAmp;
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
           uniform float uTime;
           uniform float uWaveAmp;`
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
           float wave1 = sin(position.x * 0.22 + uTime * 1.35) * 0.14 * uWaveAmp;
           float wave2 = cos(position.z * 0.28 - uTime * 1.1) * 0.12 * uWaveAmp;
           transformed.y += wave1 + wave2;`
        );
    };
    this.waterMat = waterMat;
    const water = new THREE.Mesh(waterGeo, waterMat);
    water.position.set(44, LAKE_LEVEL, -28);
    water.receiveShadow = true;
    this.scene.add(water);
  }

  private buildCloudWisps(): THREE.Group {
    const group = new THREE.Group();
    const mat = new THREE.MeshBasicMaterial({
      color: 0xfff5eb,
      transparent: true,
      opacity: 0.22,
      depthWrite: false,
    });
    this.cloudMat = mat;
    const geo = new THREE.SphereGeometry(1, 10, 8);
    for (let i = 0; i < 16; i++) {
      const cluster = new THREE.Group();
      const ang = (i / 16) * Math.PI * 2;
      const dist = 165 + (i % 3) * 55;
      cluster.position.set(Math.cos(ang) * dist, 108 + (i % 4) * 14, Math.sin(ang) * dist);
      for (let p = 0; p < 3; p++) {
        const puff = new THREE.Mesh(geo, mat);
        puff.scale.set(22 + p * 8, 4.5 + (p % 2) * 2.5, 14 + p * 4);
        puff.position.set((p - 1) * 14, (p % 2) * 2, p * 3);
        cluster.add(puff);
      }
      group.add(cluster);
    }
    return group;
  }

  private buildWeatherSystems(): void {
    // Rain curtain (LineSegments wrapping smoothly around the active camera)
    this.rainOffsets = new Float32Array(RAIN_COUNT * 3);
    this.rainPositions = new Float32Array(RAIN_COUNT * 6);
    for (let i = 0; i < RAIN_COUNT; i++) {
      this.rainOffsets[i * 3] = (Math.random() - 0.5) * WEATHER_BOX_XZ;
      this.rainOffsets[i * 3 + 1] = Math.random() * WEATHER_BOX_Y;
      this.rainOffsets[i * 3 + 2] = (Math.random() - 0.5) * WEATHER_BOX_XZ;
    }
    const rainGeo = new THREE.BufferGeometry();
    rainGeo.setAttribute('position', new THREE.BufferAttribute(this.rainPositions, 3));
    this.rainMat = new THREE.LineBasicMaterial({
      color: 0xbcd9f5,
      transparent: true,
      opacity: 0.52,
      depthWrite: false,
    });
    this.rainLines = new THREE.LineSegments(rainGeo, this.rainMat);
    this.rainLines.frustumCulled = false;
    this.rainLines.visible = false;
    this.scene.add(this.rainLines);

    // Drifting snowstorm flakes (Points wrapping around the active camera)
    this.snowOffsets = new Float32Array(SNOW_COUNT * 3);
    this.snowSeeds = new Float32Array(SNOW_COUNT);
    this.snowPositions = new Float32Array(SNOW_COUNT * 3);
    for (let i = 0; i < SNOW_COUNT; i++) {
      this.snowOffsets[i * 3] = (Math.random() - 0.5) * WEATHER_BOX_XZ;
      this.snowOffsets[i * 3 + 1] = Math.random() * WEATHER_BOX_Y;
      this.snowOffsets[i * 3 + 2] = (Math.random() - 0.5) * WEATHER_BOX_XZ;
      this.snowSeeds[i] = Math.random() * Math.PI * 2;
    }
    const snowGeo = new THREE.BufferGeometry();
    snowGeo.setAttribute('position', new THREE.BufferAttribute(this.snowPositions, 3));
    this.snowMat = new THREE.PointsMaterial({
      color: 0xffffff,
      size: 0.72,
      map: this.textures.snowSprite,
      transparent: true,
      opacity: 0.94,
      depthWrite: false,
    });
    this.snowPoints = new THREE.Points(snowGeo, this.snowMat);
    this.snowPoints.frustumCulled = false;
    this.snowPoints.visible = false;
    this.scene.add(this.snowPoints);

    // Lightning flash directional fill + jagged mountain-ridge bolt geometry
    this.lightningLight = new THREE.DirectionalLight(0xc8e4ff, 0);
    this.lightningLight.position.set(20, 145, -140);
    this.scene.add(this.lightningLight);

    const boltSegs = 12;
    const boltPos = new Float32Array((boltSegs + 1) * 3);
    const boltGeo = new THREE.BufferGeometry();
    boltGeo.setAttribute('position', new THREE.BufferAttribute(boltPos, 3));
    const boltMat = new THREE.LineBasicMaterial({
      color: 0xe6f4ff,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.lightningBolt = new THREE.Line(boltGeo, boltMat);
    this.lightningBolt.frustumCulled = false;
    this.lightningBolt.visible = false;
    this.scene.add(this.lightningBolt);

    // Ambient seasonal particles (cherry blossoms, golden motes, autumn leaves, light snow flurries)
    this.seasonOffsets = new Float32Array(SEASON_PARTICLE_MAX * 3);
    this.seasonSeeds = new Float32Array(SEASON_PARTICLE_MAX);
    this.seasonPositions = new Float32Array(SEASON_PARTICLE_MAX * 3);
    this.seasonColors = new Float32Array(SEASON_PARTICLE_MAX * 3);
    for (let i = 0; i < SEASON_PARTICLE_MAX; i++) {
      this.seasonOffsets[i * 3] = (Math.random() - 0.5) * WEATHER_BOX_XZ;
      this.seasonOffsets[i * 3 + 1] = Math.random() * WEATHER_BOX_Y;
      this.seasonOffsets[i * 3 + 2] = (Math.random() - 0.5) * WEATHER_BOX_XZ;
      this.seasonSeeds[i] = Math.random() * Math.PI * 2;
    }
    const seasonGeo = new THREE.BufferGeometry();
    seasonGeo.setAttribute('position', new THREE.BufferAttribute(this.seasonPositions, 3));
    seasonGeo.setAttribute('color', new THREE.BufferAttribute(this.seasonColors, 3));
    this.seasonMat = new THREE.PointsMaterial({
      size: 0.54,
      map: this.textures.snowSprite,
      vertexColors: true,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
    });
    this.seasonPoints = new THREE.Points(seasonGeo, this.seasonMat);
    this.seasonPoints.frustumCulled = false;
    this.scene.add(this.seasonPoints);
  }

  private triggerLightningBolt(): void {
    // Pick a dramatic position across the northern/eastern alpine skyline
    const angle = Math.random() * Math.PI * 2;
    const dist = 125 + Math.random() * 75;
    const bx = Math.cos(angle) * dist + 10;
    const bz = Math.sin(angle) * dist - 18;
    const groundY = Math.max(LAKE_LEVEL, terrainHeightAt(bx, bz));
    const topY = groundY + 110 + Math.random() * 30;

    const attr = this.lightningBolt.geometry.attributes.position as THREE.BufferAttribute;
    const count = attr.count;
    let cx = bx;
    let cz = bz;
    for (let i = 0; i < count; i++) {
      const t = i / (count - 1);
      const y = topY * (1 - t) + groundY * t;
      if (i > 0 && i < count - 1) {
        cx += (Math.random() - 0.5) * 14;
        cz += (Math.random() - 0.5) * 14;
      }
      attr.setXYZ(i, cx, y, cz);
    }
    attr.needsUpdate = true;
    this.lightningBolt.visible = true;
    this.lightningBoltLife = 0.28;
    this.lightningFlash = 1.0;

    // Speed-of-sound delayed thunder roll
    const dFactor = Math.max(0.35, Math.min(1, 1 - (dist - 120) / 140));
    this.thunderDistance = dFactor;
    this.thunderPendingTimer = 0.14 + (1 - dFactor) * 0.45;
  }

  private updateWeatherVisuals(dt: number): void {
    // Smooth natural wind gust oscillation
    if (this.weather === 'clear') {
      this.windGust = THREE.MathUtils.damp(this.windGust, 0, 2.5, dt);
    } else if (this.weather === 'rainstorm') {
      const target = Math.sin(this.animTime * 0.72) * 0.55 + Math.sin(this.animTime * 1.93) * 0.35;
      this.windGust = THREE.MathUtils.damp(this.windGust, target, 1.8, dt);
    } else {
      const target = Math.sin(this.animTime * 0.52) * 0.72 + Math.cos(this.animTime * 1.37) * 0.28;
      this.windGust = THREE.MathUtils.damp(this.windGust, target, 1.5, dt);
    }

    const camX = this.camera.position.x;
    const camY = this.camera.position.y;
    const camZ = this.camera.position.z;
    const halfXZ = WEATHER_BOX_XZ * 0.5;
    const halfY = WEATHER_BOX_Y * 0.5;

    // Rainstorm falling streaks
    this.rainLines.visible = this.weather === 'rainstorm';
    if (this.weather === 'rainstorm') {
      const fallSpeed = 52;
      const windX = 9 + this.windGust * 14;
      const windZ = this.windGust * 5;
      const streakLenY = 2.6;
      const streakLenX = windX * 0.045;
      const streakLenZ = windZ * 0.045;

      for (let i = 0; i < RAIN_COUNT; i++) {
        let ox = this.rainOffsets[i * 3] + windX * dt;
        let oy = this.rainOffsets[i * 3 + 1] - fallSpeed * dt;
        let oz = this.rainOffsets[i * 3 + 2] + windZ * dt;

        // Wrap smoothly relative to camera so rain is dense everywhere on the track
        let rx = ox - camX;
        let ry = oy - camY;
        let rz = oz - camZ;
        if (rx < -halfXZ) ox += WEATHER_BOX_XZ * Math.ceil((-halfXZ - rx) / WEATHER_BOX_XZ);
        else if (rx > halfXZ) ox -= WEATHER_BOX_XZ * Math.ceil((rx - halfXZ) / WEATHER_BOX_XZ);
        if (ry < -halfY) oy += WEATHER_BOX_Y * Math.ceil((-halfY - ry) / WEATHER_BOX_Y);
        else if (ry > halfY) oy -= WEATHER_BOX_Y * Math.ceil((ry - halfY) / WEATHER_BOX_Y);
        if (rz < -halfXZ) oz += WEATHER_BOX_XZ * Math.ceil((-halfXZ - rz) / WEATHER_BOX_XZ);
        else if (rz > halfXZ) oz -= WEATHER_BOX_XZ * Math.ceil((rz - halfXZ) / WEATHER_BOX_XZ);

        this.rainOffsets[i * 3] = ox;
        this.rainOffsets[i * 3 + 1] = oy;
        this.rainOffsets[i * 3 + 2] = oz;

        const base = i * 6;
        this.rainPositions[base] = ox;
        this.rainPositions[base + 1] = oy;
        this.rainPositions[base + 2] = oz;
        this.rainPositions[base + 3] = ox - streakLenX;
        this.rainPositions[base + 4] = oy + streakLenY;
        this.rainPositions[base + 5] = oz - streakLenZ;
      }
      this.rainLines.geometry.attributes.position.needsUpdate = true;

      // Periodic storm lightning flashes
      this.lightningTimer -= dt;
      if (this.lightningTimer <= 0) {
        this.lightningTimer = 5.5 + Math.random() * 6.0;
        this.triggerLightningBolt();
      }
    }

    // Alpine snowstorm drifting flakes
    this.snowPoints.visible = this.weather === 'snowstorm';
    if (this.weather === 'snowstorm') {
      const fallSpeed = 6.8;
      const windX = 5.5 + this.windGust * 10.5;
      const windZ = this.windGust * 4.5;

      for (let i = 0; i < SNOW_COUNT; i++) {
        const seed = this.snowSeeds[i];
        const flutter = Math.sin(this.animTime * 2.1 + seed) * 2.2;
        let ox = this.snowOffsets[i * 3] + (windX + flutter) * dt;
        let oy = this.snowOffsets[i * 3 + 1] - (fallSpeed + (seed % 2.4)) * dt;
        let oz = this.snowOffsets[i * 3 + 2] + (windZ + Math.cos(this.animTime * 1.7 + seed) * 1.8) * dt;

        const rx = ox - camX;
        const ry = oy - camY;
        const rz = oz - camZ;
        if (rx < -halfXZ) ox += WEATHER_BOX_XZ * Math.ceil((-halfXZ - rx) / WEATHER_BOX_XZ);
        else if (rx > halfXZ) ox -= WEATHER_BOX_XZ * Math.ceil((rx - halfXZ) / WEATHER_BOX_XZ);
        if (ry < -halfY) oy += WEATHER_BOX_Y * Math.ceil((-halfY - ry) / WEATHER_BOX_Y);
        else if (ry > halfY) oy -= WEATHER_BOX_Y * Math.ceil((ry - halfY) / WEATHER_BOX_Y);
        if (rz < -halfXZ) oz += WEATHER_BOX_XZ * Math.ceil((-halfXZ - rz) / WEATHER_BOX_XZ);
        else if (rz > halfXZ) oz -= WEATHER_BOX_XZ * Math.ceil((rz - halfXZ) / WEATHER_BOX_XZ);

        this.snowOffsets[i * 3] = ox;
        this.snowOffsets[i * 3 + 1] = oy;
        this.snowOffsets[i * 3 + 2] = oz;

        const b = i * 3;
        this.snowPositions[b] = ox;
        this.snowPositions[b + 1] = oy;
        this.snowPositions[b + 2] = oz;
      }
      this.snowPoints.geometry.attributes.position.needsUpdate = true;
    }

    // Decay lightning bolt & flash illumination
    if (this.lightningBoltLife > 0) {
      this.lightningBoltLife = Math.max(0, this.lightningBoltLife - dt);
      if (this.lightningBoltLife <= 0) {
        this.lightningBolt.visible = false;
      }
    }
    if (this.lightningFlash > 0) {
      this.lightningFlash = Math.max(0, this.lightningFlash - dt * 2.8);
      const pulse = this.lightningFlash > 0.6 ? 1.0 : this.lightningFlash * 1.25;
      this.lightningLight.intensity = pulse * 3.8;
      if (this.scene.fog instanceof THREE.FogExp2) {
        this.scene.fog.color
          .copy(this.baseFogColor)
          .lerp(new THREE.Color(0xdbeeff), pulse * 0.65);
      }
      this.renderer.toneMappingExposure = this.baseExposure + pulse * 0.34;
    } else if (this.lightningLight.intensity > 0) {
      this.lightningLight.intensity = 0;
      if (this.scene.fog instanceof THREE.FogExp2) {
        this.scene.fog.color.copy(this.baseFogColor);
      }
      this.renderer.toneMappingExposure = this.baseExposure;
    }

    // Delayed rolling thunder synced to lightning flash
    if (this.thunderPendingTimer >= 0) {
      this.thunderPendingTimer -= dt;
      if (this.thunderPendingTimer < 0) {
        this.audio.playThunder(this.thunderDistance);
      }
    }

    // Ambient seasonal particles (active when weather is clear)
    const sInfo = SEASON_INFO[this.season];
    const showSeasonParticles = this.weather === 'clear' && sInfo.ambientParticleCount > 0;
    this.seasonPoints.visible = showSeasonParticles;
    if (showSeasonParticles) {
      const activeCount = Math.min(SEASON_PARTICLE_MAX, sInfo.ambientParticleCount);
      for (let i = 0; i < SEASON_PARTICLE_MAX; i++) {
        if (i >= activeCount) {
          this.seasonPositions[i * 3 + 1] = -9999;
          continue;
        }
        const seed = this.seasonSeeds[i];
        let ox = this.seasonOffsets[i * 3];
        let oy = this.seasonOffsets[i * 3 + 1];
        let oz = this.seasonOffsets[i * 3 + 2];

        oy -= (sInfo.ambientFallSpeed + (seed % 1.4)) * dt;
        ox += Math.sin(this.animTime * 0.9 + seed) * sInfo.ambientDriftSpeed * 0.35 * dt;
        oz += Math.cos(this.animTime * 0.72 + seed * 1.3) * sInfo.ambientDriftSpeed * 0.25 * dt;

        if (oy < -halfY) oy += WEATHER_BOX_Y;
        if (oy > halfY) oy -= WEATHER_BOX_Y;
        if (ox < -halfXZ) ox += WEATHER_BOX_XZ;
        if (ox > halfXZ) ox -= WEATHER_BOX_XZ;
        if (oz < -halfXZ) oz += WEATHER_BOX_XZ;
        if (oz > halfXZ) oz -= WEATHER_BOX_XZ;

        this.seasonOffsets[i * 3] = ox;
        this.seasonOffsets[i * 3 + 1] = oy;
        this.seasonOffsets[i * 3 + 2] = oz;

        this.seasonPositions[i * 3] = camX + ox;
        this.seasonPositions[i * 3 + 1] = camY + oy;
        this.seasonPositions[i * 3 + 2] = camZ + oz;
      }
      this.seasonPoints.geometry.attributes.position.needsUpdate = true;
    }

    // Update weather audio layers
    this.audio.updateWeather(this.weather, this.windGust, dt);
  }

  public setTimeOfDay(tod: TimeOfDay): void {
    this.timeOfDay = tod;
    this.applyAtmosphere();
  }

  public setSeason(season: SeasonMode): void {
    this.season = season;
    this.applySeasonVisuals();
    this.applyAtmosphere();
  }

  private applySeasonVisuals(): void {
    const sInfo = SEASON_INFO[this.season];

    // Recolor alpine terrain vertices instantaneously with zero geometry rebuild
    if (this.terrainGeo) {
      const pos = this.terrainGeo.attributes.position as THREE.BufferAttribute;
      const colAttr = this.terrainGeo.attributes.color as THREE.BufferAttribute;
      const arr = colAttr.array as Float32Array;
      const c = new THREE.Color();
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i);
        const y = pos.getY(i);
        const z = pos.getZ(i);
        c.setHex(getTerrainHex(x, y, z, this.season));
        arr[i * 3] = c.r;
        arr[i * 3 + 1] = c.g;
        arr[i * 3 + 2] = c.b;
      }
      colAttr.needsUpdate = true;
    }

    // Recolor instanced trees & alpine boulders
    this.sceneryBuild?.applySeason(this.season);

    // Update station house roof tint & winter snow blanket
    if (this.stationBuild) {
      this.stationBuild.roofMat.color.setHex(sInfo.roofHex);
      this.stationBuild.snowCap.visible = sInfo.snowCapVisible;
    }

    // Configure seasonal ambient particles (petals, motes, autumn leaves, snow flurries)
    if (this.seasonMat && this.seasonPoints) {
      this.seasonMat.size = sInfo.ambientParticleSize;
      this.seasonMat.opacity = sInfo.ambientParticleOpacity;
      const palette = sInfo.ambientParticleColors.map((hex) => new THREE.Color(hex));
      const colAttr = this.seasonPoints.geometry.attributes.color as THREE.BufferAttribute;
      const arr = colAttr.array as Float32Array;
      for (let i = 0; i < SEASON_PARTICLE_MAX; i++) {
        const c = palette[i % palette.length];
        arr[i * 3] = c.r;
        arr[i * 3 + 1] = c.g;
        arr[i * 3 + 2] = c.b;
      }
      colAttr.needsUpdate = true;
    }
  }

  public setWeather(weather: WeatherMode): void {
    this.weather = weather;
    const mult = getWeatherMultiplier(weather);
    if (mult > this.peakWeatherMultiplier) {
      this.peakWeatherMultiplier = mult;
    }
    if (weather === 'rainstorm') {
      this.lightningTimer = 2.2;
      this.audio.unlock();
    } else {
      this.lightningBolt.visible = false;
      this.lightningFlash = 0;
      this.lightningLight.intensity = 0;
      this.thunderPendingTimer = -1;
      if (weather === 'snowstorm') this.audio.unlock();
    }
    this.applyAtmosphere();
    this.emitTelemetryNow();
  }

  public setAudioMix(mix: AudioMix): void {
    this.audio.setMix(mix);
  }

  public unlockAudio(): void {
    this.audio.unlock();
  }

  private applyAtmosphere(): void {
    const tod = this.timeOfDay;
    const weather = this.weather;
    const skyUniforms = this.sky.material.uniforms;
    const sun = new THREE.Vector3();

    let sunColor = 0xffcb8c;
    let sunIntensity = 2.45;
    let hemiSky = 0x8cb1e0;
    let hemiGround = 0x3a3228;
    let hemiIntensity = 0.58;
    let fogHex = 0xd4a97d;
    let fogDensity = 0.00145;
    let exposure = 1.02;
    let bloom = 0.22;
    let rayleigh = 2.6;
    let mie = 0.018;
    let mieG = 0.84;
    let cloudHex = 0xfff5eb;
    let cloudOpacity = 0.22;
    let lakeHex = 0x094456;
    let waveAmp = 1.0;

    if (tod === 'golden') {
      sun.setFromSphericalCoords(1, THREE.MathUtils.degToRad(77), THREE.MathUtils.degToRad(132));
    } else if (tod === 'noon') {
      rayleigh = 1.4;
      mie = 0.005;
      mieG = 0.78;
      sun.setFromSphericalCoords(1, THREE.MathUtils.degToRad(40), THREE.MathUtils.degToRad(115));
      sunColor = 0xfff6e8;
      sunIntensity = 2.4;
      hemiSky = 0x9bd2ff;
      hemiGround = 0x3a4a33;
      hemiIntensity = 0.68;
      fogHex = 0xaecce6;
      fogDensity = 0.0013;
      exposure = 0.98;
      bloom = 0.14;
    } else {
      rayleigh = 3.8;
      mie = 0.025;
      mieG = 0.88;
      sun.setFromSphericalCoords(1, THREE.MathUtils.degToRad(87), THREE.MathUtils.degToRad(148));
      sunColor = 0xfb923c;
      sunIntensity = 1.35;
      hemiSky = 0x3b4d7a;
      hemiGround = 0x161b26;
      hemiIntensity = 0.55;
      fogHex = 0x232d45;
      fogDensity = 0.0022;
      exposure = 1.15;
      bloom = 0.42;
      cloudHex = 0x6c7794;
    }

    // Blend moody overcast atmosphere for harsh weather conditions
    if (weather === 'rainstorm') {
      sunColor = tod === 'twilight' ? 0x64748b : 0x9cb3c9;
      sunIntensity *= 0.42;
      hemiSky = tod === 'twilight' ? 0x1f2b42 : 0x52657c;
      hemiGround = 0x1b232c;
      hemiIntensity = tod === 'twilight' ? 0.58 : 0.72;
      fogHex = tod === 'twilight' ? 0x151e2f : 0x3b4c5e;
      fogDensity = tod === 'twilight' ? 0.0046 : 0.0038;
      exposure = tod === 'twilight' ? 1.08 : 0.94;
      bloom = 0.34;
      rayleigh = 0.65;
      mie = 0.045;
      mieG = 0.62;
      cloudHex = tod === 'twilight' ? 0x313d52 : 0x5c6b7c;
      cloudOpacity = 0.24;
      lakeHex = 0x0b2533;
      waveAmp = 2.4;
    } else if (weather === 'snowstorm') {
      sunColor = tod === 'twilight' ? 0x8eaad1 : 0xdce8f7;
      sunIntensity *= 0.58;
      hemiSky = tod === 'twilight' ? 0x3a4d6d : 0xb8cde3;
      hemiGround = 0x4d5a6b;
      hemiIntensity = tod === 'twilight' ? 0.7 : 0.92;
      fogHex = tod === 'twilight' ? 0x2d3c56 : 0xc0cedc;
      fogDensity = tod === 'twilight' ? 0.0052 : 0.0048;
      exposure = tod === 'twilight' ? 1.12 : 1.0;
      bloom = 0.28;
      rayleigh = 0.9;
      mie = 0.055;
      mieG = 0.58;
      cloudHex = tod === 'twilight' ? 0x627791 : 0xe4edf7;
      cloudOpacity = 0.26;
      lakeHex = 0x1d3f52;
      waveAmp = 0.7;
    }

    // Delicate seasonal atmosphere tint on clear or lightly stormy skies
    const sInfo = SEASON_INFO[this.season];
    if (weather === 'clear') {
      sunColor = blendHexColor(sunColor, sInfo.sunWarmthHex, sInfo.sunTintStrength);
      hemiSky = blendHexColor(hemiSky, sInfo.hemiSkyHex, sInfo.hemiTintStrength);
      hemiGround = blendHexColor(hemiGround, sInfo.hemiGroundHex, sInfo.hemiTintStrength);
      fogHex = blendHexColor(fogHex, sInfo.fogTintHex, sInfo.fogTintStrength);
      lakeHex = sInfo.lakeHex;
      waveAmp = sInfo.lakeWaveScale;
    } else if (this.season === 'winter') {
      lakeHex = blendHexColor(sInfo.lakeHex, lakeHex, 0.25);
      waveAmp = 0.08;
    }

    skyUniforms['rayleigh'].value = rayleigh;
    skyUniforms['mieCoefficient'].value = mie;
    skyUniforms['mieDirectionalG'].value = mieG;
    skyUniforms['sunPosition'].value.copy(sun);
    this.sunLight.position.copy(sun).multiplyScalar(170);
    this.sunLight.color.setHex(sunColor);
    this.sunLight.intensity = sunIntensity;
    this.hemiLight.color.setHex(hemiSky);
    this.hemiLight.groundColor.setHex(hemiGround);
    this.hemiLight.intensity = hemiIntensity;

    this.baseFogColor.setHex(fogHex);
    this.baseFogDensity = fogDensity;
    this.baseSunIntensity = sunIntensity;
    this.baseExposure = exposure;

    this.scene.fog = new THREE.FogExp2(fogHex, fogDensity);
    this.renderer.toneMappingExposure = exposure;
    if (this.bloomPass) this.bloomPass.strength = bloom;
    if (this.cloudMat) {
      this.cloudMat.color.setHex(cloudHex);
      this.cloudMat.opacity = cloudOpacity;
    }
    if (this.waterMat) {
      this.waterMat.color.setHex(lakeHex);
      this.waterMat.opacity = sInfo.lakeOpacity;
      this.waterMat.roughness = sInfo.lakeRoughness;
      this.waterMat.metalness = sInfo.lakeMetalness;
      this.waterMat.clearcoat = this.season === 'winter' ? 0.06 : 0.16;
      this.waterMat.clearcoatRoughness = this.season === 'winter' ? 0.65 : 0.45;
      this.waterMat.envMapIntensity = this.season === 'winter' ? 0.28 : 0.42;
    }
    this.waterUniforms.uWaveAmp.value = waveAmp;
    void this.baseFogDensity;
    void this.baseSunIntensity;
  }

  public loadTrack(track: TrackDefinition, rebuildScenery = false): void {
    this.track = track;
    const sampled = sampleTrack(track, 14);
    this.samples = sampled.samples;
    this.totalLength = sampled.totalLength;
    this.ringDefs = sampled.rings;

    if (this.trackBuild) {
      this.scene.remove(this.trackBuild.group);
      this.trackBuild.dispose();
      this.trackBuild = null;
    }
    this.trackBuild = buildTrackMeshGroup(
      track,
      this.samples,
      this.ringDefs,
      this.textures,
      !this.isSoftwareGl
    );
    this.scene.add(this.trackBuild.group);

    if (rebuildScenery || !this.sceneryGroup) {
      if (this.sceneryGroup) {
        this.scene.remove(this.sceneryGroup);
      }
      this.sceneryBuild = buildAlpineScenery(this.samples, !this.isSoftwareGl, this.season);
      this.sceneryGroup = this.sceneryBuild.group;
      this.scene.add(this.sceneryGroup);
    }

    if (this.trainRig) {
      this.trainRig.cars.forEach((c) => this.scene.remove(c));
      this.trainRig.dispose();
      this.trainRig = null;
    }
    this.trainRig = buildCoasterTrain(this.textures, track.accentColor);
    this.trainRig.cars.forEach((c) => this.scene.add(c));

    if (this.ghostRig) {
      this.ghostRig.cars.forEach((c) => this.scene.remove(c));
      this.ghostRig.dispose();
      this.ghostRig = null;
    }
    this.ghostRig = buildGhostTrain(0x38bdf8);
    this.ghostRig.cars.forEach((c) => this.scene.add(c));
    this.refreshActiveGhost();

    this.rebuildBuilderHandles();
    this.resetRideState();
    this.positionTrainAt(this.sim.distanceM);
  }

  private refreshActiveGhost(): void {
    if (this.samples.length < 2 || this.totalLength <= 0) {
      this.activeGhost = null;
      return;
    }
    const savedPb = getSavedGhostForTrack(this.track.id);
    if (savedPb) {
      this.activeGhost = savedPb;
      this.ghostRig?.setColor(0xfbbf24); // Gold holographic Personal Best ghost
    } else {
      this.activeGhost = generatePaceGhostRun(
        this.track.id,
        this.samples,
        this.totalLength,
        this.track.closed,
        'clear'
      );
      this.ghostRig?.setColor(0x38bdf8); // Cyan holographic physics Pace ghost
    }
  }

  public setGhostEnabled(enabled: boolean): void {
    this.ghostEnabled = enabled;
    if (!enabled) {
      this.ghostRig?.setVisible(false);
      this.ghostCurrentlyVisible = false;
      this.lastGhostDeltaM = null;
    }
    this.emitTelemetryNow();
  }

  public toggleGhost(): boolean {
    this.setGhostEnabled(!this.ghostEnabled);
    return this.ghostEnabled;
  }

  public setTrailConfig(config: TrailConfig): void {
    this.trailConfig = { ...config };
    this.syncTrailMaterial();
  }

  private syncTrailMaterial(): void {
    if (this.trailConfig.style === 'comet_plasma') {
      this.particleMat.size = 1.25;
      this.particleMat.opacity = 0.98;
    } else {
      this.particleMat.size = 0.9;
      this.particleMat.opacity = 0.95;
    }

    if (this.trailConfig.style === 'frost_mist') {
      this.smokeMat.size = 3.1;
      this.smokeMat.opacity = 0.65;
    } else {
      this.smokeMat.size = 5.6;
      this.smokeMat.opacity = 0.82;
    }
  }

  public setPhotoParams(fov: number, rollDeg: number): void {
    this.photoFov = Math.max(24, Math.min(92, fov));
    this.photoRollDeg = Math.max(-25, Math.min(25, rollDeg));
    if (this.mode === 'photo') {
      this.camera.fov = this.photoFov;
      this.camera.updateProjectionMatrix();
    }
  }

  public capturePhotoDataUrl(filterCss = 'none'): string {
    // Render one fresh frame directly to WebGL buffer before compositing with active color grade
    if (this.composer && !this.isSoftwareGl) {
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }
    const srcCanvas = this.renderer.domElement;
    const out = document.createElement('canvas');
    out.width = srcCanvas.width;
    out.height = srcCanvas.height;
    const ctx = out.getContext('2d');
    if (ctx) {
      ctx.filter = filterCss && filterCss !== 'none' ? filterCss : 'none';
      ctx.drawImage(srcCanvas, 0, 0, out.width, out.height);
    }
    return out.toDataURL('image/png');
  }

  private rebuildBuilderHandles(): void {
    while (this.builderGroup.children.length > 0) {
      const ch = this.builderGroup.children[0];
      this.builderGroup.remove(ch);
    }
    this.nodeHandleMeshes = [];

    const sphereGeo = new THREE.SphereGeometry(1.15, 14, 12);
    const stemGeo = new THREE.CylinderGeometry(0.12, 0.12, 1, 6);

    for (const n of this.track.nodes) {
      const isSelected = n.id === this.selectedNodeId;
      let color = 0xe2e8f0;
      if (isSelected) color = 0xf59e0b;
      else if (n.segmentType === 'station') color = 0x10b981;
      else if (n.segmentType === 'lift') color = 0xf97316;
      else if (n.segmentType === 'boost') color = 0x06b6d4;
      else if (n.segmentType === 'brake') color = 0xef4444;

      const mat = new THREE.MeshStandardMaterial({
        color,
        emissive: color,
        emissiveIntensity: isSelected ? 0.9 : 0.35,
        roughness: 0.25,
        metalness: 0.4,
      });
      const mesh = new THREE.Mesh(sphereGeo, mat);
      mesh.position.set(n.x, n.y + 1.2, n.z);
      mesh.scale.setScalar(isSelected ? 1.38 : 1.0);
      mesh.userData.nodeId = n.id;
      this.builderGroup.add(mesh);
      this.nodeHandleMeshes.push(mesh);

      const groundY = Math.max(LAKE_LEVEL, terrainHeightAt(n.x, n.z));
      const stemH = Math.max(0.2, n.y - groundY);
      const stem = new THREE.Mesh(
        stemGeo,
        new THREE.MeshBasicMaterial({
          color: isSelected ? 0xf59e0b : 0x94a3b8,
          transparent: true,
          opacity: isSelected ? 0.65 : 0.25,
        })
      );
      stem.position.set(n.x, groundY + stemH * 0.5, n.z);
      stem.scale.set(1, stemH, 1);
      this.builderGroup.add(stem);
    }

    this.builderGroup.visible = this.mode === 'builder';
  }

  public setSelectedNode(nodeId: string | null): void {
    this.selectedNodeId = nodeId;
    this.rebuildBuilderHandles();
  }

  public setMode(mode: GameMode): void {
    const prev = this.mode;
    this.mode = mode;
    this.builderGroup.visible = mode === 'builder';
    this.keys.clear();

    if (mode === 'photo') {
      this.audio.silenceLoops();
      // Back up exact active ride camera so exiting Photo Mode returns seamlessly
      this.prePhotoState = {
        pos: this.camera.position.clone(),
        quat: this.camera.quaternion.clone(),
        up: this.camera.up.clone(),
        target: this.controls.target.clone(),
        fov: this.camera.fov,
        prevMode: prev === 'paused' ? 'playing' : prev,
      };
      this.photoFov = Math.round(Math.max(24, Math.min(92, this.camera.fov)));
      this.photoRollDeg = 0;

      // Center free OrbitControls right on the lead coaster wagon so player can orbit hero angles
      const leadCar = this.trainRig?.cars[0];
      if (leadCar) {
        const cur = sampleAtDistance(
          this.samples,
          this.totalLength,
          this.track.closed,
          this.sim.distanceM
        );
        this.controls.target.set(leadCar.position.x, leadCar.position.y + 1.0, leadCar.position.z);
        if (this.cameraMode === 'first_person') {
          if (cur.segmentType === 'station') {
            // Frame from low front-right inside the open launch corridor clear of the station roof
            this.camera.position.set(
              cur.pos.x + cur.tangent.x * 13.5 - cur.binormal.x * 3.6 + cur.normal.x * 1.9,
              Math.max(LAKE_LEVEL + 2.2, cur.pos.y + 1.9),
              cur.pos.z + cur.tangent.z * 13.5 - cur.binormal.z * 3.6 + cur.normal.z * 1.9
            );
          } else {
            // Dramatic front-3/4 exterior track shot
            this.camera.position.set(
              cur.pos.x + cur.tangent.x * 10 - cur.binormal.x * 8.5 + cur.normal.x * 3.2,
              Math.max(
                LAKE_LEVEL + 2.6,
                cur.pos.y + cur.tangent.y * 10 - cur.binormal.y * 8.5 + cur.normal.y * 3.2 + 1.0
              ),
              cur.pos.z + cur.tangent.z * 10 - cur.binormal.z * 8.5 + cur.normal.z * 3.2
            );
          }
        }
      }
      this.camera.up.copy(_camUp);
      this.camera.fov = this.photoFov;
      this.camera.updateProjectionMatrix();
      this.controls.enabled = true;
      this.syncCockpitVisibility();
      this.controls.update();
      return;
    }

    if (prev === 'photo' && this.prePhotoState) {
      this.camera.position.copy(this.prePhotoState.pos);
      this.camera.quaternion.copy(this.prePhotoState.quat);
      this.camera.up.copy(this.prePhotoState.up);
      this.controls.target.copy(this.prePhotoState.target);
      this.camera.fov = this.prePhotoState.fov;
      this.camera.updateProjectionMatrix();
      this.prePhotoState = null;
    }

    if (mode === 'playing') {
      this.audio.unlock();
      if (prev === 'title' || prev === 'builder' || prev === 'gameover' || prev === 'scores') {
        this.resetRideState();
      }
      this.controls.enabled = this.cameraMode === 'overview';
      this.syncCockpitVisibility();
      if (prev !== 'photo') {
        this.snapCameraToTrain();
      }
    } else if (mode === 'builder') {
      this.audio.silenceLoops();
      this.ghostRig?.setVisible(false);
      this.controls.enabled = true;
      this.controls.target.set(12, 16, -24);
      this.camera.position.set(-85, 76, 88);
      this.camera.fov = 56;
      this.camera.updateProjectionMatrix();
      this.syncCockpitVisibility();
      this.rebuildBuilderHandles();
    } else if (mode === 'paused' || mode === 'gameover' || mode === 'scores') {
      this.audio.silenceLoops();
      this.controls.enabled = false;
      this.syncCockpitVisibility();
    } else if (mode === 'title') {
      this.audio.silenceLoops();
      this.ghostRig?.setVisible(false);
      this.controls.enabled = false;
      this.syncCockpitVisibility();
      this.resetRideState();
    }
  }

  private syncCockpitVisibility(): void {
    if (!this.trainRig) return;
    // In Photo Mode, always show the full exterior train & passengers so photos look cinematic
    const inWagon =
      this.cameraMode === 'first_person' && (this.mode === 'playing' || this.mode === 'paused');
    this.trainRig.cockpitGroup.visible = inWagon;
    for (const obj of this.trainRig.frontPassengerMeshes) {
      obj.visible = !inWagon;
    }
  }

  public setCameraMode(cam: CameraMode): void {
    this.cameraMode = cam;
    if (this.mode === 'playing') {
      this.controls.enabled = cam === 'overview';
      if (cam === 'overview') {
        this.camera.position.set(-68, 72, 92);
        this.controls.target.set(18, 16, -24);
      }
    }
    this.syncCockpitVisibility();
    this.emitTelemetryNow();
  }

  public cycleCamera(): CameraMode {
    const order: CameraMode[] = ['chase', 'first_person', 'cinematic', 'overview'];
    const next = order[(order.indexOf(this.cameraMode) + 1) % order.length];
    this.setCameraMode(next);
    return next;
  }

  public toggleMute(): boolean {
    this.audio.unlock();
    return this.audio.toggleMute();
  }

  public playBuilderSound(high = true): void {
    this.audio.unlock();
    this.audio.playBuilderSnap(high);
  }

  public restartRide(): void {
    this.audio.unlock();
    this.resetRideState();
    this.setMode('playing');
  }

  public resetRideState(): void {
    this.sim = createInitialSimState();
    this.score = 0;
    this.combo = 1;
    this.maxCombo = 1;
    this.comboTimer = 0;
    this.ringsCollected = 0;
    this.activeCallout = null;
    this.calloutTimer = 0;
    this.cameraTrauma = 0;
    this.hitstopTimer = 0;
    this.peakWeatherMultiplier = getWeatherMultiplier(this.weather);
    this.weatherDominantTime = { clear: 0, rainstorm: 0, snowstorm: 0 };
    this.ghostFramesRecorded = [{ t: 0, d: 0, v: this.sim.velocityMs }];
    this.nextGhostSampleT = GHOST_SAMPLE_INTERVAL;
    this.lastGhostDeltaM = null;
    this.ghostCurrentlyVisible = false;
    this.ghostRig?.setVisible(false);
    this.trailEmitAccum = 0;
    for (let i = 0; i < PARTICLE_POOL_SIZE; i++) {
      this.particles[i].active = false;
      this.particlePositions[i * 3 + 1] = -9999;
    }
    for (let i = 0; i < SMOKE_POOL_SIZE; i++) {
      this.smokeParticles[i].active = false;
      this.smokePositions[i * 3 + 1] = -9999;
    }
    this.refreshActiveGhost();
    if (this.trackBuild) {
      for (const r of this.trackBuild.ringMeshes) {
        r.collected = false;
        r.group.visible = true;
      }
    }
    this.positionTrainAt(this.sim.distanceM);
    if (this.mode === 'playing') {
      this.snapCameraToTrain();
    }
    this.emitTelemetryNow();
  }

  private snapCameraToTrain(): void {
    if (this.samples.length < 2) return;
    const current = sampleAtDistance(this.samples, this.totalLength, this.track.closed, this.sim.distanceM);
    if (this.cameraMode === 'chase') {
      this.camera.position.set(
        current.pos.x - current.tangent.x * 13.5 + current.normal.x * 5.2,
        Math.max(LAKE_LEVEL + 2.5, current.pos.y - current.tangent.y * 13.5 + current.normal.y * 5.2 + 0.8),
        current.pos.z - current.tangent.z * 13.5 + current.normal.z * 5.2
      );
      _camCurrentLook.set(
        current.pos.x + current.tangent.x * 8 + current.normal.x * 1.2,
        current.pos.y + current.tangent.y * 8 + current.normal.y * 1.2,
        current.pos.z + current.tangent.z * 8 + current.normal.z * 1.2
      );
      this.camera.up.copy(_camUp);
      this.camera.lookAt(_camCurrentLook);
    } else if (this.cameraMode === 'first_person') {
      const lookAhead = sampleAtDistance(this.samples, this.totalLength, this.track.closed, this.sim.distanceM + 24);
      this.camera.position.set(
        current.pos.x + current.normal.x * 1.5 - current.tangent.x * 0.24,
        current.pos.y + current.normal.y * 1.5 - current.tangent.y * 0.24,
        current.pos.z + current.normal.z * 1.5 - current.tangent.z * 0.24
      );
      this.camera.up.set(current.normal.x, current.normal.y, current.normal.z);
      this.camera.lookAt(
        lookAhead.pos.x + lookAhead.normal.x * 1.02,
        lookAhead.pos.y + lookAhead.normal.y * 1.02,
        lookAhead.pos.z + lookAhead.normal.z * 1.02
      );
    }
  }

  private positionTrainAt(leadDist: number): void {
    if (!this.trainRig || this.samples.length < 2) return;
    const spacing = 3.08;
    for (let i = 0; i < this.trainRig.cars.length; i++) {
      const car = this.trainRig.cars[i];
      const s = sampleAtDistance(this.samples, this.totalLength, this.track.closed, leadDist - i * spacing);
      car.position.set(s.pos.x, s.pos.y, s.pos.z);

      _xAxis.set(-s.binormal.x, -s.binormal.y, -s.binormal.z);
      _yAxis.set(s.normal.x, s.normal.y, s.normal.z);
      _zAxis.set(s.tangent.x, s.tangent.y, s.tangent.z);
      _mat4.makeBasis(_xAxis, _yAxis, _zAxis);
      car.quaternion.setFromRotationMatrix(_mat4);
    }
  }

  private positionGhostAt(leadDist: number): void {
    if (!this.ghostRig || this.samples.length < 2) return;
    const spacing = 3.08;
    for (let i = 0; i < this.ghostRig.cars.length; i++) {
      const car = this.ghostRig.cars[i];
      const s = sampleAtDistance(
        this.samples,
        this.totalLength,
        this.track.closed,
        leadDist - i * spacing
      );
      car.position.set(s.pos.x, s.pos.y, s.pos.z);

      _xAxis.set(-s.binormal.x, -s.binormal.y, -s.binormal.z);
      _yAxis.set(s.normal.x, s.normal.y, s.normal.z);
      _zAxis.set(s.tangent.x, s.tangent.y, s.tangent.z);
      _mat4.makeBasis(_xAxis, _yAxis, _zAxis);
      car.quaternion.setFromRotationMatrix(_mat4);
    }
  }

  private spawnParticle(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    r: number,
    g: number,
    b: number,
    maxLife: number,
    gravity = -4.2,
    drag = 0
  ): void {
    const p = this.particles[this.particleCursor];
    this.particleCursor = (this.particleCursor + 1) % PARTICLE_POOL_SIZE;
    p.active = true;
    p.life = 0;
    p.maxLife = maxLife;
    p.x = x;
    p.y = y;
    p.z = z;
    p.vx = vx;
    p.vy = vy;
    p.vz = vz;
    p.r = r;
    p.g = g;
    p.b = b;
    p.gravity = gravity;
    p.drag = drag;
  }

  private spawnSmokeParticle(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    r: number,
    g: number,
    b: number,
    maxLife: number,
    gravity = 2.8,
    drag = 2.4
  ): void {
    const p = this.smokeParticles[this.smokeCursor];
    this.smokeCursor = (this.smokeCursor + 1) % SMOKE_POOL_SIZE;
    p.active = true;
    p.life = 0;
    p.maxLife = maxLife;
    p.x = x;
    p.y = y;
    p.z = z;
    p.vx = vx;
    p.vy = vy;
    p.vz = vz;
    p.r = r;
    p.g = g;
    p.b = b;
    p.gravity = gravity;
    p.drag = drag;
  }

  private emitCartTrail(dt: number, boosting: boolean, carving: boolean): void {
    if (!this.trainRig || this.trainRig.cars.length === 0) return;
    const speedKmh = this.sim.velocityMs * 3.6;
    const params = computeTrailSpawnParams(this.trailConfig, speedKmh, boosting, carving);
    if (params.mode === 'none' || params.rate <= 0) return;

    this.trailEmitAccum += params.rate * dt;
    const emitCount = Math.min(14, Math.floor(this.trailEmitAccum));
    if (emitCount <= 0) return;
    this.trailEmitAccum -= emitCount;

    const styleDef = getTrailStyleDef(this.trailConfig.style);
    const tailCar = this.trainRig.cars[this.trainRig.cars.length - 1];
    const tailDist = this.track.closed
      ? ((this.sim.distanceM - (this.trainRig.cars.length - 1) * 3.25) % this.totalLength +
          this.totalLength) %
        this.totalLength
      : Math.max(0, this.sim.distanceM - (this.trainRig.cars.length - 1) * 3.25);
    const tailSample = sampleAtDistance(
      this.samples,
      this.totalLength,
      this.track.closed,
      tailDist
    );

    const tx = tailSample.tangent.x;
    const ty = tailSample.tangent.y;
    const tz = tailSample.tangent.z;
    const nx = tailSample.normal.x;
    const ny = tailSample.normal.y;
    const nz = tailSample.normal.z;
    const bx = tailSample.binormal.x;
    const by = tailSample.binormal.y;
    const bz = tailSample.binormal.z;
    const baseX = tailCar.position.x - tx * 1.45 + nx * 0.52;
    const baseY = tailCar.position.y - ty * 1.45 + ny * 0.52;
    const baseZ = tailCar.position.z - tz * 1.45 + nz * 0.52;

    for (let i = 0; i < emitCount; i++) {
      // Alternate twin left/right rear wingtip flare nozzles
      const side = i % 2 === 0 ? -0.92 : 0.92;
      const sx = baseX + bx * side + (Math.random() - 0.5) * 0.16;
      const sy = baseY + by * side + (Math.random() - 0.5) * 0.16;
      const sz = baseZ + bz * side + (Math.random() - 0.5) * 0.16;

      const rgb = sampleTrailRgb(this.trailConfig.color, this.animTime + i * 0.03, Math.random());
      const life = styleDef.lifeMin + Math.random() * (styleDef.lifeMax - styleDef.lifeMin);
      const backSpeed = (boosting ? 9.5 : 4.2) + Math.random() * 2.8;
      const sp = params.spread;

      const vx = -tx * backSpeed + bx * (Math.random() - 0.5) * sp + nx * (Math.random() * sp * 0.55);
      const vy = -ty * backSpeed + by * (Math.random() - 0.5) * sp + ny * (Math.random() * sp * 0.55);
      const vz = -tz * backSpeed + bz * (Math.random() - 0.5) * sp + nz * (Math.random() * sp * 0.55);

      if (params.mode === 'smoke') {
        this.spawnSmokeParticle(
          sx,
          sy + 0.18,
          sz,
          vx * 0.55,
          vy * 0.55 + (this.trailConfig.style === 'smoke_flare' ? 1.8 : 0.35),
          vz * 0.55,
          rgb.r,
          rgb.g,
          rgb.b,
          life,
          styleDef.gravity,
          styleDef.drag
        );
      } else {
        // Also scatter subtle extra shimmer if Frost or Sparks boosting
        const upBoost = this.trailConfig.style === 'neon_sparks' ? 2.4 + Math.random() * 2.2 : 0.2;
        this.spawnParticle(
          sx,
          sy,
          sz,
          vx,
          vy + upBoost,
          vz,
          rgb.r,
          rgb.g,
          rgb.b,
          life,
          styleDef.gravity,
          styleDef.drag
        );
      }
    }
  }

  private spawnBurst(x: number, y: number, z: number, count: number, colorHex: number): void {
    const col = new THREE.Color(colorHex);
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const e = (Math.random() - 0.35) * Math.PI;
      const sp = 5 + Math.random() * 14;
      this.spawnParticle(
        x,
        y,
        z,
        Math.cos(a) * Math.cos(e) * sp,
        Math.sin(e) * sp + 3,
        Math.sin(a) * Math.cos(e) * sp,
        col.r,
        col.g,
        col.b,
        0.55 + Math.random() * 0.45,
        -4.2,
        0.5
      );
    }
  }

  private updateParticles(dt: number): void {
    for (let i = 0; i < PARTICLE_POOL_SIZE; i++) {
      const p = this.particles[i];
      if (!p.active) {
        this.particlePositions[i * 3 + 1] = -9999;
        continue;
      }
      p.life += dt;
      if (p.life >= p.maxLife) {
        p.active = false;
        this.particlePositions[i * 3 + 1] = -9999;
        continue;
      }
      if (p.drag > 0) {
        const damp = Math.max(0, 1 - p.drag * dt);
        p.vx *= damp;
        p.vy *= damp;
        p.vz *= damp;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      p.vy += p.gravity * dt;
      const fade = 1 - p.life / p.maxLife;
      this.particlePositions[i * 3] = p.x;
      this.particlePositions[i * 3 + 1] = p.y;
      this.particlePositions[i * 3 + 2] = p.z;
      this.particleColors[i * 3] = p.r * fade;
      this.particleColors[i * 3 + 1] = p.g * fade;
      this.particleColors[i * 3 + 2] = p.b * fade;
    }
    this.particleGeo.attributes.position.needsUpdate = true;
    this.particleGeo.attributes.color.needsUpdate = true;

    for (let i = 0; i < SMOKE_POOL_SIZE; i++) {
      const p = this.smokeParticles[i];
      if (!p.active) {
        this.smokePositions[i * 3 + 1] = -9999;
        continue;
      }
      p.life += dt;
      if (p.life >= p.maxLife) {
        p.active = false;
        this.smokePositions[i * 3 + 1] = -9999;
        continue;
      }
      if (p.drag > 0) {
        const damp = Math.max(0, 1 - p.drag * dt);
        p.vx *= damp;
        p.vy *= damp;
        p.vz *= damp;
      }
      // Subtle ambient cross-wind drift makes smoke flare plumes feel alive
      p.vx += (this.windGust * 1.4 + Math.sin(this.animTime * 1.8 + i) * 0.4) * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      p.vy += p.gravity * dt;
      const fade = 1 - p.life / p.maxLife;
      const bright = 0.68 + fade * 0.32;
      this.smokePositions[i * 3] = p.x;
      this.smokePositions[i * 3 + 1] = p.y;
      this.smokePositions[i * 3 + 2] = p.z;
      this.smokeColors[i * 3] = p.r * bright;
      this.smokeColors[i * 3 + 1] = p.g * bright;
      this.smokeColors[i * 3 + 2] = p.b * bright;
    }
    this.smokeGeo.attributes.position.needsUpdate = true;
    this.smokeGeo.attributes.color.needsUpdate = true;
  }

  private triggerCallout(text: string): void {
    this.activeCallout = text;
    this.calloutTimer = 1.4;
  }

  private checkRingCaptures(currentSample: TrackSample): void {
    if (!this.trackBuild || this.mode !== 'playing') return;
    for (let i = 0; i < this.ringDefs.length; i++) {
      const rMesh = this.trackBuild.ringMeshes[i];
      if (!rMesh || rMesh.collected) continue;
      const def = this.ringDefs[i];
      let dS = Math.abs(this.sim.distanceM - def.s);
      if (this.track.closed) {
        dS = Math.min(dS, this.totalLength - dS);
      }
      if (dS < 3.6) {
        rMesh.collected = true;
        rMesh.group.visible = false;
        this.ringsCollected += 1;
        this.combo = Math.min(6, this.combo + 1);
        this.maxCombo = Math.max(this.maxCombo, this.combo);
        this.comboTimer = 6.5;
        this.sim.boostCharge = Math.min(100, this.sim.boostCharge + 35);
        const speedKmh = this.sim.velocityMs * 3.6;
        const wMult = getWeatherMultiplier(this.weather);
        const pts = computeRingBonus(speedKmh, this.combo, wMult);
        this.score += pts;
        this.cameraTrauma = Math.min(1, this.cameraTrauma + 0.35);
        this.hitstopTimer = 0.035;
        this.triggerCallout(
          wMult > 1 ? `Thrill Ring +${pts} (${this.combo}x · ${wMult.toFixed(2)}×)` : `Thrill Ring +${pts} (${this.combo}x)`
        );
        this.spawnBurst(currentSample.pos.x, currentSample.pos.y + 1.5, currentSample.pos.z, 24, 0xfbbf24);
        this.audio.playRingChime(this.combo);
      }
    }
  }

  private updateCamera(current: TrackSample, dt: number): void {
    if (this.mode === 'title') {
      this.tourTime += dt * 0.085;
      const r = 132 + Math.sin(this.tourTime * 0.5) * 14;
      const tx = Math.cos(this.tourTime) * r + 14;
      const tz = Math.sin(this.tourTime) * r - 18;
      const ty = 48 + Math.sin(this.tourTime * 0.6) * 10;
      this.camera.position.set(tx, ty, tz);
      // Frame coaster right of center so title emblem sits over calm negative-space sky on left
      this.camera.lookAt(26, 20, -24);
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, 50, 4, dt);
      this.camera.updateProjectionMatrix();
      return;
    }

    if (this.mode === 'builder') {
      this.controls.update();
      return;
    }

    if (this.mode === 'photo') {
      this.camera.up.copy(_camUp);
      this.controls.update();
      if (Math.abs(this.photoRollDeg) > 0.01) {
        const rad = THREE.MathUtils.degToRad(this.photoRollDeg);
        _v1.subVectors(this.controls.target, this.camera.position).normalize();
        _quat.setFromAxisAngle(_v1, rad);
        this.camera.up.applyQuaternion(_quat);
        this.camera.lookAt(this.controls.target);
      }
      return;
    }

    if (this.mode === 'scores') {
      this.tourTime += dt * 0.1;
      this.camera.position.set(Math.cos(this.tourTime) * 120 + 18, 56, Math.sin(this.tourTime) * 120 - 18);
      this.camera.lookAt(14, 18, -24);
      return;
    }

    if (this.mode === 'paused' || this.mode === 'gameover') {
      return;
    }

    // Playing camera modes
    const speedKmh = this.sim.velocityMs * 3.6;
    const targetFov =
      this.cameraMode === 'first_person'
        ? 66 + Math.min(20, Math.max(0, (speedKmh - 50) * 0.18)) + (this.sim.boosting ? 5 : 0)
        : 58 + Math.min(10, Math.max(0, (speedKmh - 60) * 0.09)) + (this.sim.boosting ? 3 : 0);
    this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 6, dt);
    this.camera.updateProjectionMatrix();

    // Subtle decaying trauma shake
    this.cameraTrauma = Math.max(0, this.cameraTrauma - dt * 1.8);
    const shakeAmp = this.cameraTrauma * this.cameraTrauma * 0.65;
    const shakeX = (Math.random() - 0.5) * shakeAmp;
    const shakeY = (Math.random() - 0.5) * shakeAmp;

    if (this.cameraMode === 'first_person') {
      const lookAhead = sampleAtDistance(
        this.samples,
        this.totalLength,
        this.track.closed,
        this.sim.distanceM + 24
      );
      // Physically seated head motion inside the lead wagon:
      // subtle G-force seat compression, airtime lift, turn lean, steel rail rumble, and storm gust buffet
      const speedNorm = Math.min(1, speedKmh / 150);
      const seatBob =
        Math.sin(this.animTime * 26) * 0.012 * speedNorm +
        (this.weather !== 'clear' ? Math.sin(this.animTime * 11) * 0.01 * Math.abs(this.windGust) : 0);
      const gDuck = THREE.MathUtils.clamp((1 - this.sim.smoothVerticalG) * 0.04, -0.09, 0.11);
      const headHeight = 1.5 + gDuck + seatBob;
      const headForward = -0.24;
      const headSide = this.sim.leanInput * 0.14 - this.sim.smoothLateralG * 0.028;

      _camDesiredPos.set(
        current.pos.x + current.normal.x * headHeight + current.tangent.x * headForward + current.binormal.x * headSide,
        current.pos.y + current.normal.y * headHeight + current.tangent.y * headForward + current.binormal.y * headSide,
        current.pos.z + current.normal.z * headHeight + current.tangent.z * headForward + current.binormal.z * headSide
      );
      _camDesiredLook.set(
        lookAhead.pos.x + lookAhead.normal.x * 1.02,
        lookAhead.pos.y + lookAhead.normal.y * 1.02,
        lookAhead.pos.z + lookAhead.normal.z * 1.02
      );
      this.camera.position.set(
        _camDesiredPos.x + shakeX * 0.42,
        _camDesiredPos.y + shakeY * 0.42,
        _camDesiredPos.z
      );
      // Slight head-bank into carving turns for true rider immersion
      const headTilt = this.sim.leanInput * 0.075;
      _v1
        .copy(current.normal)
        .addScaledVector(current.binormal, headTilt)
        .normalize();
      this.camera.up.copy(_v1);
      this.camera.lookAt(_camDesiredLook);
    } else if (this.cameraMode === 'chase') {
      const k = 1 - Math.exp(-8.5 * dt);
      _camDesiredPos.set(
        current.pos.x - current.tangent.x * 12.5 + current.normal.x * 5.2,
        current.pos.y - current.tangent.y * 12.5 + current.normal.y * 5.2 + 0.6,
        current.pos.z - current.tangent.z * 12.5 + current.normal.z * 5.2
      );
      // Prevent chase cam from ever dipping beneath ground or lake
      const minY = Math.max(LAKE_LEVEL + 2.2, terrainHeightAt(_camDesiredPos.x, _camDesiredPos.z) + 2.4);
      if (_camDesiredPos.y < minY) _camDesiredPos.y = minY;

      this.camera.position.lerp(_camDesiredPos, k);
      this.camera.position.x += shakeX * 0.5;
      this.camera.position.y += shakeY * 0.5;

      _camDesiredLook.set(
        current.pos.x + current.tangent.x * 7.5 + current.normal.x * 1.2,
        current.pos.y + current.tangent.y * 7.5 + current.normal.y * 1.2,
        current.pos.z + current.tangent.z * 7.5 + current.normal.z * 1.2
      );
      _camCurrentLook.lerp(_camDesiredLook, 1 - Math.exp(-10 * dt));
      this.camera.up.lerp(_camUp, 1 - Math.exp(-7 * dt));
      this.camera.lookAt(_camCurrentLook);
    } else if (this.cameraMode === 'cinematic') {
      this.tourTime += dt * 0.25;
      const offsetR = 38;
      _camDesiredPos.set(
        current.pos.x + Math.cos(this.tourTime) * offsetR,
        Math.max(terrainHeightAt(current.pos.x, current.pos.z) + 12, current.pos.y + 18),
        current.pos.z + Math.sin(this.tourTime) * offsetR
      );
      this.camera.position.lerp(_camDesiredPos, 1 - Math.exp(-2.8 * dt));
      this.camera.up.copy(_camUp);
      _v1.set(current.pos.x, current.pos.y + 1.2, current.pos.z);
      this.camera.lookAt(_v1);
    } else {
      // Overview manual OrbitControls
      this.camera.up.copy(_camUp);
      this.controls.update();
    }
  }

  private emitTelemetryNow(): void {
    const cur = sampleAtDistance(this.samples, this.totalLength, this.track.closed, this.sim.distanceM);
    this.callbacks.onTelemetry({
      speedKmh: Math.round(this.sim.velocityMs * 3.6),
      altitudeM: Math.max(0, Math.round(cur.pos.y)),
      verticalG: Number(this.sim.smoothVerticalG.toFixed(1)),
      lateralG: Number(this.sim.smoothLateralG.toFixed(1)),
      progress: this.totalLength > 0 ? Math.min(1, this.sim.distanceM / this.totalLength) : 0,
      score: Math.round(this.score),
      combo: this.combo,
      boostCharge: Math.round(this.sim.boostCharge),
      boosting: this.sim.boosting,
      braking: this.sim.braking,
      airtimeActive: this.sim.airtimeCurrent > 0.05,
      carving: this.sim.carving,
      gWarning: this.sim.gStress > 0.35,
      ringsCollected: this.ringsCollected,
      ringsTotal: this.ringDefs.length,
      segmentType: cur.segmentType,
      elapsedSeconds: this.sim.elapsedSeconds,
      cameraMode: this.cameraMode,
      activeCallout: this.calloutTimer > 0 ? this.activeCallout : null,
      weather: this.weather,
      weatherMultiplier: getWeatherMultiplier(this.weather),
      windGust: Number(this.windGust.toFixed(2)),
      ghostActive: this.ghostEnabled && this.ghostCurrentlyVisible,
      ghostKind: this.activeGhost?.kind ?? null,
      ghostDeltaM:
        this.ghostEnabled && this.ghostCurrentlyVisible && this.lastGhostDeltaM !== null
          ? Math.round(this.lastGhostDeltaM)
          : null,
    });
  }

  private tick(now: number): void {
    if (this.disposed) return;
    const rawDt = Math.max(0, (now - this.lastFrameTime) / 1000);
    this.lastFrameTime = now;
    const dt = Math.min(rawDt, 0.05);
    this.animTime += dt;

    // Ambient living world motion
    this.waterUniforms.uTime.value = this.animTime;
    if (this.ferrisWheel) {
      this.ferrisWheel.rotation.z += dt * 0.16;
    }
    this.cloudsGroup.rotation.y += dt * 0.008;

    // Rotate thrill ring inner halos gently
    if (this.trackBuild) {
      for (const r of this.trackBuild.ringMeshes) {
        if (!r.collected) {
          r.inner.rotation.z += dt * 1.4;
          r.inner.rotation.x = Math.sin(this.animTime * 2) * 0.15;
        }
      }
    }

    // Hitstop timer freezes physics briefly for juicy ring-capture impact while rendering continues
    let simDt = dt;
    if (this.hitstopTimer > 0) {
      this.hitstopTimer = Math.max(0, this.hitstopTimer - dt);
      simDt = 0;
    }

    let current = sampleAtDistance(this.samples, this.totalLength, this.track.closed, this.sim.distanceM);

    if (this.mode === 'title' || this.mode === 'scores') {
      const res = stepCoasterPhysics(this.sim, this.samples, this.totalLength, this.track.closed, simDt, {
        boostHeld: false,
        brakeHeld: false,
        lean: 0,
        autoPilot: true,
        weather: this.weather,
        windGust: this.windGust,
      });
      current = res.current;
      this.positionTrainAt(this.sim.distanceM);
      this.emitCartTrail(simDt, false, this.sim.carving);
    } else if (this.mode === 'playing' && simDt > 0) {
      const boostHeld = this.keys.has('Space') || this.keys.has('KeyW') || this.keys.has('ArrowUp');
      const brakeHeld = this.keys.has('KeyS') || this.keys.has('ArrowDown');
      const lean =
        (this.keys.has('KeyD') || this.keys.has('ArrowRight') ? 1 : 0) -
        (this.keys.has('KeyA') || this.keys.has('ArrowLeft') ? 1 : 0);

      const res = stepCoasterPhysics(this.sim, this.samples, this.totalLength, this.track.closed, simDt, {
        boostHeld,
        brakeHeld,
        lean,
        weather: this.weather,
        windGust: this.windGust,
      });
      current = res.current;
      this.positionTrainAt(this.sim.distanceM);

      // Track dominant weather during this lap
      this.weatherDominantTime[this.weather] += simDt;
      const wMult = getWeatherMultiplier(this.weather);

      // Score accumulation with weather bonus multiplier
      const speedKmh = this.sim.velocityMs * 3.6;
      this.score += computeTickScore({
        speedKmh,
        airtimeActive: this.sim.airtimeCurrent > 0.05,
        carving: this.sim.carving,
        boosting: this.sim.boosting,
        verticalG: this.sim.verticalG,
        combo: this.combo,
        weatherMultiplier: wMult,
        dt: simDt,
      });

      if (res.hitAirtimeStart) {
        this.triggerCallout('Airtime!');
      }
      const isInvertedNow = current.normal.y < -0.35;
      if (isInvertedNow && !this.wasInverted) {
        this.triggerCallout('Inversion!');
        this.score += 180 * this.combo * wMult;
        this.combo = Math.min(8, this.combo + 1);
        this.maxCombo = Math.max(this.maxCombo, this.combo);
        this.comboTimer = 5.5;
      }
      this.wasInverted = isInvertedNow;
      if (this.sim.boosting && Math.random() < 0.7) {
        this.spawnParticle(
          current.pos.x - current.tangent.x * 3,
          current.pos.y + 0.5,
          current.pos.z - current.tangent.z * 3,
          (Math.random() - 0.5) * 3 - current.tangent.x * 8,
          Math.random() * 2,
          (Math.random() - 0.5) * 3 - current.tangent.z * 8,
          0.35,
          0.85,
          1.0,
          0.45
        );
      }
      if (this.sim.carving && Math.random() < 0.5) {
        this.spawnParticle(
          current.pos.x,
          current.pos.y + 0.25,
          current.pos.z,
          (Math.random() - 0.5) * 4,
          1 + Math.random() * 3,
          (Math.random() - 0.5) * 4,
          1.0,
          0.72,
          0.2,
          0.35
        );
      }
      this.emitCartTrail(simDt, this.sim.boosting, this.sim.carving);

      if (this.comboTimer > 0) {
        this.comboTimer -= simDt;
        if (this.comboTimer <= 0 && this.combo > 1) {
          this.combo = 1;
        }
      }
      if (this.calloutTimer > 0) {
        this.calloutTimer = Math.max(0, this.calloutTimer - dt);
      }

      this.checkRingCaptures(current);

      // Record player ghost frame at steady cadence for Personal Best replay
      if (
        this.sim.elapsedSeconds >= this.nextGhostSampleT ||
        this.sim.lapCompleted
      ) {
        this.ghostFramesRecorded.push({
          t: Number(this.sim.elapsedSeconds.toFixed(2)),
          d: Number(this.sim.distanceM.toFixed(2)),
          v: Number(this.sim.velocityMs.toFixed(2)),
        });
        this.nextGhostSampleT += GHOST_SAMPLE_INTERVAL;
      }

      // Advance active Ghost Replay train (Personal Best gold or Physics Pace cyan)
      if (this.ghostEnabled && this.activeGhost && this.ghostRig) {
        const gSample = sampleGhostAtTime(
          this.activeGhost,
          this.sim.elapsedSeconds,
          this.totalLength,
          this.track.closed
        );
        if (gSample.active) {
          this.ghostRig.setVisible(true);
          this.positionGhostAt(gSample.distanceM);
          this.ghostCurrentlyVisible = true;
          this.lastGhostDeltaM = computeGhostDeltaM(
            this.sim.distanceM,
            gSample.distanceM,
            this.totalLength,
            this.track.closed
          );
        } else {
          this.ghostRig.setVisible(false);
          this.ghostCurrentlyVisible = false;
          this.lastGhostDeltaM = null;
        }
      } else {
        this.ghostRig?.setVisible(false);
        this.ghostCurrentlyVisible = false;
        this.lastGhostDeltaM = null;
      }

      this.audio.updateRide(
        true,
        this.sim.velocityMs,
        current.segmentType,
        this.sim.boosting,
        this.sim.braking,
        current.tangent.y,
        this.sim.verticalG,
        simDt,
        this.sim.lateralG,
        this.weather
      );

      if (this.sim.lapCompleted) {
        this.audio.silenceLoops();
        this.audio.playLapComplete();
        const finalScore = Math.round(this.score);
        // Pick the weather ridden most during this lap
        let dominantWeather: WeatherMode = this.weather;
        let maxTime = -1;
        (Object.keys(this.weatherDominantTime) as WeatherMode[]).forEach((k) => {
          if (this.weatherDominantTime[k] > maxTime) {
            maxTime = this.weatherDominantTime[k];
            dominantWeather = k;
          }
        });
        const grade = computeRideGrade(
          finalScore,
          this.ringsCollected,
          this.ringDefs.length,
          this.sim.topSpeedKmh
        );
        const ghostSave = saveBestGhostRun({
          trackId: this.track.id,
          kind: 'pb',
          score: finalScore,
          topSpeedKmh: Math.round(this.sim.topSpeedKmh),
          elapsedSeconds: Number(this.sim.elapsedSeconds.toFixed(2)),
          grade,
          recordedAtIso: new Date().toISOString().slice(0, 10),
          frames: this.ghostFramesRecorded,
        });
        if (ghostSave.saved) {
          this.activeGhost = ghostSave.ghost;
          this.ghostRig?.setColor(0xfbbf24);
        }
        const results: RideResults = {
          trackId: this.track.id,
          trackName: this.track.name,
          isCustom: this.track.isCustom,
          score: finalScore,
          topSpeedKmh: Math.round(this.sim.topSpeedKmh),
          maxVerticalG: Number(this.sim.maxVerticalG.toFixed(1)),
          minVerticalG: Number(this.sim.minVerticalG.toFixed(1)),
          airtimeSeconds: Number(this.sim.airtimeSeconds.toFixed(1)),
          ringsCollected: this.ringsCollected,
          ringsTotal: this.ringDefs.length,
          elapsedSeconds: Number(this.sim.elapsedSeconds.toFixed(1)),
          grade,
          maxCombo: this.maxCombo,
          weather: dominantWeather,
          weatherMultiplier: getWeatherMultiplier(dominantWeather),
          newBestGhost: ghostSave.saved,
        };
        this.mode = 'gameover';
        this.callbacks.onLapComplete(results);
      }
    }

    this.updateParticles(dt);
    this.updateCamera(current, dt);
    this.updateWeatherVisuals(dt);

    // Update speed-reactive radial motion blur & RGB chromatic aberration post-processing pass
    if (this.speedFxPass) {
      const targetFx = computeSpeedFxParams(
        this.sim.velocityMs * 3.6,
        this.sim.boosting,
        this.sim.verticalG,
        this.mode
      );
      const lerpAmt = Math.min(1, dt * 8.5);
      this.smoothBlurFx += (targetFx.motionBlur - this.smoothBlurFx) * lerpAmt;
      this.smoothChromaticFx += (targetFx.chromaticAberration - this.smoothChromaticFx) * lerpAmt;
      this.smoothVignetteFx += (targetFx.vignette - this.smoothVignetteFx) * lerpAmt;
      this.speedFxPass.uniforms.uBlurAmount.value = this.smoothBlurFx;
      this.speedFxPass.uniforms.uChromaticAmount.value = this.smoothChromaticFx;
      this.speedFxPass.uniforms.uVignette.value = this.smoothVignetteFx;
      this.speedFxPass.enabled =
        this.smoothBlurFx > 0.004 || this.smoothChromaticFx > 0.0001 || this.smoothVignetteFx > 0.004;
    }

    // Render frame (GPU uses EffectComposer bloom + speed FX, software WebGL renders direct cleanly)
    if (this.composer && !this.isSoftwareGl) {
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }

    // Throttled HUD telemetry updates (~12Hz)
    if (this.mode === 'playing' && now - this.lastTelemetryTime >= 80) {
      this.lastTelemetryTime = now;
      this.emitTelemetryNow();
    }

    this.scheduleNextFrame();
  }

  private scheduleNextFrame(): void {
    if (this.disposed) return;
    if (this.isSoftwareGl) {
      const gl = this.renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync ? gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0) : null;
      if (sync) {
        gl.flush();
        const poll = () => {
          if (this.disposed) return;
          const st = gl.getSyncParameter(sync, gl.SYNC_STATUS);
          if (st === gl.UNSIGNALED) {
            this.frameId = window.setTimeout(poll, 6);
          } else {
            gl.deleteSync(sync);
            this.frameId = window.setTimeout(() => this.tick(performance.now()), 80);
          }
        };
        this.frameId = window.setTimeout(poll, 6);
      } else {
        this.frameId = window.setTimeout(() => this.tick(performance.now()), 80);
      }
    } else {
      this.frameId = requestAnimationFrame((t) => this.tick(t));
    }
  }

  private bindEvents(): void {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      this.keys.add(e.code);
      if (this.mode === 'playing' && ['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) {
        e.preventDefault();
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      this.keys.delete(e.code);
    };
    const onBlur = () => {
      this.keys.clear();
      this.audio.silenceLoops();
    };
    const onPointerDown = (e: PointerEvent) => {
      this.pointerDownPos = { x: e.clientX, y: e.clientY };
    };
    const onPointerUp = (e: PointerEvent) => {
      if (this.mode !== 'builder') return;
      // Ignore orbit drag releases
      if (Math.hypot(e.clientX - this.pointerDownPos.x, e.clientY - this.pointerDownPos.y) > 6) return;
      const rect = this.renderer.domElement.getBoundingClientRect();
      this.pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      this.pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      this.raycaster.setFromCamera(this.pointerNdc, this.camera);
      const hits = this.raycaster.intersectObjects(this.nodeHandleMeshes, false);
      if (hits.length > 0) {
        const nodeId = hits[0].object.userData.nodeId as string;
        this.selectedNodeId = nodeId;
        this.rebuildBuilderHandles();
        this.audio.unlock();
        this.audio.playBuilderSnap(true);
        this.callbacks.onSelectNode(nodeId);
      }
    };
    const onContextLost = (e: Event) => {
      e.preventDefault();
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    document.addEventListener('visibilitychange', onBlur);
    this.renderer.domElement.addEventListener('pointerdown', onPointerDown);
    this.renderer.domElement.addEventListener('pointerup', onPointerUp);
    this.renderer.domElement.addEventListener('webglcontextlost', onContextLost);

    this.resizeObserver = new ResizeObserver(() => {
      if (this.disposed) return;
      const w = Math.max(1, this.container.clientWidth);
      const h = Math.max(1, this.container.clientHeight);
      const size = this.renderer.getSize(new THREE.Vector2());
      if (size.x === w && size.y === h) return;
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(w, h);
      if (this.composer) {
        this.composer.setSize(w, h);
      }
      if (this.bloomPass) {
        this.bloomPass.setSize(w, h);
      }
      if (this.composer && !this.isSoftwareGl) {
        this.composer.render();
      } else {
        this.renderer.render(this.scene, this.camera);
      }
    });
    this.resizeObserver.observe(this.container);

    this.cleanups.push(() => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
      document.removeEventListener('visibilitychange', onBlur);
      this.renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      this.renderer.domElement.removeEventListener('pointerup', onPointerUp);
      this.renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      this.resizeObserver?.disconnect();
    });
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    this.cleanups.forEach((fn) => fn());
    this.controls.dispose();
    this.trackBuild?.dispose();
    this.trainRig?.dispose();
    this.ghostRig?.dispose();
    this.textures.dispose();
    this.particleGeo.dispose();
    this.particleMat.dispose();
    this.smokeGeo.dispose();
    this.smokeMat.dispose();
    this.audio.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}

// Keep unused scratch refs used cleanly if needed
void _v2;
void _v3;
void _quat;

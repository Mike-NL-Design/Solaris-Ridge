export type GameMode = 'title' | 'playing' | 'paused' | 'photo' | 'builder' | 'scores' | 'gameover';

export type CameraMode = 'first_person' | 'chase' | 'cinematic' | 'overview';

export type TimeOfDay = 'golden' | 'noon' | 'twilight';

export type WeatherMode = 'clear' | 'rainstorm' | 'snowstorm';

export type SeasonMode = 'spring' | 'summer' | 'autumn' | 'winter';

export type PhotoFilterId = 'natural' | 'vintage' | 'noir' | 'vivid' | 'frost';

export type GhostKind = 'pb' | 'pace';

export type TrailStyleId = 'none' | 'neon_sparks' | 'smoke_flare' | 'comet_plasma' | 'frost_mist';

export type TrailColorId = 'cyan' | 'magenta' | 'amber' | 'emerald' | 'prism';

export interface TrailConfig {
  style: TrailStyleId;
  color: TrailColorId;
}

export interface GhostFrame {
  t: number; // Elapsed seconds
  d: number; // Distance along spline in meters
  v: number; // Velocity in m/s
}

export interface GhostRun {
  trackId: string;
  kind: GhostKind;
  score: number;
  topSpeedKmh: number;
  elapsedSeconds: number;
  grade: 'S+' | 'S' | 'A' | 'B' | 'C';
  recordedAtIso: string;
  frames: GhostFrame[];
}

export interface AudioMix {
  master: number; // 0..1
  ride: number; // 0..1
  weather: number; // 0..1
  music: number; // 0..1
}

export type DailyMedal = 'none' | 'bronze' | 'silver' | 'gold';

export type DailyGoalType = 'score' | 'speed';

export interface DailyChallenge {
  dateIso: string;
  title: string;
  trackId: string;
  trackName: string;
  weather: WeatherMode;
  timeOfDay: TimeOfDay;
  goalType: DailyGoalType;
  bronzeTarget: number;
  silverTarget: number;
  goldTarget: number;
}

export interface RewardPaint {
  id: string;
  name: string;
  railColor: string;
  accentColor: string;
  supportColor: string;
  unlockHint: string;
}

export interface DailyRecord {
  dateIso: string;
  medal: DailyMedal;
  bestScore: number;
  bestSpeedKmh: number;
  goalType: DailyGoalType;
}

export interface DailyProgress {
  streak: number;
  bestStreak: number;
  lastCompletedDate: string | null;
  totalMedals: {
    bronze: number;
    silver: number;
    gold: number;
  };
  completedByDate: Record<string, DailyRecord>;
  unlockedPaintIds: string[];
  equippedPaintId: string;
}

export type SegmentType = 'normal' | 'lift' | 'boost' | 'brake' | 'station';

export type BuilderPieceId =
  | 'straight'
  | 'climb'
  | 'drop'
  | 'turn_left'
  | 'turn_right'
  | 'banked_turn_left'
  | 'banked_turn_right'
  | 'hill'
  | 'boost'
  | 'loop'
  | 'double_loop'
  | 'corkscrew'
  | 'helix_up'
  | 'brake';

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface TrackNode {
  id: string;
  x: number;
  y: number;
  z: number;
  /** Roll / banking angle in degrees around forward tangent (+ banks right) */
  bankDeg: number;
  segmentType: SegmentType;
  /** Place a collectible golden speed ring at this node */
  hasRing?: boolean;
}

export interface TrackDefinition {
  id: string;
  name: string;
  subtitle: string;
  accentColor: string;
  railColor: string;
  supportColor: string;
  closed: boolean;
  isCustom: boolean;
  nodes: TrackNode[];
}

export interface TrackSample {
  /** Normalized arc-length progress [0, 1] */
  u: number;
  /** Distance from start in meters */
  s: number;
  pos: Vec3;
  tangent: Vec3;
  normal: Vec3; // Local up (after banking)
  binormal: Vec3; // Local right (after banking)
  segmentType: SegmentType;
  curvature: number; // Signed approximate curvature magnitude (1/m)
  verticalCurvature: number; // Signed vertical curvature (positive = valley pull-up, negative = airtime crest)
  lateralCurvature: number; // Signed lateral curvature (+ turning right, - turning left)
  bankDeg: number;
}

export interface ThrillRingDef {
  id: string;
  sampleIndex: number;
  s: number;
  pos: Vec3;
  tangent: Vec3;
  normal: Vec3;
  binormal: Vec3;
}

export interface TrackAnalysis {
  lengthMeters: number;
  maxHeightMeters: number;
  maxDropMeters: number;
  estimatedTopSpeedKmh: number;
  maxVerticalG: number;
  minVerticalG: number;
  maxLateralG: number;
  airtimeSeconds: number;
  inversionCount: number;
  boostCount: number;
  ringCount: number;
  excitement: number; // 0..10
  intensity: number; // 0..10
  comfort: number; // 0..10
  grade: 'S+' | 'S' | 'A' | 'B' | 'C';
  estimatedRideSeconds: number;
  warnings: string[];
}

export interface LiveTelemetry {
  speedKmh: number;
  altitudeM: number;
  verticalG: number;
  lateralG: number;
  progress: number; // 0..1
  score: number;
  combo: number;
  boostCharge: number; // 0..100
  boosting: boolean;
  braking: boolean;
  airtimeActive: boolean;
  carving: boolean;
  gWarning: boolean;
  ringsCollected: number;
  ringsTotal: number;
  segmentType: SegmentType;
  elapsedSeconds: number;
  cameraMode: CameraMode;
  activeCallout: string | null;
  weather: WeatherMode;
  weatherMultiplier: number;
  windGust: number;
  ghostActive: boolean;
  ghostKind: GhostKind | null;
  ghostDeltaM: number | null;
}

export interface RideResults {
  trackId: string;
  trackName: string;
  isCustom: boolean;
  score: number;
  topSpeedKmh: number;
  maxVerticalG: number;
  minVerticalG: number;
  airtimeSeconds: number;
  ringsCollected: number;
  ringsTotal: number;
  elapsedSeconds: number;
  grade: 'S+' | 'S' | 'A' | 'B' | 'C';
  maxCombo: number;
  weather: WeatherMode;
  weatherMultiplier: number;
  isDaily?: boolean;
  dailyDate?: string;
  dailyMedal?: DailyMedal;
  newBestGhost?: boolean;
}

export interface ScoreEntry {
  id: string;
  rider: string;
  trackId: string;
  trackName: string;
  score: number;
  topSpeedKmh: number;
  peakG: number;
  airtimeSeconds: number;
  ringsCollected: number;
  ringsTotal: number;
  grade: 'S+' | 'S' | 'A' | 'B' | 'C';
  dateIso: string;
  weather?: WeatherMode;
  weatherMultiplier?: number;
  isDaily?: boolean;
  dailyDate?: string;
  dailyMedal?: DailyMedal;
}

export interface CoasterSimState {
  distanceM: number;
  velocityMs: number;
  elapsedSeconds: number;
  boostCharge: number;
  verticalG: number;
  lateralG: number;
  smoothVerticalG: number;
  smoothLateralG: number;
  topSpeedKmh: number;
  maxVerticalG: number;
  minVerticalG: number;
  airtimeSeconds: number;
  airtimeCurrent: number;
  gStress: number;
  boosting: boolean;
  braking: boolean;
  carving: boolean;
  leanInput: number; // -1..1
  lapCompleted: boolean;
}

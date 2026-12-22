import type { SegmentType, WeatherMode } from './types';

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export interface WindHowlParams {
  rushGain: number;
  rushFreq: number;
  howlGainA: number;
  howlFreqA: number;
  howlQA: number;
  howlGainB: number;
  howlFreqB: number;
  howlQB: number;
}

export interface RailSqueakParams {
  active: boolean;
  toneGain: number;
  noiseGain: number;
  freq1: number;
  freq2: number;
  filterFreq: number;
  noiseQ: number;
}

/**
 * Computes real-time vehicle-speed-driven wind rush and dual-band resonant howling parameters.
 */
export function computeWindHowlParams(
  speedMs: number,
  gustStrength: number,
  weather: WeatherMode,
  timeSec: number
): WindHowlParams {
  const safeSpeed = Math.max(0, speedMs);
  const norm = clamp(safeSpeed / 46, 0, 1.2);
  const absGust = clamp(Math.abs(gustStrength), 0, 1);

  // Subtle organic howling pitch oscillation mimicking cockpit & truss air vortices
  const driftA = Math.sin(timeSec * 1.18) * 0.55 + Math.sin(timeSec * 2.63) * 0.45;
  const driftB = Math.cos(timeSec * 0.91) * 0.5 + Math.sin(timeSec * 2.09) * 0.5;

  // Broadband wind rush swells quadratically with vehicle velocity
  const rushGain = 0.015 + Math.min(1.2, norm * norm) * 0.28 + absGust * norm * 0.06;
  const rushFreq = 220 + norm * 1450 + absGust * 260;

  // Resonant howling emerges noticeably above ~11 m/s (~40 km/h) and climbs steeply at high speed
  const howlDrive = clamp((safeSpeed - 10) / 36, 0, 1.15);
  const howlCurve = howlDrive * howlDrive;
  const weatherBoost = weather === 'snowstorm' ? 1.32 : weather === 'rainstorm' ? 1.18 : 1.0;

  const howlGainA = clamp((howlCurve * 0.22 + absGust * howlDrive * 0.09) * weatherBoost, 0, 0.34);
  const howlFreqA = clamp(290 + howlDrive * 680 + driftA * (38 + howlDrive * 75) + absGust * 140, 220, 1380);
  const howlQA = 5.2 + howlDrive * 2.8;

  // Higher whistling air-shear harmonic across cockpit visor & grab bar
  const howlGainB = clamp((Math.pow(howlDrive, 2.35) * 0.11 + absGust * howlCurve * 0.05) * weatherBoost, 0, 0.18);
  const howlFreqB = clamp(howlFreqA * 1.88 + driftB * 65, 520, 2650);
  const howlQB = 7.4 + howlDrive * 3.0;

  return {
    rushGain,
    rushFreq,
    howlGainA,
    howlFreqA,
    howlQA,
    howlGainB,
    howlFreqB,
    howlQB,
  };
}

/**
 * Computes real-time steel wheel-flange and brake friction squeak parameters.
 * Responds to lateral G-force carving, heavy valley compression, braking, speed, and wet/icy rails.
 */
export function computeRailSqueakParams(
  speedMs: number,
  lateralG: number,
  verticalG: number,
  segmentType: SegmentType,
  braking: boolean,
  weather: WeatherMode,
  timeSec: number
): RailSqueakParams {
  const safeSpeed = Math.max(0, speedMs);

  // Silent when parked, crawling in station, or weightless in airtime
  if (safeSpeed < 3.2 || verticalG < 0.22) {
    return {
      active: false,
      toneGain: 0,
      noiseGain: 0,
      freq1: 2100,
      freq2: 3129,
      filterFreq: 2100,
      noiseQ: 14,
    };
  }

  const speedNorm = clamp((safeSpeed - 3.2) / 34, 0, 1);
  const absLat = Math.abs(lateralG);

  // Flange friction increases strongly during tight/banked turns and valley pull-ups
  const curveStress = clamp((absLat - 0.55) / 1.85, 0, 1);
  const valleyStress = clamp((verticalG - 2.15) / 2.2, 0, 1) * 0.72;
  const brakeStress = braking || segmentType === 'brake' ? 0.9 : 0;

  // Lift hill chain rubs lightly at low speed; main rails squeal under combined load
  const liftStress = segmentType === 'lift' ? 0.22 : 0;

  const rawStress = Math.max(curveStress, valleyStress, brakeStress, liftStress);
  const contactWeight = clamp(0.25 + speedNorm * 0.75, 0, 1);
  const squealDrive = clamp(rawStress * contactWeight, 0, 1);

  if (squealDrive < 0.04) {
    return {
      active: false,
      toneGain: 0,
      noiseGain: 0,
      freq1: 2150,
      freq2: 3200,
      filterFreq: 2100,
      noiseQ: 14,
    };
  }

  // Stick-slip oscillation gives a natural rhythmic steel squeak rather than a flat sine tone
  const stickSlip = 0.72 + 0.28 * Math.sin(timeSec * 14.5 + Math.sin(timeSec * 5.2) * 1.4);
  const pitchJitter = Math.sin(timeSec * 23.0) * 52 + Math.sin(timeSec * 37.3) * 28;

  // Brake squeal sits slightly lower & grittier than high-speed cornering flange screech
  const weatherPitchShift = weather === 'snowstorm' ? 1.1 : weather === 'rainstorm' ? 0.96 : 1.0;
  const baseFreq = braking || segmentType === 'brake'
    ? 1780 + speedNorm * 680
    : 2080 + speedNorm * 920 + curveStress * 360;

  const freq1 = clamp((baseFreq + pitchJitter) * weatherPitchShift, 1450, 3900);
  const freq2 = clamp(freq1 * 1.49, 2100, 5600);

  // Subtle weather influence: wet rails boost friction hiss slightly, icy rails sharpen resonance
  const weatherHissBoost = weather === 'rainstorm' ? 1.24 : weather === 'snowstorm' ? 1.14 : 1.0;
  const weatherToneScale = weather === 'rainstorm' ? 0.86 : 1.0;

  const toneGain = clamp(Math.pow(squealDrive, 1.35) * 0.048 * stickSlip * weatherToneScale, 0, 0.056);
  const noiseGain = clamp(squealDrive * 0.042 * (0.8 + 0.2 * stickSlip) * weatherHissBoost, 0, 0.058);

  return {
    active: true,
    toneGain,
    noiseGain,
    freq1,
    freq2,
    filterFreq: clamp(freq1 * 0.94, 1300, 3600),
    noiseQ: weather === 'snowstorm' ? 16 : braking ? 11.5 : 14,
  };
}

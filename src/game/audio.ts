import type { AudioMix, SegmentType, WeatherMode } from './types';
import { DEFAULT_AUDIO_MIX } from './scoring';
import { computeRailSqueakParams, computeWindHowlParams } from './audioMath';

/**
 * Procedural Web Audio sound & mixer engine for Solaris Ridge.
 * Zero external audio files.
 * Four independent mixer channels:
 * - Master: overall output ceiling
 * - Ride: steel track roar, speed wind rush, chain lift clacks, LIM boost, rider screams, cheers, chimes
 * - Weather: continuous rain hiss, howling storm wind gusts, rolling thunder
 * - Music: gentle evolving alpine synth pad & pulse bed
 */
export class CoasterAudio {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private rideGain: GainNode | null = null;
  private weatherGain: GainNode | null = null;
  private musicGain: GainNode | null = null;

  // Ride layers
  private windGain: GainNode | null = null;
  private windFilter: BiquadFilterNode | null = null;
  private windHowlGainA: GainNode | null = null;
  private windHowlFilterA: BiquadFilterNode | null = null;
  private windHowlGainB: GainNode | null = null;
  private windHowlFilterB: BiquadFilterNode | null = null;
  private squeakOsc1: OscillatorNode | null = null;
  private squeakOsc2: OscillatorNode | null = null;
  private squeakOscFilter: BiquadFilterNode | null = null;
  private squeakToneGain: GainNode | null = null;
  private squeakNoiseFilter: BiquadFilterNode | null = null;
  private squeakNoiseGain: GainNode | null = null;
  private rumbleGain: GainNode | null = null;
  private rumbleFilter: BiquadFilterNode | null = null;
  private boostOsc: OscillatorNode | null = null;
  private boostGain: GainNode | null = null;
  private latestGust = 0;

  // Weather layers
  private rainGain: GainNode | null = null;
  private rainFilter: BiquadFilterNode | null = null;
  private gustGain: GainNode | null = null;
  private gustFilter: BiquadFilterNode | null = null;
  private pinkBuffer: AudioBuffer | null = null;
  private whiteBuffer: AudioBuffer | null = null;

  // Subtle synth soundtrack state
  private musicTimer: number | null = null;
  private musicChordIdx = 0;

  private mix: AudioMix = { ...DEFAULT_AUDIO_MIX };
  private muted = false;
  private initialized = false;
  private clackAccum = 0;
  private screamCooldown = 0;
  private dropletAccum = 0;

  public isMuted(): boolean {
    return this.muted;
  }

  public getMix(): AudioMix {
    return { ...this.mix };
  }

  public setMix(next: AudioMix): void {
    this.mix = {
      master: Math.max(0, Math.min(1, next.master)),
      ride: Math.max(0, Math.min(1, next.ride)),
      weather: Math.max(0, Math.min(1, next.weather)),
      music: Math.max(0, Math.min(1, next.music)),
    };
    this.applyMixGains();
  }

  private applyMixGains(): void {
    if (!this.ctx || !this.masterGain || !this.rideGain || !this.weatherGain || !this.musicGain) {
      return;
    }
    const now = this.ctx.currentTime;
    const masterLevel = this.muted ? 0 : this.mix.master * 0.52;
    this.masterGain.gain.setTargetAtTime(masterLevel, now, 0.04);
    this.rideGain.gain.setTargetAtTime(this.mix.ride, now, 0.04);
    this.weatherGain.gain.setTargetAtTime(this.mix.weather, now, 0.05);
    this.musicGain.gain.setTargetAtTime(this.mix.music * 0.24, now, 0.08);
  }

  public unlock(): void {
    const ua = (navigator as unknown as { userActivation?: { hasBeenActive: boolean } }).userActivation;
    if (ua && !ua.hasBeenActive) return;
    if (this.initialized) {
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return;
    }
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();

      // Master + sub-buses
      this.masterGain = this.ctx.createGain();
      this.masterGain.connect(this.ctx.destination);

      this.rideGain = this.ctx.createGain();
      this.rideGain.connect(this.masterGain);

      this.weatherGain = this.ctx.createGain();
      this.weatherGain.connect(this.masterGain);

      this.musicGain = this.ctx.createGain();
      this.musicGain.connect(this.masterGain);

      this.applyMixGains();

      // Shared white & pink noise buffers
      const bufferSize = this.ctx.sampleRate * 2.5;
      this.whiteBuffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
      const wData = this.whiteBuffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        wData[i] = Math.random() * 2 - 1;
      }

      this.pinkBuffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
      const pData = this.pinkBuffer.getChannelData(0);
      let b0 = 0;
      let b1 = 0;
      let b2 = 0;
      let b3 = 0;
      let b4 = 0;
      let b5 = 0;
      let b6 = 0;
      for (let i = 0; i < bufferSize; i++) {
        const white = wData[i];
        b0 = 0.99886 * b0 + white * 0.0555179;
        b1 = 0.99332 * b1 + white * 0.0750759;
        b2 = 0.96900 * b2 + white * 0.1538520;
        b3 = 0.86650 * b3 + white * 0.3104856;
        b4 = 0.55000 * b4 + white * 0.5329522;
        b5 = -0.7616 * b5 - white * 0.0168980;
        pData[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.065;
        b6 = white * 0.115926;
      }

      // 1. Speed wind rush (Ride bus)
      const windSource = this.ctx.createBufferSource();
      windSource.buffer = this.whiteBuffer;
      windSource.loop = true;
      this.windFilter = this.ctx.createBiquadFilter();
      this.windFilter.type = 'bandpass';
      this.windFilter.frequency.value = 320;
      this.windFilter.Q.value = 0.7;
      this.windGain = this.ctx.createGain();
      this.windGain.gain.value = 0;
      windSource.connect(this.windFilter);
      this.windFilter.connect(this.windGain);
      this.windGain.connect(this.rideGain);
      windSource.start();

      // 2. Track steel rumble (Ride bus)
      const rumbleSource = this.ctx.createBufferSource();
      rumbleSource.buffer = this.whiteBuffer;
      rumbleSource.loop = true;
      this.rumbleFilter = this.ctx.createBiquadFilter();
      this.rumbleFilter.type = 'lowpass';
      this.rumbleFilter.frequency.value = 140;
      this.rumbleFilter.Q.value = 2.6;
      this.rumbleGain = this.ctx.createGain();
      this.rumbleGain.gain.value = 0;
      rumbleSource.connect(this.rumbleFilter);
      this.rumbleFilter.connect(this.rumbleGain);
      this.rumbleGain.connect(this.rideGain);
      rumbleSource.start();

      // 3. Magnetic LIM / player boost hum (Ride bus)
      this.boostOsc = this.ctx.createOscillator();
      this.boostOsc.type = 'sawtooth';
      this.boostOsc.frequency.value = 95;
      const boostFilter = this.ctx.createBiquadFilter();
      boostFilter.type = 'lowpass';
      boostFilter.frequency.value = 420;
      this.boostGain = this.ctx.createGain();
      this.boostGain.gain.value = 0;
      this.boostOsc.connect(boostFilter);
      boostFilter.connect(this.boostGain);
      this.boostGain.connect(this.rideGain);
      this.boostOsc.start();

      // 3b. Dual-band resonant speed wind howl (Ride bus)
      const howlSrcA = this.ctx.createBufferSource();
      howlSrcA.buffer = this.pinkBuffer;
      howlSrcA.loop = true;
      this.windHowlFilterA = this.ctx.createBiquadFilter();
      this.windHowlFilterA.type = 'bandpass';
      this.windHowlFilterA.frequency.value = 340;
      this.windHowlFilterA.Q.value = 5.8;
      this.windHowlGainA = this.ctx.createGain();
      this.windHowlGainA.gain.value = 0;
      howlSrcA.connect(this.windHowlFilterA);
      this.windHowlFilterA.connect(this.windHowlGainA);
      this.windHowlGainA.connect(this.rideGain);
      howlSrcA.start();

      const howlSrcB = this.ctx.createBufferSource();
      howlSrcB.buffer = this.pinkBuffer;
      howlSrcB.loop = true;
      this.windHowlFilterB = this.ctx.createBiquadFilter();
      this.windHowlFilterB.type = 'bandpass';
      this.windHowlFilterB.frequency.value = 720;
      this.windHowlFilterB.Q.value = 8.2;
      this.windHowlGainB = this.ctx.createGain();
      this.windHowlGainB.gain.value = 0;
      howlSrcB.connect(this.windHowlFilterB);
      this.windHowlFilterB.connect(this.windHowlGainB);
      this.windHowlGainB.connect(this.rideGain);
      howlSrcB.start();

      // 3c. Squeaking steel rail / wheel-flange friction nodes (Ride bus)
      this.squeakOscFilter = this.ctx.createBiquadFilter();
      this.squeakOscFilter.type = 'bandpass';
      this.squeakOscFilter.frequency.value = 2150;
      this.squeakOscFilter.Q.value = 5.5;
      this.squeakToneGain = this.ctx.createGain();
      this.squeakToneGain.gain.value = 0;

      this.squeakOsc1 = this.ctx.createOscillator();
      this.squeakOsc1.type = 'triangle';
      this.squeakOsc1.frequency.value = 2150;

      this.squeakOsc2 = this.ctx.createOscillator();
      this.squeakOsc2.type = 'sawtooth';
      this.squeakOsc2.frequency.value = 3200;
      const partialGain = this.ctx.createGain();
      partialGain.gain.value = 0.36;

      this.squeakOsc1.connect(this.squeakOscFilter);
      this.squeakOsc2.connect(partialGain);
      partialGain.connect(this.squeakOscFilter);
      this.squeakOscFilter.connect(this.squeakToneGain);
      this.squeakToneGain.connect(this.rideGain);
      this.squeakOsc1.start();
      this.squeakOsc2.start();

      const squeakNoiseSrc = this.ctx.createBufferSource();
      squeakNoiseSrc.buffer = this.whiteBuffer;
      squeakNoiseSrc.loop = true;
      this.squeakNoiseFilter = this.ctx.createBiquadFilter();
      this.squeakNoiseFilter.type = 'bandpass';
      this.squeakNoiseFilter.frequency.value = 2100;
      this.squeakNoiseFilter.Q.value = 14;
      this.squeakNoiseGain = this.ctx.createGain();
      this.squeakNoiseGain.gain.value = 0;
      squeakNoiseSrc.connect(this.squeakNoiseFilter);
      this.squeakNoiseFilter.connect(this.squeakNoiseGain);
      this.squeakNoiseGain.connect(this.rideGain);
      squeakNoiseSrc.start();

      // 4. Rain hiss (Weather bus)
      const rainSource = this.ctx.createBufferSource();
      rainSource.buffer = this.pinkBuffer;
      rainSource.loop = true;
      this.rainFilter = this.ctx.createBiquadFilter();
      this.rainFilter.type = 'highpass';
      this.rainFilter.frequency.value = 780;
      this.rainFilter.Q.value = 0.5;
      this.rainGain = this.ctx.createGain();
      this.rainGain.gain.value = 0;
      rainSource.connect(this.rainFilter);
      this.rainFilter.connect(this.rainGain);
      this.rainGain.connect(this.weatherGain);
      rainSource.start();

      // 5. Storm wind gust / alpine howl (Weather bus)
      const gustSource = this.ctx.createBufferSource();
      gustSource.buffer = this.pinkBuffer;
      gustSource.loop = true;
      this.gustFilter = this.ctx.createBiquadFilter();
      this.gustFilter.type = 'bandpass';
      this.gustFilter.frequency.value = 260;
      this.gustFilter.Q.value = 2.8;
      this.gustGain = this.ctx.createGain();
      this.gustGain.gain.value = 0;
      gustSource.connect(this.gustFilter);
      this.gustFilter.connect(this.gustGain);
      this.gustGain.connect(this.weatherGain);
      gustSource.start();

      // 6. Start gentle evolving alpine synth bed (Music bus)
      this.startMusicBed();

      this.initialized = true;
    } catch {
      // Silently disable audio if browser blocks AudioContext
    }
  }

  private startMusicBed(): void {
    if (this.musicTimer !== null) return;
    // Warm sunlit alpine chord progression (Fmaj9, Dm9, Bbmaj7, C6/9)
    const chords: number[][] = [
      [174.61, 220.0, 261.63, 329.63, 392.0],
      [146.83, 220.0, 261.63, 329.63, 349.23],
      [116.54, 174.61, 220.0, 293.66, 349.23],
      [130.81, 196.0, 220.0, 293.66, 392.0],
    ];

    const triggerChord = () => {
      if (!this.ctx || !this.musicGain || this.muted || this.mix.music <= 0.01) return;
      if (this.ctx.state !== 'running') return;
      const now = this.ctx.currentTime;
      const notes = chords[this.musicChordIdx % chords.length];
      this.musicChordIdx += 1;

      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(620, now);
      filter.frequency.exponentialRampToValueAtTime(1180, now + 1.8);
      filter.frequency.exponentialRampToValueAtTime(480, now + 4.4);
      filter.connect(this.musicGain);

      notes.forEach((freq, i) => {
        if (!this.ctx) return;
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = i === 0 ? 'triangle' : 'sine';
        osc.frequency.setValueAtTime(freq, now);
        // Subtle detuned shimmer for upper voices
        osc.detune.setValueAtTime((i % 2 === 0 ? 1 : -1) * 4, now);
        g.gain.setValueAtTime(0.0008, now);
        g.gain.linearRampToValueAtTime(i === 0 ? 0.14 : 0.075, now + 1.2);
        g.gain.exponentialRampToValueAtTime(0.0008, now + 4.6);
        osc.connect(g);
        g.connect(filter);
        osc.start(now);
        osc.stop(now + 4.7);
      });

      // Soft plucked alpine chime pulse
      [0, 1.05, 2.1, 3.15].forEach((offset, idx) => {
        if (!this.ctx || !this.musicGain) return;
        const noteFreq = notes[(idx + 2) % notes.length] * 2;
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(noteFreq, now + offset);
        g.gain.setValueAtTime(0.0005, now + offset);
        g.gain.linearRampToValueAtTime(0.045, now + offset + 0.025);
        g.gain.exponentialRampToValueAtTime(0.0005, now + offset + 0.95);
        osc.connect(g);
        g.connect(this.musicGain);
        osc.start(now + offset);
        osc.stop(now + offset + 1.0);
      });
    };

    triggerChord();
    this.musicTimer = window.setInterval(triggerChord, 4200);
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    this.applyMixGains();
  }

  public toggleMute(): boolean {
    this.setMuted(!this.muted);
    return this.muted;
  }

  public silenceLoops(): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    this.windGain?.gain.setTargetAtTime(0, now, 0.08);
    this.windHowlGainA?.gain.setTargetAtTime(0, now, 0.09);
    this.windHowlGainB?.gain.setTargetAtTime(0, now, 0.09);
    this.squeakToneGain?.gain.setTargetAtTime(0, now, 0.06);
    this.squeakNoiseGain?.gain.setTargetAtTime(0, now, 0.06);
    this.rumbleGain?.gain.setTargetAtTime(0, now, 0.08);
    this.boostGain?.gain.setTargetAtTime(0, now, 0.06);
  }

  public updateWeather(weather: WeatherMode, gustStrength: number, dt: number): void {
    this.latestGust = gustStrength;
    if (!this.initialized || !this.ctx || !this.rainGain || !this.gustGain || !this.gustFilter) {
      return;
    }
    const now = this.ctx.currentTime;
    const absGust = Math.min(1, Math.abs(gustStrength));

    if (this.muted || weather === 'clear') {
      this.rainGain.gain.setTargetAtTime(0, now, 0.25);
      this.gustGain.gain.setTargetAtTime(0, now, 0.25);
      return;
    }

    if (weather === 'rainstorm') {
      this.rainGain.gain.setTargetAtTime(0.55 + absGust * 0.2, now, 0.2);
      if (this.rainFilter) {
        this.rainFilter.frequency.setTargetAtTime(720 + absGust * 420, now, 0.2);
      }
      this.gustGain.gain.setTargetAtTime(0.16 + absGust * 0.28, now, 0.16);
      this.gustFilter.frequency.setTargetAtTime(220 + absGust * 340, now, 0.2);

      // Subtle close-up raindrop patters
      this.dropletAccum += dt * (4.5 + absGust * 3);
      if (this.dropletAccum >= 1) {
        this.dropletAccum -= 1;
        this.playRainDroplet();
      }
    } else {
      // Snowstorm: crisp whistling alpine wind howl, muted soft air hiss
      this.rainGain.gain.setTargetAtTime(0.08 + absGust * 0.08, now, 0.3);
      if (this.rainFilter) {
        this.rainFilter.frequency.setTargetAtTime(1650 + absGust * 500, now, 0.3);
      }
      this.gustGain.gain.setTargetAtTime(0.28 + absGust * 0.42, now, 0.18);
      this.gustFilter.frequency.setTargetAtTime(290 + absGust * 480, now, 0.25);
    }
  }

  private playRainDroplet(): void {
    if (!this.ctx || !this.weatherGain || this.muted || this.mix.weather <= 0.01) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    const f = 1400 + Math.random() * 1800;
    osc.frequency.setValueAtTime(f, now);
    osc.frequency.exponentialRampToValueAtTime(f * 0.65, now + 0.028);
    g.gain.setValueAtTime(0.022, now);
    g.gain.exponentialRampToValueAtTime(0.0005, now + 0.035);
    osc.connect(g);
    g.connect(this.weatherGain);
    osc.start(now);
    osc.stop(now + 0.04);
  }

  public playThunder(distanceFactor = 0.6): void {
    if (!this.ctx || !this.weatherGain || !this.pinkBuffer || this.muted) return;
    const now = this.ctx.currentTime;
    const d = Math.max(0.25, Math.min(1, distanceFactor));

    // Distant electric crackle burst
    const crack = this.ctx.createBufferSource();
    crack.buffer = this.pinkBuffer;
    const crackFilter = this.ctx.createBiquadFilter();
    crackFilter.type = 'bandpass';
    crackFilter.frequency.setValueAtTime(520 + d * 400, now);
    crackFilter.Q.value = 1.2;
    const crackGain = this.ctx.createGain();
    crackGain.gain.setValueAtTime(0.001, now);
    crackGain.gain.linearRampToValueAtTime(0.52 * d, now + 0.04);
    crackGain.gain.exponentialRampToValueAtTime(0.002, now + 0.85);
    crack.connect(crackFilter);
    crackFilter.connect(crackGain);
    crackGain.connect(this.weatherGain);
    crack.start(now);
    crack.stop(now + 0.9);

    // Long rolling deep thunder rumble
    const rumble = this.ctx.createBufferSource();
    rumble.buffer = this.pinkBuffer;
    const rumbleFilter = this.ctx.createBiquadFilter();
    rumbleFilter.type = 'lowpass';
    rumbleFilter.frequency.setValueAtTime(145, now);
    rumbleFilter.frequency.exponentialRampToValueAtTime(58, now + 3.2);
    const rumbleGain = this.ctx.createGain();
    rumbleGain.gain.setValueAtTime(0.001, now);
    rumbleGain.gain.linearRampToValueAtTime(1.15 * d, now + 0.18);
    rumbleGain.gain.setValueAtTime(0.85 * d, now + 0.55);
    rumbleGain.gain.exponentialRampToValueAtTime(0.001, now + 3.6);
    rumble.connect(rumbleFilter);
    rumbleFilter.connect(rumbleGain);
    rumbleGain.connect(this.weatherGain);
    rumble.start(now);
    rumble.stop(now + 3.7);
  }

  public updateRide(
    active: boolean,
    speedMs: number,
    segmentType: SegmentType,
    boosting: boolean,
    braking: boolean,
    tangentY: number,
    verticalG: number,
    dt: number,
    lateralG = 0,
    weather: WeatherMode = 'clear'
  ): void {
    if (
      !this.initialized ||
      !this.ctx ||
      !this.windGain ||
      !this.windFilter ||
      !this.rumbleGain ||
      !this.rumbleFilter ||
      !this.boostGain ||
      !this.boostOsc
    ) {
      return;
    }
    if (!active || this.muted) {
      this.silenceLoops();
      return;
    }

    const now = this.ctx.currentTime;
    const norm = Math.max(0, Math.min(1, speedMs / 46));

    // Speed-reactive wind rush + dual-band resonant howling
    const wind = computeWindHowlParams(speedMs, this.latestGust, weather, now);
    this.windGain.gain.setTargetAtTime(wind.rushGain, now, 0.07);
    this.windFilter.frequency.setTargetAtTime(wind.rushFreq, now, 0.08);
    if (this.windHowlGainA && this.windHowlFilterA) {
      this.windHowlGainA.gain.setTargetAtTime(wind.howlGainA, now, 0.09);
      this.windHowlFilterA.frequency.setTargetAtTime(wind.howlFreqA, now, 0.11);
      this.windHowlFilterA.Q.setTargetAtTime(wind.howlQA, now, 0.14);
    }
    if (this.windHowlGainB && this.windHowlFilterB) {
      this.windHowlGainB.gain.setTargetAtTime(wind.howlGainB, now, 0.1);
      this.windHowlFilterB.frequency.setTargetAtTime(wind.howlFreqB, now, 0.12);
      this.windHowlFilterB.Q.setTargetAtTime(wind.howlQB, now, 0.14);
    }

    // Squeaking steel wheel-flange & brake friction resonance
    const squeak = computeRailSqueakParams(
      speedMs,
      lateralG,
      verticalG,
      segmentType,
      braking,
      weather,
      now
    );
    if (
      this.squeakToneGain &&
      this.squeakNoiseGain &&
      this.squeakOsc1 &&
      this.squeakOsc2 &&
      this.squeakOscFilter &&
      this.squeakNoiseFilter
    ) {
      this.squeakToneGain.gain.setTargetAtTime(squeak.toneGain, now, 0.045);
      this.squeakNoiseGain.gain.setTargetAtTime(squeak.noiseGain, now, 0.05);
      if (squeak.active) {
        this.squeakOsc1.frequency.setTargetAtTime(squeak.freq1, now, 0.05);
        this.squeakOsc2.frequency.setTargetAtTime(squeak.freq2, now, 0.05);
        this.squeakOscFilter.frequency.setTargetAtTime(squeak.filterFreq, now, 0.06);
        this.squeakNoiseFilter.frequency.setTargetAtTime(squeak.filterFreq, now, 0.06);
        this.squeakNoiseFilter.Q.setTargetAtTime(squeak.noiseQ, now, 0.1);
      }
    }

    // Metallic track roar
    const brakeRasp = braking ? 0.14 : 0;
    this.rumbleGain.gain.setTargetAtTime(0.02 + norm * 0.22 + brakeRasp, now, 0.07);
    this.rumbleFilter.frequency.setTargetAtTime(95 + norm * 230 + (braking ? 360 : 0), now, 0.08);

    // Magnetic boost turbine hum
    const boostTarget = boosting || segmentType === 'boost' ? 0.11 : 0;
    this.boostGain.gain.setTargetAtTime(boostTarget, now, 0.05);
    this.boostOsc.frequency.setTargetAtTime(88 + norm * 190 + (boosting ? 60 : 0), now, 0.08);

    // Chain-lift anti-rollback clack-clack
    if (segmentType === 'lift') {
      this.clackAccum += dt * Math.max(2.2, speedMs * 0.36);
      if (this.clackAccum >= 1) {
        this.clackAccum -= 1;
        this.playLiftClack();
      }
    } else {
      this.clackAccum = 0;
    }

    // Rider scream trigger on steep high-speed drops or ejector airtime crests
    if (this.screamCooldown > 0) {
      this.screamCooldown = Math.max(0, this.screamCooldown - dt);
    } else if (
      segmentType !== 'station' &&
      segmentType !== 'lift' &&
      ((tangentY < -0.44 && speedMs > 19) || (verticalG < -0.18 && speedMs > 18))
    ) {
      this.screamCooldown = 4.6 + Math.random() * 1.4;
      const intensity = Math.min(1, 0.55 + Math.max(0, -tangentY) * 0.65);
      this.playRiderScream(intensity);
    }
  }

  /**
   * Multi-voice formant-filtered procedural rider screams/whoops during big drops.
   */
  public playRiderScream(intensity = 0.8): void {
    if (!this.ctx || !this.rideGain || this.muted || this.mix.ride <= 0.01) return;
    const now = this.ctx.currentTime;
    const voices = [
      { base: 520 + Math.random() * 140, delay: 0, dur: 1.25, vol: 0.055 },
      { base: 690 + Math.random() * 160, delay: 0.08, dur: 1.05, vol: 0.048 },
      { base: 430 + Math.random() * 90, delay: 0.14, dur: 1.15, vol: 0.04 },
    ];

    voices.forEach((v) => {
      if (!this.ctx || !this.rideGain) return;
      const t0 = now + v.delay;
      const osc = this.ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(v.base * 0.88, t0);
      osc.frequency.exponentialRampToValueAtTime(v.base * 1.42, t0 + v.dur * 0.3);
      osc.frequency.exponentialRampToValueAtTime(v.base * 0.94, t0 + v.dur);

      // Subtle excited vibrato
      const lfo = this.ctx.createOscillator();
      const lfoGain = this.ctx.createGain();
      lfo.frequency.value = 6.2 + Math.random() * 1.8;
      lfoGain.gain.value = 18;
      lfo.connect(lfoGain);
      lfoGain.connect(osc.frequency);

      // Vocal formant bandpass ("WOOOAAAH!")
      const formant = this.ctx.createBiquadFilter();
      formant.type = 'bandpass';
      formant.Q.value = 3.2;
      formant.frequency.setValueAtTime(780, t0);
      formant.frequency.exponentialRampToValueAtTime(1750, t0 + v.dur * 0.32);
      formant.frequency.exponentialRampToValueAtTime(980, t0 + v.dur);

      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.0005, t0);
      g.gain.linearRampToValueAtTime(v.vol * intensity, t0 + 0.11);
      g.gain.setValueAtTime(v.vol * intensity * 0.85, t0 + v.dur * 0.55);
      g.gain.exponentialRampToValueAtTime(0.0005, t0 + v.dur);

      osc.connect(formant);
      formant.connect(g);
      g.connect(this.rideGain);

      osc.start(t0);
      lfo.start(t0);
      osc.stop(t0 + v.dur + 0.05);
      lfo.stop(t0 + v.dur + 0.05);
    });
  }

  /**
   * Joyful station crowd cheering + applause burst when completing a lap.
   */
  public playCrowdCheers(): void {
    if (!this.ctx || !this.rideGain || !this.pinkBuffer || this.muted || this.mix.ride <= 0.01) {
      return;
    }
    const now = this.ctx.currentTime;

    // Warm cheering applause bed (modulated pink noise swells)
    const applause = this.ctx.createBufferSource();
    applause.buffer = this.pinkBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(1250, now);
    bp.Q.value = 0.85;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.45, now + 0.22);
    g.gain.setValueAtTime(0.36, now + 1.0);
    g.gain.exponentialRampToValueAtTime(0.001, now + 2.45);
    applause.connect(bp);
    bp.connect(g);
    g.connect(this.rideGain);
    applause.start(now);
    applause.stop(now + 2.55);

    // Excited crowd "WOO-HOO!" vocal rises
    [0.05, 0.22, 0.44].forEach((offset, idx) => {
      if (!this.ctx || !this.rideGain) return;
      const t0 = now + offset;
      const osc = this.ctx.createOscillator();
      osc.type = 'triangle';
      const base = idx === 1 ? 660 : idx === 2 ? 580 : 495;
      osc.frequency.setValueAtTime(base * 0.82, t0);
      osc.frequency.exponentialRampToValueAtTime(base * 1.48, t0 + 0.28);
      osc.frequency.exponentialRampToValueAtTime(base * 1.15, t0 + 0.62);

      const f = this.ctx.createBiquadFilter();
      f.type = 'bandpass';
      f.frequency.setValueAtTime(1100, t0);
      f.frequency.exponentialRampToValueAtTime(1800, t0 + 0.3);
      f.Q.value = 2.6;

      const vg = this.ctx.createGain();
      vg.gain.setValueAtTime(0.0005, t0);
      vg.gain.linearRampToValueAtTime(0.09, t0 + 0.08);
      vg.gain.exponentialRampToValueAtTime(0.0005, t0 + 0.68);
      osc.connect(f);
      f.connect(vg);
      vg.connect(this.rideGain);
      osc.start(t0);
      osc.stop(t0 + 0.72);
    });
  }

  private playLiftClack(): void {
    if (!this.ctx || !this.rideGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    const base = 195 + (Math.random() - 0.5) * 24;
    osc.frequency.setValueAtTime(base, now);
    osc.frequency.exponentialRampToValueAtTime(72, now + 0.032);
    g.gain.setValueAtTime(0.09, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.04);
    osc.connect(g);
    g.connect(this.rideGain);
    osc.start(now);
    osc.stop(now + 0.045);
  }

  public playRingChime(combo: number): void {
    if (!this.ctx || !this.rideGain || this.muted) return;
    const now = this.ctx.currentTime;
    const scale = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5];
    const root = scale[Math.min(scale.length - 1, Math.max(0, combo - 1))];
    [1, 1.25, 1.5].forEach((mult, idx) => {
      if (!this.ctx || !this.rideGain) return;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(root * mult, now + idx * 0.045);
      g.gain.setValueAtTime(0.001, now + idx * 0.045);
      g.gain.linearRampToValueAtTime(0.11 / (idx + 1), now + idx * 0.045 + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0008, now + idx * 0.045 + 0.55);
      osc.connect(g);
      g.connect(this.rideGain);
      osc.start(now + idx * 0.045);
      osc.stop(now + idx * 0.045 + 0.6);
    });
  }

  public playLapComplete(): void {
    if (!this.ctx || !this.rideGain || this.muted) return;
    const now = this.ctx.currentTime;
    [523.25, 659.25, 783.99, 1046.5].forEach((freq, i) => {
      if (!this.ctx || !this.rideGain) return;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'triangle';
      const t0 = now + i * 0.09;
      osc.frequency.setValueAtTime(freq, t0);
      g.gain.setValueAtTime(0.001, t0);
      g.gain.linearRampToValueAtTime(0.14, t0 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.72);
      osc.connect(g);
      g.connect(this.rideGain);
      osc.start(t0);
      osc.stop(t0 + 0.75);
    });
    this.playCrowdCheers();
  }

  public playBuilderSnap(high = true): void {
    if (!this.ctx || !this.rideGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(high ? 460 : 280, now);
    osc.frequency.exponentialRampToValueAtTime(high ? 680 : 180, now + 0.055);
    g.gain.setValueAtTime(0.11, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.065);
    osc.connect(g);
    g.connect(this.rideGain);
    osc.start(now);
    osc.stop(now + 0.07);
  }

  public dispose(): void {
    if (this.musicTimer !== null) {
      clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
    }
    this.initialized = false;
  }
}

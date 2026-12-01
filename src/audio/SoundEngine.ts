import type { SimulationState } from '../sim/types';

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

/**
 * Procedural Web Audio API soundscape for Indian Railways WAP-7:
 * 1. 3-phase IGBT traction motor whine (pitch + gain scaled with speed & notch)
 * 2. Rhythmic 13m rail-joint clatter ("da-dum, da-dum") + rolling bed rumble
 * 3. Dual-tone air horn (Space)
 * 4. Filtered white-noise air brake pipe hiss on BP apply/release
 */
export class SoundEngine {
  private ctx: AudioContext | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private masterGain: GainNode | null = null;
  private muted = false;

  // 1. WAP-7 3-phase IGBT traction motor nodes
  private motorGain: GainNode | null = null;
  private motorOsc1: OscillatorNode | null = null;
  private motorOsc2: OscillatorNode | null = null;
  private inverterOsc: OscillatorNode | null = null;
  private motorFilter: BiquadFilterNode | null = null;

  // 2. Rolling noise + rail-joint clatter
  private noiseBuffer: AudioBuffer | null = null;
  private rollGain: GainNode | null = null;
  private rollFilter: BiquadFilterNode | null = null;
  private lastJointIndex = 0;

  // 3. Dual-tone horn
  private hornGain: GainNode | null = null;
  private hornActive = false;

  // 4. Air brake hiss
  private brakeHissGain: GainNode | null = null;
  private prevBrakePipe = 5.0;
  private prevEmergency = false;

  /**
   * Unlocks/initializes AudioContext safely on first user gesture (keypress or click).
   */
  public unlock(): void {
    if (typeof window === 'undefined') return;

    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;

      this.ctx = new AudioCtx();
      this.setupGraph(this.ctx);
    }

    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.ctx && this.masterGain) {
      const now = this.ctx.currentTime;
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.75, now, 0.04);
    }
  }

  public toggleMute(): boolean {
    this.setMuted(!this.muted);
    return this.muted;
  }

  private setupGraph(ctx: AudioContext): void {
    // Master compressor + gain to prevent clipping across layered channels
    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = -14;
    compressor.knee.value = 18;
    compressor.ratio.value = 4;
    this.compressor = compressor;

    this.masterGain = ctx.createGain();
    this.masterGain.gain.value = this.muted ? 0 : 0.75;
    compressor.connect(this.masterGain);
    this.masterGain.connect(ctx.destination);

    // Shared 2-second white noise buffer for track rumble, clatter, and air brake hiss
    const sampleRate = ctx.sampleRate;
    const bufLen = sampleRate * 2;
    this.noiseBuffer = ctx.createBuffer(1, bufLen, sampleRate);
    const data = this.noiseBuffer.getChannelData(0);
    for (let i = 0; i < bufLen; i++) {
      data[i] = Math.random() * 2 - 1;
    }

    // --- 1. WAP-7 3-Phase IGBT Traction Motor Whine ---
    this.motorFilter = ctx.createBiquadFilter();
    this.motorFilter.type = 'lowpass';
    this.motorFilter.frequency.value = 950;
    this.motorFilter.Q.value = 1.6;

    this.motorGain = ctx.createGain();
    this.motorGain.gain.value = 0;

    this.motorOsc1 = ctx.createOscillator();
    this.motorOsc1.type = 'sawtooth';
    this.motorOsc1.frequency.value = 90;

    this.motorOsc2 = ctx.createOscillator();
    this.motorOsc2.type = 'triangle';
    this.motorOsc2.frequency.value = 180;

    this.inverterOsc = ctx.createOscillator();
    this.inverterOsc.type = 'sine';
    this.inverterOsc.frequency.value = 720;

    const osc1Gain = ctx.createGain();
    osc1Gain.gain.value = 0.45;
    const osc2Gain = ctx.createGain();
    osc2Gain.gain.value = 0.35;
    const invGain = ctx.createGain();
    invGain.gain.value = 0.14;

    this.motorOsc1.connect(osc1Gain);
    this.motorOsc2.connect(osc2Gain);
    this.inverterOsc.connect(invGain);
    osc1Gain.connect(this.motorFilter);
    osc2Gain.connect(this.motorFilter);
    invGain.connect(this.motorFilter);

    this.motorFilter.connect(this.motorGain);
    this.motorGain.connect(compressor);

    this.motorOsc1.start();
    this.motorOsc2.start();
    this.inverterOsc.start();

    // --- 2. Continuous Track Rolling Rumble ---
    const rollSrc = ctx.createBufferSource();
    rollSrc.buffer = this.noiseBuffer;
    rollSrc.loop = true;

    this.rollFilter = ctx.createBiquadFilter();
    this.rollFilter.type = 'bandpass';
    this.rollFilter.frequency.value = 260;
    this.rollFilter.Q.value = 0.9;

    this.rollGain = ctx.createGain();
    this.rollGain.gain.value = 0;

    rollSrc.connect(this.rollFilter);
    this.rollFilter.connect(this.rollGain);
    this.rollGain.connect(compressor);
    rollSrc.start();

    // --- 3. Indian Railways Dual-Tone Air Horn (E4 + G#4 harmonic brass blend) ---
    const hornFilter = ctx.createBiquadFilter();
    hornFilter.type = 'lowpass';
    hornFilter.frequency.value = 1450;
    hornFilter.Q.value = 1.4;

    this.hornGain = ctx.createGain();
    this.hornGain.gain.value = 0;

    const hornLow = ctx.createOscillator();
    hornLow.type = 'sawtooth';
    hornLow.frequency.value = 329.63; // E4

    const hornHigh = ctx.createOscillator();
    hornHigh.type = 'sawtooth';
    hornHigh.frequency.value = 415.3; // G#4

    const hornLowBody = ctx.createOscillator();
    hornLowBody.type = 'triangle';
    hornLowBody.frequency.value = 164.81; // E3 sub-fundamental warmth

    const hlGain = ctx.createGain();
    hlGain.gain.value = 0.45;
    const hhGain = ctx.createGain();
    hhGain.gain.value = 0.42;
    const hbGain = ctx.createGain();
    hbGain.gain.value = 0.25;

    hornLow.connect(hlGain);
    hornHigh.connect(hhGain);
    hornLowBody.connect(hbGain);
    hlGain.connect(hornFilter);
    hhGain.connect(hornFilter);
    hbGain.connect(hornFilter);
    hornFilter.connect(this.hornGain);
    this.hornGain.connect(compressor);

    hornLow.start();
    hornHigh.start();
    hornLowBody.start();

    // --- 4. Air Brake Pneumatic Hiss ---
    const hissSrc = ctx.createBufferSource();
    hissSrc.buffer = this.noiseBuffer;
    hissSrc.loop = true;

    const hissHp = ctx.createBiquadFilter();
    hissHp.type = 'highpass';
    hissHp.frequency.value = 1700;

    const hissBp = ctx.createBiquadFilter();
    hissBp.type = 'bandpass';
    hissBp.frequency.value = 3100;
    hissBp.Q.value = 0.7;

    this.brakeHissGain = ctx.createGain();
    this.brakeHissGain.gain.value = 0;

    hissSrc.connect(hissHp);
    hissHp.connect(hissBp);
    hissBp.connect(this.brakeHissGain);
    this.brakeHissGain.connect(compressor);
    hissSrc.start();
  }

  private triggerRailJointClatter(velocityMs: number, speedNorm: number): void {
    if (!this.ctx || !this.compressor || !this.noiseBuffer || this.muted) return;

    const ctx = this.ctx;
    const now = ctx.currentTime;
    const vol = clamp(0.05 + speedNorm * 0.2, 0.04, 0.25);

    // Classic "da-dum" dual-axle bogie wheel impact over 13m rail joint
    const axleGapS = clamp(2.5 / Math.max(velocityMs, 1), 0.045, 0.28);

    const scheduleTap = (time: number, gainMult: number) => {
      const noise = ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;

      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(620 + speedNorm * 350, time);
      filter.Q.value = 1.8;

      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, time);
      env.gain.linearRampToValueAtTime(vol * gainMult, time + 0.006);
      env.gain.exponentialRampToValueAtTime(0.0001, time + 0.075);

      noise.connect(filter);
      filter.connect(env);
      env.connect(this.compressor!);
      noise.start(time);
      noise.stop(time + 0.085);

      // Low rail-thump body
      const thump = ctx.createOscillator();
      thump.type = 'sine';
      thump.frequency.setValueAtTime(115, time);
      thump.frequency.exponentialRampToValueAtTime(48, time + 0.06);

      const thumpGain = ctx.createGain();
      thumpGain.gain.setValueAtTime(vol * gainMult * 0.6, time);
      thumpGain.gain.exponentialRampToValueAtTime(0.0001, time + 0.065);

      thump.connect(thumpGain);
      thumpGain.connect(this.compressor!);
      thump.start(time);
      thump.stop(time + 0.07);
    };

    scheduleTap(now, 1.0);
    scheduleTap(now + axleGapS, 0.82);
  }

  public update(state: Readonly<SimulationState>, dtSeconds: number): void {
    const speedKmh = state.velocityMs * 3.6;
    const speedNorm = clamp(speedKmh / 130, 0, 1);
    const notchNorm = clamp(state.controls.throttleNotch / 16, 0, 1);

    if (!this.ctx || this.ctx.state !== 'running') {
      this.lastJointIndex = Math.floor(state.positionM / 13);
      this.prevBrakePipe = state.brakePipePressureKgCm2;
      this.prevEmergency = state.controls.emergencyBrake;
      return;
    }

    const ctx = this.ctx;
    const now = ctx.currentTime;

    // 1. Update WAP-7 3-phase IGBT traction motor whine
    if (this.motorOsc1 && this.motorOsc2 && this.inverterOsc && this.motorFilter && this.motorGain) {
      // Iconic rising IGBT whine: base ~88 Hz rising smoothly with speed & notch load
      const fBase = 88 + speedKmh * 3.75 + notchNorm * 28;
      // Subtle asynchronous gear-changing modulation steps around ~25 and ~55 km/h
      const fHarmonic = fBase * 2.004;
      const fCarrier = 680 + speedKmh * 5.8 + notchNorm * 90;

      this.motorOsc1.frequency.setTargetAtTime(fBase, now, 0.06);
      this.motorOsc2.frequency.setTargetAtTime(fHarmonic, now, 0.06);
      this.inverterOsc.frequency.setTargetAtTime(fCarrier, now, 0.06);
      this.motorFilter.frequency.setTargetAtTime(450 + speedNorm * 1400 + notchNorm * 500, now, 0.08);

      const targetMotorGain =
        notchNorm > 0
          ? 0.04 + notchNorm * 0.12 + speedNorm * 0.05
          : speedKmh > 2
          ? 0.025 * speedNorm // quiet coasting traction blower/gear hum
          : 0.0;
      this.motorGain.gain.setTargetAtTime(targetMotorGain, now, 0.08);
    }

    // 2. Update rail rolling bed + 13m joint clatter ("da-dum, da-dum")
    if (this.rollGain && this.rollFilter) {
      const rollTarget = speedKmh > 0.5 ? Math.pow(speedNorm, 1.15) * 0.16 : 0;
      this.rollGain.gain.setTargetAtTime(rollTarget, now, 0.08);
      this.rollFilter.frequency.setTargetAtTime(200 + speedNorm * 420, now, 0.08);
    }

    const jointIndex = Math.floor(state.positionM / 13);
    if (jointIndex !== this.lastJointIndex) {
      this.lastJointIndex = jointIndex;
      if (speedKmh > 1.5) {
        this.triggerRailJointClatter(state.velocityMs, speedNorm);
      }
    }

    // 3. Dual-Tone Horn (Space)
    if (this.hornGain && state.controls.hornActive !== this.hornActive) {
      this.hornActive = state.controls.hornActive;
      this.hornGain.gain.setTargetAtTime(
        this.hornActive ? 0.34 : 0,
        now,
        this.hornActive ? 0.025 : 0.09
      );
    }

    // 4. Air Brake Hiss proportional to brake-pipe pressure change rate
    if (this.brakeHissGain) {
      const dt = Math.max(dtSeconds, 1 / 120);
      const bpDelta = state.brakePipePressureKgCm2 - this.prevBrakePipe;
      const bpRate = Math.abs(bpDelta) / dt; // kg/cm² per second
      const emergencyTriggeredNow = state.controls.emergencyBrake && !this.prevEmergency;

      const targetHiss = emergencyTriggeredNow
        ? 0.28
        : bpRate > 0.03
        ? clamp(bpRate * 0.16, 0.04, 0.24)
        : 0;

      this.brakeHissGain.gain.setTargetAtTime(targetHiss, now, 0.04);
      this.prevBrakePipe = state.brakePipePressureKgCm2;
      this.prevEmergency = state.controls.emergencyBrake;
    }
  }

  public dispose(): void {
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
    this.compressor = null;
    this.masterGain = null;
    this.motorGain = null;
    this.motorOsc1 = null;
    this.motorOsc2 = null;
    this.inverterOsc = null;
    this.motorFilter = null;
    this.noiseBuffer = null;
    this.rollGain = null;
    this.rollFilter = null;
    this.hornGain = null;
    this.brakeHissGain = null;
    this.hornActive = false;
  }
}

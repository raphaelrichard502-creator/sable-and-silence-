/**
 * Unified Web Audio engine for Sable & Silence:
 * - Warm, audible procedural desert wind & singing-dune drone
 * - Server-generated studio voiceover (via /api/tts) decoded into AudioBuffers
 * - Both routed into speakers AND a MediaStreamDestination so downloaded
 *   MP4/WebM Reels contain BOTH the real voiceover and desert soundtrack.
 * - Includes automatic ducking while the narrator is speaking.
 */

export type NarratorVoice = 'Charon' | 'Kore' | 'Puck' | 'Fenrir' | 'Zephyr';
export type ScoreMode = 'ambient' | 'epic';

// Calm, consistent documentary narrator pacing
export const NARRATION_BASE_RATE = 1.06;

export interface NarrationFetchResult {
  buffer: AudioBuffer | null;
  rateLimited: boolean;
  error?: string;
  retryAfterSec?: number;
}

export interface StoryNarrationFetchResult {
  buffer: AudioBuffer | null;
  durationSec: number;
  sceneDurationsSec: number[];
  rateLimited: boolean;
  error?: string;
  retryAfterSec?: number;
}

interface CachedStoryPayload {
  wav: ArrayBuffer;
  durationSec: number;
  sceneDurationsSec: number[];
}

// Shared across player and ExportModal instances so generated clips are never re-fetched
const sharedWavCache = new Map<string, ArrayBuffer>();
const sharedStoryWavCache = new Map<string, CachedStoryPayload>();
const sharedInFlightWavs = new Map<
  string,
  Promise<{ wav: ArrayBuffer | null; rateLimited: boolean; error?: string; retryAfterSec?: number }>
>();
const sharedInFlightStories = new Map<
  string,
  Promise<{
    payload: CachedStoryPayload | null;
    rateLimited: boolean;
    error?: string;
    retryAfterSec?: number;
  }>
>();
let sharedCooldownUntil = 0;
let sharedCooldownMessage = '';

/** Matches speech loudness evenly across clips so no scene jumps quieter or louder. */
function normalizeAudioBuffer(buffer: AudioBuffer, targetRms = 0.11, maxPeak = 0.9): AudioBuffer {
  const data = buffer.getChannelData(0);
  let activeSumSq = 0;
  let activeCount = 0;
  let peak = 0;
  for (let i = 0; i < data.length; i++) {
    const abs = Math.abs(data[i]);
    if (abs > peak) peak = abs;
    if (abs > 0.012) {
      activeSumSq += data[i] * data[i];
      activeCount += 1;
    }
  }
  if (activeCount < 100 || peak < 0.01) return buffer;
  const activeRms = Math.sqrt(activeSumSq / activeCount);
  if (activeRms <= 0.001) return buffer;
  const gain = Math.min(targetRms / activeRms, maxPeak / peak, 2.4);
  if (Math.abs(gain - 1) < 0.04) return buffer;
  for (let ch = 0; ch < buffer.numberOfChannels; ch++) {
    const chData = buffer.getChannelData(ch);
    for (let i = 0; i < chData.length; i++) {
      chData[i] = Math.max(-1, Math.min(1, chData[i] * gain));
    }
  }
  return buffer;
}

function base64ToArrayBuffer(base64: string): ArrayBuffer {
  const binary = atob(base64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

export class DesertAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private limiter: DynamicsCompressorNode | null = null;
  private ambienceGain: GainNode | null = null;
  private voiceGain: GainNode | null = null;
  private mediaDest: MediaStreamAudioDestinationNode | null = null;
  private windFilter: BiquadFilterNode | null = null;
  private windBedGain: GainNode | null = null;
  private droneBus: GainNode | null = null;
  private droneOsc1: OscillatorNode | null = null;
  private droneOsc2: OscillatorNode | null = null;
  private droneOsc3: OscillatorNode | null = null;
  private lfoOsc: OscillatorNode | null = null;
  private activeVoiceSource: AudioBufferSourceNode | null = null;
  private beatNoiseBuffer: AudioBuffer | null = null;
  private epicTimerId: number | null = null;
  private epicStep = 0;
  private scoreMode: ScoreMode = 'ambient';
  private activeToneHz = 110;

  private audioBufferCache = new Map<string, AudioBuffer>();

  private isStarted = false;
  private isPlaying = false;
  private ambienceVolume = 0.58;
  private voiceVolume = 1.65;
  private ambienceMuted = false;
  private voiceMuted = false;
  private isDucking = false;
  private voiceEnabledInExport = true;
  private windIntensity = 1.0;

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume().catch(() => {});
      }
      return this.ctx;
    }

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;

    const ctx = new AudioCtx();

    // Gentle limiter so combined wind + voice stays crisp and loud without clipping
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -6;
    limiter.knee.value = 12;
    limiter.ratio.value = 4;
    limiter.attack.value = 0.005;
    limiter.release.value = 0.12;

    const masterGain = ctx.createGain();
    masterGain.gain.value = 1.0;

    limiter.connect(masterGain);
    masterGain.connect(ctx.destination);

    // Recordable stream destination for WebM / MP4 Reel export
    const mediaDest = ctx.createMediaStreamDestination();
    masterGain.connect(mediaDest);

    // Separate buses for score & narration
    const ambienceGain = ctx.createGain();
    ambienceGain.gain.value = 0;
    ambienceGain.connect(limiter);

    const voiceGain = ctx.createGain();
    voiceGain.gain.value = this.voiceVolume;

    // Gentle broadcast vocal chain: cut low rumble + add crisp speech presence
    const voiceHighpass = ctx.createBiquadFilter();
    voiceHighpass.type = 'highpass';
    voiceHighpass.frequency.value = 85;
    voiceHighpass.Q.value = 0.7;

    const voicePresence = ctx.createBiquadFilter();
    voicePresence.type = 'peaking';
    voicePresence.frequency.value = 3000;
    voicePresence.Q.value = 1.1;
    voicePresence.gain.value = 3.2;

    voiceGain.connect(voiceHighpass);
    voiceHighpass.connect(voicePresence);
    voicePresence.connect(limiter);

    // 1. Audible warm pink-noise desert wind bed
    const bufferSize = ctx.sampleRate * 4;
    const noiseBuffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    for (let i = 0; i < bufferSize; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.997 * b0 + white * 0.029;
      b1 = 0.985 * b1 + white * 0.032;
      b2 = 0.950 * b2 + white * 0.048;
      data[i] = (b0 + b1 + b2 + white * 0.03) * 0.65;
    }
    const noiseSource = ctx.createBufferSource();
    noiseSource.buffer = noiseBuffer;
    noiseSource.loop = true;

    const windFilter = ctx.createBiquadFilter();
    windFilter.type = 'bandpass';
    windFilter.frequency.value = 460;
    windFilter.Q.value = 0.7;

    const windBedGain = ctx.createGain();
    windBedGain.gain.value = this.scoreMode === 'epic' ? 0.08 : 0.55;

    const lfoOsc = ctx.createOscillator();
    const lfoGain = ctx.createGain();
    lfoOsc.type = 'sine';
    lfoOsc.frequency.value = 0.09;
    lfoGain.gain.value = 210;
    lfoOsc.connect(lfoGain);
    lfoGain.connect(windFilter.frequency);

    noiseSource.connect(windFilter);
    windFilter.connect(windBedGain);
    windBedGain.connect(ambienceGain);

    // 2. Warm singing-dune chord audible even on laptop/phone speakers
    const droneBus = ctx.createGain();
    droneBus.gain.value = 0.28;

    const droneFilter = ctx.createBiquadFilter();
    droneFilter.type = 'lowpass';
    droneFilter.frequency.value = 720;
    droneFilter.Q.value = 1.0;

    const droneOsc1 = ctx.createOscillator();
    droneOsc1.type = 'sine';
    droneOsc1.frequency.value = 110; // Fundamental

    const droneOsc2 = ctx.createOscillator();
    droneOsc2.type = 'triangle';
    droneOsc2.frequency.value = 164.81; // Fifth

    const droneOsc3 = ctx.createOscillator();
    droneOsc3.type = 'sine';
    droneOsc3.frequency.value = 220; // Octave (clearly audible on small speakers)

    const osc3Gain = ctx.createGain();
    osc3Gain.gain.value = 0.45;

    droneOsc1.connect(droneFilter);
    droneOsc2.connect(droneFilter);
    droneOsc3.connect(osc3Gain);
    osc3Gain.connect(droneFilter);
    droneFilter.connect(droneBus);
    droneBus.connect(ambienceGain);

    noiseSource.start();
    lfoOsc.start();
    droneOsc1.start();
    droneOsc2.start();
    droneOsc3.start();

    // Short burst noise buffer for taiko crack, rim ticks, and impact whooshes
    const beatLen = Math.floor(ctx.sampleRate * 0.45);
    const beatNoiseBuffer = ctx.createBuffer(1, beatLen, ctx.sampleRate);
    const bData = beatNoiseBuffer.getChannelData(0);
    for (let i = 0; i < beatLen; i++) {
      bData[i] = Math.random() * 2 - 1;
    }

    this.ctx = ctx;
    this.limiter = limiter;
    this.masterGain = masterGain;
    this.ambienceGain = ambienceGain;
    this.voiceGain = voiceGain;
    this.mediaDest = mediaDest;
    this.windFilter = windFilter;
    this.windBedGain = windBedGain;
    this.droneBus = droneBus;
    this.droneOsc1 = droneOsc1;
    this.droneOsc2 = droneOsc2;
    this.droneOsc3 = droneOsc3;
    this.lfoOsc = lfoOsc;
    this.beatNoiseBuffer = beatNoiseBuffer;
    this.isStarted = true;

    return ctx;
  }

  /**
   * Call synchronously inside a user click/tap handler so browsers and
   * sandboxed iframes immediately unlock audio output.
   */
  public unlock(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }
    // Play a near-silent 1-sample buffer to satisfy strict iOS/Safari unlock rules
    try {
      const buf = ctx.createBuffer(1, 1, ctx.sampleRate);
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.connect(ctx.destination);
      src.start(0);
    } catch {
      // Ignore
    }
  }

  private applyScoreBalance(): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    if (this.windBedGain) {
      this.windBedGain.gain.setTargetAtTime(
        this.scoreMode === 'epic' ? 0.08 : 0.55 * this.windIntensity,
        now,
        0.18
      );
    }
    if (this.windFilter && this.scoreMode === 'ambient') {
      const targetFreq = Math.min(820, 420 + this.windIntensity * 140);
      this.windFilter.frequency.setTargetAtTime(targetFreq, now, 0.35);
    }
    if (this.droneBus) {
      this.droneBus.gain.setTargetAtTime(
        this.scoreMode === 'epic' ? 0.16 : 0.28,
        now,
        0.18
      );
    }
  }

  public setWindIntensity(intensity: number): void {
    this.windIntensity = Math.max(0.4, Math.min(1.65, intensity));
    this.applyScoreBalance();
  }

  private applyAmbienceLevel(): void {
    if (!this.ctx || !this.ambienceGain) return;
    const duckFactor = this.isDucking ? 0.2 : 1.0;
    const modeBoost = this.scoreMode === 'epic' ? 0.88 : 0.44;
    const target =
      !this.isPlaying || this.ambienceMuted
        ? 0
        : this.ambienceVolume * modeBoost * duckFactor;
    this.ambienceGain.gain.cancelScheduledValues(this.ctx.currentTime);
    this.ambienceGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.16);
  }

  private triggerTaikoHit(startHz: number, endHz: number, gainPeak: number, dur: number, withCrack = false): void {
    if (!this.ctx || !this.ambienceGain) return;
    const now = this.ctx.currentTime;

    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(startHz, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(24, endHz), now + dur * 0.72);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(gainPeak, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    osc.connect(gain);
    gain.connect(this.ambienceGain);
    osc.start(now);
    osc.stop(now + dur + 0.04);

    if (withCrack && this.beatNoiseBuffer) {
      const noise = this.ctx.createBufferSource();
      noise.buffer = this.beatNoiseBuffer;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 340;
      filter.Q.value = 0.85;
      const nGain = this.ctx.createGain();
      nGain.gain.setValueAtTime(gainPeak * 0.42, now);
      nGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.11);

      noise.connect(filter);
      filter.connect(nGain);
      nGain.connect(this.ambienceGain);
      noise.start(now);
      noise.stop(now + 0.12);
    }
  }

  private triggerRimTick(gainPeak: number, freq = 1480): void {
    if (!this.ctx || !this.ambienceGain || !this.beatNoiseBuffer) return;
    const now = this.ctx.currentTime;
    const noise = this.ctx.createBufferSource();
    noise.buffer = this.beatNoiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.value = freq;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(gainPeak, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.055);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(this.ambienceGain);
    noise.start(now);
    noise.stop(now + 0.065);
  }

  private triggerPowerChordPulse(baseHz: number): void {
    if (!this.ctx || !this.ambienceGain) return;
    const now = this.ctx.currentTime;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(520, now);
    filter.frequency.exponentialRampToValueAtTime(160, now + 1.55);

    const bus = this.ctx.createGain();
    bus.gain.setValueAtTime(0.0001, now);
    bus.gain.linearRampToValueAtTime(0.11, now + 0.08);
    bus.gain.exponentialRampToValueAtTime(0.0001, now + 1.65);

    [baseHz, baseHz * 1.498].forEach((hz) => {
      const osc = this.ctx!.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.value = hz;
      osc.connect(filter);
      osc.start(now);
      osc.stop(now + 1.7);
    });

    filter.connect(bus);
    bus.connect(this.ambienceGain);
  }

  private startEpicLoop(): void {
    if (this.epicTimerId !== null) return;
    if (!this.isPlaying || this.scoreMode !== 'epic') return;

    const runStep = () => {
      if (!this.isPlaying || this.scoreMode !== 'epic' || this.ambienceMuted) return;
      const step = this.epicStep % 8;
      // Energetic heartbeat "lub-dub" taiko rhythm (~112 BPM eighth notes)
      if (step === 0) {
        this.triggerTaikoHit(124, 40, 0.85, 0.42, true);
        if (this.epicStep % 16 === 0) {
          this.triggerPowerChordPulse(this.activeToneHz);
        }
      } else if (step === 2) {
        // Classic heartbeat answer
        this.triggerTaikoHit(98, 36, 0.52, 0.28, false);
      } else if (step === 3) {
        this.triggerRimTick(0.11, 2200);
      } else if (step === 4) {
        this.triggerTaikoHit(118, 38, 0.78, 0.36, true);
      } else if (step === 5) {
        this.triggerRimTick(0.09, 1750);
      } else if (step === 6) {
        this.triggerTaikoHit(156, 62, 0.46, 0.22, true);
      } else if (step === 7) {
        this.triggerTaikoHit(104, 44, 0.38, 0.2, false);
        this.triggerRimTick(0.12, 2600);
      }
      this.epicStep += 1;
    };

    runStep();
    this.epicTimerId = window.setInterval(runStep, 268);
  }

  private stopEpicLoop(): void {
    if (this.epicTimerId !== null) {
      window.clearInterval(this.epicTimerId);
      this.epicTimerId = null;
    }
  }

  public setScoreMode(mode: ScoreMode): void {
    this.scoreMode = mode;
    this.applyScoreBalance();
    this.applyAmbienceLevel();
    if (mode === 'epic' && this.isPlaying) {
      this.epicStep = 0;
      this.startEpicLoop();
    } else {
      this.stopEpicLoop();
    }
  }

  public setActive(active: boolean): void {
    this.isPlaying = active;
    if (active) {
      this.ensureContext();
      this.applyScoreBalance();
      if (this.scoreMode === 'epic') {
        this.epicStep = 0;
        this.startEpicLoop();
      }
    } else {
      this.stopEpicLoop();
      this.stopNarration();
    }
    this.applyAmbienceLevel();
  }

  public setAmbienceVolume(volume: number): void {
    this.ambienceVolume = Math.max(0, Math.min(1, volume));
    this.applyAmbienceLevel();
  }

  public setAmbienceMuted(muted: boolean): void {
    this.ambienceMuted = muted;
    this.applyAmbienceLevel();
  }

  public setVoiceMuted(muted: boolean): void {
    this.voiceMuted = muted;
    if (this.ctx && this.voiceGain) {
      this.voiceGain.gain.setTargetAtTime(
        muted ? 0 : this.voiceVolume,
        this.ctx.currentTime,
        0.08
      );
    }
    if (muted) {
      this.stopNarration();
    }
  }

  public setVoiceEnabled(enabled: boolean): void {
    this.voiceEnabledInExport = enabled;
    this.setVoiceMuted(!enabled);
  }

  public setChapterTone(baseHz: number): void {
    this.activeToneHz = baseHz;
    if (!this.ctx || !this.droneOsc1 || !this.droneOsc2 || !this.droneOsc3) return;
    const now = this.ctx.currentTime;
    this.droneOsc1.frequency.setTargetAtTime(baseHz, now, 1.1);
    this.droneOsc2.frequency.setTargetAtTime(baseHz * 1.498, now, 1.2);
    this.droneOsc3.frequency.setTargetAtTime(baseHz * 2.0, now, 1.3);
  }

  /** Plays a soft chime in ambient mode, or a cinematic sub-bass drop & hit in epic mode. */
  public playTransitionSwell(baseHz = 110): void {
    if (this.ambienceMuted || this.ambienceVolume <= 0.01) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.limiter) return;

    const now = ctx.currentTime;
    if (this.scoreMode === 'epic') {
      // Punchy cinematic sub-bass impact drop on anime scene cuts
      const subOsc = ctx.createOscillator();
      const subGain = ctx.createGain();
      subOsc.type = 'sine';
      subOsc.frequency.setValueAtTime(142, now);
      subOsc.frequency.exponentialRampToValueAtTime(28, now + 0.72);

      subGain.gain.setValueAtTime(0.0001, now);
      subGain.gain.linearRampToValueAtTime(0.62 * this.ambienceVolume, now + 0.012);
      subGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.92);

      subOsc.connect(subGain);
      subGain.connect(this.limiter);
      subOsc.start(now);
      subOsc.stop(now + 0.95);

      if (this.beatNoiseBuffer) {
        const hitNoise = ctx.createBufferSource();
        hitNoise.buffer = this.beatNoiseBuffer;
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.setValueAtTime(1100, now);
        bp.frequency.exponentialRampToValueAtTime(240, now + 0.32);
        bp.Q.value = 0.75;
        const nGain = ctx.createGain();
        nGain.gain.setValueAtTime(0.28 * this.ambienceVolume, now);
        nGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.35);

        hitNoise.connect(bp);
        bp.connect(nGain);
        nGain.connect(this.limiter);
        hitNoise.start(now);
        hitNoise.stop(now + 0.36);
      }
      return;
    }

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = baseHz * 3;

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.14 * this.ambienceVolume, now + 0.18);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 1.8);

    osc.connect(gain);
    gain.connect(this.limiter);
    osc.start(now);
    osc.stop(now + 1.9);
  }

  /** Soft low cinema sub-drop + warm filtered breath to give dramatic openings real weight. */
  public playOpeningBoom(baseHz = 104): void {
    if (this.ambienceMuted || this.ambienceVolume <= 0.01) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.limiter) return;

    const now = ctx.currentTime;
    const sub = ctx.createOscillator();
    const subGain = ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(Math.max(72, baseHz * 1.1), now);
    sub.frequency.exponentialRampToValueAtTime(34, now + 1.35);

    subGain.gain.setValueAtTime(0.0001, now);
    subGain.gain.linearRampToValueAtTime(0.42 * this.ambienceVolume, now + 0.035);
    subGain.gain.exponentialRampToValueAtTime(0.0001, now + 1.75);

    sub.connect(subGain);
    subGain.connect(this.limiter);
    sub.start(now);
    sub.stop(now + 1.8);

    if (this.beatNoiseBuffer) {
      const air = ctx.createBufferSource();
      air.buffer = this.beatNoiseBuffer;
      const lp = ctx.createBiquadFilter();
      lp.type = 'bandpass';
      lp.frequency.setValueAtTime(240, now);
      lp.frequency.exponentialRampToValueAtTime(760, now + 0.38);
      lp.Q.value = 0.6;
      const aGain = ctx.createGain();
      aGain.gain.setValueAtTime(0.0001, now);
      aGain.gain.linearRampToValueAtTime(0.18 * this.ambienceVolume, now + 0.08);
      aGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.44);

      air.connect(lp);
      lp.connect(aGain);
      aGain.connect(this.limiter);
      air.start(now);
      air.stop(now + 0.46);
    }
  }

  /** Fetches and decodes server-side Gemini TTS audio, sharing raw WAV bytes and honoring 429 cooldowns. */
  public async getNarrationResult(
    text: string,
    voice: NarratorVoice = 'Charon'
  ): Promise<NarrationFetchResult> {
    const cleanText = text.trim();
    if (!cleanText) return { buffer: null, rateLimited: false };

    const key = `${voice}:${cleanText}`;
    const cachedBuf = this.audioBufferCache.get(key);
    if (cachedBuf) return { buffer: cachedBuf, rateLimited: false };

    // Reuse already-fetched WAV bytes across live player & ExportModal
    const cachedWav = sharedWavCache.get(key);
    if (cachedWav) {
      const ctx = this.ensureContext();
      if (!ctx) return { buffer: null, rateLimited: false };
      try {
        const decoded = await ctx.decodeAudioData(cachedWav.slice(0));
        this.audioBufferCache.set(key, decoded);
        return { buffer: decoded, rateLimited: false };
      } catch {
        sharedWavCache.delete(key);
      }
    }

    // Avoid firing doomed requests while rate-limit cooldown is active
    const now = Date.now();
    if (now < sharedCooldownUntil) {
      return {
        buffer: null,
        rateLimited: true,
        error:
          sharedCooldownMessage ||
          'Studio voice limit reached. Using built-in browser voice until quota resets.',
        retryAfterSec: Math.max(1, Math.ceil((sharedCooldownUntil - now) / 1000)),
      };
    }

    let pending = sharedInFlightWavs.get(key);
    if (!pending) {
      pending = (async () => {
        try {
          const res = await fetch('/api/tts', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ text: cleanText, voice }),
          });
          const json = (await res.json().catch(() => ({}))) as {
            audioBase64?: string;
            error?: string;
            rateLimited?: boolean;
            retryAfterSec?: number;
          };

          if (res.status === 429 || json.rateLimited) {
            const retrySec =
              typeof json.retryAfterSec === 'number' && json.retryAfterSec > 0
                ? json.retryAfterSec
                : 60;
            sharedCooldownUntil = Date.now() + retrySec * 1000;
            sharedCooldownMessage =
              json.error ||
              'Studio voice quota reached. Using built-in browser voice until quota resets.';
            return {
              wav: null,
              rateLimited: true,
              error: sharedCooldownMessage,
              retryAfterSec: retrySec,
            };
          }

          if (!res.ok || !json.audioBase64) {
            return {
              wav: null,
              rateLimited: false,
              error: json.error || 'Could not load narration audio.',
            };
          }

          const wav = base64ToArrayBuffer(json.audioBase64);
          if (sharedWavCache.size >= 40) {
            const firstKey = sharedWavCache.keys().next().value;
            if (firstKey) sharedWavCache.delete(firstKey);
          }
          sharedWavCache.set(key, wav);
          return { wav, rateLimited: false };
        } catch {
          return {
            wav: null,
            rateLimited: false,
            error: 'Network error while loading narration audio.',
          };
        } finally {
          sharedInFlightWavs.delete(key);
        }
      })();
      sharedInFlightWavs.set(key, pending);
    }

    const fetched = await pending;
    if (!fetched.wav) {
      return {
        buffer: null,
        rateLimited: fetched.rateLimited,
        error: fetched.error,
        retryAfterSec: fetched.retryAfterSec,
      };
    }

    const ctx = this.ensureContext();
    if (!ctx) return { buffer: null, rateLimited: false };

    try {
      const decoded = normalizeAudioBuffer(await ctx.decodeAudioData(fetched.wav.slice(0)));
      this.audioBufferCache.set(key, decoded);
      return { buffer: decoded, rateLimited: false };
    } catch {
      return { buffer: null, rateLimited: false, error: 'Unable to decode narration audio.' };
    }
  }

  /** Fetches one continuous single-take studio voiceover track for an entire multi-scene film so voice never shifts. */
  public async getStoryNarrationResult(
    segments: string[],
    voice: NarratorVoice = 'Charon'
  ): Promise<StoryNarrationFetchResult> {
    const cleaned = segments.map((s) => s.trim()).filter((s) => s.length > 0);
    if (!cleaned.length) {
      return { buffer: null, durationSec: 0, sceneDurationsSec: [], rateLimited: false };
    }

    const key = `story:${voice}:${cleaned.join('\n\n')}`;
    const cachedBuf = this.audioBufferCache.get(key);
    const cachedStory = sharedStoryWavCache.get(key);
    if (cachedBuf && cachedStory) {
      return {
        buffer: cachedBuf,
        durationSec: cachedStory.durationSec,
        sceneDurationsSec: cachedStory.sceneDurationsSec,
        rateLimited: false,
      };
    }

    if (cachedStory) {
      const ctx = this.ensureContext();
      if (!ctx) {
        return { buffer: null, durationSec: 0, sceneDurationsSec: [], rateLimited: false };
      }
      try {
        const decoded = normalizeAudioBuffer(await ctx.decodeAudioData(cachedStory.wav.slice(0)));
        this.audioBufferCache.set(key, decoded);
        return {
          buffer: decoded,
          durationSec: cachedStory.durationSec,
          sceneDurationsSec: cachedStory.sceneDurationsSec,
          rateLimited: false,
        };
      } catch {
        sharedStoryWavCache.delete(key);
      }
    }

    const now = Date.now();
    if (now < sharedCooldownUntil) {
      return {
        buffer: null,
        durationSec: 0,
        sceneDurationsSec: [],
        rateLimited: true,
        error:
          sharedCooldownMessage ||
          'Studio voice limit reached. Using fallback narration until quota resets.',
        retryAfterSec: Math.max(1, Math.ceil((sharedCooldownUntil - now) / 1000)),
      };
    }

    let pending = sharedInFlightStories.get(key);
    if (!pending) {
      pending = (async () => {
        try {
          const res = await fetch('/api/tts-story', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ segments: cleaned, voice }),
          });
          const json = (await res.json().catch(() => ({}))) as {
            audioBase64?: string;
            durationSec?: number;
            sceneDurationsSec?: number[];
            error?: string;
            rateLimited?: boolean;
            retryAfterSec?: number;
          };

          if (res.status === 429 || json.rateLimited) {
            const retrySec =
              typeof json.retryAfterSec === 'number' && json.retryAfterSec > 0
                ? json.retryAfterSec
                : 60;
            sharedCooldownUntil = Date.now() + retrySec * 1000;
            sharedCooldownMessage =
              json.error ||
              'Studio voice quota reached. Using fallback narration until quota resets.';
            return {
              payload: null,
              rateLimited: true,
              error: sharedCooldownMessage,
              retryAfterSec: retrySec,
            };
          }

          if (!res.ok || !json.audioBase64) {
            return {
              payload: null,
              rateLimited: false,
              error: json.error || 'Could not load continuous narration audio.',
            };
          }

          const wav = base64ToArrayBuffer(json.audioBase64);
          const payload: CachedStoryPayload = {
            wav,
            durationSec: typeof json.durationSec === 'number' ? json.durationSec : 0,
            sceneDurationsSec: Array.isArray(json.sceneDurationsSec)
              ? json.sceneDurationsSec
              : cleaned.map(() => 15),
          };
          if (sharedStoryWavCache.size >= 12) {
            const firstKey = sharedStoryWavCache.keys().next().value;
            if (firstKey) sharedStoryWavCache.delete(firstKey);
          }
          sharedStoryWavCache.set(key, payload);
          return { payload, rateLimited: false };
        } catch {
          return {
            payload: null,
            rateLimited: false,
            error: 'Network error while loading continuous narration audio.',
          };
        } finally {
          sharedInFlightStories.delete(key);
        }
      })();
      sharedInFlightStories.set(key, pending);
    }

    const fetched = await pending;
    if (!fetched.payload) {
      return {
        buffer: null,
        durationSec: 0,
        sceneDurationsSec: [],
        rateLimited: fetched.rateLimited,
        error: fetched.error,
        retryAfterSec: fetched.retryAfterSec,
      };
    }

    const ctx = this.ensureContext();
    if (!ctx) {
      return { buffer: null, durationSec: 0, sceneDurationsSec: [], rateLimited: false };
    }

    try {
      const decoded = normalizeAudioBuffer(
        await ctx.decodeAudioData(fetched.payload.wav.slice(0))
      );
      this.audioBufferCache.set(key, decoded);
      return {
        buffer: decoded,
        durationSec: fetched.payload.durationSec || decoded.duration,
        sceneDurationsSec: fetched.payload.sceneDurationsSec,
        rateLimited: false,
      };
    } catch {
      return {
        buffer: null,
        durationSec: 0,
        sceneDurationsSec: [],
        rateLimited: false,
        error: 'Unable to decode continuous narration audio.',
      };
    }
  }

  /** Convenience wrapper returning just the decoded AudioBuffer when available. */
  public async getNarrationBuffer(
    text: string,
    voice: NarratorVoice = 'Charon'
  ): Promise<AudioBuffer | null> {
    const result = await this.getNarrationResult(text, voice);
    return result.buffer;
  }

  /** Plays a decoded narration AudioBuffer through Web Audio (speakers + export recorder). */
  public playNarrationBuffer(
    buffer: AudioBuffer,
    playbackRate = 1,
    offsetSec = 0,
    onEnded?: () => void
  ): void {
    if (this.voiceMuted || !this.voiceEnabledInExport) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.voiceGain) return;

    this.stopNarration();

    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.value = Math.max(
      0.8,
      Math.min(1.5, playbackRate * NARRATION_BASE_RATE)
    );
    source.connect(this.voiceGain);

    this.isDucking = true;
    this.applyAmbienceLevel();

    source.onended = () => {
      if (this.activeVoiceSource === source) {
        this.activeVoiceSource = null;
        this.isDucking = false;
        this.applyAmbienceLevel();
        onEnded?.();
      }
    };

    const safeOffset = Math.max(0, Math.min(buffer.duration - 0.1, offsetSec * NARRATION_BASE_RATE));
    this.activeVoiceSource = source;
    source.start(0, safeOffset);
  }

  public isNarrationPlaying(): boolean {
    return this.activeVoiceSource !== null;
  }

  public stopNarration(): void {
    if (this.activeVoiceSource) {
      const old = this.activeVoiceSource;
      this.activeVoiceSource = null;
      old.onended = null;
      try {
        old.stop();
        old.disconnect();
      } catch {
        // Ignore already-stopped source
      }
    }
    this.isDucking = false;
    this.applyAmbienceLevel();
  }

  public getRecordableStream(): MediaStream | null {
    const ctx = this.ensureContext();
    if (!ctx || !this.mediaDest) return null;
    return this.mediaDest.stream;
  }

  public getContextState(): AudioContextState | 'uninitialized' {
    return this.ctx ? this.ctx.state : 'uninitialized';
  }

  public isInitialized(): boolean {
    return this.isStarted;
  }

  public dispose(): void {
    this.stopEpicLoop();
    this.stopNarration();
    try {
      this.lfoOsc?.stop();
      this.droneOsc1?.stop();
      this.droneOsc2?.stop();
      this.droneOsc3?.stop();
      void this.ctx?.close();
    } catch {
      // Ignore teardown errors
    }
    this.ctx = null;
    this.isStarted = false;
  }
}

/** Browser SpeechSynthesis fallback when server TTS is unreachable. */
export class NarrationEngine {
  private supported = typeof window !== 'undefined' && 'speechSynthesis' in window;
  private enabled = true;
  private rate = 0.96;
  private volume = 1.0;
  private currentChapterId: string | null = null;
  private cachedVoice: SpeechSynthesisVoice | null = null;
  private timerId: number | null = null;

  constructor() {
    if (this.supported) {
      this.pickVoice();
      window.speechSynthesis.addEventListener?.('voiceschanged', () => {
        this.cachedVoice = null;
        this.pickVoice();
      });
    }
  }

  public isSupported(): boolean {
    return this.supported;
  }

  private pickVoice(): SpeechSynthesisVoice | null {
    if (!this.supported) return null;
    if (this.cachedVoice) return this.cachedVoice;
    const voices = window.speechSynthesis.getVoices();
    if (!voices.length) return null;

    const preferredNames = [
      'Daniel',
      'Arthur',
      'Aaron',
      'Oliver',
      'Google UK English Male',
      'Microsoft George',
      'Samantha',
      'Karen',
    ];
    for (const name of preferredNames) {
      const match = voices.find((v) => v.name.toLowerCase().includes(name.toLowerCase()));
      if (match) {
        this.cachedVoice = match;
        return match;
      }
    }
    const english = voices.find((v) => v.lang.startsWith('en'));
    this.cachedVoice = english ?? voices[0];
    return this.cachedVoice;
  }

  public setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (!enabled) this.stop();
  }

  public speakChapter(chapterId: string, text: string, playbackSpeed = 1): void {
    if (!this.supported || !this.enabled || this.volume <= 0.01) return;
    if (this.currentChapterId === chapterId && window.speechSynthesis.speaking) return;

    this.stop();
    this.currentChapterId = chapterId;

    // Delay slightly after cancel() to avoid Chromium dropping the new utterance
    this.timerId = window.setTimeout(() => {
      if (this.currentChapterId !== chapterId) return;
      const utterance = new SpeechSynthesisUtterance(text);
      const voice = this.pickVoice();
      if (voice) utterance.voice = voice;
      utterance.rate = Math.max(0.75, Math.min(1.4, this.rate * playbackSpeed));
      utterance.pitch = 0.94;
      utterance.volume = this.volume;
      utterance.onend = () => {
        if (this.currentChapterId === chapterId) {
          this.currentChapterId = null;
        }
      };
      try {
        window.speechSynthesis.resume();
        window.speechSynthesis.speak(utterance);
      } catch {
        // Ignore synthesis restrictions
      }
    }, 65);
  }

  public stop(): void {
    if (this.timerId !== null) {
      window.clearTimeout(this.timerId);
      this.timerId = null;
    }
    if (!this.supported) return;
    this.currentChapterId = null;
    try {
      window.speechSynthesis.cancel();
    } catch {
      // Ignore cancel errors
    }
  }
}

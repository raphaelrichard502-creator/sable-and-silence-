/**
 * Procedural comedy soundtrack, distinct character voice casting,
 * expressive emotional delivery, and cartoon SFX engine for YouTube Shorts.
 */

export type CartoonSfx =
  | 'suspense'
  | 'sparkle'
  | 'recordScratch'
  | 'dunDunDun'
  | 'plateCrunch'
  | 'jawDrop'
  | 'kettleScream'
  | 'poofBoingCluck'
  | 'dinnerGong'
  | 'chaseStart'
  | 'finaleCrash';

export type CharacterName = 'ROBIN' | 'RAVEN' | 'STARFIRE' | 'CYBORG' | 'BEAST BOY' | 'ALL' | 'SFX';

export type VoiceEmotion =
  | 'normal'
  | 'shout'
  | 'whisper'
  | 'deadpan'
  | 'cheerful'
  | 'panic'
  | 'cheeky';

export const CAST_CHARACTERS: CharacterName[] = [
  'ROBIN',
  'RAVEN',
  'STARFIRE',
  'CYBORG',
  'BEAST BOY',
];

export const SAMPLE_LINES: Record<CharacterName, { text: string; emotion: VoiceEmotion }> = {
  ROBIN: { text: 'Raven, was it you?', emotion: 'normal' },
  RAVEN: { text: "I don't eat your disgusting chicken.", emotion: 'deadpan' },
  STARFIRE: { text: 'I have eaten the chicken!', emotion: 'cheerful' },
  CYBORG: { text: 'WAIT... THE PLATE?!', emotion: 'shout' },
  'BEAST BOY': { text: "Relax, bro. I'm the replacement!", emotion: 'cheeky' },
  ALL: { text: 'AAAAAAHHHH!', emotion: 'panic' },
  SFX: { text: '', emotion: 'normal' },
};

export function getEnglishVoices(): SpeechSynthesisVoice[] {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return [];
  const all = window.speechSynthesis.getVoices();
  const en = all.filter((v) => v.lang.toLowerCase().startsWith('en'));
  return en.length ? en : all;
}

/**
 * Automatically casts genuinely DIFFERENT system voices to each character
 * whenever multiple voices are available so no two characters sound identical.
 */
export function buildDistinctVoiceCast(
  voices: SpeechSynthesisVoice[]
): Partial<Record<CharacterName, string>> {
  if (!voices.length) return {};
  const used = new Set<string>();
  const cast: Partial<Record<CharacterName, string>> = {};

  const pickByPatterns = (patterns: string[]): SpeechSynthesisVoice | null => {
    for (const p of patterns) {
      const hit = voices.find(
        (v) => !used.has(v.name) && v.name.toLowerCase().includes(p.toLowerCase())
      );
      if (hit) return hit;
    }
    const fallback = voices.find((v) => !used.has(v.name)) ?? null;
    return fallback;
  };

  const assign = (char: CharacterName, patterns: string[]) => {
    const match = pickByPatterns(patterns) ?? voices[CAST_CHARACTERS.indexOf(char) % voices.length];
    if (match) {
      cast[char] = match.name;
      used.add(match.name);
    }
  };

  // Deliberately spread gender, age feel, and accent across characters
  assign('CYBORG', ['Arthur', 'Aaron', 'Microsoft George', 'Daniel', 'Fred', 'Alex', 'Google UK English Male', 'David', 'Mark']);
  assign('RAVEN', ['Moira', 'Karen', 'Victoria', 'Tessa', 'Serena', 'Microsoft Zira', 'Microsoft Hazel', 'Kate', 'Google UK English Female']);
  assign('STARFIRE', ['Samantha', 'Siri', 'Sandy', 'Zoe', 'Ava', 'Allison', 'Nicky', 'Google US English', 'Aria', 'Jenny']);
  assign('ROBIN', ['Reed', 'Nathan', 'Rishi', 'Tom', 'Oliver', 'Google US English', 'Guy', 'Matthew', 'Evan', 'Gordon']);
  assign('BEAST BOY', ['Eddy', 'Junior', 'Rocko', 'Ralph', 'Albert', 'Fred', 'Lee', 'Liam', 'Google UK English Male', 'Oliver']);

  return cast;
}

export class CartoonAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private limiter: DynamicsCompressorNode | null = null;
  private musicBus: GainNode | null = null;
  private sfxBus: GainNode | null = null;
  private mediaDest: MediaStreamAudioDestinationNode | null = null;
  private noiseBuf: AudioBuffer | null = null;
  private beatTimer: number | null = null;
  private musicMode: 'none' | 'sneaky' | 'panic' | 'chase' = 'none';
  private step = 0;
  private muted = false;

  public unlock(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      const ctx = new AudioCtx();

      const limiter = ctx.createDynamicsCompressor();
      limiter.threshold.value = -5;
      limiter.knee.value = 10;
      limiter.ratio.value = 4;

      const masterGain = ctx.createGain();
      masterGain.gain.value = this.muted ? 0 : 1.0;

      const musicBus = ctx.createGain();
      musicBus.gain.value = 0.5;

      const sfxBus = ctx.createGain();
      sfxBus.gain.value = 0.88;

      const mediaDest = ctx.createMediaStreamDestination();

      musicBus.connect(limiter);
      sfxBus.connect(limiter);
      limiter.connect(masterGain);
      masterGain.connect(ctx.destination);
      masterGain.connect(mediaDest);

      const nLen = Math.floor(ctx.sampleRate * 0.9);
      const nBuf = ctx.createBuffer(1, nLen, ctx.sampleRate);
      const data = nBuf.getChannelData(0);
      for (let i = 0; i < nLen; i++) {
        data[i] = Math.random() * 2 - 1;
      }

      this.ctx = ctx;
      this.limiter = limiter;
      this.masterGain = masterGain;
      this.musicBus = musicBus;
      this.sfxBus = sfxBus;
      this.mediaDest = mediaDest;
      this.noiseBuf = nBuf;
    }

    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.ctx && this.masterGain) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 1, this.ctx.currentTime, 0.04);
    }
  }

  public getRecordableStream(): MediaStream | null {
    this.unlock();
    return this.mediaDest?.stream ?? null;
  }

  public stopMusic(): void {
    if (this.beatTimer !== null) {
      window.clearInterval(this.beatTimer);
      this.beatTimer = null;
    }
    this.musicMode = 'none';
  }

  private playTone(
    freq: number,
    endFreq: number,
    dur: number,
    peak: number,
    type: OscillatorType,
    bus: GainNode | null,
    delay = 0
  ): void {
    if (!this.ctx || !bus) return;
    const now = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq !== freq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(24, endFreq), now + dur);
    }
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(peak, now + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    osc.connect(g);
    g.connect(bus);
    osc.start(now);
    osc.stop(now + dur + 0.04);
  }

  /**
   * Short character-unique vocal personality accent that bakes straight into
   * exported MP4/WebM reels alongside music & SFX so every speaker feels distinct.
   */
  public playCharacterBlip(character: CharacterName, emotion: VoiceEmotion = 'normal'): void {
    if (!this.unlock() || !this.sfxBus || this.muted || character === 'SFX') return;
    switch (character) {
      case 'ROBIN':
        if (emotion === 'whisper') {
          this.playTone(135, 96, 0.24, 0.16, 'triangle', this.sfxBus);
        } else if (emotion === 'shout' || emotion === 'panic') {
          this.playTone(420, 690, 0.12, 0.22, 'sawtooth', this.sfxBus);
          this.playTone(540, 820, 0.12, 0.18, 'square', this.sfxBus, 0.08);
        } else {
          this.playTone(320, 410, 0.09, 0.15, 'triangle', this.sfxBus);
        }
        break;
      case 'RAVEN':
        this.playTone(165, 148, 0.2, 0.18, 'sine', this.sfxBus);
        break;
      case 'STARFIRE':
        this.playTone(620, 880, 0.09, 0.16, 'sine', this.sfxBus);
        this.playTone(880, 1140, 0.11, 0.14, 'sine', this.sfxBus, 0.08);
        break;
      case 'CYBORG':
        this.playTone(142, 230, 0.12, 0.22, 'sawtooth', this.sfxBus);
        this.playTone(95, 72, 0.16, 0.22, 'square', this.sfxBus, 0.09);
        break;
      case 'BEAST BOY':
        this.playTone(480, 620, 0.07, 0.16, 'square', this.sfxBus);
        this.playTone(580, 390, 0.09, 0.14, 'triangle', this.sfxBus, 0.08);
        break;
      case 'ALL':
        [240, 360, 520].forEach((hz, i) => {
          this.playTone(hz, hz * 1.9, 0.32, 0.14, 'sawtooth', this.sfxBus, i * 0.05);
        });
        break;
    }
  }

  public setMusicMode(mode: 'none' | 'sneaky' | 'panic' | 'chase'): void {
    if (this.musicMode === mode && (mode === 'none' || this.beatTimer !== null)) return;
    this.stopMusic();
    this.musicMode = mode;
    if (mode === 'none') return;
    if (!this.unlock()) return;

    this.step = 0;
    const sneakyNotes = [146.83, 0, 174.61, 164.81, 130.81, 0, 146.83, 196.0];
    const chaseNotes = [261.63, 329.63, 392.0, 329.63, 293.66, 349.23, 440.0, 349.23];
    const intervalMs = mode === 'sneaky' ? 240 : mode === 'panic' ? 145 : 118;

    const tick = () => {
      if (!this.ctx || !this.musicBus || this.muted) return;
      const idx = this.step % 8;

      if (mode === 'sneaky') {
        const hz = sneakyNotes[idx];
        if (hz > 0) {
          this.playTone(hz, hz * 0.98, 0.16, 0.34, 'triangle', this.musicBus);
          if (idx % 2 === 0) {
            this.playTone(hz * 2, hz * 2, 0.08, 0.14, 'sine', this.musicBus);
          }
        }
      } else if (mode === 'panic') {
        this.playTone(idx % 2 === 0 ? 112 : 98, 42, 0.12, 0.52, 'sine', this.musicBus);
        if (idx === 0 || idx === 4) {
          this.playTone(466.16, 440, 0.14, 0.14, 'sawtooth', this.musicBus);
        }
      } else if (mode === 'chase') {
        const hz = chaseNotes[idx];
        this.playTone(hz, hz, 0.1, 0.28, 'square', this.musicBus);
        this.playTone(idx % 2 === 0 ? 120 : 88, 38, 0.1, 0.42, 'sine', this.musicBus);
      }

      this.step += 1;
    };

    tick();
    this.beatTimer = window.setInterval(tick, intervalMs);
  }

  public playSfx(sfx: CartoonSfx): void {
    const ctx = this.unlock();
    if (!ctx || !this.sfxBus || this.muted) return;
    const now = ctx.currentTime;

    switch (sfx) {
      case 'suspense':
        this.playTone(130, 123, 0.45, 0.3, 'triangle', this.sfxBus);
        this.playTone(195, 185, 0.45, 0.22, 'sine', this.sfxBus, 0.05);
        break;

      case 'sparkle':
        [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
          this.playTone(f, f * 1.02, 0.28, 0.24, 'sine', this.sfxBus, i * 0.055);
        });
        break;

      case 'recordScratch': {
        if (this.noiseBuf) {
          const n = ctx.createBufferSource();
          n.buffer = this.noiseBuf;
          const bp = ctx.createBiquadFilter();
          bp.type = 'bandpass';
          bp.frequency.setValueAtTime(2400, now);
          bp.frequency.exponentialRampToValueAtTime(420, now + 0.16);
          bp.frequency.exponentialRampToValueAtTime(1900, now + 0.26);
          bp.frequency.exponentialRampToValueAtTime(180, now + 0.38);
          bp.Q.value = 3.2;
          const g = ctx.createGain();
          g.gain.setValueAtTime(0.65, now);
          g.gain.exponentialRampToValueAtTime(0.0001, now + 0.4);
          n.connect(bp);
          bp.connect(g);
          g.connect(this.sfxBus);
          n.start(now);
          n.stop(now + 0.42);
        }
        this.playTone(900, 120, 0.34, 0.32, 'sawtooth', this.sfxBus);
        break;
      }

      case 'dunDunDun': {
        const hit = (freqs: number[], delay: number, dur: number, peak: number) => {
          freqs.forEach((f) => {
            this.playTone(f, f * 0.99, dur, peak, 'sawtooth', this.sfxBus, delay);
            this.playTone(f * 0.5, f * 0.495, dur, peak * 0.9, 'triangle', this.sfxBus, delay);
          });
        };
        hit([130.81, 155.56, 196.0], 0.0, 0.28, 0.18);
        hit([123.47, 146.83, 185.0], 0.26, 0.28, 0.19);
        hit([110.0, 130.81, 164.81], 0.54, 0.85, 0.26);
        break;
      }

      case 'plateCrunch': {
        if (this.noiseBuf) {
          [0, 0.14, 0.29].forEach((offset, i) => {
            const n = ctx.createBufferSource();
            n.buffer = this.noiseBuf!;
            const hp = ctx.createBiquadFilter();
            hp.type = 'bandpass';
            hp.frequency.value = 1800 + i * 500;
            hp.Q.value = 1.6;
            const g = ctx.createGain();
            g.gain.setValueAtTime(0.58, now + offset);
            g.gain.exponentialRampToValueAtTime(0.0001, now + offset + 0.09);
            n.connect(hp);
            hp.connect(g);
            g.connect(this.sfxBus!);
            n.start(now + offset);
            n.stop(now + offset + 0.11);
          });
        }
        break;
      }

      case 'jawDrop': {
        this.playTone(1250, 210, 0.48, 0.28, 'sine', this.sfxBus);
        this.playTone(110, 38, 0.28, 0.72, 'sine', this.sfxBus, 0.45);
        break;
      }

      case 'kettleScream': {
        this.playTone(620, 1680, 0.9, 0.26, 'sine', this.sfxBus);
        this.playTone(1680, 1840, 0.55, 0.18, 'triangle', this.sfxBus, 0.9);
        if (this.noiseBuf) {
          const n = ctx.createBufferSource();
          n.buffer = this.noiseBuf;
          const hp = ctx.createBiquadFilter();
          hp.type = 'highpass';
          hp.frequency.value = 2800;
          const g = ctx.createGain();
          g.gain.setValueAtTime(0.0001, now);
          g.gain.linearRampToValueAtTime(0.18, now + 0.3);
          g.gain.exponentialRampToValueAtTime(0.0001, now + 1.4);
          n.connect(hp);
          hp.connect(g);
          g.connect(this.sfxBus);
          n.start(now);
          n.stop(now + 1.45);
        }
        break;
      }

      case 'poofBoingCluck': {
        if (this.noiseBuf) {
          const n = ctx.createBufferSource();
          n.buffer = this.noiseBuf;
          const lp = ctx.createBiquadFilter();
          lp.type = 'lowpass';
          lp.frequency.setValueAtTime(1600, now);
          lp.frequency.exponentialRampToValueAtTime(220, now + 0.28);
          const g = ctx.createGain();
          g.gain.setValueAtTime(0.55, now);
          g.gain.exponentialRampToValueAtTime(0.0001, now + 0.3);
          n.connect(lp);
          lp.connect(g);
          g.connect(this.sfxBus);
          n.start(now);
          n.stop(now + 0.32);
        }
        const osc = ctx.createOscillator();
        const bg = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(180, now + 0.08);
        osc.frequency.exponentialRampToValueAtTime(640, now + 0.19);
        osc.frequency.exponentialRampToValueAtTime(260, now + 0.28);
        osc.frequency.exponentialRampToValueAtTime(510, now + 0.37);
        osc.frequency.exponentialRampToValueAtTime(320, now + 0.48);
        bg.gain.setValueAtTime(0.38, now + 0.08);
        bg.gain.exponentialRampToValueAtTime(0.0001, now + 0.5);
        osc.connect(bg);
        bg.connect(this.sfxBus);
        osc.start(now + 0.08);
        osc.stop(now + 0.52);

        this.playTone(540, 820, 0.08, 0.3, 'sawtooth', this.sfxBus, 0.56);
        this.playTone(460, 1080, 0.12, 0.34, 'sawtooth', this.sfxBus, 0.68);
        break;
      }

      case 'dinnerGong': {
        this.playTone(73.42, 68, 1.4, 0.72, 'sine', this.sfxBus);
        this.playTone(146.83, 140, 1.2, 0.28, 'sawtooth', this.sfxBus);
        this.playTone(220.0, 208, 1.0, 0.2, 'triangle', this.sfxBus);
        break;
      }

      case 'chaseStart': {
        this.playTone(280, 1400, 0.22, 0.3, 'sine', this.sfxBus);
        this.playTone(420, 1850, 0.2, 0.24, 'triangle', this.sfxBus, 0.14);
        break;
      }

      case 'finaleCrash': {
        if (this.noiseBuf) {
          const n = ctx.createBufferSource();
          n.buffer = this.noiseBuf;
          const hp = ctx.createBiquadFilter();
          hp.type = 'highpass';
          hp.frequency.value = 1200;
          const g = ctx.createGain();
          g.gain.setValueAtTime(0.68, now);
          g.gain.exponentialRampToValueAtTime(0.0001, now + 0.85);
          n.connect(hp);
          hp.connect(g);
          g.connect(this.sfxBus);
          n.start(now);
          n.stop(now + 0.88);
        }
        this.playTone(110, 42, 0.45, 0.65, 'sine', this.sfxBus);
        this.playTone(392, 196, 0.35, 0.32, 'square', this.sfxBus, 0.08);
        break;
      }
    }
  }

  public dispose(): void {
    this.stopMusic();
    try {
      void this.ctx?.close();
    } catch {
      // Ignore
    }
    this.ctx = null;
  }
}

/**
 * Speaks a line using each character's own DISTINCT assigned browser voice
 * plus dynamic emotional pitch/rate shifts per line (shout, whisper, deadpan, panic).
 */
export function speakCartoonLine(
  character: CharacterName,
  text: string,
  enabled: boolean,
  voiceCast: Partial<Record<CharacterName, string>> = {},
  emotion: VoiceEmotion = 'normal'
): void {
  if (!enabled || character === 'SFX') return;
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  const clean = text.replace(/\*[^*]+\*/g, '').replace(/[()😂]/g, '').trim();
  if (!clean) return;

  try {
    window.speechSynthesis.cancel();
    const voices = getEnglishVoices();

    const makeUtterance = (
      voiceName: string | undefined,
      pitch: number,
      rate: number,
      spoken: string
    ) => {
      const u = new SpeechSynthesisUtterance(spoken);
      const picked = voiceName ? voices.find((v) => v.name === voiceName) : null;
      if (picked) u.voice = picked;
      u.pitch = Math.max(0.45, Math.min(1.9, pitch));
      u.rate = Math.max(0.7, Math.min(1.5, rate));
      u.volume = 1;
      return u;
    };

    window.speechSynthesis.resume();

    // Squad chorus scream fires rapid staggered voices so it sounds lively!
    if (character === 'ALL') {
      const u1 = makeUtterance(voiceCast.ROBIN, 1.38, 1.25, 'AAAAAHHH!');
      const u2 = makeUtterance(voiceCast['BEAST BOY'], 1.56, 1.3, 'AAAHHH!');
      window.speechSynthesis.speak(u1);
      window.speechSynthesis.speak(u2);
      return;
    }

    let pitch = 1.0;
    let rate = 1.08;
    switch (character) {
      case 'ROBIN':
        if (emotion === 'whisper') {
          pitch = 0.68;
          rate = 0.86;
        } else if (emotion === 'shout' || emotion === 'panic') {
          pitch = 1.32;
          rate = 1.24;
        } else {
          pitch = 1.12;
          rate = 1.16;
        }
        break;
      case 'RAVEN':
        pitch = 0.72;
        rate = 0.88;
        break;
      case 'STARFIRE':
        pitch = emotion === 'cheerful' ? 1.54 : 1.44;
        rate = 1.1;
        break;
      case 'CYBORG':
        pitch = emotion === 'shout' ? 0.82 : 0.62;
        rate = emotion === 'shout' ? 1.22 : 1.02;
        break;
      case 'BEAST BOY':
        pitch = 1.3;
        rate = 1.16;
        break;
    }

    const u = makeUtterance(voiceCast[character], pitch, rate, clean);
    window.speechSynthesis.speak(u);
  } catch {
    // Ignore synthesis restrictions
  }
}

export function stopCartoonSpeech(): void {
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    try {
      window.speechSynthesis.cancel();
    } catch {
      // Ignore
    }
  }
}

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Download,
  Film,
  Mic,
  MicOff,
  Pause,
  Play,
  RotateCcw,
  SkipBack,
  SkipForward,
  Subtitles,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  buildDistinctVoiceCast,
  CartoonAudioEngine,
  CartoonSfx,
  CAST_CHARACTERS,
  CharacterName,
  getEnglishVoices,
  SAMPLE_LINES,
  speakCartoonLine,
  stopCartoonSpeech,
  VoiceEmotion,
} from '../utils/cartoonAudio';
import { formatTimecode } from '../utils/videoRenderer';

type ParticleTheme = 'stars' | 'steam' | 'smoke' | 'feathers' | 'sparks' | 'none';

interface BeatCue {
  id: string;
  atSec: number;
  endSec: number;
  speaker: CharacterName;
  emotion: VoiceEmotion;
  text: string;
  imageUrl?: string; // swap to alternate lively action pose mid-scene!
  altImageUrl?: string; // rapid slapstick loop frame (e.g. chase sprint)
  altFlipSec?: number;
  sfx?: CartoonSfx;
  music?: 'none' | 'sneaky' | 'panic' | 'chase';
  zoomTarget: { scale: number; x: number; y: number };
  tiltDeg: number; // dynamic Dutch angle tilt for comic energy
  shake: number;
  bounceRate?: number; // lively squash-and-stretch talking pulse
  particles?: ParticleTheme;
  flash?: boolean;
  speedLines?: boolean;
}

interface CartoonScene {
  id: string;
  index: number;
  title: string;
  durationSec: number;
  imageUrl: string;
  imageAlt: string;
  cues: BeatCue[];
}

const SPEAKER_COLOR: Record<CharacterName, string> = {
  ROBIN: '#EF4444',
  RAVEN: '#8B5CF6',
  STARFIRE: '#F97316',
  CYBORG: '#06B6D4',
  'BEAST BOY': '#84CC16',
  ALL: '#FACC15',
  SFX: '#E5AE58',
};

export const CHICKEN_SHORT_SCENES: CartoonScene[] = [
  {
    id: 'cs1-interrogation',
    index: 1,
    title: 'The Interrogation',
    durationSec: 6.4,
    imageUrl: '/src/assets/images/chicken_s1_interrogation_1797883428371.jpg',
    imageAlt: 'Robin glaring and pointing accusingly at deadpan Raven across the kitchen counter',
    cues: [
      {
        id: 'c1a',
        atSec: 0,
        endSec: 2.7,
        speaker: 'ROBIN',
        emotion: 'normal',
        text: 'Raven, was it you?',
        sfx: 'suspense',
        music: 'sneaky',
        zoomTarget: { scale: 1.26, x: -0.14, y: -0.02 },
        tiltDeg: -2.2,
        shake: 0.14,
        bounceRate: 5.5,
        particles: 'sparks',
      },
      {
        id: 'c1b',
        atSec: 2.7,
        endSec: 6.4,
        speaker: 'RAVEN',
        emotion: 'deadpan',
        text: "I don't eat your disgusting chicken.",
        imageUrl: '/src/assets/images/chicken_s1b_raven_reply_1797883675163.jpg',
        zoomTarget: { scale: 1.24, x: 0.12, y: 0.02 },
        tiltDeg: 1.6,
        shake: 0.0,
        bounceRate: 2.2,
        flash: true,
      },
    ],
  },
  {
    id: 'cs2-confession',
    index: 2,
    title: 'The Confession',
    durationSec: 5.6,
    imageUrl: '/src/assets/images/chicken_s2_confession_1797883428621.jpg',
    imageAlt: 'Starfire joyfully raising her hand while Robin, Raven, and Cyborg freeze in shock behind her',
    cues: [
      {
        id: 'c2a',
        atSec: 0,
        endSec: 3.3,
        speaker: 'STARFIRE',
        emotion: 'cheerful',
        text: 'I have eaten the chicken!',
        sfx: 'sparkle',
        music: 'sneaky',
        zoomTarget: { scale: 1.24, x: 0.0, y: 0.14 },
        tiltDeg: 2.8,
        shake: 0.1,
        bounceRate: 7.0,
        particles: 'stars',
        flash: true,
      },
      {
        id: 'c2b',
        atSec: 3.3,
        endSec: 5.6,
        speaker: 'SFX',
        emotion: 'normal',
        text: '(Everybody freezes!)',
        sfx: 'recordScratch',
        music: 'none',
        zoomTarget: { scale: 1.32, x: 0.0, y: -0.1 },
        tiltDeg: -3.2,
        shake: 0.36,
        bounceRate: 0,
        particles: 'sparks',
        flash: true,
      },
    ],
  },
  {
    id: 'cs3-plate',
    index: 3,
    title: 'The Plate?!',
    durationSec: 9.4,
    imageUrl: '/src/assets/images/chicken_s3_plate_1797883428391.jpg',
    imageAlt: 'Cyborg jaw dropping and Robin pale blue screaming while Starfire happily crunches on a ceramic plate',
    cues: [
      {
        id: 'c3a',
        atSec: 0,
        endSec: 2.4,
        speaker: 'ROBIN',
        emotion: 'shout',
        text: 'YOU WHAT?!',
        sfx: 'dunDunDun',
        music: 'none',
        zoomTarget: { scale: 1.36, x: 0.16, y: 0.14 },
        tiltDeg: -4.2,
        shake: 0.78,
        bounceRate: 10.0,
        particles: 'sparks',
        flash: true,
        speedLines: true,
      },
      {
        id: 'c3b',
        atSec: 2.4,
        endSec: 5.9,
        speaker: 'STARFIRE',
        emotion: 'cheerful',
        text: 'It was delicious. I also ate the plate.',
        sfx: 'plateCrunch',
        music: 'sneaky',
        zoomTarget: { scale: 1.3, x: 0.02, y: -0.06 },
        tiltDeg: 2.4,
        shake: 0.18,
        bounceRate: 6.4,
        particles: 'stars',
      },
      {
        id: 'c3c',
        atSec: 5.9,
        endSec: 9.4,
        speaker: 'CYBORG',
        emotion: 'shout',
        text: 'WAIT... THE PLATE?!',
        imageUrl: '/src/assets/images/chicken_s3b_cyborg_panic_1797883674743.jpg',
        sfx: 'jawDrop',
        music: 'none',
        zoomTarget: { scale: 1.3, x: 0.0, y: 0.1 },
        tiltDeg: 4.0,
        shake: 0.85,
        bounceRate: 9.0,
        particles: 'sparks',
        flash: true,
        speedLines: true,
      },
    ],
  },
  {
    id: 'cs4-lose-mind',
    index: 4,
    title: 'Losing His Mind',
    durationSec: 5.0,
    imageUrl: '/src/assets/images/chicken_s4_lose_mind_1797883429849.jpg',
    imageAlt: 'Robin screaming with dizzy spiral eyes and steam blasting out of both ears',
    cues: [
      {
        id: 'c4a',
        atSec: 0,
        endSec: 5.0,
        speaker: 'ROBIN',
        emotion: 'panic',
        text: "I'M GOING TO LOSE MY MIND!",
        sfx: 'kettleScream',
        music: 'panic',
        zoomTarget: { scale: 1.32, x: 0.0, y: -0.04 },
        tiltDeg: -3.5,
        shake: 0.94,
        bounceRate: 12.0,
        particles: 'steam',
        flash: true,
        speedLines: true,
      },
    ],
  },
  {
    id: 'cs5-replacement',
    index: 5,
    title: 'The Twist',
    durationSec: 7.0,
    imageUrl: '/src/assets/images/chicken_s5_replacement_1797883430228.jpg',
    imageAlt: 'Goofy smug lime-green Beast Boy chicken posing in green transformation smoke on the counter',
    cues: [
      {
        id: 'c5a',
        atSec: 0,
        endSec: 2.3,
        speaker: 'SFX',
        emotion: 'normal',
        text: '*POOF!* (turns into a chicken)',
        sfx: 'poofBoingCluck',
        music: 'sneaky',
        zoomTarget: { scale: 1.24, x: 0.0, y: 0.08 },
        tiltDeg: -2.0,
        shake: 0.42,
        bounceRate: 8.5,
        particles: 'smoke',
        flash: true,
      },
      {
        id: 'c5b',
        atSec: 2.3,
        endSec: 7.0,
        speaker: 'BEAST BOY',
        emotion: 'cheeky',
        text: "Relax, bro. I'm the replacement!",
        zoomTarget: { scale: 1.32, x: 0.0, y: 0.06 },
        tiltDeg: 2.2,
        shake: 0.12,
        bounceRate: 6.2,
        particles: 'stars',
      },
    ],
  },
  {
    id: 'cs6-dinner-chase',
    index: 6,
    title: 'Dinner Is Served!',
    durationSec: 8.4,
    imageUrl: '/src/assets/images/chicken_s6_chase_finale_1797883431853.jpg',
    imageAlt: 'Robin with fire eyes chasing screaming green chicken Beast Boy with a giant fork and spoon',
    cues: [
      {
        id: 'c6a',
        atSec: 0,
        endSec: 2.9,
        speaker: 'ROBIN',
        emotion: 'whisper',
        text: '...DINNER IS SERVED.',
        sfx: 'dinnerGong',
        music: 'none',
        zoomTarget: { scale: 1.34, x: -0.14, y: -0.02 },
        tiltDeg: -3.0,
        shake: 0.35,
        bounceRate: 3.0,
        particles: 'sparks',
        flash: true,
      },
      {
        id: 'c6b',
        atSec: 2.9,
        endSec: 5.5,
        speaker: 'BEAST BOY',
        emotion: 'panic',
        text: '*(screams and runs away)*',
        imageUrl: '/src/assets/images/chicken_s6b_chicken_sprint_1797883675223.jpg',
        altImageUrl: '/src/assets/images/chicken_s6_chase_finale_1797883431853.jpg',
        altFlipSec: 0.55,
        sfx: 'chaseStart',
        music: 'chase',
        zoomTarget: { scale: 1.24, x: 0.0, y: 0.06 },
        tiltDeg: 3.8,
        shake: 0.72,
        bounceRate: 13.0,
        particles: 'feathers',
        speedLines: true,
      },
      {
        id: 'c6c',
        atSec: 5.5,
        endSec: 8.4,
        speaker: 'ALL',
        emotion: 'panic',
        text: 'AAAAAAHHHH! 😂',
        imageUrl: '/src/assets/images/chicken_s6b_chicken_sprint_1797883675223.jpg',
        altImageUrl: '/src/assets/images/chicken_s6_chase_finale_1797883431853.jpg',
        altFlipSec: 0.32,
        sfx: 'finaleCrash',
        music: 'chase',
        zoomTarget: { scale: 1.2, x: 0.0, y: 0.02 },
        tiltDeg: -4.2,
        shake: 1.0,
        bounceRate: 15.0,
        particles: 'feathers',
        flash: true,
        speedLines: true,
      },
    ],
  },
];

// Collect every unique image URL (including alternate animation frames)
const ALL_IMAGE_URLS = Array.from(
  new Set(
    CHICKEN_SHORT_SCENES.flatMap((sc) => [
      sc.imageUrl,
      ...sc.cues.flatMap((c) => [c.imageUrl, c.altImageUrl].filter(Boolean) as string[]),
    ])
  )
);

interface SelectedFormat {
  mimeType: string;
  extension: 'mp4' | 'webm';
}

function pickSupportedFormat(): SelectedFormat | null {
  if (typeof MediaRecorder === 'undefined') return null;
  const list: SelectedFormat[] = [
    { mimeType: 'video/mp4;codecs=avc1.42E01E,mp4a.40.2', extension: 'mp4' },
    { mimeType: 'video/mp4;codecs=avc1', extension: 'mp4' },
    { mimeType: 'video/mp4', extension: 'mp4' },
    { mimeType: 'video/webm;codecs=vp9,opus', extension: 'webm' },
    { mimeType: 'video/webm;codecs=vp8,opus', extension: 'webm' },
    { mimeType: 'video/webm;codecs=vp9', extension: 'webm' },
    { mimeType: 'video/webm', extension: 'webm' },
  ];
  for (const c of list) {
    if (MediaRecorder.isTypeSupported(c.mimeType)) return c;
  }
  return null;
}

function wrapWordLines(
  ctx: CanvasRenderingContext2D,
  words: string[],
  maxW: number
): string[][] {
  const lines: string[][] = [];
  let line: string[] = [];
  for (const w of words) {
    const test = [...line, w].join(' ');
    if (ctx.measureText(test).width > maxW && line.length) {
      lines.push(line);
      line = [w];
    } else {
      line.push(w);
    }
  }
  if (line.length) lines.push(line);
  return lines;
}

function drawSpeedLines(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  timeSec: number,
  alpha: number
) {
  ctx.save();
  ctx.globalAlpha = alpha;
  const cx = w / 2;
  const cy = h * 0.45;
  const outer = Math.max(w, h) * 0.9;
  const count = 30;
  ctx.strokeStyle = '#FFFFFF';
  for (let i = 0; i < count; i++) {
    const angle = (i / count) * Math.PI * 2 + Math.sin(timeSec * 15 + i) * 0.05;
    const inner = w * (0.28 + ((Math.sin(i * 3.1 + timeSec * 18) + 1) * 0.5) * 0.14);
    ctx.lineWidth = (2 + (i % 3) * 2) * (w / 720);
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(angle) * inner, cy + Math.sin(angle) * inner);
    ctx.lineTo(cx + Math.cos(angle) * outer, cy + Math.sin(angle) * outer);
    ctx.stroke();
  }
  ctx.restore();
}

function drawLivelyParticles(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  timeSec: number,
  theme: ParticleTheme | undefined
) {
  if (!theme || theme === 'none') return;
  const unit = w / 720;
  ctx.save();

  for (let i = 0; i < 14; i++) {
    const seed = Math.sin(i * 91.7 + 14.3) * 43758.5453;
    const r = seed - Math.floor(seed);

    if (theme === 'stars') {
      const px = ((r + Math.sin(timeSec * 1.8 + i) * 0.06 + 1) % 1) * w;
      const py = ((1 - ((timeSec * (0.22 + r * 0.18) + r) % 1)) * 0.8 + 0.05) * h;
      const size = (10 + (i % 4) * 5) * unit * (0.8 + 0.35 * Math.sin(timeSec * 7 + i));
      ctx.fillStyle = i % 2 === 0 ? '#FDE047' : '#FFFFFF';
      ctx.strokeStyle = '#09090B';
      ctx.lineWidth = Math.max(1.5, 2.5 * unit);
      ctx.beginPath();
      for (let p = 0; p < 8; p++) {
        const rad = p % 2 === 0 ? size : size * 0.42;
        const ang = (p * Math.PI) / 4 + timeSec * 1.5;
        if (p === 0) ctx.moveTo(px + Math.cos(ang) * rad, py + Math.sin(ang) * rad);
        else ctx.lineTo(px + Math.cos(ang) * rad, py + Math.sin(ang) * rad);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else if (theme === 'steam') {
      const side = i % 2 === 0 ? -1 : 1;
      const progress = (timeSec * 1.6 + r) % 1;
      const px = w * 0.5 + side * (160 + progress * 240) * unit;
      const py = h * 0.42 - Math.sin(progress * Math.PI) * 90 * unit + (r - 0.5) * 60 * unit;
      const rad = (24 + progress * 46) * unit;
      ctx.globalAlpha = (1 - progress) * 0.72;
      ctx.fillStyle = '#FFFFFF';
      ctx.strokeStyle = '#09090B';
      ctx.lineWidth = 2.5 * unit;
      ctx.beginPath();
      ctx.arc(px, py, rad, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else if (theme === 'smoke') {
      const progress = (timeSec * 0.9 + r) % 1;
      const ang = r * Math.PI * 2;
      const px = w * 0.5 + Math.cos(ang) * (90 + progress * 240) * unit;
      const py = h * 0.5 + Math.sin(ang) * (80 + progress * 220) * unit;
      const rad = (28 + progress * 44) * unit;
      ctx.globalAlpha = (1 - progress) * 0.55;
      ctx.fillStyle = i % 2 === 0 ? '#86EFAC' : '#BEF264';
      ctx.beginPath();
      ctx.arc(px, py, rad, 0, Math.PI * 2);
      ctx.fill();
    } else if (theme === 'feathers') {
      // Wild fluttering lime-green chicken feathers during the chase!
      const px = ((r + timeSec * (0.45 + (i % 3) * 0.14)) % 1.2 - 0.1) * w;
      const py = ((r * 0.8 + Math.sin(timeSec * 4.5 + i) * 0.15 + 0.1) % 0.95) * h;
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(timeSec * 5 * (i % 2 === 0 ? 1 : -1) + i);
      ctx.fillStyle = i % 3 === 0 ? '#A3E635' : '#65A30D';
      ctx.strokeStyle = '#09090B';
      ctx.lineWidth = 2 * unit;
      ctx.beginPath();
      ctx.ellipse(0, 0, 22 * unit, 9 * unit, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    } else if (theme === 'sparks') {
      const prog = (timeSec * 2.2 + r) % 1;
      const ang = r * Math.PI * 2;
      const px = w * 0.5 + Math.cos(ang) * (150 + prog * 230) * unit;
      const py = h * 0.4 + Math.sin(ang) * (150 + prog * 230) * unit;
      ctx.globalAlpha = (1 - prog) * 0.78;
      ctx.fillStyle = i % 2 === 0 ? '#FACC15' : '#38BDF8';
      ctx.beginPath();
      ctx.arc(px, py, (5 + (1 - prog) * 8) * unit, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

function renderShortFrame(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  img: HTMLImageElement | null,
  cue: BeatCue,
  globalTimeSec: number,
  cueElapsedSec: number,
  cueDurationSec: number,
  showCaptions: boolean
) {
  ctx.fillStyle = '#09090B';
  ctx.fillRect(0, 0, w, h);

  // Fast elastic whip-zoom with overshoot + continuous lively talking squash-stretch!
  const whipT = Math.min(1, cueElapsedSec / 0.26);
  const whipOvershoot =
    1 + 2.2 * Math.pow(whipT - 1, 3) + 1.2 * Math.pow(whipT - 1, 2);
  const baseScale =
    1.08 + (cue.zoomTarget.scale - 1.08) * whipOvershoot + Math.min(0.05, cueElapsedSec * 0.014);

  const talkWave =
    cue.bounceRate && cue.bounceRate > 0 ? Math.sin(globalTimeSec * cue.bounceRate * Math.PI) : 0;
  const scaleX = baseScale * (1 + talkWave * 0.022);
  const scaleY = baseScale * (1 - talkWave * 0.024);

  // Dynamic Dutch-angle tilt rocking gently as the character speaks
  const tiltRad =
    ((cue.tiltDeg * Math.min(1, cueElapsedSec / 0.22)) +
      Math.sin(globalTimeSec * 4.2) * (cue.bounceRate ? 0.9 : 0.2)) *
    (Math.PI / 180);

  // Comedy screen shake
  const shakeEnv = cue.shake * Math.max(0.22, 1 - cueElapsedSec / 1.4);
  const shakeX = Math.sin(globalTimeSec * 65) * shakeEnv * (w * 0.026);
  const shakeY = Math.cos(globalTimeSec * 82) * shakeEnv * (h * 0.018);

  if (img && img.complete && img.naturalWidth > 0) {
    ctx.save();
    ctx.translate(w / 2 + shakeX, h / 2 + shakeY);
    ctx.rotate(tiltRad);
    ctx.scale(scaleX, scaleY);

    const imgRatio = img.naturalWidth / img.naturalHeight;
    const canvasRatio = w / h;
    let drawW = w;
    let drawH = h;
    if (imgRatio > canvasRatio) {
      drawH = h;
      drawW = drawH * imgRatio;
    } else {
      drawW = w;
      drawH = drawW / imgRatio;
    }
    const maxShiftX = Math.max(0, (drawW * baseScale - w) * 0.35);
    const maxShiftY = Math.max(0, (drawH * baseScale - h) * 0.35);
    const offX = -cue.zoomTarget.x * (maxShiftX / baseScale);
    const offY = -cue.zoomTarget.y * (maxShiftY / baseScale) + talkWave * (h * 0.008);
    ctx.drawImage(img, -drawW / 2 + offX, -drawH / 2 + offY, drawW, drawH);
    ctx.restore();
  }

  // Lively animated particles (stars, kettle steam, transform smoke, flying green feathers!)
  drawLivelyParticles(ctx, w, h, globalTimeSec, cue.particles);

  if (cue.speedLines) {
    drawSpeedLines(ctx, w, h, globalTimeSec, 0.38);
  }

  // Crisp impact flash on cut/shock moments
  if (cue.flash && cueElapsedSec < 0.18) {
    const f = Math.pow(1 - cueElapsedSec / 0.18, 1.8) * 0.65;
    const grad = ctx.createRadialGradient(w / 2, h / 2, w * 0.05, w / 2, h / 2, h * 0.72);
    grad.addColorStop(0, `rgba(255, 255, 255, ${f.toFixed(3)})`);
    grad.addColorStop(1, 'rgba(255, 240, 170, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
  }

  // Readability gradient at bottom
  const vig = ctx.createLinearGradient(0, h * 0.64, 0, h);
  vig.addColorStop(0, 'rgba(9,9,11,0)');
  vig.addColorStop(1, 'rgba(9,9,11,0.62)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, h * 0.64, w, h * 0.36);

  // Word-by-word bouncing KARAOKE Shorts captions!
  if (showCaptions) {
    const unit = w / 720;
    const accent = SPEAKER_COLOR[cue.speaker];
    const bounceIn = cueElapsedSec < 0.16 ? 0.84 + (cueElapsedSec / 0.16) * 0.2 : 1.0;

    const words = cue.text.split(' ');
    const progress = Math.max(0, Math.min(0.999, cueElapsedSec / Math.max(0.4, cueDurationSec)));
    const activeWordIdx = Math.floor(progress * words.length);

    ctx.save();
    ctx.translate(w / 2, h - 126 * unit);
    ctx.scale(bounceIn, bounceIn);

    const fontSize = Math.round((cue.speaker === 'ALL' || cue.text === 'YOU WHAT?!' ? 42 : 34) * unit);
    ctx.font = `800 ${fontSize}px "Plus Jakarta Sans", Impact, sans-serif`;
    const wordLines = wrapWordLines(ctx, words, w * 0.82);
    const lineH = fontSize * 1.28;

    // Animated pulsing speaker badge above caption
    const tagPulse = cue.speaker !== 'SFX' ? 1 + Math.abs(talkWave) * 0.08 : 1;
    const tagY = -(wordLines.length * lineH) / 2 - 30 * unit;
    ctx.save();
    ctx.translate(0, tagY);
    ctx.scale(tagPulse, tagPulse);
    ctx.font = `800 ${Math.round(20 * unit)}px "Plus Jakarta Sans", sans-serif`;
    const tagW = Math.max(100 * unit, ctx.measureText(cue.speaker).width + 36 * unit);
    const tagH = 34 * unit;
    ctx.fillStyle = accent;
    ctx.strokeStyle = '#09090B';
    ctx.lineWidth = Math.max(2, 4 * unit);
    ctx.beginPath();
    ctx.roundRect(-tagW / 2, -tagH / 2, tagW, tagH, 999);
    ctx.fill();
    ctx.stroke();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle =
      cue.speaker === 'ALL' || cue.speaker === 'BEAST BOY' || cue.speaker === 'SFX'
        ? '#09090B'
        : '#FFFFFF';
    ctx.fillText(cue.speaker, 0, 1 * unit);
    ctx.restore();

    // Render each word with active karaoke highlight & subtle bounce
    ctx.font = `800 ${fontSize}px "Plus Jakarta Sans", Impact, sans-serif`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.miterLimit = 2;

    let globalWordCounter = 0;
    wordLines.forEach((lineWords, li) => {
      const spaceW = ctx.measureText(' ').width;
      const lineW =
        lineWords.reduce((sum, wd) => sum + ctx.measureText(wd).width, 0) +
        spaceW * Math.max(0, lineWords.length - 1);
      let cursorX = -lineW / 2;
      const baseY = (li - (wordLines.length - 1) / 2) * lineH;

      lineWords.forEach((wd) => {
        const wdW = ctx.measureText(wd).width;
        const isCurrent = globalWordCounter === activeWordIdx && cue.speaker !== 'SFX';
        const isPast = globalWordCounter < activeWordIdx;

        ctx.save();
        ctx.translate(cursorX + wdW / 2, baseY - (isCurrent ? 4 * unit : 0));
        if (isCurrent) ctx.scale(1.12, 1.12);
        ctx.textAlign = 'center';
        ctx.lineWidth = Math.max(4, 10 * unit);
        ctx.strokeStyle = '#09090B';
        ctx.fillStyle =
          cue.speaker === 'SFX'
            ? '#FDE047'
            : isCurrent
              ? accent
              : isPast
                ? '#FFFFFF'
                : 'rgba(255,255,255,0.84)';
        ctx.strokeText(wd, 0, 0);
        ctx.fillText(wd, 0, 0);
        ctx.restore();

        cursorX += wdW + spaceW;
        globalWordCounter += 1;
      });
    });

    ctx.restore();
  }
}

interface CartoonShortPlayerProps {
  exportTrigger?: number;
}

export function CartoonShortPlayer({ exportTrigger }: CartoonShortPlayerProps) {
  const [images, setImages] = useState<Record<string, HTMLImageElement | null>>({});
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [voiceCast, setVoiceCast] = useState<Partial<Record<CharacterName, string>>>({});
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTimeSec, setCurrentTimeSec] = useState(0);
  const [showCaptions, setShowCaptions] = useState(true);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [voicesEnabled, setVoicesEnabled] = useState(true);

  const [isExporting, setIsExporting] = useState(false);
  const [exportProgress, setExportProgress] = useState(0);
  const [exportRemainingSec, setExportRemainingSec] = useState(0);
  const [downloadUrl, setDownloadUrl] = useState<string | null>(null);
  const [downloadExt, setDownloadExt] = useState<'mp4' | 'webm'>('mp4');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const audioRef = useRef<CartoonAudioEngine | null>(null);
  const lastCueIdRef = useRef<string>('');
  const rafRef = useRef<number | null>(null);
  const lastMsRef = useRef<number | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const exportCancelledRef = useRef(false);
  const lastTriggerRef = useRef(exportTrigger ?? 0);
  const voiceCastRef = useRef(voiceCast);

  useEffect(() => {
    voiceCastRef.current = voiceCast;
  }, [voiceCast]);

  const timeline = useMemo(() => {
    let cursor = 0;
    const segments = CHICKEN_SHORT_SCENES.map((scene) => {
      const startSec = cursor;
      const endSec = cursor + scene.durationSec;
      cursor = endSec;
      return { scene, startSec, endSec };
    });
    return { segments, totalSec: cursor };
  }, []);

  const detectedFormat = useMemo(() => pickSupportedFormat(), []);

  // Load distinct system voices so every character gets a DIFFERENT voice automatically
  useEffect(() => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    const hydrateVoices = () => {
      const list = getEnglishVoices();
      setVoices(list);
      setVoiceCast((prev) => {
        if (Object.keys(prev).length > 0 && list.some((v) => prev.ROBIN === v.name)) {
          return prev;
        }
        return buildDistinctVoiceCast(list);
      });
    };
    hydrateVoices();
    window.speechSynthesis.addEventListener?.('voiceschanged', hydrateVoices);
    return () => {
      window.speechSynthesis.removeEventListener?.('voiceschanged', hydrateVoices);
    };
  }, []);

  useEffect(() => {
    audioRef.current = new CartoonAudioEngine();
    return () => {
      stopCartoonSpeech();
      audioRef.current?.dispose();
    };
  }, []);

  useEffect(() => {
    let active = true;
    ALL_IMAGE_URLS.forEach((url) => {
      const img = new Image();
      img.onload = () => {
        if (active) setImages((prev) => ({ ...prev, [url]: img }));
      };
      img.onerror = () => {
        if (active) setImages((prev) => ({ ...prev, [url]: null }));
      };
      img.src = url;
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    audioRef.current?.setMuted(!soundEnabled);
    if (!soundEnabled) stopCartoonSpeech();
  }, [soundEnabled]);

  useEffect(() => {
    if (!voicesEnabled) stopCartoonSpeech();
  }, [voicesEnabled]);

  const getActiveBeat = useCallback(
    (timeSec: number) => {
      const clamped = Math.max(0, Math.min(timeline.totalSec - 0.01, timeSec));
      const seg =
        timeline.segments.find((s) => clamped >= s.startSec && clamped < s.endSec) ??
        timeline.segments[timeline.segments.length - 1];
      const localSec = Math.max(0, clamped - seg.startSec);
      const cue =
        seg.scene.cues.find((c) => localSec >= c.atSec && localSec < c.endSec) ??
        seg.scene.cues[seg.scene.cues.length - 1];
      const cueElapsed = Math.max(0, localSec - cue.atSec);
      const cueDuration = Math.max(0.5, cue.endSec - cue.atSec);

      // Select active pose image (including rapid slapstick chase flips!)
      let imgUrl = cue.imageUrl ?? seg.scene.imageUrl;
      if (cue.altImageUrl && cue.altFlipSec && cue.altFlipSec > 0) {
        const flipIndex = Math.floor(cueElapsed / cue.altFlipSec);
        if (flipIndex % 2 === 1) {
          imgUrl = cue.altImageUrl;
        }
      }
      return { seg, cue, localSec, cueElapsed, cueDuration, imgUrl };
    },
    [timeline]
  );

  // Paint frame when paused or settings change
  useEffect(() => {
    if (isPlaying || isExporting) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    if (canvas.width !== 720 || canvas.height !== 1280) {
      canvas.width = 720;
      canvas.height = 1280;
    }
    const { cue, cueElapsed, cueDuration, imgUrl } = getActiveBeat(currentTimeSec);
    renderShortFrame(
      ctx,
      720,
      1280,
      images[imgUrl] ?? null,
      cue,
      currentTimeSec,
      Math.max(0.28, cueElapsed),
      cueDuration,
      showCaptions
    );
  }, [currentTimeSec, isPlaying, isExporting, images, showCaptions, getActiveBeat]);

  // Live playback loop
  useEffect(() => {
    if (!isPlaying || isExporting) {
      audioRef.current?.stopMusic();
      stopCartoonSpeech();
      lastMsRef.current = null;
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      return;
    }

    let t = currentTimeSec;
    if (t >= timeline.totalSec - 0.15) {
      t = 0;
      setCurrentTimeSec(0);
    }

    const tick = (nowMs: number) => {
      if (lastMsRef.current === null) lastMsRef.current = nowMs;
      const dt = Math.min(0.1, (nowMs - lastMsRef.current) / 1000);
      lastMsRef.current = nowMs;
      t += dt;

      if (t >= timeline.totalSec) {
        setCurrentTimeSec(timeline.totalSec);
        setIsPlaying(false);
        return;
      }

      const { cue, cueElapsed, cueDuration, imgUrl } = getActiveBeat(t);
      if (cue.id !== lastCueIdRef.current) {
        lastCueIdRef.current = cue.id;
        if (cue.music) audioRef.current?.setMusicMode(cue.music);
        if (cue.sfx) audioRef.current?.playSfx(cue.sfx);
        audioRef.current?.playCharacterBlip(cue.speaker, cue.emotion);
        if (voicesEnabled && soundEnabled) {
          speakCartoonLine(cue.speaker, cue.text, true, voiceCastRef.current, cue.emotion);
        }
      }

      const canvas = canvasRef.current;
      const ctx = canvas?.getContext('2d');
      if (canvas && ctx) {
        renderShortFrame(
          ctx,
          720,
          1280,
          images[imgUrl] ?? null,
          cue,
          t,
          cueElapsed,
          cueDuration,
          showCaptions
        );
      }
      setCurrentTimeSec(t);
      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      audioRef.current?.stopMusic();
      stopCartoonSpeech();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isPlaying, isExporting, images, showCaptions, voicesEnabled, soundEnabled, getActiveBeat, timeline.totalSec]);

  const handleTogglePlay = () => {
    if (isExporting) return;
    audioRef.current?.unlock();
    if (!isPlaying) {
      lastCueIdRef.current = '';
      if (currentTimeSec >= timeline.totalSec - 0.15) setCurrentTimeSec(0);
      setIsPlaying(true);
    } else {
      setIsPlaying(false);
    }
  };

  const handleJumpScene = (sceneIdx: number) => {
    audioRef.current?.unlock();
    const clamped = Math.max(0, Math.min(timeline.segments.length - 1, sceneIdx));
    lastCueIdRef.current = '';
    setCurrentTimeSec(timeline.segments[clamped].startSec);
    setIsPlaying(true);
  };

  const handleCancelExport = () => {
    exportCancelledRef.current = true;
    audioRef.current?.stopMusic();
    try {
      if (recorderRef.current && recorderRef.current.state !== 'inactive') {
        recorderRef.current.stop();
      }
    } catch {
      // Ignore
    }
    setIsExporting(false);
  };

  const handleExport = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas || isExporting) return;
    const format = pickSupportedFormat();
    if (!format || typeof canvas.captureStream !== 'function') {
      setErrorMsg('Video recording is not supported in this browser. Try Chrome, Edge, or Safari.');
      return;
    }

    setErrorMsg(null);
    setIsPlaying(false);
    stopCartoonSpeech();
    setIsExporting(true);
    setExportProgress(0);
    setExportRemainingSec(Math.ceil(timeline.totalSec));
    setDownloadExt(format.extension);
    setDownloadUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return null;
    });
    exportCancelledRef.current = false;

    const exportEngine = new CartoonAudioEngine();
    exportEngine.unlock();
    exportEngine.setMuted(!soundEnabled);

    canvas.width = 1080;
    canvas.height = 1920;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      exportEngine.dispose();
      setIsExporting(false);
      return;
    }

    const stream = canvas.captureStream(30);
    const audioStream = exportEngine.getRecordableStream();
    if (audioStream) {
      audioStream.getAudioTracks().forEach((tr) => stream.addTrack(tr));
    }

    const chunks: BlobPart[] = [];
    const recorder = new MediaRecorder(stream, {
      mimeType: format.mimeType,
      videoBitsPerSecond: 6_500_000,
    });
    recorderRef.current = recorder;

    const filename = `who-ate-the-chicken-youtube-short.${format.extension}`;
    recorder.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) chunks.push(ev.data);
    };
    recorder.onstop = () => {
      exportEngine.stopMusic();
      exportEngine.dispose();
      canvas.width = 720;
      canvas.height = 1280;
      if (exportCancelledRef.current) {
        setIsExporting(false);
        return;
      }
      const blob = new Blob(chunks, { type: format.mimeType });
      const url = URL.createObjectURL(blob);
      setDownloadUrl(url);
      setExportProgress(100);
      setExportRemainingSec(0);
      setIsExporting(false);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    };

    const startWall = performance.now();
    let lastCue = '';
    recorder.start(250);

    const recordTick = (nowMs: number) => {
      if (exportCancelledRef.current) return;
      const elapsed = (nowMs - startWall) / 1000;
      if (elapsed >= timeline.totalSec) {
        if (recorder.state !== 'inactive') recorder.stop();
        return;
      }

      const { cue, cueElapsed, cueDuration, imgUrl } = getActiveBeat(elapsed);
      if (cue.id !== lastCue) {
        lastCue = cue.id;
        if (cue.music) exportEngine.setMusicMode(cue.music);
        if (cue.sfx) exportEngine.playSfx(cue.sfx);
        exportEngine.playCharacterBlip(cue.speaker, cue.emotion);
      }
      renderShortFrame(
        ctx,
        1080,
        1920,
        images[imgUrl] ?? null,
        cue,
        elapsed,
        cueElapsed,
        cueDuration,
        showCaptions
      );
      setCurrentTimeSec(elapsed);
      setExportProgress(Math.min(99, (elapsed / timeline.totalSec) * 100));
      setExportRemainingSec(Math.max(1, Math.ceil(timeline.totalSec - elapsed)));
      requestAnimationFrame(recordTick);
    };

    requestAnimationFrame(recordTick);
  }, [isExporting, timeline.totalSec, soundEnabled, getActiveBeat, images, showCaptions]);

  useEffect(() => {
    if (exportTrigger && exportTrigger !== lastTriggerRef.current) {
      lastTriggerRef.current = exportTrigger;
      handleExport();
    }
  }, [exportTrigger, handleExport]);

  const activeInfo = getActiveBeat(currentTimeSec);
  const loadedCount = ALL_IMAGE_URLS.filter((u) => Boolean(images[u])).length;
  const allReady = loadedCount === ALL_IMAGE_URLS.length;
  const progressPct = timeline.totalSec > 0 ? Math.min(100, (currentTimeSec / timeline.totalSec) * 100) : 0;
  const formatLabel = (detectedFormat?.extension ?? 'webm').toUpperCase();
  const outputFilename = `who-ate-the-chicken-youtube-short.${downloadExt}`;

  return (
    <div className="w-full">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs text-stone-400">
        <div className="flex items-center gap-2">
          <span className="text-[#F5F2EB] font-medium">
            {String(activeInfo.seg.scene.index).padStart(2, '0')}. {activeInfo.seg.scene.title}
          </span>
          <span aria-hidden="true">·</span>
          <span>9:16 YouTube Short</span>
          <span aria-hidden="true">·</span>
          <span className="font-mono tabular-nums">{formatTimecode(timeline.totalSec)}</span>
        </div>
        <button
          type="button"
          disabled={!allReady || isExporting}
          onClick={handleExport}
          className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#E5AE58] px-3.5 text-xs font-semibold text-[#09090B] hover:bg-[#F0BE70] disabled:opacity-50"
        >
          <Film className="h-3.5 w-3.5" aria-hidden="true" />
          Download Short ({formatLabel})
        </button>
      </div>

      {/* 9:16 Vertical Cartoon Stage */}
      <div className="relative mx-auto w-full max-w-[380px] aspect-[9/16] overflow-hidden rounded-xl border border-white/10 bg-[#09090B]">
        <canvas
          ref={canvasRef}
          onClick={handleTogglePlay}
          className="block h-full w-full cursor-pointer select-none"
          aria-label="Who Ate the Chicken lively animated YouTube Short"
        />
        {!isPlaying && !isExporting && (
          <button
            type="button"
            onClick={handleTogglePlay}
            aria-label="Play cartoon short"
            className="group absolute inset-0 flex items-center justify-center bg-black/20 hover:bg-black/30 transition-colors"
          >
            <span className="flex h-20 w-20 items-center justify-center rounded-full border border-[#F5F2EB]/40 bg-[#09090B]/70 text-[#F5F2EB] backdrop-blur-sm transition-transform group-hover:scale-105 group-hover:border-[#E5AE58]">
              <Play className="ml-1 h-8 w-8 fill-current" aria-hidden="true" />
            </span>
          </button>
        )}
      </div>

      {/* Transport Bar */}
      <div className="mt-4 rounded-xl border border-white/10 bg-[#121215] px-4 py-3.5 sm:px-5">
        <div className="relative flex items-center py-2">
          <div className="pointer-events-none absolute inset-x-0 top-1/2 h-[3px] -translate-y-1/2 rounded-full bg-white/15">
            <div className="h-full rounded-full bg-[#E5AE58]" style={{ width: `${progressPct}%` }} />
            {timeline.segments.slice(1).map((seg) => (
              <span
                key={seg.scene.id}
                className="absolute top-1/2 h-2.5 w-[2px] -translate-y-1/2 bg-[#09090B]"
                style={{ left: `${(seg.startSec / timeline.totalSec) * 100}%` }}
              />
            ))}
          </div>
          <input
            type="range"
            min={0}
            max={timeline.totalSec}
            step={0.1}
            value={Math.min(currentTimeSec, timeline.totalSec)}
            onChange={(e) => {
              lastCueIdRef.current = '';
              setCurrentTimeSec(parseFloat(e.target.value));
            }}
            aria-label="Seek cartoon timeline"
            className="cinema-slider relative z-10 w-full"
          />
        </div>

        <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={isExporting}
              onClick={handleTogglePlay}
              className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#E5AE58] px-4 text-xs font-semibold text-[#09090B] hover:bg-[#F0BE70] disabled:opacity-50"
            >
              {isPlaying ? (
                <>
                  <Pause className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                  Pause
                </>
              ) : (
                <>
                  <Play className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                  {currentTimeSec >= timeline.totalSec - 0.2 ? 'Replay' : 'Play'}
                </>
              )}
            </button>
            <button
              type="button"
              onClick={() => handleJumpScene(activeInfo.seg.scene.index - 2)}
              aria-label="Previous scene"
              className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-stone-300 hover:bg-white/10"
            >
              <SkipBack className="h-4 w-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => handleJumpScene(activeInfo.seg.scene.index)}
              aria-label="Next scene"
              className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-stone-300 hover:bg-white/10"
            >
              <SkipForward className="h-4 w-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => handleJumpScene(0)}
              aria-label="Restart short"
              className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-stone-300 hover:bg-white/10"
            >
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
            </button>
            <span className="ml-2 font-mono text-xs tabular-nums text-stone-300">
              {formatTimecode(currentTimeSec)}{' '}
              <span className="text-stone-500">/ {formatTimecode(timeline.totalSec)}</span>
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setVoicesEnabled((v) => !v)}
              title="Toggle distinct character voices"
              className={`inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-xs font-medium ${
                voicesEnabled ? 'bg-white/10 text-[#F5F2EB]' : 'text-stone-400 hover:bg-white/5'
              }`}
            >
              {voicesEnabled ? (
                <Mic className="h-3.5 w-3.5 text-[#E5AE58]" aria-hidden="true" />
              ) : (
                <MicOff className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              Voices
            </button>
            <button
              type="button"
              onClick={() => {
                audioRef.current?.unlock();
                setSoundEnabled((v) => !v);
              }}
              className={`inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-xs font-medium ${
                soundEnabled ? 'bg-white/10 text-[#F5F2EB]' : 'text-stone-400 hover:bg-white/5'
              }`}
            >
              {soundEnabled ? (
                <Volume2 className="h-3.5 w-3.5 text-[#E5AE58]" aria-hidden="true" />
              ) : (
                <VolumeX className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              Music &amp; SFX
            </button>
            <button
              type="button"
              onClick={() => setShowCaptions((v) => !v)}
              className={`inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-xs font-medium ${
                showCaptions ? 'bg-white/10 text-[#F5F2EB]' : 'text-stone-400 hover:bg-white/5'
              }`}
            >
              <Subtitles
                className={`h-3.5 w-3.5 ${showCaptions ? 'text-[#E5AE58]' : ''}`}
                aria-hidden="true"
              />
              Captions
            </button>
          </div>
        </div>
      </div>

      {/* Distinct Character Voice Cast Strip */}
      <div className="mt-5 rounded-xl border border-white/10 bg-[#121215] p-4 sm:p-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="text-sm font-medium text-[#F5F2EB]">
            Distinct Character Voices (Auto-Cast)
          </h3>
          <span className="text-[11px] text-stone-500">
            Click Hear to test any voice or swap it below
          </span>
        </div>
        <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
          {CAST_CHARACTERS.map((char) => {
            const sample = SAMPLE_LINES[char];
            const accent = SPEAKER_COLOR[char];
            return (
              <div
                key={char}
                className="flex flex-col gap-2 rounded-lg border border-white/10 bg-[#09090B] p-2.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span
                    className="inline-flex items-center gap-1.5 text-xs font-semibold"
                    style={{ color: accent }}
                  >
                    <span
                      className="h-2 w-2 rounded-full"
                      style={{ backgroundColor: accent }}
                      aria-hidden="true"
                    />
                    {char}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      audioRef.current?.unlock();
                      audioRef.current?.playCharacterBlip(char, sample.emotion);
                      speakCartoonLine(char, sample.text, true, voiceCast, sample.emotion);
                    }}
                    className="rounded px-2 py-0.5 text-[11px] font-medium text-stone-300 bg-white/10 hover:bg-white/20"
                  >
                    Hear
                  </button>
                </div>
                <select
                  aria-label={`Select voice for ${char}`}
                  value={voiceCast[char] ?? ''}
                  onChange={(e) => {
                    const nextName = e.target.value;
                    setVoiceCast((prev) => ({ ...prev, [char]: nextName }));
                  }}
                  className="w-full rounded border border-white/10 bg-[#121215] px-2 py-1 text-[11px] text-stone-300 focus:border-[#E5AE58] focus:outline-none truncate"
                >
                  {voices.length === 0 ? (
                    <option value="">System Default</option>
                  ) : (
                    voices.map((v) => (
                      <option key={v.name} value={v.name}>
                        {v.name}
                      </option>
                    ))
                  )}
                </select>
              </div>
            );
          })}
        </div>
      </div>

      {isExporting && (
        <div className="mt-4 rounded-xl border border-[#E5AE58]/30 bg-[#121215] p-4">
          <div className="flex items-center justify-between text-xs">
            <span className="text-stone-200">
              Recording animated Short with music, SFX &amp; vocal cues · ~
              {formatTimecode(exportRemainingSec)} left
            </span>
            <div className="flex items-center gap-3">
              <span className="font-mono tabular-nums text-[#E5AE58]">
                {Math.round(exportProgress)}%
              </span>
              <button
                type="button"
                onClick={handleCancelExport}
                className="text-stone-400 hover:text-[#F5F2EB] underline"
              >
                Cancel
              </button>
            </div>
          </div>
          <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-white/10">
            <div
              className="h-full rounded-full bg-[#E5AE58] transition-all duration-150"
              style={{ width: `${exportProgress}%` }}
            />
          </div>
        </div>
      )}

      {downloadUrl && !isExporting && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E5AE58]/35 bg-[#E5AE58]/10 p-4">
          <div className="min-w-0">
            <div className="text-sm font-medium text-[#F5F2EB]">Your YouTube Short is ready</div>
            <div className="mt-0.5 font-mono text-xs text-stone-300 truncate">{outputFilename}</div>
          </div>
          <a
            href={downloadUrl}
            download={outputFilename}
            className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#E5AE58] px-4 text-xs font-semibold text-[#09090B] hover:bg-[#F0BE70]"
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            Save {downloadExt.toUpperCase()}
          </a>
        </div>
      )}

      {errorMsg && <p className="mt-3 text-xs text-amber-300">{errorMsg}</p>}

      {/* 6-Panel Storyboard Strip */}
      <div className="mt-8 border-t border-white/10 pt-6">
        <div className="flex items-baseline justify-between gap-2">
          <h2 className="font-serif text-2xl font-semibold text-[#F5F2EB]">
            Six Scenes · 9 Animated Poses · {formatTimecode(timeline.totalSec)} Total
          </h2>
          {!allReady && (
            <span className="text-xs text-amber-300">
              Loading panels ({loadedCount}/{ALL_IMAGE_URLS.length})…
            </span>
          )}
        </div>
        <div className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
          {timeline.segments.map(({ scene, startSec }, idx) => {
            const isActive = scene.id === activeInfo.seg.scene.id;
            return (
              <button
                key={scene.id}
                type="button"
                onClick={() => handleJumpScene(idx)}
                className="group text-left rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5AE58]"
              >
                <div
                  className={`relative aspect-[3/4] w-full overflow-hidden rounded-lg border transition-colors bg-[#121215] ${
                    isActive ? 'border-[#E5AE58]' : 'border-white/10 group-hover:border-white/30'
                  }`}
                >
                  <img
                    src={scene.imageUrl}
                    alt={scene.imageAlt}
                    className="h-full w-full object-cover object-top transition-transform duration-300 group-hover:scale-105"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-transparent" />
                  <span className="absolute bottom-1.5 left-2 font-mono text-[11px] tabular-nums text-[#F5F2EB]">
                    {formatTimecode(startSec)}
                  </span>
                  <Play
                    className="absolute bottom-1.5 right-2 h-3 w-3 fill-current text-[#F5F2EB]"
                    aria-hidden="true"
                  />
                </div>
                <div
                  className={`mt-2 text-xs font-medium truncate ${
                    isActive ? 'text-[#E5AE58]' : 'text-stone-200'
                  }`}
                >
                  {String(scene.index).padStart(2, '0')}. {scene.title}
                </div>
                <div className="mt-0.5 text-[11px] text-stone-500 truncate">
                  {scene.durationSec.toFixed(0)}s · {scene.cues.length}{' '}
                  {scene.cues.length === 1 ? 'beat' : 'beats'}
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

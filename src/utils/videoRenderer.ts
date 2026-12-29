import { FILM_META, SaharaChapter } from '../data/saharaChapters';

export type VideoAspect = '16:9' | '9:16';
export type CutStyle = 'dissolve' | 'impact' | 'clean';

export interface DustMote {
  x: number;
  y: number;
  radius: number;
  speedX: number;
  speedY: number;
  alpha: number;
  phase: number;
}

export interface RenderOptions {
  chapters: SaharaChapter[];
  images: Record<string, HTMLImageElement | null>;
  currentTimeSec: number;
  aspect: VideoAspect;
  showCaptions: boolean;
  showLetterbox: boolean;
  showOverlays?: boolean;
  showSiteLabels?: boolean;
  cutStyle?: CutStyle;
  reducedMotion: boolean;
  dustMotes: DustMote[];
  isExport?: boolean;
}

export interface ChapterTiming {
  chapter: SaharaChapter;
  startSec: number;
  endSec: number;
}

export function getTimeline(chapters: SaharaChapter[]): {
  segments: ChapterTiming[];
  totalSec: number;
} {
  let cursor = 0;
  const segments: ChapterTiming[] = chapters.map((chapter) => {
    const startSec = cursor;
    const endSec = cursor + chapter.durationSec;
    cursor = endSec;
    return { chapter, startSec, endSec };
  });
  return { segments, totalSec: cursor };
}

export function getActiveSegment(
  segments: ChapterTiming[],
  timeSec: number
): { current: ChapterTiming; next: ChapterTiming | null; localSec: number; progress: number } {
  const clamped = Math.max(0, timeSec);
  for (let i = 0; i < segments.length; i++) {
    const seg = segments[i];
    if (clamped < seg.endSec || i === segments.length - 1) {
      const localSec = Math.min(seg.chapter.durationSec, Math.max(0, clamped - seg.startSec));
      const progress = seg.chapter.durationSec > 0 ? localSec / seg.chapter.durationSec : 0;
      const next = i < segments.length - 1 ? segments[i + 1] : null;
      return { current: seg, next, localSec, progress };
    }
  }
  const fallback = segments[0];
  return { current: fallback, next: null, localSec: 0, progress: 0 };
}

export function createDustMotes(count = 48): DustMote[] {
  const motes: DustMote[] = [];
  for (let i = 0; i < count; i++) {
    const seed = Math.sin(i * 127.1 + 311.7) * 43758.5453;
    const rand = (n: number) => {
      const s = Math.sin(seed + n * 41.3) * 43758.5453;
      return s - Math.floor(s);
    };
    motes.push({
      x: rand(1),
      y: rand(2),
      radius: 0.7 + rand(3) * 2.1,
      speedX: 0.008 + rand(4) * 0.018,
      speedY: -0.002 + rand(5) * 0.004,
      alpha: 0.14 + rand(6) * 0.34,
      phase: rand(7) * Math.PI * 2,
    });
  }
  return motes;
}

function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/** Splits chapter narration into natural subtitle cues proportional to character length. */
export function buildChapterCues(
  chapter: SaharaChapter
): Array<{ text: string; startRatio: number; endRatio: number }> {
  const clean = chapter.narration.replace(/\s+/g, ' ').trim();
  if (!clean) return [];
  const sentences = clean.match(/[^.!?]+[.!?]+(?:\s|$)|[^.!?]+$/g) ?? [clean];

  const chunks: string[] = [];
  for (const s of sentences) {
    const trimmed = s.trim();
    if (trimmed.length <= 105) {
      chunks.push(trimmed);
    } else {
      // Split long sentences softly near midpoint comma/em-dash/space
      const mid = Math.floor(trimmed.length / 2);
      const breakCandidates = [
        trimmed.indexOf('—', Math.max(0, mid - 25)),
        trimmed.indexOf(',', Math.max(0, mid - 22)),
        trimmed.indexOf(' ', mid),
      ].filter((idx) => idx > 22 && idx < trimmed.length - 18);
      const splitAt = breakCandidates.length ? breakCandidates[0] + 1 : mid;
      chunks.push(trimmed.slice(0, splitAt).trim());
      chunks.push(trimmed.slice(splitAt).trim());
    }
  }

  const totalChars = chunks.reduce((sum, c) => sum + Math.max(12, c.length), 0);
  const startPad = 0.04;
  const usable = 0.89;
  let cursor = startPad;
  return chunks.map((text) => {
    const weight = Math.max(12, text.length) / totalChars;
    const span = weight * usable;
    const cue = { text, startRatio: cursor, endRatio: cursor + span };
    cursor += span;
    return cue;
  });
}

function drawCoverImage(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement | null,
  fallbackGradient: string,
  width: number,
  height: number,
  scale: number,
  offsetX: number,
  offsetY: number,
  alpha: number
) {
  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1, alpha));

  if (!img || !img.complete || img.naturalWidth === 0) {
    const grad = ctx.createLinearGradient(0, 0, width, height);
    if (fallbackGradient.includes('#1C3B38')) {
      grad.addColorStop(0, '#2D231A');
      grad.addColorStop(1, '#1C3B38');
    } else if (fallbackGradient.includes('#0D2036')) {
      grad.addColorStop(0, '#0D2036');
      grad.addColorStop(1, '#5C462A');
    } else {
      grad.addColorStop(0, '#2B211A');
      grad.addColorStop(1, '#121215');
    }
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);
    ctx.restore();
    return;
  }

  const imgRatio = img.naturalWidth / img.naturalHeight;
  const canvasRatio = width / height;
  let drawW = width;
  let drawH = height;

  if (imgRatio > canvasRatio) {
    drawH = height * scale;
    drawW = drawH * imgRatio;
  } else {
    drawW = width * scale;
    drawH = drawW / imgRatio;
  }

  const maxShiftX = Math.max(0, (drawW - width) * 0.5);
  const maxShiftY = Math.max(0, (drawH - height) * 0.5);
  const dx = (width - drawW) / 2 - offsetX * maxShiftX * 1.8;
  const dy = (height - drawH) / 2 - offsetY * maxShiftY * 1.8;

  ctx.drawImage(img, dx, dy, drawW, drawH);
  ctx.restore();
}

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const words = text.split(' ');
  const lines: string[] = [];
  let line = '';
  for (const word of words) {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && line) {
      lines.push(line);
      line = word;
    } else {
      line = test;
    }
  }
  if (line) lines.push(line);
  return lines;
}

type MotionFxType = NonNullable<SaharaChapter['motionFx']>;

function seededUnit(seed: number): number {
  const s = Math.sin(seed * 127.1 + 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

/**
 * Seamless blended atmospheric wind haze for real desert footage:
 * Zero drawn lines, zero sharp strokes, zero sparkles or floating dots.
 * Uses soft-light and low-opacity screen radial mist clouds color-matched to warm Saharan sand
 * so moving air melts straight into the photograph.
 */
function drawDesertMotionLayer(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  timeSec: number,
  fx: MotionFxType,
  alphaWeight: number
): void {
  if (alphaWeight <= 0.01) return;

  const isAvalanche = fx === 'dune-avalanche';
  const isBootSlide = fx === 'boot-slide';
  const isShimmer = fx === 'grain-shimmer';

  // Slow organic wind swell — never frantic or mechanical
  const gust =
    0.72 +
    0.18 * Math.sin(timeSec * 0.65) +
    0.1 * Math.cos(timeSec * 0.34 + 0.8);

  ctx.save();

  // Pass 1: Soft-light atmospheric drift blended directly into dune highlights & shadows
  ctx.globalCompositeOperation = 'soft-light';
  const cloudCount = isShimmer ? 3 : 6;
  for (let i = 0; i < cloudCount; i++) {
    const baseSpeed = isShimmer ? 0.035 : isAvalanche || isBootSlide ? 0.14 : 0.1;
    const speed = baseSpeed * (0.72 + seededUnit(i * 11.3 + 1) * 0.58);
    const phase = seededUnit(i * 7.9 + 2);
    const travel = (phase + timeSec * speed) % 2.2;
    const cx = (travel - 0.6) * width;
    const baseY = 0.25 + seededUnit(i * 17.1 + 3) * 0.6;
    const slope = isAvalanche || isBootSlide ? (travel - 0.9) * height * 0.14 : 0;
    const cy = baseY * height + slope + Math.sin(timeSec * 0.42 + i * 2.1) * height * 0.035;

    const rx = width * (0.58 + seededUnit(i * 5.7 + 4) * 0.48);
    const ry = height * (0.14 + seededUnit(i * 9.3 + 5) * 0.16);
    const angle = isAvalanche ? 0.22 : isBootSlide ? 0.16 : -0.04;
    const strength =
      (isShimmer ? 0.18 : isAvalanche || isBootSlide ? 0.34 : 0.26) *
      gust *
      alphaWeight;

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(angle);
    ctx.scale(1, ry / Math.max(1, rx));
    const grad = ctx.createRadialGradient(0, 0, rx * 0.02, 0, 0, rx);
    grad.addColorStop(0, `rgba(235, 210, 172, ${Math.min(0.45, strength).toFixed(3)})`);
    grad.addColorStop(0.5, `rgba(210, 178, 134, ${(Math.min(0.45, strength) * 0.45).toFixed(3)})`);
    grad.addColorStop(1, 'rgba(200, 168, 124, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(0, 0, rx, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Pass 2: Whisper-thin sunlit sand haze lifting off the ridge (screen blend, ultra-feathered)
  if (!isShimmer) {
    ctx.globalCompositeOperation = 'screen';
    const wispCount = 4;
    for (let i = 0; i < wispCount; i++) {
      const speed = (isAvalanche ? 0.18 : isBootSlide ? 0.2 : 0.12) * (0.75 + seededUnit(i * 19.7) * 0.5);
      const travel = (seededUnit(i * 13.1 + 7) + timeSec * speed) % 2.1;
      const cx = (travel - 0.55) * width;
      const cy =
        (isBootSlide ? 0.52 : 0.38) * height +
        seededUnit(i * 23.3 + 11) * height * 0.36 +
        (isAvalanche ? (travel - 0.8) * height * 0.16 : 0);
      const rx = width * (0.55 + seededUnit(i * 6.3 + 13) * 0.4);
      const ry = height * (0.09 + seededUnit(i * 8.1 + 17) * 0.1);
      const hazeAlpha = (isAvalanche || isBootSlide ? 0.085 : 0.06) * gust * alphaWeight;

      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(isAvalanche ? 0.2 : isBootSlide ? 0.14 : -0.02);
      ctx.scale(1, ry / Math.max(1, rx));
      const hazeGrad = ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
      hazeGrad.addColorStop(0, `rgba(232, 208, 170, ${hazeAlpha.toFixed(3)})`);
      hazeGrad.addColorStop(0.55, `rgba(218, 188, 144, ${(hazeAlpha * 0.4).toFixed(3)})`);
      hazeGrad.addColorStop(1, 'rgba(218, 188, 144, 0)');
      ctx.fillStyle = hazeGrad;
      ctx.beginPath();
      ctx.arc(0, 0, rx, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  ctx.restore();
}

/** Computes wide-shot motion plus crisp mid-scene editorial cut-in zoom crops. */
function computeSceneCamera(
  chapter: SaharaChapter,
  progress: number,
  localSec: number,
  currentTimeSec: number,
  isImpact: boolean,
  isClean: boolean,
  reducedMotion: boolean
): { scale: number; x: number; y: number; cutFlash: number } {
  const { cameraStart, cameraEnd, cutInFocus } = chapter;
  const motionProgress = reducedMotion
    ? 0.5
    : isImpact
      ? 1 - Math.pow(1 - progress, 2.2)
      : isClean
        ? progress * 0.72 + easeInOutCubic(progress) * 0.28
        : easeInOutCubic(progress);

  // Subtle dramatic entrance settle at the start of each scene
  const isDramaticCut = Boolean(chapter.motionFx || chapter.openingQuestion);
  const entranceSettle =
    !reducedMotion && isDramaticCut && localSec < 0.75
      ? Math.pow(1 - localSec / 0.75, 2.4) * (chapter.openingQuestion ? 0.095 : 0.048)
      : 0;
  const punchZoom =
    isImpact && !reducedMotion && chapter.index > 1 && localSec < 0.35
      ? (1 - localSec / 0.35) * 0.045
      : 0;

  // Editorial mid-scene cut-in: switches cleanly from wide establishing shot to tight focal close-up
  let scale = cameraStart.scale + (cameraEnd.scale - cameraStart.scale) * motionProgress;
  let x = cameraStart.x + (cameraEnd.x - cameraStart.x) * motionProgress;
  let y = cameraStart.y + (cameraEnd.y - cameraStart.y) * motionProgress;
  let cutFlash = 0;

  if (!reducedMotion && cutInFocus && progress >= 0.52) {
    const cutLocal = progress - 0.52;
    const cutSpan = 0.48;
    const cutProg = Math.max(0, Math.min(1, cutLocal / cutSpan));
    const cutEase = cutProg * 0.7 + easeInOutCubic(cutProg) * 0.3;
    const cutSec = cutLocal * Math.max(1, chapter.durationSec);
    // Tiny settling snap right at the cut-in frame
    const cutSnap = cutSec < 0.22 ? (1 - cutSec / 0.22) * 0.032 : 0;
    cutFlash = cutSec < 0.16 ? Math.pow(1 - cutSec / 0.16, 1.8) * 0.16 : 0;

    scale = cutInFocus.scale + cutEase * 0.08 + cutSnap;
    x = cutInFocus.x + (cameraEnd.x - cutInFocus.x) * cutEase * 0.38;
    y = cutInFocus.y + (cameraEnd.y - cutInFocus.y) * cutEase * 0.38;
  }

  // Barely-perceptible organic breath drift on active scenes (never shaky)
  const driftX =
    !reducedMotion && chapter.motionFx && chapter.motionFx !== 'grain-shimmer'
      ? Math.sin(currentTimeSec * 0.7) * 0.004
      : 0;
  const driftY =
    !reducedMotion && chapter.motionFx && chapter.motionFx !== 'grain-shimmer'
      ? Math.cos(currentTimeSec * 0.55) * 0.003
      : 0;

  return {
    scale: scale + entranceSettle + punchZoom,
    x: x + driftX,
    y: y + driftY,
    cutFlash,
  };
}

/** Razor-thin, blended 105 Hz acoustic resonance line along the safe bottom margin. */
function drawResonanceWave(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  timeSec: number,
  alpha: number,
  unit: number
): void {
  if (alpha <= 0.01) return;
  const waveW = width * 0.34;
  const startX = (width - waveW) / 2;
  const baseY = height - Math.round(52 * unit);
  const amp = Math.round(11 * unit);
  const samples = 56;

  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
  ctx.lineCap = 'round';
  ctx.strokeStyle = 'rgba(229, 174, 88, 0.72)';
  ctx.lineWidth = Math.max(1.5, Math.round(2.2 * unit));
  ctx.beginPath();
  for (let i = 0; i <= samples; i++) {
    const t = i / samples;
    const env = Math.pow(Math.sin(t * Math.PI), 1.6);
    const wave =
      Math.sin(t * 16 - timeSec * 7.2) * 0.65 +
      Math.sin(t * 28 + timeSec * 4.1) * 0.35;
    const px = startX + t * waveW;
    const py = baseY + wave * amp * env;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.stroke();
  ctx.restore();
}

export function renderDocumentaryFrame(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  options: RenderOptions
): void {
  const {
    chapters,
    images,
    currentTimeSec,
    aspect,
    showCaptions,
    showLetterbox,
    showOverlays = false,
    showSiteLabels = false,
    cutStyle = 'dissolve',
    reducedMotion,
    dustMotes,
  } = options;

  if (!chapters.length) return;
  const { segments, totalSec } = getTimeline(chapters);
  const { current, next, localSec, progress } = getActiveSegment(segments, currentTimeSec);
  const isImpact = cutStyle === 'impact';
  const isClean = cutStyle === 'clean';

  // High-precision resampling for tack-sharp documentary frames
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  // Base fill
  ctx.fillStyle = '#09090B';
  ctx.fillRect(0, 0, width, height);

  const { scale, x: offX, y: offY, cutFlash } = computeSceneCamera(
    current.chapter,
    progress,
    localSec,
    currentTimeSec,
    isImpact,
    isClean,
    reducedMotion
  );

  drawCoverImage(
    ctx,
    images[current.chapter.id] ?? null,
    current.chapter.gradientFallback,
    width,
    height,
    scale,
    offX,
    offY,
    1
  );

  const remaining = current.chapter.durationSec - localSec;

  if (isClean) {
    // Seamless broadcast-style cross-dissolve: both outgoing & incoming shots keep gliding smoothly
    // Zero dip-to-black flashes, zero artificial amber line, zero frozen frames at the cut.
    const crossfadeDuration = 1.05;
    if (next && remaining < crossfadeDuration) {
      const fadeAlpha = smoothstep(crossfadeDuration, 0, remaining);
      const overlapElapsed = crossfadeDuration - remaining;
      const nextRawProgress =
        next.chapter.durationSec > 0
          ? Math.max(0, Math.min(1, overlapElapsed / next.chapter.durationSec))
          : 0;
      const nextPose = computeSceneCamera(
        next.chapter,
        nextRawProgress,
        overlapElapsed,
        currentTimeSec,
        false,
        true,
        reducedMotion
      );
      drawCoverImage(
        ctx,
        images[next.chapter.id] ?? null,
        next.chapter.gradientFallback,
        width,
        height,
        nextPose.scale,
        nextPose.x,
        nextPose.y,
        fadeAlpha
      );
    }
    // Seamless loop bridge: dissolve final scene straight back into Scene 1's opening frame
    if (!next && current.chapter.loopToFirst && chapters.length > 1 && remaining < 1.8) {
      const loopAlpha = smoothstep(1.8, 0, remaining);
      const firstCh = chapters[0];
      const firstPose = computeSceneCamera(
        firstCh,
        0,
        0,
        0,
        false,
        true,
        reducedMotion
      );
      drawCoverImage(
        ctx,
        images[firstCh.id] ?? null,
        firstCh.gradientFallback,
        width,
        height,
        firstPose.scale,
        firstPose.x,
        firstPose.y,
        loopAlpha
      );
    } else if (!next && remaining < 0.75) {
      const endFade = smoothstep(0.75, 0, remaining) * 0.88;
      ctx.save();
      ctx.fillStyle = `rgba(9, 9, 11, ${endFade.toFixed(3)})`;
      ctx.fillRect(0, 0, width, height);
      ctx.restore();
    }
  } else {
    // Snappy 0.38s cut transition for impact mode; gentle 1.6s dissolve for documentary mode
    const crossfadeDuration = isImpact ? 0.38 : 1.6;
    if (next && remaining < crossfadeDuration) {
      const fadeAlpha = smoothstep(crossfadeDuration, 0, remaining);
      const overlapElapsed = crossfadeDuration - remaining;
      const nextRawProgress =
        next.chapter.durationSec > 0
          ? Math.max(0, Math.min(1, overlapElapsed / next.chapter.durationSec))
          : 0;
      const nextMotion = reducedMotion
        ? 0.5
        : isImpact
          ? 1 - Math.pow(1 - nextRawProgress, 2.2)
          : easeInOutCubic(nextRawProgress);
      const ns = next.chapter.cameraStart;
      const ne = next.chapter.cameraEnd;
      drawCoverImage(
        ctx,
        images[next.chapter.id] ?? null,
        next.chapter.gradientFallback,
        width,
        height,
        ns.scale + (ne.scale - ns.scale) * nextMotion,
        ns.x + (ne.x - ns.x) * nextMotion,
        ns.y + (ne.y - ns.y) * nextMotion,
        fadeAlpha
      );
    }
  }

  // Real atmospheric desert wind & blowing sand layers (only for scenes with motionFx)
  if (!reducedMotion && (current.chapter.motionFx || next?.chapter.motionFx)) {
    const crossfadeWindow = isClean ? 1.05 : isImpact ? 0.38 : 1.6;
    const isTransitioning = Boolean(next && remaining < crossfadeWindow);
    const fadeAlpha = isTransitioning ? smoothstep(crossfadeWindow, 0, remaining) : 0;

    if (current.chapter.motionFx) {
      const currentFxAlpha = isTransitioning ? 1 - fadeAlpha : 1;
      drawDesertMotionLayer(
        ctx,
        width,
        height,
        currentTimeSec,
        current.chapter.motionFx,
        currentFxAlpha
      );
    }
    if (isTransitioning && next?.chapter.motionFx) {
      drawDesertMotionLayer(
        ctx,
        width,
        height,
        currentTimeSec,
        next.chapter.motionFx,
        fadeAlpha
      );
    }
  }

  // Brief white-gold flash bloom across anime impact cuts
  if (isImpact && !reducedMotion) {
    let flash = 0;
    if (current.chapter.index > 1 && localSec < 0.28) {
      flash = Math.max(flash, Math.pow(1 - localSec / 0.28, 1.8) * 0.62);
    }
    if (next && remaining < 0.14) {
      flash = Math.max(flash, Math.pow(1 - remaining / 0.14, 1.6) * 0.42);
    }
    if (flash > 0.01) {
      ctx.save();
      const boom = ctx.createRadialGradient(
        width * 0.5,
        height * 0.46,
        width * 0.04,
        width * 0.5,
        height * 0.46,
        Math.max(width, height) * 0.78
      );
      boom.addColorStop(0, `rgba(255, 248, 224, ${flash.toFixed(3)})`);
      boom.addColorStop(0.55, `rgba(245, 198, 108, ${(flash * 0.68).toFixed(3)})`);
      boom.addColorStop(1, `rgba(245, 198, 108, 0)`);
      ctx.fillStyle = boom;
      ctx.fillRect(0, 0, width, height);
      ctx.restore();
    }
  }

  // Ultra-subtle optical light-settle on mid-scene editorial cut-ins
  if (cutFlash > 0.01 && !reducedMotion) {
    ctx.save();
    ctx.fillStyle = `rgba(245, 236, 218, ${cutFlash.toFixed(3)})`;
    ctx.fillRect(0, 0, width, height);
    ctx.restore();
  }

  // Dramatic cinema opening shadow reveal on scenes with an opening hook question
  if (current.chapter.openingQuestion && !reducedMotion && currentTimeSec < 0.95) {
    const darkAlpha = Math.pow(1 - currentTimeSec / 0.95, 2.2) * 0.78;
    ctx.save();
    ctx.fillStyle = `rgba(9, 9, 11, ${darkAlpha.toFixed(3)})`;
    ctx.fillRect(0, 0, width, height);
    ctx.restore();
  }

  // Subtle warm cinema tint & vignette (kept very light in clean mode so real photography stays natural)
  const vignetteBreath =
    !reducedMotion && current.chapter.motionFx
      ? 0.03 * Math.sin(currentTimeSec * 1.15)
      : 0;
  const vignette = ctx.createRadialGradient(
    width * 0.5,
    height * 0.48,
    width * (isClean ? 0.34 : isImpact ? 0.28 : 0.18),
    width * 0.5,
    height * 0.5,
    Math.max(width, height) * 0.82
  );
  vignette.addColorStop(0, 'rgba(9, 9, 11, 0)');
  vignette.addColorStop(
    1,
    isClean
      ? `rgba(9, 9, 11, ${(0.24 + vignetteBreath).toFixed(3)})`
      : isImpact
        ? 'rgba(9, 9, 11, 0.42)'
        : 'rgba(9, 9, 11, 0.54)'
  );
  ctx.fillStyle = vignette;
  ctx.fillRect(0, 0, width, height);

  // Dramatic captivating opening question (only first ~4.8s of Scene 1, fades cleanly away)
  if (current.chapter.openingQuestion && localSec < 5.0) {
    const unitLocal = aspect === '16:9' ? width / 1280 : width / 720;
    const qIn = smoothstep(0.18, 0.78, localSec);
    const qOut = smoothstep(4.9, 4.05, localSec);
    const qAlpha = Math.min(qIn, qOut);
    if (qAlpha > 0.01) {
      ctx.save();
      ctx.globalAlpha = qAlpha;

      // Soft dark readability band behind opening question only while visible
      const qScrim = ctx.createLinearGradient(0, height * 0.24, 0, height * 0.62);
      qScrim.addColorStop(0, 'rgba(9, 9, 11, 0)');
      qScrim.addColorStop(0.5, `rgba(9, 9, 11, ${(0.44 * qAlpha).toFixed(3)})`);
      qScrim.addColorStop(1, 'rgba(9, 9, 11, 0)');
      ctx.fillStyle = qScrim;
      ctx.fillRect(0, height * 0.24, width, height * 0.38);

      const qFontSize = Math.round((aspect === '16:9' ? 56 : 58) * unitLocal);
      const rise = reducedMotion ? 0 : (1 - qIn) * Math.round(18 * unitLocal);
      ctx.font = `700 ${qFontSize}px "Cormorant Garamond", Georgia, serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.shadowColor = 'rgba(0, 0, 0, 0.75)';
      ctx.shadowBlur = Math.round(24 * unitLocal);
      ctx.shadowOffsetY = Math.round(4 * unitLocal);

      const qLines = wrapTextLines(ctx, current.chapter.openingQuestion, width * 0.84).slice(0, 3);
      const lineStep = Math.round(qFontSize * 1.08);
      const centerY = height * (aspect === '16:9' ? 0.44 : 0.42) + rise;
      const startY = centerY - ((qLines.length - 1) * lineStep) / 2;

      ctx.fillStyle = '#F5F2EB';
      qLines.forEach((line, idx) => {
        ctx.fillText(line, width / 2, startY + idx * lineStep);
      });

      // Thin amber hairline drawing open underneath the question
      const ruleW = Math.round((aspect === '16:9' ? 140 : 120) * unitLocal) * qIn;
      const ruleY = startY + (qLines.length - 1) * lineStep + Math.round(qFontSize * 0.78);
      ctx.shadowBlur = 0;
      ctx.fillStyle = '#E5AE58';
      ctx.fillRect(width / 2 - ruleW / 2, ruleY, ruleW, Math.max(2, Math.round(3 * unitLocal)));
      ctx.restore();
    }
  }

  // Subtle signature 105 Hz resonance wave on booming dune scenes (keeps screen ultra-clean)
  if (
    !reducedMotion &&
    !showCaptions &&
    (current.chapter.motionFx === 'dune-avalanche' ||
      current.chapter.motionFx === 'boot-slide' ||
      current.chapter.motionFx === 'wind-sand')
  ) {
    const unitLocal = aspect === '16:9' ? width / 1280 : width / 720;
    const hideForQuestion = current.chapter.openingQuestion && localSec < 4.4 ? 0 : 1;
    const waveAlpha =
      hideForQuestion *
      smoothstep(0.5, 1.2, localSec) *
      (next ? smoothstep(0.4, 1.0, remaining) : 1) *
      0.52;
    drawResonanceWave(ctx, width, height, currentTimeSec, waveAlpha, unitLocal);
  }

  if (showCaptions || showOverlays || showSiteLabels || (!isImpact && !isClean)) {
    // Bottom readability scrim (softer & cleaner when only subtle site metadata sits at the bottom)
    const scrimStart = showCaptions ? 0.52 : showSiteLabels ? 0.66 : 0.55;
    const bottomScrim = ctx.createLinearGradient(0, height * scrimStart, 0, height);
    bottomScrim.addColorStop(0, 'rgba(9, 9, 11, 0)');
    bottomScrim.addColorStop(0.55, isClean ? 'rgba(9, 9, 11, 0.48)' : 'rgba(9, 9, 11, 0.52)');
    bottomScrim.addColorStop(1, isClean ? 'rgba(9, 9, 11, 0.86)' : 'rgba(9, 9, 11, 0.84)');
    ctx.fillStyle = bottomScrim;
    ctx.fillRect(0, height * scrimStart, width, height * (1 - scrimStart));

    // Gentle top scrim for upper hairline progress track
    const topScrim = ctx.createLinearGradient(0, 0, 0, height * 0.16);
    topScrim.addColorStop(0, isClean ? 'rgba(9, 9, 11, 0.48)' : 'rgba(9, 9, 11, 0.62)');
    topScrim.addColorStop(1, 'rgba(9, 9, 11, 0)');
    ctx.fillStyle = topScrim;
    ctx.fillRect(0, 0, width, height * 0.16);
  }

  // Drifting golden embers / dust only outside clean documentary mode so real footage has zero CGI overlays
  if (!reducedMotion && !isClean) {
    ctx.save();
    for (const mote of dustMotes) {
      const mx = isImpact
        ? ((mote.x + Math.sin(currentTimeSec * 0.9 + mote.phase) * 0.04 + 1) % 1) * width
        : ((mote.x + currentTimeSec * mote.speedX) % 1.05) * width - width * 0.02;
      const my = isImpact
        ? ((mote.y - currentTimeSec * (0.045 + mote.speedX * 1.9) + 10) % 1) * height
        : ((mote.y + currentTimeSec * mote.speedY + Math.sin(currentTimeSec * 0.6 + mote.phase) * 0.012 + 1) %
            1) *
          height;
      const twinkle = 0.7 + 0.3 * Math.sin(currentTimeSec * (isImpact ? 3.2 : 1.4) + mote.phase);
      const alpha = isImpact ? Math.min(0.85, mote.alpha * 1.55 * twinkle) : mote.alpha * twinkle;
      ctx.fillStyle = isImpact
        ? `rgba(255, 224, 150, ${alpha.toFixed(3)})`
        : `rgba(245, 214, 152, ${alpha.toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(mx, my, mote.radius * (width / 1280 + 0.35), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // Optional 2.39:1 letterbox bars (only in 16:9 mode)
  const barHeight = aspect === '16:9' && showLetterbox ? Math.round(height * 0.092) : 0;
  if (barHeight > 0) {
    ctx.fillStyle = '#09090B';
    ctx.fillRect(0, 0, width, barHeight);
    ctx.fillRect(0, height - barHeight, width, barHeight);
  }

  const unit = aspect === '16:9' ? width / 1280 : width / 720;
  const safeTop = barHeight + Math.round(28 * unit);
  const safeBottom = height - barHeight - Math.round(28 * unit);
  const sidePad = Math.round((aspect === '16:9' ? 56 : 44) * unit);

  // Opening title slate only when overlays are explicitly enabled and rendering multi-part reel
  const introLen = 2.6;
  const introAlpha =
    showOverlays && chapters.length > 1 && currentTimeSec < introLen
      ? Math.min(
          smoothstep(0, 0.5, currentTimeSec),
          smoothstep(introLen, introLen - 0.8, currentTimeSec)
        )
      : 0;

  if (introAlpha > 0.01) {
    ctx.save();
    ctx.globalAlpha = introAlpha;
    ctx.fillStyle = `rgba(9, 9, 11, ${(introAlpha * 0.42).toFixed(3)})`;
    ctx.fillRect(0, 0, width, height);

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    ctx.font = `600 ${Math.round((aspect === '16:9' ? 76 : 68) * unit)}px "Cormorant Garamond", Georgia, serif`;
    ctx.fillStyle = '#F5F2EB';
    ctx.fillText(FILM_META.title, width / 2, height * 0.47);

    ctx.font = `italic 400 ${Math.round((aspect === '16:9' ? 28 : 30) * unit)}px "Cormorant Garamond", Georgia, serif`;
    ctx.fillStyle = 'rgba(245, 242, 235, 0.88)';
    ctx.fillText(FILM_META.subtitle, width / 2, height * 0.55);
    ctx.restore();
  }

  // Optional subtle chapter header (NO promo/subscribe slates)
  const reelTopOffset = aspect === '9:16' ? Math.round(52 * unit) : 0;
  const chapterHeaderAlpha =
    showOverlays
      ? (1 - introAlpha * 0.9) *
        Math.min(
          smoothstep(0, 0.45, localSec),
          smoothstep(current.chapter.durationSec, current.chapter.durationSec - 0.55, localSec)
        )
      : 0;

  if (chapterHeaderAlpha > 0.01) {
    ctx.save();
    ctx.globalAlpha = chapterHeaderAlpha;

    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    const numStr = String(current.chapter.index).padStart(2, '0');
    const totalStr = String(Math.max(chapters.length, current.chapter.index)).padStart(2, '0');
    const headerTop = safeTop + reelTopOffset;
    ctx.font = `500 ${Math.round((aspect === '16:9' ? 13 : 17) * unit)}px "IBM Plex Mono", monospace`;
    ctx.fillStyle = '#E5AE58';
    ctx.fillText(`Part ${numStr} / ${totalStr}  ·  ${current.chapter.region}`, sidePad, headerTop);

    ctx.font = `600 ${Math.round((aspect === '16:9' ? 32 : 44) * unit)}px "Cormorant Garamond", Georgia, serif`;
    ctx.fillStyle = '#F5F2EB';
    const titleLines =
      aspect === '9:16'
        ? wrapTextLines(ctx, current.chapter.title, width - sidePad * 2)
        : [current.chapter.title];
    const titleStep = Math.round(46 * unit);
    titleLines.slice(0, 2).forEach((line, idx) => {
      ctx.fillText(line, sidePad, headerTop + Math.round(28 * unit) + idx * titleStep);
    });
    ctx.restore();
  }

  // Optional captions (OFF by default for clean videos)
  if (showCaptions) {
    const cues = buildChapterCues(current.chapter);
    const activeCue = cues.find((c) => progress >= c.startRatio && progress <= c.endRatio);
    if (activeCue) {
      const cueDuration = activeCue.endRatio - activeCue.startRatio;
      const cueFade = Math.min(
        smoothstep(activeCue.startRatio, activeCue.startRatio + Math.min(0.03, cueDuration * 0.18), progress),
        smoothstep(activeCue.endRatio, activeCue.endRatio - Math.min(0.03, cueDuration * 0.18), progress)
      );
      const effectiveAlpha = cueFade * (1 - introAlpha * 0.65);

      if (effectiveAlpha > 0.02) {
        ctx.save();
        ctx.globalAlpha = effectiveAlpha;
        const fontSize = Math.round((aspect === '16:9' ? 23 : 30) * unit);
        ctx.font = `500 ${fontSize}px "Plus Jakarta Sans", sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'bottom';

        const maxCaptionWidth = aspect === '16:9' ? width * 0.72 : width * 0.84;
        const lines = wrapTextLines(ctx, activeCue.text, maxCaptionWidth);
        const lineHeight = Math.round(fontSize * 1.38);
        const bottomAnchor =
          aspect === '16:9'
            ? safeBottom - Math.round(8 * unit)
            : safeBottom - Math.round((showSiteLabels ? 186 : 135) * unit);

        const widestLine = lines.reduce((m, l) => Math.max(m, ctx.measureText(l).width), 0);
        const padX = Math.round(24 * unit);
        const padY = Math.round(14 * unit);
        const boxH = lines.length * lineHeight + padY * 1.4;
        const boxY = bottomAnchor - boxH + Math.round(6 * unit);

        ctx.fillStyle = 'rgba(9, 9, 11, 0.64)';
        const rx = width / 2 - widestLine / 2 - padX;
        const rw = widestLine + padX * 2;
        const radius = Math.round(10 * unit);
        ctx.beginPath();
        ctx.moveTo(rx + radius, boxY);
        ctx.lineTo(rx + rw - radius, boxY);
        ctx.quadraticCurveTo(rx + rw, boxY, rx + rw, boxY + radius);
        ctx.lineTo(rx + rw, boxY + boxH - radius);
        ctx.quadraticCurveTo(rx + rw, boxY + boxH, rx + rw - radius, boxY + boxH);
        ctx.lineTo(rx + radius, boxY + boxH);
        ctx.quadraticCurveTo(rx, boxY + boxH, rx, boxY + boxH - radius);
        ctx.lineTo(rx, boxY + radius);
        ctx.quadraticCurveTo(rx, boxY, rx + radius, boxY);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = '#F5F2EB';
        lines.forEach((line, idx) => {
          const ly = bottomAnchor - (lines.length - 1 - idx) * lineHeight;
          ctx.fillText(line, width / 2, ly);
        });
        ctx.restore();
      }
    }
  }

  // Editorial scientist-cited site callout (clean National Geographic / BBC Earth lower-third)
  // Zero watermarks, zero logos, zero bulky boxes — fades in cleanly after each cut and vanishes before the next.
  if (showSiteLabels && current.chapter.siteName) {
    const labelIn = smoothstep(0.5, 1.12, localSec);
    const labelOut = next
      ? smoothstep(0.5, 1.1, remaining)
      : smoothstep(0.4, 1.15, remaining);
    const labelAlpha = Math.min(labelIn, labelOut);

    if (labelAlpha > 0.01) {
      ctx.save();
      ctx.globalAlpha = labelAlpha;

      const slideY = reducedMotion ? 0 : (1 - labelIn) * Math.round(14 * unit);
      const isVert = aspect === '9:16';
      const numStr = String(current.chapter.index).padStart(2, '0');
      const totalStr = String(chapters.length).padStart(2, '0');

      // Thin top segmented progress hairline so viewers track sites 01 → 06 effortlessly
      const barY = safeTop + Math.round((isVert ? 6 : 0) * unit);
      const gap = Math.round(6 * unit);
      const totalBarW = width - sidePad * 2;
      const segW =
        (totalBarW - gap * Math.max(0, segments.length - 1)) / Math.max(1, segments.length);
      const segH = Math.max(2, Math.round(2.5 * unit));
      segments.forEach((seg, idx) => {
        const sx = sidePad + idx * (segW + gap);
        ctx.fillStyle = 'rgba(245, 242, 235, 0.22)';
        ctx.fillRect(sx, barY, segW, segH);
        let fillRatio = 0;
        if (currentTimeSec >= seg.endSec) fillRatio = 1;
        else if (currentTimeSec > seg.startSec) {
          fillRatio = (currentTimeSec - seg.startSec) / Math.max(0.01, seg.chapter.durationSec);
        }
        if (fillRatio > 0) {
          ctx.fillStyle = '#E5AE58';
          ctx.fillRect(sx, barY, segW * fillRatio, segH);
        }
      });

      // Lower editorial site & peer-reviewed source block (positioned clearly below captions or near bottom)
      const bottomBase =
        isVert
          ? showCaptions
            ? safeBottom - Math.round(14 * unit)
            : safeBottom - Math.round(38 * unit)
          : showCaptions
            ? safeBottom - Math.round(108 * unit)
            : safeBottom - Math.round(14 * unit);

      const contentLeft = sidePad + Math.round(18 * unit);
      const accentX = sidePad;
      const blockW = width - sidePad * 2;

      const eyebrowFont = Math.round((isVert ? 15 : 12.5) * unit);
      const titleFont = Math.round((isVert ? 38 : 34) * unit);
      const regionFont = Math.round((isVert ? 18 : 14) * unit);
      const citeFont = Math.round((isVert ? 13.5 : 11.5) * unit);
      const metricFont = Math.round((isVert ? 24 : 20) * unit);
      const metricLabelFont = Math.round((isVert ? 11.5 : 10) * unit);

      // Measure bottom-to-top so multi-line site names always stay crisp and balanced
      let cursorY = bottomBase + slideY;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'bottom';

      const maxTextW = blockW - Math.round(24 * unit);
      const citeText = current.chapter.citation
        ? `Cited: ${current.chapter.citation}`
        : `Source: ${current.chapter.sourceNote}`;
      ctx.font = `400 ${citeFont}px "IBM Plex Mono", monospace`;
      ctx.fillStyle = 'rgba(245, 242, 235, 0.68)';
      ctx.fillText(citeText, contentLeft, cursorY, maxTextW);
      cursorY -= Math.round(citeFont * 1.55);

      ctx.font = `500 ${regionFont}px "Plus Jakarta Sans", sans-serif`;
      ctx.fillStyle = 'rgba(245, 242, 235, 0.86)';
      ctx.fillText(current.chapter.region, contentLeft, cursorY, maxTextW);
      cursorY -= Math.round(regionFont * 1.48);

      ctx.font = `600 ${titleFont}px "Cormorant Garamond", Georgia, serif`;
      ctx.fillStyle = '#F5F2EB';
      const maxTitleW = isVert ? blockW - Math.round(24 * unit) : blockW * 0.68;
      const titleLines = wrapTextLines(ctx, current.chapter.siteName, maxTitleW).slice(0, 2);
      const titleLineH = Math.round(titleFont * 1.08);
      for (let i = titleLines.length - 1; i >= 0; i--) {
        ctx.fillText(titleLines[i], contentLeft, cursorY);
        cursorY -= titleLineH;
      }
      cursorY -= Math.round(4 * unit);

      ctx.font = `500 ${eyebrowFont}px "IBM Plex Mono", monospace`;
      ctx.fillStyle = '#E5AE58';
      ctx.fillText(
        `SITE ${numStr}/${totalStr}  ·  ${current.chapter.coordinates}`,
        contentLeft,
        cursorY
      );
      const blockTop = cursorY - eyebrowFont;

      // Clean vertical amber hairline anchoring the whole typographic slate
      const barH = bottomBase + slideY - blockTop;
      const revealH = reducedMotion ? barH : barH * smoothstep(0.45, 0.98, localSec);
      ctx.fillStyle = '#E5AE58';
      ctx.fillRect(accentX, bottomBase + slideY - revealH, Math.max(2, Math.round(3 * unit)), revealH);

      // Right-aligned key scientific metric on widescreen (or subtle top-right in vertical)
      if (!isVert) {
        ctx.textAlign = 'right';
        ctx.textBaseline = 'bottom';
        ctx.font = `500 ${metricLabelFont}px "IBM Plex Mono", monospace`;
        ctx.fillStyle = 'rgba(245, 242, 235, 0.58)';
        ctx.fillText(current.chapter.keyMetricLabel.toUpperCase(), width - sidePad, bottomBase + slideY);
        ctx.font = `600 ${metricFont}px "IBM Plex Mono", monospace`;
        ctx.fillStyle = '#F5F2EB';
        ctx.fillText(
          current.chapter.keyMetricValue,
          width - sidePad,
          bottomBase + slideY - Math.round(metricLabelFont * 1.65)
        );
      } else {
        ctx.textAlign = 'right';
        ctx.textBaseline = 'top';
        const mTop = barY + segH + Math.round(16 * unit);
        ctx.font = `600 ${metricFont}px "IBM Plex Mono", monospace`;
        ctx.fillStyle = '#F5F2EB';
        ctx.fillText(current.chapter.keyMetricValue, width - sidePad, mTop);
        ctx.font = `500 ${metricLabelFont}px "IBM Plex Mono", monospace`;
        ctx.fillStyle = 'rgba(245, 242, 235, 0.65)';
        ctx.fillText(
          current.chapter.keyMetricLabel.toUpperCase(),
          width - sidePad,
          mTop + Math.round(metricFont * 1.15)
        );
      }

      ctx.restore();
    }
  }

  // Subtle progress bar only when overlays are enabled (omitted for pure clean video exports)
  if (showOverlays && !showSiteLabels) {
    if (aspect === '9:16') {
      const barY = Math.round(30 * unit);
      const gap = Math.round(6 * unit);
      const totalBarW = width - sidePad * 2;
      const segW = (totalBarW - gap * Math.max(0, segments.length - 1)) / Math.max(1, segments.length);
      const segH = Math.max(3, Math.round(4 * unit));
      segments.forEach((seg, idx) => {
        const sx = sidePad + idx * (segW + gap);
        ctx.fillStyle = 'rgba(245, 242, 235, 0.25)';
        ctx.fillRect(sx, barY, segW, segH);
        let fillRatio = 0;
        if (currentTimeSec >= seg.endSec) fillRatio = 1;
        else if (currentTimeSec > seg.startSec) {
          fillRatio = (currentTimeSec - seg.startSec) / Math.max(0.01, seg.chapter.durationSec);
        }
        if (fillRatio > 0) {
          ctx.fillStyle = '#E5AE58';
          ctx.fillRect(sx, barY, segW * fillRatio, segH);
        }
      });
    } else {
      const progressY = barHeight > 0 ? height - barHeight - 2 : height - 3;
      ctx.fillStyle = 'rgba(245, 242, 235, 0.14)';
      ctx.fillRect(0, progressY, width, 2);
      ctx.fillStyle = '#E5AE58';
      const totalProgress = totalSec > 0 ? Math.min(1, currentTimeSec / totalSec) : 0;
      ctx.fillRect(0, progressY, width * totalProgress, 2);
    }
  }
}

/** Creates a punchy 60-second vertical reel cut covering all chapters evenly with matching hook narration. */
export function createReelCutChapters(
  chapters: SaharaChapter[],
  totalTargetSec = 60
): SaharaChapter[] {
  const perChapter = Math.max(8, Math.round(totalTargetSec / Math.max(1, chapters.length)));
  return chapters.map((ch) => ({
    ...ch,
    durationSec: perChapter,
    narration: ch.mysteryHook,
  }));
}

export function formatTimecode(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function formatSrtTime(seconds: number): string {
  const safe = Math.max(0, seconds);
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = Math.floor(safe % 60);
  const ms = Math.floor((safe - Math.floor(safe)) * 1000);
  return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')},${String(ms).padStart(3, '0')}`;
}

export function buildSrtContent(chapters: SaharaChapter[]): string {
  const { segments } = getTimeline(chapters);
  const blocks: string[] = [];
  let counter = 1;
  for (const seg of segments) {
    const cues = buildChapterCues(seg.chapter);
    for (const cue of cues) {
      const start = seg.startSec + cue.startRatio * seg.chapter.durationSec;
      const end = seg.startSec + cue.endRatio * seg.chapter.durationSec;
      blocks.push(`${counter}\n${formatSrtTime(start)} --> ${formatSrtTime(end)}\n${cue.text}`);
      counter += 1;
    }
  }
  return blocks.join('\n\n') + '\n';
}

export function triggerTextDownload(filename: string, content: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

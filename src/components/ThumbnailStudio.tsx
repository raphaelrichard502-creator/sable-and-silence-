import { useEffect, useMemo, useRef, useState } from 'react';
import { Download, ExternalLink, Film, Image as ImageIcon } from 'lucide-react';
import { SaharaChapter } from '../data/saharaChapters';

export interface HookPreset {
  id: string;
  label: string;
  line1: string;
  line2: string;
  sceneIndex: number;
}

export interface YouTubeRef {
  id: string;
  location: string;
  note: string;
  queryLabel: string;
  url: string;
}

interface ThumbnailStudioProps {
  scenes: SaharaChapter[];
  images: Record<string, HTMLImageElement | null>;
  onOpenClips: () => void;
  presets?: HookPreset[];
  youtubeRefs?: YouTubeRef[];
  downloadSlug?: string;
  defaultShowWave?: boolean;
  waveToggleLabel?: string;
  refsHeading?: string;
}

type ThumbnailRatio = '9:16' | '16:9';

const DEFAULT_HOOK_PRESETS: HookPreset[] = [
  {
    id: 'hum',
    label: 'The Sand That Hums',
    line1: 'THE SAND',
    line2: 'THAT HUMS',
    sceneIndex: 0,
  },
  {
    id: 'hz',
    label: '105 Hz Desert',
    line1: '105 Hz',
    line2: 'DESERT',
    sceneIndex: 2,
  },
  {
    id: 'hear',
    label: 'Hear This Dune',
    line1: 'HEAR THIS',
    line2: 'DUNE',
    sceneIndex: 4,
  },
];

const DEFAULT_YOUTUBE_REFS: YouTubeRef[] = [
  {
    id: 'sand-mountain',
    location: 'Sand Mountain, Nevada',
    note: 'Raw field recording of a 600-ft booming dune humming in real time.',
    queryLabel: 'Search raw field recording',
    url: 'https://www.youtube.com/results?search_query=Sand+Mountain+Nevada+booming+sand+field+recording',
  },
  {
    id: 'kelso-dunes',
    location: 'Kelso Dunes, Mojave',
    note: 'Close-up low-frequency sand rumble triggered by footsteps.',
    queryLabel: 'Search Kelso Dunes sound',
    url: 'https://www.youtube.com/results?search_query=Kelso+Dunes+singing+sand+sound',
  },
  {
    id: 'sahara-namib',
    location: 'Sahara & Namib Deserts',
    note: 'Ambient natural audio of ominous groaning dunes with no music.',
    queryLabel: 'Search natural Sahara audio',
    url: 'https://www.youtube.com/results?search_query=Sahara+singing+sand+dunes+natural+sound+no+music',
  },
  {
    id: 'dumont-dunes',
    location: 'Dumont Dunes, Death Valley',
    note: 'Resonant dry avalanche drone captured across steep slip faces.',
    queryLabel: 'Search Dumont booming clips',
    url: 'https://www.youtube.com/results?search_query=Dumont+Dunes+singing+sand+booming',
  },
];

function drawCoverImage(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  w: number,
  h: number
) {
  const imgRatio = img.naturalWidth / Math.max(1, img.naturalHeight);
  const canvasRatio = w / h;
  let drawW = w;
  let drawH = h;
  let offsetX = 0;
  let offsetY = 0;

  if (imgRatio > canvasRatio) {
    drawH = h;
    drawW = h * imgRatio;
    offsetX = (w - drawW) * 0.5;
  } else {
    drawW = w;
    drawH = w / imgRatio;
    offsetY = (h - drawH) * 0.36;
  }
  ctx.drawImage(img, offsetX, offsetY, drawW, drawH);
}

function drawAcousticWaveform(
  ctx: CanvasRenderingContext2D,
  w: number,
  yCenter: number,
  maxAmp: number,
  isPortrait: boolean
) {
  const padX = isPortrait ? w * 0.12 : w * 0.08;
  const span = w - padX * 2;
  const barCount = isPortrait ? 44 : 60;
  const step = span / (barCount - 1);

  ctx.save();
  ctx.lineCap = 'round';
  ctx.strokeStyle = 'rgba(229, 174, 88, 0.92)';
  ctx.lineWidth = isPortrait ? 7 : 6;
  ctx.shadowColor = 'rgba(0, 0, 0, 0.55)';
  ctx.shadowBlur = 12;

  for (let i = 0; i < barCount; i++) {
    const t = i / (barCount - 1);
    const envelope = Math.pow(Math.sin(t * Math.PI), 1.35);
    const carrier =
      0.32 +
      0.68 * Math.abs(Math.sin(i * 0.62) * 0.65 + Math.sin(i * 1.35 + 0.8) * 0.35);
    const halfH = Math.max(isPortrait ? 5 : 4, maxAmp * envelope * carrier);
    const x = padX + i * step;
    ctx.beginPath();
    ctx.moveTo(x, yCenter - halfH);
    ctx.lineTo(x, yCenter + halfH);
    ctx.stroke();
  }
  ctx.restore();
}

export function ThumbnailStudio({
  scenes,
  images,
  onOpenClips,
  presets = DEFAULT_HOOK_PRESETS,
  youtubeRefs = DEFAULT_YOUTUBE_REFS,
  downloadSlug = 'singing-sand-dunes',
  defaultShowWave = true,
  waveToggleLabel = 'Acoustic soundwave bar',
  refsHeading = 'Real YouTube Clips to Reference or License',
}: ThumbnailStudioProps) {
  const initialPreset = presets[0] ?? DEFAULT_HOOK_PRESETS[0];
  const [ratio, setRatio] = useState<ThumbnailRatio>('9:16');
  const [sceneIdx, setSceneIdx] = useState<number>(initialPreset.sceneIndex);
  const [line1, setLine1] = useState<string>(initialPreset.line1);
  const [line2, setLine2] = useState<string>(initialPreset.line2);
  const [showWave, setShowWave] = useState<boolean>(defaultShowWave);
  const [activePresetId, setActivePresetId] = useState<string>(initialPreset.id);

  // Sync preset state cleanly whenever the user switches between Part 04 and Part 05
  useEffect(() => {
    const first = presets[0] ?? DEFAULT_HOOK_PRESETS[0];
    setSceneIdx(first.sceneIndex);
    setLine1(first.line1);
    setLine2(first.line2);
    setActivePresetId(first.id);
    setShowWave(defaultShowWave);
  }, [downloadSlug, defaultShowWave, presets]);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const activeScene = scenes[sceneIdx] ?? scenes[0];
  const dims = useMemo(
    () => (ratio === '9:16' ? { w: 1080, h: 1920 } : { w: 1280, h: 720 }),
    [ratio]
  );

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !activeScene) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    canvas.width = dims.w;
    canvas.height = dims.h;
    const w = dims.w;
    const h = dims.h;
    const isPortrait = ratio === '9:16';

    // Base fill
    ctx.fillStyle = '#0B0B0E';
    ctx.fillRect(0, 0, w, h);

    // Draw real documentary frame with crisp contrast boost for small mobile feeds
    const img = images[activeScene.id];
    if (img) {
      ctx.save();
      ctx.filter = 'contrast(1.12) saturate(1.08) brightness(0.95)';
      drawCoverImage(ctx, img, w, h);
      ctx.restore();
    }

    // Subtle dark gradient scrims only where text sits so the dune stays dramatic
    const topGrad = ctx.createLinearGradient(0, 0, 0, h * 0.42);
    topGrad.addColorStop(0, 'rgba(9, 9, 11, 0.52)');
    topGrad.addColorStop(1, 'rgba(9, 9, 11, 0)');
    ctx.fillStyle = topGrad;
    ctx.fillRect(0, 0, w, h * 0.42);

    const botGrad = ctx.createLinearGradient(0, h * 0.48, 0, h);
    botGrad.addColorStop(0, 'rgba(9, 9, 11, 0)');
    botGrad.addColorStop(0.65, 'rgba(9, 9, 11, 0.56)');
    botGrad.addColorStop(1, 'rgba(9, 9, 11, 0.86)');
    ctx.fillStyle = botGrad;
    ctx.fillRect(0, h * 0.48, w, h * 0.52);

    // Thin edge vignette for mobile-thumb depth
    const rad = ctx.createRadialGradient(
      w * 0.5,
      h * 0.45,
      Math.min(w, h) * 0.25,
      w * 0.5,
      h * 0.5,
      Math.max(w, h) * 0.78
    );
    rad.addColorStop(0, 'rgba(0,0,0,0)');
    rad.addColorStop(1, 'rgba(0,0,0,0.42)');
    ctx.fillStyle = rad;
    ctx.fillRect(0, 0, w, h);

    // Optional clean acoustic waveform graphic
    if (showWave) {
      drawAcousticWaveform(
        ctx,
        w,
        isPortrait ? h * 0.655 : h * 0.52,
        isPortrait ? 58 : 34,
        isPortrait
      );
    }

    // High-CTR 2-line condensed headline (zero cluttered badges or watermarks)
    const headline1 = line1.trim().toUpperCase();
    const headline2 = line2.trim().toUpperCase();
    const fontFamily = '"Impact", "Arial Black", "Helvetica Neue", system-ui, sans-serif';

    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.lineJoin = 'round';
    ctx.shadowColor = 'rgba(0, 0, 0, 0.75)';
    ctx.shadowBlur = isPortrait ? 28 : 20;
    ctx.shadowOffsetY = isPortrait ? 8 : 5;

    const baseSize1 = isPortrait ? 132 : 102;
    const baseSize2 = isPortrait ? 148 : 116;

    const fitSize = (text: string, maxSize: number, maxWidth: number) => {
      let s = maxSize;
      ctx.font = `900 ${s}px ${fontFamily}`;
      while (s > 36 && ctx.measureText(text).width > maxWidth) {
        s -= 4;
        ctx.font = `900 ${s}px ${fontFamily}`;
      }
      return s;
    };

    const maxTextW = w * 0.88;
    const yBase = isPortrait ? h * 0.815 : h * 0.745;

    if (headline1) {
      const s1 = fitSize(headline1, baseSize1, maxTextW);
      ctx.font = `900 ${s1}px ${fontFamily}`;
      ctx.strokeStyle = 'rgba(9, 9, 11, 0.92)';
      ctx.lineWidth = isPortrait ? 18 : 13;
      ctx.strokeText(headline1, w / 2, yBase - (isPortrait ? 134 : 98));
      ctx.fillStyle = '#F5F2EB';
      ctx.fillText(headline1, w / 2, yBase - (isPortrait ? 134 : 98));
    }

    if (headline2) {
      const s2 = fitSize(headline2, baseSize2, maxTextW);
      ctx.font = `900 ${s2}px ${fontFamily}`;
      ctx.strokeStyle = 'rgba(9, 9, 11, 0.92)';
      ctx.lineWidth = isPortrait ? 20 : 14;
      ctx.strokeText(headline2, w / 2, yBase + (isPortrait ? 14 : 12));
      ctx.fillStyle = '#E5AE58';
      ctx.fillText(headline2, w / 2, yBase + (isPortrait ? 14 : 12));
    }
    ctx.restore();
  }, [activeScene, dims.h, dims.w, images, line1, line2, ratio, showWave]);

  const handleApplyPreset = (preset: HookPreset) => {
    setActivePresetId(preset.id);
    setLine1(preset.line1);
    setLine2(preset.line2);
    setSceneIdx(preset.sceneIndex);
  };

  const handleDownloadPng = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const tag = ratio === '9:16' ? 'shorts-9x16' : 'youtube-16x9';
    const dataUrl = canvas.toDataURL('image/png');
    const link = document.createElement('a');
    link.href = dataUrl;
    link.download = `${downloadSlug}-thumbnail-${tag}.png`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div className="mt-10 border-t border-white/10 pt-8 space-y-10">
      {/* Thumbnail Studio */}
      <div>
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs text-[#E5AE58] font-medium">Thumbnail Studio</p>
            <h2 className="mt-1 font-serif text-2xl font-semibold text-[#F5F2EB]">
              Download High-CTR Cover Image
            </h2>
          </div>
          <div className="inline-flex items-center gap-1 rounded-lg bg-[#16161A] p-1 border border-white/10">
            <button
              type="button"
              onClick={() => setRatio('9:16')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                ratio === '9:16'
                  ? 'bg-[#26262C] text-[#F5F2EB]'
                  : 'text-stone-400 hover:text-[#F5F2EB]'
              }`}
            >
              9:16 Shorts Cover
            </button>
            <button
              type="button"
              onClick={() => setRatio('16:9')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                ratio === '16:9'
                  ? 'bg-[#26262C] text-[#F5F2EB]'
                  : 'text-stone-400 hover:text-[#F5F2EB]'
              }`}
            >
              16:9 YouTube
            </button>
          </div>
        </div>

        <div className="mt-5 grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
          {/* Preview Canvas */}
          <div className="lg:col-span-5 flex justify-center rounded-xl border border-white/10 bg-[#0F0F12] p-4">
            <canvas
              ref={canvasRef}
              className={`rounded-lg block shadow-2xl ${
                ratio === '9:16'
                  ? 'h-[360px] w-auto aspect-[9/16]'
                  : 'w-full max-w-[440px] aspect-video'
              }`}
            />
          </div>

          {/* Controls */}
          <div className="lg:col-span-7 space-y-5">
            <div>
              <span className="block text-xs font-medium text-stone-300">Hook Presets</span>
              <div className="mt-2 flex flex-wrap gap-2">
                {presets.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => handleApplyPreset(preset)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
                      activePresetId === preset.id
                        ? 'border-[#E5AE58] bg-[#E5AE58]/15 text-[#F5F2EB]'
                        : 'border-white/10 bg-[#141418] text-stone-300 hover:border-white/25 hover:text-[#F5F2EB]'
                    }`}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="block">
                <span className="block text-xs font-medium text-stone-300">Top Line</span>
                <input
                  type="text"
                  value={line1}
                  maxLength={18}
                  onChange={(e) => {
                    setActivePresetId('');
                    setLine1(e.target.value);
                  }}
                  className="mt-1.5 h-10 w-full rounded-lg border border-white/15 bg-[#121216] px-3 text-sm font-medium text-[#F5F2EB] placeholder:text-stone-500 focus:border-[#E5AE58] focus:outline-none"
                />
              </label>
              <label className="block">
                <span className="block text-xs font-medium text-stone-300">Bottom Accent Line</span>
                <input
                  type="text"
                  value={line2}
                  maxLength={18}
                  onChange={(e) => {
                    setActivePresetId('');
                    setLine2(e.target.value);
                  }}
                  className="mt-1.5 h-10 w-full rounded-lg border border-white/15 bg-[#121216] px-3 text-sm font-medium text-[#E5AE58] placeholder:text-stone-500 focus:border-[#E5AE58] focus:outline-none"
                />
              </label>
            </div>

            <div>
              <span className="block text-xs font-medium text-stone-300">Background Frame</span>
              <div className="mt-2 grid grid-cols-3 gap-2 sm:grid-cols-6">
                {scenes.map((scene, idx) => (
                  <button
                    key={scene.id}
                    type="button"
                    onClick={() => {
                      setActivePresetId('');
                      setSceneIdx(idx);
                    }}
                    aria-label={`Use scene ${idx + 1}: ${scene.shortTitle}`}
                    className={`relative aspect-[9/16] overflow-hidden rounded-lg border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5AE58] ${
                      sceneIdx === idx
                        ? 'border-[#E5AE58]'
                        : 'border-white/10 hover:border-white/30'
                    }`}
                  >
                    <img
                      src={scene.imageUrl}
                      alt={scene.imageAlt}
                      className="h-full w-full object-cover"
                    />
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-4 pt-1">
              <label className="inline-flex items-center gap-2 text-xs text-stone-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={showWave}
                  onChange={(e) => setShowWave(e.target.checked)}
                  className="h-4 w-4 accent-[#E5AE58]"
                />
                {waveToggleLabel}
              </label>

              <button
                type="button"
                onClick={handleDownloadPng}
                className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#E5AE58] px-5 text-xs font-semibold text-[#09090B] transition-colors hover:bg-[#F0BE70] whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F5F2EB]"
              >
                <Download className="h-4 w-4" aria-hidden="true" />
                Download Thumbnail PNG ({dims.w}×{dims.h})
              </button>
            </div>
            <p className="text-xs text-stone-500 flex items-center gap-1.5">
              <ImageIcon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              Ready for YouTube Shorts covers and landscape uploads—clean typography, no clutter.
            </p>
          </div>
        </div>
      </div>

      {/* Real YouTube Clips Reference Strip */}
      <div className="border-t border-white/10 pt-8">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="max-w-2xl">
            <h3 className="font-serif text-xl font-semibold text-[#F5F2EB]">
              {refsHeading}
            </h3>
            <p className="mt-1 text-xs leading-relaxed text-stone-400">
              Copyrighted YouTube videos cannot be downloaded automatically into this app. Browse these real clips on YouTube, then drop any licensed or cleared clips into Your Clips to trim and splice.
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenClips}
            className="inline-flex h-9 items-center gap-2 rounded-lg border border-white/15 bg-[#141418] px-4 text-xs font-medium text-[#F5F2EB] transition-colors hover:border-[#E5AE58] hover:text-[#E5AE58] whitespace-nowrap shrink-0"
          >
            <Film className="h-3.5 w-3.5" aria-hidden="true" />
            Open Your Clips Editor
          </button>
        </div>

        <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {youtubeRefs.map((ref) => (
            <a
              key={ref.id}
              href={ref.url}
              target="_blank"
              rel="noopener noreferrer"
              className="group flex flex-col justify-between rounded-xl border border-white/10 bg-[#121216] p-4 transition-colors hover:border-[#E5AE58]/60"
            >
              <div>
                <div className="text-sm font-medium text-[#F5F2EB] group-hover:text-[#E5AE58] transition-colors">
                  {ref.location}
                </div>
                <p className="mt-1.5 text-xs leading-relaxed text-stone-400">{ref.note}</p>
              </div>
              <div className="mt-4 inline-flex items-center gap-1.5 text-xs font-medium text-[#E5AE58]">
                <span>{ref.queryLabel}</span>
                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              </div>
            </a>
          ))}
        </div>
      </div>
    </div>
  );
}

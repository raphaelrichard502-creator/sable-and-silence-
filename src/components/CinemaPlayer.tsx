import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  MapPin,
  Maximize,
  Minimize,
  Pause,
  Play,
  RotateCcw,
  SkipBack,
  SkipForward,
  Subtitles,
  Volume2,
  VolumeX,
  Mic,
  MicOff,
  RectangleHorizontal,
  Smartphone,
} from 'lucide-react';
import { SaharaChapter } from '../data/saharaChapters';
import {
  createDustMotes,
  CutStyle,
  formatTimecode,
  getActiveSegment,
  getTimeline,
  renderDocumentaryFrame,
  VideoAspect,
} from '../utils/videoRenderer';

interface CinemaPlayerProps {
  chapters: SaharaChapter[];
  images: Record<string, HTMLImageElement | null>;
  currentTimeSec: number;
  isPlaying: boolean;
  aspect: VideoAspect;
  showCaptions: boolean;
  showLetterbox: boolean;
  showSiteLabels?: boolean;
  cutStyle?: CutStyle;
  voiceEnabled: boolean;
  ambienceMuted: boolean;
  playbackSpeed: number;
  onTimeChange: (nextSec: number, isUserSeek?: boolean) => void;
  onTogglePlay: () => void;
  onRestart: () => void;
  onStepChapter: (direction: -1 | 1) => void;
  onAspectChange: (aspect: VideoAspect) => void;
  onToggleCaptions: () => void;
  onToggleLetterbox: () => void;
  onToggleSiteLabels?: () => void;
  onToggleVoice: () => void;
  onToggleAmbience: () => void;
  onSpeedChange: (speed: number) => void;
}

const SPEED_OPTIONS = [0.85, 1, 1.25];

export function CinemaPlayer({
  chapters,
  images,
  currentTimeSec,
  isPlaying,
  aspect,
  showCaptions,
  showLetterbox,
  showSiteLabels = false,
  cutStyle = 'dissolve',
  voiceEnabled,
  ambienceMuted,
  playbackSpeed,
  onTimeChange,
  onTogglePlay,
  onRestart,
  onStepChapter,
  onAspectChange,
  onToggleCaptions,
  onToggleLetterbox,
  onToggleSiteLabels,
  onToggleVoice,
  onToggleAmbience,
  onSpeedChange,
}: CinemaPlayerProps) {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);
  const dustMotes = useMemo(() => createDustMotes(48), []);

  const { segments, totalSec } = useMemo(() => getTimeline(chapters), [chapters]);
  const activeInfo = useMemo(
    () => getActiveSegment(segments, currentTimeSec),
    [segments, currentTimeSec]
  );

  // Respect user prefers-reduced-motion
  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    setReducedMotion(mq.matches);
    const handler = (e: MediaQueryListEvent) => setReducedMotion(e.matches);
    mq.addEventListener('change', handler);
    return () => mq.removeEventListener('change', handler);
  }, []);

  // Track fullscreen changes
  useEffect(() => {
    const handler = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', handler);
    return () => document.removeEventListener('fullscreenchange', handler);
  }, []);

  // Render current documentary frame whenever state or images update
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const targetW = aspect === '16:9' ? 1280 : 720;
    const targetH = aspect === '16:9' ? 720 : 1280;
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }

    renderDocumentaryFrame(ctx, targetW, targetH, {
      chapters,
      images,
      currentTimeSec,
      aspect,
      showCaptions,
      showLetterbox,
      showOverlays: false,
      showSiteLabels,
      cutStyle,
      reducedMotion,
      dustMotes,
    });
  }, [
    chapters,
    images,
    currentTimeSec,
    aspect,
    showCaptions,
    showLetterbox,
    showSiteLabels,
    cutStyle,
    reducedMotion,
    dustMotes,
  ]);

  const toggleFullscreen = useCallback(async () => {
    const el = stageRef.current;
    if (!el) return;
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else if (el.requestFullscreen) {
        await el.requestFullscreen();
      }
    } catch {
      // Fullscreen may be restricted inside some preview iframes
    }
  }, []);

  // Keyboard shortcuts while not typing inside inputs
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.code === 'Space') {
        e.preventDefault();
        onTogglePlay();
      } else if (e.code === 'ArrowRight') {
        e.preventDefault();
        onStepChapter(1);
      } else if (e.code === 'ArrowLeft') {
        e.preventDefault();
        onStepChapter(-1);
      } else if (e.key.toLowerCase() === 'm') {
        onToggleAmbience();
      } else if (e.key.toLowerCase() === 'f') {
        void toggleFullscreen();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onTogglePlay, onStepChapter, onToggleAmbience, toggleFullscreen]);

  const cycleSpeed = () => {
    const idx = SPEED_OPTIONS.indexOf(playbackSpeed);
    const next = SPEED_OPTIONS[(idx + 1) % SPEED_OPTIONS.length];
    onSpeedChange(next);
  };

  const progressPct = totalSec > 0 ? Math.min(100, (currentTimeSec / totalSec) * 100) : 0;

  return (
    <div
      ref={stageRef}
      className={`relative w-full ${
        isFullscreen ? 'flex flex-col justify-center bg-[#09090B] p-6 h-screen' : ''
      }`}
    >
      {/* Format & screening meta row */}
      <div className="mb-3 flex flex-wrap items-center justify-between gap-4 text-xs text-stone-400">
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-[#F5F2EB] font-medium truncate">
            {String(activeInfo.current.chapter.index).padStart(2, '0')}. {activeInfo.current.chapter.title}
          </span>
          <span aria-hidden="true">·</span>
          <span className="whitespace-nowrap shrink-0">{activeInfo.current.chapter.region}</span>
          <span aria-hidden="true" className="hidden sm:inline">·</span>
          <span className="hidden sm:inline font-mono tabular-nums whitespace-nowrap shrink-0">
            {activeInfo.current.chapter.coordinates}
          </span>
        </div>

        {/* Aspect ratio segmented control */}
        <div
          className="inline-flex items-center gap-1 rounded-lg bg-[#16161A] p-1 border border-white/10 shrink-0"
          role="group"
          aria-label="Video aspect ratio"
        >
          <button
            type="button"
            onClick={() => onAspectChange('16:9')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5AE58] ${
              aspect === '16:9'
                ? 'bg-[#26262C] text-[#F5F2EB]'
                : 'text-stone-400 hover:text-[#F5F2EB]'
            }`}
          >
            <RectangleHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
            16:9 Cinema
          </button>
          <button
            type="button"
            onClick={() => onAspectChange('9:16')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5AE58] ${
              aspect === '9:16'
                ? 'bg-[#26262C] text-[#F5F2EB]'
                : 'text-stone-400 hover:text-[#F5F2EB]'
            }`}
          >
            <Smartphone className="h-3.5 w-3.5" aria-hidden="true" />
            9:16 Vertical
          </button>
        </div>
      </div>

      {/* Canvas Viewport Frame */}
      <div
        className={`relative mx-auto overflow-hidden rounded-xl border border-white/10 bg-[#09090B] ${
          aspect === '16:9' ? 'w-full aspect-video' : 'w-full max-w-[380px] aspect-[9/16]'
        }`}
      >
        <canvas
          ref={canvasRef}
          onClick={onTogglePlay}
          className="h-full w-full block cursor-pointer select-none"
          aria-label="Sable and Silence Sahara documentary video canvas"
        />

        {/* Centered Play Affordance Overlay when paused */}
        {!isPlaying && (
          <button
            type="button"
            onClick={onTogglePlay}
            aria-label={currentTimeSec > 0.2 ? 'Resume screening' : 'Start screening'}
            className="group absolute inset-0 flex items-center justify-center bg-black/25 transition-colors hover:bg-black/35 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#E5AE58]"
          >
            <span className="flex h-20 w-20 items-center justify-center rounded-full border border-[#F5F2EB]/40 bg-[#09090B]/70 text-[#F5F2EB] backdrop-blur-sm transition-transform duration-200 group-hover:scale-105 group-hover:border-[#E5AE58]">
              <Play className="ml-1 h-8 w-8 fill-current" aria-hidden="true" />
            </span>
          </button>
        )}
      </div>

      {/* Transport Controls Deck */}
      <div className="mt-4 rounded-xl border border-white/10 bg-[#121215] px-4 py-3.5 sm:px-5">
        {/* Scrubbable timeline with chapter markers */}
        <div className="relative flex items-center py-2">
          <div className="pointer-events-none absolute inset-x-0 top-1/2 h-[3px] -translate-y-1/2 rounded-full bg-white/15">
            <div
              className="h-full rounded-full bg-[#E5AE58]"
              style={{ width: `${progressPct}%` }}
            />
            {segments.slice(1).map((seg) => {
              const pct = totalSec > 0 ? (seg.startSec / totalSec) * 100 : 0;
              return (
                <span
                  key={seg.chapter.id}
                  className="absolute top-1/2 h-2.5 w-[2px] -translate-y-1/2 bg-[#09090B]/80"
                  style={{ left: `${pct}%` }}
                />
              );
            })}
          </div>
          <input
            type="range"
            min={0}
            max={totalSec || 1}
            step={0.1}
            value={Math.min(currentTimeSec, totalSec || 1)}
            onChange={(e) => onTimeChange(parseFloat(e.target.value), true)}
            aria-label="Seek timeline"
            className="cinema-slider relative z-10 w-full"
          />
        </div>

        {/* Buttons Row */}
        <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
          {/* Left: Transport & Timecode */}
          <div className="flex items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={onTogglePlay}
              className="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-[#E5AE58] px-4 text-xs font-semibold text-[#09090B] transition-colors hover:bg-[#F0BE70] whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F5F2EB]"
            >
              {isPlaying ? (
                <>
                  <Pause className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                  Pause
                </>
              ) : (
                <>
                  <Play className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                  {currentTimeSec >= totalSec - 0.5 ? 'Replay' : 'Play'}
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => onStepChapter(-1)}
              aria-label="Previous chapter"
              title="Previous chapter (Left Arrow)"
              className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-stone-300 transition-colors hover:bg-white/10 hover:text-[#F5F2EB] shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5AE58]"
            >
              <SkipBack className="h-4 w-4" aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={() => onStepChapter(1)}
              aria-label="Next chapter"
              title="Next chapter (Right Arrow)"
              className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-stone-300 transition-colors hover:bg-white/10 hover:text-[#F5F2EB] shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5AE58]"
            >
              <SkipForward className="h-4 w-4" aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={onRestart}
              aria-label="Restart film"
              title="Restart film"
              className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-stone-300 transition-colors hover:bg-white/10 hover:text-[#F5F2EB] shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5AE58]"
            >
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
            </button>

            <span className="ml-2 font-mono text-xs tabular-nums text-stone-300 whitespace-nowrap shrink-0">
              {formatTimecode(currentTimeSec)}{' '}
              <span className="text-stone-500">/ {formatTimecode(totalSec)}</span>
            </span>
          </div>

          {/* Right: Audio, Captions, Speed, Letterbox, Fullscreen */}
          <div className="flex flex-wrap items-center gap-1 sm:gap-1.5">
            <button
              type="button"
              onClick={onToggleVoice}
              title={voiceEnabled ? 'Mute voice narration' : 'Enable voice narration'}
              className={`inline-flex h-10 items-center gap-1.5 rounded-lg px-3 text-xs font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5AE58] ${
                voiceEnabled
                  ? 'bg-white/10 text-[#F5F2EB]'
                  : 'text-stone-400 hover:bg-white/5 hover:text-[#F5F2EB]'
              }`}
            >
              {voiceEnabled ? (
                <Mic className="h-3.5 w-3.5 text-[#E5AE58]" aria-hidden="true" />
              ) : (
                <MicOff className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              <span className="hidden sm:inline">Voice</span>
            </button>

            <button
              type="button"
              onClick={onToggleAmbience}
              title={ambienceMuted ? 'Unmute desert score (M)' : 'Mute desert score (M)'}
              className={`inline-flex h-10 items-center gap-1.5 rounded-lg px-3 text-xs font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5AE58] ${
                !ambienceMuted
                  ? 'bg-white/10 text-[#F5F2EB]'
                  : 'text-stone-400 hover:bg-white/5 hover:text-[#F5F2EB]'
              }`}
            >
              {!ambienceMuted ? (
                <Volume2 className="h-3.5 w-3.5 text-[#E5AE58]" aria-hidden="true" />
              ) : (
                <VolumeX className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              <span className="hidden sm:inline">Score</span>
            </button>

            {onToggleSiteLabels && (
              <button
                type="button"
                onClick={onToggleSiteLabels}
                title="Toggle scientific site labels & citations"
                className={`inline-flex h-10 items-center gap-1.5 rounded-lg px-3 text-xs font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5AE58] ${
                  showSiteLabels
                    ? 'bg-white/10 text-[#F5F2EB]'
                    : 'text-stone-400 hover:bg-white/5 hover:text-[#F5F2EB]'
                }`}
              >
                <MapPin className={`h-3.5 w-3.5 ${showSiteLabels ? 'text-[#E5AE58]' : ''}`} aria-hidden="true" />
                <span className="hidden sm:inline">Sites</span>
              </button>
            )}

            <button
              type="button"
              onClick={onToggleCaptions}
              title="Toggle captions"
              className={`inline-flex h-10 items-center gap-1.5 rounded-lg px-3 text-xs font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5AE58] ${
                showCaptions
                  ? 'bg-white/10 text-[#F5F2EB]'
                  : 'text-stone-400 hover:bg-white/5 hover:text-[#F5F2EB]'
              }`}
            >
              <Subtitles className={`h-3.5 w-3.5 ${showCaptions ? 'text-[#E5AE58]' : ''}`} aria-hidden="true" />
              <span className="hidden sm:inline">Captions</span>
            </button>

            {aspect === '16:9' && (
              <button
                type="button"
                onClick={onToggleLetterbox}
                title="Toggle widescreen matte bars"
                className={`inline-flex h-10 items-center rounded-lg px-3 text-xs font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5AE58] ${
                  showLetterbox
                    ? 'bg-white/10 text-[#F5F2EB]'
                    : 'text-stone-400 hover:bg-white/5 hover:text-[#F5F2EB]'
                }`}
              >
                Scope
              </button>
            )}

            <button
              type="button"
              onClick={cycleSpeed}
              title="Change playback speed"
              className="inline-flex h-10 items-center rounded-lg px-2.5 font-mono text-xs tabular-nums text-stone-300 transition-colors hover:bg-white/10 hover:text-[#F5F2EB] whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5AE58]"
            >
              {playbackSpeed}x
            </button>

            <button
              type="button"
              onClick={() => void toggleFullscreen()}
              aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
              title="Fullscreen (F)"
              className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-stone-300 transition-colors hover:bg-white/10 hover:text-[#F5F2EB] shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5AE58]"
            >
              {isFullscreen ? (
                <Minimize className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Maximize className="h-4 w-4" aria-hidden="true" />
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

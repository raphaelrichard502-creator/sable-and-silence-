import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Download,
  Film,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  Plus,
  RectangleHorizontal,
  RotateCcw,
  Scissors,
  SkipBack,
  SkipForward,
  Smartphone,
  Sparkles,
  Trash2,
  Upload,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import { formatTimecode, VideoAspect } from '../utils/videoRenderer';

export interface UploadedClip {
  id: string;
  name: string;
  url: string;
  durationSec: number;
  width: number;
  height: number;
  thumbUrl: string;
  trimStart: number;
  trimEnd: number;
}

interface ClipEditorProps {
  aspect: VideoAspect;
  onAspectChange: (aspect: VideoAspect) => void;
  exportTrigger?: number;
}

interface SelectedFormat {
  mimeType: string;
  extension: 'mp4' | 'webm';
}

function pickSupportedFormat(): SelectedFormat | null {
  if (typeof MediaRecorder === 'undefined') return null;
  const candidates: SelectedFormat[] = [
    { mimeType: 'video/mp4;codecs=avc1.42E01E,mp4a.40.2', extension: 'mp4' },
    { mimeType: 'video/mp4;codecs=avc1', extension: 'mp4' },
    { mimeType: 'video/mp4', extension: 'mp4' },
    { mimeType: 'video/webm;codecs=vp9,opus', extension: 'webm' },
    { mimeType: 'video/webm;codecs=vp8,opus', extension: 'webm' },
    { mimeType: 'video/webm;codecs=vp9', extension: 'webm' },
    { mimeType: 'video/webm;codecs=vp8', extension: 'webm' },
    { mimeType: 'video/webm', extension: 'webm' },
  ];
  for (const candidate of candidates) {
    if (MediaRecorder.isTypeSupported(candidate.mimeType)) {
      return candidate;
    }
  }
  return null;
}

function readClipMetadata(file: File): Promise<UploadedClip> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const probe = document.createElement('video');
    probe.preload = 'metadata';
    probe.muted = true;
    probe.playsInline = true;
    probe.src = url;

    const cleanupProbe = () => {
      probe.removeAttribute('src');
      probe.load();
    };

    const timer = window.setTimeout(() => {
      cleanupProbe();
      reject(new Error(`Timed out reading ${file.name}`));
    }, 12000);

    probe.onloadedmetadata = () => {
      const durationSec =
        Number.isFinite(probe.duration) && probe.duration > 0 ? probe.duration : 5;
      const width = probe.videoWidth || 1280;
      const height = probe.videoHeight || 720;

      const seekTarget = Math.min(durationSec * 0.2, Math.max(0, durationSec - 0.1));
      const finalize = (thumbUrl: string) => {
        window.clearTimeout(timer);
        cleanupProbe();
        resolve({
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          name: file.name.replace(/\.[^/.]+$/, ''),
          url,
          durationSec,
          width,
          height,
          thumbUrl,
          trimStart: 0,
          trimEnd: durationSec,
        });
      };

      probe.onseeked = () => {
        try {
          const thumbCanvas = document.createElement('canvas');
          const ratio = width / Math.max(1, height);
          thumbCanvas.width = 240;
          thumbCanvas.height = Math.max(120, Math.round(240 / ratio));
          const tctx = thumbCanvas.getContext('2d');
          if (tctx) {
            tctx.drawImage(probe, 0, 0, thumbCanvas.width, thumbCanvas.height);
            finalize(thumbCanvas.toDataURL('image/jpeg', 0.72));
            return;
          }
        } catch {
          // Ignore thumbnail errors
        }
        finalize('');
      };

      probe.onerror = () => finalize('');
      try {
        probe.currentTime = seekTarget;
      } catch {
        finalize('');
      }
    };

    probe.onerror = () => {
      window.clearTimeout(timer);
      URL.revokeObjectURL(url);
      reject(new Error(`Could not load video file: ${file.name}`));
    };
  });
}

function drawVideoFrame(
  ctx: CanvasRenderingContext2D,
  video: HTMLVideoElement | null,
  canvasW: number,
  canvasH: number,
  cropMode: 'cover' | 'contain',
  zoomScale: number,
  flashIntensity: number
) {
  ctx.fillStyle = '#09090B';
  ctx.fillRect(0, 0, canvasW, canvasH);

  if (video && video.readyState >= 2 && video.videoWidth > 0 && video.videoHeight > 0) {
    const vidRatio = video.videoWidth / video.videoHeight;
    const canvasRatio = canvasW / canvasH;

    let baseW = canvasW;
    let baseH = canvasH;
    if (cropMode === 'cover') {
      if (vidRatio > canvasRatio) {
        baseH = canvasH;
        baseW = baseH * vidRatio;
      } else {
        baseW = canvasW;
        baseH = baseW / vidRatio;
      }
    } else {
      // Soft blurred dark backdrop behind fitted footage so portrait reels still look full
      const bgH = vidRatio > canvasRatio ? canvasH : canvasW / vidRatio;
      const bgW = bgH * vidRatio;
      ctx.save();
      ctx.filter = 'blur(26px) brightness(0.36)';
      ctx.drawImage(video, (canvasW - bgW) / 2, (canvasH - bgH) / 2, bgW, bgH);
      ctx.restore();

      if (vidRatio > canvasRatio) {
        baseW = canvasW;
        baseH = baseW / vidRatio;
      } else {
        baseH = canvasH;
        baseW = baseH * vidRatio;
      }
    }

    const drawW = baseW * zoomScale;
    const drawH = baseH * zoomScale;
    ctx.drawImage(video, (canvasW - drawW) / 2, (canvasH - drawH) / 2, drawW, drawH);
  }

  // Subtle edge vignette (zero text, zero watermarks)
  const vignette = ctx.createRadialGradient(
    canvasW * 0.5,
    canvasH * 0.5,
    canvasW * 0.3,
    canvasW * 0.5,
    canvasH * 0.5,
    Math.max(canvasW, canvasH) * 0.72
  );
  vignette.addColorStop(0, 'rgba(9, 9, 11, 0)');
  vignette.addColorStop(1, 'rgba(9, 9, 11, 0.28)');
  ctx.fillStyle = vignette;
  ctx.fillRect(0, 0, canvasW, canvasH);

  // Brief impact flash bloom on cut boundaries
  if (flashIntensity > 0.01) {
    ctx.save();
    const boom = ctx.createRadialGradient(
      canvasW * 0.5,
      canvasH * 0.48,
      canvasW * 0.04,
      canvasW * 0.5,
      canvasH * 0.48,
      Math.max(canvasW, canvasH) * 0.78
    );
    boom.addColorStop(0, `rgba(255, 248, 224, ${flashIntensity.toFixed(3)})`);
    boom.addColorStop(0.55, `rgba(245, 198, 108, ${(flashIntensity * 0.6).toFixed(3)})`);
    boom.addColorStop(1, 'rgba(245, 198, 108, 0)');
    ctx.fillStyle = boom;
    ctx.fillRect(0, 0, canvasW, canvasH);
    ctx.restore();
  }
}

export function ClipEditor({ aspect, onAspectChange, exportTrigger }: ClipEditorProps) {
  const [clips, setClips] = useState<UploadedClip[]>([]);
  const [selectedClipId, setSelectedClipId] = useState<string>('');
  const [isDragging, setIsDragging] = useState(false);
  const [isLoadingFiles, setIsLoadingFiles] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTimeSec, setCurrentTimeSec] = useState(0);
  const [playbackSpeed, setPlaybackSpeed] = useState(1);
  const [cropMode, setCropMode] = useState<'cover' | 'contain'>('cover');
  const [flashCuts, setFlashCuts] = useState(true);
  const [punchZoom, setPunchZoom] = useState(true);
  const [keepClipAudio, setKeepClipAudio] = useState(true);
  const [epicDrums, setEpicDrums] = useState(true);

  const [isExporting, setIsExporting] = useState(false);
  const [exportProgress, setExportProgress] = useState(0);
  const [exportRemainingSec, setExportRemainingSec] = useState(0);
  const [downloadUrl, setDownloadUrl] = useState<string | null>(null);
  const [downloadExt, setDownloadExt] = useState<'mp4' | 'webm'>('mp4');

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const videoElsRef = useRef<Map<string, HTMLVideoElement>>(new Map());
  const audioCtxRef = useRef<AudioContext | null>(null);
  const masterLimiterRef = useRef<DynamicsCompressorNode | null>(null);
  const clipBusGainRef = useRef<GainNode | null>(null);
  const drumBusGainRef = useRef<GainNode | null>(null);
  const mediaDestRef = useRef<MediaStreamAudioDestinationNode | null>(null);
  const videoAudioNodesRef = useRef<Map<string, MediaElementAudioSourceNode>>(new Map());
  const noiseBufRef = useRef<AudioBuffer | null>(null);
  const drumTimerRef = useRef<number | null>(null);
  const drumStepRef = useRef(0);

  const playRafRef = useRef<number | null>(null);
  const lastFrameMsRef = useRef<number | null>(null);
  const activeClipIdRef = useRef<string>('');
  const recorderRef = useRef<MediaRecorder | null>(null);
  const exportCancelledRef = useRef(false);
  const clipsRef = useRef<UploadedClip[]>(clips);
  const lastExportTriggerRef = useRef(exportTrigger ?? 0);

  useEffect(() => {
    clipsRef.current = clips;
  }, [clips]);

  // Precompute timeline segments from trimmed clips
  const timeline = useMemo(() => {
    let cursor = 0;
    const segments = clips.map((clip) => {
      const len = Math.max(0.5, clip.trimEnd - clip.trimStart);
      const startSec = cursor;
      const endSec = cursor + len;
      cursor = endSec;
      return { clip, startSec, endSec, len };
    });
    return { segments, totalSec: cursor };
  }, [clips]);

  const timelineRef = useRef(timeline);
  useEffect(() => {
    timelineRef.current = timeline;
  }, [timeline]);

  const selectedClip = useMemo(
    () => clips.find((c) => c.id === selectedClipId) ?? clips[0] ?? null,
    [clips, selectedClipId]
  );

  const detectedFormat = useMemo(() => pickSupportedFormat(), []);

  // Ensure Web Audio mixer (clip audio + optional epic drums/impacts -> speakers + export recorder)
  const ensureAudio = useCallback(() => {
    if (typeof window === 'undefined') return null;
    if (!audioCtxRef.current) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      const ctx = new AudioCtx();
      const limiter = ctx.createDynamicsCompressor();
      limiter.threshold.value = -5;
      limiter.knee.value = 10;
      limiter.ratio.value = 4;

      const clipBus = ctx.createGain();
      clipBus.gain.value = keepClipAudio ? 1.0 : 0;
      clipBus.connect(limiter);

      const drumBus = ctx.createGain();
      drumBus.gain.value = epicDrums ? (keepClipAudio ? 0.55 : 0.9) : 0;
      drumBus.connect(limiter);

      const mediaDest = ctx.createMediaStreamDestination();
      limiter.connect(ctx.destination);
      limiter.connect(mediaDest);

      const bLen = Math.floor(ctx.sampleRate * 0.4);
      const nBuf = ctx.createBuffer(1, bLen, ctx.sampleRate);
      const data = nBuf.getChannelData(0);
      for (let i = 0; i < bLen; i++) data[i] = Math.random() * 2 - 1;

      audioCtxRef.current = ctx;
      masterLimiterRef.current = limiter;
      clipBusGainRef.current = clipBus;
      drumBusGainRef.current = drumBus;
      mediaDestRef.current = mediaDest;
      noiseBufRef.current = nBuf;
    }
    if (audioCtxRef.current.state === 'suspended') {
      void audioCtxRef.current.resume().catch(() => {});
    }
    // Attach any newly added video elements to the clip bus exactly once
    const ctx = audioCtxRef.current;
    const clipBus = clipBusGainRef.current;
    if (ctx && clipBus) {
      videoElsRef.current.forEach((el, id) => {
        if (!videoAudioNodesRef.current.has(id)) {
          try {
            const node = ctx.createMediaElementSource(el);
            node.connect(clipBus);
            videoAudioNodesRef.current.set(id, node);
          } catch {
            // Already attached or unsupported element state
          }
        }
      });
    }
    return ctx;
  }, [keepClipAudio, epicDrums]);

  useEffect(() => {
    const ctx = audioCtxRef.current;
    if (!ctx) return;
    if (clipBusGainRef.current) {
      clipBusGainRef.current.gain.setTargetAtTime(keepClipAudio ? 1.0 : 0, ctx.currentTime, 0.05);
    }
    if (drumBusGainRef.current) {
      drumBusGainRef.current.gain.setTargetAtTime(
        epicDrums ? (keepClipAudio ? 0.55 : 0.9) : 0,
        ctx.currentTime,
        0.06
      );
    }
  }, [keepClipAudio, epicDrums]);

  const fireImpactDrop = useCallback(() => {
    const ctx = audioCtxRef.current;
    const drumBus = drumBusGainRef.current;
    if (!ctx || !drumBus || !epicDrums) return;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(145, now);
    osc.frequency.exponentialRampToValueAtTime(30, now + 0.58);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.75, now + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.7);
    osc.connect(g);
    g.connect(drumBus);
    osc.start(now);
    osc.stop(now + 0.74);

    if (noiseBufRef.current) {
      const n = ctx.createBufferSource();
      n.buffer = noiseBufRef.current;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(980, now);
      bp.frequency.exponentialRampToValueAtTime(220, now + 0.25);
      const ng = ctx.createGain();
      ng.gain.setValueAtTime(0.28, now);
      ng.gain.exponentialRampToValueAtTime(0.0001, now + 0.28);
      n.connect(bp);
      bp.connect(ng);
      ng.connect(drumBus);
      n.start(now);
      n.stop(now + 0.3);
    }
  }, [epicDrums]);

  const stopDrumLoop = useCallback(() => {
    if (drumTimerRef.current !== null) {
      window.clearInterval(drumTimerRef.current);
      drumTimerRef.current = null;
    }
  }, []);

  const startDrumLoop = useCallback(() => {
    if (drumTimerRef.current !== null) return;
    const hitTaiko = (startHz: number, endHz: number, peak: number, dur: number) => {
      const ctx = audioCtxRef.current;
      const bus = drumBusGainRef.current;
      if (!ctx || !bus || !epicDrums) return;
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(startHz, now);
      osc.frequency.exponentialRampToValueAtTime(Math.max(26, endHz), now + dur * 0.72);
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(peak, now + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
      osc.connect(g);
      g.connect(bus);
      osc.start(now);
      osc.stop(now + dur + 0.04);
    };

    const hitTick = (peak: number) => {
      const ctx = audioCtxRef.current;
      const bus = drumBusGainRef.current;
      if (!ctx || !bus || !noiseBufRef.current || !epicDrums) return;
      const now = ctx.currentTime;
      const n = ctx.createBufferSource();
      n.buffer = noiseBufRef.current;
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 1850;
      const g = ctx.createGain();
      g.gain.setValueAtTime(peak, now);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.055);
      n.connect(hp);
      hp.connect(g);
      g.connect(bus);
      n.start(now);
      n.stop(now + 0.06);
    };

    drumStepRef.current = 0;
    const stepFn = () => {
      if (!epicDrums) return;
      const s = drumStepRef.current % 8;
      if (s === 0) hitTaiko(122, 40, 0.78, 0.38);
      else if (s === 2) hitTaiko(96, 36, 0.48, 0.26);
      else if (s === 3) hitTick(0.11);
      else if (s === 4) hitTaiko(116, 38, 0.72, 0.34);
      else if (s === 5) hitTick(0.09);
      else if (s === 6) hitTaiko(150, 60, 0.44, 0.2);
      else if (s === 7) {
        hitTaiko(104, 44, 0.34, 0.18);
        hitTick(0.12);
      }
      drumStepRef.current += 1;
    };
    stepFn();
    drumTimerRef.current = window.setInterval(stepFn, 268);
  }, [epicDrums]);

  const pauseAllVideos = useCallback(() => {
    videoElsRef.current.forEach((v) => {
      try {
        v.pause();
      } catch {
        // Ignore pause error
      }
    });
  }, []);

  // Cleanup URLs and audio context on unmount
  useEffect(() => {
    const audioNodes = videoAudioNodesRef.current;
    return () => {
      stopDrumLoop();
      if (playRafRef.current !== null) cancelAnimationFrame(playRafRef.current);
      clipsRef.current.forEach((c) => URL.revokeObjectURL(c.url));
      audioNodes.clear();
      try {
        void audioCtxRef.current?.close();
      } catch {
        // Ignore
      }
    };
  }, [stopDrumLoop]);

  const getSegmentAtTime = useCallback((timeSec: number) => {
    const { segments } = timelineRef.current;
    if (!segments.length) return null;
    const clamped = Math.max(0, timeSec);
    for (let i = 0; i < segments.length; i++) {
      const seg = segments[i];
      if (clamped < seg.endSec || i === segments.length - 1) {
        const localSec = Math.min(seg.len, Math.max(0, clamped - seg.startSec));
        return { seg, index: i, localSec, progress: seg.len > 0 ? localSec / seg.len : 0 };
      }
    }
    return { seg: segments[0], index: 0, localSec: 0, progress: 0 };
  }, []);

  // Render preview frame onto canvas
  const paintFrameAt = useCallback(
    (timeSec: number, triggerCutEffects = false) => {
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

      const info = getSegmentAtTime(timeSec);
      if (!info) {
        ctx.fillStyle = '#09090B';
        ctx.fillRect(0, 0, targetW, targetH);
        return;
      }

      const video = videoElsRef.current.get(info.seg.clip.id) ?? null;
      const zoomScale = punchZoom ? 1 + info.progress * 0.08 : 1;
      let flash = 0;
      if (flashCuts && info.index > 0 && info.localSec < 0.24) {
        flash = Math.pow(1 - info.localSec / 0.24, 1.8) * 0.56;
      }
      if (flashCuts && info.index < timelineRef.current.segments.length - 1) {
        const rem = info.seg.len - info.localSec;
        if (rem < 0.1) {
          flash = Math.max(flash, Math.pow(1 - rem / 0.1, 1.5) * 0.34);
        }
      }

      if (triggerCutEffects && info.seg.clip.id !== activeClipIdRef.current) {
        const wasEmpty = activeClipIdRef.current === '';
        activeClipIdRef.current = info.seg.clip.id;
        if (!wasEmpty) {
          fireImpactDrop();
        }
      }

      drawVideoFrame(ctx, video, targetW, targetH, cropMode, zoomScale, flash);
    },
    [aspect, cropMode, flashCuts, punchZoom, getSegmentAtTime, fireImpactDrop]
  );

  // Sync static canvas preview whenever paused or settings change
  useEffect(() => {
    if (isPlaying || isExporting) return;
    const info = getSegmentAtTime(currentTimeSec);
    if (info) {
      const vid = videoElsRef.current.get(info.seg.clip.id);
      if (vid && vid.readyState >= 1) {
        const targetPos = info.seg.clip.trimStart + info.localSec;
        if (Math.abs(vid.currentTime - targetPos) > 0.08) {
          try {
            vid.currentTime = targetPos;
          } catch {
            // Ignore seek failure
          }
        }
      }
    }
    paintFrameAt(currentTimeSec, false);
  }, [currentTimeSec, isPlaying, isExporting, paintFrameAt, getSegmentAtTime, clips]);

  // Add video files (drag & drop or file picker)
  const handleFiles = async (fileList: FileList | null) => {
    if (!fileList || !fileList.length) return;
    const files = Array.from(fileList).filter((f) => f.type.startsWith('video/'));
    if (!files.length) {
      setErrorMsg('Please drop video files (.mp4, .mov, or .webm).');
      return;
    }

    setErrorMsg(null);
    setIsLoadingFiles(true);
    const added: UploadedClip[] = [];
    for (const file of files) {
      try {
        const clip = await readClipMetadata(file);
        added.push(clip);
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : `Could not read ${file.name}`);
      }
    }
    setIsLoadingFiles(false);
    if (added.length) {
      setClips((prev) => {
        const next = [...prev, ...added];
        return next;
      });
      setSelectedClipId((prev) => prev || added[0].id);
      setDownloadUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return null;
      });
    }
  };

  // Playback loop
  useEffect(() => {
    if (!isPlaying || isExporting) {
      stopDrumLoop();
      pauseAllVideos();
      lastFrameMsRef.current = null;
      if (playRafRef.current !== null) {
        cancelAnimationFrame(playRafRef.current);
        playRafRef.current = null;
      }
      return;
    }

    if (epicDrums) startDrumLoop();

    let localTime = currentTimeSec;
    if (localTime >= timelineRef.current.totalSec - 0.15) {
      localTime = 0;
      setCurrentTimeSec(0);
    }

    const syncVideoPlayback = (timeSec: number) => {
      const info = getSegmentAtTime(timeSec);
      if (!info) return;
      const targetId = info.seg.clip.id;
      const desiredVidTime = info.seg.clip.trimStart + info.localSec;

      videoElsRef.current.forEach((v, id) => {
        if (id === targetId) {
          v.playbackRate = playbackSpeed;
          if (Math.abs(v.currentTime - desiredVidTime) > 0.25) {
            try {
              v.currentTime = desiredVidTime;
            } catch {
              // Ignore
            }
          }
          if (v.paused) {
            void v.play().catch(() => {});
          }
        } else if (!v.paused) {
          v.pause();
        }
      });
    };

    syncVideoPlayback(localTime);

    const tick = (nowMs: number) => {
      if (lastFrameMsRef.current === null) lastFrameMsRef.current = nowMs;
      const dt = Math.min(0.1, (nowMs - lastFrameMsRef.current) / 1000);
      lastFrameMsRef.current = nowMs;

      localTime += dt * playbackSpeed;
      const total = timelineRef.current.totalSec;
      if (localTime >= total) {
        setCurrentTimeSec(total);
        setIsPlaying(false);
        return;
      }

      syncVideoPlayback(localTime);
      paintFrameAt(localTime, true);
      setCurrentTimeSec(localTime);
      playRafRef.current = requestAnimationFrame(tick);
    };

    playRafRef.current = requestAnimationFrame(tick);
    return () => {
      if (playRafRef.current !== null) cancelAnimationFrame(playRafRef.current);
      stopDrumLoop();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isPlaying, isExporting, playbackSpeed, epicDrums, startDrumLoop, stopDrumLoop, pauseAllVideos, getSegmentAtTime, paintFrameAt]);

  const handleTogglePlay = () => {
    if (!clips.length || isExporting) return;
    ensureAudio();
    if (!isPlaying) {
      activeClipIdRef.current = '';
      if (currentTimeSec >= timeline.totalSec - 0.15) {
        setCurrentTimeSec(0);
      }
      setIsPlaying(true);
    } else {
      setIsPlaying(false);
    }
  };

  const handleSeek = (nextSec: number) => {
    const clamped = Math.max(0, Math.min(timeline.totalSec, nextSec));
    activeClipIdRef.current = '';
    setCurrentTimeSec(clamped);
  };

  const handleStepClip = (dir: -1 | 1) => {
    if (!timeline.segments.length) return;
    const info = getSegmentAtTime(currentTimeSec);
    const curIdx = info ? info.index : 0;
    const nextIdx = Math.max(0, Math.min(timeline.segments.length - 1, curIdx + dir));
    activeClipIdRef.current = '';
    setCurrentTimeSec(timeline.segments[nextIdx].startSec);
    setSelectedClipId(timeline.segments[nextIdx].clip.id);
  };

  const handleMoveClip = (id: string, dir: -1 | 1) => {
    setClips((prev) => {
      const idx = prev.findIndex((c) => c.id === id);
      if (idx === -1) return prev;
      const target = idx + dir;
      if (target < 0 || target >= prev.length) return prev;
      const copy = [...prev];
      const [item] = copy.splice(idx, 1);
      copy.splice(target, 0, item);
      return copy;
    });
  };

  const handleRemoveClip = (id: string) => {
    setIsPlaying(false);
    setClips((prev) => {
      const removed = prev.find((c) => c.id === id);
      if (removed) URL.revokeObjectURL(removed.url);
      videoAudioNodesRef.current.delete(id);
      videoElsRef.current.delete(id);
      const next = prev.filter((c) => c.id !== id);
      if (selectedClipId === id) {
        setSelectedClipId(next[0]?.id ?? '');
      }
      return next;
    });
    setCurrentTimeSec(0);
  };

  const updateClipTrim = (id: string, patch: { trimStart?: number; trimEnd?: number }) => {
    setClips((prev) =>
      prev.map((c) => {
        if (c.id !== id) return c;
        let start = patch.trimStart ?? c.trimStart;
        let end = patch.trimEnd ?? c.trimEnd;
        start = Math.max(0, Math.min(c.durationSec - 0.5, start));
        end = Math.min(c.durationSec, Math.max(start + 0.5, end));
        return { ...c, trimStart: start, trimEnd: end };
      })
    );
  };

  const handleCancelExport = () => {
    exportCancelledRef.current = true;
    stopDrumLoop();
    pauseAllVideos();
    try {
      if (recorderRef.current && recorderRef.current.state !== 'inactive') {
        recorderRef.current.stop();
      }
    } catch {
      // Ignore
    }
    setIsExporting(false);
  };

  const handleExport = useCallback(async () => {
    if (!clips.length || isExporting) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const format = pickSupportedFormat();
    if (!format || typeof canvas.captureStream !== 'function') {
      setErrorMsg('Your browser does not support video export. Try Chrome, Edge, or Safari.');
      return;
    }

    setErrorMsg(null);
    setIsPlaying(false);
    setIsExporting(true);
    setExportProgress(0);
    setExportRemainingSec(Math.ceil(timeline.totalSec));
    setDownloadExt(format.extension);
    setDownloadUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return null;
    });
    exportCancelledRef.current = false;

    const audioCtx = ensureAudio();

    const targetW = aspect === '16:9' ? 1920 : 1080;
    const targetH = aspect === '16:9' ? 1080 : 1920;
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      setIsExporting(false);
      return;
    }

    // Pre-position every clip at its trimStart so cuts have zero blank frames
    await Promise.all(
      clips.map(
        (c) =>
          new Promise<void>((resolve) => {
            const v = videoElsRef.current.get(c.id);
            if (!v) return resolve();
            v.playbackRate = 1;
            if (Math.abs(v.currentTime - c.trimStart) < 0.08) return resolve();
            const onDone = () => {
              v.removeEventListener('seeked', onDone);
              resolve();
            };
            v.addEventListener('seeked', onDone);
            window.setTimeout(onDone, 600);
            try {
              v.currentTime = c.trimStart;
            } catch {
              onDone();
            }
          })
      )
    );

    if (exportCancelledRef.current) {
      setIsExporting(false);
      return;
    }

    const stream = canvas.captureStream(30);
    if (audioCtx && mediaDestRef.current && (keepClipAudio || epicDrums)) {
      mediaDestRef.current.stream.getAudioTracks().forEach((t) => stream.addTrack(t));
    }

    const chunks: BlobPart[] = [];
    const recorder = new MediaRecorder(stream, {
      mimeType: format.mimeType,
      videoBitsPerSecond: 6_500_000,
    });
    recorderRef.current = recorder;

    const filename = `clip-edit-clean-${aspect === '9:16' ? 'reel-9x16' : 'landscape-16x9'}.${format.extension}`;
    recorder.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) chunks.push(ev.data);
    };
    recorder.onstop = () => {
      stopDrumLoop();
      pauseAllVideos();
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

    const totalSec = timeline.totalSec;
    const startWall = performance.now();
    let lastClipId = '';
    if (epicDrums) startDrumLoop();
    recorder.start(250);

    const recordTick = (now: number) => {
      if (exportCancelledRef.current) return;
      const elapsed = (now - startWall) / 1000;
      if (elapsed >= totalSec) {
        if (recorder.state !== 'inactive') recorder.stop();
        return;
      }

      const info = getSegmentAtTime(elapsed);
      if (info) {
        const vid = videoElsRef.current.get(info.seg.clip.id) ?? null;
        if (info.seg.clip.id !== lastClipId) {
          const isFirst = lastClipId === '';
          lastClipId = info.seg.clip.id;
          videoElsRef.current.forEach((el, id) => {
            if (id === info.seg.clip.id) {
              if (Math.abs(el.currentTime - info.seg.clip.trimStart) > 0.15) {
                try {
                  el.currentTime = info.seg.clip.trimStart;
                } catch {
                  // Ignore
                }
              }
              void el.play().catch(() => {});
            } else {
              el.pause();
            }
          });
          if (!isFirst) fireImpactDrop();
        }

        const zoomScale = punchZoom ? 1 + info.progress * 0.08 : 1;
        let flash = 0;
        if (flashCuts && info.index > 0 && info.localSec < 0.24) {
          flash = Math.pow(1 - info.localSec / 0.24, 1.8) * 0.56;
        }
        if (flashCuts && info.index < timeline.segments.length - 1) {
          const rem = info.seg.len - info.localSec;
          if (rem < 0.1) flash = Math.max(flash, Math.pow(1 - rem / 0.1, 1.5) * 0.34);
        }
        drawVideoFrame(ctx, vid, targetW, targetH, cropMode, zoomScale, flash);
      }

      setCurrentTimeSec(elapsed);
      setExportProgress(Math.min(99, (elapsed / totalSec) * 100));
      setExportRemainingSec(Math.max(1, Math.ceil(totalSec - elapsed)));
      requestAnimationFrame(recordTick);
    };

    requestAnimationFrame(recordTick);
  }, [
    clips,
    isExporting,
    timeline,
    aspect,
    keepClipAudio,
    epicDrums,
    cropMode,
    flashCuts,
    punchZoom,
    ensureAudio,
    startDrumLoop,
    stopDrumLoop,
    pauseAllVideos,
    getSegmentAtTime,
    fireImpactDrop,
  ]);

  // Allow parent top bar CTA to trigger clip export directly
  useEffect(() => {
    if (exportTrigger && exportTrigger !== lastExportTriggerRef.current) {
      lastExportTriggerRef.current = exportTrigger;
      if (clips.length) {
        void handleExport();
      } else {
        fileInputRef.current?.click();
      }
    }
  }, [exportTrigger, clips.length, handleExport]);

  const progressPct = timeline.totalSec > 0 ? Math.min(100, (currentTimeSec / timeline.totalSec) * 100) : 0;
  const formatLabel = (detectedFormat?.extension ?? 'webm').toUpperCase();
  const outputFilename = `clip-edit-clean-${aspect === '9:16' ? 'reel-9x16' : 'landscape-16x9'}.${downloadExt}`;

  return (
    <div className="w-full">
      {/* Hidden preloaded clip elements so scene cuts stay seamless */}
      <div className="fixed left-[-9999px] top-0 h-px w-px overflow-hidden opacity-0 pointer-events-none" aria-hidden="true">
        {clips.map((clip) => (
          <video
            key={clip.id}
            src={clip.url}
            playsInline
            preload="auto"
            ref={(el) => {
              if (el) videoElsRef.current.set(clip.id, el);
              else videoElsRef.current.delete(clip.id);
            }}
          />
        ))}
      </div>

      <input
        ref={fileInputRef}
        type="file"
        accept="video/*"
        multiple
        className="hidden"
        onChange={(e) => {
          void handleFiles(e.target.files);
          e.target.value = '';
        }}
      />

      {/* Empty State: Big Clean Video Drop Zone */}
      {clips.length === 0 ? (
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setIsDragging(false);
            void handleFiles(e.dataTransfer.files);
          }}
          className={`flex flex-col items-center justify-center rounded-2xl border-2 border-dashed px-6 py-20 text-center transition-colors ${
            isDragging
              ? 'border-[#E5AE58] bg-[#E5AE58]/10'
              : 'border-white/15 bg-[#121215] hover:border-white/30'
          }`}
        >
          <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-[#1C1C21] border border-white/10 text-[#E5AE58]">
            <Upload className="h-7 w-7" aria-hidden="true" />
          </div>
          <h2 className="mt-5 font-serif text-3xl font-semibold text-[#F5F2EB]">
            Drop Your Real Video Clips Here
          </h2>
          <p className="mt-2 max-w-md text-sm leading-relaxed text-stone-400">
            Add one or more <span className="text-stone-200">.mp4</span>,{' '}
            <span className="text-stone-200">.mov</span>, or{' '}
            <span className="text-stone-200">.webm</span> clips. Trim each moment, add flash cuts and drums if you want, and export a clean watermark-free edit right in your browser.
          </p>
          <button
            type="button"
            disabled={isLoadingFiles}
            onClick={() => fileInputRef.current?.click()}
            className="mt-6 inline-flex h-11 items-center gap-2 rounded-lg bg-[#E5AE58] px-6 text-xs font-semibold text-[#09090B] transition-colors hover:bg-[#F0BE70] disabled:opacity-60"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            {isLoadingFiles ? 'Loading clips…' : 'Choose Video Clips'}
          </button>
          <p className="mt-4 text-[11px] text-stone-500">
            Processed locally on your device · Zero voiceover · Zero watermarks · Zero text
          </p>
          {errorMsg && <p className="mt-3 text-xs text-amber-300">{errorMsg}</p>}
        </div>
      ) : (
        <>
          {/* Meta & Aspect Control Row */}
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3 text-xs text-stone-400">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[#F5F2EB] font-medium">
                {clips.length} {clips.length === 1 ? 'Clip' : 'Clips'}
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">{formatTimecode(timeline.totalSec)} total</span>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="ml-2 inline-flex items-center gap-1 rounded-md border border-white/15 px-2.5 py-1 text-xs font-medium text-[#F5F2EB] hover:bg-white/10 transition-colors"
              >
                <Plus className="h-3.5 w-3.5 text-[#E5AE58]" aria-hidden="true" />
                Add Clips
              </button>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setCropMode((m) => (m === 'cover' ? 'contain' : 'cover'))}
                title="Switch between full-bleed crop and fit entire frame"
                className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#16161A] border border-white/10 px-3 text-xs font-medium text-stone-300 hover:text-[#F5F2EB]"
              >
                {cropMode === 'cover' ? (
                  <>
                    <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
                    Fill Frame
                  </>
                ) : (
                  <>
                    <Minimize2 className="h-3.5 w-3.5" aria-hidden="true" />
                    Fit Full Clip
                  </>
                )}
              </button>

              <div className="inline-flex items-center gap-1 rounded-lg bg-[#16161A] p-1 border border-white/10">
                <button
                  type="button"
                  onClick={() => onAspectChange('9:16')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    aspect === '9:16'
                      ? 'bg-[#26262C] text-[#F5F2EB]'
                      : 'text-stone-400 hover:text-[#F5F2EB]'
                  }`}
                >
                  <Smartphone className="h-3.5 w-3.5" aria-hidden="true" />
                  9:16
                </button>
                <button
                  type="button"
                  onClick={() => onAspectChange('16:9')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    aspect === '16:9'
                      ? 'bg-[#26262C] text-[#F5F2EB]'
                      : 'text-stone-400 hover:text-[#F5F2EB]'
                  }`}
                >
                  <RectangleHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
                  16:9
                </button>
              </div>
            </div>
          </div>

          {/* Live Canvas Stage */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDragging(false);
              void handleFiles(e.dataTransfer.files);
            }}
            className={`relative mx-auto overflow-hidden rounded-xl border bg-[#09090B] transition-colors ${
              isDragging ? 'border-[#E5AE58]' : 'border-white/10'
            } ${aspect === '16:9' ? 'w-full aspect-video' : 'w-full max-w-[380px] aspect-[9/16]'}`}
          >
            <canvas
              ref={canvasRef}
              onClick={handleTogglePlay}
              className="block h-full w-full cursor-pointer select-none"
              aria-label="Live video clip edit preview"
            />
            {!isPlaying && !isExporting && (
              <button
                type="button"
                onClick={handleTogglePlay}
                aria-label="Play edit"
                className="group absolute inset-0 flex items-center justify-center bg-black/20 transition-colors hover:bg-black/35"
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
                {timeline.segments.slice(1).map((seg) => {
                  const pct = timeline.totalSec > 0 ? (seg.startSec / timeline.totalSec) * 100 : 0;
                  return (
                    <span
                      key={seg.clip.id}
                      className="absolute top-1/2 h-2.5 w-[2px] -translate-y-1/2 bg-[#09090B]"
                      style={{ left: `${pct}%` }}
                    />
                  );
                })}
              </div>
              <input
                type="range"
                min={0}
                max={timeline.totalSec || 1}
                step={0.05}
                value={Math.min(currentTimeSec, timeline.totalSec || 1)}
                onChange={(e) => handleSeek(parseFloat(e.target.value))}
                aria-label="Seek clip edit timeline"
                className="cinema-slider relative z-10 w-full"
              />
            </div>

            <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={isExporting}
                  onClick={handleTogglePlay}
                  className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#E5AE58] px-4 text-xs font-semibold text-[#09090B] hover:bg-[#F0BE70] disabled:opacity-50 whitespace-nowrap"
                >
                  {isPlaying ? (
                    <>
                      <Pause className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                      Pause
                    </>
                  ) : (
                    <>
                      <Play className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                      Play
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => handleStepClip(-1)}
                  aria-label="Previous clip"
                  className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-stone-300 hover:bg-white/10 hover:text-[#F5F2EB]"
                >
                  <SkipBack className="h-4 w-4" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => handleStepClip(1)}
                  aria-label="Next clip"
                  className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-stone-300 hover:bg-white/10 hover:text-[#F5F2EB]"
                >
                  <SkipForward className="h-4 w-4" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    ensureAudio();
                    handleSeek(0);
                    setIsPlaying(true);
                  }}
                  aria-label="Restart edit"
                  className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-stone-300 hover:bg-white/10 hover:text-[#F5F2EB]"
                >
                  <RotateCcw className="h-4 w-4" aria-hidden="true" />
                </button>
                <span className="ml-2 font-mono text-xs tabular-nums text-stone-300 whitespace-nowrap">
                  {formatTimecode(currentTimeSec)}{' '}
                  <span className="text-stone-500">/ {formatTimecode(timeline.totalSec)}</span>
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setKeepClipAudio((v) => !v)}
                  className={`inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-xs font-medium transition-colors whitespace-nowrap ${
                    keepClipAudio
                      ? 'bg-white/10 text-[#F5F2EB]'
                      : 'text-stone-400 hover:bg-white/5 hover:text-[#F5F2EB]'
                  }`}
                >
                  {keepClipAudio ? (
                    <Volume2 className="h-3.5 w-3.5 text-[#E5AE58]" aria-hidden="true" />
                  ) : (
                    <VolumeX className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  Clip Audio
                </button>
                <button
                  type="button"
                  onClick={() => {
                    ensureAudio();
                    setEpicDrums((v) => !v);
                  }}
                  className={`inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-xs font-medium transition-colors whitespace-nowrap ${
                    epicDrums
                      ? 'bg-white/10 text-[#F5F2EB]'
                      : 'text-stone-400 hover:bg-white/5 hover:text-[#F5F2EB]'
                  }`}
                >
                  <Zap className={`h-3.5 w-3.5 ${epicDrums ? 'text-[#E5AE58]' : ''}`} aria-hidden="true" />
                  Drums
                </button>
                <button
                  type="button"
                  onClick={() => setFlashCuts((v) => !v)}
                  className={`inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-xs font-medium transition-colors whitespace-nowrap ${
                    flashCuts
                      ? 'bg-white/10 text-[#F5F2EB]'
                      : 'text-stone-400 hover:bg-white/5 hover:text-[#F5F2EB]'
                  }`}
                >
                  <Sparkles className={`h-3.5 w-3.5 ${flashCuts ? 'text-[#E5AE58]' : ''}`} aria-hidden="true" />
                  Flash Cuts
                </button>
                <button
                  type="button"
                  onClick={() => setPunchZoom((v) => !v)}
                  className={`inline-flex h-9 items-center rounded-lg px-2.5 text-xs font-medium transition-colors whitespace-nowrap ${
                    punchZoom
                      ? 'bg-white/10 text-[#F5F2EB]'
                      : 'text-stone-400 hover:bg-white/5 hover:text-[#F5F2EB]'
                  }`}
                >
                  Zoom
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setPlaybackSpeed((s) => (s === 0.85 ? 1 : s === 1 ? 1.25 : 0.85))
                  }
                  className="inline-flex h-9 items-center rounded-lg px-2.5 font-mono text-xs tabular-nums text-stone-300 hover:bg-white/10"
                >
                  {playbackSpeed}x
                </button>
              </div>
            </div>
          </div>

          {/* Export Status Bar */}
          {isExporting && (
            <div className="mt-4 rounded-xl border border-[#E5AE58]/30 bg-[#121215] p-4">
              <div className="flex items-center justify-between text-xs">
                <span className="text-stone-200">
                  Rendering clean {formatLabel} edit · ~{formatTimecode(exportRemainingSec)} left
                </span>
                <div className="flex items-center gap-3">
                  <span className="font-mono tabular-nums text-[#E5AE58]">
                    {Math.round(exportProgress)}%
                  </span>
                  <button
                    type="button"
                    onClick={handleCancelExport}
                    className="text-xs text-stone-400 hover:text-[#F5F2EB] underline"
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
                <div className="text-sm font-medium text-[#F5F2EB]">Your clean clip edit is ready</div>
                <div className="mt-0.5 font-mono text-xs text-stone-300 truncate">{outputFilename}</div>
              </div>
              <a
                href={downloadUrl}
                download={outputFilename}
                className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#E5AE58] px-4 text-xs font-semibold text-[#09090B] hover:bg-[#F0BE70] whitespace-nowrap"
              >
                <Download className="h-4 w-4" aria-hidden="true" />
                Save {downloadExt.toUpperCase()}
              </a>
            </div>
          )}

          {errorMsg && <p className="mt-3 text-xs text-amber-300">{errorMsg}</p>}

          {/* Clip Sequence Strip */}
          <div className="mt-8 border-t border-white/10 pt-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="font-serif text-2xl font-semibold text-[#F5F2EB]">
                Clip Sequence · {formatTimecode(timeline.totalSec)}
              </h2>
              <button
                type="button"
                disabled={isExporting}
                onClick={() => void handleExport()}
                className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#E5AE58] px-5 text-xs font-semibold text-[#09090B] hover:bg-[#F0BE70] disabled:opacity-50 whitespace-nowrap"
              >
                <Film className="h-3.5 w-3.5" aria-hidden="true" />
                Export Clean {formatLabel} ({formatTimecode(timeline.totalSec)})
              </button>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
              {timeline.segments.map(({ clip, startSec, len }, idx) => {
                const isSel = selectedClip?.id === clip.id;
                return (
                  <div
                    key={clip.id}
                    className={`rounded-xl border bg-[#121215] p-2 transition-colors ${
                      isSel ? 'border-[#E5AE58]' : 'border-white/10 hover:border-white/25'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedClipId(clip.id);
                        handleSeek(startSec);
                      }}
                      className="block w-full text-left"
                    >
                      <div className="relative aspect-video w-full overflow-hidden rounded-lg bg-[#09090B]">
                        {clip.thumbUrl && (
                          <img
                            src={clip.thumbUrl}
                            alt={clip.name}
                            className="h-full w-full object-cover"
                          />
                        )}
                        <span className="absolute left-1.5 top-1.5 rounded bg-black/70 px-1.5 py-0.5 font-mono text-[10px] text-[#E5AE58]">
                          {String(idx + 1).padStart(2, '0')}
                        </span>
                        <span className="absolute bottom-1.5 right-1.5 rounded bg-black/75 px-1.5 py-0.5 font-mono text-[10px] tabular-nums text-[#F5F2EB]">
                          {len.toFixed(1)}s
                        </span>
                      </div>
                      <div className="mt-2 truncate text-xs font-medium text-stone-200">{clip.name}</div>
                    </button>

                    <div className="mt-2 flex items-center justify-between gap-1 border-t border-white/10 pt-2">
                      <div className="flex items-center gap-0.5">
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => handleMoveClip(clip.id, -1)}
                          aria-label="Move clip earlier"
                          className="rounded p-1 text-stone-400 hover:bg-white/10 hover:text-[#F5F2EB] disabled:opacity-30"
                        >
                          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === clips.length - 1}
                          onClick={() => handleMoveClip(clip.id, 1)}
                          aria-label="Move clip later"
                          className="rounded p-1 text-stone-400 hover:bg-white/10 hover:text-[#F5F2EB] disabled:opacity-30"
                        >
                          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleRemoveClip(clip.id)}
                        aria-label="Remove clip"
                        className="rounded p-1 text-stone-400 hover:bg-red-500/15 hover:text-red-300"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Selected Clip Trim Controls */}
            {selectedClip && (
              <div className="mt-5 rounded-xl border border-white/10 bg-[#121215] p-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2 text-sm font-medium text-[#F5F2EB]">
                    <Scissors className="h-4 w-4 text-[#E5AE58]" aria-hidden="true" />
                    <span className="truncate max-w-[260px]">Trim: {selectedClip.name}</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 text-xs">
                    {[3, 5, 8].map((sec) => (
                      <button
                        key={sec}
                        type="button"
                        onClick={() =>
                          updateClipTrim(selectedClip.id, {
                            trimEnd: Math.min(selectedClip.durationSec, selectedClip.trimStart + sec),
                          })
                        }
                        className="rounded-md border border-white/10 px-2.5 py-1 text-stone-300 hover:bg-white/10 hover:text-[#F5F2EB]"
                      >
                        Keep {sec}s
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={() =>
                        updateClipTrim(selectedClip.id, {
                          trimStart: 0,
                          trimEnd: selectedClip.durationSec,
                        })
                      }
                      className="rounded-md border border-white/10 px-2.5 py-1 text-stone-300 hover:bg-white/10 hover:text-[#F5F2EB]"
                    >
                      Full ({selectedClip.durationSec.toFixed(1)}s)
                    </button>
                  </div>
                </div>

                <div className="mt-4 grid grid-cols-1 gap-5 sm:grid-cols-2">
                  <div>
                    <div className="flex justify-between text-xs">
                      <span className="text-stone-400">Start (In)</span>
                      <span className="font-mono tabular-nums text-[#E5AE58]">
                        {selectedClip.trimStart.toFixed(1)}s
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={Math.max(0.5, selectedClip.durationSec - 0.5)}
                      step={0.1}
                      value={selectedClip.trimStart}
                      onChange={(e) =>
                        updateClipTrim(selectedClip.id, { trimStart: parseFloat(e.target.value) })
                      }
                      className="cinema-slider mt-2 w-full"
                    />
                  </div>
                  <div>
                    <div className="flex justify-between text-xs">
                      <span className="text-stone-400">End (Out)</span>
                      <span className="font-mono tabular-nums text-[#E5AE58]">
                        {selectedClip.trimEnd.toFixed(1)}s
                      </span>
                    </div>
                    <input
                      type="range"
                      min={Math.min(selectedClip.durationSec, selectedClip.trimStart + 0.5)}
                      max={selectedClip.durationSec}
                      step={0.1}
                      value={selectedClip.trimEnd}
                      onChange={(e) =>
                        updateClipTrim(selectedClip.id, { trimEnd: parseFloat(e.target.value) })
                      }
                      className="cinema-slider mt-2 w-full"
                    />
                  </div>
                </div>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}

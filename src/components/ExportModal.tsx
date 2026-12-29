import { useEffect, useMemo, useRef, useState } from 'react';
import { Download, Film, X } from 'lucide-react';
import { SaharaChapter } from '../data/saharaChapters';
import { DesertAudioEngine, NARRATION_BASE_RATE } from '../utils/audioEngine';
import {
  buildSrtContent,
  createDustMotes,
  formatTimecode,
  getTimeline,
  renderDocumentaryFrame,
  triggerTextDownload,
  VideoAspect,
} from '../utils/videoRenderer';

interface ExportModalProps {
  open: boolean;
  ep1071Scenes: SaharaChapter[];
  lostRiversScenes: SaharaChapter[];
  desertGlassScenes: SaharaChapter[];
  singingDunesScenes: SaharaChapter[];
  tassiliScenes: SaharaChapter[];
  eyePart2Scenes: SaharaChapter[];
  eyeScenes: SaharaChapter[];
  allEpisodes: SaharaChapter[];
  activeChapterId: string;
  defaultScope:
    | 'ep1071'
    | 'lostRivers'
    | 'desertGlass'
    | 'singingDunes'
    | 'tassili'
    | 'eyePart2'
    | 'eye90'
    | 'chapter'
    | 'full';
  images: Record<string, HTMLImageElement | null>;
  initialAspect: VideoAspect;
  initialCaptions: boolean;
  initialLetterbox: boolean;
  onClose: () => void;
}

type ExportScope =
  | 'ep1071'
  | 'lostRivers'
  | 'desertGlass'
  | 'singingDunes'
  | 'tassili'
  | 'eyePart2'
  | 'eye90'
  | 'chapter'
  | 'full';
type ExportQuality = 'hd' | 'standard';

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

export function ExportModal({
  open,
  ep1071Scenes,
  lostRiversScenes,
  desertGlassScenes,
  singingDunesScenes,
  tassiliScenes,
  eyePart2Scenes,
  eyeScenes,
  allEpisodes,
  activeChapterId,
  defaultScope,
  images,
  initialAspect,
  initialCaptions,
  initialLetterbox,
  onClose,
}: ExportModalProps) {
  const [scope, setScope] = useState<ExportScope>(defaultScope);
  const [aspect, setAspect] = useState<VideoAspect>('9:16');
  const [quality, setQuality] = useState<ExportQuality>('hd');
  const [burnCaptions, setBurnCaptions] = useState<boolean>(false);
  const [showTitles, setShowTitles] = useState<boolean>(false);
  const [letterbox, setLetterbox] = useState<boolean>(false);
  const [includeScore, setIncludeScore] = useState<boolean>(true);
  const [includeVoice, setIncludeVoice] = useState<boolean>(defaultScope !== 'ep1071');
  const [autoDownload, setAutoDownload] = useState<boolean>(true);
  const [isPreparingVoice, setIsPreparingVoice] = useState(false);
  const [voicePrepStatus, setVoicePrepStatus] = useState('');
  const [isExporting, setIsExporting] = useState(false);
  const [progress, setProgress] = useState(0);
  const [remainingSec, setRemainingSec] = useState(0);
  const [downloadUrl, setDownloadUrl] = useState<string | null>(null);
  const [downloadExt, setDownloadExt] = useState<'mp4' | 'webm'>('webm');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const rafRef = useRef<number | null>(null);
  const audioRef = useRef<DesertAudioEngine | null>(null);
  const cancelledRef = useRef(false);
  const dustMotes = useMemo(() => createDustMotes(48), []);
  const detectedFormat = useMemo(() => pickSupportedFormat(), []);

  const activeEpisode = useMemo(
    () => allEpisodes.find((c) => c.id === activeChapterId) ?? allEpisodes[0],
    [allEpisodes, activeChapterId]
  );

  const targetChapters = useMemo(() => {
    if (scope === 'ep1071') return ep1071Scenes;
    if (scope === 'lostRivers') return lostRiversScenes;
    if (scope === 'desertGlass') return desertGlassScenes;
    if (scope === 'singingDunes') return singingDunesScenes;
    if (scope === 'tassili') return tassiliScenes;
    if (scope === 'eyePart2') return eyePart2Scenes;
    if (scope === 'eye90') return eyeScenes;
    if (scope === 'chapter') {
      if (activeEpisode.id === 'green-sahara') return lostRiversScenes;
      if (activeEpisode.id === 'desert-glass') return desertGlassScenes;
      if (activeEpisode.id === 'singing-dunes') return singingDunesScenes;
      if (activeEpisode.id === 'tassili-rock-art') return tassiliScenes;
      return activeEpisode.id === 'eye-of-sahara' ? eyeScenes : [activeEpisode];
    }
    return allEpisodes;
  }, [
    scope,
    ep1071Scenes,
    lostRiversScenes,
    desertGlassScenes,
    singingDunesScenes,
    tassiliScenes,
    eyePart2Scenes,
    eyeScenes,
    allEpisodes,
    activeEpisode,
  ]);

  const { totalSec: exportDurationSec } = useMemo(
    () => getTimeline(targetChapters),
    [targetChapters]
  );

  const { totalSec: ep1071DurationSec } = useMemo(
    () => getTimeline(ep1071Scenes),
    [ep1071Scenes]
  );
  const { totalSec: lostRiversDurationSec } = useMemo(
    () => getTimeline(lostRiversScenes),
    [lostRiversScenes]
  );
  const { totalSec: desertGlassDurationSec } = useMemo(
    () => getTimeline(desertGlassScenes),
    [desertGlassScenes]
  );
  const { totalSec: singingDunesDurationSec } = useMemo(
    () => getTimeline(singingDunesScenes),
    [singingDunesScenes]
  );
  const { totalSec: tassiliDurationSec } = useMemo(
    () => getTimeline(tassiliScenes),
    [tassiliScenes]
  );
  const { totalSec: eyePart2DurationSec } = useMemo(
    () => getTimeline(eyePart2Scenes),
    [eyePart2Scenes]
  );
  const { totalSec: eyeDurationSec } = useMemo(() => getTimeline(eyeScenes), [eyeScenes]);
  const { totalSec: fullDurationSec } = useMemo(() => getTimeline(allEpisodes), [allEpisodes]);

  const dims = useMemo(() => {
    if (aspect === '9:16') {
      return quality === 'hd' ? { w: 1080, h: 1920 } : { w: 720, h: 1280 };
    }
    return quality === 'hd' ? { w: 1920, h: 1080 } : { w: 1280, h: 720 };
  }, [aspect, quality]);

  const loadedImageCount = useMemo(
    () => targetChapters.filter((ch) => Boolean(images[ch.id])).length,
    [targetChapters, images]
  );
  const allImagesReady = loadedImageCount === targetChapters.length;

  useEffect(() => {
    if (open) {
      setScope(defaultScope);
      setAspect('9:16');
      setBurnCaptions(false);
      setShowTitles(false);
      setLetterbox(false);
      setIncludeScore(true);
      setIncludeVoice(defaultScope !== 'ep1071');
      setErrorMsg(null);
      setProgress(0);
      setRemainingSec(0);
      setIsPreparingVoice(false);
      setVoicePrepStatus('');
      setDownloadUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return null;
      });
    }
  }, [open, defaultScope, initialAspect, initialCaptions, initialLetterbox]);

  useEffect(() => {
    if (!open || isExporting || isPreparingVoice) return;
    const canvas = previewCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    canvas.width = dims.w;
    canvas.height = dims.h;

    const isCleanCut =
      scope === 'lostRivers' ||
      scope === 'desertGlass' ||
      scope === 'singingDunes' ||
      scope === 'tassili' ||
      (scope === 'chapter' &&
        (activeEpisode.id === 'green-sahara' ||
          activeEpisode.id === 'desert-glass' ||
          activeEpisode.id === 'singing-dunes' ||
          activeEpisode.id === 'tassili-rock-art'));

    renderDocumentaryFrame(ctx, dims.w, dims.h, {
      chapters: targetChapters,
      images,
      currentTimeSec: scope === 'ep1071' ? 14.5 : 4.5,
      aspect,
      showCaptions: burnCaptions,
      showOverlays: showTitles,
      showSiteLabels: false,
      showLetterbox: aspect === '16:9' && letterbox,
      cutStyle: scope === 'ep1071' ? 'impact' : isCleanCut ? 'clean' : 'dissolve',
      reducedMotion: false,
      dustMotes,
      isExport: true,
    });
  }, [
    open,
    isExporting,
    isPreparingVoice,
    dims.w,
    dims.h,
    aspect,
    scope,
    activeEpisode.id,
    burnCaptions,
    showTitles,
    letterbox,
    targetChapters,
    images,
    dustMotes,
  ]);

  const stopExport = () => {
    cancelledRef.current = true;
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    try {
      if (recorderRef.current && recorderRef.current.state !== 'inactive') {
        recorderRef.current.stop();
      }
    } catch {
      // Ignore stop errors
    }
    audioRef.current?.setActive(false);
    audioRef.current?.dispose();
    audioRef.current = null;
    setIsPreparingVoice(false);
    setIsExporting(false);
  };

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isExporting && !isPreparingVoice) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, isExporting, isPreparingVoice, onClose]);

  useEffect(() => {
    return () => {
      stopExport();
      if (downloadUrl) URL.revokeObjectURL(downloadUrl);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const fileSlug = useMemo(() => {
    const ext = isExporting || downloadUrl ? downloadExt : detectedFormat?.extension ?? 'webm';
    const ratioTag = aspect === '9:16' ? 'reel-9x16' : 'cinema-16x9';
    if (scope === 'ep1071') {
      return `episode-1071-awakening-clean-${ratioTag}.${ext}`;
    }
    if (scope === 'lostRivers' || (scope === 'chapter' && activeEpisode.id === 'green-sahara')) {
      return `beneath-the-dunes-lost-rivers-clean-${ratioTag}.${ext}`;
    }
    if (scope === 'desertGlass' || (scope === 'chapter' && activeEpisode.id === 'desert-glass')) {
      return `glass-forged-by-skyfire-clean-${ratioTag}.${ext}`;
    }
    if (scope === 'singingDunes' || (scope === 'chapter' && activeEpisode.id === 'singing-dunes')) {
      return `the-singing-sand-dunes-clean-${ratioTag}.${ext}`;
    }
    if (scope === 'tassili' || (scope === 'chapter' && activeEpisode.id === 'tassili-rock-art')) {
      return `stone-cathedrals-of-tassili-clean-${ratioTag}.${ext}`;
    }
    if (scope === 'eyePart2') {
      return `eye-of-the-sahara-part2-clean-${ratioTag}.${ext}`;
    }
    if (scope === 'eye90' || (scope === 'chapter' && activeEpisode.id === 'eye-of-sahara')) {
      return `eye-of-the-sahara-part1-clean-${ratioTag}.${ext}`;
    }
    if (scope === 'full') {
      return `unseen-earth-all-12-parts-${ratioTag}.${ext}`;
    }
    return `part-${String(activeEpisode.index).padStart(2, '0')}-${activeEpisode.id}-${ratioTag}.${ext}`;
  }, [aspect, scope, activeEpisode, downloadExt, detectedFormat, isExporting, downloadUrl]);

  const triggerDownloadFile = (url: string, filename: string) => {
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleStartExport = async () => {
    const canvas = previewCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const selectedFormat = pickSupportedFormat();
    if (!selectedFormat || typeof canvas.captureStream !== 'function') {
      setErrorMsg(
        'Your browser does not support in-browser video recording. Please try Chrome, Edge, or Safari.'
      );
      return;
    }

    setErrorMsg(null);
    setProgress(0);
    setDownloadExt(selectedFormat.extension);
    setDownloadUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return null;
    });
    cancelledRef.current = false;

    const isEpicCut = scope === 'ep1071';
    const isCleanCut =
      scope === 'lostRivers' ||
      scope === 'desertGlass' ||
      scope === 'singingDunes' ||
      scope === 'tassili' ||
      (scope === 'chapter' &&
        (activeEpisode.id === 'green-sahara' ||
          activeEpisode.id === 'desert-glass' ||
          activeEpisode.id === 'singing-dunes' ||
          activeEpisode.id === 'tassili-rock-art'));
    const effectiveVoice = includeVoice && !isEpicCut;
    const needsAudio = includeScore || effectiveVoice;
    let audioEngine: DesertAudioEngine | null = null;
    if (needsAudio) {
      audioEngine = new DesertAudioEngine();
      audioEngine.unlock();
      audioEngine.setScoreMode(isEpicCut ? 'epic' : 'ambient');
      audioEngine.setAmbienceMuted(!includeScore);
      audioEngine.setAmbienceVolume(isEpicCut ? 0.72 : 0.6);
      audioEngine.setVoiceEnabled(effectiveVoice);
      audioRef.current = audioEngine;
    }

    let masterStoryBuffer: AudioBuffer | null = null;
    let exportChapters = targetChapters;
    const voiceBuffers = new Map<string, AudioBuffer>();
    if (audioEngine && effectiveVoice) {
      setIsPreparingVoice(true);

      // Try single-take continuous studio voiceover first for multi-scene films so the voice NEVER shifts
      const useSingleTake = targetChapters.length > 1 && targetChapters.length <= 12;
      if (useSingleTake) {
        setVoicePrepStatus('Preparing one continuous studio voiceover take…');
        const storyResult = await audioEngine.getStoryNarrationResult(
          targetChapters.map((ch) => ch.narration),
          'Charon'
        );
        if (cancelledRef.current) return;
        if (storyResult.buffer) {
          masterStoryBuffer = storyResult.buffer;
          if (storyResult.sceneDurationsSec.length === targetChapters.length) {
            exportChapters = targetChapters.map((ch, idx) => ({
              ...ch,
              durationSec: Math.max(
                4,
                Number((storyResult.sceneDurationsSec[idx] / NARRATION_BASE_RATE).toFixed(2))
              ),
            }));
          }
        }
      }

      if (!masterStoryBuffer) {
        let rateLimitedCount = 0;
        let rateLimitMsg = '';
        for (let i = 0; i < targetChapters.length; i++) {
          if (cancelledRef.current) return;
          const ch = targetChapters[i];
          setVoicePrepStatus(
            `Preparing studio voiceover (${i + 1}/${targetChapters.length})…`
          );
          const result = await audioEngine.getNarrationResult(ch.narration, 'Charon');
          if (result.buffer) {
            voiceBuffers.set(ch.id, result.buffer);
          } else if (result.rateLimited) {
            rateLimitedCount = targetChapters.length - voiceBuffers.size;
            rateLimitMsg =
              result.error ||
              'Studio voice quota reached. Retry later or select a billing-enabled API key in Settings > Secrets for higher limits.';
            break;
          }
        }
        if (rateLimitedCount > 0) {
          const cachedNote =
            voiceBuffers.size > 0
              ? ` ${voiceBuffers.size} cached scene(s) kept their voiceover; the remaining ${rateLimitedCount} scene(s) will export with the ambient soundtrack.`
              : ' Exporting clean video with ambient desert soundtrack for now.';
          setErrorMsg(`${rateLimitMsg}${cachedNote}`);
        }
      }
      setIsPreparingVoice(false);
      if (cancelledRef.current) return;
    }

    // For per-scene fallback exports, dynamically size each scene to fit its full spoken narration
    if (!masterStoryBuffer && effectiveVoice && voiceBuffers.size > 0) {
      exportChapters = targetChapters.map((ch) => {
        const buf = voiceBuffers.get(ch.id);
        if (!buf) return ch;
        const spokenSec = buf.duration / NARRATION_BASE_RATE;
        const fitSec = Math.max(ch.durationSec, Math.ceil(spokenSec + (isCleanCut ? 1.15 : 0.6)));
        return fitSec === ch.durationSec ? ch : { ...ch, durationSec: fitSec };
      });
    }

    const { segments: exportSegments, totalSec: fittedTotalSec } = getTimeline(exportChapters);
    setRemainingSec(fittedTotalSec);
    setIsExporting(true);

    canvas.width = dims.w;
    canvas.height = dims.h;

    const stream = canvas.captureStream(30);

    if (audioEngine) {
      audioEngine.setChapterTone(targetChapters[0].toneHz);
      audioEngine.setActive(true);
      const audioStream = audioEngine.getRecordableStream();
      if (audioStream) {
        audioStream.getAudioTracks().forEach((track) => stream.addTrack(track));
      }
    }

    const chunks: BlobPart[] = [];
    const bitRate = quality === 'hd' ? 6_500_000 : 4_200_000;
    const recorder = new MediaRecorder(stream, {
      mimeType: selectedFormat.mimeType,
      videoBitsPerSecond: bitRate,
    });
    recorderRef.current = recorder;

    recorder.ondataavailable = (event) => {
      if (event.data && event.data.size > 0) {
        chunks.push(event.data);
      }
    };

    const outputFilename = fileSlug.replace(/\.(mp4|webm)$/, `.${selectedFormat.extension}`);

    recorder.onstop = () => {
      audioEngine?.setActive(false);
      audioEngine?.dispose();
      audioRef.current = null;
      if (cancelledRef.current) {
        setIsExporting(false);
        return;
      }
      const blob = new Blob(chunks, { type: selectedFormat.mimeType });
      const url = URL.createObjectURL(blob);
      setDownloadUrl(url);
      setProgress(100);
      setRemainingSec(0);
      setIsExporting(false);
      if (autoDownload) {
        triggerDownloadFile(url, outputFilename);
      }
    };

    recorder.onerror = () => {
      setErrorMsg('Video recording encountered an error. Please try Standard quality.');
      stopExport();
    };

    const startWallMs = performance.now();
    let lastChapterId = '';

    let masterVoiceStarted = false;
    recorder.start(250);

    const tick = (nowMs: number) => {
      if (cancelledRef.current) return;
      const elapsedSec = (nowMs - startWallMs) / 1000;

      if (audioEngine && effectiveVoice && masterStoryBuffer && !masterVoiceStarted) {
        masterVoiceStarted = true;
        audioEngine.playNarrationBuffer(masterStoryBuffer, 1, 0);
      }

      if (elapsedSec >= fittedTotalSec) {
        renderDocumentaryFrame(ctx, dims.w, dims.h, {
          chapters: exportChapters,
          images,
          currentTimeSec: fittedTotalSec,
          aspect,
          showCaptions: burnCaptions,
          showOverlays: showTitles,
          showSiteLabels: false,
          showLetterbox: aspect === '16:9' && letterbox,
          cutStyle: isEpicCut ? 'impact' : isCleanCut ? 'clean' : 'dissolve',
          reducedMotion: false,
          dustMotes,
          isExport: true,
        });
        setProgress(100);
        setRemainingSec(0);
        if (recorder.state !== 'inactive') {
          recorder.stop();
        }
        return;
      }

      const activeSeg =
        exportSegments.find((s) => elapsedSec >= s.startSec && elapsedSec < s.endSec) ??
        exportSegments[0];
      if (audioEngine && activeSeg.chapter.id !== lastChapterId) {
        const isFirst = lastChapterId === '';
        lastChapterId = activeSeg.chapter.id;
        audioEngine.setChapterTone(activeSeg.chapter.toneHz);
        const fx = activeSeg.chapter.motionFx;
        audioEngine.setWindIntensity(
          fx === 'dune-avalanche'
            ? 1.45
            : fx === 'boot-slide'
              ? 1.4
              : fx === 'wind-sand'
                ? 1.25
                : fx === 'grain-shimmer'
                  ? 0.65
                  : 1.0
        );
        if (isFirst && includeScore && (scope === 'singingDunes' || scope === 'tassili')) {
          audioEngine.playOpeningBoom(activeSeg.chapter.toneHz);
        }
        if (!isFirst && includeScore && !isCleanCut) {
          audioEngine.playTransitionSwell(activeSeg.chapter.toneHz);
        }
        if (!masterStoryBuffer) {
          const buf = voiceBuffers.get(activeSeg.chapter.id);
          if (buf && effectiveVoice) {
            audioEngine.playNarrationBuffer(buf, 1);
          }
        }
      }

      renderDocumentaryFrame(ctx, dims.w, dims.h, {
        chapters: exportChapters,
        images,
        currentTimeSec: elapsedSec,
        aspect,
        showCaptions: burnCaptions,
        showOverlays: showTitles,
        showSiteLabels: false,
        showLetterbox: aspect === '16:9' && letterbox,
        cutStyle: isEpicCut ? 'impact' : isCleanCut ? 'clean' : 'dissolve',
        reducedMotion: false,
        dustMotes,
        isExport: true,
      });

      setProgress(Math.min(99, (elapsedSec / fittedTotalSec) * 100));
      setRemainingSec(Math.max(1, Math.ceil(fittedTotalSec - elapsedSec)));
      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);
  };

  if (!open) return null;

  const formatLabel = (detectedFormat?.extension ?? 'webm').toUpperCase();
  const isBusy = isExporting || isPreparingVoice;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="export-modal-title"
    >
      <div className="relative w-full max-w-2xl rounded-2xl border border-white/15 bg-[#121215] p-6 sm:p-7 max-h-[92vh] overflow-y-auto">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="font-mono text-xs text-[#E5AE58]">
              {scope === 'ep1071'
                ? 'Zero Marks · No Voiceover · Epic Drum Soundtrack'
                : scope === 'lostRivers' ||
                    scope === 'desertGlass' ||
                    scope === 'singingDunes' ||
                    scope === 'tassili' ||
                    (scope === 'chapter' &&
                      (activeEpisode.id === 'green-sahara' ||
                        activeEpisode.id === 'desert-glass' ||
                        activeEpisode.id === 'singing-dunes' ||
                        activeEpisode.id === 'tassili-rock-art'))
                  ? 'Zero Text · Smooth Cross-Dissolves · Full Story Voiceover'
                  : 'Zero Marks · Zero Subtitles · Full Voiceover'}
            </p>
            <h2
              id="export-modal-title"
              className="mt-1 font-serif text-2xl sm:text-3xl font-semibold text-[#F5F2EB]"
            >
              Download Clean Video ({formatLabel})
            </h2>
          </div>
          <button
            type="button"
            onClick={() => {
              if (isBusy) stopExport();
              onClose();
            }}
            aria-label="Close export modal"
            className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-stone-400 transition-colors hover:bg-white/10 hover:text-[#F5F2EB] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5AE58]"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        {/* Live canvas preview */}
        <div className="mt-5 flex justify-center rounded-xl border border-white/10 bg-[#09090B] p-3">
          <canvas
            ref={previewCanvasRef}
            className={`rounded-lg block ${
              aspect === '16:9'
                ? 'w-full aspect-video max-h-[250px] object-contain'
                : 'h-[290px] aspect-[9/16]'
            }`}
          />
        </div>

        {!isBusy && !downloadUrl && (
          <div className="mt-5 space-y-4">
            <div>
              <span className="block text-xs font-medium text-stone-300">Video cut</span>
              <div className="mt-2 grid grid-cols-2 gap-1.5 rounded-lg bg-[#09090B] p-1 border border-white/10 sm:grid-cols-3">
                <button
                  type="button"
                  onClick={() => {
                    setScope('ep1071');
                    setIncludeVoice(false);
                    setIncludeScore(true);
                  }}
                  className={`py-2.5 px-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap truncate ${
                    scope === 'ep1071'
                      ? 'bg-[#26262C] text-[#F5F2EB]'
                      : 'text-stone-400 hover:text-[#F5F2EB]'
                  }`}
                >
                  1071 ({formatTimecode(ep1071DurationSec)})
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setScope('lostRivers');
                    setIncludeVoice(true);
                  }}
                  className={`py-2.5 px-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap truncate ${
                    scope === 'lostRivers'
                      ? 'bg-[#26262C] text-[#F5F2EB]'
                      : 'text-stone-400 hover:text-[#F5F2EB]'
                  }`}
                >
                  Lost Rivers ({formatTimecode(lostRiversDurationSec)})
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setScope('desertGlass');
                    setIncludeVoice(true);
                  }}
                  className={`py-2.5 px-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap truncate ${
                    scope === 'desertGlass'
                      ? 'bg-[#26262C] text-[#F5F2EB]'
                      : 'text-stone-400 hover:text-[#F5F2EB]'
                  }`}
                >
                  Desert Glass ({formatTimecode(desertGlassDurationSec)})
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setScope('singingDunes');
                    setIncludeVoice(true);
                  }}
                  className={`py-2.5 px-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap truncate ${
                    scope === 'singingDunes'
                      ? 'bg-[#26262C] text-[#F5F2EB]'
                      : 'text-stone-400 hover:text-[#F5F2EB]'
                  }`}
                >
                  Singing Dunes ({formatTimecode(singingDunesDurationSec)})
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setScope('tassili');
                    setIncludeVoice(true);
                  }}
                  className={`py-2.5 px-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap truncate ${
                    scope === 'tassili'
                      ? 'bg-[#26262C] text-[#F5F2EB]'
                      : 'text-stone-400 hover:text-[#F5F2EB]'
                  }`}
                >
                  Tassili ({formatTimecode(tassiliDurationSec)})
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setScope('eyePart2');
                    setIncludeVoice(true);
                  }}
                  className={`py-2.5 px-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap truncate ${
                    scope === 'eyePart2'
                      ? 'bg-[#26262C] text-[#F5F2EB]'
                      : 'text-stone-400 hover:text-[#F5F2EB]'
                  }`}
                >
                  Eye P2 ({formatTimecode(eyePart2DurationSec)})
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setScope('eye90');
                    setIncludeVoice(true);
                  }}
                  className={`py-2.5 px-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap truncate ${
                    scope === 'eye90'
                      ? 'bg-[#26262C] text-[#F5F2EB]'
                      : 'text-stone-400 hover:text-[#F5F2EB]'
                  }`}
                >
                  Eye P1 ({formatTimecode(eyeDurationSec)})
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setScope('chapter');
                    setIncludeVoice(true);
                  }}
                  className={`py-2.5 px-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap truncate ${
                    scope === 'chapter'
                      ? 'bg-[#26262C] text-[#F5F2EB]'
                      : 'text-stone-400 hover:text-[#F5F2EB]'
                  }`}
                >
                  Part {String(activeEpisode.index).padStart(2, '0')} (
                  {activeEpisode.id === 'eye-of-sahara'
                    ? formatTimecode(eyeDurationSec)
                    : activeEpisode.id === 'green-sahara'
                      ? formatTimecode(lostRiversDurationSec)
                      : activeEpisode.id === 'desert-glass'
                        ? formatTimecode(desertGlassDurationSec)
                        : activeEpisode.id === 'singing-dunes'
                          ? formatTimecode(singingDunesDurationSec)
                          : activeEpisode.id === 'tassili-rock-art'
                            ? formatTimecode(tassiliDurationSec)
                            : `${activeEpisode.durationSec}s`}
                  )
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setScope('full');
                    setIncludeVoice(true);
                  }}
                  className={`py-2.5 px-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap truncate ${
                    scope === 'full'
                      ? 'bg-[#26262C] text-[#F5F2EB]'
                      : 'text-stone-400 hover:text-[#F5F2EB]'
                  }`}
                >
                  All 12 ({formatTimecode(fullDurationSec)})
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <span className="block text-xs font-medium text-stone-300">Format</span>
                <div className="mt-2 grid grid-cols-2 gap-1 rounded-lg bg-[#09090B] p-1 border border-white/10">
                  <button
                    type="button"
                    onClick={() => setAspect('9:16')}
                    className={`py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                      aspect === '9:16'
                        ? 'bg-[#26262C] text-[#F5F2EB]'
                        : 'text-stone-400 hover:text-[#F5F2EB]'
                    }`}
                  >
                    9:16 Reel
                  </button>
                  <button
                    type="button"
                    onClick={() => setAspect('16:9')}
                    className={`py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                      aspect === '16:9'
                        ? 'bg-[#26262C] text-[#F5F2EB]'
                        : 'text-stone-400 hover:text-[#F5F2EB]'
                    }`}
                  >
                    16:9 Landscape
                  </button>
                </div>
              </div>

              <div>
                <span className="block text-xs font-medium text-stone-300">Quality</span>
                <div className="mt-2 grid grid-cols-2 gap-1 rounded-lg bg-[#09090B] p-1 border border-white/10">
                  <button
                    type="button"
                    onClick={() => setQuality('hd')}
                    className={`py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                      quality === 'hd'
                        ? 'bg-[#26262C] text-[#F5F2EB]'
                        : 'text-stone-400 hover:text-[#F5F2EB]'
                    }`}
                  >
                    Full HD 1080p
                  </button>
                  <button
                    type="button"
                    onClick={() => setQuality('standard')}
                    className={`py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                      quality === 'standard'
                        ? 'bg-[#26262C] text-[#F5F2EB]'
                        : 'text-stone-400 hover:text-[#F5F2EB]'
                    }`}
                  >
                    Standard 720p
                  </button>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-x-6 gap-y-2 pt-1 text-xs text-stone-300">
              {scope !== 'ep1071' && (
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={includeVoice}
                    onChange={(e) => setIncludeVoice(e.target.checked)}
                    className="h-4 w-4 accent-[#E5AE58]"
                  />
                  Include full voiceover
                </label>
              )}
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeScore}
                  onChange={(e) => setIncludeScore(e.target.checked)}
                  className="h-4 w-4 accent-[#E5AE58]"
                />
                {scope === 'ep1071' ? 'Include epic drum soundtrack' : 'Include ambient soundtrack'}
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={autoDownload}
                  onChange={(e) => setAutoDownload(e.target.checked)}
                  className="h-4 w-4 accent-[#E5AE58]"
                />
                Auto-save when finished
              </label>
              {scope !== 'ep1071' && (
                <>
                  <label className="inline-flex items-center gap-2 cursor-pointer text-stone-400">
                    <input
                      type="checkbox"
                      checked={showTitles}
                      onChange={(e) => setShowTitles(e.target.checked)}
                      className="h-4 w-4 accent-[#E5AE58]"
                    />
                    Add title overlay
                  </label>
                  <label className="inline-flex items-center gap-2 cursor-pointer text-stone-400">
                    <input
                      type="checkbox"
                      checked={burnCaptions}
                      onChange={(e) => setBurnCaptions(e.target.checked)}
                      className="h-4 w-4 accent-[#E5AE58]"
                    />
                    Add subtitles
                  </label>
                </>
              )}
              {aspect === '16:9' && (
                <label className="inline-flex items-center gap-2 cursor-pointer text-stone-400">
                  <input
                    type="checkbox"
                    checked={letterbox}
                    onChange={(e) => setLetterbox(e.target.checked)}
                    className="h-4 w-4 accent-[#E5AE58]"
                  />
                  Matte bars
                </label>
              )}
            </div>

            <p className="text-xs leading-relaxed text-stone-500">
              {scope === 'ep1071'
                ? `Pure watermark-free anime tribute reel (${dims.w}×${dims.h} ${formatLabel}) with all ${targetChapters.length} scenes, flash impact cuts, and epic drum & bass soundtrack mixed straight in. No voiceover, no text, no logos.`
                : scope === 'lostRivers' ||
                    scope === 'desertGlass' ||
                    scope === 'singingDunes' ||
                    scope === 'tassili' ||
                    (scope === 'chapter' &&
                      (activeEpisode.id === 'green-sahara' ||
                        activeEpisode.id === 'desert-glass' ||
                        activeEpisode.id === 'singing-dunes' ||
                        activeEpisode.id === 'tassili-rock-art'))
                  ? `Pure clean documentary (${dims.w}×${dims.h} ${formatLabel}) with ${targetChapters.length} scenes, smooth cross-dissolves, natural unretouched photography, full story voiceover, and ambient desert soundtrack. Zero site labels, zero captions, zero watermarks.`
                  : `Pure watermark-free video (${dims.w}×${dims.h} ${formatLabel}) with all ${targetChapters.length} scenes, full voiceover, and desert soundtrack mixed straight in. No logos, no subtitles, no end-card marks.`}
            </p>
          </div>
        )}

        {isPreparingVoice && (
          <div className="mt-5 rounded-xl border border-white/10 bg-[#09090B] p-4">
            <div className="text-xs font-medium text-[#E5AE58]">{voicePrepStatus}</div>
            <p className="mt-1 text-xs text-stone-400">
              Generating clear studio voice audio for each scene so it plays seamlessly inside your exported video.
            </p>
          </div>
        )}

        {isExporting && (
          <div className="mt-5">
            <div className="flex items-center justify-between text-xs">
              <span className="text-stone-300">
                {scope === 'ep1071'
                  ? `Recording clean 1071 reel with epic drums · ~${formatTimecode(remainingSec)} left`
                  : `Recording clean video with full voice · ~${formatTimecode(remainingSec)} left`}
              </span>
              <span className="font-mono tabular-nums text-[#E5AE58]">
                {Math.round(progress)}%
              </span>
            </div>
            <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-white/10">
              <div
                className="h-full rounded-full bg-[#E5AE58] transition-all duration-150"
                style={{ width: `${progress}%` }}
              />
            </div>
            <p className="mt-2 text-xs text-stone-500">
              Keep this tab open until recording completes. Your {formatLabel} file will save automatically once finished.
            </p>
          </div>
        )}

        {downloadUrl && !isBusy && (
          <div className="mt-5 rounded-xl border border-[#E5AE58]/35 bg-[#E5AE58]/10 p-4 flex flex-wrap items-center justify-between gap-4">
            <div className="min-w-0">
              <div className="text-sm font-medium text-[#F5F2EB]">
                Your clean video is ready
              </div>
              <div className="mt-0.5 font-mono text-xs text-stone-300 truncate">{fileSlug}</div>
            </div>
            <a
              href={downloadUrl}
              download={fileSlug}
              className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#E5AE58] px-4 text-xs font-semibold text-[#09090B] transition-colors hover:bg-[#F0BE70] whitespace-nowrap shrink-0"
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              Save {downloadExt.toUpperCase()}
            </a>
          </div>
        )}

        {!allImagesReady && !isBusy && (
          <p className="mt-3 text-xs text-amber-300">
            Loading scenes ({loadedImageCount}/{targetChapters.length})…
          </p>
        )}

        {errorMsg && (
          <p className="mt-4 text-xs leading-relaxed text-amber-300">{errorMsg}</p>
        )}

        <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-5">
          {scope !== 'ep1071' ? (
            <button
              type="button"
              onClick={() => {
                const srt = buildSrtContent(targetChapters);
                triggerTextDownload(
                  scope === 'lostRivers'
                    ? 'beneath-the-dunes-lost-rivers.srt'
                    : scope === 'desertGlass'
                      ? 'glass-forged-by-skyfire.srt'
                      : scope === 'singingDunes'
                        ? 'the-singing-sand-dunes.srt'
                        : scope === 'tassili'
                          ? 'stone-cathedrals-of-tassili.srt'
                          : scope === 'eyePart2'
                            ? 'eye-of-the-sahara-part2.srt'
                            : scope === 'eye90'
                              ? 'eye-of-the-sahara-part1.srt'
                              : 'unseen-earth.srt',
                  srt,
                  'text/plain;charset=utf-8'
                );
              }}
              className="text-xs font-medium text-stone-400 hover:text-[#F5F2EB] underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5AE58] rounded"
            >
              Optional: SRT file
            </button>
          ) : (
            <span className="text-xs text-stone-500">Clean edit · No subtitles</span>
          )}

          <div className="flex items-center gap-2">
            {isBusy ? (
              <button
                type="button"
                onClick={stopExport}
                className="inline-flex h-10 items-center rounded-lg border border-white/20 px-4 text-xs font-medium text-[#F5F2EB] hover:bg-white/10 whitespace-nowrap"
              >
                Cancel
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={onClose}
                  className="inline-flex h-10 items-center rounded-lg px-4 text-xs font-medium text-stone-400 hover:text-[#F5F2EB] whitespace-nowrap"
                >
                  Close
                </button>
                <button
                  type="button"
                  disabled={!allImagesReady}
                  onClick={() => void handleStartExport()}
                  className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#E5AE58] px-5 text-xs font-semibold text-[#09090B] transition-colors hover:bg-[#F0BE70] disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap"
                >
                  <Film className="h-3.5 w-3.5" aria-hidden="true" />
                  {downloadUrl
                    ? 'Export Again'
                    : `Download Clean ${formatLabel} (${formatTimecode(exportDurationSec)})`}
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

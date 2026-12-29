import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Film, Play } from 'lucide-react';
import {
  DESERT_GLASS_SCENES,
  EP1071_SCENES,
  EYE_OF_SAHARA_SCENES,
  EYE_PART2_SCENES,
  FILM_META,
  INITIAL_CHAPTERS,
  LOST_RIVERS_SCENES,
  SINGING_DUNES_SCENES,
  TASSILI_SCENES,
  SaharaChapter,
} from './data/saharaChapters';
import { DesertAudioEngine, NARRATION_BASE_RATE, NarrationEngine } from './utils/audioEngine';
import {
  formatTimecode,
  getActiveSegment,
  getTimeline,
  VideoAspect,
} from './utils/videoRenderer';
import { CinemaPlayer } from './components/CinemaPlayer';
import { CartoonShortPlayer } from './components/CartoonShortPlayer';
import { ClipEditor } from './components/ClipEditor';
import { ChapterExplorer } from './components/ChapterExplorer';
import { ScriptStudio } from './components/ScriptStudio';
import { FieldNotes } from './components/FieldNotes';
import { ExportModal } from './components/ExportModal';
import { HookPreset, ThumbnailStudio, YouTubeRef } from './components/ThumbnailStudio';

const STORAGE_KEY_EP1071 = 'unseen_earth_ep1071_v1';
const STORAGE_KEY_LOST_RIVERS = 'unseen_earth_lost_rivers_v3';
const STORAGE_KEY_DESERT_GLASS = 'unseen_earth_desert_glass_v2';
const STORAGE_KEY_SINGING_DUNES = 'unseen_earth_singing_dunes_v2';
const STORAGE_KEY_TASSILI = 'unseen_earth_tassili_v1';
const STORAGE_KEY_EYE_P2 = 'unseen_earth_eye_part2_v2';
const STORAGE_KEY_EYE = 'unseen_earth_eye_90s_v1';
const STORAGE_KEY_SERIES = 'unseen_earth_12_parts_v8';

const TASSILI_THUMBNAIL_PRESETS: HookPreset[] = [
  {
    id: 'swimmers',
    label: 'Swimmers in the Desert',
    line1: 'SWIMMERS',
    line2: 'IN THE DESERT',
    sceneIndex: 3,
  },
  {
    id: 'paintings',
    label: '15,000 Lost Paintings',
    line1: '15,000',
    line2: 'LOST PAINTINGS',
    sceneIndex: 0,
  },
  {
    id: 'stone-city',
    label: 'Hidden Stone City',
    line1: 'HIDDEN',
    line2: 'STONE CITY',
    sceneIndex: 5,
  },
];

const TASSILI_YOUTUBE_REFS: YouTubeRef[] = [
  {
    id: 'sefar-drone',
    location: 'Tassili n’Ajjer & Sefar',
    note: 'Sweeping aerial drone footage gliding over sandstone towers and rock alleys.',
    queryLabel: 'Search drone footage',
    url: 'https://www.youtube.com/results?search_query=Tassili+n%27Ajjer+Sefar+drone+footage',
  },
  {
    id: 'saharan-rock-art',
    location: 'Saharan Rock Art',
    note: 'Documentary look at ancient Tassili murals spanning over 10,000 years.',
    queryLabel: 'Search rock art docs',
    url: 'https://www.youtube.com/results?search_query=Saharan+Rock+Art+Tassili+documentary',
  },
  {
    id: 'sefar-caves',
    location: 'Sefar Cave Shelters',
    note: 'Ground-level walkthroughs showing real frescoes inside Algerian rock overhangs.',
    queryLabel: 'Search Sefar cave art',
    url: 'https://www.youtube.com/results?search_query=Sefar+cave+paintings+Algeria',
  },
  {
    id: 'round-head-swimmers',
    location: 'Round Head & Swimmers',
    note: 'Close studies of the mysterious Round Head and swimming figures on sandstone.',
    queryLabel: 'Search swimmer figures',
    url: 'https://www.youtube.com/results?search_query=Tassili+n%27Ajjer+Round+Head+swimming+figures',
  },
];

type PlayerMode =
  | 'cartoon'
  | 'clips'
  | 'ep1071'
  | 'lostRivers'
  | 'desertGlass'
  | 'singingDunes'
  | 'tassili'
  | 'eyePart2'
  | 'eye90'
  | 'series';

function applySavedOverrides(
  baseList: SaharaChapter[],
  storageKey: string,
  minDurationSec = 8
): SaharaChapter[] {
  try {
    const raw = localStorage.getItem(storageKey);
    if (!raw) return baseList;
    const saved = JSON.parse(raw) as Array<{
      id: string;
      title: string;
      narration: string;
      durationSec: number;
    }>;
    return baseList.map((base) => {
      const override = saved.find((s) => s.id === base.id);
      if (!override) return base;
      return {
        ...base,
        title: typeof override.title === 'string' && override.title.trim() ? override.title : base.title,
        narration:
          typeof override.narration === 'string'
            ? override.narration
            : base.narration,
        durationSec:
          typeof override.durationSec === 'number'
            ? Math.min(45, Math.max(minDurationSec, Math.round(override.durationSec)))
            : base.durationSec,
      };
    });
  } catch {
    return baseList;
  }
}

export default function App() {
  const [ep1071Scenes, setEp1071Scenes] = useState<SaharaChapter[]>(() =>
    applySavedOverrides(EP1071_SCENES, STORAGE_KEY_EP1071, 4)
  );
  const [lostRiversScenes, setLostRiversScenes] = useState<SaharaChapter[]>(() =>
    applySavedOverrides(LOST_RIVERS_SCENES, STORAGE_KEY_LOST_RIVERS)
  );
  const [desertGlassScenes, setDesertGlassScenes] = useState<SaharaChapter[]>(() =>
    applySavedOverrides(DESERT_GLASS_SCENES, STORAGE_KEY_DESERT_GLASS)
  );
  const [singingDunesScenes, setSingingDunesScenes] = useState<SaharaChapter[]>(() =>
    applySavedOverrides(SINGING_DUNES_SCENES, STORAGE_KEY_SINGING_DUNES)
  );
  const [tassiliScenes, setTassiliScenes] = useState<SaharaChapter[]>(() =>
    applySavedOverrides(TASSILI_SCENES, STORAGE_KEY_TASSILI)
  );
  const [eyePart2Scenes, setEyePart2Scenes] = useState<SaharaChapter[]>(() =>
    applySavedOverrides(EYE_PART2_SCENES, STORAGE_KEY_EYE_P2)
  );
  const [eyeScenes, setEyeScenes] = useState<SaharaChapter[]>(() =>
    applySavedOverrides(EYE_OF_SAHARA_SCENES, STORAGE_KEY_EYE)
  );
  const [episodes, setEpisodes] = useState<SaharaChapter[]>(() =>
    applySavedOverrides(INITIAL_CHAPTERS, STORAGE_KEY_SERIES)
  );
  const [playerMode, setPlayerMode] = useState<PlayerMode>('tassili');
  const [cartoonExportTrigger, setCartoonExportTrigger] = useState<number>(0);
  const [clipExportTrigger, setClipExportTrigger] = useState<number>(0);
  const [images, setImages] = useState<Record<string, HTMLImageElement | null>>({});
  const [currentTimeSec, setCurrentTimeSec] = useState<number>(0);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [aspect, setAspect] = useState<VideoAspect>('9:16');
  const [showCaptions, setShowCaptions] = useState<boolean>(false);
  const [showLetterbox, setShowLetterbox] = useState<boolean>(false);
  const [voiceEnabled, setVoiceEnabled] = useState<boolean>(true);
  const [ambienceMuted, setAmbienceMuted] = useState<boolean>(false);
  const [playbackSpeed, setPlaybackSpeed] = useState<number>(1);
  const [exportOpen, setExportOpen] = useState<boolean>(false);
  const [exportDefaultScope, setExportDefaultScope] = useState<
    | 'ep1071'
    | 'lostRivers'
    | 'desertGlass'
    | 'singingDunes'
    | 'tassili'
    | 'eyePart2'
    | 'eye90'
    | 'chapter'
    | 'full'
  >('tassili');
  const [exportChapterId, setExportChapterId] = useState<string>('tassili-rock-art');
  const [voiceLoading, setVoiceLoading] = useState<boolean>(false);
  const [voiceFallbackNote, setVoiceFallbackNote] = useState<string>('');
  const [storyTimingMap, setStoryTimingMap] = useState<Record<string, number[]>>({});

  const audioEngineRef = useRef<DesertAudioEngine | null>(null);
  const fallbackNarrationRef = useRef<NarrationEngine | null>(null);
  const lastFrameMsRef = useRef<number | null>(null);
  const currentChapterIdRef = useRef<string>('');
  const voiceRequestIdRef = useRef<number>(0);
  const voiceLoadingRef = useRef<boolean>(false);
  const storyVoiceStartedRef = useRef<string>('');
  const storyVoiceFailedRef = useRef<Record<string, boolean>>({});
  const screeningRef = useRef<HTMLDivElement | null>(null);

  const rawActiveDeck =
    playerMode === 'ep1071'
      ? ep1071Scenes
      : playerMode === 'lostRivers'
        ? lostRiversScenes
        : playerMode === 'desertGlass'
          ? desertGlassScenes
          : playerMode === 'singingDunes'
            ? singingDunesScenes
            : playerMode === 'tassili'
              ? tassiliScenes
              : playerMode === 'eyePart2'
                ? eyePart2Scenes
                : playerMode === 'eye90'
                  ? eyeScenes
                  : episodes;
  const usesContinuousVoice =
    playerMode === 'tassili' ||
    playerMode === 'singingDunes' ||
    playerMode === 'desertGlass' ||
    playerMode === 'lostRivers' ||
    playerMode === 'eyePart2' ||
    playerMode === 'eye90';
  const deckStorySignature = useMemo(
    () =>
      usesContinuousVoice
        ? `${playerMode}:${rawActiveDeck.map((s) => s.narration.trim()).join('\n\n')}`
        : '',
    [usesContinuousVoice, playerMode, rawActiveDeck]
  );
  const activeDeck = useMemo(() => {
    if (!usesContinuousVoice) return rawActiveDeck;
    const syncedDurations = storyTimingMap[deckStorySignature];
    if (!syncedDurations || syncedDurations.length !== rawActiveDeck.length) {
      return rawActiveDeck;
    }
    return rawActiveDeck.map((ch, idx) => ({
      ...ch,
      durationSec: Math.max(4, syncedDurations[idx]),
    }));
  }, [usesContinuousVoice, rawActiveDeck, storyTimingMap, deckStorySignature]);
  const { segments, totalSec } = useMemo(() => getTimeline(activeDeck), [activeDeck]);
  const activeInfo = useMemo(
    () => getActiveSegment(segments, currentTimeSec),
    [segments, currentTimeSec]
  );

  // Refs for async audio callbacks
  const isPlayingRef = useRef(isPlaying);
  const voiceEnabledRef = useRef(voiceEnabled);
  const playbackSpeedRef = useRef(playbackSpeed);
  useEffect(() => {
    isPlayingRef.current = isPlaying;
  }, [isPlaying]);
  useEffect(() => {
    voiceEnabledRef.current = voiceEnabled;
  }, [voiceEnabled]);
  useEffect(() => {
    playbackSpeedRef.current = playbackSpeed;
  }, [playbackSpeed]);
  useEffect(() => {
    voiceLoadingRef.current = voiceLoading;
  }, [voiceLoading]);

  // Initialize audio & fallback narration engines once
  useEffect(() => {
    const engine = new DesertAudioEngine();
    engine.setScoreMode('ambient');
    audioEngineRef.current = engine;
    fallbackNarrationRef.current = new NarrationEngine();
    return () => {
      fallbackNarrationRef.current?.stop();
      audioEngineRef.current?.dispose();
    };
  }, []);

  // Keep soundtrack mode aligned with active video deck
  useEffect(() => {
    audioEngineRef.current?.setScoreMode(playerMode === 'ep1071' ? 'epic' : 'ambient');
  }, [playerMode]);

  // Preload ALL images (EP1071 + Lost Rivers + Desert Glass + Singing Dunes + Tassili + Eye Part 2 + Eye Part 1 + all 12 series episodes)
  useEffect(() => {
    let active = true;
    const allItems = [
      ...EP1071_SCENES,
      ...LOST_RIVERS_SCENES,
      ...DESERT_GLASS_SCENES,
      ...SINGING_DUNES_SCENES,
      ...TASSILI_SCENES,
      ...EYE_PART2_SCENES,
      ...EYE_OF_SAHARA_SCENES,
      ...INITIAL_CHAPTERS,
    ];
    allItems.forEach((item) => {
      const img = new Image();
      img.decoding = 'async';
      img.onload = () => {
        if (active) {
          setImages((prev) => ({ ...prev, [item.id]: img }));
        }
      };
      img.onerror = () => {
        if (active) {
          setImages((prev) => ({ ...prev, [item.id]: null }));
        }
      };
      img.src = item.imageUrl;
    });
    return () => {
      active = false;
    };
  }, []);

  // Persist script edits
  useEffect(() => {
    try {
      localStorage.setItem(
        STORAGE_KEY_EP1071,
        JSON.stringify(
          ep1071Scenes.map(({ id, title, narration, durationSec }) => ({
            id,
            title,
            narration,
            durationSec,
          }))
        )
      );
    } catch {
      // Ignore
    }
  }, [ep1071Scenes]);

  useEffect(() => {
    try {
      localStorage.setItem(
        STORAGE_KEY_LOST_RIVERS,
        JSON.stringify(
          lostRiversScenes.map(({ id, title, narration, durationSec }) => ({
            id,
            title,
            narration,
            durationSec,
          }))
        )
      );
    } catch {
      // Ignore
    }
  }, [lostRiversScenes]);

  useEffect(() => {
    try {
      localStorage.setItem(
        STORAGE_KEY_DESERT_GLASS,
        JSON.stringify(
          desertGlassScenes.map(({ id, title, narration, durationSec }) => ({
            id,
            title,
            narration,
            durationSec,
          }))
        )
      );
    } catch {
      // Ignore
    }
  }, [desertGlassScenes]);

  useEffect(() => {
    try {
      localStorage.setItem(
        STORAGE_KEY_SINGING_DUNES,
        JSON.stringify(
          singingDunesScenes.map(({ id, title, narration, durationSec }) => ({
            id,
            title,
            narration,
            durationSec,
          }))
        )
      );
    } catch {
      // Ignore
    }
  }, [singingDunesScenes]);

  useEffect(() => {
    try {
      localStorage.setItem(
        STORAGE_KEY_TASSILI,
        JSON.stringify(
          tassiliScenes.map(({ id, title, narration, durationSec }) => ({
            id,
            title,
            narration,
            durationSec,
          }))
        )
      );
    } catch {
      // Ignore
    }
  }, [tassiliScenes]);

  useEffect(() => {
    try {
      localStorage.setItem(
        STORAGE_KEY_EYE_P2,
        JSON.stringify(
          eyePart2Scenes.map(({ id, title, narration, durationSec }) => ({
            id,
            title,
            narration,
            durationSec,
          }))
        )
      );
    } catch {
      // Ignore
    }
  }, [eyePart2Scenes]);

  useEffect(() => {
    try {
      localStorage.setItem(
        STORAGE_KEY_EYE,
        JSON.stringify(
          eyeScenes.map(({ id, title, narration, durationSec }) => ({
            id,
            title,
            narration,
            durationSec,
          }))
        )
      );
    } catch {
      // Ignore
    }
  }, [eyeScenes]);

  useEffect(() => {
    try {
      localStorage.setItem(
        STORAGE_KEY_SERIES,
        JSON.stringify(
          episodes.map(({ id, title, narration, durationSec }) => ({
            id,
            title,
            narration,
            durationSec,
          }))
        )
      );
    } catch {
      // Ignore
    }
  }, [episodes]);

  const speakActiveChapter = useCallback(
    (chapter: SaharaChapter, offsetSec = 0) => {
      const engine = audioEngineRef.current;
      if (!engine || !voiceEnabled || !chapter.narration.trim()) return;

      const requestId = ++voiceRequestIdRef.current;
      fallbackNarrationRef.current?.stop();
      setVoiceLoading(true);

      void engine.getNarrationResult(chapter.narration, 'Charon').then((result) => {
        if (voiceRequestIdRef.current !== requestId) return;
        setVoiceLoading(false);
        if (!isPlayingRef.current || !voiceEnabledRef.current) return;

        if (result.buffer) {
          setVoiceFallbackNote('');
          engine.playNarrationBuffer(result.buffer, playbackSpeedRef.current, offsetSec);
        } else {
          if (result.rateLimited) {
            setVoiceFallbackNote(
              result.error ||
                'Using built-in browser voice — studio voice limit reached.'
            );
          }
          fallbackNarrationRef.current?.speakChapter(
            chapter.id,
            chapter.narration,
            playbackSpeedRef.current
          );
        }
      });
    },
    [voiceEnabled]
  );

  const speakContinuousStory = useCallback(
    (deck: SaharaChapter[], signature: string, offsetSec = 0) => {
      const engine = audioEngineRef.current;
      if (!engine || !voiceEnabled || !deck.length) return;

      const requestId = ++voiceRequestIdRef.current;
      storyVoiceStartedRef.current = signature;
      fallbackNarrationRef.current?.stop();
      setVoiceLoading(true);

      const segTexts = deck.map((s) => s.narration);
      void engine.getStoryNarrationResult(segTexts, 'Charon').then((result) => {
        if (voiceRequestIdRef.current !== requestId) return;
        setVoiceLoading(false);
        if (!isPlayingRef.current || !voiceEnabledRef.current) return;

        if (result.buffer) {
          setVoiceFallbackNote('');
          storyVoiceFailedRef.current[signature] = false;
          if (result.sceneDurationsSec.length === deck.length) {
            const scaledDurations = result.sceneDurationsSec.map((d) =>
              Number((d / NARRATION_BASE_RATE).toFixed(2))
            );
            setStoryTimingMap((prev) => ({ ...prev, [signature]: scaledDurations }));
          }
          engine.playNarrationBuffer(result.buffer, playbackSpeedRef.current, offsetSec);
        } else {
          // Graceful fallback to per-scene narration if continuous endpoint fails or hits quota
          storyVoiceFailedRef.current[signature] = true;
          storyVoiceStartedRef.current = '';
          if (result.rateLimited) {
            setVoiceFallbackNote(
              result.error ||
                'Using built-in browser voice — studio voice limit reached.'
            );
          }
          const activeSeg =
            getActiveSegment(getTimeline(deck).segments, offsetSec).current;
          speakActiveChapter(activeSeg.chapter, Math.max(0, offsetSec - activeSeg.startSec));
        }
      });
    },
    [voiceEnabled, speakActiveChapter]
  );

  useEffect(() => {
    audioEngineRef.current?.setAmbienceMuted(ambienceMuted);
  }, [ambienceMuted]);

  useEffect(() => {
    audioEngineRef.current?.setVoiceEnabled(voiceEnabled);
    fallbackNarrationRef.current?.setEnabled(voiceEnabled);
    if (!voiceEnabled) {
      voiceRequestIdRef.current += 1;
      storyVoiceStartedRef.current = '';
      setVoiceLoading(false);
      setVoiceFallbackNote('');
      audioEngineRef.current?.stopNarration();
      fallbackNarrationRef.current?.stop();
    } else if (isPlaying) {
      if (usesContinuousVoice && !storyVoiceFailedRef.current[deckStorySignature]) {
        speakContinuousStory(rawActiveDeck, deckStorySignature, currentTimeSec);
      } else {
        speakActiveChapter(activeInfo.current.chapter, activeInfo.localSec);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [voiceEnabled]);

  useEffect(() => {
    if (!isPlaying) {
      lastFrameMsRef.current = null;
      voiceRequestIdRef.current += 1;
      storyVoiceStartedRef.current = '';
      setVoiceLoading(false);
      audioEngineRef.current?.setActive(false);
      fallbackNarrationRef.current?.stop();
      return;
    }

    audioEngineRef.current?.setActive(true);
    let rafId = 0;

    const tick = (nowMs: number) => {
      if (lastFrameMsRef.current === null) {
        lastFrameMsRef.current = nowMs;
      }
      const dt = Math.min(0.1, (nowMs - lastFrameMsRef.current) / 1000);
      lastFrameMsRef.current = nowMs;

      // Wait briefly only while the single-take master voiceover warms up so visuals start at 00:00 in lockstep.
      // Once playing, all 6 scenes share that one continuous buffer with zero pauses or reloads between clips.
      if (!(usesContinuousVoice && voiceLoadingRef.current)) {
        setCurrentTimeSec((prev) => {
          const next = prev + dt * playbackSpeed;
          if (next >= totalSec) {
            if (playerMode === 'singingDunes' || playerMode === 'tassili') {
              currentChapterIdRef.current = '';
              storyVoiceStartedRef.current = '';
              return 0;
            }
            setIsPlaying(false);
            return totalSec;
          }
          return next;
        });
      }
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying, playbackSpeed, totalSec, usesContinuousVoice, playerMode]);

  useEffect(() => {
    if (!isPlaying) return;
    const ch = activeInfo.current.chapter;

    // For multi-scene films, launch ONE unbroken master voiceover take so the voice never shifts across clips
    if (usesContinuousVoice && voiceEnabled && !storyVoiceFailedRef.current[deckStorySignature]) {
      if (storyVoiceStartedRef.current !== deckStorySignature) {
        speakContinuousStory(rawActiveDeck, deckStorySignature, currentTimeSec);
      }
      if (currentChapterIdRef.current !== ch.id) {
        const isSceneOne = ch.index === 1;
        const wasFresh = currentChapterIdRef.current === '';
        currentChapterIdRef.current = ch.id;
        audioEngineRef.current?.setChapterTone(ch.toneHz);
        if (
          wasFresh &&
          isSceneOne &&
          (playerMode === 'singingDunes' || playerMode === 'tassili') &&
          currentTimeSec < 1.2
        ) {
          audioEngineRef.current?.playOpeningBoom(ch.toneHz);
        }
        const windLevel =
          ch.motionFx === 'dune-avalanche'
            ? 1.45
            : ch.motionFx === 'boot-slide'
              ? 1.4
              : ch.motionFx === 'wind-sand'
                ? 1.25
                : ch.motionFx === 'grain-shimmer'
                  ? 0.65
                  : 1.0;
        audioEngineRef.current?.setWindIntensity(windLevel);
      }
      return;
    }

    if (currentChapterIdRef.current !== ch.id) {
      const isInitialStart = currentChapterIdRef.current === '';
      currentChapterIdRef.current = ch.id;
      audioEngineRef.current?.setChapterTone(ch.toneHz);
      const windLevel =
        ch.motionFx === 'dune-avalanche'
          ? 1.45
          : ch.motionFx === 'boot-slide'
            ? 1.4
            : ch.motionFx === 'wind-sand'
              ? 1.25
              : ch.motionFx === 'grain-shimmer'
                ? 0.65
                : 1.0;
      audioEngineRef.current?.setWindIntensity(windLevel);
      if (
        !isInitialStart &&
        playerMode !== 'tassili' &&
        playerMode !== 'singingDunes' &&
        playerMode !== 'desertGlass' &&
        playerMode !== 'lostRivers'
      ) {
        audioEngineRef.current?.playTransitionSwell(ch.toneHz);
      }
      if (voiceEnabled) {
        speakActiveChapter(ch, Math.max(0, activeInfo.localSec));
        // Quietly warm the upcoming scene's voiceover so fallback cuts stay smooth too
        if (activeInfo.next?.chapter.narration.trim()) {
          void audioEngineRef.current?.getNarrationResult(
            activeInfo.next.chapter.narration,
            'Charon'
          );
        }
      }
    }
  }, [
    isPlaying,
    usesContinuousVoice,
    deckStorySignature,
    rawActiveDeck,
    playerMode,
    currentTimeSec,
    activeInfo.current.chapter,
    activeInfo.next,
    activeInfo.localSec,
    voiceEnabled,
    speakActiveChapter,
    speakContinuousStory,
  ]);

  const stopAndResetAudioCursor = () => {
    currentChapterIdRef.current = '';
    storyVoiceStartedRef.current = '';
    voiceRequestIdRef.current += 1;
    audioEngineRef.current?.stopNarration();
    fallbackNarrationRef.current?.stop();
  };

  const handleTogglePlay = useCallback(() => {
    audioEngineRef.current?.unlock();
    setIsPlaying((prev) => {
      if (prev) return false;
      currentChapterIdRef.current = '';
      storyVoiceStartedRef.current = '';
      if (currentTimeSec >= totalSec - 0.3) {
        setCurrentTimeSec(0);
      }
      audioEngineRef.current?.setActive(true);
      return true;
    });
  }, [currentTimeSec, totalSec]);

  const handleTimeChange = useCallback(
    (nextSec: number, isUserSeek = false) => {
      const clamped = Math.max(0, Math.min(totalSec, nextSec));
      setCurrentTimeSec(clamped);
      if (isUserSeek) {
        stopAndResetAudioCursor();
      }
    },
    [totalSec]
  );

  const handleRestart = useCallback(() => {
    audioEngineRef.current?.unlock();
    stopAndResetAudioCursor();
    setCurrentTimeSec(0);
    audioEngineRef.current?.setActive(true);
    setIsPlaying(true);
  }, []);

  const handleStepChapter = useCallback(
    (direction: -1 | 1) => {
      audioEngineRef.current?.unlock();
      const idx = segments.findIndex((s) => s.chapter.id === activeInfo.current.chapter.id);
      const nextIdx = Math.max(0, Math.min(segments.length - 1, idx + direction));
      stopAndResetAudioCursor();
      setCurrentTimeSec(segments[nextIdx].startSec);
    },
    [segments, activeInfo.current.chapter.id]
  );

  const handleSwitchMode = (nextMode: PlayerMode) => {
    if (nextMode === playerMode) return;
    stopAndResetAudioCursor();
    setIsPlaying(false);
    setPlayerMode(nextMode);
    setCurrentTimeSec(0);
    if (nextMode === 'cartoon' || nextMode === 'clips') {
      setVoiceEnabled(false);
      setShowCaptions(false);
      audioEngineRef.current?.setActive(false);
    } else if (nextMode === 'ep1071') {
      setVoiceEnabled(false);
      setShowCaptions(false);
      audioEngineRef.current?.setScoreMode('epic');
    } else {
      setVoiceEnabled(true);
      audioEngineRef.current?.setScoreMode('ambient');
    }
  };

  const handleSelectEp1071Scene = (sceneId: string) => {
    audioEngineRef.current?.unlock();
    const epTimeline = getTimeline(ep1071Scenes).segments;
    const seg = epTimeline.find((s) => s.chapter.id === sceneId);
    if (!seg) return;
    stopAndResetAudioCursor();
    setPlayerMode('ep1071');
    setVoiceEnabled(false);
    setShowCaptions(false);
    audioEngineRef.current?.setScoreMode('epic');
    setCurrentTimeSec(seg.startSec + 0.05);
    audioEngineRef.current?.setActive(true);
    setIsPlaying(true);
    screeningRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleSelectEyePart2Scene = (sceneId: string) => {
    audioEngineRef.current?.unlock();
    const p2Timeline = getTimeline(eyePart2Scenes).segments;
    const seg = p2Timeline.find((s) => s.chapter.id === sceneId);
    if (!seg) return;
    stopAndResetAudioCursor();
    setPlayerMode('eyePart2');
    setCurrentTimeSec(seg.startSec + 0.05);
    audioEngineRef.current?.setActive(true);
    setIsPlaying(true);
    screeningRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleSelectLostRiversScene = (sceneId: string) => {
    audioEngineRef.current?.unlock();
    const lrTimeline = getTimeline(lostRiversScenes).segments;
    const seg = lrTimeline.find((s) => s.chapter.id === sceneId);
    if (!seg) return;
    stopAndResetAudioCursor();
    setPlayerMode('lostRivers');
    setCurrentTimeSec(seg.startSec + 0.05);
    audioEngineRef.current?.setActive(true);
    setIsPlaying(true);
    screeningRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleSelectDesertGlassScene = (sceneId: string) => {
    audioEngineRef.current?.unlock();
    const dgTimeline = getTimeline(desertGlassScenes).segments;
    const seg = dgTimeline.find((s) => s.chapter.id === sceneId);
    if (!seg) return;
    stopAndResetAudioCursor();
    setPlayerMode('desertGlass');
    setCurrentTimeSec(seg.startSec + 0.05);
    audioEngineRef.current?.setActive(true);
    setIsPlaying(true);
    screeningRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleSelectSingingDunesScene = (sceneId: string) => {
    audioEngineRef.current?.unlock();
    const sdTimeline = getTimeline(singingDunesScenes).segments;
    const seg = sdTimeline.find((s) => s.chapter.id === sceneId);
    if (!seg) return;
    stopAndResetAudioCursor();
    setPlayerMode('singingDunes');
    setCurrentTimeSec(seg.startSec + 0.05);
    audioEngineRef.current?.setActive(true);
    setIsPlaying(true);
    screeningRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleSelectTassiliScene = (sceneId: string) => {
    audioEngineRef.current?.unlock();
    const tsTimeline = getTimeline(tassiliScenes).segments;
    const seg = tsTimeline.find((s) => s.chapter.id === sceneId);
    if (!seg) return;
    stopAndResetAudioCursor();
    setPlayerMode('tassili');
    setCurrentTimeSec(seg.startSec + 0.05);
    audioEngineRef.current?.setActive(true);
    setIsPlaying(true);
    screeningRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleSelectEyeScene = (sceneId: string) => {
    audioEngineRef.current?.unlock();
    const eyeTimeline = getTimeline(eyeScenes).segments;
    const seg = eyeTimeline.find((s) => s.chapter.id === sceneId);
    if (!seg) return;
    stopAndResetAudioCursor();
    setPlayerMode('eye90');
    setCurrentTimeSec(seg.startSec + 0.05);
    audioEngineRef.current?.setActive(true);
    setIsPlaying(true);
    screeningRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleSelectEpisode = useCallback(
    (chapterId: string) => {
      audioEngineRef.current?.unlock();
      stopAndResetAudioCursor();
      if (chapterId === 'eye-of-sahara') {
        setPlayerMode('eye90');
        setCurrentTimeSec(0.05);
      } else if (chapterId === 'green-sahara') {
        setPlayerMode('lostRivers');
        setCurrentTimeSec(0.05);
      } else if (chapterId === 'desert-glass') {
        setPlayerMode('desertGlass');
        setCurrentTimeSec(0.05);
      } else if (chapterId === 'singing-dunes') {
        setPlayerMode('singingDunes');
        setCurrentTimeSec(0.05);
      } else if (chapterId === 'tassili-rock-art') {
        setPlayerMode('tassili');
        setCurrentTimeSec(0.05);
      } else {
        setPlayerMode('series');
        const seriesTimeline = getTimeline(episodes).segments;
        const seg = seriesTimeline.find((s) => s.chapter.id === chapterId);
        setCurrentTimeSec(seg ? seg.startSec + 0.05 : 0);
      }
      audioEngineRef.current?.setActive(true);
      setIsPlaying(true);
      screeningRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    },
    [episodes]
  );

  const handleDownloadEp1071 = () => {
    audioEngineRef.current?.unlock();
    if (isPlaying) setIsPlaying(false);
    setExportDefaultScope('ep1071');
    setExportOpen(true);
  };

  const handleDownloadLostRivers = () => {
    audioEngineRef.current?.unlock();
    if (isPlaying) setIsPlaying(false);
    setExportDefaultScope('lostRivers');
    setExportChapterId('green-sahara');
    setExportOpen(true);
  };

  const handleDownloadDesertGlass = () => {
    audioEngineRef.current?.unlock();
    if (isPlaying) setIsPlaying(false);
    setExportDefaultScope('desertGlass');
    setExportChapterId('desert-glass');
    setExportOpen(true);
  };

  const handleDownloadSingingDunes = () => {
    audioEngineRef.current?.unlock();
    if (isPlaying) setIsPlaying(false);
    setExportDefaultScope('singingDunes');
    setExportChapterId('singing-dunes');
    setExportOpen(true);
  };

  const handleDownloadTassili = () => {
    audioEngineRef.current?.unlock();
    if (isPlaying) setIsPlaying(false);
    setExportDefaultScope('tassili');
    setExportChapterId('tassili-rock-art');
    setExportOpen(true);
  };

  const handleDownloadEyePart2 = () => {
    audioEngineRef.current?.unlock();
    if (isPlaying) setIsPlaying(false);
    setExportDefaultScope('eyePart2');
    setExportChapterId('eye-of-sahara');
    setExportOpen(true);
  };

  const handleDownloadEye90 = () => {
    audioEngineRef.current?.unlock();
    if (isPlaying) setIsPlaying(false);
    setExportDefaultScope('eye90');
    setExportChapterId('eye-of-sahara');
    setExportOpen(true);
  };

  const handleDownloadChapter = useCallback(
    (chapterId: string) => {
      audioEngineRef.current?.unlock();
      if (isPlaying) setIsPlaying(false);
      if (chapterId === 'eye-of-sahara') {
        setExportDefaultScope('eye90');
      } else if (chapterId === 'green-sahara') {
        setExportDefaultScope('lostRivers');
      } else if (chapterId === 'desert-glass') {
        setExportDefaultScope('desertGlass');
      } else if (chapterId === 'singing-dunes') {
        setExportDefaultScope('singingDunes');
      } else if (chapterId === 'tassili-rock-art') {
        setExportDefaultScope('tassili');
      } else {
        setExportDefaultScope('chapter');
      }
      setExportChapterId(chapterId);
      setExportOpen(true);
    },
    [isPlaying]
  );

  const handleUpdateActiveItem = useCallback(
    (
      itemId: string,
      patch: Partial<Pick<SaharaChapter, 'title' | 'narration' | 'durationSec'>>
    ) => {
      if (playerMode === 'ep1071') {
        setEp1071Scenes((prev) =>
          prev.map((ch) => (ch.id === itemId ? { ...ch, ...patch } : ch))
        );
      } else if (playerMode === 'lostRivers') {
        setLostRiversScenes((prev) =>
          prev.map((ch) => (ch.id === itemId ? { ...ch, ...patch } : ch))
        );
      } else if (playerMode === 'desertGlass') {
        setDesertGlassScenes((prev) =>
          prev.map((ch) => (ch.id === itemId ? { ...ch, ...patch } : ch))
        );
      } else if (playerMode === 'singingDunes') {
        setSingingDunesScenes((prev) =>
          prev.map((ch) => (ch.id === itemId ? { ...ch, ...patch } : ch))
        );
      } else if (playerMode === 'tassili') {
        setTassiliScenes((prev) =>
          prev.map((ch) => (ch.id === itemId ? { ...ch, ...patch } : ch))
        );
      } else if (playerMode === 'eyePart2') {
        setEyePart2Scenes((prev) =>
          prev.map((ch) => (ch.id === itemId ? { ...ch, ...patch } : ch))
        );
      } else if (playerMode === 'eye90') {
        setEyeScenes((prev) => prev.map((ch) => (ch.id === itemId ? { ...ch, ...patch } : ch)));
      } else {
        setEpisodes((prev) => prev.map((ch) => (ch.id === itemId ? { ...ch, ...patch } : ch)));
      }
      if (patch.narration && isPlaying && activeInfo.current.chapter.id === itemId) {
        currentChapterIdRef.current = '';
      }
    },
    [playerMode, isPlaying, activeInfo.current.chapter.id]
  );

  const handleResetScripts = useCallback(() => {
    if (playerMode === 'ep1071') {
      setEp1071Scenes(EP1071_SCENES);
      try {
        localStorage.removeItem(STORAGE_KEY_EP1071);
      } catch {
        // Ignore
      }
    } else if (playerMode === 'lostRivers') {
      setLostRiversScenes(LOST_RIVERS_SCENES);
      try {
        localStorage.removeItem(STORAGE_KEY_LOST_RIVERS);
      } catch {
        // Ignore
      }
    } else if (playerMode === 'desertGlass') {
      setDesertGlassScenes(DESERT_GLASS_SCENES);
      try {
        localStorage.removeItem(STORAGE_KEY_DESERT_GLASS);
      } catch {
        // Ignore
      }
    } else if (playerMode === 'singingDunes') {
      setSingingDunesScenes(SINGING_DUNES_SCENES);
      try {
        localStorage.removeItem(STORAGE_KEY_SINGING_DUNES);
      } catch {
        // Ignore
      }
    } else if (playerMode === 'tassili') {
      setTassiliScenes(TASSILI_SCENES);
      try {
        localStorage.removeItem(STORAGE_KEY_TASSILI);
      } catch {
        // Ignore
      }
    } else if (playerMode === 'eyePart2') {
      setEyePart2Scenes(EYE_PART2_SCENES);
      try {
        localStorage.removeItem(STORAGE_KEY_EYE_P2);
      } catch {
        // Ignore
      }
    } else if (playerMode === 'eye90') {
      setEyeScenes(EYE_OF_SAHARA_SCENES);
      try {
        localStorage.removeItem(STORAGE_KEY_EYE);
      } catch {
        // Ignore
      }
    } else {
      setEpisodes(INITIAL_CHAPTERS);
      try {
        localStorage.removeItem(STORAGE_KEY_SERIES);
      } catch {
        // Ignore
      }
    }
  }, [playerMode]);

  const ep1071Timeline = useMemo(() => getTimeline(ep1071Scenes), [ep1071Scenes]);
  const lostRiversTimeline = useMemo(() => getTimeline(lostRiversScenes), [lostRiversScenes]);
  const desertGlassTimeline = useMemo(() => getTimeline(desertGlassScenes), [desertGlassScenes]);
  const singingDunesTimeline = useMemo(() => getTimeline(singingDunesScenes), [singingDunesScenes]);
  const tassiliTimeline = useMemo(() => getTimeline(tassiliScenes), [tassiliScenes]);
  const eyePart2Timeline = useMemo(() => getTimeline(eyePart2Scenes), [eyePart2Scenes]);
  const eyeTimeline = useMemo(() => getTimeline(eyeScenes), [eyeScenes]);
  const activeStoryboardTimeline =
    playerMode === 'ep1071'
      ? ep1071Timeline
      : playerMode === 'lostRivers'
        ? lostRiversTimeline
        : playerMode === 'desertGlass'
          ? desertGlassTimeline
          : playerMode === 'singingDunes'
            ? singingDunesTimeline
            : playerMode === 'tassili'
              ? tassiliTimeline
              : playerMode === 'eyePart2'
                ? eyePart2Timeline
                : eyeTimeline;

  return (
    <div className="min-h-screen bg-[#09090B] text-[#F5F2EB]">
      {/* Clean 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-30 border-b border-white/10 bg-[#09090B]/90 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-8 px-5 sm:px-8">
          <a
            href="#screening"
            className="font-serif text-xl font-semibold tracking-tight text-[#F5F2EB] whitespace-nowrap shrink-0"
          >
            {FILM_META.title}
          </a>

          <nav
            aria-label="Primary navigation"
            className="hidden md:flex items-center gap-7 text-sm text-stone-400"
          >
            <a
              href="#screening"
              className="transition-colors hover:text-[#F5F2EB] whitespace-nowrap shrink-0"
            >
              Next Film
            </a>
            <a
              href="#chapters"
              className="transition-colors hover:text-[#F5F2EB] whitespace-nowrap shrink-0"
            >
              12 Parts
            </a>
            <a
              href="#script"
              className="transition-colors hover:text-[#F5F2EB] whitespace-nowrap shrink-0"
            >
              Script
            </a>
            <a
              href="#field-notes"
              className="transition-colors hover:text-[#F5F2EB] whitespace-nowrap shrink-0"
            >
              Field Notes
            </a>
          </nav>

          <button
            type="button"
            onClick={
              playerMode === 'cartoon'
                ? () => {
                    screeningRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                    setCartoonExportTrigger((n) => n + 1);
                  }
                : playerMode === 'clips'
                  ? () => {
                      screeningRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                      setClipExportTrigger((n) => n + 1);
                    }
                  : playerMode === 'ep1071'
                    ? handleDownloadEp1071
                    : playerMode === 'desertGlass'
                      ? handleDownloadDesertGlass
                      : playerMode === 'singingDunes'
                        ? handleDownloadSingingDunes
                        : playerMode === 'tassili'
                          ? handleDownloadTassili
                          : playerMode === 'eyePart2'
                            ? handleDownloadEyePart2
                            : playerMode === 'eye90'
                              ? handleDownloadEye90
                              : handleDownloadLostRivers
            }
            className="inline-flex h-9 items-center gap-2 rounded-lg bg-[#E5AE58] px-4 text-xs font-semibold text-[#09090B] transition-colors hover:bg-[#F0BE70] whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F5F2EB]"
          >
            <Film className="h-3.5 w-3.5" aria-hidden="true" />
            {playerMode === 'cartoon'
              ? 'Download Short'
              : playerMode === 'clips'
                ? 'Export Your Edit'
                : playerMode === 'ep1071'
                  ? 'Download 1071 Reel'
                  : playerMode === 'desertGlass'
                    ? 'Download Desert Glass'
                    : playerMode === 'singingDunes'
                      ? 'Download Singing Dunes'
                      : playerMode === 'tassili'
                        ? 'Download Tassili'
                        : playerMode === 'eyePart2'
                          ? 'Download Eye P2'
                          : playerMode === 'eye90'
                            ? 'Download Eye P1'
                            : 'Download Lost Rivers'}
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-5 sm:px-8">
        {/* Featured Video Screening Room */}
        <section id="screening" ref={screeningRef} className="scroll-mt-20 pt-8 pb-14 sm:pt-10 sm:pb-16">
          <div className="mb-6 flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
            <div className="max-w-2xl">
              <p className="text-xs text-stone-400">
                {playerMode === 'cartoon'
                  ? 'YouTube Short · 6 Comedy Beats · Fast Zooms & Cartoon SFX'
                  : playerMode === 'clips'
                    ? 'Real Video Clips · Trim · Impact Cuts · No Voiceover'
                    : playerMode === 'ep1071'
                      ? 'Episode 1071 Tribute · 6 Frames · No Voiceover · No Marks'
                      : playerMode === 'lostRivers'
                        ? 'Episode 02 · Clean Video · Full Story Voiceover'
                        : playerMode === 'desertGlass'
                          ? 'Episode 03 · Clean Video · Full Story Voiceover'
                          : playerMode === 'singingDunes'
                            ? 'Episode 04 · Clean Video · Full Story Voiceover'
                            : playerMode === 'tassili'
                              ? 'Episode 05 · Drone Descent · Full Story Voiceover'
                              : playerMode === 'eyePart2'
                                ? 'Episode 01B · Eye Proof · No Marks'
                                : playerMode === 'eye90'
                                  ? 'Episode 01A · Eye Discovery · No Marks'
                                  : '12-Part Series · Clean Videos'}
                {playerMode !== 'clips' && playerMode !== 'cartoon' && (
                  <>
                    <span aria-hidden="true" className="mx-2">·</span>
                    <span className="font-mono tabular-nums">{formatTimecode(totalSec)}</span>
                  </>
                )}
              </p>
              <h1
                className="mt-1.5 font-serif font-semibold tracking-tight text-[#F5F2EB] text-balance"
                style={{ fontSize: 'clamp(2.2rem, 4.2vw, 3.4rem)', lineHeight: 1.06 }}
              >
                {playerMode === 'cartoon'
                  ? 'Who Ate the Chicken?'
                  : playerMode === 'clips'
                    ? 'Drop & Edit Your Clips'
                    : playerMode === 'ep1071'
                      ? 'Fearless Awakening'
                      : playerMode === 'lostRivers'
                        ? 'Beneath the Dunes: Lost Rivers'
                        : playerMode === 'desertGlass'
                          ? 'Glass Forged by Skyfire'
                          : playerMode === 'singingDunes'
                            ? 'The Singing Sand Dunes'
                            : playerMode === 'tassili'
                              ? 'Stone Cathedrals of Tassili'
                              : playerMode === 'eyePart2'
                                ? 'How Earth Built the Eye of the Sahara'
                                : playerMode === 'eye90'
                                  ? 'The Eye of the Sahara'
                                  : 'Twelve Mysterious Places'}
              </h1>
            </div>

            {/* Clean Mode Switcher */}
            <div
              className="inline-flex flex-wrap items-center gap-1 rounded-lg bg-[#16161A] p-1 border border-white/10 shrink-0 self-start md:self-auto"
              role="group"
              aria-label="Video deck mode"
            >
              <button
                type="button"
                onClick={() => handleSwitchMode('cartoon')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  playerMode === 'cartoon'
                    ? 'bg-[#26262C] text-[#F5F2EB]'
                    : 'text-stone-400 hover:text-[#F5F2EB]'
                }`}
              >
                Chicken Short (00:41)
              </button>
              <button
                type="button"
                onClick={() => handleSwitchMode('clips')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  playerMode === 'clips'
                    ? 'bg-[#26262C] text-[#F5F2EB]'
                    : 'text-stone-400 hover:text-[#F5F2EB]'
                }`}
              >
                Your Clips
              </button>
              <button
                type="button"
                onClick={() => handleSwitchMode('ep1071')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  playerMode === 'ep1071'
                    ? 'bg-[#26262C] text-[#F5F2EB]'
                    : 'text-stone-400 hover:text-[#F5F2EB]'
                }`}
              >
                1071 ({formatTimecode(ep1071Timeline.totalSec)})
              </button>
              <button
                type="button"
                onClick={() => handleSwitchMode('lostRivers')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  playerMode === 'lostRivers'
                    ? 'bg-[#26262C] text-[#F5F2EB]'
                    : 'text-stone-400 hover:text-[#F5F2EB]'
                }`}
              >
                02: Lost Rivers ({formatTimecode(lostRiversTimeline.totalSec)})
              </button>
              <button
                type="button"
                onClick={() => handleSwitchMode('desertGlass')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  playerMode === 'desertGlass'
                    ? 'bg-[#26262C] text-[#F5F2EB]'
                    : 'text-stone-400 hover:text-[#F5F2EB]'
                }`}
              >
                03: Desert Glass ({formatTimecode(desertGlassTimeline.totalSec)})
              </button>
              <button
                type="button"
                onClick={() => handleSwitchMode('singingDunes')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  playerMode === 'singingDunes'
                    ? 'bg-[#26262C] text-[#F5F2EB]'
                    : 'text-stone-400 hover:text-[#F5F2EB]'
                }`}
              >
                04: Singing Dunes ({formatTimecode(singingDunesTimeline.totalSec)})
              </button>
              <button
                type="button"
                onClick={() => handleSwitchMode('tassili')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  playerMode === 'tassili'
                    ? 'bg-[#26262C] text-[#F5F2EB]'
                    : 'text-stone-400 hover:text-[#F5F2EB]'
                }`}
              >
                05: Tassili ({formatTimecode(tassiliTimeline.totalSec)})
              </button>
              <button
                type="button"
                onClick={() => handleSwitchMode('eyePart2')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  playerMode === 'eyePart2'
                    ? 'bg-[#26262C] text-[#F5F2EB]'
                    : 'text-stone-400 hover:text-[#F5F2EB]'
                }`}
              >
                Eye P2 ({formatTimecode(eyePart2Timeline.totalSec)})
              </button>
              <button
                type="button"
                onClick={() => handleSwitchMode('eye90')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  playerMode === 'eye90'
                    ? 'bg-[#26262C] text-[#F5F2EB]'
                    : 'text-stone-400 hover:text-[#F5F2EB]'
                }`}
              >
                Eye P1 (01:30)
              </button>
              <button
                type="button"
                onClick={() => handleSwitchMode('series')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  playerMode === 'series'
                    ? 'bg-[#26262C] text-[#F5F2EB]'
                    : 'text-stone-400 hover:text-[#F5F2EB]'
                }`}
              >
                All 12 Parts
              </button>
            </div>
          </div>

          {playerMode === 'cartoon' ? (
            <CartoonShortPlayer exportTrigger={cartoonExportTrigger} />
          ) : playerMode === 'clips' ? (
            <ClipEditor
              aspect={aspect}
              onAspectChange={setAspect}
              exportTrigger={clipExportTrigger}
            />
          ) : (
            <>
              <CinemaPlayer
            chapters={activeDeck}
            images={images}
            currentTimeSec={currentTimeSec}
            isPlaying={isPlaying}
            aspect={aspect}
            showCaptions={showCaptions}
            showLetterbox={showLetterbox}
            showSiteLabels={false}
            cutStyle={
              playerMode === 'ep1071'
                ? 'impact'
                : playerMode === 'lostRivers' ||
                    playerMode === 'desertGlass' ||
                    playerMode === 'singingDunes' ||
                    playerMode === 'tassili'
                  ? 'clean'
                  : 'dissolve'
            }
            voiceEnabled={voiceEnabled}
            ambienceMuted={ambienceMuted}
            playbackSpeed={playbackSpeed}
            onTimeChange={handleTimeChange}
            onTogglePlay={handleTogglePlay}
            onRestart={handleRestart}
            onStepChapter={handleStepChapter}
            onAspectChange={setAspect}
            onToggleCaptions={() => setShowCaptions((v) => !v)}
            onToggleLetterbox={() => setShowLetterbox((v) => !v)}
            onToggleVoice={() => {
              audioEngineRef.current?.unlock();
              setVoiceEnabled((v) => !v);
            }}
            onToggleAmbience={() => {
              audioEngineRef.current?.unlock();
              setAmbienceMuted((v) => !v);
            }}
            onSpeedChange={setPlaybackSpeed}
          />

          <div className="mt-3 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-center text-xs text-stone-500">
            <span>
              {playerMode === 'ep1071'
                ? 'Zero watermarks · Zero subtitles · Epic drum & impact soundtrack (no voiceover)'
                : playerMode === 'lostRivers' ||
                    playerMode === 'desertGlass' ||
                    playerMode === 'singingDunes' ||
                    playerMode === 'tassili'
                  ? 'Seamless cross-dissolves · Natural documentary visuals · No text or overlays · Full story voiceover'
                  : 'Zero watermarks · Zero subtitles · Full voiceover & desert soundtrack included'}
            </span>
            {voiceLoading && isPlaying && playerMode !== 'ep1071' && (
              <span className="text-[#E5AE58]">· Loading narration audio…</span>
            )}
            {voiceFallbackNote && voiceEnabled && !voiceLoading && playerMode !== 'ep1071' && (
              <span className="text-amber-300/90 basis-full mt-1">
                {voiceFallbackNote}
              </span>
            )}
          </div>

          {/* 6-Scene Storyboard Strip for active multi-scene cut */}
          {(playerMode === 'ep1071' ||
            playerMode === 'lostRivers' ||
            playerMode === 'desertGlass' ||
            playerMode === 'singingDunes' ||
            playerMode === 'tassili' ||
            playerMode === 'eyePart2' ||
            playerMode === 'eye90') && (
            <div className="mt-10 border-t border-white/10 pt-8">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h2 className="font-serif text-2xl font-semibold text-[#F5F2EB]">
                  {playerMode === 'ep1071'
                    ? '1071 Tribute · '
                    : playerMode === 'lostRivers'
                      ? 'Episode 02 · '
                      : playerMode === 'desertGlass'
                        ? 'Episode 03 · '
                        : playerMode === 'singingDunes'
                          ? 'Episode 04 · '
                          : playerMode === 'tassili'
                            ? 'Episode 05 · '
                            : playerMode === 'eyePart2'
                              ? 'Eye Part 2 · '
                              : 'Eye Part 1 · '}
                  Six Scenes · {formatTimecode(activeStoryboardTimeline.totalSec)} Total
                </h2>
                <button
                  type="button"
                  onClick={
                    playerMode === 'ep1071'
                      ? handleDownloadEp1071
                      : playerMode === 'lostRivers'
                        ? handleDownloadLostRivers
                        : playerMode === 'desertGlass'
                          ? handleDownloadDesertGlass
                          : playerMode === 'singingDunes'
                            ? handleDownloadSingingDunes
                            : playerMode === 'tassili'
                              ? handleDownloadTassili
                              : playerMode === 'eyePart2'
                                ? handleDownloadEyePart2
                                : handleDownloadEye90
                  }
                  className="text-xs font-medium text-[#E5AE58] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5AE58] rounded"
                >
                  {playerMode === 'ep1071'
                    ? 'Download clean 1071 reel'
                    : playerMode === 'lostRivers'
                      ? 'Download clean Lost Rivers reel'
                      : playerMode === 'desertGlass'
                        ? 'Download clean Desert Glass reel'
                        : playerMode === 'singingDunes'
                          ? 'Download clean Singing Dunes reel'
                          : playerMode === 'tassili'
                            ? 'Download clean Tassili reel'
                            : playerMode === 'eyePart2'
                              ? 'Download clean Eye Part 2 reel'
                              : 'Download clean Eye Part 1 reel'}
                </button>
              </div>
              <div className="mt-5 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
                {activeStoryboardTimeline.segments.map(({ chapter, startSec }) => {
                  const isActive = chapter.id === activeInfo.current.chapter.id;
                  return (
                    <button
                      key={chapter.id}
                      type="button"
                      onClick={() =>
                        playerMode === 'ep1071'
                          ? handleSelectEp1071Scene(chapter.id)
                          : playerMode === 'lostRivers'
                            ? handleSelectLostRiversScene(chapter.id)
                            : playerMode === 'desertGlass'
                              ? handleSelectDesertGlassScene(chapter.id)
                              : playerMode === 'singingDunes'
                                ? handleSelectSingingDunesScene(chapter.id)
                                : playerMode === 'tassili'
                                  ? handleSelectTassiliScene(chapter.id)
                                  : playerMode === 'eyePart2'
                                    ? handleSelectEyePart2Scene(chapter.id)
                                    : handleSelectEyeScene(chapter.id)
                      }
                      className="group text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5AE58] rounded-lg"
                    >
                      <div
                        className={`relative w-full overflow-hidden rounded-lg border transition-colors ${
                          playerMode === 'ep1071' ? 'aspect-[3/4]' : 'aspect-video'
                        } ${
                          isActive ? 'border-[#E5AE58]' : 'border-white/10 group-hover:border-white/30'
                        }`}
                        style={{ background: chapter.gradientFallback }}
                      >
                        <img
                          src={chapter.imageUrl}
                          alt={chapter.imageAlt}
                          referrerPolicy="no-referrer"
                          className={`h-full w-full object-cover transition-transform duration-500 group-hover:scale-105 ${
                            playerMode === 'ep1071' ? 'object-top' : 'object-center'
                          }`}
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
                      <div className={`mt-2 text-xs font-medium truncate ${isActive ? 'text-[#E5AE58]' : 'text-stone-200'}`}>
                        {String(chapter.index).padStart(2, '0')}. {chapter.shortTitle}
                      </div>
                      <div className="mt-0.5 text-[11px] text-stone-500 truncate">{chapter.era}</div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {(playerMode === 'singingDunes' || playerMode === 'tassili') && (
            <ThumbnailStudio
              scenes={playerMode === 'tassili' ? tassiliScenes : singingDunesScenes}
              images={images}
              onOpenClips={() => handleSwitchMode('clips')}
              presets={playerMode === 'tassili' ? TASSILI_THUMBNAIL_PRESETS : undefined}
              youtubeRefs={playerMode === 'tassili' ? TASSILI_YOUTUBE_REFS : undefined}
              downloadSlug={
                playerMode === 'tassili'
                  ? 'stone-cathedrals-of-tassili'
                  : 'the-singing-sand-dunes'
              }
              defaultShowWave={playerMode !== 'tassili'}
              refsHeading={
                playerMode === 'tassili'
                  ? 'Real Tassili n’Ajjer YouTube Clips to Reference or License'
                  : undefined
              }
            />
          )}
            </>
          )}
        </section>

        {/* 12-Part Series Library */}
        <ChapterExplorer
          chapters={episodes}
          activeChapterId={
            playerMode === 'lostRivers'
              ? 'green-sahara'
              : playerMode === 'desertGlass'
                ? 'desert-glass'
                : playerMode === 'singingDunes'
                  ? 'singing-dunes'
                  : playerMode === 'tassili'
                    ? 'tassili-rock-art'
                    : playerMode === 'eyePart2' || playerMode === 'eye90'
                      ? 'eye-of-sahara'
                      : activeInfo.current.chapter.id
          }
          isPlaying={isPlaying}
          onSelectChapter={handleSelectEpisode}
          onDownloadChapter={handleDownloadChapter}
        />

        {/* Editable Script & Pacing Studio */}
        <ScriptStudio
          chapters={activeDeck}
          activeChapterId={activeInfo.current.chapter.id}
          onUpdateChapter={handleUpdateActiveItem}
          onJumpToChapter={(id) =>
            playerMode === 'ep1071'
              ? handleSelectEp1071Scene(id)
              : playerMode === 'lostRivers'
                ? handleSelectLostRiversScene(id)
                : playerMode === 'desertGlass'
                  ? handleSelectDesertGlassScene(id)
                  : playerMode === 'singingDunes'
                    ? handleSelectSingingDunesScene(id)
                    : playerMode === 'tassili'
                      ? handleSelectTassiliScene(id)
                      : playerMode === 'eyePart2'
                        ? handleSelectEyePart2Scene(id)
                        : playerMode === 'eye90'
                          ? handleSelectEyeScene(id)
                          : handleSelectEpisode(id)
          }
          onResetScripts={handleResetScripts}
        />

        {/* Archival Field Notes & Timeline */}
        <FieldNotes chapters={episodes} onJumpToChapter={handleSelectEpisode} />
      </main>

      <footer className="border-t border-white/10 py-10">
        <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-4 px-5 sm:flex-row sm:items-center sm:px-8 text-xs text-stone-500">
          <div>
            <span className="font-serif text-sm text-stone-300">{FILM_META.title}</span>
            <span aria-hidden="true" className="mx-2">·</span>
            <span>{FILM_META.narratorNote}</span>
          </div>
          <div className="flex items-center gap-5">
            <a href="#screening" className="hover:text-stone-300 transition-colors">
              Back to Film
            </a>
            <button
              type="button"
              onClick={handleDownloadEp1071}
              className="hover:text-[#E5AE58] transition-colors"
            >
              Download 1071 Reel
            </button>
          </div>
        </div>
      </footer>

      <ExportModal
        open={exportOpen}
        ep1071Scenes={ep1071Scenes}
        lostRiversScenes={lostRiversScenes}
        desertGlassScenes={desertGlassScenes}
        singingDunesScenes={singingDunesScenes}
        tassiliScenes={tassiliScenes}
        eyePart2Scenes={eyePart2Scenes}
        eyeScenes={eyeScenes}
        allEpisodes={episodes}
        activeChapterId={exportChapterId}
        defaultScope={exportDefaultScope}
        images={images}
        initialAspect={aspect}
        initialCaptions={showCaptions}
        initialLetterbox={showLetterbox}
        onClose={() => setExportOpen(false)}
      />
    </div>
  );
}

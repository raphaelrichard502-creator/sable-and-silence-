import 'dotenv/config';
import express, { Request, Response } from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI } from '@google/genai';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || 3000;

// Dedicated v1beta client for Gemini 3.8 TTS models
const audioAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

const ALLOWED_VOICES = new Set(['Charon', 'Kore', 'Puck', 'Fenrir', 'Zephyr']);
const TTS_MODELS = ['gemini-3.8-flash-lite-tts', 'gemini-3.8-flash-tts'] as const;
const MAX_MEMORY_CACHE_ENTRIES = 60;
const DISK_CACHE_DIR = path.resolve(__dirname, '.tts-cache');
const NARRATOR_STYLE_PROMPT =
  'Single consistent documentary narrator from start to finish. Steady warm baritone voice, calm measured broadcast pacing, neutral American accent, uniform tone and volume across every paragraph, brief natural pause between paragraphs. Never switch voices, accent, pitch, or storytelling mode.';

try {
  fs.mkdirSync(DISK_CACHE_DIR, { recursive: true });
} catch {
  // Continue with in-memory cache if filesystem is read-only
}

interface StoryMeta {
  durationSec: number;
  sceneDurationsSec: number[];
}

interface CachedTtsResult {
  audioBase64: string;
  mimeType: string;
  cached: boolean;
  model: string;
}

interface CachedStoryResult extends CachedTtsResult {
  durationSec: number;
  sceneDurationsSec: number[];
}

interface TtsErrorResult {
  status: number;
  error: string;
  rateLimited: boolean;
  retryAfterSec?: number;
}

type TtsOutcome =
  | { ok: true; data: CachedTtsResult }
  | { ok: false; err: TtsErrorResult };

type StoryTtsOutcome =
  | { ok: true; data: CachedStoryResult }
  | { ok: false; err: TtsErrorResult };

// Hot in-memory cache backed by persistent disk WAV cache so quota is never wasted
const ttsCache = new Map<string, string>();
const storyMetaCache = new Map<string, StoryMeta>();
// Deduplicate concurrent identical requests so duplicate clicks only consume 1 quota slot
const inFlightTts = new Map<string, Promise<TtsOutcome>>();
const inFlightStoryTts = new Map<string, Promise<StoryTtsOutcome>>();
// Per-model rate limit cooldown timestamps (epoch ms) to stop hammering exhausted models
const modelCooldownUntil = new Map<string, number>();

function makeCacheKey(voice: string, text: string): string {
  return crypto.createHash('sha256').update(`${voice}:${text}`).digest('hex');
}

function makeStoryCacheKey(voice: string, segments: string[]): string {
  return crypto
    .createHash('sha256')
    .update(`story-v1:${voice}:${segments.join('\n\n')}`)
    .digest('hex');
}

function getStoryMetaPath(cacheKey: string): string {
  return path.join(DISK_CACHE_DIR, `${cacheKey}.meta.json`);
}

function readStoryMeta(cacheKey: string): StoryMeta | null {
  const mem = storyMetaCache.get(cacheKey);
  if (mem) return mem;
  const filePath = getStoryMetaPath(cacheKey);
  try {
    if (fs.existsSync(filePath)) {
      const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8')) as StoryMeta;
      if (
        typeof parsed.durationSec === 'number' &&
        Array.isArray(parsed.sceneDurationsSec) &&
        parsed.sceneDurationsSec.length > 0
      ) {
        storyMetaCache.set(cacheKey, parsed);
        return parsed;
      }
    }
  } catch {
    // Ignore meta read error
  }
  return null;
}

function writeStoryMeta(cacheKey: string, meta: StoryMeta): void {
  storyMetaCache.set(cacheKey, meta);
  try {
    fs.writeFileSync(getStoryMetaPath(cacheKey), JSON.stringify(meta));
  } catch {
    // Ignore meta write error
  }
}

interface ParsedWav {
  sampleRate: number;
  channels: number;
  bitsPerSample: number;
  dataOffset: number;
  dataLength: number;
  totalSamples: number;
  durationSec: number;
}

function parseWavHeader(buf: Buffer): ParsedWav | null {
  if (buf.length < 44) return null;
  if (buf.toString('ascii', 0, 4) !== 'RIFF' || buf.toString('ascii', 8, 12) !== 'WAVE') {
    return null;
  }
  let offset = 12;
  let sampleRate = 24000;
  let channels = 1;
  let bitsPerSample = 16;
  let dataOffset = -1;
  let dataLength = 0;

  while (offset + 8 <= buf.length) {
    const chunkId = buf.toString('ascii', offset, offset + 4);
    const chunkSize = buf.readUInt32LE(offset + 4);
    if (chunkId === 'fmt ' && offset + 24 <= buf.length) {
      channels = buf.readUInt16LE(offset + 10);
      sampleRate = buf.readUInt32LE(offset + 12);
      bitsPerSample = buf.readUInt16LE(offset + 22);
    } else if (chunkId === 'data') {
      dataOffset = offset + 8;
      dataLength = Math.min(chunkSize, buf.length - dataOffset);
      break;
    }
    offset += 8 + chunkSize + (chunkSize % 2);
  }

  if (dataOffset < 0 || bitsPerSample !== 16 || channels < 1 || sampleRate <= 0) {
    return null;
  }
  const bytesPerFrame = channels * 2;
  const totalSamples = Math.floor(dataLength / bytesPerFrame);
  return {
    sampleRate,
    channels,
    bitsPerSample,
    dataOffset,
    dataLength,
    totalSamples,
    durationSec: totalSamples / sampleRate,
  };
}

/** Gently normalizes 16-bit PCM WAV speech loudness to a consistent broadcast RMS without clipping. */
function normalizeWavBuffer(rawBuf: Buffer, targetRms = 0.11, maxPeak = 0.9): Buffer {
  const info = parseWavHeader(rawBuf);
  if (!info || info.totalSamples === 0) return rawBuf;

  const out = Buffer.from(rawBuf);
  const bytesPerFrame = info.channels * 2;
  let activeSumSq = 0;
  let activeCount = 0;
  let peak = 0;

  for (let i = 0; i < info.totalSamples; i++) {
    const s = out.readInt16LE(info.dataOffset + i * bytesPerFrame) / 32768;
    const abs = Math.abs(s);
    if (abs > peak) peak = abs;
    // Measure RMS across active speech samples (ignoring silence gaps)
    if (abs > 0.012) {
      activeSumSq += s * s;
      activeCount += 1;
    }
  }

  if (activeCount < 100 || peak < 0.01) return rawBuf;
  const activeRms = Math.sqrt(activeSumSq / activeCount);
  if (activeRms <= 0.001) return rawBuf;

  const desiredGain = targetRms / activeRms;
  const safeGain = Math.min(desiredGain, maxPeak / peak, 2.4);
  if (Math.abs(safeGain - 1) < 0.05) return out;

  const endByte = info.dataOffset + info.totalSamples * bytesPerFrame;
  for (let pos = info.dataOffset; pos + 1 < endByte; pos += 2) {
    const val = Math.round(out.readInt16LE(pos) * safeGain);
    out.writeInt16LE(Math.max(-32768, Math.min(32767, val)), pos);
  }
  return out;
}

/** Finds natural quiet pauses between paragraphs inside a single-take story WAV so scene cuts land cleanly. */
function detectStorySceneDurations(rawBuf: Buffer, segments: string[]): StoryMeta {
  const info = parseWavHeader(rawBuf);
  if (!info || segments.length === 0) {
    const fallback = segments.map(() => 15);
    return { durationSec: fallback.reduce((a, b) => a + b, 0), sceneDurationsSec: fallback };
  }
  if (segments.length === 1) {
    return { durationSec: info.durationSec, sceneDurationsSec: [info.durationSec] };
  }

  const bytesPerFrame = info.channels * 2;
  const windowSec = 0.05; // 50ms energy window
  const windowSamples = Math.max(1, Math.floor(info.sampleRate * windowSec));
  const numWindows = Math.max(1, Math.floor(info.totalSamples / windowSamples));
  const energies = new Float32Array(numWindows);

  for (let w = 0; w < numWindows; w++) {
    let sumSq = 0;
    const startSample = w * windowSamples;
    const endSample = Math.min(info.totalSamples, startSample + windowSamples);
    const count = Math.max(1, endSample - startSample);
    for (let s = startSample; s < endSample; s++) {
      const v = rawBuf.readInt16LE(info.dataOffset + s * bytesPerFrame) / 32768;
      sumSq += v * v;
    }
    energies[w] = Math.sqrt(sumSq / count);
  }

  // Smooth over 4 windows (200ms) so micro consonant dips don't mimic paragraph pauses
  const smoothed = new Float32Array(numWindows);
  for (let w = 0; w < numWindows; w++) {
    let total = 0;
    let cnt = 0;
    for (let k = -2; k <= 2; k++) {
      const idx = w + k;
      if (idx >= 0 && idx < numWindows) {
        total += energies[idx];
        cnt += 1;
      }
    }
    smoothed[w] = total / cnt;
  }

  const weights = segments.map((s) => Math.max(20, s.trim().length));
  const totalWeight = weights.reduce((a, b) => a + b, 0);
  const boundaries: number[] = [0];
  let cumWeight = 0;

  for (let i = 0; i < segments.length - 1; i++) {
    cumWeight += weights[i];
    const expectedSec = (cumWeight / totalWeight) * info.durationSec;
    const prevBound = boundaries[boundaries.length - 1];
    const minSearchSec = Math.max(prevBound + 4.5, expectedSec - 3.2);
    const maxSearchSec = Math.min(info.durationSec - 4.0, expectedSec + 3.2);

    const startW = Math.max(0, Math.floor(minSearchSec / windowSec));
    const endW = Math.min(numWindows - 1, Math.ceil(maxSearchSec / windowSec));

    let bestW = Math.min(numWindows - 1, Math.max(0, Math.round(expectedSec / windowSec)));
    let bestScore = Infinity;
    for (let w = startW; w <= endW; w++) {
      const distPenalty = Math.abs(w * windowSec - expectedSec) * 0.008;
      const score = smoothed[w] + distPenalty;
      if (score < bestScore) {
        bestScore = score;
        bestW = w;
      }
    }
    boundaries.push(bestW * windowSec);
  }
  boundaries.push(info.durationSec);

  const sceneDurationsSec: number[] = [];
  for (let i = 0; i < boundaries.length - 1; i++) {
    sceneDurationsSec.push(Number(Math.max(1, boundaries[i + 1] - boundaries[i]).toFixed(3)));
  }
  return {
    durationSec: Number(info.durationSec.toFixed(3)),
    sceneDurationsSec,
  };
}

function getDiskCachePath(cacheKey: string): string {
  return path.join(DISK_CACHE_DIR, `${cacheKey}.wav`);
}

function readCachedAudio(cacheKey: string): string | null {
  const mem = ttsCache.get(cacheKey);
  if (mem) return mem;

  const filePath = getDiskCachePath(cacheKey);
  try {
    if (fs.existsSync(filePath)) {
      const buf = fs.readFileSync(filePath);
      if (buf.length > 44) {
        const b64 = buf.toString('base64');
        setMemoryCache(cacheKey, b64);
        return b64;
      }
    }
  } catch {
    // Ignore disk read error
  }
  return null;
}

function setMemoryCache(cacheKey: string, audioBase64: string): void {
  if (ttsCache.size >= MAX_MEMORY_CACHE_ENTRIES) {
    const firstKey = ttsCache.keys().next().value;
    if (firstKey) ttsCache.delete(firstKey);
  }
  ttsCache.set(cacheKey, audioBase64);
}

function writeCachedAudio(cacheKey: string, audioBase64: string): void {
  setMemoryCache(cacheKey, audioBase64);
  try {
    fs.writeFileSync(getDiskCachePath(cacheKey), Buffer.from(audioBase64, 'base64'));
  } catch {
    // Ignore disk write error
  }
}

function isRateLimitError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const record = err as { status?: number; code?: number | string; message?: string };
  if (record.status === 429 || record.code === 429 || record.code === 'RESOURCE_EXHAUSTED') {
    return true;
  }
  const msg = typeof record.message === 'string' ? record.message : '';
  return /\b429\b|RESOURCE_EXHAUSTED|rate limit|quota exceeded/i.test(msg);
}

function parseRetryDelayMs(message: string): number {
  const durationMatch = message.match(
    /retry in\s+(?:(\d+)h)?(?:(\d+)m)?(?:(\d+(?:\.\d+)?)s)?/i
  );
  if (durationMatch && (durationMatch[1] || durationMatch[2] || durationMatch[3])) {
    const hours = Number(durationMatch[1] || 0);
    const minutes = Number(durationMatch[2] || 0);
    const seconds = Number(durationMatch[3] || 0);
    const totalMs = (hours * 3600 + minutes * 60 + seconds) * 1000;
    if (totalMs > 0) return Math.min(totalMs, 24 * 60 * 60 * 1000);
  }
  // Free-tier daily quota errors usually need a longer backoff than RPM bursts
  if (/per day|daily/i.test(message)) {
    return 15 * 60 * 1000;
  }
  return 60 * 1000;
}

function getEarliestRetryAfterSec(): number {
  const now = Date.now();
  let earliestMs = Infinity;
  for (const model of TTS_MODELS) {
    const until = modelCooldownUntil.get(model) ?? 0;
    if (until > now && until < earliestMs) {
      earliestMs = until;
    }
  }
  if (!Number.isFinite(earliestMs)) return 60;
  return Math.max(1, Math.ceil((earliestMs - now) / 1000));
}

function formatWait(seconds: number): string {
  if (seconds >= 3600) {
    const h = Math.floor(seconds / 3600);
    const m = Math.ceil((seconds % 3600) / 60);
    return m > 0 ? `${h}h ${m}m` : `${h}h`;
  }
  if (seconds >= 60) {
    return `${Math.ceil(seconds / 60)}m`;
  }
  return `${seconds}s`;
}

async function generateTtsAudio(
  cacheKey: string,
  text: string,
  voice: string
): Promise<TtsOutcome> {
  const now = Date.now();
  let hitRateLimit = false;
  let allCoolingDown = true;

  for (const model of TTS_MODELS) {
    const cooldownUntil = modelCooldownUntil.get(model) ?? 0;
    if (now < cooldownUntil) {
      hitRateLimit = true;
      continue;
    }
    allCoolingDown = false;

    try {
      const interaction = await audioAi.interactions.create({
        model,
        input: [
          {
            type: 'text',
            text,
            annotations: [
              {
                type: 'speech_metadata',
                style: NARRATOR_STYLE_PROMPT,
              },
            ],
          },
        ],
        response_format: { type: 'audio' },
        generation_config: {
          speech_config: [
            {
              language: 'en-US',
              voice,
            },
          ],
        },
        store: false,
      });

      const rawAudioData = interaction.output_audio?.data;
      if (!rawAudioData) {
        return {
          ok: false,
          err: {
            status: 502,
            error: 'No audio data returned from speech model.',
            rateLimited: false,
          },
        };
      }

      const normalizedBuf = normalizeWavBuffer(Buffer.from(rawAudioData, 'base64'));
      const audioData = normalizedBuf.toString('base64');
      writeCachedAudio(cacheKey, audioData);
      return {
        ok: true,
        data: {
          audioBase64: audioData,
          mimeType: interaction.output_audio?.mime_type || 'audio/wav',
          cached: false,
          model,
        },
      };
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to generate narration audio.';
      if (isRateLimitError(err)) {
        const delayMs = parseRetryDelayMs(message);
        modelCooldownUntil.set(model, Date.now() + delayMs);
        hitRateLimit = true;
        console.warn(
          `TTS rate limit on ${model}; cooling down for ${formatWait(Math.ceil(delayMs / 1000))}.`
        );
        continue;
      }

      const status =
        typeof (err as { status?: number })?.status === 'number'
          ? (err as { status: number }).status
          : 500;
      // If fallback model rejected the request shape, try returning a clean message
      console.error(`TTS generation error (${model}):`, message);
      if (model !== TTS_MODELS[0] && status === 400 && hitRateLimit) {
        break;
      }
      return {
        ok: false,
        err: {
          status: status >= 400 && status < 600 ? status : 500,
          error: message,
          rateLimited: false,
        },
      };
    }
  }

  if (hitRateLimit || allCoolingDown) {
    const retryAfterSec = getEarliestRetryAfterSec();
    return {
      ok: false,
      err: {
        status: 429,
        error: `Studio voice quota reached. Using built-in browser voice instead. Retry in ~${formatWait(retryAfterSec)} or select a billing-enabled API key in Settings > Secrets for higher limits.`,
        rateLimited: true,
        retryAfterSec,
      },
    };
  }

  return {
    ok: false,
    err: {
      status: 502,
      error: 'Unable to generate narration audio right now.',
      rateLimited: false,
    },
  };
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  app.post('/api/tts-story', async (req: Request, res: Response) => {
    try {
      const rawSegments = Array.isArray(req.body?.segments) ? req.body.segments : [];
      const segments: string[] = rawSegments
        .map((s: unknown) => (typeof s === 'string' ? s.trim() : ''))
        .filter((s: string) => s.length > 0);
      const rawVoice = typeof req.body?.voice === 'string' ? req.body.voice.trim() : 'Charon';
      const voice = ALLOWED_VOICES.has(rawVoice) ? rawVoice : 'Charon';

      if (segments.length === 0 || segments.length > 12) {
        res.status(400).json({ error: 'Provide between 1 and 12 narration segments.' });
        return;
      }
      const joinedText = segments.join('\n\n');
      if (joinedText.length > 2600) {
        res.status(400).json({ error: 'Combined narration exceeds 2,600 characters.' });
        return;
      }
      if (!process.env.GEMINI_API_KEY) {
        res.status(503).json({
          error: 'GEMINI_API_KEY is not configured in Settings > Secrets.',
        });
        return;
      }

      const cacheKey = makeStoryCacheKey(voice, segments);
      const cachedBase64 = readCachedAudio(cacheKey);
      if (cachedBase64) {
        const meta =
          readStoryMeta(cacheKey) ??
          detectStorySceneDurations(Buffer.from(cachedBase64, 'base64'), segments);
        writeStoryMeta(cacheKey, meta);
        res.json({
          audioBase64: cachedBase64,
          mimeType: 'audio/wav',
          cached: true,
          durationSec: meta.durationSec,
          sceneDurationsSec: meta.sceneDurationsSec,
        });
        return;
      }

      let pending = inFlightStoryTts.get(cacheKey);
      if (!pending) {
        pending = (async (): Promise<StoryTtsOutcome> => {
          const outcome = await generateTtsAudio(cacheKey, joinedText, voice);
          if (!outcome.ok) return outcome;
          const wavBuf = Buffer.from(outcome.data.audioBase64, 'base64');
          const meta = detectStorySceneDurations(wavBuf, segments);
          writeStoryMeta(cacheKey, meta);
          return {
            ok: true,
            data: {
              ...outcome.data,
              durationSec: meta.durationSec,
              sceneDurationsSec: meta.sceneDurationsSec,
            },
          };
        })().finally(() => {
          inFlightStoryTts.delete(cacheKey);
        });
        inFlightStoryTts.set(cacheKey, pending);
      }

      const outcome = await pending;
      if (outcome.ok) {
        res.json(outcome.data);
      } else {
        if (outcome.err.rateLimited && outcome.err.retryAfterSec) {
          res.setHeader('Retry-After', String(outcome.err.retryAfterSec));
        }
        res.status(outcome.err.status).json({
          error: outcome.err.error,
          rateLimited: outcome.err.rateLimited,
          retryAfterSec: outcome.err.retryAfterSec,
        });
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to generate story narration.';
      console.error('TTS story route error:', message);
      res.status(500).json({ error: message });
    }
  });

  app.post('/api/tts', async (req: Request, res: Response) => {
    try {
      const rawText = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
      const rawVoice = typeof req.body?.voice === 'string' ? req.body.voice.trim() : 'Charon';
      const voice = ALLOWED_VOICES.has(rawVoice) ? rawVoice : 'Charon';

      if (!rawText) {
        res.status(400).json({ error: 'Narration text is required.' });
        return;
      }
      if (rawText.length > 1800) {
        res.status(400).json({ error: 'Narration text exceeds 1,800 characters.' });
        return;
      }
      if (!process.env.GEMINI_API_KEY) {
        res.status(503).json({
          error: 'GEMINI_API_KEY is not configured in Settings > Secrets.',
        });
        return;
      }

      const cacheKey = makeCacheKey(voice, rawText);
      const cachedBase64 = readCachedAudio(cacheKey);
      if (cachedBase64) {
        res.json({ audioBase64: cachedBase64, mimeType: 'audio/wav', cached: true });
        return;
      }

      let pending = inFlightTts.get(cacheKey);
      if (!pending) {
        pending = generateTtsAudio(cacheKey, rawText, voice).finally(() => {
          inFlightTts.delete(cacheKey);
        });
        inFlightTts.set(cacheKey, pending);
      }

      const outcome = await pending;
      if (outcome.ok) {
        res.json(outcome.data);
      } else {
        if (outcome.err.rateLimited && outcome.err.retryAfterSec) {
          res.setHeader('Retry-After', String(outcome.err.retryAfterSec));
        }
        res.status(outcome.err.status).json({
          error: outcome.err.error,
          rateLimited: outcome.err.rateLimited,
          retryAfterSec: outcome.err.retryAfterSec,
        });
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to generate narration audio.';
      console.error('TTS route error:', message);
      res.status(500).json({ error: message });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      const indexFile = path.resolve(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://localhost:${PORT}`);
  });
}

void startServer();

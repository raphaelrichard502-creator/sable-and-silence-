import { useState } from 'react';
import { Check, Copy, Download, RotateCcw } from 'lucide-react';
import { SaharaChapter } from '../data/saharaChapters';
import { buildSrtContent, formatTimecode, getTimeline, triggerTextDownload } from '../utils/videoRenderer';

interface ScriptStudioProps {
  chapters: SaharaChapter[];
  activeChapterId: string;
  onUpdateChapter: (
    chapterId: string,
    patch: Partial<Pick<SaharaChapter, 'title' | 'narration' | 'durationSec'>>
  ) => void;
  onJumpToChapter: (chapterId: string) => void;
  onResetScripts: () => void;
}

export function ScriptStudio({
  chapters,
  activeChapterId,
  onUpdateChapter,
  onJumpToChapter,
  onResetScripts,
}: ScriptStudioProps) {
  const [selectedId, setSelectedId] = useState<string>(activeChapterId);
  const [copied, setCopied] = useState(false);

  const effectiveId = chapters.some((c) => c.id === selectedId) ? selectedId : chapters[0].id;
  const { segments, totalSec } = getTimeline(chapters);
  const currentSeg = segments.find((s) => s.chapter.id === effectiveId) ?? segments[0];
  const wordCount = currentSeg.chapter.narration.trim().split(/\s+/).filter(Boolean).length;
  const recommendedSec =
    wordCount > 0 ? Math.max(12, Math.round(wordCount / 2.65)) : currentSeg.chapter.durationSec;

  const handleCopyScript = async () => {
    const fullText = segments
      .map(
        ({ chapter, startSec, endSec }) =>
          `${String(chapter.index).padStart(2, '0')}. ${chapter.title} (${formatTimecode(startSec)} - ${formatTimecode(endSec)})\n${chapter.narration}`
      )
      .join('\n\n');
    try {
      await navigator.clipboard.writeText(fullText);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback ignored if clipboard blocked
    }
  };

  const handleDownloadSrt = () => {
    const srt = buildSrtContent(chapters);
    triggerTextDownload('unseen-earth-12-parts.srt', srt, 'text/plain;charset=utf-8');
  };

  return (
    <section id="script" className="scroll-mt-24 border-t border-white/10 py-16 sm:py-20">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <p className="font-mono text-xs tracking-wide text-[#E5AE58]">Narration Studio</p>
          <h2 className="mt-2 font-serif text-3xl sm:text-4xl font-semibold tracking-tight text-[#F5F2EB] text-balance">
            Edit the Voiceover &amp; Pacing Live
          </h2>
          <p className="mt-2 max-w-xl text-sm leading-relaxed text-stone-400">
            Adjust any chapter title, spoken line, or scene duration below. Changes update the live player, burned-in captions, SRT export, and downloadable video immediately.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => void handleCopyScript()}
            className="inline-flex h-10 items-center gap-2 rounded-lg border border-white/15 px-4 text-xs font-medium text-[#F5F2EB] transition-colors hover:bg-white/10 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5AE58]"
          >
            {copied ? (
              <>
                <Check className="h-3.5 w-3.5 text-[#E5AE58]" aria-hidden="true" />
                Copied
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                Copy Script
              </>
            )}
          </button>

          <button
            type="button"
            onClick={handleDownloadSrt}
            className="inline-flex h-10 items-center gap-2 rounded-lg border border-white/15 px-4 text-xs font-medium text-[#F5F2EB] transition-colors hover:bg-white/10 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5AE58]"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            Download SRT
          </button>

          <button
            type="button"
            onClick={onResetScripts}
            className="inline-flex h-10 items-center gap-2 rounded-lg px-3 text-xs font-medium text-stone-400 transition-colors hover:bg-white/5 hover:text-[#F5F2EB] whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5AE58]"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            Reset
          </button>
        </div>
      </div>

      <div className="mt-10 grid grid-cols-1 gap-8 lg:grid-cols-12 items-start">
        {/* Left: Chapter selector list */}
        <div className="lg:col-span-4 border-t border-white/10">
          {segments.map(({ chapter, startSec }) => {
            const isSelected = chapter.id === effectiveId;
            return (
              <button
                key={chapter.id}
                type="button"
                onClick={() => setSelectedId(chapter.id)}
                className={`flex w-full items-baseline justify-between gap-3 border-b border-white/10 py-4 px-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#E5AE58] ${
                  isSelected ? 'bg-[#16161A]' : 'hover:bg-white/[0.03]'
                }`}
              >
                <div className="flex items-baseline gap-3 min-w-0">
                  <span
                    className={`font-mono text-xs tabular-nums shrink-0 ${
                      isSelected ? 'text-[#E5AE58]' : 'text-stone-500'
                    }`}
                  >
                    {String(chapter.index).padStart(2, '0')}
                  </span>
                  <div className="min-w-0">
                    <div
                      className={`text-sm font-medium truncate ${
                        isSelected ? 'text-[#F5F2EB]' : 'text-stone-300'
                      }`}
                    >
                      {chapter.title}
                    </div>
                    <div className="mt-0.5 text-xs text-stone-500">
                      {chapter.durationSec}s · {formatTimecode(startSec)}
                    </div>
                  </div>
                </div>
              </button>
            );
          })}
          <div className="mt-4 flex items-center justify-between px-3 text-xs text-stone-400">
            <span>Total runtime</span>
            <span className="font-mono tabular-nums text-[#F5F2EB]">
              {formatTimecode(totalSec)}
            </span>
          </div>
        </div>

        {/* Right: Active chapter editor */}
        <div className="lg:col-span-8 rounded-xl border border-white/10 bg-[#121215] p-6 sm:p-7">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="font-mono text-xs text-stone-400">
              Chapter {String(currentSeg.chapter.index).padStart(2, '0')} · {currentSeg.chapter.region}
            </span>
            <button
              type="button"
              onClick={() => onJumpToChapter(currentSeg.chapter.id)}
              className="text-xs font-medium text-[#E5AE58] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5AE58] rounded"
            >
              Preview chapter in player
            </button>
          </div>

          <div className="mt-5">
            <label
              htmlFor="chapter-title-input"
              className="block text-xs font-medium text-stone-300"
            >
              On-screen chapter title
            </label>
            <input
              id="chapter-title-input"
              type="text"
              value={currentSeg.chapter.title}
              onChange={(e) =>
                onUpdateChapter(currentSeg.chapter.id, { title: e.target.value })
              }
              className="mt-2 w-full rounded-lg border border-white/15 bg-[#09090B] px-3.5 py-2.5 text-sm text-[#F5F2EB] focus:border-[#E5AE58] focus:outline-none"
            />
          </div>

          <div className="mt-5">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <label
                htmlFor="chapter-narration-input"
                className="block text-xs font-medium text-stone-300"
              >
                Voiceover narration &amp; subtitles
              </label>
              <span className="font-mono text-xs tabular-nums text-stone-400">
                {wordCount > 0 ? `${wordCount} words · ~${recommendedSec}s natural read` : 'No voiceover on this cut'}
              </span>
            </div>
            <textarea
              id="chapter-narration-input"
              rows={5}
              value={currentSeg.chapter.narration}
              placeholder="No voiceover on this cut — adjust scene title or pacing below."
              onChange={(e) =>
                onUpdateChapter(currentSeg.chapter.id, { narration: e.target.value })
              }
              className="mt-2 w-full rounded-lg border border-white/15 bg-[#09090B] px-3.5 py-3 text-sm leading-relaxed text-[#F5F2EB] placeholder:text-stone-600 focus:border-[#E5AE58] focus:outline-none"
            />
          </div>

          <div className="mt-5">
            <div className="flex items-center justify-between text-xs">
              <label htmlFor="chapter-duration-range" className="font-medium text-stone-300">
                Scene duration
              </label>
              <span className="font-mono tabular-nums text-[#E5AE58]">
                {currentSeg.chapter.durationSec} seconds
              </span>
            </div>
            <div className="mt-3 flex items-center gap-4">
              <input
                id="chapter-duration-range"
                type="range"
                min={4}
                max={45}
                step={1}
                value={currentSeg.chapter.durationSec}
                onChange={(e) =>
                  onUpdateChapter(currentSeg.chapter.id, {
                    durationSec: parseInt(e.target.value, 10),
                  })
                }
                className="cinema-slider w-full"
              />
              <button
                type="button"
                onClick={() =>
                  onUpdateChapter(currentSeg.chapter.id, { durationSec: recommendedSec })
                }
                className="text-xs text-stone-400 hover:text-[#F5F2EB] whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5AE58] rounded px-1"
              >
                Fit to read
              </button>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

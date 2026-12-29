import { Download, Play } from 'lucide-react';
import { SaharaChapter } from '../data/saharaChapters';
import { formatTimecode, getTimeline } from '../utils/videoRenderer';

interface ChapterExplorerProps {
  chapters: SaharaChapter[];
  activeChapterId: string;
  isPlaying: boolean;
  onSelectChapter: (chapterId: string) => void;
  onDownloadChapter: (chapterId: string) => void;
}

export function ChapterExplorer({
  chapters,
  activeChapterId,
  isPlaying,
  onSelectChapter,
  onDownloadChapter,
}: ChapterExplorerProps) {
  const { segments } = getTimeline(chapters);

  return (
    <section id="chapters" className="scroll-mt-24 border-t border-white/10 py-16 sm:py-20">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="font-mono text-xs tracking-wide text-[#E5AE58]">12-Part Series</p>
          <h2 className="mt-2 font-serif text-3xl sm:text-4xl font-semibold tracking-tight text-[#F5F2EB] text-balance">
            Twelve Mysterious Places Around the World
          </h2>
        </div>
        <p className="max-w-md text-sm leading-relaxed text-stone-400">
          Pick any video to play with full voiceover and soundtrack, or click Download to save that clean 9:16 Reel directly.
        </p>
      </div>

      <div className="mt-10 grid grid-cols-1 gap-x-6 gap-y-10 sm:grid-cols-2 lg:grid-cols-3">
        {segments.map(({ chapter, startSec }) => {
          const isActive = chapter.id === activeChapterId;
          return (
            <div key={chapter.id} className="group flex flex-col">
              {/* Thumbnail plays episode */}
              <button
                type="button"
                onClick={() => onSelectChapter(chapter.id)}
                className={`relative aspect-video w-full overflow-hidden rounded-xl border text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5AE58] ${
                  isActive
                    ? 'border-[#E5AE58]'
                    : 'border-white/10 group-hover:border-white/30'
                }`}
                style={{ background: chapter.gradientFallback }}
              >
                <img
                  src={chapter.imageUrl}
                  alt={chapter.imageAlt}
                  referrerPolicy="no-referrer"
                  loading="lazy"
                  className="h-full w-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.04]"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/15 to-transparent" />

                <div className="absolute inset-x-3.5 bottom-3 flex items-center justify-between text-xs">
                  <span className="font-mono tabular-nums text-[#F5F2EB]">
                    {chapter.durationSec}s · {formatTimecode(startSec)}
                  </span>
                  <span className="inline-flex items-center gap-1 font-medium text-[#F5F2EB]">
                    <Play className="h-3 w-3 fill-current" aria-hidden="true" />
                    {isActive && isPlaying ? 'Playing' : 'Play'}
                  </span>
                </div>
              </button>

              {/* Clean unboxed metadata + direct per-video download */}
              <div className="mt-3.5 flex items-center justify-between gap-2 text-xs text-stone-400">
                <div className="flex items-center gap-2 min-w-0">
                  <span className={`font-mono tabular-nums shrink-0 ${isActive ? 'text-[#E5AE58]' : ''}`}>
                    Part {String(chapter.index).padStart(2, '0')}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="truncate">{chapter.region}</span>
                </div>

                <button
                  type="button"
                  onClick={() => onDownloadChapter(chapter.id)}
                  className="inline-flex items-center gap-1 text-xs font-medium text-[#E5AE58] hover:underline whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5AE58] rounded"
                >
                  <Download className="h-3 w-3" aria-hidden="true" />
                  Download
                </button>
              </div>

              <button
                type="button"
                onClick={() => onSelectChapter(chapter.id)}
                className="mt-1.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5AE58] rounded"
              >
                <h3 className="font-serif text-xl font-semibold text-[#F5F2EB] transition-colors group-hover:text-[#E5AE58]">
                  {chapter.title}
                </h3>
                <p className="mt-1.5 text-sm leading-relaxed text-stone-400 line-clamp-2">
                  {chapter.mysteryHook}
                </p>
              </button>
            </div>
          );
        })}
      </div>
    </section>
  );
}

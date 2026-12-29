import { SaharaChapter } from '../data/saharaChapters';

interface FieldNotesProps {
  chapters: SaharaChapter[];
  onJumpToChapter: (chapterId: string) => void;
}

const EPOCHS = [
  { label: '100M Years Ago', event: 'Richat Dome Uplifts', detail: 'Magma lifts Mauritania before long erosion' },
  { label: '2M Years Ago', event: 'Blood Falls Brine Seals', detail: 'Iron-rich lake locked beneath Antarctic ice' },
  { label: '11,000 BCE', event: 'Green Sahara & Yonaguni', detail: 'Rivers, rock art & Ice Age coastal terraces' },
  { label: '1930 – Today', event: 'Modern Unsolved Wonders', detail: 'Crooked Forest, Darvaza Crater & Catatumbo' },
];

export function FieldNotes({ chapters, onJumpToChapter }: FieldNotesProps) {
  return (
    <section id="field-notes" className="scroll-mt-24 border-t border-white/10 py-16 sm:py-20">
      <div className="max-w-2xl">
        <p className="font-mono text-xs tracking-wide text-[#E5AE58]">Archival Dossier</p>
        <h2 className="mt-2 font-serif text-3xl sm:text-4xl font-semibold tracking-tight text-[#F5F2EB] text-balance">
          Field Notes &amp; Global Evidence
        </h2>
        <p className="mt-3 text-sm sm:text-base leading-relaxed text-stone-400">
          Each of the twelve episodes rests on orbital radar surveys, spectroscopic dating, marine cores, polar drilling, and field recordings from around the globe.
        </p>
      </div>

      {/* Deep-time horizontal horizon */}
      <div className="mt-10 grid grid-cols-1 gap-6 border-y border-white/10 py-8 sm:grid-cols-2 lg:grid-cols-4">
        {EPOCHS.map((epoch) => (
          <div key={epoch.label}>
            <div className="font-mono text-xs tabular-nums text-[#E5AE58]">{epoch.label}</div>
            <div className="mt-1.5 font-serif text-lg font-semibold text-[#F5F2EB]">
              {epoch.event}
            </div>
            <p className="mt-1 text-xs leading-relaxed text-stone-400">{epoch.detail}</p>
          </div>
        ))}
      </div>

      {/* Evidence rows */}
      <div className="mt-6 divide-y divide-white/10">
        {chapters.map((chapter) => (
          <article
            key={chapter.id}
            className="grid grid-cols-1 gap-6 py-9 lg:grid-cols-12 items-start"
          >
            <div className="lg:col-span-4">
              <div className="flex items-center gap-2 text-xs text-stone-400">
                <span className="font-mono tabular-nums text-[#E5AE58]">
                  {String(chapter.index).padStart(2, '0')}
                </span>
                <span aria-hidden="true">·</span>
                <span>{chapter.era}</span>
              </div>
              <h3 className="mt-2 font-serif text-2xl font-semibold text-[#F5F2EB]">
                {chapter.title}
              </h3>
              <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-2 border-t border-white/10 pt-4 text-xs">
                <div>
                  <dt className="text-stone-500">Region</dt>
                  <dd className="mt-0.5 text-stone-200">{chapter.region}</dd>
                </div>
                <div>
                  <dt className="text-stone-500">{chapter.keyMetricLabel}</dt>
                  <dd className="mt-0.5 font-mono tabular-nums text-stone-200">
                    {chapter.keyMetricValue}
                  </dd>
                </div>
                <div className="col-span-2 pt-1">
                  <dt className="text-stone-500">Coordinates</dt>
                  <dd className="mt-0.5 font-mono tabular-nums text-stone-300">
                    {chapter.coordinates}
                  </dd>
                </div>
              </dl>
              <button
                type="button"
                onClick={() => onJumpToChapter(chapter.id)}
                className="mt-4 text-xs font-medium text-[#E5AE58] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5AE58] rounded"
              >
                Watch chapter {String(chapter.index).padStart(2, '0')}
              </button>
            </div>

            <div className="lg:col-span-8 lg:pl-6">
              <p className="text-sm sm:text-base leading-relaxed text-stone-300 max-w-prose">
                {chapter.fieldNote}
              </p>
              <ul className="mt-5 space-y-2.5 text-sm leading-relaxed text-stone-400">
                {chapter.evidencePoints.map((point, idx) => (
                  <li key={idx} className="flex gap-3">
                    <span className="font-mono text-xs tabular-nums text-[#E5AE58] pt-1 shrink-0">
                      0{idx + 1}
                    </span>
                    <span>{point}</span>
                  </li>
                ))}
              </ul>
              <p className="mt-5 text-xs italic text-stone-500">
                Reference: {chapter.sourceNote}
              </p>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}

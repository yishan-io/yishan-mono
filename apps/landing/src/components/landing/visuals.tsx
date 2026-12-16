/**
 * Stand-in for a product screenshot. Replace with the real 0.28 capture named in `slot`
 * (see .my-context/marketing/landing-redesign-draft.md, screenshot list).
 */
export function ScreenshotPlaceholder({ slot, label, tall = false }: { slot: string; label: string; tall?: boolean }) {
  return (
    <figure
      data-screenshot-slot={slot}
      aria-label={label}
      className="overflow-hidden rounded-lg border border-line bg-panel shadow-2xl shadow-shadow/15"
    >
      <div className="flex h-9 items-center gap-1.5 border-b border-line bg-raised px-4">
        <span className="h-2.5 w-2.5 rounded-full bg-line" />
        <span className="h-2.5 w-2.5 rounded-full bg-line" />
        <span className="h-2.5 w-2.5 rounded-full bg-line" />
      </div>
      <div className={`grid grid-cols-[13rem_1fr] max-md:grid-cols-1 ${tall ? "aspect-[16/9]" : "aspect-[16/10]"}`}>
        <div className="space-y-2.5 border-r border-line p-4 max-md:hidden">
          {[70, 55, 80, 45, 62].map((w) => (
            <div key={w} className="h-2.5 rounded bg-raised" style={{ width: `${w}%` }} />
          ))}
        </div>
        <div className="grid grid-rows-[1fr_auto] gap-3 p-5">
          <div className="space-y-3">
            {[88, 64, 76, 40].map((w) => (
              <div key={w} className="h-3 rounded bg-raised" style={{ width: `${w}%` }} />
            ))}
          </div>
          <div className="h-16 rounded-lg border border-line bg-canvas/60" />
        </div>
      </div>
    </figure>
  );
}

/**
 * A product screenshot mounted like a small painting in an album: a paper mat, a thin edge and a caption
 * underneath. Stand-in until the real capture named in `slot` is ready.
 */
export function Plate({ slot, caption, phone = false }: { slot: string; caption: string; phone?: boolean }) {
  return (
    <figure data-screenshot-slot={slot} className={`mx-auto ${phone ? "max-w-[15rem]" : "max-w-md md:max-w-none"}`}>
      <div className="border border-line bg-raised p-3 shadow-xl shadow-shadow/10">
        <div
          className={`grid grid-rows-[auto_1fr] gap-4 border border-line/70 bg-panel p-5 ${phone ? "aspect-[9/19]" : "aspect-[4/3]"}`}
        >
          <div className="space-y-2.5">
            {[72, 48, 60].map((w) => (
              <div key={w} className="h-2.5 rounded-sm bg-hover" style={{ width: `${w}%` }} />
            ))}
          </div>
          <div className="rounded-sm border border-line/70 bg-canvas/50" />
        </div>
      </div>
      <figcaption className="mt-4 text-center font-serif text-base text-faint italic">{caption}</figcaption>
    </figure>
  );
}

/** A passage from the agent's rules, set like a quotation in a book rather than a code panel. */
export function RulesQuote({ rules, source }: { rules: string[]; source: string }) {
  return (
    <figure className="border-l border-leaf/50 pl-8">
      <blockquote className="space-y-5 font-serif text-xl leading-9 text-muted">
        {rules.map((rule) => (
          <p key={rule}>{rule}</p>
        ))}
      </blockquote>
      <figcaption className="mt-6 text-sm text-faint">— {source}</figcaption>
    </figure>
  );
}

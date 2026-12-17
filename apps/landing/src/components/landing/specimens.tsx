import type { Dictionary } from "@/i18n";

/**
 * The principle visuals. The prose already sits beside them, so each one reads as a picture rather than
 * as text: only a few real words (a file name, a title, a question) are set in type, and the rest of the
 * page is drawn as lines of ink, the way writing looks from a step away.
 */
function Figure({ caption, children }: { caption: string; children: React.ReactNode }) {
  return (
    <figure className="mx-auto w-full max-w-md md:max-w-none">
      <div aria-hidden="true">{children}</div>
      <figcaption className="mt-5 text-center font-serif text-base text-faint italic">{caption}</figcaption>
    </figure>
  );
}

/** One line of writing, drawn instead of set. `width` is a share of the line, in percent. */
function Ink({ width, className = "bg-faint/25" }: { width: number; className?: string }) {
  return <span className={`block h-1.5 rounded-full ${className}`} style={{ width: `${width}%` }} />;
}

type DiffRow = { kind: " " | "-" | "+"; width: number };

/** The shape of a change (a README intro rewritten): two lines out, two lines in. */
const DIFF_ROWS: DiffRow[] = [
  { kind: " ", width: 38 },
  { kind: " ", width: 0 },
  { kind: "-", width: 86 },
  { kind: "-", width: 64 },
  { kind: "+", width: 92 },
  { kind: "+", width: 71 },
  { kind: " ", width: 0 },
  { kind: " ", width: 55 },
];

const DIFF_ROW_TONE: Record<DiffRow["kind"], { row: string; ink: string }> = {
  " ": { row: "", ink: "bg-faint/25" },
  "-": { row: "bg-seal/8 text-seal", ink: "bg-seal/45" },
  "+": { row: "bg-leaf/10 text-leaf", ink: "bg-leaf/55" },
};

/** Earlier commits, newest first; the newest is the change shown beside it. */
const HISTORY = [70, 90, 55, 80];

function History() {
  return (
    <div className="hidden w-20 shrink-0 pt-12 sm:block">
      <ul className="relative space-y-7">
        <span className="absolute top-2 bottom-2 left-[3px] w-px bg-line" />
        {HISTORY.map((width, index) => (
          <li key={width} className="flex items-center gap-2.5">
            <span
              className={`h-[7px] w-[7px] shrink-0 rounded-full ${index === 0 ? "bg-leaf" : "border border-faint/60 bg-raised"}`}
            />
            <Ink width={width} className={index === 0 ? "bg-leaf/45" : "bg-faint/25"} />
          </li>
        ))}
      </ul>
    </div>
  );
}

function DiffSheet() {
  return (
    <div className="min-w-0 flex-1 border border-line bg-raised shadow-xl shadow-shadow/10">
      <div className="flex items-baseline justify-between gap-4 border-b border-line px-5 py-3 font-mono text-xs">
        <span className="truncate text-muted">README.md</span>
        <span className="shrink-0">
          <span className="text-leaf">+2</span> <span className="text-seal">−2</span>
        </span>
      </div>
      <div className="py-3 font-mono text-xs">
        {DIFF_ROWS.map((row, index) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: a fixed, never reordered list of rows.
          <div key={index} className={`flex h-7 items-center gap-3 px-5 ${DIFF_ROW_TONE[row.kind].row}`}>
            <span className="w-2 shrink-0 opacity-70">{row.kind === " " ? "" : row.kind}</span>
            <span className="min-w-0 flex-1">
              {row.width > 0 && <Ink width={row.width} className={DIFF_ROW_TONE[row.kind].ink} />}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

/**
 * History and the change, inside a dashed line that marks this computer; on that line sits the one
 * thing that would leave it, a network request waiting for your answer.
 */
export function DiffSpecimen({ text, caption }: { text: Dictionary["local"]["specimen"]; caption: string }) {
  return (
    <Figure caption={caption}>
      <div className="relative mb-14 rounded-2xl border border-dashed border-faint/45 px-4 pt-4 pb-20 sm:px-6">
        <p className="font-mono text-xs text-faint">{text.boundary}</p>
        <div className="mt-4 flex gap-5">
          <History />
          <DiffSheet />
        </div>
        <div className="absolute right-4 -bottom-10 w-52 border border-line bg-raised p-4 shadow-xl shadow-shadow/10 sm:right-6">
          <p className="flex items-center gap-2 text-sm">
            <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-gold" />
            {text.request}
          </p>
          <div className="mt-3 grid grid-cols-2 gap-2 text-center text-xs">
            {text.options.map((option, index) => (
              <span
                key={option}
                className={`rounded-full border py-1.5 ${index === 0 ? "border-line text-muted" : "border-leaf/50 text-leaf"}`}
              >
                {option}
              </span>
            ))}
          </div>
        </div>
      </div>
    </Figure>
  );
}

/** Where each card of the pile lies, from the back to the front. */
const PILE = ["translate-x-6 -translate-y-5 rotate-3", "-translate-x-5 -translate-y-2 -rotate-2", ""];

/** A small pile of memory pages; the front one is a real project decision. */
export function MemorySpecimen({ text, caption }: { text: Dictionary["memory"]["specimen"]; caption: string }) {
  const titles = text.titles.slice(0, PILE.length).reverse();
  return (
    <Figure caption={caption}>
      <div className="grid px-6 pt-6">
        {titles.map((title, index) => {
          const front = index === titles.length - 1;
          return (
            <div
              key={title}
              style={{ zIndex: index }}
              className={`relative [grid-area:1/1] border border-line bg-raised px-7 py-7 ${front ? "shadow-xl shadow-shadow/10" : "shadow-md shadow-shadow/5"} ${PILE[index]}`}
            >
              <p className={`font-serif leading-snug ${front ? "text-2xl" : "text-xl text-faint"}`}>{title}</p>
              <div className={`mt-6 space-y-3.5 ${front ? "" : "opacity-60"}`}>
                <Ink width={92} />
                <Ink width={84} />
                <Ink width={58} />
              </div>
              <div className={`mt-7 space-y-3.5 border-t border-line pt-6 ${front ? "" : "invisible"}`}>
                <div className="flex items-center gap-3">
                  <Ink width={12} className="bg-leaf/50" />
                  <Ink width={66} />
                </div>
                <div className="flex items-center gap-3">
                  <Ink width={12} className="bg-leaf/50" />
                  <Ink width={48} />
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </Figure>
  );
}

/** A phone in your hand: earlier messages as lines, and the agent's question waiting for a tap. */
export function QuestionSpecimen({ text, caption }: { text: Dictionary["away"]["specimen"]; caption: string }) {
  return (
    <Figure caption={caption}>
      <div className="mx-auto w-60 rounded-[2.5rem] border border-line bg-raised p-2.5 shadow-xl shadow-shadow/10">
        <div className="flex h-[28rem] flex-col rounded-[2rem] border border-line/70 bg-canvas px-5 pt-4 pb-3">
          <span className="mx-auto block h-4 w-20 rounded-full bg-line" />
          <div className="mt-8 space-y-3">
            <Ink width={74} />
            <Ink width={88} />
            <Ink width={52} />
          </div>
          <div className="mt-6 ml-auto w-2/3 space-y-3">
            <Ink width={100} className="bg-leaf/30" />
            <Ink width={64} className="ml-auto bg-leaf/30" />
          </div>
          <div className="mt-auto rounded-xl border border-line bg-raised p-4">
            <span className="block h-1.5 w-1.5 rounded-full bg-gold" />
            <p className="mt-3 font-serif text-lg leading-snug">{text.question}</p>
            <div className="mt-4 grid grid-cols-2 gap-2 text-center text-xs">
              {text.options.map((option, index) => (
                <span
                  key={option}
                  className={`rounded-full border py-2 ${index === 0 ? "border-leaf/50 text-leaf" : "border-line text-muted"}`}
                >
                  {option}
                </span>
              ))}
            </div>
          </div>
          <span className="mx-auto mt-3 block h-1 w-24 rounded-full bg-faint/40" />
        </div>
      </div>
    </Figure>
  );
}

/** Commits drawn on a branch line: x positions in the drawing's own units. */
const MAIN_COMMITS = [56, 116, 400, 444];
const BRANCH_COMMITS = [208, 252, 296];

/**
 * The work grows on a branch of its own, inside the scope you agreed on; the main line stays as it was.
 * Where the branch reaches the edge of that scope it stops, and asks.
 */
export function ScopeSpecimen({ text, caption }: { text: Dictionary["careful"]["specimen"]; caption: string }) {
  return (
    <Figure caption={caption}>
      <svg viewBox="10 40 464 216" className="w-full font-mono" role="presentation">
        <rect
          x="164"
          y="56"
          width="196"
          height="112"
          rx="14"
          className="fill-raised stroke-faint/50"
          strokeDasharray="5 6"
        />
        <text x="180" y="82" fontSize="13" className="fill-faint">
          {text.scope}
        </text>

        <line x1="20" y1="212" x2="464" y2="212" strokeWidth="3" strokeLinecap="round" className="stroke-faint/50" />
        {MAIN_COMMITS.map((x) => (
          <circle key={x} cx={x} cy="212" r="6" strokeWidth="2" className="fill-canvas stroke-faint/70" />
        ))}
        <text x="20" y="244" fontSize="13" className="fill-faint">
          {text.main}
        </text>

        <path
          d="M116 212 C 160 212, 150 122, 196 122 L 330 122"
          fill="none"
          strokeWidth="3"
          strokeLinecap="round"
          className="stroke-leaf"
        />
        {BRANCH_COMMITS.map((x) => (
          <circle key={x} cx={x} cy="122" r="6" className="fill-leaf" />
        ))}
        <line
          x1="330"
          y1="122"
          x2="346"
          y2="122"
          strokeWidth="3"
          strokeDasharray="2 6"
          strokeLinecap="round"
          className="stroke-leaf/60"
        />
        <line
          x1="374"
          y1="122"
          x2="440"
          y2="122"
          strokeWidth="2"
          strokeDasharray="2 8"
          strokeLinecap="round"
          className="stroke-faint/40"
        />

        <circle cx="360" cy="122" r="15" strokeWidth="2" className="fill-raised stroke-gold" />
        <text x="360" y="127.5" fontSize="16" textAnchor="middle" className="fill-gold font-serif">
          ?
        </text>
      </svg>
    </Figure>
  );
}

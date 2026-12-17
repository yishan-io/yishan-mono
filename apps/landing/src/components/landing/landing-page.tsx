import { type Dictionary, getDictionary, type Locale } from "@/i18n";
import { DownloadButton } from "../download-button";
import { SiteFooter } from "../site-footer";
import { GITHUB_URL, GitHubIcon, SiteHeader } from "../site-header";
import { Mountains, Seal, Sky, Wisps } from "./shanshui";
import { DiffSpecimen, MemorySpecimen, QuestionSpecimen, ScopeSpecimen } from "./specimens";
import { HeroScreenshot } from "./visuals";

function Actions({ text, align = "center" }: { text: Dictionary; align?: "start" | "center" }) {
  return (
    <div className={`flex flex-wrap gap-3 ${align === "center" ? "justify-center" : ""}`}>
      <DownloadButton text={text.download} />
      <a href={GITHUB_URL} className="btn btn-secondary">
        <GitHubIcon />
        {text.hero.github}
      </a>
    </div>
  );
}

/** Open and unhurried: the words sit high on the page, distant mountains below, the product resting in front. */
function Hero({ text }: { text: Dictionary }) {
  return (
    <section className="relative">
      <div className="absolute inset-x-0 top-0 h-[34rem] md:h-[40rem]">
        <Sky />
      </div>
      {/* Above the words (z-10), below the download buttons and their menu (z-20). */}
      <div className="pointer-events-none absolute inset-x-0 top-0 z-10 h-[34rem] md:h-[40rem]">
        <Wisps />
      </div>
      <div className="relative mx-auto max-w-6xl px-6 pt-24 md:pt-36">
        <div className="max-w-2xl">
          <h1 className="enter font-serif text-5xl leading-[1.15] font-normal tracking-tight text-balance [word-break:keep-all] md:text-7xl">
            {text.hero.title}
          </h1>
          <p className="enter enter-delay-1 mt-7 max-w-xl text-lg leading-8 text-pretty text-muted">
            {text.hero.subtitle}
          </p>
          <div className="enter enter-delay-2 relative z-20 mt-10">
            <Actions text={text} align="start" />
          </div>
          <ul className="enter enter-delay-2 mt-6 flex flex-wrap gap-x-5 gap-y-1 text-sm text-faint">
            {text.hero.facts.map((fact) => (
              <li key={fact} className="flex items-center gap-2">
                <span aria-hidden="true" className="h-1 w-1 rounded-full bg-leaf" />
                {fact}
              </li>
            ))}
          </ul>
        </div>
      </div>
      <div className="enter enter-delay-3 h-56 md:-mt-4 md:h-80">
        <Mountains />
      </div>
      <div className="relative z-10 mx-auto -mt-16 max-w-6xl px-6 pb-24 md:-mt-28 md:pb-32">
        <HeroScreenshot label={text.hero.screenshot} />
      </div>
    </section>
  );
}

type PrincipleProps = {
  numeral: string;
  eyebrow: string;
  title: string;
  body: string;
  visual: React.ReactNode;
  reverse?: boolean;
};

function Principle({ numeral, eyebrow, title, body, visual, reverse = false }: PrincipleProps) {
  return (
    <section className="border-t border-line/60">
      <div className="mx-auto grid max-w-6xl items-center gap-12 px-6 py-24 md:grid-cols-2 md:gap-16 md:py-32">
        <div className={`min-w-0 ${reverse ? "md:order-2" : ""}`}>
          <div className="flex items-center gap-3 text-sm text-leaf">
            <span className="font-serif text-base">{numeral}</span>
            <span aria-hidden="true" className="h-px w-8 bg-leaf/40" />
            <span>{eyebrow}</span>
          </div>
          <h2 className="mt-5 font-serif text-3xl leading-tight font-normal tracking-tight text-balance md:text-4xl">
            {title}
          </h2>
          <p className="mt-5 text-base leading-7 text-pretty text-muted">{body}</p>
        </div>
        <div className={`min-w-0 ${reverse ? "md:order-1" : ""}`}>{visual}</div>
      </div>
    </section>
  );
}

/**
 * Not every font turns punctuation for vertical text, so use the vertical forms directly: they sit in the
 * top-right of the cell as a written column expects.
 */
const VERTICAL_PUNCTUATION: Record<string, string> = { "，": "︐", "、": "︑", "。": "︒", "；": "︔", "：": "︓" };

function toVerticalPunctuation(text: string): string {
  return text.replace(/[，、。；：]/g, (mark) => VERTICAL_PUNCTUATION[mark] ?? mark);
}

/** In vertical Chinese each clause gets its own column, like lines of a letter; elsewhere the text runs on. */
function Clauses({ text, vertical }: { text: string; vertical: boolean }) {
  if (!vertical) return <>{text}</>;
  return (
    <>
      {toVerticalPunctuation(text)
        .split(/(?<=[︐︔︒])/)
        .map((clause) => (
          <span key={clause} className="md:block">
            {clause.split(/([A-Za-z]{1,3})/).map((part, index) =>
              // Short Latin words such as "AI" stand upright in the column instead of lying on their side.
              index % 2 === 1 ? (
                <span key={part} className="[text-combine-upright:all]">
                  {part}
                </span>
              ) : (
                part
              ),
            )}
          </span>
        ))}
    </>
  );
}

/**
 * The manifesto: why Yishan exists. Text only, so it reads slowly. Chinese is set top to bottom on wide
 * screens, like a letter; the flex column follows the writing mode, so the gaps work either way.
 */
function Manifesto({ text, locale }: { text: Dictionary["manifesto"]; locale: Locale }) {
  const vertical = locale === "zh";
  return (
    <section id="why" className="border-t border-line/60">
      <div className="mx-auto max-w-6xl px-6 py-28 md:py-40">
        <div className={vertical ? "md:mx-auto md:w-fit" : "mx-auto max-w-2xl"}>
          <div className={`flex flex-col gap-8 ${vertical ? "vertical-zh md:h-[38rem] md:gap-10" : ""}`}>
            <h2 className="text-sm font-normal text-leaf">{text.title}</h2>
            <p className="font-serif text-2xl leading-snug text-balance md:text-3xl">
              <Clauses text={text.opening} vertical={vertical} />
            </p>
            {text.paragraphs.map((paragraph) => (
              <p
                key={paragraph}
                className={`font-serif text-lg text-pretty text-muted ${vertical ? "leading-8 md:leading-[2.4]" : "leading-8"}`}
              >
                <Clauses text={paragraph} vertical={vertical} />
              </p>
            ))}
            {vertical ? (
              // 落款: the sign-off ends the letter at the foot of the last column, sealed underneath.
              <div className="flex items-center gap-4 md:self-end md:gap-7">
                <p className="font-serif text-xl text-fg">{text.signoff}</p>
                <Seal label="移山印" />
              </div>
            ) : null}
          </div>
          {vertical ? null : <p className="mt-14 font-serif text-2xl text-fg italic">{text.signoff}</p>}
        </div>
      </div>
    </section>
  );
}

export function LandingPage({ locale }: { locale: Locale }) {
  const text = getDictionary(locale);
  const numerals = locale === "zh" ? ["壹", "贰", "叁", "肆"] : ["I", "II", "III", "IV"];
  return (
    <>
      <SiteHeader locale={locale} path="/" text={text} />
      <main id="main">
        <Hero text={text} />
        <Manifesto text={text.manifesto} locale={locale} />
        <div id="principles">
          <Principle
            numeral={numerals[0]}
            eyebrow={text.local.eyebrow}
            title={text.local.title}
            body={text.local.body}
            visual={<DiffSpecimen text={text.local.specimen} caption={text.local.plate} />}
          />
          <Principle
            numeral={numerals[1]}
            eyebrow={text.careful.eyebrow}
            title={text.careful.title}
            body={text.careful.body}
            visual={<ScopeSpecimen text={text.careful.specimen} caption={text.careful.plate} />}
            reverse
          />
          <Principle
            numeral={numerals[2]}
            eyebrow={text.memory.eyebrow}
            title={text.memory.title}
            body={text.memory.body}
            visual={<MemorySpecimen text={text.memory.specimen} caption={text.memory.plate} />}
          />
          <Principle
            numeral={numerals[3]}
            eyebrow={text.away.eyebrow}
            title={text.away.title}
            body={text.away.body}
            visual={<QuestionSpecimen text={text.away.specimen} caption={text.away.plate} />}
            reverse
          />
        </div>
        <section className="border-t border-line/60">
          <div className="mx-auto max-w-6xl px-6 py-24 text-center md:py-32">
            <h2 className="mx-auto max-w-3xl font-serif text-3xl font-normal tracking-tight text-balance md:text-5xl">
              {text.cta.title}
            </h2>
            <div className="mt-10">
              <Actions text={text} />
            </div>
          </div>
        </section>
      </main>
      <SiteFooter locale={locale} text={text} />
    </>
  );
}

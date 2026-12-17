import Image from "next/image";

/**
 * The hero capture comes in the site's two themes (`public/screens/hero-workspace-{light,dark}.webp`),
 * referenced by path so the static export ships one copy; see .my-context/marketing/landing-redesign-draft.md.
 * CSS shows the one that matches the site theme. Both stay lazy so the hidden one is never fetched (eager
 * loading would load both); fetchPriority still puts the visible one first.
 */
export function HeroScreenshot({ label }: { label: string }) {
  const shared = { alt: label, width: 2880, height: 1620, sizes: "(min-width: 72rem) 69rem, 100vw" };
  const fit = "block h-full w-full object-cover object-top";
  return (
    <figure
      data-screenshot-slot="hero-workspace"
      className="overflow-hidden rounded-lg border border-line bg-panel shadow-2xl shadow-shadow/15"
    >
      <div className="aspect-[16/9]">
        <Image
          {...shared}
          src="/screens/hero-workspace-dark.webp"
          fetchPriority="high"
          className={`theme-screen-dark ${fit}`}
        />
        <Image
          {...shared}
          src="/screens/hero-workspace-light.webp"
          fetchPriority="high"
          className={`theme-screen-light ${fit}`}
        />
      </div>
    </figure>
  );
}

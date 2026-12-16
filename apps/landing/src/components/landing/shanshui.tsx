type Band = [top: number, middle: number, bottom: number];

/** Width of one cloud tile in SVG units. A layer holds two tiles and slides by one, so the flow never ends. */
const TILE = 4320;

/**
 * One layer of cloud: soft noise shaped into a horizontal band of the parent's height. The noise is stitched
 * so the tile repeats without a seam; the layer slides left by one tile and starts over, like clouds carried
 * by a steady wind. The filter renders once, and the motion is a CSS transform, so it stays cheap.
 */
export function Cloud({
  id,
  seed,
  band,
  className,
  sparse = false,
}: {
  id: string;
  seed: number;
  band: Band;
  className: string;
  sparse?: boolean;
}) {
  const [top, middle, bottom] = band;
  // Sparse layers keep only the densest part of the noise: separate wisps with clear sky between them.
  const shape = sparse ? "6 0 0 0 -3.3" : "4.4 0 0 0 -1.55";
  return (
    <div className={`cloud absolute inset-y-0 left-0 ${className}`} style={{ aspectRatio: `${TILE * 2} / 400` }}>
      <svg
        aria-hidden="true"
        viewBox={`0 0 ${TILE * 2} 400`}
        preserveAspectRatio="none"
        className="block h-full w-full"
      >
        <defs>
          <filter id={`cloud-${id}`} x="0" y="0" width="100%" height="100%">
            <feTurbulence
              type="fractalNoise"
              baseFrequency="0.0026 0.011"
              numOctaves="5"
              seed={seed}
              stitchTiles="stitch"
              result="noise"
            />
            <feColorMatrix in="noise" values={`0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  ${shape}`} result="shape" />
            <feFlood style={{ floodColor: "var(--color-cloud)" }} />
            <feComposite in2="shape" operator="in" />
          </filter>
          <pattern id={`tile-${id}`} patternUnits="userSpaceOnUse" width={TILE} height="400">
            <rect width={TILE} height="400" filter={`url(#cloud-${id})`} />
          </pattern>
          <linearGradient id={`band-${id}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset={top} stopColor="#fff" stopOpacity="0" />
            <stop offset={middle} stopColor="#fff" stopOpacity="1" />
            <stop offset={bottom} stopColor="#fff" stopOpacity="0" />
          </linearGradient>
          <mask id={`mask-${id}`}>
            <rect width={TILE * 2} height="400" fill={`url(#band-${id})`} />
          </mask>
        </defs>
        <rect width={TILE * 2} height="400" fill={`url(#tile-${id})`} mask={`url(#mask-${id})`} />
      </svg>
    </div>
  );
}

/**
 * Thin wisps that pass in front of the hero's words now and then. Sparse and faint, so the words stay readable.
 */
export function Wisps() {
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
      <Cloud id="wisps" seed={131} band={[0.2, 0.42, 0.66]} className="cloud-wisps" sparse />
    </div>
  );
}

/** The sky above the mountains, behind the hero's words: a faint wash with high clouds passing through. */
export function Sky() {
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
      <div className="absolute inset-0 bg-gradient-to-b from-canvas from-5% via-sky via-45% to-canvas" />
      <Cloud id="sky-high" seed={67} band={[0.02, 0.22, 0.45]} className="cloud-sky-high" />
      <Cloud id="sky-low" seed={89} band={[0.3, 0.55, 0.85]} className="cloud-sky-low" />
    </div>
  );
}

function Ridge({ children }: { children: React.ReactNode }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 1440 400"
      preserveAspectRatio="xMidYMax slice"
      className="absolute inset-0 block h-full w-full"
    >
      {children}
    </svg>
  );
}

/**
 * Distant mountains in ink wash: three ridges that fade into the page, with clouds drifting between and in
 * front of them. Decorative only; colors come from the theme so it works by day and by night.
 */
export function Mountains({ className = "" }: { className?: string }) {
  return (
    <div aria-hidden="true" className={`pointer-events-none relative h-full w-full overflow-hidden ${className}`}>
      <Ridge>
        <defs>
          <linearGradient id="ridge-far" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="var(--color-ridge-far)" stopOpacity="0.9" />
            <stop offset="0.75" stopColor="var(--color-ridge-far)" stopOpacity="0" />
          </linearGradient>
        </defs>
        <path
          fill="url(#ridge-far)"
          d="M0 250 C 90 215, 170 150, 260 175 S 420 95, 540 140 S 700 60, 820 115 S 1000 160, 1110 120 S 1300 150, 1440 175 L1440 400 L0 400 Z"
        />
        {/* Two birds, far off. */}
        <g fill="none" stroke="var(--color-faint)" strokeWidth="1.4" strokeLinecap="round" opacity="0.7">
          <path d="M1088 92 q 7 -6 14 0 q 7 -6 14 0" />
          <path d="M1124 112 q 5 -4 10 0 q 5 -4 10 0" />
        </g>
      </Ridge>
      <Cloud id="high" seed={41} band={[0.05, 0.21, 0.4]} className="cloud-high" />
      <Cloud id="far" seed={3} band={[0.15, 0.4, 0.65]} className="cloud-far" />
      <Ridge>
        <defs>
          <linearGradient id="ridge-mid" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="var(--color-ridge-near)" stopOpacity="0.7" />
            <stop offset="0.8" stopColor="var(--color-ridge-near)" stopOpacity="0" />
          </linearGradient>
        </defs>
        <path
          fill="url(#ridge-mid)"
          d="M0 300 C 140 255, 250 280, 370 240 S 590 215, 720 262 S 930 205, 1070 236 S 1290 288, 1440 252 L1440 400 L0 400 Z"
        />
      </Ridge>
      <Cloud id="mid" seed={11} band={[0.44, 0.65, 0.88]} className="cloud-mid" />
      <Ridge>
        <defs>
          <linearGradient id="ridge-near" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="var(--color-ridge-near)" stopOpacity="1" />
            <stop offset="1" stopColor="var(--color-canvas)" stopOpacity="1" />
          </linearGradient>
        </defs>
        <path
          fill="url(#ridge-near)"
          d="M0 352 C 190 318, 330 348, 510 330 S 820 352, 1000 326 S 1300 360, 1440 338 L1440 400 L0 400 Z"
        />
      </Ridge>
      <Cloud id="near" seed={23} band={[0.68, 0.85, 1]} className="cloud-near" />
    </div>
  );
}

/**
 * The red seal that signs the manifesto, used once a page. 移山 in seal-carving script, cut white into red
 * (a 白文 seal) and read right to left: 移 on the right, 山 on the left. Drawn rather than set in a font, since
 * no open seal-script font is clearly licensed; a light displacement wears the edges like a real impression.
 */
export function Seal({ label, size = 48 }: { label: string; size?: number }) {
  return (
    <svg role="img" aria-label={label} viewBox="0 0 100 100" width={size} height={size} className="shrink-0">
      <defs>
        <filter id="seal-wear" x="-5%" y="-5%" width="110%" height="110%">
          <feTurbulence type="fractalNoise" baseFrequency="0.08" numOctaves="2" seed="7" result="noise" />
          <feDisplacementMap in="SourceGraphic" in2="noise" scale="3.2" />
        </filter>
        <filter id="seal-speckle">
          <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="1" seed="3" />
          <feColorMatrix values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 16 -11.2" />
          <feComposite in="SourceGraphic" operator="in" />
        </filter>
      </defs>
      <g filter="url(#seal-wear)">
        <rect x="4" y="4" width="92" height="92" rx="3" fill="var(--color-seal)" />
        <g fill="none" stroke="var(--color-canvas)" strokeWidth="5.5" strokeLinecap="square" strokeLinejoin="miter">
          {/* 山 */}
          <path d="M15 34 V83 H43 V34 M29 83 V15" />
          {/* 移: 禾 on the left */}
          <path d="M60 14 V88 M60 15 L54 22 M53 33 Q53 42 60 42 Q67 42 67 33 M53 72 Q53 61 60 61 Q67 61 67 72" />
          {/* 移: 多 on the right, two 夕 stacked */}
          <path d="M73 15 H87 V38 Q87 46 72 47 M77 24 L83 30 M73 53 H87 V76 Q87 85 72 86 M77 62 L83 68" />
        </g>
      </g>
      <rect x="4" y="4" width="92" height="92" fill="var(--color-canvas)" filter="url(#seal-speckle)" opacity="0.55" />
    </svg>
  );
}

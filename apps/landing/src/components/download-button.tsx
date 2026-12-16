"use client";

import { useEffect, useId, useRef, useState } from "react";
import type { Dictionary } from "@/i18n";

const RELEASES_URL = "https://github.com/yishan-io/yishan-mono/releases/latest";
const RELEASE_API_URL = "https://api.github.com/repos/yishan-io/yishan-mono/releases/latest";

type OptionKey = keyof Dictionary["download"]["options"];
type Platform = "mac" | "linux" | "other";

const assetPatterns: Record<OptionKey, RegExp> = {
  macArm: /arm64\.dmg$/,
  macIntel: /x64\.dmg$/,
  linuxAppImage: /\.AppImage$/,
  linuxDeb: /\.deb$/,
  linuxRpm: /\.rpm$/,
};

const optionOrder: OptionKey[] = ["macArm", "macIntel", "linuxAppImage", "linuxDeb", "linuxRpm"];

const primaryOption: Record<Platform, OptionKey | null> = {
  mac: "macArm",
  linux: "linuxAppImage",
  other: null,
};

type Release = { version: string; urls: Partial<Record<OptionKey, string>> };

// One request for every button on the page.
let releasePromise: Promise<Release | null> | null = null;

function fetchLatestRelease(): Promise<Release | null> {
  releasePromise ??= fetch(RELEASE_API_URL)
    .then((res) => (res.ok ? res.json() : null))
    .then((data: { tag_name: string; assets: { name: string; browser_download_url: string }[] } | null) => {
      if (!data) return null;
      const urls: Release["urls"] = {};
      for (const key of optionOrder) {
        const asset = data.assets.find((a) => assetPatterns[key].test(a.name));
        if (asset) urls[key] = asset.browser_download_url;
      }
      return { version: data.tag_name.replace(/^desktop-v|^v/, ""), urls };
    })
    .catch(() => null);
  return releasePromise;
}

function detectPlatform(): Platform {
  const ua = `${navigator.userAgent} ${navigator.platform}`.toLowerCase();
  if (ua.includes("mac")) return "mac";
  if (ua.includes("linux") && !ua.includes("android")) return "linux";
  return "other";
}

export function DownloadButton({ text }: { text: Dictionary["download"] }) {
  const [platform, setPlatform] = useState<Platform>("other");
  const [release, setRelease] = useState<Release | null>(null);
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const menuId = useId();

  useEffect(() => {
    setPlatform(detectPlatform());
    fetchLatestRelease().then(setRelease);
  }, []);

  useEffect(() => {
    if (!open) return;
    const onPointer = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const primaryKey = primaryOption[platform];
  const primaryUrl = (primaryKey && release?.urls[primaryKey]) || RELEASES_URL;
  const label = platform === "mac" ? text.mac : platform === "linux" ? text.linux : text.generic;

  return (
    <div ref={rootRef} className="relative inline-flex">
      <a href={primaryUrl} className="btn btn-primary rounded-r-none">
        <DownloadIcon />
        {label}
        {release ? <span className="opacity-75">v{release.version}</span> : null}
      </a>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={menuId}
        aria-label={text.more}
        onClick={() => setOpen((v) => !v)}
        className="btn btn-primary rounded-l-none border-l border-canvas/20 px-3"
      >
        <ChevronIcon />
      </button>
      {open ? (
        <ul
          id={menuId}
          className="absolute top-full right-0 z-50 mt-2 min-w-56 rounded-lg border border-line bg-raised p-1 shadow-2xl shadow-shadow/30"
        >
          {optionOrder.map((key) => (
            <li key={key}>
              <a
                href={release?.urls[key] ?? RELEASES_URL}
                onClick={() => setOpen(false)}
                className={`flex min-h-11 items-center rounded-lg px-3 text-sm transition hover:bg-hover hover:text-fg ${
                  key === primaryKey ? "text-fg" : "text-muted"
                }`}
              >
                {text.options[key]}
              </a>
            </li>
          ))}
          <li className="mt-1 border-t border-line pt-1">
            <a
              href={RELEASES_URL}
              className="flex min-h-11 items-center rounded-lg px-3 text-sm text-muted transition hover:bg-hover hover:text-fg"
            >
              {text.allReleases}
              {release ? <span className="ml-auto pl-4 text-faint">v{release.version}</span> : null}
            </a>
          </li>
        </ul>
      ) : null}
    </div>
  );
}

function DownloadIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4 fill-current">
      <path d="M12 16l-5-5h3V4h4v7h3l-5 5zm-7 2h14v2H5v-2z" />
    </svg>
  );
}

function ChevronIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4 fill-current">
      <path d="M7 10l5 5 5-5H7z" />
    </svg>
  );
}

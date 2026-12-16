"use client";

/** Key the head script and this button share. Absent means "follow the system". */
const STORAGE_KEY = "theme";

/**
 * Runs in <head> before the page paints, so the page never flashes the wrong theme.
 * It applies the saved choice, else the system setting, and follows system changes
 * until the visitor picks a theme.
 */
export const THEME_SCRIPT = `(function(){try{var k="${STORAGE_KEY}",d=document.documentElement,m=matchMedia("(prefers-color-scheme: light)");function a(){var t=localStorage.getItem(k);d.dataset.theme=t==="light"||t==="dark"?t:m.matches?"light":"dark"}a();m.addEventListener("change",a)}catch(e){}})();`;

export function ThemeToggle({ label }: { label: string }) {
  function toggle() {
    const root = document.documentElement;
    const next = root.dataset.theme === "light" ? "dark" : "light";
    root.dataset.theme = next;
    try {
      localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // Storage can be blocked; the choice then lasts for this page only.
    }
  }

  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={label}
      title={label}
      className="flex h-8 w-8 items-center justify-center rounded-full border border-line text-muted transition hover:text-fg"
    >
      <svg aria-hidden="true" viewBox="0 0 16 16" className="theme-icon-sun h-4 w-4">
        <circle cx="8" cy="8" r="3" fill="none" stroke="currentColor" strokeWidth="1.4" />
        <path
          d="M8 1.5v1.5M8 13v1.5M1.5 8H3M13 8h1.5M3.4 3.4l1.06 1.06M11.54 11.54l1.06 1.06M3.4 12.6l1.06-1.06M11.54 4.46l1.06-1.06"
          stroke="currentColor"
          strokeWidth="1.4"
          strokeLinecap="round"
        />
      </svg>
      <svg aria-hidden="true" viewBox="0 0 16 16" className="theme-icon-moon h-4 w-4">
        <path
          d="M13.5 9.6A5.5 5.5 0 0 1 6.4 2.5a5.5 5.5 0 1 0 7.1 7.1z"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.4"
          strokeLinejoin="round"
        />
      </svg>
    </button>
  );
}

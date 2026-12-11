/** Whether a value is an absolute http(s) URL, the only kind a Local Task's external link accepts. */
export function isExternalUrl(value: string): boolean {
  if (!URL.canParse(value)) return false;
  const url = new URL(value);
  return (url.protocol === "http:" || url.protocol === "https:") && url.host !== "";
}

/** A short label for an external link: its host and path, without the scheme or a trailing slash. */
export function formatExternalUrl(value: string): string {
  if (!URL.canParse(value)) return value;
  const url = new URL(value);
  return `${url.host}${url.pathname === "/" ? "" : url.pathname}${url.search}${url.hash}`;
}

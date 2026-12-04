const compactFormatter = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 });

/** A short token count, such as "2.2K" or "1.5M". */
export function formatTokenCount(count: number): string {
  return compactFormatter.format(Math.max(0, Math.round(count)));
}

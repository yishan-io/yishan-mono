/**
 * What the page may load: its own scripts and nothing else. The diff shows repository content, so no
 * image, frame, form or connection may come from it.
 */
const CONTENT_POLICY = [
  "default-src 'none'",
  "script-src 'self' file: 'unsafe-inline' 'wasm-unsafe-eval'",
  "style-src 'self' file: 'unsafe-inline'",
  "base-uri 'none'",
  "form-action 'none'",
].join("; ");

// The development page is served by Metro, which needs its own connections.
if (process.env.NODE_ENV === "production") {
  const meta = document.createElement("meta");
  meta.httpEquiv = "Content-Security-Policy";
  meta.content = CONTENT_POLICY;
  document.head.append(meta);
}

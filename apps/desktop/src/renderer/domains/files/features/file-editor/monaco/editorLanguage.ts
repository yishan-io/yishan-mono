import { getFileExtension } from "../../../state/fileTypes";

/**
 * Maps file extensions to Monaco Editor language identifiers.
 *
 * Monaco ships with built-in tokenizers for all languages listed here, so no
 * extra language packs need to be imported.
 */
const LANGUAGE_MAP: Record<string, string> = {
  // JavaScript / TypeScript
  js: "javascript",
  jsx: "javascript",
  mjs: "javascript",
  cjs: "javascript",
  ts: "typescript",
  tsx: "typescript",
  mts: "typescript",
  cts: "typescript",

  // HTML
  html: "html",
  htm: "html",

  // CSS
  css: "css",
  scss: "scss",
  sass: "scss",
  less: "less",

  // Data / Config
  json: "json",
  yaml: "yaml",
  yml: "yaml",
  xml: "xml",
  svg: "xml",

  // Markdown
  md: "markdown",
  mdx: "markdown",

  // Python
  py: "python",
  pyi: "python",
  pyw: "python",

  // Rust
  rs: "rust",

  // Go
  go: "go",

  // Java
  java: "java",

  // C / C++
  c: "c",
  h: "c",
  cpp: "cpp",
  cc: "cpp",
  cxx: "cpp",
  hpp: "cpp",
  hxx: "cpp",

  // SQL
  sql: "sql",

  // PHP
  php: "php",

  // WebAssembly Text
  wat: "wasm",
  wast: "wasm",

  // Vue (Monaco doesn't have a built-in Vue mode; fall back to HTML)
  vue: "html",

  // Angular (fall back to HTML)
  ng: "html",

  // Shell
  sh: "shell",
  bash: "shell",
  zsh: "shell",

  // Ruby
  rb: "ruby",

  // Swift
  swift: "swift",

  // Kotlin
  kt: "kotlin",
  kts: "kotlin",

  // Dockerfile
  dockerfile: "dockerfile",

  // GraphQL
  graphql: "graphql",
  gql: "graphql",

  // Mermaid
  mmd: "mermaid",
  mermaid: "mermaid",
};

/**
 * Returns the Monaco language identifier for the given file path,
 * or `null` when no language mapping is available (graceful fallback).
 */
export function getLanguageId(path: string): string | null {
  const ext = getFileExtension(path);
  return LANGUAGE_MAP[ext] ?? null;
}

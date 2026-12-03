/**
 * Extracts the file extension (lowercase, without dot) from a path.
 * Handles both forward-slash (Unix) and backslash (Windows) separators.
 * Returns an empty string when no extension is found.
 */
export function getFileExtension(path: string): string {
  const separatorIndex = Math.max(path.lastIndexOf("/"), path.lastIndexOf("\\"));
  const filename = separatorIndex >= 0 ? path.slice(separatorIndex + 1) : path;
  const dotIndex = filename.lastIndexOf(".");
  if (dotIndex <= 0) {
    return "";
  }
  return filename.slice(dotIndex + 1).toLowerCase();
}

/** Set of file extensions recognized as Markdown formats. */
const MARKDOWN_EXTENSIONS = new Set(["md", "mdx"]);

/** Returns true when the given file path refers to a Markdown file. */
export function isMarkdownFile(path: string): boolean {
  const ext = getFileExtension(path);
  return MARKDOWN_EXTENSIONS.has(ext);
}

/** Set of file extensions recognized as previewable image formats. */
const IMAGE_EXTENSIONS = new Set(["png", "jpg", "jpeg", "gif", "svg", "webp", "bmp", "ico", "avif"]);

/** Returns true when the given file path refers to a previewable image format. */
export function isImageFile(path: string): boolean {
  const ext = getFileExtension(path);
  return IMAGE_EXTENSIONS.has(ext);
}

/** Set of file extensions recognized as playable video formats. */
const VIDEO_EXTENSIONS = new Set(["mp4", "mov", "mkv", "webm", "avi", "wmv", "flv", "m4v"]);

/** Returns true when the given file path refers to a playable video format. */
export function isVideoFile(path: string): boolean {
  const ext = getFileExtension(path);
  return VIDEO_EXTENSIONS.has(ext);
}

/** Set of file extensions recognized as playable audio formats. */
const AUDIO_EXTENSIONS = new Set(["mp3", "wav", "flac", "aac", "ogg", "wma", "m4a", "opus"]);

/** Returns true when the given file path refers to a playable audio format. */
export function isAudioFile(path: string): boolean {
  const ext = getFileExtension(path);
  return AUDIO_EXTENSIONS.has(ext);
}

/** Set of file extensions recognized as excalidraw files. */
const EXCALIDRAW_EXTENSIONS = new Set(["excalidraw"]);

/** Returns true when the given file path refers to an excalidraw file. */
export function isExcalidrawFile(path: string): boolean {
  const ext = getFileExtension(path);
  return EXCALIDRAW_EXTENSIONS.has(ext);
}

/**
 * Set of file extensions that should open in an unsupported file view.
 *
 * We keep this as a broad binary/non-text extension list so common large/binary
 * assets do not open as broken text tabs.
 */
const UNSUPPORTED_FILE_TAB_EXTENSIONS = new Set([
  // Databases
  "sqlite",
  "sqlite3",
  "db",
  "mdb",
  "accdb",
  "parquet",
  "feather",
  "orc",

  // Archives / packages
  "zip",
  "tar",
  "gz",
  "tgz",
  "bz2",
  "xz",
  "7z",
  "rar",
  "iso",
  "dmg",

  // Documents / binaries
  "pdf",
  "doc",
  "docx",
  "xls",
  "xlsx",
  "ppt",
  "pptx",

  // Compiled / executable
  "exe",
  "dll",
  "so",
  "dylib",
  "o",
  "obj",
  "a",
  "lib",
  "class",
  "jar",
  "war",
  "ear",
  "wasm",

  // Media (non-image, non-playable)
]);

/** Returns true when the given file path should open in the unsupported file view. */
export function isUnsupportedFileTab(path: string): boolean {
  const ext = getFileExtension(path);
  return UNSUPPORTED_FILE_TAB_EXTENSIONS.has(ext);
}

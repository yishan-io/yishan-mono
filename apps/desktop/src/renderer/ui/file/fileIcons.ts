import type { IconType } from "react-icons";
import {
  LuFile,
  LuFileArchive,
  LuFileAudio,
  LuFileCode,
  LuFileCog,
  LuFileImage,
  LuFileJson,
  LuFileLock,
  LuFileSpreadsheet,
  LuFileTerminal,
  LuFileText,
  LuFileType,
  LuFileVideo,
  LuFolder,
  LuFolderDot,
  LuFolderOpen,
  LuFolderOpenDot,
} from "react-icons/lu";

/**
 * File and folder icons are single-color line glyphs, like every other icon in the app: a folder is a folder, a file
 * shows only its broad kind (code, text, data, config, image…). The name beside it says the rest.
 */

/** Folders that hold a task's context: a folder with a dot, so they stand out among plain ones. */
const CONTEXT_FOLDER_NAMES = new Set([".my-context", ".dev-context", ".context"]);

const CODE_EXTENSIONS = [
  "ts",
  "tsx",
  "js",
  "jsx",
  "mjs",
  "cjs",
  "go",
  "rs",
  "py",
  "rb",
  "java",
  "kt",
  "kts",
  "swift",
  "c",
  "h",
  "cc",
  "cpp",
  "hpp",
  "cs",
  "php",
  "scala",
  "lua",
  "dart",
  "ex",
  "exs",
  "erl",
  "hs",
  "clj",
  "vue",
  "svelte",
  "astro",
  "html",
  "htm",
  "css",
  "scss",
  "sass",
  "less",
  "sql",
  "graphql",
  "gql",
  "proto",
  "zig",
  "nim",
  "r",
  "m",
  "mm",
  "tex",
];
const TEXT_EXTENSIONS = ["md", "mdx", "markdown", "txt", "rst", "adoc", "org", "log", "rtf", "doc", "docx", "pdf"];
const DATA_EXTENSIONS = ["json", "jsonc", "json5", "geojson", "ndjson"];
const CONFIG_EXTENSIONS = [
  "yaml",
  "yml",
  "toml",
  "ini",
  "cfg",
  "conf",
  "env",
  "properties",
  "xml",
  "plist",
  "mod",
  "sum",
];
const IMAGE_EXTENSIONS = ["png", "jpg", "jpeg", "gif", "webp", "svg", "ico", "bmp", "tif", "tiff", "avif", "heic"];
const SHEET_EXTENSIONS = ["csv", "tsv", "xls", "xlsx", "numbers"];
const SHELL_EXTENSIONS = ["sh", "bash", "zsh", "fish", "ps1", "bat", "cmd"];
const ARCHIVE_EXTENSIONS = ["zip", "tar", "gz", "tgz", "bz2", "xz", "7z", "rar", "dmg", "jar"];
const VIDEO_EXTENSIONS = ["mp4", "mov", "webm", "mkv", "avi", "m4v"];
const AUDIO_EXTENSIONS = ["mp3", "wav", "ogg", "flac", "m4a", "aac"];
const FONT_EXTENSIONS = ["ttf", "otf", "woff", "woff2"];
const LOCK_EXTENSIONS = ["lock", "lockb"];

const ICON_BY_EXTENSION = new Map<string, IconType>([
  ...CODE_EXTENSIONS.map((extension) => [extension, LuFileCode] as const),
  ...TEXT_EXTENSIONS.map((extension) => [extension, LuFileText] as const),
  ...DATA_EXTENSIONS.map((extension) => [extension, LuFileJson] as const),
  ...CONFIG_EXTENSIONS.map((extension) => [extension, LuFileCog] as const),
  ...IMAGE_EXTENSIONS.map((extension) => [extension, LuFileImage] as const),
  ...SHEET_EXTENSIONS.map((extension) => [extension, LuFileSpreadsheet] as const),
  ...SHELL_EXTENSIONS.map((extension) => [extension, LuFileTerminal] as const),
  ...ARCHIVE_EXTENSIONS.map((extension) => [extension, LuFileArchive] as const),
  ...VIDEO_EXTENSIONS.map((extension) => [extension, LuFileVideo] as const),
  ...AUDIO_EXTENSIONS.map((extension) => [extension, LuFileAudio] as const),
  ...FONT_EXTENSIONS.map((extension) => [extension, LuFileType] as const),
  ...LOCK_EXTENSIONS.map((extension) => [extension, LuFileLock] as const),
]);

/** Whole names whose extension says nothing (or that have none): settings files and build files. */
const ICON_BY_NAME = new Map<string, IconType>([
  ["dockerfile", LuFileCog],
  ["makefile", LuFileCog],
  ["justfile", LuFileCog],
  ["procfile", LuFileCog],
  ["license", LuFileText],
  ["readme", LuFileText],
  ["changelog", LuFileText],
  ["package-lock.json", LuFileLock],
  ["tsconfig.json", LuFileCog],
]);

function fileNameOf(path: string): string {
  const normalizedPath = path.replace(/\\/g, "/");
  return normalizedPath.split("/").pop() ?? normalizedPath;
}

function fileIconFor(fileName: string): IconType {
  const lowerName = fileName.toLowerCase();
  const byName = ICON_BY_NAME.get(lowerName);
  if (byName) return byName;
  // A dotfile (.gitignore, .env, .editorconfig) is a setting.
  if (lowerName.startsWith(".") && lowerName.indexOf(".", 1) === -1) return LuFileCog;
  const extension = lowerName.includes(".") ? lowerName.slice(lowerName.lastIndexOf(".") + 1) : "";
  return ICON_BY_EXTENSION.get(extension) ?? ICON_BY_NAME.get(lowerName.split(".")[0] ?? "") ?? LuFile;
}

/** The line icon for one file-tree, quick-open, tab or attachment path. */
export function getFileIcon(path: string, isFolder: boolean, isExpanded = false): IconType {
  const fileName = fileNameOf(path);
  if (!isFolder) return fileIconFor(fileName);
  if (CONTEXT_FOLDER_NAMES.has(fileName.toLowerCase())) return isExpanded ? LuFolderOpenDot : LuFolderDot;
  return isExpanded ? LuFolderOpen : LuFolder;
}

import { getDesktopHostBridge } from "@renderer/transport/host/bridge";
import { extractPathsFromClipboardText } from "@shared/fileClipboardPaths";
import type { EntryPayload } from "../../../mutations/entryMutations";

/** An entry of the tree that was copied or cut. */
export type TreeClipboard = {
  mode: "copy" | "move";
  path: string;
  /** The files on the system clipboard when the entry was copied; null when unknown. */
  systemPaths: string[] | null;
};

export type PasteSource =
  | { kind: "tree"; mode: "copy" | "move"; path: string }
  | { kind: "paths"; paths: string[] }
  | { kind: "payloads"; payloads: EntryPayload[] };

/** The files on the system clipboard; null when it cannot be read. */
export async function readSystemPaths(): Promise<string[] | null> {
  try {
    const outcome = await getDesktopHostBridge().clipboard.readFiles();
    if (outcome.kind === "success") return outcome.sourcePaths;
    return outcome.kind === "supported" || outcome.kind === "empty" ? [] : null;
  } catch (error) {
    console.warn("Failed to read the files on the system clipboard", error);
    return null;
  }
}

/** What to paste: a cut entry, newer files on the system clipboard, or a copied entry. Null when there is nothing. */
export async function readPasteSource(clipboard: TreeClipboard | null): Promise<PasteSource | null> {
  if (clipboard?.mode === "move") return { kind: "tree", mode: "move", path: clipboard.path };

  const { paths, failure } = await readClipboardPaths();
  if (clipboard) {
    // Other files on the system clipboard than when the entry was copied: they were copied later.
    const isNewer = paths.length > 0 && clipboard.systemPaths && !isSameSet(paths, clipboard.systemPaths);
    return isNewer ? { kind: "paths", paths } : { kind: "tree", mode: "copy", path: clipboard.path };
  }

  if (paths.length > 0) return { kind: "paths", paths };
  const payloads = await readClipboardPayloads();
  if (payloads.length > 0) return { kind: "payloads", payloads };
  if (failure) throw new Error(failure);
  return null;
}

function isSameSet(left: string[], right: string[]): boolean {
  const normalize = (path: string) => path.trim().replace(/\\/g, "/");
  const rightSet = new Set(right.map(normalize));
  const leftSet = new Set(left.map(normalize));
  return leftSet.size === rightSet.size && [...leftSet].every((path) => rightSet.has(path));
}

/** The files on the clipboard, asked from the system first and from the browser's clipboard otherwise. */
async function readClipboardPaths(): Promise<{ paths: string[]; failure?: string }> {
  let failure: string | undefined;
  try {
    const outcome = await getDesktopHostBridge().clipboard.readFiles();
    if (outcome.kind === "success" && outcome.sourcePaths.length > 0) return { paths: outcome.sourcePaths };
    if (outcome.kind === "permission-denied" || outcome.kind === "parse-failed") failure = outcome.message;
  } catch (error) {
    console.warn("Failed to read the files on the system clipboard", error);
  }

  const paths = new Set<string>();
  for (const item of await readClipboardItems()) {
    for (const type of item.types) {
      if (!/^text\/|uri|file-url|utf8-plain-text/i.test(type)) continue;
      const text = await (await item.getType(type)).text();
      for (const path of extractPathsFromClipboardText(text)) paths.add(path);
    }
  }

  if (paths.size === 0) {
    const text = (await navigator.clipboard?.readText?.().catch(() => "")) ?? "";
    for (const path of extractPathsFromClipboardText(text)) paths.add(path);
  }
  return { paths: [...paths], failure };
}

/** Images and PDFs on the clipboard that are not files. */
async function readClipboardPayloads(): Promise<EntryPayload[]> {
  const payloads: EntryPayload[] = [];
  for (const item of await readClipboardItems()) {
    for (const type of item.types) {
      if (!/^image\/|^application\/pdf$/i.test(type)) continue;
      const blob = await item.getType(type);
      if (blob.size === 0) continue;
      payloads.push({
        name: `pasted-${payloads.length + 1}.${getExtension(blob.type || type)}`,
        contentBase64: toBase64(await blob.arrayBuffer()),
      });
    }
  }
  return payloads;
}

async function readClipboardItems(): Promise<ClipboardItem[]> {
  try {
    return (await navigator.clipboard?.read?.()) ?? [];
  } catch (error) {
    console.warn("Failed to read clipboard items", error);
    return [];
  }
}

function getExtension(mimeType: string): string {
  const subtype = mimeType.toLowerCase().split("/")[1] ?? "";
  if (subtype === "jpeg") return "jpg";
  if (subtype === "svg+xml") return "svg";
  return subtype.replace(/[^a-z0-9]/g, "") || "bin";
}

function toBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = "";
  for (let index = 0; index < bytes.length; index += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(index, index + chunkSize));
  }
  return btoa(binary);
}

import { constants, copyFile, cp, lstat, mkdir, realpath, stat, writeFile } from "node:fs/promises";
import { basename, dirname, join, parse } from "node:path";
import { getErrorMessage } from "../../shared/errors/getErrorMessage";

/** Resolves a filesystem path, retaining the input when the path cannot be resolved. */
export async function resolveRealPath(path: string) {
  const requestedPath = String(path ?? "").trim();
  if (!requestedPath) return { path: "" };
  try {
    return { path: await realpath(requestedPath) };
  } catch {
    return { path: requestedPath };
  }
}

async function exists(path: string): Promise<boolean> {
  try {
    await lstat(path);
    return true;
  } catch {
    return false;
  }
}

/** The path itself, or its first numbered variant that is free: a.ts, a-1.ts, a-2.ts. */
async function findFreePath(path: string): Promise<string> {
  const { dir, name, ext } = parse(path);
  let candidate = path;
  for (let index = 1; await exists(candidate); index += 1) candidate = join(dir, `${name}-${index}${ext}`);
  return candidate;
}

/** Copies files and directories into the destination directory; a taken name gets a number. */
export async function copyFiles(input: { sourcePaths?: string[]; destinationDirectory?: string }) {
  try {
    const sourcePaths = Array.isArray(input?.sourcePaths) ? input.sourcePaths : [];
    const destinationDirectory = String(input?.destinationDirectory ?? "");
    if (!sourcePaths.length) return { ok: false as const, error: "sourcePaths is required" };
    if (!destinationDirectory) return { ok: false as const, error: "destinationDirectory is required" };
    await mkdir(destinationDirectory, { recursive: true });
    const copiedPaths: string[] = [];
    for (const sourcePath of sourcePaths) {
      const destinationPath = await findFreePath(join(destinationDirectory, basename(sourcePath)));
      if ((await stat(sourcePath)).isDirectory())
        await cp(sourcePath, destinationPath, { recursive: true, force: false, errorOnExist: true });
      else await copyFile(sourcePath, destinationPath, constants.COPYFILE_EXCL);
      copiedPaths.push(destinationPath);
    }
    return { ok: true as const, copiedPaths };
  } catch (error: unknown) {
    return { ok: false as const, error: getErrorMessage(error) };
  }
}

/** Writes a base64 payload to an absolute file path; a taken name gets a number. */
export async function writeFileBase64(input: { absolutePath?: string; contentBase64?: string }) {
  try {
    const absolutePath = String(input?.absolutePath ?? "");
    const contentBase64 = String(input?.contentBase64 ?? "");
    if (!absolutePath) return { ok: false as const, error: "absolutePath is required" };
    if (!contentBase64) return { ok: false as const, error: "contentBase64 is required" };
    await mkdir(dirname(absolutePath), { recursive: true });
    const writtenPath = await findFreePath(absolutePath);
    await writeFile(writtenPath, Buffer.from(contentBase64, "base64"), { flag: "wx" });
    return { ok: true as const, writtenPath };
  } catch (error: unknown) {
    return { ok: false as const, error: getErrorMessage(error) };
  }
}

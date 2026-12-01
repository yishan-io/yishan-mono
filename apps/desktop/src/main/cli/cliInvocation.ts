import { existsSync } from "node:fs";
import { delimiter, resolve } from "node:path";
import { resolveCliProfileName } from "../daemon/daemonEndpoint";
import { isDevMode } from "../runtime/environment";
import { type CommandResult, runCommand } from "../runtime/process";

export type CliCommandResult = CommandResult;
export type CliCommandRunner = (args: string[]) => Promise<CliCommandResult>;
type Invocation = { executablePath: string; prefixArgs: string[]; cwd?: string };

const cliCommandTimeoutMs = 30_000;

/** Returns the first existing candidate path. */
export function firstExistingPath(candidates: Array<string | undefined>): string | undefined {
  return candidates.find((candidate) => Boolean(candidate?.trim() && existsSync(candidate.trim())))?.trim();
}

function resolveDevCliDir(): string | undefined {
  return firstExistingPath([
    process.env.YISHAN_CLI_DEV_DIR,
    resolve(process.cwd(), "..", "cli"),
    resolve(process.cwd(), "apps", "cli"),
    resolve(process.cwd(), "..", "apps", "cli"),
    resolve(process.cwd(), "..", "..", "apps", "cli"),
  ]);
}

/** Resolves the executable and arguments used to invoke the yishan CLI. */
export function resolveCliInvocation(): Invocation {
  const explicit = process.env.YISHAN_CLI_PATH?.trim();
  if (explicit) return { executablePath: explicit, prefixArgs: [] };
  if (isDevMode()) return { executablePath: "go", prefixArgs: ["run", "."], cwd: resolveDevCliDir() };
  const binary = process.platform === "win32" ? "yishan.exe" : "yishan";
  const bundled = process.resourcesPath;
  const externalPathCandidates = (process.env.PATH || "")
    .split(delimiter)
    .map((dir) => dir && resolve(dir, binary))
    .filter((path) => !path.startsWith(bundled));
  const home = process.env.HOME || process.env.USERPROFILE || "";
  const commonExternalCandidates =
    process.platform === "win32"
      ? [resolve(home, "AppData", "Local", "Yishan", "bin", binary), resolve(home, ".local", "bin", binary)]
      : [resolve(home, ".local", "bin", binary), `/usr/local/bin/${binary}`, `/opt/homebrew/bin/${binary}`];
  const externalCli = firstExistingPath([...externalPathCandidates, ...commonExternalCandidates]);
  if (externalCli) return { executablePath: externalCli, prefixArgs: [] };
  const bundledPath = resolve(bundled, binary);
  return existsSync(bundledPath)
    ? { executablePath: bundledPath, prefixArgs: [] }
    : { executablePath: "go", prefixArgs: ["run", "."], cwd: resolveDevCliDir() };
}

/** Global flags that select the active CLI profile. */
export function buildProfileArgs(): string[] {
  return ["--profile", resolveCliProfileName()];
}

/** Runs one CLI command and captures output; pass `timeoutMs: 0` for interactive commands such as login. */
export async function runCliCommand(args: string[], timeoutMs = cliCommandTimeoutMs): Promise<CliCommandResult> {
  const invocation = resolveCliInvocation();
  return await runCommand([invocation.executablePath, ...invocation.prefixArgs, ...args], {
    cwd: invocation.cwd,
    timeoutMs,
  });
}

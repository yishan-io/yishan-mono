import { type ChildProcess, spawn } from "node:child_process";
import { getErrorMessage } from "../../shared/errors/getErrorMessage";

export type CommandResult = { exitCode: number | null; stdout: string; stderr: string; error?: string };

export function delay(ms: number): Promise<void> {
  return new Promise((resolveDelay) => setTimeout(resolveDelay, ms));
}

/** Sends SIGTERM, then SIGKILL after `graceMs`; resolves once the child exits or the kill wait elapses. */
export async function terminateChildProcess(child: ChildProcess, graceMs: number, forceKillWaitMs = 1_000) {
  const waitForExit = new Promise<void>((resolveExit) => {
    child.once("exit", () => resolveExit());
  });
  const isWindows = process.platform === "win32";
  child.kill(isWindows ? undefined : "SIGTERM");
  const exited = await Promise.race([waitForExit.then(() => true), delay(graceMs).then(() => false)]);
  if (exited) return;
  child.kill(isWindows ? undefined : "SIGKILL");
  await Promise.race([waitForExit, delay(forceKillWaitMs)]);
}

/** Sends `signal` to every process in the group led by `pid`; returns false once the group is gone. */
export function signalProcessGroup(pid: number, signal: NodeJS.Signals | 0): boolean {
  try {
    process.kill(-pid, signal);
    return true;
  } catch {
    return false;
  }
}

/**
 * Sends SIGTERM to the process group led by `pid` (a child spawned with `detached: true`), then
 * SIGKILL after `graceMs`. Resolves once no process is left in the group or the kill wait elapses.
 * POSIX only.
 */
export async function terminateProcessGroup(pid: number, graceMs: number, forceKillWaitMs = 1_000, pollMs = 100) {
  const waitForGroupExit = async (timeoutMs: number) => {
    const deadline = Date.now() + timeoutMs;
    while (signalProcessGroup(pid, 0)) {
      if (Date.now() >= deadline) return false;
      await delay(pollMs);
    }
    return true;
  };

  if (!signalProcessGroup(pid, "SIGTERM")) return;
  if (await waitForGroupExit(graceMs)) return;
  signalProcessGroup(pid, "SIGKILL");
  await waitForGroupExit(forceKillWaitMs);
}

/**
 * Runs one command to completion and captures its output. Never rejects: spawn failures and
 * timeouts are reported through `error` with a null exit code.
 */
export function runCommand(
  command: string[],
  options: { cwd?: string; env?: NodeJS.ProcessEnv; timeoutMs?: number } = {},
): Promise<CommandResult> {
  const [executable, ...args] = command;
  if (!executable) return Promise.resolve({ exitCode: null, stdout: "", stderr: "", error: "missing executable" });

  return new Promise((resolveResult) => {
    let stdout = "";
    let stderr = "";
    let settled = false;
    let timedOut = false;
    let timer: NodeJS.Timeout | undefined;
    const complete = (result: Omit<CommandResult, "stdout" | "stderr">) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolveResult({ ...result, stdout, stderr });
    };

    let child: ChildProcess;
    try {
      child = spawn(executable, args, {
        stdio: ["ignore", "pipe", "pipe"],
        env: options.env ?? process.env,
        cwd: options.cwd,
      });
    } catch (error: unknown) {
      complete({ exitCode: null, error: getErrorMessage(error) });
      return;
    }

    child.stdout?.setEncoding("utf8");
    child.stderr?.setEncoding("utf8");
    child.stdout?.on("data", (chunk: string) => {
      stdout += chunk;
    });
    child.stderr?.on("data", (chunk: string) => {
      stderr += chunk;
    });
    child.once("error", (error) => complete({ exitCode: null, error: getErrorMessage(error) }));
    const timeoutError = () => ({ exitCode: null, error: `Command timed out after ${options.timeoutMs}ms` });
    child.once("close", (exitCode) => complete(timedOut ? timeoutError() : { exitCode }));

    if (options.timeoutMs) {
      timer = setTimeout(() => {
        timedOut = true;
        void terminateChildProcess(child, 1_000).finally(() => complete(timeoutError()));
      }, options.timeoutMs);
    }
  });
}

/** Returns stdout when the command exits with code 0, otherwise an empty string. */
export async function readCommandOutput(command: string[]): Promise<string> {
  const result = await runCommand(command);
  return result.exitCode === 0 ? result.stdout : "";
}

/** Returns the command's exit code, or null when it could not be launched. */
export async function commandExitCode(command: string[]): Promise<number | null> {
  return (await runCommand(command)).exitCode;
}

import type { AuthLoginResult, AuthStatusResult } from "../../shared/contracts/desktopBridge/auth";
import { type CliCommandRunner, buildProfileArgs, runCliCommand } from "../cli/cliInvocation";
import { isDevMode } from "../runtime/environment";

/** Runs auth commands against the active profile; in development they target the local API. No timeout: login waits for the browser flow. */
function runAuthCommand(args: string[]) {
  const devApiArgs = isDevMode()
    ? ["--api-base-url", process.env.VITE_API_BASE_URL?.trim() || "http://localhost:8787"]
    : [];
  return runCliCommand([...buildProfileArgs(), ...devApiArgs, ...args], 0);
}

function parseAuthStatusPayload(stdout: string): AuthStatusResult {
  const trimmed = stdout.trim();
  if (!trimmed) {
    return { authenticated: false, error: "CLI whoami returned an empty response" };
  }

  let payload: unknown;
  try {
    payload = JSON.parse(trimmed);
  } catch {
    return { authenticated: false, error: "CLI whoami response is not valid JSON" };
  }

  if (!payload || typeof payload !== "object") {
    return { authenticated: false, error: "CLI whoami response has an invalid shape" };
  }

  const candidate = payload as {
    authenticated?: unknown;
    isAuthenticated?: unknown;
    loggedIn?: unknown;
    expiresAt?: unknown;
    accessTokenExpiresAt?: unknown;
  };

  const authenticated =
    typeof candidate.authenticated === "boolean"
      ? candidate.authenticated
      : typeof candidate.isAuthenticated === "boolean"
        ? candidate.isAuthenticated
        : typeof candidate.loggedIn === "boolean"
          ? candidate.loggedIn
          : true;

  const expiresAtCandidate =
    typeof candidate.expiresAt === "string"
      ? candidate.expiresAt
      : typeof candidate.accessTokenExpiresAt === "string"
        ? candidate.accessTokenExpiresAt
        : undefined;

  return {
    authenticated,
    expiresAt: expiresAtCandidate,
  };
}

export async function login(options?: { run?: CliCommandRunner }): Promise<AuthLoginResult> {
  const run = options?.run ?? runAuthCommand;
  const currentStatus = await getAuthStatus({ run });
  if (currentStatus.authenticated) {
    return { authenticated: true, skipped: true };
  }

  const loginResult = await run(["login"]);
  if (loginResult.error) {
    return { authenticated: false, skipped: false, error: loginResult.error };
  }

  if (loginResult.exitCode !== 0) {
    return {
      authenticated: false,
      skipped: false,
      error: loginResult.stderr.trim() || "CLI login command failed",
    };
  }

  const statusAfterLogin = await getAuthStatus({ run });
  if (!statusAfterLogin.authenticated) {
    return {
      authenticated: false,
      skipped: false,
      error: statusAfterLogin.error || "CLI login completed but auth status is still signed out",
    };
  }

  return { authenticated: true, skipped: false };
}

export async function getAuthStatus(options?: { run?: CliCommandRunner }): Promise<AuthStatusResult> {
  const run = options?.run ?? runAuthCommand;
  const result = await run(["whoami"]);

  if (result.error) {
    return { authenticated: false, error: result.error };
  }

  if (result.exitCode !== 0) {
    return { authenticated: false };
  }

  return parseAuthStatusPayload(result.stdout);
}

import { daemonClient } from "@renderer/transport/daemon";

const DEFAULT_REMOTE_API_BASE_URL = "https://api.yishan.io";
const DEFAULT_DEV_REMOTE_API_BASE_URL = "http://localhost:8787";

// ---------------------------------------------------------------------------
// Auth-expired event bus
// ---------------------------------------------------------------------------

type AuthExpiredListener = () => void;
const authExpiredListeners = new Set<AuthExpiredListener>();

export function onAuthExpired(listener: AuthExpiredListener): () => void {
  authExpiredListeners.add(listener);
  return () => {
    authExpiredListeners.delete(listener);
  };
}

let authExpiredEmitted = false;

function emitAuthExpired(): void {
  if (authExpiredEmitted) {
    return;
  }

  authExpiredEmitted = true;

  for (const listener of authExpiredListeners) {
    try {
      listener();
    } catch {
      // best-effort delivery; do not block remaining listeners
    }
  }
}

export function resetAuthExpiredState(): void {
  authExpiredEmitted = false;
}

// ---------------------------------------------------------------------------
// Token resolution via daemon RPC
// ---------------------------------------------------------------------------

async function resolveAccessToken(): Promise<string | undefined> {
  try {
    const result = await daemonClient.call("app.getAccessToken");
    return result?.accessToken || undefined;
  } catch {
    return undefined;
  }
}

// ---------------------------------------------------------------------------
// HTTP helpers
// ---------------------------------------------------------------------------

function resolveApiBaseUrl(): string {
  const configuredBaseUrl = import.meta.env.VITE_API_BASE_URL?.trim();
  if (configuredBaseUrl) {
    return configuredBaseUrl;
  }

  return import.meta.env.DEV ? DEFAULT_DEV_REMOTE_API_BASE_URL : DEFAULT_REMOTE_API_BASE_URL;
}

export class RestApiError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "RestApiError";
    this.status = status;
  }
}

type RequestInput = {
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  body?: unknown;
};

async function send(path: string, { method = "GET", body }: RequestInput, accessToken?: string): Promise<Response> {
  const headers: Record<string, string> = {};
  if (body !== undefined) {
    headers["Content-Type"] = "application/json";
  }

  if (accessToken) {
    headers.Authorization = `Bearer ${accessToken}`;
  }
  return await fetch(new URL(path, resolveApiBaseUrl()), {
    method,
    headers,
    credentials: "include",
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

async function readErrorMessage(response: Response): Promise<string> {
  let message = `Request failed with status ${response.status}`;
  try {
    const payload = (await response.json()) as { error?: string };
    if (payload?.error?.trim()) {
      message = payload.error;
    }
  } catch {
    // ignore parse errors and keep fallback message
  }
  return message;
}

async function readJson<T>(response: Response): Promise<T> {
  if (!response.ok) {
    throw new RestApiError(await readErrorMessage(response), response.status);
  }

  return (await response.json()) as T;
}

/** Returns a token to retry a 401 with, or undefined when the daemon is signed out or unreachable. */
async function resolveRetryToken(): Promise<string | undefined> {
  try {
    const { authenticated } = await daemonClient.call("app.checkAuthStatus");
    return authenticated ? await resolveAccessToken() : undefined;
  } catch {
    return undefined;
  }
}

/** Requests one REST resource. A 401 is retried once with a fresh token, then reported as expired auth. */
export async function requestJson<T>(path: string, input: RequestInput = {}): Promise<T> {
  const response = await send(path, input, await resolveAccessToken());
  if (response.status !== 401) {
    return await readJson<T>(response);
  }

  const retryToken = await resolveRetryToken();
  if (retryToken) {
    return await readJson<T>(await send(path, input, retryToken));
  }

  emitAuthExpired();
  return await readJson<T>(response);
}

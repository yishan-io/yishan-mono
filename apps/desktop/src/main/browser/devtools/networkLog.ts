import type { PageRequest } from "../../../shared/contracts/desktopBridge/devtools";
import { newest } from "./boundedLog";

type Event = Record<string, unknown>;

/** A request being recorded, with the monotonic start time network durations are measured from. */
type Recorded = PageRequest & { startedAtMonotonic?: number };

export type NetworkQuery = {
  failedOnly?: boolean;
  urlContains?: string;
  includeEarlierLoads?: boolean;
  limit?: number;
};

/**
 * The page's recent requests, built from CDP Network events. Keeps the newest
 * `capacity`; a redirect continues the same request id with the new URL.
 */
export class NetworkLog {
  private readonly requests = new Map<string, Recorded>();

  constructor(private readonly capacity = 300) {}

  /** Records a CDP Network event; returns false for events it does not read. */
  handle(method: string, params: unknown, load: number): boolean {
    const event = (params ?? {}) as Event;
    const id = typeof event.requestId === "string" ? event.requestId : undefined;
    if (!id) return false;
    switch (method) {
      case "Network.requestWillBeSent":
        this.start(id, event, load);
        return true;
      case "Network.responseReceived":
        this.respond(id, event);
        return true;
      case "Network.loadingFinished":
        this.finish(id, event);
        return true;
      case "Network.loadingFailed":
        this.fail(id, event);
        return true;
      default:
        return false;
    }
  }

  /** The id's request, if it is still recorded. */
  get(id: string): PageRequest | undefined {
    const request = this.requests.get(id);
    return request ? toRequest(request) : undefined;
  }

  query(query: NetworkQuery, currentLoad: number): { requests: PageRequest[]; omitted: number } {
    const failedOnly = query.failedOnly ?? true;
    const matching = [...this.requests.values()].filter(
      (request) =>
        (query.includeEarlierLoads || request.load === currentLoad) &&
        (!failedOnly || isFailed(request)) &&
        (!query.urlContains || request.url.includes(query.urlContains)),
    );
    const { items, omitted } = newest(matching, query.limit ?? 50);
    return { requests: items.map(toRequest), omitted };
  }

  private start(id: string, event: Event, load: number): void {
    const request = (event.request ?? {}) as Event;
    const existing = this.requests.get(id);
    const startedAt = typeof event.wallTime === "number" ? Math.round(event.wallTime * 1000) : Date.now();
    // A redirect sends requestWillBeSent again under the same id: it continues from the new URL.
    this.requests.delete(id);
    this.requests.set(id, {
      id,
      method: String(request.method ?? "GET"),
      url: String(request.url ?? ""),
      resourceType: typeof event.type === "string" ? event.type : undefined,
      startedAt: existing?.startedAt ?? startedAt,
      startedAtMonotonic: existing?.startedAtMonotonic ?? numberOrUndefined(event.timestamp),
      load: existing?.load ?? load,
    });
    while (this.requests.size > this.capacity) {
      const oldest = this.requests.keys().next().value;
      if (oldest === undefined) break;
      this.requests.delete(oldest);
    }
  }

  private respond(id: string, event: Event): void {
    const request = this.requests.get(id);
    if (!request) return;
    const response = (event.response ?? {}) as Event;
    request.status = numberOrUndefined(response.status);
    request.statusText =
      typeof response.statusText === "string" && response.statusText ? response.statusText : undefined;
    request.mimeType = typeof response.mimeType === "string" ? response.mimeType : undefined;
    if (typeof event.type === "string") request.resourceType = event.type;
  }

  private finish(id: string, event: Event): void {
    const request = this.requests.get(id);
    if (!request) return;
    request.durationMs = durationOf(request, event.timestamp);
    request.encodedBytes = numberOrUndefined(event.encodedDataLength);
  }

  private fail(id: string, event: Event): void {
    const request = this.requests.get(id);
    if (!request) return;
    request.durationMs = durationOf(request, event.timestamp);
    const reason = [event.errorText, event.blockedReason, event.canceled === true ? "canceled" : undefined]
      .filter((part): part is string => typeof part === "string" && part.length > 0)
      .join(", ");
    request.failure = reason || "failed";
  }
}

/** Failed without a response, or answered with a status of 400 or more. */
export function isFailed(request: PageRequest): boolean {
  return request.failure !== undefined || (request.status !== undefined && request.status >= 400);
}

function durationOf(request: Recorded, timestamp: unknown): number | undefined {
  if (request.startedAtMonotonic === undefined || typeof timestamp !== "number") return undefined;
  return Math.max(0, Math.round((timestamp - request.startedAtMonotonic) * 1000));
}

function toRequest({ startedAtMonotonic: _, ...request }: Recorded): PageRequest {
  return { ...request };
}

function numberOrUndefined(value: unknown): number | undefined {
  return typeof value === "number" ? value : undefined;
}

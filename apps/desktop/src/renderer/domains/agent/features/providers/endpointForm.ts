import type { AgentEndpoint, AgentEndpointInput, AgentEndpointModel } from "@shared/contracts/generated/daemon";

/** The wire protocols a custom endpoint can speak, as the agent names them. */
export const ENDPOINT_APIS = ["openai-completions", "openai-responses", "anthropic-messages"] as const;
export type EndpointApi = (typeof ENDPOINT_APIS)[number];

/** A model row of the endpoint dialog; the context window is the text typed. */
export type EndpointModelRow = {
  id: string;
  contextWindow: string;
  isReasoning: boolean;
  hasImages: boolean;
  /** Kept as the endpoint had them; the dialog does not edit them. */
  name?: string;
  maxTokens?: number;
};

/** What the endpoint dialog edits. */
export type EndpointForm = {
  name: string;
  baseUrl: string;
  api: EndpointApi;
  apiKey: string;
  /** One "Name: value" header per line. */
  headersText: string;
  models: EndpointModelRow[];
};

/** Why a form cannot be saved: a translation key under settings.providers.endpoints.errors. */
export type EndpointFormError =
  | "nameRequired"
  | "baseUrlInvalid"
  | "headerInvalid"
  | "modelsRequired"
  | "contextInvalid";

/** The form for endpoint, or an empty one for a new endpoint. */
export function createEndpointForm(endpoint?: AgentEndpoint): EndpointForm {
  if (!endpoint) {
    return { name: "", baseUrl: "", api: "openai-completions", apiKey: "", headersText: "", models: [] };
  }
  return {
    name: endpoint.name,
    baseUrl: endpoint.baseUrl,
    api: isEndpointApi(endpoint.api) ? endpoint.api : "openai-completions",
    apiKey: "",
    headersText: formatHeaders(endpoint.headers),
    models: endpoint.models.map(toModelRow),
  };
}

export function isEndpointApi(value: string): value is EndpointApi {
  return (ENDPOINT_APIS as readonly string[]).includes(value);
}

function toModelRow(model: AgentEndpointModel): EndpointModelRow {
  return {
    id: model.id,
    contextWindow: model.contextWindow ? String(model.contextWindow) : "",
    isReasoning: Boolean(model.reasoning),
    hasImages: Boolean(model.images),
    ...(model.name ? { name: model.name } : {}),
    ...(model.maxTokens ? { maxTokens: model.maxTokens } : {}),
  };
}

/** Headers as the dialog shows them, one "Name: value" per line. */
export function formatHeaders(headers: Record<string, string>): string {
  return Object.entries(headers)
    .map(([name, value]) => `${name}: ${value}`)
    .join("\n");
}

/** The headers typed one per line, or null when a non-blank line is not "Name: value". */
export function parseHeaders(text: string): Record<string, string> | null {
  const headers: Record<string, string> = {};
  for (const line of text.split("\n")) {
    if (!line.trim()) continue;
    const colon = line.indexOf(":");
    const name = colon > 0 ? line.slice(0, colon).trim() : "";
    if (!name || /\s/.test(name)) return null;
    headers[name] = line.slice(colon + 1).trim();
  }
  return headers;
}

/** Whether text is an http(s) URL the endpoint can be reached at. */
export function isHttpUrl(text: string): boolean {
  try {
    const url = new URL(text.trim());
    return (url.protocol === "http:" || url.protocol === "https:") && url.hostname !== "";
  } catch {
    return false;
  }
}

/** The endpoint to save, or why the form cannot be saved. `id` names the endpoint being edited. */
export function buildEndpointInput(
  form: EndpointForm,
  id?: string,
): { input: AgentEndpointInput } | { error: EndpointFormError } {
  if (!form.name.trim()) return { error: "nameRequired" };
  if (!isHttpUrl(form.baseUrl)) return { error: "baseUrlInvalid" };
  const headers = parseHeaders(form.headersText);
  if (!headers) return { error: "headerInvalid" };
  const rows = form.models.filter((row) => row.id.trim());
  if (rows.length === 0) return { error: "modelsRequired" };
  const models: AgentEndpointModel[] = [];
  for (const row of rows) {
    const contextWindow = row.contextWindow.trim() ? Number(row.contextWindow) : 0;
    if (!Number.isInteger(contextWindow) || contextWindow < 0) return { error: "contextInvalid" };
    models.push({
      id: row.id.trim(),
      ...(row.name ? { name: row.name } : {}),
      ...(contextWindow ? { contextWindow } : {}),
      ...(row.maxTokens ? { maxTokens: row.maxTokens } : {}),
      ...(row.isReasoning ? { reasoning: true } : {}),
      ...(row.hasImages ? { images: true } : {}),
    });
  }
  return {
    input: {
      ...(id ? { id } : {}),
      name: form.name.trim(),
      baseUrl: form.baseUrl.trim(),
      api: form.api,
      ...(Object.keys(headers).length > 0 ? { headers } : {}),
      models,
    },
  };
}

/** Adds the discovered models the form does not list yet, after the ones it has. */
export function mergeDiscoveredModels(rows: EndpointModelRow[], discovered: AgentEndpointModel[]): EndpointModelRow[] {
  const listed = new Set(rows.map((row) => row.id.trim()));
  const added = discovered.filter((model) => !listed.has(model.id)).map(toModelRow);
  return [...rows.filter((row) => row.id.trim()), ...added];
}

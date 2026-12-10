import { AuthApiError } from "@/auth/errors";

type FetchFunction = (input: string, init?: RequestInit) => Promise<Response>;

/** What the phone tells api-service about itself so it can get pushes. */
export type PushDevice = { token: string; platform: "ios" | "android"; language: "en" | "zh" };

/** api-service's push device calls. */
export type PushApi = {
  register(accessToken: string, device: PushDevice): Promise<void>;
  unregister(accessToken: string, token: string): Promise<void>;
};

/** Creates the push device client. A refused request throws an AuthApiError with its status. */
export function createPushApi(apiBaseUrl: string, fetchFunction: FetchFunction = fetch): PushApi {
  const baseUrl = apiBaseUrl.replace(/\/+$/, "");
  const call = async (what: string, path: string, init: RequestInit) => {
    const response = await fetchFunction(`${baseUrl}${path}`, init);
    if (!response.ok) throw new AuthApiError(response.status, `${what} failed (HTTP ${response.status})`);
  };
  return {
    register: (accessToken, device) =>
      call("Registering for notifications", "/me/push-devices", {
        method: "PUT",
        headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
        body: JSON.stringify(device),
      }),
    unregister: (accessToken, token) =>
      call("Unregistering from notifications", `/me/push-devices/${encodeURIComponent(token)}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${accessToken}` },
      }),
  };
}

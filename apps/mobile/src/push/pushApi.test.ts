import { describe, expect, it, vi } from "vitest";

import { AuthApiError } from "@/auth/errors";
import { createPushApi } from "@/push/pushApi";

const TOKEN = "ExponentPushToken[abc]";

describe("createPushApi", () => {
  it("registers the phone with its token, platform and language", async () => {
    const fetchMock = vi.fn(async () => new Response(null, { status: 204 }));
    await createPushApi("https://api.test/", fetchMock).register("access", {
      token: TOKEN,
      platform: "ios",
      language: "zh",
    });
    expect(fetchMock).toHaveBeenCalledWith("https://api.test/me/push-devices", {
      method: "PUT",
      headers: { Authorization: "Bearer access", "Content-Type": "application/json" },
      body: JSON.stringify({ token: TOKEN, platform: "ios", language: "zh" }),
    });
  });

  it("unregisters by the encoded token and reports a refusal with its status", async () => {
    const fetchMock = vi.fn(async () => new Response(null, { status: 401 }));
    const api = createPushApi("https://api.test", fetchMock);
    await expect(api.unregister("access", TOKEN)).rejects.toEqual(expect.any(AuthApiError));
    expect(fetchMock).toHaveBeenCalledWith(`https://api.test/me/push-devices/${encodeURIComponent(TOKEN)}`, {
      method: "DELETE",
      headers: { Authorization: "Bearer access" },
    });
  });
});

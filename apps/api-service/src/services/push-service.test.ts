import { describe, expect, it, vi } from "vitest";

import { PushDeliveryFailedError } from "@/errors";
import { type FetchFunction, PushService, notificationBody, notificationTitle } from "@/services/push-service";
import { createSqlStores } from "@/store";
import { NodeSqliteDatabase } from "@/store/sql/node-sqlite-database";

const IOS_TOKEN = "ExponentPushToken[ios-1]";
const ANDROID_TOKEN = "ExponentPushToken[android-1]";
const NOW = new Date("2026-12-10T12:00:00Z");

const notification = {
  userId: "user-1",
  event: "wait_input" as const,
  agentKind: "ys" as const,
  workspaceName: "mobile-polish",
  projectName: "yishan-mono",
  nodeId: "node-1",
  workspaceId: "ws-1",
  sessionId: "s-1",
};

function setup(
  reply: (messages: { to: string }[]) => Response = (messages) =>
    Response.json({ data: messages.map(() => ({ status: "ok" })) }),
) {
  const stores = createSqlStores(new NodeSqliteDatabase());
  const fetchFn = vi.fn<FetchFunction>(async (_url, init) => reply(JSON.parse(String(init.body))));
  const service = new PushService(stores, { expoAccessToken: "expo-secret" }, fetchFn, () => NOW);
  return { stores, fetchFn, service };
}

describe("notification text", () => {
  it("names the project and workspace, and the event in the phone's language", () => {
    expect(notificationTitle(notification)).toBe("yishan-mono · mobile-polish");
    expect(notificationTitle({ workspaceName: "notes", projectName: "notes" })).toBe("notes");
    expect(notificationBody(notification, "en")).toBe("ys is waiting for you");
    expect(notificationBody({ event: "failed", agentKind: "claude" }, "zh")).toBe("Claude Code 运行失败");
  });
});

describe("PushService", () => {
  it("registers a phone, moves a reused token to the new user, and forgets it on unregister", async () => {
    const { stores, service } = setup();
    await service.registerDevice({ userId: "user-1", token: IOS_TOKEN, platform: "ios", language: "en" });
    await service.registerDevice({ userId: "user-2", token: IOS_TOKEN, platform: "ios", language: "zh" });
    expect(await stores.pushDevices.listByUser("user-1")).toEqual([]);
    expect(await stores.pushDevices.listByUser("user-2")).toMatchObject([{ token: IOS_TOKEN, language: "zh" }]);

    await service.unregisterDevice({ userId: "user-1", token: IOS_TOKEN });
    expect(await stores.pushDevices.listByUser("user-2")).toHaveLength(1);
    await service.unregisterDevice({ userId: "user-2", token: IOS_TOKEN });
    expect(await stores.pushDevices.listByUser("user-2")).toEqual([]);
  });

  it("sends nothing when the user has no phone", async () => {
    const { fetchFn, service } = setup();
    expect(await service.send(notification)).toEqual({ devices: 0, sent: 0 });
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it("sends each phone title-level text in its language with the ids for the tap", async () => {
    const { fetchFn, service } = setup();
    await service.registerDevice({ userId: "user-1", token: IOS_TOKEN, platform: "ios", language: "en" });
    await service.registerDevice({ userId: "user-1", token: ANDROID_TOKEN, platform: "android", language: "zh" });

    expect(await service.send(notification)).toEqual({ devices: 2, sent: 2 });
    const [url, init] = fetchFn.mock.calls[0] ?? [];
    expect(url).toBe("https://exp.host/--/api/v2/push/send");
    expect(init?.headers).toMatchObject({ Authorization: "Bearer expo-secret" });
    const messages = JSON.parse(String(init?.body)) as Record<string, unknown>[];
    expect(messages).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ to: IOS_TOKEN, title: "yishan-mono · mobile-polish", body: "ys is waiting for you" }),
        expect.objectContaining({ to: ANDROID_TOKEN, body: "ys 在等你处理" }),
      ]),
    );
    expect(messages[0]?.data).toEqual({
      event: "wait_input",
      nodeId: "node-1",
      workspaceId: "ws-1",
      sessionId: "s-1",
      sessionKind: "ys",
    });
  });

  it("drops tokens Expo reports as unregistered", async () => {
    const { stores, service } = setup((messages) =>
      Response.json({
        data: messages.map((message) =>
          message.to === IOS_TOKEN ? { status: "error", details: { error: "DeviceNotRegistered" } } : { status: "ok" },
        ),
      }),
    );
    await service.registerDevice({ userId: "user-1", token: IOS_TOKEN, platform: "ios", language: "en" });
    await service.registerDevice({ userId: "user-1", token: ANDROID_TOKEN, platform: "android", language: "en" });

    expect(await service.send(notification)).toEqual({ devices: 2, sent: 1 });
    expect((await stores.pushDevices.listByUser("user-1")).map((device) => device.token)).toEqual([ANDROID_TOKEN]);
  });

  it("reports a refused request as a typed error", async () => {
    const { service } = setup(() => new Response("down", { status: 503 }));
    await service.registerDevice({ userId: "user-1", token: IOS_TOKEN, platform: "ios", language: "en" });
    await expect(service.send(notification)).rejects.toBeInstanceOf(PushDeliveryFailedError);
  });
});

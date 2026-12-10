import type { AppContext } from "@/hono";
import type { PushDeviceBodyInput, PushDeviceTokenParamInput, PushNotificationBodyInput } from "@/validation/push";

export async function registerPushDeviceHandler(c: AppContext, body: PushDeviceBodyInput) {
  await c.get("services").push.registerDevice({ userId: c.get("sessionUser").id, ...body });
  return c.body(null, 204);
}

export async function unregisterPushDeviceHandler(c: AppContext, params: PushDeviceTokenParamInput) {
  await c.get("services").push.unregisterDevice({ userId: c.get("sessionUser").id, token: params.token });
  return c.body(null, 204);
}

export async function sendPushNotificationHandler(c: AppContext, body: PushNotificationBodyInput) {
  const result = await c.get("services").push.send({ userId: c.get("sessionUser").id, ...body });
  return c.json(result);
}

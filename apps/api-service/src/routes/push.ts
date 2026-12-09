import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";

import { registerPushDeviceHandler, sendPushNotificationHandler, unregisterPushDeviceHandler } from "@/handlers/push";
import type { AppEnv } from "@/hono";
import { validationErrorResponse } from "@/validation/error-response";
import { pushDeviceBodySchema, pushDeviceTokenParamSchema, pushNotificationBodySchema } from "@/validation/push";

/** The signed-in user's phones (the app registers itself) and notifications to them (sent by the daemon). */
export const pushRouter = new Hono<AppEnv>();

pushRouter.put("/me/push-devices", zValidator("json", pushDeviceBodySchema, validationErrorResponse), (c) =>
  registerPushDeviceHandler(c, c.req.valid("json")),
);

pushRouter.delete(
  "/me/push-devices/:token",
  zValidator("param", pushDeviceTokenParamSchema, validationErrorResponse),
  (c) => unregisterPushDeviceHandler(c, c.req.valid("param")),
);

pushRouter.post(
  "/me/push-notifications",
  zValidator("json", pushNotificationBodySchema, validationErrorResponse),
  (c) => sendPushNotificationHandler(c, c.req.valid("json")),
);

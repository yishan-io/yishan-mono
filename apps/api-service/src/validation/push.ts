import { z } from "zod";

import { nonEmptyStringSchema } from "@/validation/common";

/** An Expo push token, as `getExpoPushTokenAsync` returns it. */
const expoPushTokenSchema = z
  .string()
  .trim()
  .regex(/^Expo(nent)?PushToken\[[^\]]{1,200}\]$/, "Expected an Expo push token");

/** A name shown in a notification's title: one line, short. */
const shownNameSchema = z
  .string()
  .trim()
  .max(80)
  .regex(/^[^\r\n]*$/, "Expected one line");

export const pushDeviceBodySchema = z.object({
  token: expoPushTokenSchema,
  platform: z.enum(["ios", "android"]),
  language: z.enum(["en", "zh"]),
});

export const pushDeviceTokenParamSchema = z.object({ token: expoPushTokenSchema });

const nodeIdSchema = nonEmptyStringSchema.max(100);

/** An agent run that waits, finished or failed. */
const agentRunPushSchema = z.object({
  event: z.enum(["wait_input", "finished", "failed"]),
  agentKind: z.enum(["ys", "claude"]),
  workspaceName: shownNameSchema.pipe(nonEmptyStringSchema),
  projectName: shownNameSchema.optional(),
  nodeId: nodeIdSchema,
  workspaceId: nonEmptyStringSchema.max(100),
  /** The session to open; missing when the daemon could not tell (a Claude Code tab that closed). */
  sessionId: nonEmptyStringSchema.max(100).optional(),
});

/** An automation's notify action ran; only its name is shown. */
const automationPushSchema = z.object({
  event: z.literal("automation"),
  automationName: shownNameSchema.pipe(nonEmptyStringSchema),
  nodeId: nodeIdSchema,
});

/**
 * What the daemon reports. Only structured fields: the server writes the text, so no code, diff or chat
 * content can reach a phone through this endpoint.
 */
export const pushNotificationBodySchema = z.discriminatedUnion("event", [agentRunPushSchema, automationPushSchema]);

export type PushDeviceBodyInput = z.infer<typeof pushDeviceBodySchema>;
export type PushDeviceTokenParamInput = z.infer<typeof pushDeviceTokenParamSchema>;
export type PushNotificationBodyInput = z.infer<typeof pushNotificationBodySchema>;

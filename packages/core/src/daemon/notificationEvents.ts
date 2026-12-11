/** The kinds of events the daemon raises a desktop notification for. */
export const NOTIFICATION_EVENT_TYPES = [
  "run-finished",
  "run-failed",
  "pending-question",
  "pull-request",
  "automation",
] as const;

/** One kind of notification event. */
export type NotificationEventType = (typeof NOTIFICATION_EVENT_TYPES)[number];

/**
 * Notification feature public API.
 */

// Notification configuration UI composed by the Settings shell + search
// catalog.
export { NotificationSettingsView } from "./features/settings/NotificationSettingsView";
export {
  isNotificationSettingId,
  NOTIFICATION_SETTINGS,
  type NotificationSettingId,
} from "./features/settings/settingsCatalog";

export { showNotification, startNotificationEventHandlers } from "./subscriptions/notificationEventHandlers";

/**
 * Notification feature public API.
 */

export { showNotification, startNotificationEventHandlers } from "./subscriptions/notificationEventHandlers";
// Notification configuration UI composed by the Settings shell + search
// catalog.
export { NotificationSettingsView } from "./features/settings/NotificationSettingsView";
export {
  NOTIFICATION_SETTINGS,
  isNotificationSettingId,
  type NotificationSettingId,
} from "./features/settings/settingsCatalog";

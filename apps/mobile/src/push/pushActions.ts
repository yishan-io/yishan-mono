import { getErrorMessage } from "@yishan-io/core";
import Constants from "expo-constants";
import * as Notifications from "expo-notifications";
import { Platform } from "react-native";

import { tokenManager } from "@/auth/authClient";
import { API_BASE_URL } from "@/config";
import { chooseNode } from "@/connection/connectionActions";
import { i18n } from "@/i18n/i18n";
import { parseNotificationTarget } from "@/push/notificationTarget";
import { createPushApi } from "@/push/pushApi";
import { pushStorage } from "@/push/pushStorage";
import { useAuthStore } from "@/state/authStore";
import { useConnectionStore } from "@/state/connectionStore";
import { openSession, openWorkspace } from "@/workspaces/workspaceActions";

const pushApi = createPushApi(API_BASE_URL);

function warn(what: string, error: unknown): void {
  console.warn(`${what} failed: ${getErrorMessage(error)}`);
}

/** The EAS project id Expo push tokens are issued for; without one the app cannot get a token. */
function easProjectId(): string | null {
  const extra = Constants.expoConfig?.extra as { eas?: { projectId?: string } } | undefined;
  return Constants.easConfig?.projectId ?? extra?.eas?.projectId ?? null;
}

async function hasPermission(): Promise<boolean> {
  const current = await Notifications.getPermissionsAsync();
  if (current.granted || !current.canAskAgain) return current.granted;
  return (await Notifications.requestPermissionsAsync()).granted;
}

/**
 * Asks for notification permission (once) and registers the phone's push token with its app language.
 * Called after sign-in, at each start and when the language changes; it never throws.
 */
export async function registerForPush(): Promise<void> {
  const platform = Platform.OS;
  const projectId = easProjectId();
  if (platform !== "ios" && platform !== "android") return;
  if (!projectId) {
    console.warn("No EAS project id in app.json (run `eas init`); push notifications are off.");
    return;
  }
  try {
    if (!(await hasPermission())) return;
    const { data: token } = await Notifications.getExpoPushTokenAsync({ projectId });
    const language = i18n.language === "zh" ? "zh" : "en";
    await tokenManager.withAccessToken((accessToken) => pushApi.register(accessToken, { token, platform, language }));
    await pushStorage.save(token);
  } catch (error) {
    warn("Registering for notifications", error);
  }
}

/** Unregisters the phone before sign-out, while the tokens still work; failures do not stop the sign-out. */
export async function unregisterFromPush(): Promise<void> {
  try {
    const token = await pushStorage.load();
    if (!token) return;
    await pushStorage.clear();
    await tokenManager.withAccessToken((accessToken) => pushApi.unregister(accessToken, token));
  } catch (error) {
    warn("Unregistering from notifications", error);
  }
}

/** Resolves once the stored sign-in has been read, with whether the user is signed in. */
function signedInOnceKnown(): Promise<boolean> {
  return new Promise((resolve) => {
    const check = (status: string) => {
      if (status === "loading") return false;
      resolve(status === "signedIn");
      return true;
    };
    if (check(useAuthStore.getState().status)) return;
    const unsubscribe = useAuthStore.subscribe((state) => {
      if (check(state.status)) unsubscribe();
    });
  });
}

/** Opens the computer, workspace and tab a tapped notification is about. */
async function openNotification(response: Notifications.NotificationResponse): Promise<void> {
  const target = parseNotificationTarget(response.notification.request.content.data);
  if (!target || !(await signedInOnceKnown())) return;
  if (useConnectionStore.getState().selectedNodeId !== target.nodeId) await chooseNode(target.nodeId);
  if (target.sessionKey) await openSession(target.nodeId, target.workspaceId, target.sessionKey);
  else await openWorkspace(target.nodeId, target.workspaceId);
}

/**
 * Shows pushes that arrive while the app is open, and opens what a tapped one is about, including
 * the tap that started the app. Returns the stop function.
 */
export function startNotificationHandling(): () => void {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: false,
      shouldSetBadge: false,
    }),
  });
  const open = (response: Notifications.NotificationResponse) =>
    openNotification(response).catch((error) => warn("Opening the notification", error));
  const subscription = Notifications.addNotificationResponseReceivedListener(open);
  const launch = Notifications.getLastNotificationResponse();
  if (launch) {
    Notifications.clearLastNotificationResponse();
    void open(launch);
  }
  return () => subscription.remove();
}

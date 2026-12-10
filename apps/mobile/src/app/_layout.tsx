import { QueryClientProvider } from "@tanstack/react-query";
import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useEffect } from "react";
import { AppState } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { restoreSession } from "@/auth/authActions";
import { probeConnection } from "@/connection/connectionActions";
import { startNotificationHandling } from "@/push/pushActions";
import { queryClient } from "@/queryClient";
import { applyDeviceLanguage, restoreSettings } from "@/settings/settingsActions";

const SCREEN_OPTIONS = { headerShown: false } as const;

applyDeviceLanguage();

/** Root layout: query client, safe area, restoring the stored sign-in, and checking the connection on resume. */
export default function RootLayout() {
  useEffect(() => {
    // fire-and-forget: restoreSession reports its outcome through the auth store.
    void restoreSession();
    // fire-and-forget: restoreSettings logs a failure and keeps the defaults.
    void restoreSettings();
  }, []);

  useEffect(() => startNotificationHandling(), []);

  useEffect(() => {
    // A suspended app's socket may have died without a close event; check it at once on resume.
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") {
        probeConnection();
      }
    });
    return () => subscription.remove();
  }, []);

  return (
    <QueryClientProvider client={queryClient}>
      <SafeAreaProvider>
        <StatusBar style="auto" />
        <Stack screenOptions={SCREEN_OPTIONS} />
      </SafeAreaProvider>
    </QueryClientProvider>
  );
}

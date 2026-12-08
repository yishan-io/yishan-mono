import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useEffect, useState } from "react";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { restoreSession } from "@/auth/authActions";

const SCREEN_OPTIONS = { headerShown: false } as const;

/** Root layout: query client, safe area, and restoring the stored sign-in on start. */
export default function RootLayout() {
  const [queryClient] = useState(() => new QueryClient());

  useEffect(() => {
    // fire-and-forget: restoreSession reports its outcome through the auth store.
    void restoreSession();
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

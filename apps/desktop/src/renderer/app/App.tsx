import { CssBaseline } from "@mui/material";
import { ThemeProvider } from "@mui/material/styles";
import { attachToAgentChat, diffQuestions, handOffToAgent } from "@renderer/domains/agent";
import { ScriptOutputDialog } from "@renderer/domains/workspace";
import { QueryClientProvider } from "@tanstack/react-query";
import { useEffect, useMemo } from "react";
import { I18nextProvider } from "react-i18next";
import { useAppLanguage, useDocumentTheme, useThemePreference } from "../domains/preferences";
import { i18n, initI18n } from "../i18n";
import { rendererQueryClient } from "../query/queryClient";
import { createAppTheme } from "../ui/theme";
import { AppRoutes } from "./AppRoutes";
import { AgentChatComposerContext } from "./contracts/agentChat";
import { DialogRegistrationContext } from "./contracts/dialogs";
import { DiffQuestionsContext } from "./contracts/diffQuestions";
import { startEvents } from "./events";
import { Toaster } from "./features/notices/Toaster";
import { UpdateNotice } from "./features/notices/UpdateNotice";
import { dialogRegistration } from "./state/popupStore";

// Initialize the app-wide i18next instance before any provider renders
// (previously a module-scope side effect in i18n.ts; explicit here so importing
// i18n.ts never initializes the global instance — e.g. in tests).
void initI18n();

// React 19 dev mode emits performance.measure() entries for every component render/update.
// These accumulate indefinitely in the Performance API buffer and cause unbounded memory growth.
// Periodically clear the buffer to prevent multi-GB leaks during long dev sessions.
if (import.meta.env.DEV) {
  const PERFORMANCE_BUFFER_FLUSH_INTERVAL_MS = 10_000;
  setInterval(() => {
    performance.clearMeasures();
    performance.clearMarks();
  }, PERFORMANCE_BUFFER_FLUSH_INTERVAL_MS);
}

const agentChatComposer = { attach: attachToAgentChat, handOff: handOffToAgent };

/**
 * The Renderer application root — owns provider composition, route mounting,
 * and global event startup/shutdown (Phase 11, desktop5.md).
 *
 * `main.tsx` only mounts this component; all feature workflow lives below.
 */
export function App() {
  return (
    <I18nextProvider i18n={i18n}>
      <AppRoot />
    </I18nextProvider>
  );
}

/** Renders app providers, routes, and global event wiring. */
function AppRoot() {
  useAppLanguage();
  useDocumentTheme();
  const { themeMode } = useThemePreference();
  const appTheme = useMemo(() => createAppTheme(themeMode), [themeMode]);

  useEffect(() => startEvents(), []);

  return (
    <QueryClientProvider client={rendererQueryClient}>
      <ThemeProvider theme={appTheme}>
        <CssBaseline />
        <DialogRegistrationContext.Provider value={dialogRegistration}>
          <AgentChatComposerContext.Provider value={agentChatComposer}>
            <DiffQuestionsContext.Provider value={diffQuestions}>
              <AppRoutes />
              <UpdateNotice />
              <ScriptOutputDialog />
              <Toaster />
            </DiffQuestionsContext.Provider>
          </AgentChatComposerContext.Provider>
        </DialogRegistrationContext.Provider>
      </ThemeProvider>
    </QueryClientProvider>
  );
}

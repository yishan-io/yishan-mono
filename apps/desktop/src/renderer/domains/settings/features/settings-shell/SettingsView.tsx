import { Box, Stack } from "@mui/material";
import { isCustomizeFocusItemId } from "@renderer/domains/agent";
import { isNotificationSettingId } from "@renderer/domains/notification";
import { SettingsSectionHeader } from "@renderer/ui/settings/SettingsSectionHeader";
import { useHotkey } from "@tanstack/react-hotkeys";
import { type ReactNode, Suspense, useCallback, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate, useSearchParams } from "react-router-dom";
import { appHotkeys } from "../../../../shortcuts/appHotkeys";
import { SettingsErrorBoundary } from "./SettingsErrorBoundary";
import { SettingsPageLayout } from "./SettingsPageLayout";
import { SettingsSidebar } from "./SettingsSidebar";
import { ThemePreferencePicker } from "./ThemePreferencePicker";
import {
  AccountSettingsView,
  AgentChatWidthSettingsView,
  AgentProviderSettingsView,
  CLISettingsView,
  CustomizeSettingsView,
  DaemonSettingsView,
  EditorSettingsView,
  KeybindingsSettingsView,
  LanguageSettingsView,
  LinkSettingsView,
  MarkdownSettingsView,
  MemorySettingsView,
  NotificationSettingsView,
  TaskTagsSettingsView,
  TerminalSettingsView,
  WorkspaceSettingsView,
} from "./settingsLazyPages";
import type { SettingsTab } from "./settingsSearchCatalog";

export function SettingsView() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const selectedTabParam = searchParams.get("tab");
  const focusedItemParam = searchParams.get("focus");
  const focusedNotificationItemId = isNotificationSettingId(focusedItemParam) ? focusedItemParam : undefined;
  const focusedCustomizeItem = isCustomizeFocusItemId(focusedItemParam) ? focusedItemParam : undefined;

  const selectedTab = useMemo<SettingsTab>(() => {
    if (
      selectedTabParam === "account" ||
      selectedTabParam === "appearance" ||
      selectedTabParam === "cli" ||
      selectedTabParam === "customize" ||
      selectedTabParam === "daemon" ||
      selectedTabParam === "keybindings" ||
      selectedTabParam === "language" ||
      selectedTabParam === "links" ||
      selectedTabParam === "localTags" ||
      selectedTabParam === "memory" ||
      selectedTabParam === "notifications" ||
      selectedTabParam === "providers" ||
      selectedTabParam === "terminal" ||
      selectedTabParam === "workspace"
    ) {
      if (selectedTabParam === "language") {
        return "appearance";
      }
      return selectedTabParam;
    }
    return "account";
  }, [selectedTabParam]);

  const selectedTabContentByTab = useMemo<Record<SettingsTab, ReactNode>>(
    () => ({
      notifications: (
        <Suspense fallback={null}>
          <NotificationSettingsView focusItemId={focusedNotificationItemId} />
        </Suspense>
      ),
      account: (
        <Suspense fallback={null}>
          <AccountSettingsView />
        </Suspense>
      ),
      cli: (
        <SettingsErrorBoundary sectionLabel={t("settings.cli.title")}>
          <Suspense fallback={null}>
            <CLISettingsView />
          </Suspense>
        </SettingsErrorBoundary>
      ),
      appearance: (
        <Stack spacing={2}>
          <ThemePreferencePicker />
          <Suspense fallback={null}>
            <LanguageSettingsView />
          </Suspense>
          <Suspense fallback={null}>
            <EditorSettingsView />
          </Suspense>
          <Suspense fallback={null}>
            <MarkdownSettingsView />
          </Suspense>
          <Suspense fallback={null}>
            <AgentChatWidthSettingsView />
          </Suspense>
        </Stack>
      ),
      daemon: (
        <Suspense fallback={null}>
          <DaemonSettingsView />
        </Suspense>
      ),
      links: (
        <Suspense fallback={null}>
          <LinkSettingsView />
        </Suspense>
      ),
      localTags: (
        <Suspense fallback={null}>
          <TaskTagsSettingsView />
        </Suspense>
      ),
      providers: (
        <SettingsErrorBoundary sectionLabel={t("settings.providers.title")}>
          <Suspense fallback={null}>
            <AgentProviderSettingsView />
          </Suspense>
        </SettingsErrorBoundary>
      ),
      customize: (
        <Suspense fallback={null}>
          <CustomizeSettingsView focus={focusedCustomizeItem} />
        </Suspense>
      ),
      terminal: (
        <Suspense fallback={null}>
          <TerminalSettingsView />
        </Suspense>
      ),
      keybindings: <KeybindingsSettingsView />,
      memory: (
        <Suspense fallback={null}>
          <MemorySettingsView />
        </Suspense>
      ),
      workspace: (
        <Suspense fallback={null}>
          <WorkspaceSettingsView />
        </Suspense>
      ),
    }),
    [focusedNotificationItemId, focusedCustomizeItem, t],
  );

  const handleNavigateBack = useCallback(() => navigate("/"), [navigate]);
  // Escape leaves settings, unless a dialog is open (it closes the dialog) or a text field has focus.
  useHotkey(appHotkeys["close-keybindings"], handleNavigateBack, {
    ignoreInputs: true,
    enabled: () => document.querySelector(".MuiDialog-root") === null,
  });

  return (
    <SettingsPageLayout sidebar={<SettingsSidebar selectedTab={selectedTab} onBack={handleNavigateBack} />}>
      {selectedTabContentByTab[selectedTab] ?? (
        <Box>
          <SettingsSectionHeader title={t("settings.title")} description={t("settings.comingSoon")} />
        </Box>
      )}
    </SettingsPageLayout>
  );
}

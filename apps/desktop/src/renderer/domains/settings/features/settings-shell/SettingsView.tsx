import { Stack } from "@mui/material";
import { isNotificationSettingId } from "@renderer/domains/notification";
import { useHotkey } from "@tanstack/react-hotkeys";
import { type ReactNode, useCallback } from "react";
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
  AgentCliSettingsView,
  AgentProviderSettingsView,
  CLISettingsView,
  ClaudeOpenInSettingsView,
  ComputerUseSettingsView,
  DaemonSettingsView,
  EditorSettingsView,
  EventSourcesSettingsView,
  KeybindingsSettingsView,
  LanguageSettingsView,
  LinkSettingsView,
  MarkdownSettingsView,
  McpSettingsView,
  MemorySettingsView,
  NetworkLimitsSettingsView,
  NotificationSettingsView,
  PointSettingsView,
  SandboxSettingsView,
  SkillsSettingsView,
  SubagentsSettingsView,
  TaskTagsSettingsView,
  TaskTemplatesSettingsView,
  TerminalSettingsView,
  TitleBarSettingsView,
  WorkspaceSettingsView,
} from "./settingsPages";
import { type SettingsTab, resolveSettingsTab } from "./settingsSearchCatalog";

/** The settings shell: the sidebar and the page its `tab` param selects. */
export function SettingsView() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const focusParam = searchParams.get("focus");
  const selectedTab = resolveSettingsTab(searchParams.get("tab"), focusParam);

  const handleNavigateBack = useCallback(() => navigate("/"), [navigate]);
  // Escape leaves settings, unless a dialog is open (it closes the dialog) or a text field has focus.
  useHotkey(appHotkeys["close-keybindings"], handleNavigateBack, {
    ignoreInputs: true,
    enabled: () => document.querySelector(".MuiDialog-root") === null,
  });

  return (
    <SettingsPageLayout sidebar={<SettingsSidebar selectedTab={selectedTab} onBack={handleNavigateBack} />}>
      <SettingsPage tab={selectedTab} focus={focusParam} />
    </SettingsPageLayout>
  );
}

/** One settings page, chosen by the `tab` param. */
function SettingsPage({ tab, focus }: { tab: SettingsTab; focus: string | null }): ReactNode {
  const { t } = useTranslation();
  switch (tab) {
    case "appearance":
      return (
        <Stack spacing={2}>
          <ThemePreferencePicker />
          <AgentChatWidthSettingsView />
          <TitleBarSettingsView />
        </Stack>
      );
    case "language":
      return <LanguageSettingsView />;
    case "editor":
      return (
        <Stack spacing={2}>
          <EditorSettingsView />
          <MarkdownSettingsView />
        </Stack>
      );
    case "notifications":
      return <NotificationSettingsView focusItemId={isNotificationSettingId(focus) ? focus : undefined} />;
    case "keybindings":
      return <KeybindingsSettingsView />;
    case "links":
      return <LinkSettingsView />;
    case "providers":
      return (
        <SettingsErrorBoundary sectionLabel={t("settings.providers.title")}>
          <AgentProviderSettingsView />
        </SettingsErrorBoundary>
      );
    case "skills":
      return <SkillsSettingsView />;
    case "subagents":
      return <SubagentsSettingsView />;
    case "computerUse":
      return <ComputerUseSettingsView />;
    case "sandbox":
      return <SandboxSettingsView />;
    case "networkLimits":
      return <NetworkLimitsSettingsView />;
    case "mcp":
      return <McpSettingsView />;
    case "memory":
      return (
        <Stack spacing={2}>
          <MemorySettingsView />
          <PointSettingsView />
        </Stack>
      );
    case "agentCli":
      return (
        <Stack spacing={2}>
          <ClaudeOpenInSettingsView />
          <AgentCliSettingsView />
        </Stack>
      );
    case "workspace":
      return <WorkspaceSettingsView />;
    case "localTags":
      return <TaskTagsSettingsView />;
    case "taskTemplates":
      return <TaskTemplatesSettingsView />;
    case "eventSources":
      return <EventSourcesSettingsView />;
    case "daemon":
      return <DaemonSettingsView />;
    case "cli":
      return (
        <SettingsErrorBoundary sectionLabel={t("settings.cli.title")}>
          <CLISettingsView />
        </SettingsErrorBoundary>
      );
    case "terminal":
      return <TerminalSettingsView />;
    case "account":
      return <AccountSettingsView />;
  }
}

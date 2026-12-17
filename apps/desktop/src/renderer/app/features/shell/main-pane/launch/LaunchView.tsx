import { Box, ButtonBase, Typography } from "@mui/material";
import { RecentAgentSessions, StartChatComposer } from "@renderer/domains/agent";
import { openBrowser } from "@renderer/domains/browser";
import { createNewWhiteboard, quickOpenStore } from "@renderer/domains/files";
import { useCurrentBranch } from "@renderer/domains/git";
import { terminalSessionStore } from "@renderer/domains/terminal";
import { useProject, useWorkspace, workspaceStore } from "@renderer/domains/workspace";
import { getRendererPlatform } from "@renderer/platform/platform";
import { useTranslation } from "react-i18next";
import { LuGitBranch } from "react-icons/lu";
import { getShortcutDisplayLabelById } from "../../../../../shortcuts/shortcutDisplay";
import { LaunchHills } from "./LaunchHills";
import { PreparingWorkspace } from "./PreparingWorkspace";

export type LaunchViewProps = {
  workspaceId: string;
};

type QuickAction = { id: string; label: string; shortcutLabel: string | null; onClick: () => void };

const CONTENT_WIDTH_PX = 640;

/** An empty workspace: start a chat right away, reopen a recent one, or open another kind of tab. */
export function LaunchView({ workspaceId }: LaunchViewProps) {
  const { t } = useTranslation();
  const workspace = useWorkspace(workspaceId);
  const project = useProject(workspace?.projectId);
  const createSteps = workspaceStore((state) => state.createStepsByWorkspaceId[workspaceId]);
  const platform = getRendererPlatform();
  const cwd = workspace?.localPath ?? "";
  const branch = useCurrentBranch(workspace && !workspace.nonGit && cwd ? workspaceId : undefined);

  if (workspace?.status === "provisioning" && createSteps) {
    return <PreparingWorkspace steps={createSteps} />;
  }

  const quickActions: QuickAction[] = [
    {
      id: "terminal",
      label: t("launch.quick.terminal"),
      shortcutLabel: getShortcutDisplayLabelById("open-terminal", platform),
      onClick: () => terminalSessionStore.getState().open({ workspaceId, title: t("terminal.title") }),
    },
    {
      id: "search-files",
      label: t("launch.quick.searchFiles"),
      shortcutLabel: getShortcutDisplayLabelById("open-file-search", platform),
      onClick: () => quickOpenStore.getState().open(),
    },
    {
      id: "browser",
      label: t("launch.quick.browser"),
      shortcutLabel: getShortcutDisplayLabelById("open-browser", platform),
      onClick: () => openBrowser({ workspaceId }),
    },
    {
      id: "whiteboard",
      label: t("launch.quick.whiteboard"),
      shortcutLabel: getShortcutDisplayLabelById("open-whiteboard", platform),
      onClick: () => void createNewWhiteboard(workspaceId),
    },
  ];
  const place = [project?.name, workspace?.name].filter(Boolean).join(" · ");
  // The branch checked out now; left out when it only repeats the workspace's name.
  const shownBranch = branch && branch !== workspace?.name ? branch : "";

  return (
    <Box
      sx={{ position: "relative", flex: 1, minHeight: 0, overflow: "auto", display: "flex", flexDirection: "column" }}
    >
      <LaunchHills />
      <Box
        sx={{
          position: "relative",
          width: `min(${CONTENT_WIDTH_PX}px, calc(100% - 48px))`,
          mx: "auto",
          // Sits a little above the middle, like a page's opening line.
          mt: "clamp(32px, 18vh, 188px)",
          pb: 4,
          display: "flex",
          flexDirection: "column",
          gap: 3.5,
        }}
      >
        <Box sx={{ display: "flex", flexDirection: "column", gap: 1 }}>
          <Typography
            component="h1"
            sx={{
              m: 0,
              fontFamily: "'Songti SC', 'STSong', 'Noto Serif SC', Georgia, serif",
              fontWeight: 500,
              fontSize: 30,
              letterSpacing: "0.02em",
            }}
          >
            {t("launch.start.heading")}
          </Typography>
          {place || shownBranch ? (
            <Box sx={{ display: "flex", alignItems: "center", flexWrap: "wrap", columnGap: 1.5, rowGap: 0.25 }}>
              {place ? <Typography sx={{ fontSize: 14, color: "text.secondary" }}>{place}</Typography> : null}
              {shownBranch ? (
                <Typography
                  title={t("workspace.info.branch")}
                  sx={{ display: "flex", alignItems: "center", gap: 0.5, fontSize: 13, color: "text.disabled" }}
                >
                  <LuGitBranch size={12} aria-hidden />
                  {shownBranch}
                </Typography>
              ) : null}
            </Box>
          ) : null}
        </Box>
        <StartChatComposer workspaceId={workspaceId} cwd={cwd} />
        <RecentAgentSessions workspaceId={workspaceId} cwd={cwd || undefined} />
        {/* Other kinds of tab, quietly: the key first and fainter, as a hint. */}
        <Box sx={{ display: "flex", flexWrap: "wrap", columnGap: 2.5, rowGap: 0.5 }}>
          {quickActions.map((action) => (
            <ButtonBase
              key={action.id}
              onClick={action.onClick}
              sx={{
                fontSize: 12,
                gap: 0.75,
                color: "text.secondary",
                "& kbd": { font: "inherit", color: "text.disabled", letterSpacing: "0.04em" },
                "&:hover": { color: "text.primary" },
                "&:hover kbd": { color: "text.secondary" },
              }}
            >
              {action.shortcutLabel ? <kbd>{action.shortcutLabel}</kbd> : null}
              {action.label}
            </ButtonBase>
          ))}
        </Box>
      </Box>
    </Box>
  );
}

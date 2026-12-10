import { IconButton } from "@mui/material";
import { SessionHistoryMenu, openRecentAgentChat } from "@renderer/domains/agent";
import { useWorkspace } from "@renderer/domains/workspace";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { LuClock } from "react-icons/lu";

/** Lists the past chats of the workspace, of both agents, and reopens one. */
export function HistoryButton({ workspaceId }: { workspaceId: string }) {
  const { t } = useTranslation();
  const cwd = useWorkspace(workspaceId)?.localPath;
  const [anchorEl, setAnchorEl] = useState<HTMLElement | null>(null);

  return (
    <>
      <IconButton
        aria-label={t("tabs.history")}
        onClick={(event) => setAnchorEl(event.currentTarget)}
        disabled={!cwd}
        sx={{ flexShrink: 0, alignSelf: "center", color: "text.secondary" }}
      >
        <LuClock size={16} />
      </IconButton>
      {cwd ? (
        <SessionHistoryMenu
          cwd={cwd}
          anchorEl={anchorEl}
          onClose={() => setAnchorEl(null)}
          onSelectSession={(session, title, openIn) =>
            openRecentAgentChat({ chat: session, workspaceId, cwd: session.cwd?.trim() || cwd, title, openIn })
          }
        />
      ) : null}
    </>
  );
}

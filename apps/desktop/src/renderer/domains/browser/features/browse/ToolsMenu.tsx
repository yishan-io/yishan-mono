import { Divider, IconButton, ListItemIcon, Menu, MenuItem } from "@mui/material";
import { showToast } from "@renderer/toast/toastStore";
import { getErrorMessage } from "@shared/errors/getErrorMessage";
import { type ReactNode, type RefObject, useState } from "react";
import { useTranslation } from "react-i18next";
import { LuCamera, LuCookie, LuDatabaseZap, LuHistory, LuRefreshCcw, LuTrash2, LuWrench } from "react-icons/lu";
import { type BrowserTool, runBrowserTool } from "./browserTools";

type Props = { webviewRef: RefObject<Electron.WebviewTag | null> };

const PAGE_TOOLS: { tool: BrowserTool; icon: ReactNode }[] = [
  { tool: "openDevTools", icon: <LuWrench size={14} /> },
  { tool: "forceReload", icon: <LuRefreshCcw size={14} /> },
  { tool: "takeSnapshot", icon: <LuCamera size={14} /> },
];
const DATA_TOOLS: { tool: BrowserTool; icon: ReactNode }[] = [
  { tool: "clearCache", icon: <LuTrash2 size={14} /> },
  { tool: "clearCookies", icon: <LuCookie size={14} /> },
  { tool: "clearHistory", icon: <LuHistory size={14} /> },
  { tool: "clearAllData", icon: <LuDatabaseZap size={14} /> },
];

/** Button and menu of page tools; a toast tells how the tool went. */
export function ToolsMenu({ webviewRef }: Props) {
  const { t } = useTranslation();
  const [anchorEl, setAnchorEl] = useState<HTMLElement | null>(null);
  const run = async (tool: BrowserTool) => {
    setAnchorEl(null);
    const webview = webviewRef.current;
    if (!webview) return;
    const label = t(`common.browser.tools.${tool}`);
    try {
      await runBrowserTool(webview, tool);
      // These two show their effect themselves.
      if (tool === "openDevTools" || tool === "forceReload") return;
      showToast({ severity: "success", message: t("common.browser.toolSucceeded", { tool: label }) });
    } catch (error) {
      console.error(`Browser tool failed: ${tool}`, error);
      showToast({
        severity: "error",
        message: t("common.browser.toolFailed", { tool: label, error: getErrorMessage(error) }),
      });
    }
  };
  const renderItem = ({ tool, icon }: { tool: BrowserTool; icon: ReactNode }) => (
    <MenuItem key={tool} onClick={() => void run(tool)}>
      <ListItemIcon>{icon}</ListItemIcon>
      {t(`common.browser.tools.${tool}`)}
    </MenuItem>
  );

  return (
    <>
      <IconButton
        size="medium"
        aria-label={t("common.browser.toolsMenu")}
        onClick={(event) => setAnchorEl(event.currentTarget)}
      >
        <LuWrench size={14} />
      </IconButton>
      <Menu
        anchorEl={anchorEl}
        open={Boolean(anchorEl)}
        onClose={() => setAnchorEl(null)}
        anchorOrigin={{ vertical: "bottom", horizontal: "right" }}
        transformOrigin={{ vertical: "top", horizontal: "right" }}
      >
        {PAGE_TOOLS.map(renderItem)}
        <Divider />
        {DATA_TOOLS.map(renderItem)}
      </Menu>
    </>
  );
}

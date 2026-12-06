import { IconButton, Tooltip } from "@mui/material";
import type { RefObject } from "react";
import { useTranslation } from "react-i18next";
import { LuMousePointer2 } from "react-icons/lu";
import { useElementInspector } from "./useElementInspector";

type Props = {
  webviewRef: RefObject<Electron.WebviewTag | null>;
  /** The browser session shown; its workspace's agent chat gets the picked element. */
  sessionKey: string;
};

/** Turns on picking an element of the page, to send it to the agent chat. */
export function InspectButton({ webviewRef, sessionKey }: Props) {
  const { t } = useTranslation();
  const { inspecting, toggleInspecting } = useElementInspector(webviewRef, sessionKey);

  return (
    <Tooltip title={t("common.browser.selectElement")}>
      <IconButton
        size="medium"
        aria-label={t("common.browser.selectElement")}
        aria-pressed={inspecting}
        onClick={toggleInspecting}
        sx={
          inspecting
            ? { bgcolor: "primary.main", color: "primary.contrastText", "&:hover": { bgcolor: "primary.dark" } }
            : undefined
        }
      >
        <LuMousePointer2 size={14} />
      </IconButton>
    </Tooltip>
  );
}

import { IconButton, Tooltip } from "@mui/material";
import type { RefObject } from "react";
import { useTranslation } from "react-i18next";
import { LuMousePointer2 } from "react-icons/lu";
import { useElementInspector } from "./hooks/useElementInspector";

type Props = { webviewRef: RefObject<Electron.WebviewTag | null> };

/** Turns on picking an element of the page. */
export function InspectButton({ webviewRef }: Props) {
  const { t } = useTranslation();
  const { inspecting, toggleInspecting } = useElementInspector(webviewRef);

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

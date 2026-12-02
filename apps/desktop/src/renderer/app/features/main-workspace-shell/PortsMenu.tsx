import { Button, IconButton, Menu, MenuItem, Typography } from "@mui/material";
import { MONO_FONT_FAMILY } from "@renderer/ui/codeThemes";
import type { DetectedPort } from "@shared/contracts/generated/daemon";
import { useCallback, useState } from "react";
import { useTranslation } from "react-i18next";
import { LuChevronDown, LuX } from "react-icons/lu";
import { useInRouterContext } from "react-router-dom";
import { RouteCloseWatcher } from "../../../hooks/RouteCloseWatcher";

type Props = {
  ports: DetectedPort[];
  closingPids: ReadonlySet<number>;
  onSelect: (port: DetectedPort) => void;
  onClosePort: (port: DetectedPort) => void;
};

const GRID_SX = {
  display: "grid",
  gridTemplateColumns: "minmax(0, 1fr) minmax(0, 0.9fr) minmax(0, 0.6fr) 28px",
  columnGap: 1,
} as const;

const HEADER_SX = { color: "text.secondary", fontSize: 11, lineHeight: 1.2 } as const;
const CELL_SX = { display: "block", width: "100%", fontSize: 12, lineHeight: 1.2 } as const;
const MONO_CELL_SX = { ...CELL_SX, fontFamily: MONO_FONT_FAMILY } as const;

/** Ports button and dropdown: one row per detected port with process, port, pid and a close action. */
export function PortsMenu({ ports, closingPids, onSelect, onClosePort }: Props) {
  const { t } = useTranslation();
  const isInRouterContext = useInRouterContext();
  const [anchorEl, setAnchorEl] = useState<HTMLElement | null>(null);
  const close = useCallback(() => setAnchorEl(null), []);
  const summary =
    ports.length === 1
      ? t("terminal.ports.single", { port: ports[0]?.port })
      : t("terminal.ports.summary", { count: ports.length });

  return (
    <>
      {isInRouterContext ? <RouteCloseWatcher onClose={close} /> : null}
      <Button
        size="small"
        variant="outlined"
        aria-label={t("terminal.ports.toggleLabel", { count: ports.length })}
        onClick={(event) => setAnchorEl(event.currentTarget)}
        endIcon={<LuChevronDown size={14} />}
        sx={{ color: "text.secondary", borderColor: "divider", minWidth: 0, px: 1, minHeight: 28 }}
      >
        <Typography variant="caption" noWrap sx={{ fontSize: 12, lineHeight: 1.2 }}>
          {summary}
        </Typography>
      </Button>
      <Menu
        open={Boolean(anchorEl)}
        anchorEl={anchorEl}
        anchorOrigin={{ vertical: "bottom", horizontal: "right" }}
        transformOrigin={{ vertical: "top", horizontal: "right" }}
        slotProps={{ list: { sx: { py: 0 } }, paper: { sx: { minWidth: 240 } } }}
        onClose={close}
      >
        <Typography
          component="div"
          sx={{ ...GRID_SX, px: 1.5, py: 0.75, borderBottom: 1, borderColor: "divider", bgcolor: "action.hover" }}
        >
          <Typography variant="caption" sx={HEADER_SX}>
            {t("terminal.ports.columns.processName")}
          </Typography>
          <Typography variant="caption" sx={HEADER_SX}>
            {t("terminal.ports.columns.port")}
          </Typography>
          <Typography variant="caption" sx={{ ...HEADER_SX, textAlign: "right" }}>
            {t("terminal.ports.columns.pid")}
          </Typography>
        </Typography>
        {ports.map((port) => (
          <MenuItem
            key={`${port.sessionId}:${port.pid}:${port.port}:${port.address}`}
            sx={{ ...GRID_SX, minHeight: 32, py: 0.5, px: 1.5, pr: 4, position: "relative" }}
            onClick={() => {
              onSelect(port);
              close();
            }}
          >
            <IconButton
              aria-label={t("terminal.ports.close", { port: port.port })}
              disabled={closingPids.has(port.pid)}
              sx={{ p: 0.25, position: "absolute", right: 6, top: "50%", transform: "translateY(-50%)" }}
              onClick={(event) => {
                event.preventDefault();
                event.stopPropagation();
                onClosePort(port);
              }}
            >
              <LuX size={12} />
            </IconButton>
            <Typography variant="caption" noWrap sx={CELL_SX}>
              {port.processName}
            </Typography>
            <Typography variant="caption" noWrap title={String(port.port)} sx={MONO_CELL_SX}>
              {port.port}
            </Typography>
            <Typography variant="caption" sx={{ ...MONO_CELL_SX, textAlign: "right" }}>
              {port.pid}
            </Typography>
          </MenuItem>
        ))}
      </Menu>
    </>
  );
}

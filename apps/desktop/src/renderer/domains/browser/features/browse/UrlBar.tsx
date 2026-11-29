import {
  Box,
  IconButton,
  InputAdornment,
  ListItemIcon,
  ListItemText,
  MenuItem,
  MenuList,
  Paper,
  Popper,
  TextField,
  Tooltip,
} from "@mui/material";
import { getDesktopHostBridge } from "@renderer/platform/hostBridge";
import type { BrowserHistoryGroup } from "@shared/contracts/desktopBridge/browser";
import type { FormEvent } from "react";
import { LuArrowLeft, LuArrowRight, LuGlobe, LuLock, LuLockOpen, LuMousePointer2, LuRefreshCcw } from "react-icons/lu";
import { RxExternalLink } from "react-icons/rx";

type UrlBarProps = {
  displayUrl: string;
  urlFocused: boolean;
  isHttps: boolean;
  isHttp: boolean;
  canGoBack: boolean;
  canGoForward: boolean;
  resolvedUrl: string;
  historyGroups: BrowserHistoryGroup[];
  filteredHistory: Array<{ url: string; title: string; faviconUrl?: string; visitedAt: string }>;
  highlightIndex: number;
  textFieldRef: React.RefObject<HTMLDivElement | null>;
  onUrlChange: (value: string) => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  onFocus: (event: React.FocusEvent<HTMLInputElement>) => void;
  onBlur: () => void;
  onKeyDown: (event: React.KeyboardEvent<HTMLInputElement>) => void;
  onNavigateTo: (url: string) => void;
  onSetHighlightIndex: (index: number) => void;
  onGoBack: () => void;
  onGoForward: () => void;
  onReload: () => void;
  onToolsClick: (event: React.MouseEvent<HTMLElement>) => void;
  inspecting: boolean;
  onToggleInspect: () => void;
  children: React.ReactNode;
};

export function UrlBar({
  displayUrl,
  urlFocused,
  isHttps,
  isHttp,
  canGoBack,
  canGoForward,
  resolvedUrl,
  historyGroups,
  filteredHistory,
  highlightIndex,
  textFieldRef,
  onUrlChange,
  onSubmit,
  onFocus,
  onBlur,
  onKeyDown,
  onNavigateTo,
  onSetHighlightIndex,
  onGoBack,
  onGoForward,
  onReload,
  onToolsClick,
  inspecting,
  onToggleInspect,
  children,
}: UrlBarProps) {
  return (
    <Box component="form" onSubmit={onSubmit} sx={{ display: "flex", gap: 1 }}>
      <IconButton size="medium" aria-label="Go back" disabled={!canGoBack} onClick={onGoBack}>
        <LuArrowLeft size={14} />
      </IconButton>
      <IconButton size="medium" aria-label="Go forward" disabled={!canGoForward} onClick={onGoForward}>
        <LuArrowRight size={14} />
      </IconButton>
      <IconButton size="medium" aria-label="Reload page" onClick={onReload}>
        <LuRefreshCcw size={14} />
      </IconButton>
      <TextField
        ref={textFieldRef}
        value={displayUrl}
        onChange={(event) => {
          onUrlChange(event.target.value);
          onSetHighlightIndex(-1);
        }}
        onKeyDown={onKeyDown}
        onFocus={onFocus}
        onBlur={onBlur}
        placeholder="Search or enter URL"
        fullWidth
        sx={{
          "& .MuiInputBase-input": {
            py: 0.75,
            fontSize: 13,
            color: urlFocused ? "text.primary" : "text.secondary",
          },
        }}
        slotProps={{
          input: {
            startAdornment: (
              <InputAdornment position="start" sx={{ mr: 0.5, ml: -0.25 }}>
                {isHttps ? (
                  <Box component="span" sx={{ display: "inline-flex", color: "success.main" }}>
                    <LuLock size={12} />
                  </Box>
                ) : isHttp ? (
                  <Box component="span" sx={{ display: "inline-flex", color: "warning.main" }}>
                    <LuLockOpen size={12} />
                  </Box>
                ) : null}
              </InputAdornment>
            ),
          },
        }}
      />
      <Popper
        open={urlFocused && historyGroups.length > 0}
        anchorEl={textFieldRef.current}
        placement="bottom-start"
        style={{ zIndex: 1300 }}
      >
        <Paper
          sx={{
            mt: 0.5,
            maxHeight: 320,
            overflowY: "auto",
            width: textFieldRef.current?.offsetWidth ?? 300,
            maxWidth: "calc(100vw - 24px)",
          }}
        >
          <MenuList dense>
            {historyGroups.map((group) => {
              const entries = filteredHistory.filter((e) => {
                try {
                  return new URL(e.url).host === group.host;
                } catch {
                  return false;
                }
              });
              if (entries.length === 0) {
                return null;
              }
              return [
                <MenuItem
                  key={`header-${group.host}`}
                  disabled
                  sx={{
                    opacity: 1,
                    fontWeight: 600,
                    fontSize: 11,
                    textTransform: "uppercase",
                    letterSpacing: 0.5,
                    minHeight: 28,
                  }}
                >
                  <ListItemIcon sx={{ minWidth: 28 }}>
                    {group.faviconUrl ? (
                      <img
                        src={group.faviconUrl}
                        alt=""
                        width={14}
                        height={14}
                        style={{ objectFit: "contain" }}
                        onError={(e) => {
                          (e.currentTarget as HTMLImageElement).style.display = "none";
                        }}
                      />
                    ) : (
                      <LuGlobe size={13} />
                    )}
                  </ListItemIcon>
                  <Box sx={{ minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {group.host}
                  </Box>
                </MenuItem>,
                ...entries.map((entry) => {
                  const flatIdx = filteredHistory.indexOf(entry);
                  return (
                    <MenuItem
                      key={entry.url}
                      selected={flatIdx === highlightIndex}
                      onMouseDown={(e) => {
                        e.preventDefault();
                        onNavigateTo(entry.url);
                      }}
                      onMouseEnter={() => onSetHighlightIndex(flatIdx)}
                      sx={{ pl: 5, py: 0.5 }}
                    >
                      <ListItemText
                        primary={entry.title}
                        secondary={entry.url}
                        sx={{ minWidth: 0 }}
                        slotProps={{
                          primary: {
                            sx: { fontSize: 13, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
                          },
                          secondary: {
                            sx: { fontSize: 11, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
                            color: "text.disabled",
                          },
                        }}
                      />
                    </MenuItem>
                  );
                }),
              ];
            })}
          </MenuList>
        </Paper>
      </Popper>
      <Tooltip title="Select element on page">
        <IconButton
          size="medium"
          aria-label="Select element on page"
          onClick={onToggleInspect}
          color={inspecting ? "primary" : "default"}
          sx={
            inspecting
              ? { bgcolor: "primary.main", color: "primary.contrastText", "&:hover": { bgcolor: "primary.dark" } }
              : undefined
          }
        >
          <LuMousePointer2 size={14} />
        </IconButton>
      </Tooltip>
      <Tooltip title="Open in system default browser">
        <IconButton
          size="medium"
          aria-label="Open in system default browser"
          disabled={!resolvedUrl}
          onClick={() => {
            void getDesktopHostBridge().openExternalUrl({ url: resolvedUrl });
          }}
        >
          <RxExternalLink size={14} />
        </IconButton>
      </Tooltip>
      <IconButton size="medium" aria-label="Browser tools" onClick={onToolsClick}>
        {children}
      </IconButton>
    </Box>
  );
}

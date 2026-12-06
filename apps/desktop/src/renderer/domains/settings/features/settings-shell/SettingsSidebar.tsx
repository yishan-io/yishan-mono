import {
  Box,
  IconButton,
  List,
  ListItemButton,
  ListItemIcon,
  ListItemText,
  Stack,
  Tooltip,
  Typography,
} from "@mui/material";
import { getRendererPlatform } from "@renderer/platform/platform";
import { SearchInput } from "@renderer/ui/common/SearchInput";
import { SIDEBAR_ITEM_HEIGHT } from "@renderer/ui/common/sidebarItem";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { LuLogOut } from "react-icons/lu";
import { useSearchParams } from "react-router-dom";
import { type SettingsSearchResult, renderSidebarLabel } from "./settingsSearch";
import type { SettingsTab } from "./settingsSearchCatalog";
import { SETTINGS_NAV_SECTIONS } from "./settingsSearchCatalog";
import { useSettingsSearch } from "./useSettingsSearch";

/** Rows look like the main sidebar's: same height and radius, and the theme's selected background. */
const settingsSidebarItemSx = {
  borderRadius: 1,
  minHeight: SIDEBAR_ITEM_HEIGHT,
};

type Props = {
  selectedTab: SettingsTab;
  onBack: () => void;
};

/** Settings navigation with search. */
export function SettingsSidebar({ selectedTab, onBack }: Props) {
  const { t } = useTranslation();
  const [searchParams, setSearchParams] = useSearchParams();
  const [searchQuery, setSearchQuery] = useState("");
  const searchResults = useSettingsSearch(searchQuery);
  const focusedItemParam = searchParams.get("focus");

  const handleSelectResult = (result: SettingsSearchResult) => {
    setSearchParams(result.focusItemId ? { tab: result.tab, focus: result.focusItemId } : { tab: result.tab });
  };

  return (
    <>
      <Box sx={{ px: 1.25, pt: 1.5, pb: 0, flexShrink: 0 }}>
        <Box className="electron-webkit-app-region-drag" sx={{ px: 0, mb: 0.5, display: "flex", alignItems: "center" }}>
          {getRendererPlatform() === "darwin" ? <Box sx={{ width: 72, flexShrink: 0 }} /> : null}
          <Box sx={{ flex: 1 }} />
          <Tooltip title={t("settings.back")}>
            <IconButton
              className="electron-webkit-app-region-no-drag"
              onClick={onBack}
              data-testid="settings-back-button"
              aria-label={t("settings.back")}
              sx={{ transform: "rotate(180deg)" }}
            >
              <LuLogOut size={16} />
            </IconButton>
          </Tooltip>
        </Box>
        <Typography variant="body2" sx={{ px: 1, mb: 1.25, fontWeight: 700 }}>
          {t("settings.title")}
        </Typography>
        <SearchInput placeholder={t("settings.searchPlaceholder")} value={searchQuery} onChange={setSearchQuery} />
      </Box>

      <Box sx={{ flex: 1, minHeight: 0, overflowY: "auto", px: 1.25, pb: 1.5 }}>
        {searchResults ? (
          <Box sx={{ mt: 1.5 }}>
            <List disablePadding>
              {searchResults.map((result) => {
                const Icon = result.icon;
                const isSelected =
                  selectedTab === result.tab &&
                  (result.focusItemId === undefined ||
                    (typeof result.focusItemId === "string" && focusedItemParam === result.focusItemId));
                return (
                  <ListItemButton
                    key={result.id}
                    selected={isSelected}
                    onClick={() => handleSelectResult(result)}
                    sx={{ ...settingsSidebarItemSx, minHeight: 38 }}
                  >
                    <ListItemIcon sx={{ minWidth: 28 }}>
                      <Icon size={16} />
                    </ListItemIcon>
                    <ListItemText
                      primary={renderSidebarLabel(result.label)}
                      secondary={
                        <Typography variant="caption" color="textSecondary">
                          {result.sectionLabel}
                        </Typography>
                      }
                    />
                  </ListItemButton>
                );
              })}
            </List>
            {searchResults.length === 0 ? (
              <Typography variant="caption" sx={{ color: "text.secondary", px: 1.25 }}>
                {t("settings.searchNoResults")}
              </Typography>
            ) : null}
          </Box>
        ) : (
          <Stack spacing={1.5} sx={{ mt: 1.5 }}>
            {SETTINGS_NAV_SECTIONS.map((section) => (
              <Box key={section.titleKey}>
                <Typography
                  variant="caption"
                  sx={{ color: "text.secondary", px: 1, textTransform: "uppercase", letterSpacing: "0.08em" }}
                >
                  {t(section.titleKey)}
                </Typography>
                <List disablePadding sx={{ mt: 0.5 }}>
                  {section.items.map((item) => {
                    const Icon = item.icon;
                    return (
                      <ListItemButton
                        key={item.tab}
                        selected={selectedTab === item.tab}
                        onClick={() => setSearchParams({ tab: item.tab })}
                        sx={settingsSidebarItemSx}
                      >
                        <ListItemIcon sx={{ minWidth: 28 }}>
                          <Icon size={16} />
                        </ListItemIcon>
                        <ListItemText primary={renderSidebarLabel(t(item.labelKey))} />
                      </ListItemButton>
                    );
                  })}
                </List>
              </Box>
            ))}
          </Stack>
        )}
      </Box>
    </>
  );
}

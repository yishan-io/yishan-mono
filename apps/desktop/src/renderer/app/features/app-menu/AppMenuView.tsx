import { ClickAwayListener, Divider, Popper, Stack } from "@mui/material";
import { sessionStore } from "@renderer/domains/session";
import { getRendererPlatform } from "@renderer/platform/platform";
import { AppMenuTriggerButton } from "@renderer/ui/common/AppMenuTriggerButton";
import { FloatingSurface } from "@renderer/ui/common/FloatingSurface";
import { useTranslation } from "react-i18next";
import { useThemePreference } from "../../../domains/preferences";
import { getShortcutDisplayLabelById } from "../../../shortcuts/shortcutDisplay";
import { AppMenuMainMenuSection } from "./AppMenuMainMenuSection";
import { AppMenuThemeControls } from "./AppMenuThemeControls";
import { useAppMenuViewState } from "./useAppMenuViewState";

export interface AppMenuViewProps {
  fullWidth?: boolean;
  iconOnly?: boolean;
}

/** Renders a compact app menu with horizontal theme controls and route actions. */
export function AppMenuView({ fullWidth = false, iconOnly = false }: AppMenuViewProps = {}) {
  const { themePreference, setThemePreference } = useThemePreference();
  const { t } = useTranslation();
  const currentUser = sessionStore((state) => state.currentUser);
  const {
    menuAnchor,
    isMenuOpen,
    closeMenus,
    handleToggleMenu,
    handleNavigateToSettings,
    handleNavigateToKeybindings,
    handleLogout,
    handleOpenExternalUrl,
  } = useAppMenuViewState();
  const platform = getRendererPlatform();
  const settingsShortcutLabel = platform === "darwin" ? "⌘+," : "CTRL+,";
  const keybindingsShortcutLabel = getShortcutDisplayLabelById("open-keybindings", platform);
  const initials =
    currentUser?.name
      ?.split(" ")
      .map((segment) => segment[0])
      .join("")
      .slice(0, 2)
      .toUpperCase() || "U";
  const triggerLabel = t("org.menu.trigger");
  const avatarAlt = currentUser?.name ?? currentUser?.email ?? triggerLabel;

  return (
    <>
      <AppMenuTriggerButton
        fullWidth={fullWidth}
        iconOnly={iconOnly}
        initials={initials}
        isMenuOpen={isMenuOpen}
        triggerLabel={triggerLabel}
        avatarUrl={currentUser?.avatarUrl ?? undefined}
        avatarAlt={avatarAlt}
        onToggle={handleToggleMenu}
      />
      <Popper open={isMenuOpen} anchorEl={menuAnchor} placement="bottom-end" sx={{ zIndex: 1300, mt: 0.5 }}>
        <ClickAwayListener onClickAway={closeMenus}>
          <FloatingSurface sx={{ p: 1, minWidth: 168, maxWidth: 220 }}>
            <Stack spacing={1}>
              <AppMenuThemeControls themePreference={themePreference} onChange={setThemePreference} translate={t} />
              <Divider />
              <AppMenuMainMenuSection
                settingsShortcutLabel={settingsShortcutLabel}
                keybindingsShortcutLabel={keybindingsShortcutLabel}
                translate={t}
                onNavigateToSettings={handleNavigateToSettings}
                onOpenDocumentation={() => {
                  handleOpenExternalUrl("https://www.electronjs.org/docs/latest/");
                }}
                onNavigateToKeybindings={handleNavigateToKeybindings}
                onContactSupport={() => {
                  handleOpenExternalUrl("mailto:support@yishan.io");
                }}
                onLogout={() => {
                  void handleLogout();
                }}
              />
            </Stack>
          </FloatingSurface>
        </ClickAwayListener>
      </Popper>
    </>
  );
}

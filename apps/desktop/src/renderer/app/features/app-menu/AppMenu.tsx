import { ClickAwayListener, Divider, Popper, Stack } from "@mui/material";
import { themePreference, updatePreference, useThemePreference } from "@renderer/domains/preferences";
import { sessionStore } from "@renderer/domains/session";
import { getRendererPlatform } from "@renderer/platform/platform";
import { AppMenuTriggerButton } from "@renderer/ui/common/AppMenuTriggerButton";
import { FloatingSurface } from "@renderer/ui/common/FloatingSurface";
import { useTranslation } from "react-i18next";
import { formatHotkeyLabel, toHotkeyPlatform } from "../../../shortcuts/hotkeys";
import { getShortcutDisplayLabelById } from "../../../shortcuts/shortcutDisplay";
import { MenuItems } from "./MenuItems";
import { ThemeControls } from "./ThemeControls";
import { useAppMenu } from "./useAppMenu";

export interface AppMenuViewProps {
  fullWidth?: boolean;
  iconOnly?: boolean;
}

/** Renders a compact app menu with horizontal theme controls and route actions. */
export function AppMenu({ fullWidth = false, iconOnly = false }: AppMenuViewProps = {}) {
  const { themePreference: selectedTheme } = useThemePreference();
  const { t } = useTranslation();
  const currentUser = sessionStore((state) => state.currentUser);
  const isSignedIn = sessionStore((state) => state.status === "signed-in");
  const {
    menuAnchor,
    isMenuOpen,
    closeMenus,
    handleToggleMenu,
    handleNavigateToSettings,
    handleNavigateToKeybindings,
    handleLogout,
    handleOpenExternalUrl,
  } = useAppMenu();
  const platform = getRendererPlatform();
  const settingsShortcutLabel = formatHotkeyLabel("Mod+,", toHotkeyPlatform(platform));
  const keybindingsShortcutLabel = getShortcutDisplayLabelById("open-keybindings", platform);
  // Without an account (login is optional) the avatar shows a person icon.
  const initials =
    currentUser?.name
      ?.split(" ")
      .map((segment) => segment[0])
      .join("")
      .slice(0, 2)
      .toUpperCase() ||
    currentUser?.email?.charAt(0).toUpperCase() ||
    null;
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
              <ThemeControls
                themePreference={selectedTheme}
                onChange={(theme) => void updatePreference(themePreference, { theme })}
                translate={t}
              />
              <Divider />
              <MenuItems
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
                onLogout={
                  isSignedIn
                    ? () => {
                        void handleLogout();
                      }
                    : undefined
                }
              />
            </Stack>
          </FloatingSurface>
        </ClickAwayListener>
      </Popper>
    </>
  );
}

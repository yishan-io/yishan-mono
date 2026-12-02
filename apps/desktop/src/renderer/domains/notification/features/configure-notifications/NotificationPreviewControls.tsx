import { Box, Button, MenuItem, Stack } from "@mui/material";
import type { NotificationEventType } from "@shared/notifications/notificationPreferences";
import { useTranslation } from "react-i18next";
import { BiCheckCircle, BiLoaderAlt, BiXCircle } from "react-icons/bi";
import { SettingsCompactSelect } from "../../../../ui/components/SettingsCompactControls";
import { NOTIFICATION_EVENT_OPTIONS } from "./notificationSettingsCatalog";

export type NotificationPreviewIndicatorState = "inProgress" | "success" | "failed" | null;

type NotificationPreviewControlsProps = {
  previewEventType: NotificationEventType;
  indicatorState: NotificationPreviewIndicatorState;
  disabled: boolean;
  onPreviewEventTypeChange: (eventType: NotificationEventType) => void;
  onPreview: () => void;
};

/**
 * Renders the preview event picker, compact status icon and preview button of the general settings header.
 */
export function NotificationPreviewControls({
  previewEventType,
  indicatorState,
  disabled,
  onPreviewEventTypeChange,
  onPreview,
}: NotificationPreviewControlsProps) {
  const { t } = useTranslation();

  return (
    <Stack
      direction="row"
      spacing={0.75}
      sx={{
        alignItems: "center",
      }}
    >
      <SettingsCompactSelect
        width={180}
        value={previewEventType}
        disabled={disabled}
        slotProps={{ input: { "aria-label": t("org.settings.notifications.preview.eventTypeLabel") } }}
        onChange={(event) => onPreviewEventTypeChange(event.target.value as NotificationEventType)}
      >
        {NOTIFICATION_EVENT_OPTIONS.map((option) => (
          <MenuItem key={option.type} value={option.type}>
            {t(option.labelKey)}
          </MenuItem>
        ))}
      </SettingsCompactSelect>
      {indicatorState ? (
        <Box
          role="img"
          aria-label={t(`org.settings.notifications.preview.status.${indicatorState}`)}
          sx={{
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            color:
              indicatorState === "success"
                ? "success.main"
                : indicatorState === "failed"
                  ? "error.main"
                  : "text.secondary",
            "@keyframes notificationPreviewStatusSpin": {
              from: { transform: "rotate(0deg)" },
              to: { transform: "rotate(360deg)" },
            },
            "& .notification-preview-status-icon": {
              transformOrigin: "center",
              animation:
                indicatorState === "inProgress" ? "notificationPreviewStatusSpin 0.8s linear infinite" : "none",
            },
          }}
        >
          {indicatorState === "success" ? (
            <BiCheckCircle className="notification-preview-status-icon" size={16} />
          ) : indicatorState === "failed" ? (
            <BiXCircle className="notification-preview-status-icon" size={16} />
          ) : (
            <BiLoaderAlt className="notification-preview-status-icon" size={16} />
          )}
        </Box>
      ) : null}
      <Button variant="outlined" size="small" disabled={disabled} onClick={onPreview}>
        {t("org.settings.notifications.preview.button")}
      </Button>
    </Stack>
  );
}

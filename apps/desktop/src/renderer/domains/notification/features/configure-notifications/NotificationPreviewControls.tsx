import { Box, Button, MenuItem, Stack } from "@mui/material";
import { SettingsCompactSelect } from "@renderer/ui/settings/SettingsCompactSelect";
import type { NotificationEventType } from "@shared/notifications/notificationPreferences";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { BiCheckCircle, BiLoaderAlt, BiXCircle } from "react-icons/bi";
import { NOTIFICATION_EVENT_OPTIONS } from "./notificationSettingsCatalog";

type Props = {
  status: "inProgress" | "success" | "failed" | null;
  disabled: boolean;
  onPreview: (eventType: NotificationEventType) => void;
};

/** Picks an event type, previews its notification and shows how that went. */
export function NotificationPreviewControls({ status, disabled, onPreview }: Props) {
  const { t } = useTranslation();
  const [eventType, setEventType] = useState<NotificationEventType>("run-finished");
  const isDisabled = disabled || status === "inProgress";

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
        value={eventType}
        disabled={isDisabled}
        slotProps={{ input: { "aria-label": t("org.settings.notifications.preview.eventTypeLabel") } }}
        onChange={(event) => setEventType(event.target.value as NotificationEventType)}
      >
        {NOTIFICATION_EVENT_OPTIONS.map((option) => (
          <MenuItem key={option.type} value={option.type}>
            {t(option.labelKey)}
          </MenuItem>
        ))}
      </SettingsCompactSelect>
      {status ? (
        <Box
          role="img"
          aria-label={t(`org.settings.notifications.preview.status.${status}`)}
          sx={{
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            color: status === "success" ? "success.main" : status === "failed" ? "error.main" : "text.secondary",
            "@keyframes notificationPreviewStatusSpin": {
              from: { transform: "rotate(0deg)" },
              to: { transform: "rotate(360deg)" },
            },
            "& .notification-preview-status-icon": {
              transformOrigin: "center",
              animation: status === "inProgress" ? "notificationPreviewStatusSpin 0.8s linear infinite" : "none",
            },
          }}
        >
          {status === "success" ? (
            <BiCheckCircle className="notification-preview-status-icon" size={16} />
          ) : status === "failed" ? (
            <BiXCircle className="notification-preview-status-icon" size={16} />
          ) : (
            <BiLoaderAlt className="notification-preview-status-icon" size={16} />
          )}
        </Box>
      ) : null}
      <Button variant="outlined" size="small" disabled={isDisabled} onClick={() => onPreview(eventType)}>
        {t("org.settings.notifications.preview.button")}
      </Button>
    </Stack>
  );
}

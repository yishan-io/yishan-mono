import { Box, Divider, List, ListItemButton, ListItemText } from "@mui/material";
import { useTranslation } from "react-i18next";
import { LuPlus } from "react-icons/lu";
import { ProviderMark } from "../ProviderMark";
import type { ModelPickerProviderGroup } from "./modelOptions";
import { DROPDOWN_HEIGHT_PX, MODEL_ROW_HEIGHT_PX } from "./modelPickerLayout";

const PROVIDER_COLUMN_WIDTH_PX = 156;

/** Fixed height of the pinned "Add Provider" footer button. */
const FOOTER_HEIGHT_PX = 32;

/** Scrollable provider navigation column with an optional pinned "Add Provider" footer. */
export function ProviderColumn({
  providerGroups,
  activeProviderGroup,
  onProviderChange,
  onAddProvider,
}: {
  providerGroups: ModelPickerProviderGroup[];
  activeProviderGroup: ModelPickerProviderGroup | null;
  onProviderChange: (providerId: string) => void;
  onAddProvider?: () => void;
}) {
  const { t } = useTranslation();

  return (
    <Box
      sx={{
        width: PROVIDER_COLUMN_WIDTH_PX,
        height: DROPDOWN_HEIGHT_PX,
        display: "flex",
        flexDirection: "column",
        borderRight: 1,
        borderColor: "divider",
        py: 0.5,
      }}
    >
      <Box sx={{ flex: 1, minHeight: 0, overflowY: "auto" }}>
        <List dense disablePadding aria-label={t("common.modelPicker.providerListLabel")}>
          {providerGroups.map((providerGroup) => (
            <ListItemButton
              key={providerGroup.providerId}
              selected={providerGroup.providerId === activeProviderGroup?.providerId}
              onClick={() => {
                onProviderChange(providerGroup.providerId);
              }}
              sx={{
                minHeight: MODEL_ROW_HEIGHT_PX,
                px: 1.5,
                py: 0.25,
                "& .MuiListItemText-primary": {
                  fontSize: 12,
                  whiteSpace: "nowrap",
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                },
                "& .MuiListItemText-secondary": {
                  typography: "caption",
                  lineHeight: 1.3,
                },
              }}
            >
              <Box sx={{ mr: 1, flexShrink: 0, display: "inline-flex" }}>
                <ProviderMark
                  providerId={providerGroup.providerId}
                  isCustom={providerGroup.isCustomProvider}
                  size={18}
                />
              </Box>
              <ListItemText
                primary={providerGroup.providerName}
                secondary={t("common.modelPicker.providerCount", { count: providerGroup.models.length })}
              />
            </ListItemButton>
          ))}
        </List>
      </Box>
      {onAddProvider ? (
        <>
          <Divider />
          <ListItemButton
            onClick={onAddProvider}
            aria-label={t("common.modelPicker.addProvider")}
            sx={{
              justifyContent: "center",
              flexGrow: 0,
              height: FOOTER_HEIGHT_PX,
              px: 1.5,
              py: 0,
              borderRadius: 0,
              typography: "caption",
              lineHeight: 1.4,
              color: "text.secondary",
              "&:hover": {
                bgcolor: "action.hover",
              },
            }}
          >
            <LuPlus size={12} />
            <Box component="span" sx={{ ml: 0.75, whiteSpace: "nowrap" }}>
              {t("common.modelPicker.addProvider")}
            </Box>
          </ListItemButton>
        </>
      ) : null}
    </Box>
  );
}

import { Tab, Tabs } from "@mui/material";
import { type ReactNode, useState } from "react";
import { useTranslation } from "react-i18next";

type Props = {
  requestLabel: string;
  request: ReactNode;
  /** Null until the tool has answered. */
  response: ReactNode | null;
};

const TAB_SX = { minHeight: 28, minWidth: 0, px: 1, py: 0.5, textTransform: "none", fontSize: "0.75rem" } as const;

/** Switches between what a tool was asked and what it answered. */
export function ToolRequestTabs({ requestLabel, request, response }: Props) {
  const { t } = useTranslation();

  const [selected, setSelected] = useState<"request" | "response">(response ? "response" : "request");
  const shown = response ? selected : "request";

  return (
    <>
      <Tabs
        value={shown}
        onChange={(_event, value: "request" | "response") => setSelected(value)}
        sx={{
          minHeight: 28,
          borderTop: 1,
          borderColor: "divider",
          px: 0.5,
          alignItems: "flex-start",
          "& .MuiTabs-flexContainer": { gap: 0.5 },
        }}
      >
        <Tab label={requestLabel} value="request" sx={TAB_SX} />
        {response ? <Tab label={t("agentChat.toolCard.responseTab")} value="response" sx={TAB_SX} /> : null}
      </Tabs>
      {shown === "request" ? request : response}
    </>
  );
}

import { Alert, Box, Button } from "@mui/material";
import { PageHeader } from "@renderer/app/contracts/pageHeader";
import { AddButton } from "@renderer/ui/common/AddButton";
import { CenteredSpinner } from "@renderer/ui/common/CenteredSpinner";
import { EmptyState } from "@renderer/ui/common/EmptyState";
import { getErrorMessage } from "@shared/errors/getErrorMessage";
import type { Automation } from "@yishan-io/core/daemon/generated";
import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { LuZap } from "react-icons/lu";
import { useAutomationsQuery } from "../../hooks/useAutomations";
import { AutomationDetail } from "../automation-detail/AutomationDetail";
import { AutomationDialog } from "../automation-form/AutomationDialog";
import { AutomationRow } from "./AutomationRow";

const thSx = {
  px: 1.5,
  py: 0.75,
  textAlign: "left" as const,
  typography: "overline",
  color: "text.secondary",
  borderBottom: "1px solid",
  borderColor: "divider",
  whiteSpace: "nowrap" as const,
} as const;

const EMPTY_AUTOMATIONS: Automation[] = [];

/** Renders the automations panel with list and detail views. */
export function AutomationView() {
  const { t } = useTranslation();
  const automationsQuery = useAutomationsQuery();
  const automations = automationsQuery.data ?? EMPTY_AUTOMATIONS;
  const [isCreateDialogOpen, setIsCreateDialogOpen] = useState(false);
  const [selectedAutomationId, setSelectedAutomationId] = useState<string | null>(null);

  const handleRetry = useCallback(() => {
    void automationsQuery.refetch();
  }, [automationsQuery.refetch]);

  const isLoading = automationsQuery.isPending;
  const hasError = automationsQuery.isError;
  const loadError = automationsQuery.error ? getErrorMessage(automationsQuery.error) : null;
  const isEmpty = automationsQuery.isSuccess && automations.length === 0;
  const hasAutomations = automationsQuery.isSuccess && automations.length > 0;

  const selected = selectedAutomationId ? (automations.find((a) => a.id === selectedAutomationId) ?? null) : null;

  // If the selected automation disappeared from the list (e.g. after refresh), clear selection.
  useEffect(() => {
    if (selectedAutomationId && !automations.find((a) => a.id === selectedAutomationId)) {
      setSelectedAutomationId(null);
    }
  }, [automations, selectedAutomationId]);

  // Detail view
  if (selected) {
    return <AutomationDetail automation={selected} onBack={() => setSelectedAutomationId(null)} />;
  }

  return (
    <>
      <Box
        sx={{
          height: "100%",
          display: "flex",
          flexDirection: "column",
          bgcolor: "background.default",
          overflow: "hidden",
        }}
      >
        <PageHeader
          icon={<LuZap size={16} />}
          title={t("automation.title")}
          actions={<AddButton label={t("automation.actions.new")} onClick={() => setIsCreateDialogOpen(true)} />}
        />

        {/* Body */}
        <Box sx={{ flex: 1, overflow: "auto" }}>
          {isLoading ? <CenteredSpinner /> : null}

          {hasError ? (
            <Box sx={{ p: 2 }}>
              <Alert
                severity="error"
                action={
                  <Button size="small" onClick={handleRetry}>
                    {t("automation.actions.retry")}
                  </Button>
                }
              >
                {loadError ?? t("automation.loadError")}
              </Alert>
            </Box>
          ) : null}

          {isEmpty ? <EmptyState icon={<LuZap size={24} />} title={t("automation.empty")} /> : null}

          {hasAutomations ? (
            // One column as wide as the other pages': open rows on the page's fill, the edges in line with the header.
            <Box sx={{ maxWidth: 1080, mx: "auto", px: 2, pt: 1 }}>
              <Box
                component="table"
                sx={{
                  width: "100%",
                  borderCollapse: "collapse",
                  tableLayout: "auto",
                  "& th:first-of-type, & td:first-of-type": { pl: 0 },
                  "& tbody tr:last-of-type td": { borderBottom: 0 },
                }}
              >
                <Box component="thead">
                  <Box component="tr">
                    <Box component="th" sx={thSx}>
                      {t("automation.columns.name")}
                    </Box>
                    <Box component="th" sx={thSx}>
                      {t("automation.columns.project")}
                    </Box>
                    <Box component="th" sx={thSx}>
                      {t("automation.columns.trigger")}
                    </Box>
                    <Box component="th" sx={thSx}>
                      {t("automation.columns.status")}
                    </Box>
                    <Box component="th" sx={thSx}>
                      {t("automation.columns.lastRun")}
                    </Box>
                    <Box component="th" sx={thSx}>
                      {t("automation.columns.nextRun")}
                    </Box>
                    <Box component="th" sx={{ ...thSx, width: 28, px: 0.5 }} />
                  </Box>
                </Box>
                <Box component="tbody">
                  {automations.map((automation) => (
                    <AutomationRow
                      key={automation.id}
                      automation={automation}
                      onOpenDetails={setSelectedAutomationId}
                    />
                  ))}
                </Box>
              </Box>
            </Box>
          ) : null}
        </Box>
      </Box>

      <AutomationDialog open={isCreateDialogOpen} onClose={() => setIsCreateDialogOpen(false)} />
    </>
  );
}

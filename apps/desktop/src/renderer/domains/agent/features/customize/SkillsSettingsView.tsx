import { Box, Button, TableRow } from "@mui/material";
import { useQueryScope } from "@renderer/domains/session";
import { daemonClient } from "@renderer/transport/daemon";
import { OriginBadge } from "@renderer/ui/agent/OriginBadge";
import { ConfirmDialog } from "@renderer/ui/common/ConfirmDialog";
import { SettingsCard } from "@renderer/ui/settings/SettingsCard";
import { SettingsRowMenu } from "@renderer/ui/settings/SettingsRowMenu";
import { SettingsSectionHeader } from "@renderer/ui/settings/SettingsSectionHeader";
import { SettingsActionsCell, SettingsItemCell, SettingsTable } from "@renderer/ui/settings/SettingsTable";
import type { SkillInfo } from "@shared/contracts/generated/daemon";
import { getErrorMessage } from "@shared/errors/getErrorMessage";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useCustomizeActions } from "../../hooks/useCustomizeActions";
import { customizeKeys, customizeQueries } from "../../queries/customizeQueries";
import { AddFromSourceDialog } from "./AddFromSourceDialog";
import { SkillDetailDialog } from "./SkillDetailDialog";

// The skills CLI manages ~/.agents/skills: only those skills can be updated
// and removed. The agent home's skills are changed by hand, and the built-in
// ones ship with the agent.
function isGlobalSkill(skill: SkillInfo): boolean {
  return skill.kind === "global";
}

/** Action id of "update all", which keeps every row busy. */
const ALL_SKILLS = "all";

/** Lists the skills every Yishan agent session loads; the global ones can be updated and removed. */
export function SkillsSettingsView() {
  const { t } = useTranslation();
  const scope = useQueryScope();
  const query = useQuery(customizeQueries.skills(scope));
  const skills = query.data ?? [];
  const { runAction, running, reportChange } = useCustomizeActions(customizeKeys.skills(scope));
  const [viewing, setViewing] = useState<SkillInfo | null>(null);
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [removing, setRemoving] = useState<SkillInfo | null>(null);
  const isUpdatingAll = running?.operation === "updateAll";

  return (
    <Box data-testid="skills-settings-panel">
      <SettingsSectionHeader title={t("settings.skills.title")} description={t("settings.skills.description")} />
      <SettingsCard>
        <Box sx={{ display: "flex", justifyContent: "flex-end", gap: 1, mb: 1.5 }}>
          <Button
            size="small"
            disabled={isUpdatingAll}
            onClick={() =>
              runAction({
                id: ALL_SKILLS,
                operation: "updateAll",
                run: () => daemonClient.call("skill.updateAll"),
                successKey: "settings.skills.messages.updatedAll",
              })
            }
          >
            {t("settings.skills.actions.updateAll")}
          </Button>
          <Button color="primary" onClick={() => setIsAddOpen(true)} data-testid="add-skill-button">
            {t("settings.skills.actions.add")}
          </Button>
        </Box>
        <SettingsTable
          columns={[t("settings.skills.columns.name"), ""]}
          isLoading={query.isPending}
          error={query.error ? getErrorMessage(query.error) : null}
          isEmpty={skills.length === 0}
          emptyLabel={t("settings.skills.empty")}
        >
          {skills.map((skill) => {
            const isBusy = running?.id === skill.name || isUpdatingAll;
            return (
              <TableRow key={skill.name} data-testid={`skill-row-${skill.name}`}>
                <SettingsItemCell
                  name={skill.name}
                  badges={skill.kind === "builtin" ? <OriginBadge official /> : null}
                  details={[
                    skill.kind === "builtin" ? null : `${t(`settings.skills.kinds.${skill.kind}`)}: ${skill.path}`,
                    skill.description,
                  ]}
                />
                <SettingsActionsCell>
                  <Button size="small" onClick={() => setViewing(skill)}>
                    {t("settings.skills.actions.view")}
                  </Button>
                  {isGlobalSkill(skill) ? (
                    <SettingsRowMenu
                      items={[
                        {
                          key: "update",
                          label: t("settings.skills.actions.update"),
                          disabled: isBusy,
                          onClick: () =>
                            runAction({
                              id: skill.name,
                              operation: "update",
                              run: () => daemonClient.call("skill.update", { name: skill.name }),
                              successKey: "settings.skills.messages.updated",
                            }),
                        },
                        {
                          key: "remove",
                          label: t("settings.skills.actions.remove"),
                          disabled: isBusy,
                          destructive: true,
                          onClick: () => setRemoving(skill),
                        },
                      ]}
                    />
                  ) : null}
                </SettingsActionsCell>
              </TableRow>
            );
          })}
        </SettingsTable>
      </SettingsCard>

      {viewing ? <SkillDetailDialog skill={viewing} onClose={() => setViewing(null)} /> : null}

      {isAddOpen ? (
        <AddFromSourceDialog
          texts="settings.skills"
          install={(source) => daemonClient.call("skill.add", { source })}
          onClose={() => setIsAddOpen(false)}
          onInstalled={() => reportChange("settings.skills.messages.added")}
        />
      ) : null}

      {removing ? (
        <ConfirmDialog
          open
          title={t("settings.skills.dialogs.remove.title")}
          description={t("settings.skills.dialogs.remove.description", { name: removing.name })}
          confirmLabel={t("settings.skills.dialogs.remove.confirm")}
          confirmColor="error"
          onCancel={() => setRemoving(null)}
          onConfirm={() => {
            setRemoving(null);
            runAction({
              id: removing.name,
              operation: "remove",
              run: () => daemonClient.call("skill.remove", { name: removing.name }),
              successKey: "settings.skills.messages.removed",
            });
          }}
        />
      ) : null}
    </Box>
  );
}

import { Alert, Box, Button, Stack, Typography } from "@mui/material";
import { useQueryScope } from "@renderer/domains/session";
import { daemonClient } from "@renderer/transport/daemon";
import { CenteredSpinner } from "@renderer/ui/common/CenteredSpinner";
import { ConfirmDialog } from "@renderer/ui/common/ConfirmDialog";
import type { SettingsRowMenuItem } from "@renderer/ui/settings/SettingsRowMenu";
import { SettingsSectionHeader } from "@renderer/ui/settings/SettingsSectionHeader";
import type { SkillInfo } from "@shared/contracts/generated/daemon";
import { getErrorMessage } from "@shared/errors/getErrorMessage";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { LuPlus } from "react-icons/lu";
import { useCustomizeActions } from "../../hooks/useCustomizeActions";
import { customizeKeys, customizeQueries } from "../../queries/customizeQueries";
import { AddFromSourceDialog } from "./AddFromSourceDialog";
import { SkillDetailDialog } from "./SkillDetailDialog";
import { SkillGroup } from "./SkillGroup";

// The skills CLI manages ~/.agents/skills: only those skills can be updated
// and removed. The agent home's skills are changed by hand, and the built-in
// ones ship with the agent.
function isGlobalSkill(skill: SkillInfo): boolean {
  return skill.kind === "global";
}

/** Action id of "update all", which keeps every global row busy. */
const ALL_SKILLS = "all";

/** The skill sources, in the order the page lists them: the ones managed here first. */
const SKILL_KINDS = ["global", "user", "builtin"] as const;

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

  const groups = SKILL_KINDS.map((kind) => ({ kind, skills: skills.filter((skill) => skill.kind === kind) })).filter(
    (group) => group.skills.length > 0,
  );
  const updateAll = (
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
  );
  const menuItems = (skill: SkillInfo): SettingsRowMenuItem[] => {
    if (!isGlobalSkill(skill)) return [];
    const isBusy = running?.id === skill.name || isUpdatingAll;
    return [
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
    ];
  };

  return (
    <Box data-testid="skills-settings-panel">
      <SettingsSectionHeader
        title={t("settings.skills.title")}
        description={t("settings.skills.description")}
        action={
          <Button
            size="small"
            color="primary"
            startIcon={<LuPlus />}
            onClick={() => setIsAddOpen(true)}
            data-testid="add-skill-button"
          >
            {t("settings.skills.actions.add")}
          </Button>
        }
      />
      {query.error ? (
        <Alert severity="error" sx={{ mb: 2 }}>
          {getErrorMessage(query.error)}
        </Alert>
      ) : null}
      {query.isPending ? (
        <CenteredSpinner />
      ) : groups.length === 0 ? (
        <Typography variant="body2" color="textSecondary" sx={{ px: 0.5, py: 1 }}>
          {t("settings.skills.empty")}
        </Typography>
      ) : (
        <Stack spacing={3} sx={{ mt: 2 }}>
          {groups.map((group) => (
            <SkillGroup
              key={group.kind}
              title={t(`settings.skills.kinds.${group.kind}`)}
              skills={group.skills}
              action={group.kind === "global" ? updateAll : undefined}
              isBusy={(skill) => running?.id === skill.name || (isUpdatingAll && isGlobalSkill(skill))}
              menuItems={menuItems}
              onOpen={setViewing}
            />
          ))}
        </Stack>
      )}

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

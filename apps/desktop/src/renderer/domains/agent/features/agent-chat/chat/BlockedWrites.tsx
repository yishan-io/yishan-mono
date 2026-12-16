import { agentLimitsPath } from "@renderer/app/contracts/agentLimits";
import { usePreference } from "@renderer/domains/preferences";
import { useQueryScope } from "@renderer/domains/session";
import { rendererQueryClient } from "@renderer/query/queryClient";
import { useMutation, useQuery } from "@tanstack/react-query";
import type { SandboxWrite } from "@yishan-io/core/daemon/generated";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import { allowSandboxFolder, dismissBlockedWrite } from "../../../mutations/sandboxMutations";
import { isFolderAllowed, sandboxPreference, writeModeOf } from "../../../queries/sandboxPreference";
import { sandboxQueries } from "../../../queries/sandboxQueries";
import { BlockedEntry } from "./BlockedEntry";

/** One folder the write limits refused a chat, whichever programs tried. */
export type BlockedFolder = {
  sessionId: string;
  projectId: string;
  folder: string;
  programs: string[];
  /** False for a folder too broad to allow with one click, such as the home folder. */
  canAllow: boolean;
};

/** The folders the write limits refused this chat and still would, each once. */
export function useBlockedWrites(sessionId: string): BlockedFolder[] {
  const settings = usePreference(sandboxPreference);
  const { data: writes } = useQuery(sandboxQueries.chatWrites(useQueryScope(), sessionId), rendererQueryClient);
  if (!settings || !writes) return [];
  return groupByFolder(
    writes.filter(
      ({ folder, projectId, blocked, dismissed }) =>
        blocked &&
        !dismissed &&
        writeModeOf(settings, projectId) === "enforce" &&
        !isFolderAllowed(settings, projectId, folder),
    ),
  );
}

/** Groups writes by folder, in the order the folders were last written. */
export function groupByFolder(writes: SandboxWrite[]): BlockedFolder[] {
  const folders = new Map<string, BlockedFolder>();
  for (const { sessionId, projectId, folder, program, canAllow } of writes) {
    const known = folders.get(folder);
    if (!known) {
      folders.set(folder, { sessionId, projectId, folder, programs: [program], canAllow });
    } else if (!known.programs.includes(program)) {
      known.programs.push(program);
    }
  }
  return [...folders.values()];
}

/** One refused folder, with a way to allow it unless it is too broad. */
export function BlockedWrite({
  blocked: { sessionId, projectId, folder, programs, canAllow },
}: {
  blocked: BlockedFolder;
}) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const allow = useMutation({ mutationFn: () => allowSandboxFolder(projectId || null, folder) }, rendererQueryClient);
  const dismiss = useMutation({ mutationFn: () => dismissBlockedWrite(sessionId, folder) }, rendererQueryClient);
  const message = t("agentChat.blocked.write", { folder, programs: programs.join(", ") });
  return (
    <BlockedEntry
      message={canAllow ? message : `${message} ${t("agentChat.blocked.tooBroad")}`}
      allow={
        canAllow
          ? {
              label: t(projectId ? "agentChat.blocked.allowInProject" : "agentChat.blocked.allow"),
              onAllow: () => allow.mutate(),
            }
          : undefined
      }
      error={(allow.error ?? dismiss.error)?.message}
      busy={allow.isPending || dismiss.isPending}
      onDismiss={() => dismiss.mutate()}
      onOpenLimits={() => navigate(agentLimitsPath(projectId))}
    />
  );
}

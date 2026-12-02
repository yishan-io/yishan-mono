import type { ModelInfo } from "@shared/contracts/generated/daemon";
import type { AgentKind } from "@yishan-io/core";
import { useEffect, useState } from "react";

type UseAgentModelsInput = {
  taskAgentKind: AgentKind | "";
  listAgentModels: (input: { agentKind: AgentKind }) => Promise<{ models?: ModelInfo[] }>;
};

type UseAgentModelsResult = {
  agentModels: ModelInfo[];
  loadingAgentModels: boolean;
};

/** Loads model options for the selected task-run agent kind. */
export function useAgentModels({ taskAgentKind, listAgentModels }: UseAgentModelsInput): UseAgentModelsResult {
  const [agentModels, setAgentModels] = useState<ModelInfo[]>([]);
  const [loadingAgentModels, setLoadingAgentModels] = useState(false);

  useEffect(() => {
    if (!taskAgentKind) {
      setAgentModels([]);
      return;
    }

    let cancelled = false;
    setLoadingAgentModels(true);
    listAgentModels({ agentKind: taskAgentKind })
      .then((result) => {
        if (!cancelled) {
          setAgentModels(result.models ?? []);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setAgentModels([]);
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoadingAgentModels(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [listAgentModels, taskAgentKind]);

  return { agentModels, loadingAgentModels };
}

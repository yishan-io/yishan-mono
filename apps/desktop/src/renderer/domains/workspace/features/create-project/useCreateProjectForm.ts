import { getDesktopHostBridge } from "@renderer/transport/host/hostBridge";
import { useMutation } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { createProject } from "../../commands/projectCommands";
import { deriveDefaultProjectName } from "./createProjectNameDerivation";

type RepoDraft = {
  name: string;
  source: "local" | "remote";
  path: string;
  gitUrl: string;
  nameEdited: boolean;
  taskPrefix: string;
  taskPrefixEdited: boolean;
};

type CreateProjectInput = {
  name: string;
  taskPrefix: string;
  path?: string;
  gitUrl?: string;
};

type UseCreateProjectFormInput = {
  onCreated: () => void;
  onBusyChange?: (isBusy: boolean) => void;
};

const defaultDraft: RepoDraft = {
  name: "",
  source: "local",
  path: "",
  gitUrl: "",
  nameEdited: false,
  taskPrefix: "",
  taskPrefixEdited: false,
};

function deriveTaskPrefix(name: string): string {
  const letters = name
    .toUpperCase()
    .replace(/[^A-Z]/g, "")
    .slice(0, 5);
  return letters.padEnd(3, "X");
}

function isValidTaskPrefix(taskPrefix: string): boolean {
  return /^[A-Z]{3,5}$/.test(taskPrefix) && taskPrefix !== "PERS";
}

/**
 * Owns the project creation draft, its derived name and task prefix, and the create mutation.
 */
export function useCreateProjectForm({ onCreated, onBusyChange }: UseCreateProjectFormInput) {
  const [repoDraft, setRepoDraft] = useState<RepoDraft>(defaultDraft);
  const [pathError, setPathError] = useState<string | null>(null);

  const createProjectMutation = useMutation({
    mutationFn: async (input: CreateProjectInput) => {
      await createProject(input);
    },
    onSuccess: () => {
      setRepoDraft(defaultDraft);
      onCreated();
    },
  });

  const isCreating = createProjectMutation.isPending;
  const isCreateDisabled =
    repoDraft.name.trim().length === 0 ||
    !isValidTaskPrefix(repoDraft.taskPrefix) ||
    (repoDraft.source === "local"
      ? repoDraft.path.trim().length === 0 || pathError !== null
      : repoDraft.gitUrl.trim().length === 0);

  useEffect(() => {
    onBusyChange?.(isCreating);
  }, [isCreating, onBusyChange]);

  const handlePickRepoFolder = async () => {
    const selectedPath = await getDesktopHostBridge().window.pickFolder({
      startingFolder: repoDraft.path.trim() || undefined,
    });
    if (selectedPath) {
      setPathError(null);
      setRepoDraft((previous) => {
        const nextName = previous.nameEdited ? previous.name : deriveDefaultProjectName(selectedPath);
        return {
          ...previous,
          path: selectedPath,
          name: nextName,
          taskPrefix: previous.taskPrefixEdited ? previous.taskPrefix : deriveTaskPrefix(nextName),
        };
      });
    }
  };

  const handleSelectSource = (source: RepoDraft["source"]) => {
    setPathError(null);
    setRepoDraft((previous) => {
      const nextName = previous.nameEdited
        ? previous.name
        : deriveDefaultProjectName(source === "local" ? previous.path : previous.gitUrl);
      return {
        ...previous,
        source,
        name: nextName,
        taskPrefix: previous.taskPrefixEdited ? previous.taskPrefix : deriveTaskPrefix(nextName),
      };
    });
  };

  const handleLocationChange = (nextLocation: string) => {
    setPathError(null);
    setRepoDraft((previous) => {
      const nextName = previous.nameEdited ? previous.name : deriveDefaultProjectName(nextLocation);
      return {
        ...previous,
        [repoDraft.source === "local" ? "path" : "gitUrl"]: nextLocation,
        name: nextName,
        taskPrefix: previous.taskPrefixEdited ? previous.taskPrefix : deriveTaskPrefix(nextName),
        gitUrl: repoDraft.source === "local" ? "" : nextLocation,
      };
    });
  };

  const handleNameChange = (nextName: string) => {
    setRepoDraft((previous) => ({
      ...previous,
      name: nextName,
      nameEdited: true,
      taskPrefix: previous.taskPrefixEdited ? previous.taskPrefix : deriveTaskPrefix(nextName),
    }));
  };

  const handleTaskPrefixChange = (nextTaskPrefix: string) => {
    setRepoDraft((previous) => ({
      ...previous,
      taskPrefix: nextTaskPrefix.toUpperCase(),
      taskPrefixEdited: true,
    }));
  };

  const handleCreateRepo = () => {
    if (isCreating) {
      return;
    }

    const name = repoDraft.name.trim();
    const location = repoDraft.source === "local" ? repoDraft.path.trim() : repoDraft.gitUrl.trim();

    if (!name || !location) {
      return;
    }

    createProjectMutation.mutate(
      {
        name,
        taskPrefix: repoDraft.taskPrefix,
        path: repoDraft.source === "local" ? location : "",
        gitUrl: repoDraft.source === "remote" ? location : "",
      },
      {
        onError: (error) => {
          console.error("Failed to create project", error);
        },
      },
    );
  };

  return {
    repoDraft,
    pathError,
    isCreating,
    isCreateDisabled,
    handlePickRepoFolder,
    handleSelectSource,
    handleLocationChange,
    handleNameChange,
    handleTaskPrefixChange,
    handleCreateRepo,
  };
}

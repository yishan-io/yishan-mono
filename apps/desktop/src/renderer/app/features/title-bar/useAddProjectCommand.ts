import { updateProjectConfig } from "@renderer/domains/workspace";
import type { ProjectWithWorkspaces } from "@shared/contracts/generated/daemon";
import { useState } from "react";

/** Owns the add-project-command dialog form state and saves a new command to the project config. */
export function useAddProjectCommand(selectedRepo: ProjectWithWorkspaces | undefined) {
  const [isAddCommandDialogOpen, setIsAddCommandDialogOpen] = useState(false);
  const [newCommandNameValue, setNewCommandNameValue] = useState("");
  const [newCommandLineValue, setNewCommandLineValue] = useState("");
  const [isSavingCommand, setIsSavingCommand] = useState(false);
  const [addCommandError, setAddCommandError] = useState("");
  const trimmedNewCommandNameValue = newCommandNameValue.trim();
  const trimmedNewCommandLineValue = newCommandLineValue.trim();
  const isAddCommandDisabled =
    !selectedRepo ||
    trimmedNewCommandNameValue.length === 0 ||
    trimmedNewCommandLineValue.length === 0 ||
    isSavingCommand;

  /** Resets the form fields and error without touching dialog visibility. */
  const resetForm = () => {
    setNewCommandNameValue("");
    setNewCommandLineValue("");
    setAddCommandError("");
  };

  /** Opens the dialog with an empty form. */
  const openDialog = () => {
    resetForm();
    setIsAddCommandDialogOpen(true);
  };

  /** Closes the dialog and clears the last save error. */
  const closeDialog = () => {
    setIsAddCommandDialogOpen(false);
    setAddCommandError("");
  };

  const handleSaveNewCommand = async () => {
    if (!selectedRepo || trimmedNewCommandNameValue.length === 0 || trimmedNewCommandLineValue.length === 0) {
      return;
    }

    const existingCommands = (selectedRepo.commands ?? []).filter(
      (item) => item.name.trim().length > 0 && item.command.trim().length > 0,
    );
    const duplicate = existingCommands.some(
      (item) => item.name.trim() === trimmedNewCommandNameValue || item.command.trim() === trimmedNewCommandLineValue,
    );
    if (duplicate) {
      setIsAddCommandDialogOpen(false);
      setNewCommandNameValue("");
      setNewCommandLineValue("");
      setAddCommandError("");
      return;
    }

    setIsSavingCommand(true);
    setAddCommandError("");
    try {
      await updateProjectConfig(selectedRepo.id, {
        name: selectedRepo.name,
        contextEnabled: selectedRepo.contextEnabled,
        icon: selectedRepo.icon ?? undefined,
        color: selectedRepo.color ?? undefined,
        setupScript: selectedRepo.setupScript ?? "",
        postScript: selectedRepo.postScript ?? "",
        commands: [
          ...existingCommands,
          {
            name: trimmedNewCommandNameValue,
            command: trimmedNewCommandLineValue,
          },
        ],
      });
      setIsAddCommandDialogOpen(false);
      setNewCommandNameValue("");
      setNewCommandLineValue("");
      setAddCommandError("");
    } catch (error) {
      console.error("Failed to add project command", error);
      setAddCommandError("Failed to save command. Please try again.");
    } finally {
      setIsSavingCommand(false);
    }
  };

  return {
    isAddCommandDialogOpen,
    newCommandNameValue,
    newCommandLineValue,
    isSavingCommand,
    addCommandError,
    isAddCommandDisabled,
    setNewCommandNameValue,
    setNewCommandLineValue,
    openDialog,
    closeDialog,
    handleSaveNewCommand,
  };
}

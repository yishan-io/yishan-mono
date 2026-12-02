import type { WorkspaceLifecycleScriptWarning } from "@shared/contracts/daemonEvents";
import { create } from "zustand";

type ScriptOutput = { workspaceName: string; warning: WorkspaceLifecycleScriptWarning };

type ScriptOutputStoreState = {
  /** The failed workspace script whose output dialog is open. */
  output: ScriptOutput | null;
  open: (output: ScriptOutput) => void;
  close: () => void;
};

export const scriptOutputStore = create<ScriptOutputStoreState>()((set) => ({
  output: null,
  open: (output) => set({ output }),
  close: () => set({ output: null }),
}));

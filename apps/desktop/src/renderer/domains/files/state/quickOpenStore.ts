import { create } from "zustand";

type QuickOpenState = { isOpen: boolean; open: () => void; close: () => void };

/** Whether the quick-open dialog is shown; a shortcut or a button elsewhere opens it. */
export const quickOpenStore = create<QuickOpenState>()((set) => ({
  isOpen: false,
  open: () => set({ isOpen: true }),
  close: () => set({ isOpen: false }),
}));

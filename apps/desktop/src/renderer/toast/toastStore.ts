import { generateId } from "@shared/ids/generateId";
import { create } from "zustand";

type ToastInput = {
  severity: "success" | "warning" | "error";
  title?: string;
  message: string;
  action?: { label: string; onClick: () => void };
};

export type Toast = ToastInput & { id: string };

type ToastStoreState = {
  /** The first toast shows; the others wait for it to go away. */
  queue: Toast[];
  dismiss: (id: string) => void;
};

export const toastStore = create<ToastStoreState>()((set) => ({
  queue: [],
  dismiss: (id) => set(({ queue }) => ({ queue: queue.filter((toast) => toast.id !== id) })),
}));

function isSameText(a: ToastInput, b: ToastInput): boolean {
  return a.severity === b.severity && a.title === b.title && a.message === b.message;
}

/** Shows one app-wide toast. A toast that already shows or waits with the same text is not repeated. */
export function showToast(input: ToastInput): void {
  toastStore.setState(({ queue }) =>
    queue.some((toast) => isSameText(toast, input)) ? {} : { queue: [...queue, { ...input, id: generateId() }] },
  );
}

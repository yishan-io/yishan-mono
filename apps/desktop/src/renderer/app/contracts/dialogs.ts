import { createContext, useContext, useEffect } from "react";

/** Lets a view tell the shell that a dialog of its own is open (global shortcuts pause meanwhile); App provides it. */
export type DialogRegistration = {
  /** Registers one open dialog; the returned function unregisters it. */
  register: () => () => void;
};

export const DialogRegistrationContext = createContext<DialogRegistration>({ register: () => () => undefined });

/** Registers the dialog with the shell while `open` is true. */
export function useDialogRegistration(open: boolean): void {
  const { register } = useContext(DialogRegistrationContext);
  useEffect(() => {
    if (!open) return;
    return register();
  }, [open, register]);
}

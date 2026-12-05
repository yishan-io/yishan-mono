import { fireEvent, screen, within } from "@testing-library/react";

const ACCESS_KEY = "settings.customize.agents.access";

/** Opens the dialog's Access select (showing `current`) and picks `next`: "", "read" or "write". */
export function selectAccess(current: "" | "read" | "write", next: "" | "read" | "write"): void {
  const dialog = screen.getByRole("dialog");
  fireEvent.mouseDown(within(dialog).getByText(`${ACCESS_KEY}.${current || "inferred"}`));
  fireEvent.click(within(screen.getByRole("listbox")).getByText(`${ACCESS_KEY}.${next || "inferred"}`));
}

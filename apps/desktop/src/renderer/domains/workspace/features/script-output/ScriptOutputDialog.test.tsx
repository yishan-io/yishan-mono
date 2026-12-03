// @vitest-environment jsdom

import { toastStore } from "@renderer/toast/toastStore";
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { scriptOutputStore } from "../../features/script-output/scriptOutputStore";
import { notifyLifecycleScriptWarnings } from "../../subscriptions/lifecycleWarnings";
import { ScriptOutputDialog } from "./ScriptOutputDialog";

beforeAll(async () => {
  const { initI18n, i18n } = await import("@renderer/i18n");
  await initI18n();
  await i18n.changeLanguage("en");
});

afterEach(() => {
  cleanup();
  toastStore.setState({ queue: [] });
  scriptOutputStore.setState({ output: null });
});

const warning = {
  scriptKind: "setup" as const,
  timedOut: false,
  message: "pnpm install failed",
  command: "pnpm install",
  stdoutExcerpt: "stdout sample",
  stderrExcerpt: "stderr sample",
  exitCode: 1,
  signal: null,
  logFilePath: "/tmp/setup.log",
};

describe("ScriptOutputDialog", () => {
  it("opens from the action of a script warning toast", async () => {
    render(<ScriptOutputDialog />);
    notifyLifecycleScriptWarnings("Feature A", [warning]);

    const toast = toastStore.getState().queue[0];
    expect(toast).toMatchObject({
      severity: "warning",
      title: "Workspace setup script failed",
      message: "Feature A: pnpm install failed",
    });
    act(() => toast?.action?.onClick());

    expect(await screen.findByText("Workspace script output")).toBeTruthy();
    expect(screen.getByText("stderr sample")).toBeTruthy();
    expect(screen.getByText("stdout sample")).toBeTruthy();
  });

  it("shows nothing without warnings, and one toast per warning in order", () => {
    notifyLifecycleScriptWarnings("Feature A", undefined);
    notifyLifecycleScriptWarnings("Feature A", []);
    expect(toastStore.getState().queue).toEqual([]);

    notifyLifecycleScriptWarnings("Feature A", [
      { ...warning, message: "first" },
      { ...warning, message: "second" },
    ]);
    expect(toastStore.getState().queue.map((toast) => toast.message)).toEqual([
      "Feature A: first",
      "Feature A: second",
    ]);
  });
});

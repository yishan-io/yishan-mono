import { describe, expect, it } from "vitest";
import { parseComputerUseCall } from "./computerUse";

const STATE = 'App=com.apple.TextEdit (pid 1)\nWindow: "Untitled", App: TextEdit.\n0 standard window Untitled';

describe("parseComputerUseCall", () => {
  it.each([
    ["click", { app: "TextEdit", element_index: "46" }, "click", "#46"],
    ["click", { app: "TextEdit", x: 10.4, y: 20 }, "click", "(10, 20)"],
    ["click", { app: "TextEdit", element_index: "3", mouse_button: "right" }, "rightClick", "#3"],
    ["click", { app: "TextEdit", element_index: "3", click_count: 2 }, "doubleClick", "#3"],
    ["drag", { app: "F", from_x: 1, from_y: 2, to_x: 3, to_y: 4 }, "drag", "(1, 2) → (3, 4)"],
    ["query", { app: "F", role: "button", text: "Save" }, "find", 'button "Save"'],
    ["get_app_state", { app: "TextEdit" }, "look", ""],
    ["list_apps", {}, "listApps", ""],
    ["perform_secondary_action", { app: "F", element_index: "0", action: "Raise" }, "secondaryAction", "Raise #0"],
    ["press_key", { app: "F", key: "cmd+n" }, "pressKey", "cmd+n"],
    ["scroll", { app: "F", element_index: "1", direction: "down" }, "scroll", "down #1"],
    ["set_value", { app: "F", element_index: "2", value: "x" }, "setValue", '#2 = "x"'],
    ["select_text", { app: "F", element_index: "2", text: "foo" }, "selectText", '"foo"'],
    ["type_text", { app: "TextEdit", text: "Hello from ys." }, "typeText", '"Hello from ys."'],
  ])("describes %s with %j", (tool, args, action, target) => {
    expect(parseComputerUseCall(tool, args, "")).toMatchObject({ action, target });
  });

  it("reads the app and the window it showed after the call", () => {
    const call = parseComputerUseCall("type_text", { app: "TextEdit", text: "hi" }, STATE);
    expect(call).toMatchObject({ app: "TextEdit", window: "Untitled" });
    expect(call.entries).toEqual([
      ["app", "TextEdit"],
      ["text", "hi"],
    ]);
  });
});

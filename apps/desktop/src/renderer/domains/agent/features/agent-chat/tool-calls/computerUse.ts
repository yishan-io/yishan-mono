import type { ComputerUseAction } from "@renderer/ui/agent/tool-cards/ComputerUseToolCard";
import { argumentEntries, truncate } from "./mcp";

/** A computer-use call as its card shows it. */
export type ComputerUseCall = {
  action: ComputerUseAction;
  /** What the action was done to or with, such as "#46" or the text typed. */
  target: string;
  /** The app the call acted in. */
  app: string;
  /** The window the app showed after the call, from its result. */
  window: string;
  entries: [string, string][];
};

type Args = Readonly<Record<string, unknown>>;

/** Describes a call to a computer-use server's tool from its arguments and result. */
export function parseComputerUseCall(tool: string, args: Args, output: string): ComputerUseCall {
  const { action, target } = describe(tool, args);
  return {
    action,
    target,
    app: text(args.app),
    window: windowOf(output),
    entries: argumentEntries(args),
  };
}

function describe(tool: string, args: Args): { action: ComputerUseAction; target: string } {
  switch (tool) {
    case "click":
      return { action: clickAction(args), target: element(args) || point(args.x, args.y) };
    case "drag":
      return { action: "drag", target: `${point(args.from_x, args.from_y)} → ${point(args.to_x, args.to_y)}` };
    case "query":
      return { action: "find", target: [text(args.role), quoted(args.text)].filter(Boolean).join(" ") };
    case "get_app_state":
      return { action: "look", target: "" };
    case "list_apps":
      return { action: "listApps", target: "" };
    case "perform_secondary_action":
      return { action: "secondaryAction", target: [text(args.action), element(args)].filter(Boolean).join(" ") };
    case "press_key":
      return { action: "pressKey", target: text(args.key) };
    case "scroll":
      return { action: "scroll", target: [text(args.direction), element(args)].filter(Boolean).join(" ") };
    case "set_value":
      return { action: "setValue", target: [element(args), quoted(args.value)].filter(Boolean).join(" = ") };
    case "select_text":
      return { action: "selectText", target: quoted(args.text) };
    default:
      return { action: "typeText", target: quoted(args.text) };
  }
}

function clickAction(args: Args): ComputerUseAction {
  if (args.mouse_button === "right") return "rightClick";
  return typeof args.click_count === "number" && args.click_count >= 2 ? "doubleClick" : "click";
}

/** The element a call names by its index in the app's state, such as "#46". */
function element(args: Args): string {
  const index = text(args.element_index);
  return index ? `#${index}` : "";
}

function point(x: unknown, y: unknown): string {
  return typeof x === "number" && typeof y === "number" ? `(${Math.round(x)}, ${Math.round(y)})` : "";
}

function quoted(value: unknown): string {
  const shown = text(value);
  return shown ? `"${truncate(shown)}"` : "";
}

function text(value: unknown): string {
  if (typeof value === "number") return String(value);
  return typeof value === "string" ? value.trim() : "";
}

/** The window an app state names: its line `Window: "Untitled", App: TextEdit.` */
function windowOf(output: string): string {
  return /^Window: "(.*)", App: /m.exec(output)?.[1] ?? "";
}

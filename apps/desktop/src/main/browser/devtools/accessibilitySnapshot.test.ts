import { describe, expect, it } from "vitest";
import { type AXNode, renderAccessibilityTree } from "./accessibilitySnapshot";

const v = (value: unknown) => ({ value });

const nodes: AXNode[] = [
  { nodeId: "1", role: v("RootWebArea"), name: v("Shop"), childIds: ["2", "9"] },
  { nodeId: "2", role: v("generic"), childIds: ["3", "5", "7"], backendDOMNodeId: 20 },
  { nodeId: "3", role: v("heading"), name: v("Cart"), properties: [{ name: "level", value: v(1) }], childIds: ["4"] },
  { nodeId: "4", role: v("StaticText"), name: v("Cart"), childIds: ["4a"] },
  { nodeId: "4a", role: v("InlineTextBox"), name: v("Cart") },
  {
    nodeId: "5",
    role: v("button"),
    name: v("Checkout"),
    backendDOMNodeId: 50,
    properties: [
      { name: "disabled", value: v(true) },
      { name: "focused", value: v(false) },
    ],
    childIds: ["6"],
  },
  { nodeId: "6", role: v("StaticText"), name: v("Checkout") },
  {
    nodeId: "7",
    role: v("textbox"),
    name: v("Coupon"),
    value: v("SAVE10"),
    backendDOMNodeId: 70,
    properties: [
      { name: "invalid", value: v("true") },
      { name: "expanded", value: v(false) },
    ],
  },
  { nodeId: "9", role: v("paragraph"), ignored: true, childIds: ["10"] },
  { nodeId: "10", role: v("StaticText"), name: v("Free   shipping") },
];

describe("renderAccessibilityTree", () => {
  it("renders named nodes as indented lines, folding away structural and ignored ones", () => {
    expect(renderAccessibilityTree(nodes, 10_000)).toEqual({
      text: [
        '- RootWebArea "Shop"',
        '  - heading "Cart" [level=1]',
        '  - button "Checkout" [disabled] [ref=50]',
        '  - textbox "Coupon" value="SAVE10" [invalid] [collapsed] [ref=70]',
        '  - text "Free shipping"',
      ].join("\n"),
      truncated: false,
    });
  });

  it("starts at the node of a DOM element", () => {
    expect(renderAccessibilityTree(nodes, 10_000, 50)?.text).toBe('- button "Checkout" [disabled] [ref=50]');
    expect(renderAccessibilityTree(nodes, 10_000, 999)).toBeUndefined();
  });

  it("stops at the length limit and says so", () => {
    const result = renderAccessibilityTree(nodes, 50);
    expect(result).toEqual({
      text: ['- RootWebArea "Shop"', '  - heading "Cart" [level=1]', "… (snapshot truncated)"].join("\n"),
      truncated: true,
    });
  });
});

import { describe, expect, it } from "vitest";
import { INSPECT_MESSAGE_TYPE } from "./inspectScripts";
import { type PickedElement, describePickedElement, labelOf, parsePickedElement, visibleBoxOf } from "./pickedElement";

const element: PickedElement = {
  tag: "button",
  id: "save",
  classes: ["btn", "primary", "large"],
  xpath: '//button[@id="save"]',
  selector: "#save",
  text: "Save",
  html: '<button id="save" class="btn primary large">Save</button>',
  styles: { display: "flex", color: "rgb(0, 0, 0)" },
  rect: { left: 10, top: 20, width: 100, height: 30 },
  viewport: { width: 800, height: 600 },
};

describe("parsePickedElement", () => {
  it("reads the inspect script's message", () => {
    const message = JSON.stringify({ type: INSPECT_MESSAGE_TYPE, ...element, styles: { ...element.styles, bad: 1 } });
    expect(parsePickedElement(message)).toEqual(element);
  });

  it("ignores other console messages and malformed reports", () => {
    expect(parsePickedElement(undefined)).toBeUndefined();
    expect(parsePickedElement("hello")).toBeUndefined();
    expect(parsePickedElement("{not json")).toBeUndefined();
    expect(parsePickedElement(JSON.stringify({ ...element, type: "other" }))).toBeUndefined();
    expect(parsePickedElement(JSON.stringify({ type: INSPECT_MESSAGE_TYPE, tag: "div" }))).toBeUndefined();
  });
});

describe("labelOf", () => {
  it("names the element by tag, id and its first two classes, shortened when long", () => {
    expect(labelOf(element)).toBe("button#save.btn.primary");
    expect(labelOf({ ...element, id: "", classes: [] })).toBe("button");
    expect(labelOf({ ...element, id: "x".repeat(60) })).toHaveLength(48);
  });
});

describe("describePickedElement", () => {
  it("tells where the element is, how it looks and its markup", () => {
    expect(describePickedElement(element, { url: "http://localhost:3000/", title: "App" })).toBe(
      [
        'Element `button#save.btn.primary` on "App" (http://localhost:3000/)',
        "Selector: #save",
        'XPath: //button[@id="save"]',
        "Box: 100×30 at (10, 20) in a 800×600 viewport",
        "Text: Save",
        "Computed styles: display: flex; color: rgb(0, 0, 0)",
        "HTML:",
        "```html",
        '<button id="save" class="btn primary large">Save</button>',
        "```",
      ].join("\n"),
    );
  });

  it("leaves out what the element does not have", () => {
    const bare = { ...element, text: "", styles: {}, html: "", selector: "", xpath: "" };
    expect(describePickedElement(bare, { url: "", title: "" })).toBe(
      [
        "Element `button#save.btn.primary` on (blank page)",
        "Selector: (none)",
        "XPath: (none)",
        "Box: 100×30 at (10, 20) in a 800×600 viewport",
      ].join("\n"),
    );
  });
});

describe("visibleBoxOf", () => {
  it("clips the element to the viewport", () => {
    expect(visibleBoxOf(element)).toEqual(element.rect);
    expect(visibleBoxOf({ ...element, rect: { left: -50, top: 580, width: 100, height: 100 } })).toEqual({
      left: 0,
      top: 580,
      width: 50,
      height: 20,
    });
  });

  it("is undefined when the element is off screen or empty", () => {
    expect(visibleBoxOf({ ...element, rect: { left: 0, top: 700, width: 10, height: 10 } })).toBeUndefined();
    expect(visibleBoxOf({ ...element, rect: { left: 0, top: 0, width: 0, height: 10 } })).toBeUndefined();
  });
});

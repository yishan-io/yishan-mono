// @vitest-environment jsdom

import { cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { FaviconIcon } from "./FaviconIcon";

afterEach(cleanup);

describe("FaviconIcon", () => {
  it("shows the next page's favicon after one failed to load", () => {
    const { container, rerender } = render(<FaviconIcon url="https://a.test/icon.png" size={14} />);
    fireEvent.error(container.querySelector("img") as HTMLImageElement);
    expect(container.querySelector("img")).toBeNull();

    rerender(<FaviconIcon url="https://b.test/icon.png" size={14} />);

    expect(container.querySelector("img")?.getAttribute("src")).toBe("https://b.test/icon.png");
  });
});

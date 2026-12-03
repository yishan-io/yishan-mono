// @vitest-environment jsdom

import { cleanup, render } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { FocusableRow } from "./FocusableRow";

afterEach(cleanup);

it("scrolls into view when it becomes the focused row", () => {
  const scrollIntoView = vi.fn();
  Element.prototype.scrollIntoView = scrollIntoView;

  const { rerender } = render(<FocusableRow focused={false}>row</FocusableRow>);
  expect(scrollIntoView).not.toHaveBeenCalled();

  rerender(<FocusableRow focused>row</FocusableRow>);
  expect(scrollIntoView).toHaveBeenCalledOnce();
});

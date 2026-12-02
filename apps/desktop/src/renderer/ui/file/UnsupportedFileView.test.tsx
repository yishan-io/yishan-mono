// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { UnsupportedFileView } from "./UnsupportedFileView";

afterEach(cleanup);

describe("UnsupportedFileView", () => {
  it.each([
    ["type", "files.unsupported.hint"],
    ["size", "files.unsupported.hintLarge"],
  ] as const)("explains the %s reason", (reason, hint) => {
    render(<UnsupportedFileView path="data/file" reason={reason} />);

    expect(screen.getByText(hint)).toBeTruthy();
  });
});

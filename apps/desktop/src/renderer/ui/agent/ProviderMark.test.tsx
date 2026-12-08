// @vitest-environment jsdom

import { cleanup, render } from "@testing-library/react";
import { renderToStaticMarkup } from "react-dom/server";
import { LuServer } from "react-icons/lu";
import { afterEach, expect, it } from "vitest";
import { ProviderMark } from "./ProviderMark";

afterEach(cleanup);

it("draws a server mark for a custom endpoint, even under a known provider id", () => {
  const server = renderToStaticMarkup(<LuServer size={16} aria-hidden />);
  const { container: custom } = render(<ProviderMark providerId="openai-2" isCustom size={16} />);
  const { container: brand } = render(<ProviderMark providerId="openai" size={16} />);

  expect(custom.querySelector("svg")?.outerHTML).toBe(server);
  expect(brand.querySelector("svg")?.outerHTML).not.toBe(server);
});

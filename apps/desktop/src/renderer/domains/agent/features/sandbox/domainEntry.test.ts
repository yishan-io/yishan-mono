import { describe, expect, it } from "vitest";
import { toDomainEntry } from "./domainEntry";

describe("toDomainEntry", () => {
  it.each([
    ["example.com", "example.com"],
    ["  API.Example.com. ", "api.example.com"],
    ["*.Example.com", "*.example.com"],
    ["https://example.com:8443/path?q=1", "example.com"],
    ["example.com/path", "example.com"],
    ["münchen.de", "xn--mnchen-3ya.de"],
    ["192.168.0.2", "192.168.0.2"],
    ["2001:DB8::1", "2001:db8::1"],
    ["devbox", "devbox"],
  ])("reads %j as %j", (input, entry) => {
    expect(toDomainEntry(input)).toBe(entry);
  });

  it.each(["", "*", "*.", "a b", "*.*.com", "https://"])("refuses %j", (input) => {
    expect(toDomainEntry(input)).toBeNull();
  });
});

import { describe, expect, it } from "vitest";
import { isDevAddress } from "./devAddress";

describe("isDevAddress", () => {
  it("accepts local development pages", () => {
    for (const url of [
      "http://localhost:3000/",
      "https://localhost/x",
      "http://app.localhost:5173",
      "http://printer.local",
      "http://127.0.0.1:8080",
      "http://127.1.2.3",
      "http://[::1]:5173/",
      "http://192.168.1.20:3000",
      "yishan-file://workspace/index.html",
    ]) {
      expect(isDevAddress(url, ["192.168.1.20"]), url).toBe(true);
    }
  });

  it("refuses other sites, other machines and other schemes", () => {
    for (const url of [
      "https://github.com/",
      "http://localhost.evil.com",
      "http://192.168.1.21:3000",
      "http://10.0.0.1",
      "file:///etc/passwd",
      "about:blank",
      "",
      "not a url",
    ]) {
      expect(isDevAddress(url, ["192.168.1.20"]), url).toBe(false);
    }
  });
});

import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

import en from "@/i18n/locales/en.json";
import zh from "@/i18n/locales/zh.json";

/** Plural forms collapse onto their key: Chinese has one form where English has `_one` and `_other`. */
function keysOf(value: unknown, prefix = ""): string[] {
  if (typeof value !== "object" || value === null) return [prefix.replace(/_(one|other)$/, "")];
  return Object.entries(value).flatMap(([key, child]) => keysOf(child, prefix ? `${prefix}.${key}` : key));
}

function filesUnder(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    return statSync(full).isDirectory() ? filesUnder(full) : full.endsWith(".tsx") ? [full] : [];
  });
}

/** Text a view shows: JSX text with a word in it, or a word-bearing string literal handed to a text prop. */
const HARDCODED = [
  /(?<![=-])>[^<>{}=]*[A-Za-z]{2,}[^<>{}=]*</,
  /^\s*[A-Z][A-Za-z]+( [A-Za-z]+)+[.…]?\s*$/,
  /\b(label|title|text|placeholder|accessibilityLabel)="[^"]*[A-Za-z]{2,}[^"]*"/,
];

/** Terminal key caps, the same in every language. */
const ALLOWED = [">ctrl<"];

describe("locales", () => {
  it("gives Chinese every English key and nothing more", () => {
    expect([...new Set(keysOf(zh))].sort()).toEqual([...new Set(keysOf(en))].sort());
  });

  it("leaves no user-facing English in the views", () => {
    const root = path.resolve(__dirname, "..");
    const offenders = [...filesUnder(path.join(root, "views")), ...filesUnder(path.join(root, "app"))].flatMap((file) =>
      readFileSync(file, "utf8")
        .split("\n")
        .map((line, index) => ({ line: line.trim(), where: `${path.relative(root, file)}:${index + 1}` }))
        .filter(({ line }) => !line.startsWith("//") && !line.startsWith("*") && !line.startsWith("/**"))
        .filter(({ line }) => !line.startsWith("import ") && !/^[A-Z][A-Za-z]+,$/.test(line))
        .filter(({ line }) => HARDCODED.some((pattern) => pattern.test(line)))
        .filter(({ line }) => !ALLOWED.some((allowed) => line.includes(allowed)))
        .map(({ line, where }) => `${where} ${line}`),
    );
    expect(offenders).toEqual([]);
  });
});

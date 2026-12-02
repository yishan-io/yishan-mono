/**
 * Checks (or with --fix, inserts) the blank lines Biome keeps but never adds:
 *   - after an import block,
 *   - before a top-level function, class, interface, JSDoc block or object/type declaration
 *     that follows other top-level code, and before any top-level statement that follows a
 *     closing brace,
 *   - between class members.
 * Consecutive one-line top-level statements (e.g. a run of `const`s) are left together, and lines
 * inside multi-line template literals are never touched.
 *
 * Usage: node scripts/blankLines.mjs [--fix] <dir-or-file>...
 */

import { readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const TOP_LEVEL_START = /^(export |async function |function |class |const |let |type |interface |\/\*\*|\/\/)/;
const BLOCK_START = /^(export )?(default )?(async )?(function|class|interface)\b|^\/\*\*|^export (const|type) \w+ = \{?$/;
const CLASS_MEMBER = /^ {2}(\/\*\*|\/\/|(private |public |protected |readonly |static |async |get |set )*[A-Za-z_#][\w]*\s*[(<=:]|constructor\()/;
const SKIPPED_DIRS = new Set(["node_modules", "generated", "public", "dist"]);

/** Counts unescaped backticks, so the caller can tell whether a template literal is still open. */
function countBackticks(line) {
  let count = 0;
  for (let index = 0; index < line.length; index += 1) {
    if (line[index] === "\\") {
      index += 1;
    } else if (line[index] === "`") {
      count += 1;
    }
  }
  return count;
}

function needsBlankLineBefore(previous, line) {
  if (!previous.trim() || !line.trim()) {
    return false;
  }
  const isImport = (text) => text.startsWith("import ") || text.startsWith("} from");
  if (isImport(previous)) {
    return !isImport(line) && !line.startsWith(" ");
  }
  if (/[,({[]$/.test(previous.trimEnd()) || /^\s*(\/\*\*|\*|\/\/|@)/.test(previous)) {
    return false;
  }
  if (TOP_LEVEL_START.test(line)) {
    return previous.startsWith("}") || (BLOCK_START.test(line) && !/^\s/.test(previous));
  }
  return CLASS_MEMBER.test(line) && /^ {2}\}/.test(previous);
}

/** Returns the fixed text and the number of blank lines it adds. */
function addBlankLines(text) {
  const output = [];
  let added = 0;
  let inTemplate = false;
  for (const line of text.split("\n")) {
    if (!inTemplate && needsBlankLineBefore(output.at(-1) ?? "", line)) {
      output.push("");
      added += 1;
    }
    output.push(line);
    if (countBackticks(line) % 2 === 1) {
      inTemplate = !inTemplate;
    }
  }
  return { text: output.join("\n"), added };
}

function* sourceFiles(path) {
  if (statSync(path).isDirectory()) {
    for (const entry of readdirSync(path)) {
      if (!SKIPPED_DIRS.has(entry)) {
        yield* sourceFiles(join(path, entry));
      }
    }
  } else if (/\.(ts|tsx|mts|mjs)$/.test(path)) {
    yield path;
  }
}

const args = process.argv.slice(2);
const fix = args.includes("--fix");
let total = 0;
for (const root of args.filter((arg) => arg !== "--fix")) {
  for (const file of sourceFiles(root)) {
    const { text, added } = addBlankLines(readFileSync(file, "utf8"));
    if (added === 0) {
      continue;
    }
    total += added;
    console.log(`${file}: ${added} missing blank line${added === 1 ? "" : "s"}`);
    if (fix) {
      writeFileSync(file, text);
    }
  }
}

if (total > 0 && !fix) {
  console.error(`\n${total} missing blank lines. Run with --fix to add them.`);
  process.exit(1);
}

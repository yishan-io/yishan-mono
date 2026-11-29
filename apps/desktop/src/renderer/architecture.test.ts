// @vitest-environment node

/**
 * Architecture test: the Renderer dependency rules documented in
 * apps/desktop/ARCHITECTURE.md.
 *
 * Every rule scans production files (tests, testSetup, testRender and
 * testUtils are excluded) and must report nothing. Two rules carry recorded
 * debt in architecture.debt.ts: the debt lists may only shrink, so a rule
 * fails on a new violation and on a listed violation that no longer occurs.
 */

import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { beforeAll, describe, expect, it } from "vitest";
import { DOMAIN_CYCLE_DEBT, OVERSIZED_FILE_DEBT, QUERY_KEY_LITERAL_DEBT } from "./architecture.debt";

const RENDERER_ROOT = resolve(dirname(fileURLToPath(import.meta.url)));
const SHARED_ROOT = resolve(RENDERER_ROOT, "../shared");
const MAIN_ROOT = resolve(RENDERER_ROOT, "../main");

const MAX_COMPONENT_LINES = 300;
const MAX_FILE_LINES = 500;

/** Renderer files that may type-import main-process bridge contracts. */
const ALLOWED_MAIN_CONTRACT_TYPE_IMPORTS = [
  "app/commands/appCommands.ts:../../../main/bridge/auth",
  "app/commands/appCommands.ts:../../../main/bridge/updates",
  "domains/browser/host/browserHost.ts:../../../../main/bridge/browser",
  "domains/session/commands/sessionCommands.ts:../../../../main/bridge/daemon",
  "domains/settings/commands/settingsCommands.ts:../../../../main/bridge/daemon",
  "global.d.ts:@main/bridge/desktopBridge",
  "platform/hostBridge.ts:../../main/bridge/desktopBridge",
] as const;

/** Root directories that were removed and must not return. */
const REMOVED_ROOT_DIRECTORIES = [
  "async",
  "ids",
  "path",
  "version",
  "components",
  "commands",
  "helpers",
  "stores",
  "runtime",
  "ui/hooks",
];

const RULES = {
  "R1-ui-transport": "UI (ui/, app/routes/, Domain ui/, features/, hooks/) must not value-import api/ or rpc/",
  "R1-ui-main": "UI must not import electron or main-process code",
  "R1b-ui-shared-contracts": "UI must not import @shared/contracts DTOs",
  "R4-commands-views": "Commands must not import views (ui/)",
  "R6-state-layer": "State files must not import transport, electron, Commands, Runtime or another Domain's State",
  "R8-infra-ui": "api/ and rpc/ must not import Domain UI, app routes or shared ui",
  "R9-shared-ui": "Shared ui/ must not import Domains, app, api, rpc or main-process code",
  "R10-workspace-state-workbench": "Workspace State must not import Workbench",
  "R11-workbench-product": "Workbench (outside commands/) must not value-import product Domains",
  "R12-store-action-async": "Store actions must stay synchronous",
  "R13-getter-file": "Domain State must not add *Getter(s) files",
  "R14-cross-domain-deep": "Domains import other Domains only through their root index.ts",
  "R15-domain-imports-app": "Domain code must not import app",
  "R16-app-deep-import": "app imports Domains only through their root index.ts",
  "R17-domain-self-index": "Domain code must not value-import its own root index",
  "R19-rpc-whitelist":
    "Only app/events, app/runtime, events/ and Domain boundary directories import rpc, and only rpc/index",
  "R20-layer-transport": "Domain state/, hooks/, ui/ and features/ must not import api/ or rpc/",
  "R21-events-leaf": "events/ must not import app or Domains",
  "R22-shared-leaf": "src/shared must not import Renderer, Main or Domains",
  "R23-removed-root-dirs": "Removed root directories must not be imported",
  "R24-platform-leaf": "platform/ must not import app or Domains",
  "R25-generic-bucket": "Domains must not use model/, services/, rules/ or infrastructure/ buckets",
  "R26-technical-index": "Technical directories (state/, commands/, hooks/, ui/, ...) must not have index.ts",
  "R27-utils-suffix": "Files must not end in Utils or Helpers",
  "R28-domain-ui-business": "Domain ui/ must not value-import State, Commands, transport, Runtime or Subscriptions",
  "R32-queries-react-free": "Domain queries/ must not import React or Domain views and hooks",
} as const;

type RuleName = keyof typeof RULES;
type Violation = { rule: RuleName; file: string; target: string };
type ImportRef = { spec: string; isTypeOnly: boolean; isDynamic?: boolean };

function walkFiles(dir: string, out: string[] = []): string[] {
  if (!existsSync(dir)) return out;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === "node_modules" || entry.name === "public" || entry.name === "generated") continue;
      walkFiles(path, out);
    } else if (/\.(ts|tsx)$/.test(entry.name) && !/\.(test|testSetup|testRender|testUtils)\./.test(entry.name)) {
      out.push(path);
    }
  }
  return out;
}

function parse(path: string): ts.SourceFile {
  const kind = path.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
  return ts.createSourceFile(path, readFileSync(path, "utf8"), ts.ScriptTarget.Latest, true, kind);
}

function extractImports(sf: ts.SourceFile): ImportRef[] {
  const out: ImportRef[] = [];
  const visit = (node: ts.Node) => {
    if (ts.isImportDeclaration(node) && ts.isStringLiteral(node.moduleSpecifier)) {
      const clause = node.importClause;
      const namedTypeOnly =
        clause?.namedBindings !== undefined &&
        ts.isNamedImports(clause.namedBindings) &&
        clause.namedBindings.elements.length > 0 &&
        clause.namedBindings.elements.every((element) => element.isTypeOnly);
      out.push({ spec: node.moduleSpecifier.text, isTypeOnly: Boolean(clause?.isTypeOnly || namedTypeOnly) });
    }
    if (
      ts.isImportEqualsDeclaration(node) &&
      ts.isExternalModuleReference(node.moduleReference) &&
      ts.isStringLiteral(node.moduleReference.expression)
    ) {
      out.push({ spec: node.moduleReference.expression.text, isTypeOnly: node.isTypeOnly });
    }
    // Lazy `import("...")` is still a dependency between units.
    if (
      ts.isCallExpression(node) &&
      node.expression.kind === ts.SyntaxKind.ImportKeyword &&
      node.arguments[0] !== undefined &&
      ts.isStringLiteral(node.arguments[0]) &&
      !ts.isImportTypeNode(node.parent)
    ) {
      out.push({ spec: node.arguments[0].text, isTypeOnly: false, isDynamic: true });
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return out;
}

function resolveSpecifier(spec: string, fromFile: string): string | null {
  if (spec.startsWith("@renderer/")) return join(RENDERER_ROOT, spec.slice("@renderer/".length));
  if (spec.startsWith("@shared/")) return join(SHARED_ROOT, spec.slice("@shared/".length));
  if (spec.startsWith("@main/")) return join(MAIN_ROOT, spec.slice("@main/".length));
  if (spec.startsWith("./") || spec.startsWith("../")) return resolve(join(dirname(fromFile), spec));
  return null;
}

const toPosix = (path: string) => path.replace(/\\/g, "/");
const domainOf = (rel: string) => /^domains\/([^/]+)/.exec(rel)?.[1];
const isUnder = (rel: string, dir: string) => rel === dir || rel.startsWith(`${dir}/`);

/**
 * The top-level unit a renderer path belongs to: `domains/<name>` for Domain
 * code, otherwise the first path segment (app, api, rpc, events, shortcuts...).
 */
function unitOf(rel: string): string | null {
  if (rel.startsWith("..")) return null;
  const domain = domainOf(rel);
  if (domain) return `domains/${domain}`;
  const first = rel.split("/")[0] ?? "";
  return first.includes(".") ? null : first;
}

/** Applies the per-import rules for one import of one file. */
function checkImport(rel: string, imp: ImportRef, relT: string, relS: string, push: (rule: RuleName) => void): void {
  const isUi = isUnder(rel, "ui") || isUnder(rel, "app/routes") || /^domains\/[^/]+\/(ui|features|hooks)\//.test(rel);
  const isTransport = isUnder(relT, "api") || isUnder(relT, "rpc");
  const isMain = relT.startsWith("../main/") || imp.spec === "electron";
  const srcDomain = domainOf(rel);
  const tgtDomain = domainOf(relT);
  const isPublicStateSurface = /\/state\/[^/]+(Selectors|Actions)(\.ts)?$/.test(relT);
  const tgtRest = relT.replace(/^domains\/[^/]+\/?/, "");

  if (isUi && !imp.isTypeOnly && isTransport) push("R1-ui-transport");
  if (isUi && isMain) push("R1-ui-main");
  if (isUi && relS.startsWith("contracts/")) push("R1b-ui-shared-contracts");
  if (/^domains\/[^/]+\/commands\//.test(rel) && (isUnder(relT, "ui") || /^domains\/[^/]+\/ui\//.test(relT))) {
    push("R4-commands-views");
  }
  if (/^domains\/[^/]+\/state\//.test(rel) && !isPublicStateSurface) {
    const otherState = relT.includes("/state/") && tgtDomain !== srcDomain;
    if (isTransport || isMain || relT.includes("/commands/") || relT.includes("/runtime/") || otherState) {
      push("R6-state-layer");
    }
  }
  if (
    (isUnder(rel, "api") || isUnder(rel, "rpc")) &&
    (/^domains\/[^/]+\/ui\//.test(relT) || isUnder(relT, "app/routes") || isUnder(relT, "ui"))
  ) {
    push("R8-infra-ui");
  }
  if (isUnder(rel, "ui") && (isUnder(relT, "domains") || isUnder(relT, "app") || isTransport || isMain))
    push("R9-shared-ui");
  if (rel.startsWith("domains/workspace/state/") && isUnder(relT, "domains/workbench"))
    push("R10-workspace-state-workbench");
  if (
    !imp.isTypeOnly &&
    srcDomain === "workbench" &&
    !rel.startsWith("domains/workbench/commands/") &&
    tgtDomain !== undefined &&
    tgtDomain !== "workbench"
  ) {
    push("R11-workbench-product");
  }
  if (srcDomain && tgtDomain && srcDomain !== tgtDomain && tgtRest !== "" && tgtRest !== "index.ts") {
    push("R14-cross-domain-deep");
  }
  if (srcDomain && isUnder(relT, "app")) push("R15-domain-imports-app");
  if (isUnder(rel, "app") && tgtDomain && tgtRest !== "" && tgtRest !== "index.ts") push("R16-app-deep-import");
  if (!imp.isTypeOnly && srcDomain && (relT === `domains/${srcDomain}` || relT === `domains/${srcDomain}/index`)) {
    push("R17-domain-self-index");
  }
  if (isUnder(relT, "rpc") && !isUnder(rel, "rpc")) {
    const allowedImporter =
      isUnder(rel, "app/events") ||
      isUnder(rel, "app/runtime") ||
      isUnder(rel, "events") ||
      /^domains\/[^/]+\/(daemon|api|host|persistence)\//.test(rel);
    if (!allowedImporter || !(relT === "rpc" || relT.startsWith("rpc/index"))) push("R19-rpc-whitelist");
  }
  if (isTransport && /^domains\/[^/]+\/(state|hooks|ui|features)\//.test(rel)) push("R20-layer-transport");
  if (isUnder(rel, "events") && (isUnder(relT, "app") || isUnder(relT, "domains"))) push("R21-events-leaf");
  if (rel.startsWith("../shared/") && relT !== "" && !relT.startsWith("../shared/")) push("R22-shared-leaf");
  if (REMOVED_ROOT_DIRECTORIES.some((dir) => isUnder(relT, dir))) push("R23-removed-root-dirs");
  if (isUnder(rel, "platform") && (isUnder(relT, "app") || isUnder(relT, "domains"))) push("R24-platform-leaf");
  if (/^domains\/[^/]+\/queries\//.test(rel)) {
    const isReact = imp.spec === "react" || imp.spec === "react-dom" || imp.spec.startsWith("react/");
    if (isReact || /^domains\/[^/]+\/(ui|features|hooks)\//.test(relT)) push("R32-queries-react-free");
  }
  if (/^domains\/[^/]+\/ui\//.test(rel) && !imp.isTypeOnly) {
    const business = ["/state/", "/commands/", "/api/", "/daemon/", "/host/", "/rpc/", "/runtime/", "/subscriptions/"];
    if (business.some((part) => relT.includes(part)) || isTransport || imp.spec.startsWith("zustand")) {
      push("R28-domain-ui-business");
    }
  }
}

/** Applies the per-file rules (location, name and store-action shape). */
function checkFile(rel: string, sf: ts.SourceFile, push: (rule: RuleName, target: string) => void): void {
  if (/^domains\/[^/]+\/(model|services|rules|infrastructure)\//.test(rel)) push("R25-generic-bucket", "bucket");
  if (
    /^domains\/[^/]+\/(state|commands|hooks|ui|daemon|api|host|subscriptions|runtime)\/(?:[^/]+\/)*index\.ts$/.test(rel)
  ) {
    push("R26-technical-index", "index.ts");
  }
  if (/\/[^/]+(?:Utils|Helpers)\.tsx?$/.test(rel)) push("R27-utils-suffix", "file name");
  if (!/^domains\/[^/]+\/state\//.test(rel)) return;
  if (/(?:Getter|Getters)\.ts$/.test(rel)) push("R13-getter-file", "file name");
  const source = sf.getFullText();
  if (!/create<|create\(/.test(source) || /Selectors(\.ts)?$/.test(rel)) return;
  const visit = (node: ts.Node) => {
    const isFunction = ts.isMethodDeclaration(node) || ts.isFunctionDeclaration(node) || ts.isArrowFunction(node);
    if (isFunction && node.modifiers?.some((modifier) => modifier.kind === ts.SyntaxKind.AsyncKeyword)) {
      push("R12-store-action-async", "async action");
    }
    const typeText = ts.isPropertySignature(node) && node.type ? node.type.getText(sf) : "";
    const initText = ts.isPropertyAssignment(node) && node.initializer ? node.initializer.getText(sf) : "";
    if (/^Promise<|=> Promise<|: Promise</.test(typeText) || /=> Promise</.test(initText)) {
      push("R12-store-action-async", "Promise-typed action");
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
}

type Scan = {
  violations: Violation[];
  mainContractImports: string[];
  untypedMainImports: string[];
  unitEdges: Map<string, Set<string>>;
  oversized: string[];
  literalQueryKeys: string[];
};

function scan(): Scan {
  const result: Scan = {
    violations: [],
    mainContractImports: [],
    untypedMainImports: [],
    unitEdges: new Map(),
    oversized: [],
    literalQueryKeys: [],
  };
  for (const file of [...walkFiles(RENDERER_ROOT), ...walkFiles(SHARED_ROOT)]) {
    const rel = toPosix(relative(RENDERER_ROOT, file));
    if (rel.startsWith("architecture.")) continue;
    const sf = parse(file);
    const lines = sf.getFullText().split("\n").length;
    if (lines > (file.endsWith(".tsx") ? MAX_COMPONENT_LINES : MAX_FILE_LINES)) result.oversized.push(rel);
    if (!/^domains\/[^/]+\/queries\//.test(rel) && /queryKey:\s*\[/.test(sf.getFullText())) {
      result.literalQueryKeys.push(rel);
    }
    checkFile(rel, sf, (rule, target) => result.violations.push({ rule, file: rel, target }));
    const source = unitOf(rel);
    for (const imp of extractImports(sf)) {
      const target = resolveSpecifier(imp.spec, file);
      const relT = target ? toPosix(relative(RENDERER_ROOT, target)) : "";
      const relS = target ? toPosix(relative(SHARED_ROOT, target)) : "";
      if (!imp.isDynamic) {
        checkImport(rel, imp, relT, relS, (rule) => result.violations.push({ rule, file: rel, target: imp.spec }));
      }
      if (!imp.isDynamic && target && !rel.startsWith("..") && !relative(MAIN_ROOT, target).startsWith("..")) {
        result.mainContractImports.push(`${rel}:${imp.spec}`);
        if (!imp.isTypeOnly) result.untypedMainImports.push(`${rel}:${imp.spec}`);
      }
      const targetUnit = target ? unitOf(relT) : null;
      if (source && targetUnit && targetUnit !== source) {
        const edges = result.unitEdges.get(source) ?? new Set<string>();
        edges.add(targetUnit);
        result.unitEdges.set(source, edges);
      }
    }
  }
  return result;
}

/** Unit pairs that import each other, as "a <-> b" with a < b. */
function reciprocalPairs(edges: Map<string, Set<string>>): string[] {
  const pairs = new Set<string>();
  for (const [source, targets] of edges) {
    for (const target of targets) {
      if (edges.get(target)?.has(source)) pairs.add([source, target].sort().join(" <-> "));
    }
  }
  return [...pairs].sort();
}

/** Compares found keys against a shrink-only debt list. */
function ratchet(found: string[], debt: readonly string[]): { unexpected: string[]; resolved: string[] } {
  const debtSet = new Set(debt);
  const foundSet = new Set(found);
  return {
    unexpected: [...foundSet].filter((key) => !debtSet.has(key)).sort(),
    resolved: debt.filter((key) => !foundSet.has(key)),
  };
}

describe("renderer architecture", () => {
  let result: Scan;

  beforeAll(() => {
    result = scan();
  });

  describe("dependency and layout rules", () => {
    for (const [rule, description] of Object.entries(RULES) as [RuleName, string][]) {
      it(`${rule}: ${description}`, () => {
        const messages = result.violations
          .filter((violation) => violation.rule === rule)
          .map((violation) => `${violation.file} -> ${violation.target}`);
        expect(messages, messages.join("\n")).toEqual([]);
      });
    }
  });

  it("R18: Domain root indexes use explicit named exports only", () => {
    const wildcard = walkFiles(join(RENDERER_ROOT, "domains"))
      .filter((file) => /\/index\.ts$/.test(file) && /\bexport\s+\*\s+from/.test(readFileSync(file, "utf8")))
      .map((file) => toPosix(relative(RENDERER_ROOT, file)));
    expect(wildcard, wildcard.join("\n")).toEqual([]);
  });

  it("removed root directories stay deleted", () => {
    const present = REMOVED_ROOT_DIRECTORIES.filter((dir) => existsSync(join(RENDERER_ROOT, dir)));
    expect(present, present.join("\n")).toEqual([]);
  });

  it("main-process bridge contracts are type-imported only from the documented files", () => {
    expect(result.untypedMainImports, result.untypedMainImports.join("\n")).toEqual([]);
    expect([...new Set(result.mainContractImports)].sort()).toEqual([...ALLOWED_MAIN_CONTRACT_TYPE_IMPORTS].sort());
  });

  it("R29: top-level units do not import each other (no new reciprocal pairs)", () => {
    const { unexpected, resolved } = ratchet(reciprocalPairs(result.unitEdges), DOMAIN_CYCLE_DEBT);
    expect(unexpected, `new reciprocal imports; break the cycle instead:\n${unexpected.join("\n")}`).toEqual([]);
    expect(resolved, `cycles already broken; remove them from DOMAIN_CYCLE_DEBT:\n${resolved.join("\n")}`).toEqual([]);
  });

  it("R31: query keys are defined only in Domain queries/ files", () => {
    const { unexpected, resolved } = ratchet(result.literalQueryKeys, QUERY_KEY_LITERAL_DEBT);
    expect(unexpected, `literal query keys; use the Domain's queries/ key factory:\n${unexpected.join("\n")}`).toEqual(
      [],
    );
    expect(resolved, `no literal keys left; remove them from QUERY_KEY_LITERAL_DEBT:\n${resolved.join("\n")}`).toEqual(
      [],
    );
  });

  it(`R30: .tsx files stay within ${MAX_COMPONENT_LINES} lines and other files within ${MAX_FILE_LINES}`, () => {
    const { unexpected, resolved } = ratchet(result.oversized, OVERSIZED_FILE_DEBT);
    expect(unexpected, `oversized files; split them:\n${unexpected.join("\n")}`).toEqual([]);
    expect(
      resolved,
      `files now within the limit; remove them from OVERSIZED_FILE_DEBT:\n${resolved.join("\n")}`,
    ).toEqual([]);
  });
});

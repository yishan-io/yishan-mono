// @vitest-environment node

/**
 * Architecture test: the Renderer dependency rules documented in
 * apps/desktop/ARCHITECTURE.md.
 *
 * Every rule scans production files (tests, testSetup, testRender and
 * testUtils are excluded) and must report nothing. Some rules carry recorded
 * debt in architecture.debt.ts: the debt lists may only shrink, so a rule
 * fails on a new violation and on a listed violation that no longer occurs.
 */

import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { beforeAll, describe, expect, it } from "vitest";
import {
  DOMAIN_CYCLE_DEBT,
  OVERSIZED_FILE_DEBT,
  QUERY_KEY_LITERAL_DEBT,
  SINGLE_USE_UI_DEBT,
  WIDE_PROPS_DEBT,
} from "./architecture.debt";

const RENDERER_ROOT = resolve(dirname(fileURLToPath(import.meta.url)));
const SHARED_ROOT = resolve(RENDERER_ROOT, "../shared");
const MAIN_ROOT = resolve(RENDERER_ROOT, "../main");

const MAX_COMPONENT_LINES = 300;
const MAX_FILE_LINES = 500;
const MAX_FEATURE_PROPS = 8;

/** The toaster, and notices that stay until their state changes or the user answers. */
/** Dialogs that are not a form or a content viewer: a command palette and a full-window diagram viewer. */
const OWN_FRAME_DIALOGS = new Set([
  "ui/common/ContentDialog.tsx",
  "ui/common/FormDialog.tsx",
  "domains/files/features/quick-open-file/QuickOpenDialog.tsx",
  "ui/file/DiagramZoomOverlay.tsx",
]);

/** Icon sets besides Lucide: brand logos only, which Lucide does not draw. */
const BRAND_ICON_SETS = new Set(["si", "fa6"]);

/** Icon sizes: 12 inline marks, 14 default, 16 navigation and list icons; 24 and up for empty states. */
const ICON_SIZES = new Set([12, 14, 16]);
const LARGE_ICON_MIN_SIZE = 24;

const LASTING_NOTICES = new Set([
  "app/features/notices/Toaster.tsx",
  "app/features/notices/UpdateNotice.tsx",
  "app/features/shell/AppFrame.tsx",
]);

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
  "api",
  "events",
  "rpc",
  "hooks",
  "app/commands",
  "app/runtime",
  "app/registry",
  "ui/hooks",
  "ui/components",
];

const RULES = {
  "R1-ui-transport":
    "UI (ui/, app/features/, features/, hooks/) must not value-import transport/rest; pure UI (ui/) must not value-import transport/daemon",
  "R1-ui-main": "UI must not import electron or main-process code",
  "R1b-ui-shared-contracts": "UI may type-import @shared/contracts but must not import its runtime code",
  "R6-state-layer": "State files must not import transport, electron, Runtime or another Domain's State",
  "R8-transport-leaf": "transport/ must not import app, Domains, query, ui, platform or toast",
  "R9-shared-ui": "Shared ui/ must not import Domains, app, daemon or REST transport, stores or main-process code",
  "R12-store-action-async": "Store actions must stay synchronous",
  "R13-getter-file": "Domain State must not add *Getter(s) files",
  "R14-cross-domain-deep": "Domains import other Domains only through their root index.ts",
  "R15-domain-imports-app": "Domain code must not import app, except its public interfaces in app/contracts",
  "R15b-app-contracts-leaf":
    "app/contracts holds types, contexts and hooks only: it imports no Domain and no other app code",
  "R16-app-deep-import": "app imports Domains only through their root index.ts",
  "R17-domain-self-index": "Domain code must not value-import its own root index",
  "R19-daemon-entries":
    "transport/daemon is imported only through its index or events, and never by pure UI or Domain state/",
  "R20-layer-transport": "Domain state/, hooks/ and features/ must not import transport/rest",
  "R21-transport-order": "Transport connections depend only in the order rest -> daemon -> host",
  "R22-shared-leaf": "src/shared must not import Renderer, Main or Domains",
  "R23-removed-root-dirs": "Removed root directories must not be imported",
  "R24-platform-leaf": "platform/ and toast/ must not import app or Domains",
  "R25-generic-bucket": "Domains must not use model/, services/, rules/ or infrastructure/ buckets",
  "R26-technical-index": "Technical directories (state/, hooks/, ui/, ...) must not have index.ts",
  "R27-utils-suffix": "Files must not end in Utils or Helpers",
  "R28-no-domain-ui": "Reusable presentation lives in the root ui/ groups; Domains have no ui/ directory",
  "R35-ui-common-leaf": "ui/common must not import other ui/ groups",
  "R40-query-leaf": "query/ must not import any other Renderer code",
  "R41-testing-only-tests": "Production code must not import testing/",
  "R32-queries-react-free": "Domain queries/ must not import React or Domain views and hooks",
  "R33-subscriptions-runtime-tabs": "Domain subscriptions/ and runtime/ must not import anything tab-related",
  "R42-no-domain-commands":
    "Server writes live in mutations/, other actions beside their users; Domains have no commands/ directory",
  "R43-mutations-only-write":
    "Domain mutations/ write server data and its cache: no React, UI, toast, or Domain features, hooks, state or subscriptions",
  "R44-features-on-top":
    "Domain queries/, mutations/, state/ and subscriptions/ must not import the Domain's features/",
  "R45-agent-chat-pure":
    "domains/agent/chat/ holds types and pure functions: it imports nothing else from the renderer, and no React",
  "R34-tab-store-in-app": "The tab store is imported only inside app (never by Domains or other root units)",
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
 * code, otherwise the first path segment (app, transport, shortcuts...).
 */
function unitOf(rel: string): string | null {
  if (rel.startsWith("..")) return null;
  const domain = domainOf(rel);
  if (domain) return `domains/${domain}`;
  // App's public interfaces are their own unit: Domains may import them, and they import no other app code (R15b).
  if (isUnder(rel, "app/contracts")) return "app/contracts";
  const first = rel.split("/")[0] ?? "";
  return first.includes(".") ? null : first;
}

/** Applies the per-import rules for one import of one file. */
function checkImport(rel: string, imp: ImportRef, relT: string, relS: string, push: (rule: RuleName) => void): void {
  const isUi = isUnder(rel, "ui") || isUnder(rel, "app/features") || /^domains\/[^/]+\/(features|hooks)\//.test(rel);
  const isTransport = isUnder(relT, "transport/rest") || isUnder(relT, "transport/daemon");
  // Daemon RPC is typed end to end by the generated contract, so any layer above State and pure UI may call it.
  const isPureUi = isUnder(rel, "ui");
  const isMain = relT.startsWith("../main/") || imp.spec === "electron";
  const srcDomain = domainOf(rel);
  const tgtDomain = domainOf(relT);
  const isPublicStateSurface = /\/state\/[^/]+(Selectors|Actions)(\.ts)?$/.test(relT);
  const tgtRest = relT.replace(/^domains\/[^/]+\/?/, "");

  if (
    !imp.isTypeOnly &&
    ((isUi && isUnder(relT, "transport/rest")) || (isPureUi && isUnder(relT, "transport/daemon")))
  ) {
    push("R1-ui-transport");
  }

  if (isUi && isMain) push("R1-ui-main");
  if (isUi && !imp.isTypeOnly && relS.startsWith("contracts/")) push("R1b-ui-shared-contracts");

  if (/^domains\/[^/]+\/state\//.test(rel) && !isPublicStateSurface) {
    const otherState = relT.includes("/state/") && tgtDomain !== srcDomain;
    if (isTransport || isMain || relT.includes("/runtime/") || otherState) {
      push("R6-state-layer");
    }
  }

  if (isUnder(relT, "testing") && !isUnder(rel, "testing")) push("R41-testing-only-tests");

  if (isUnder(rel, "query") && relT !== "" && !isUnder(relT, "query")) push("R40-query-leaf");

  if (isUnder(rel, "transport")) {
    if (["app", "domains", "query", "ui", "platform", "toast"].some((dir) => isUnder(relT, dir))) {
      push("R8-transport-leaf");
    }

    const order = ["transport/rest", "transport/daemon", "transport/host"];
    const targetRank = order.findIndex((dir) => isUnder(relT, dir));
    if (targetRank >= 0 && targetRank < order.findIndex((dir) => isUnder(rel, dir))) push("R21-transport-order");
  }

  if (isUnder(rel, "ui")) {
    const isStore = imp.spec.startsWith("zustand") || isUnder(relT, "toast");
    if (isUnder(relT, "domains") || isUnder(relT, "app") || isTransport || isMain || isStore) push("R9-shared-ui");
    const isOtherGroup = /^ui\/[^/]+\//.test(relT) && !isUnder(relT, "ui/common");
    if (isUnder(rel, "ui/common") && isOtherGroup) push("R35-ui-common-leaf");
  }

  if (srcDomain && tgtDomain && srcDomain !== tgtDomain && tgtRest !== "" && tgtRest !== "index.ts") {
    push("R14-cross-domain-deep");
  }

  if (srcDomain && isUnder(relT, "app") && !isUnder(relT, "app/contracts")) push("R15-domain-imports-app");
  if (
    isUnder(rel, "app/contracts") &&
    (isUnder(relT, "domains") || (isUnder(relT, "app") && !isUnder(relT, "app/contracts")))
  ) {
    push("R15b-app-contracts-leaf");
  }

  if (isUnder(rel, "app") && tgtDomain && tgtRest !== "" && tgtRest !== "index.ts") push("R16-app-deep-import");
  if (!imp.isTypeOnly && srcDomain && (relT === `domains/${srcDomain}` || relT === `domains/${srcDomain}/index`)) {
    push("R17-domain-self-index");
  }

  if (isUnder(relT, "transport/daemon") && !isUnder(rel, "transport/daemon")) {
    const forbiddenImporter = isPureUi || /^domains\/[^/]+\/state\//.test(rel);
    const isEntry = ["", "/index", "/events"].some((entry) => relT === `transport/daemon${entry}`);
    if (forbiddenImporter || !isEntry) push("R19-daemon-entries");
  }

  if (isUnder(relT, "transport/rest") && /^domains\/[^/]+\/(state|hooks|features)\//.test(rel))
    push("R20-layer-transport");
  if (rel.startsWith("../shared/") && relT !== "" && !relT.startsWith("../shared/")) push("R22-shared-leaf");
  if (REMOVED_ROOT_DIRECTORIES.some((dir) => isUnder(relT, dir))) push("R23-removed-root-dirs");
  if ((isUnder(rel, "platform") || isUnder(rel, "toast")) && (isUnder(relT, "app") || isUnder(relT, "domains")))
    push("R24-platform-leaf");
  if (/^domains\/[^/]+\/(subscriptions|runtime)\//.test(rel) && /^app\/contracts\/tab/.test(relT)) {
    push("R33-subscriptions-runtime-tabs");
  }

  if (isUnder(relT, "app/tabs/state/tabStore") && !(isUnder(rel, "app") && !isUnder(rel, "app/contracts"))) {
    push("R34-tab-store-in-app");
  }

  if (/^domains\/[^/]+\/mutations\//.test(rel)) {
    const isReact = imp.spec === "react" || imp.spec === "react-dom" || imp.spec.startsWith("react/");
    // The session's store is its cache: every query key is scoped by it, so it cannot be a query itself.
    const isSessionState = tgtDomain === "session" && tgtRest.startsWith("state/");
    const isOwnLayer =
      tgtDomain === srcDomain && /^(features|hooks|state|subscriptions)\//.test(tgtRest) && !isSessionState;
    if (isReact || isOwnLayer || isUnder(relT, "ui") || isUnder(relT, "toast")) push("R43-mutations-only-write");
  }

  const isBelowFeatures = /^domains\/[^/]+\/(queries|mutations|state|subscriptions)\//.test(rel);
  if (isBelowFeatures && tgtDomain === srcDomain && tgtRest.startsWith("features/")) {
    push("R44-features-on-top");
  }

  if (rel.startsWith("domains/agent/chat/")) {
    const isReact = imp.spec === "react" || imp.spec.startsWith("react/");
    const isOtherRendererCode = relT && !relT.startsWith("../") && !relT.startsWith("domains/agent/chat/");
    if (isReact || isOtherRendererCode) push("R45-agent-chat-pure");
  }

  if (/^domains\/[^/]+\/queries\//.test(rel)) {
    const isReact = imp.spec === "react" || imp.spec === "react-dom" || imp.spec.startsWith("react/");
    if (isReact || /^domains\/[^/]+\/(features|hooks)\//.test(relT)) push("R32-queries-react-free");
  }
}

/** Applies the per-file rules (location, name and store-action shape). */
function checkFile(rel: string, sf: ts.SourceFile, push: (rule: RuleName, target: string) => void): void {
  if (/^domains\/[^/]+\/(model|services|rules|infrastructure)\//.test(rel)) push("R25-generic-bucket", "bucket");
  if (/^domains\/[^/]+\/commands\//.test(rel)) push("R42-no-domain-commands", "commands/");
  if (/^domains\/[^/]+\/ui\//.test(rel)) push("R28-no-domain-ui", "ui/");
  if (/^(?:domains\/[^/]+\/(state|hooks|daemon|api|host|subscriptions|runtime)|ui)\/(?:[^/]+\/)*index\.ts$/.test(rel)) {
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
  mainImports: string[];
  unitEdges: Map<string, Set<string>>;
  oversized: string[];
  literalQueryKeys: string[];
  wideProps: string[];
  /** Production files that import each ui/common component. */
  commonUiCallers: Map<string, Set<string>>;
};

/** Props types in one component file that declare more than MAX_FEATURE_PROPS members. */
function widePropsTypes(rel: string, sf: ts.SourceFile): string[] {
  return sf.statements.flatMap((statement) => {
    if (!ts.isTypeAliasDeclaration(statement) && !ts.isInterfaceDeclaration(statement)) return [];
    if (!statement.name.text.endsWith("Props")) return [];
    const parts = ts.isInterfaceDeclaration(statement)
      ? [statement]
      : ts.isIntersectionTypeNode(statement.type)
        ? statement.type.types
        : [statement.type];
    const count = parts.reduce(
      (sum, part) => sum + (ts.isTypeLiteralNode(part) || ts.isInterfaceDeclaration(part) ? part.members.length : 0),
      0,
    );
    return count > MAX_FEATURE_PROPS ? [`${rel}:${statement.name.text}`] : [];
  });
}

function isCommonUi(rel: string): boolean {
  return /^ui\/common\/[^/]+\.tsx$/.test(rel);
}

function scan(): Scan {
  const result: Scan = {
    violations: [],
    mainImports: [],
    unitEdges: new Map(),
    oversized: [],
    literalQueryKeys: [],
    wideProps: [],
    commonUiCallers: new Map(),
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
    if (/^(domains|app)\/.*\.tsx$/.test(rel)) result.wideProps.push(...widePropsTypes(rel, sf));
    if (isCommonUi(rel) && !result.commonUiCallers.has(rel)) result.commonUiCallers.set(rel, new Set());
    checkFile(rel, sf, (rule, target) => result.violations.push({ rule, file: rel, target }));
    const source = unitOf(rel);
    for (const imp of extractImports(sf)) {
      const target = resolveSpecifier(imp.spec, file);
      const relT = target ? toPosix(relative(RENDERER_ROOT, target)) : "";
      const relS = target ? toPosix(relative(SHARED_ROOT, target)) : "";
      const targetFile = `${relT}.tsx`;
      if (isCommonUi(targetFile)) {
        const callers = result.commonUiCallers.get(targetFile) ?? new Set<string>();
        result.commonUiCallers.set(targetFile, callers.add(rel));
      }
      if (!imp.isDynamic) {
        checkImport(rel, imp, relT, relS, (rule) => result.violations.push({ rule, file: rel, target: imp.spec }));
      }
      if (!imp.isDynamic && target && !rel.startsWith("..") && !relative(MAIN_ROOT, target).startsWith("..")) {
        result.mainImports.push(`${rel}:${imp.spec}`);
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

  it("renderer and shared code never import main-process code; the bridge contract lives in shared", () => {
    expect(result.mainImports, result.mainImports.join("\n")).toEqual([]);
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

  it(`R36: feature components take at most ${MAX_FEATURE_PROPS} props`, () => {
    const { unexpected, resolved } = ratchet(result.wideProps, WIDE_PROPS_DEBT);
    expect(
      unexpected,
      `too many props; let the component read its own state or split it:\n${unexpected.join("\n")}`,
    ).toEqual([]);
    expect(resolved, `now within the limit; remove them from WIDE_PROPS_DEBT:\n${resolved.join("\n")}`).toEqual([]);
  });

  it("R37: ui/common components have at least two callers", () => {
    const singleUse = [...result.commonUiCallers].filter(([, callers]) => callers.size < 2).map(([file]) => file);
    const { unexpected, resolved } = ratchet(singleUse, SINGLE_USE_UI_DEBT);
    expect(
      unexpected,
      `used once; move it to a business group or inline it in its caller:\n${unexpected.join("\n")}`,
    ).toEqual([]);
    expect(resolved, `now reused; remove them from SINGLE_USE_UI_DEBT:\n${resolved.join("\n")}`).toEqual([]);
  });

  it("R38: Typography color names a variant (textSecondary), not a palette path (text.secondary has no effect)", () => {
    const ignored = walkFiles(RENDERER_ROOT)
      .filter((file) => /<Typography\b[^<>]*\scolor="\w+\.\w+"/.test(readFileSync(file, "utf8")))
      .map((file) => toPosix(relative(RENDERER_ROOT, file)))
      .filter((file) => !file.startsWith("architecture."));
    expect(ignored, ignored.join("\n")).toEqual([]);
  });

  it("R40: a field's label sits above it (FormField); TextField and Autocomplete take no floating label", () => {
    const floating = walkFiles(RENDERER_ROOT)
      .filter((file) => /<(TextField|Autocomplete)\b[^<>]*\slabel=|<InputLabel\b/.test(readFileSync(file, "utf8")))
      .map((file) => toPosix(relative(RENDERER_ROOT, file)))
      .filter((file) => !file.startsWith("architecture."));
    expect(floating, floating.join("\n")).toEqual([]);
  });

  it("R41: dialogs use FormDialog, ConfirmDialog or ContentDialog, not MUI's Dialog", () => {
    const direct = walkFiles(RENDERER_ROOT)
      .filter((file) => /<Dialog\b/.test(readFileSync(file, "utf8")))
      .map((file) => toPosix(relative(RENDERER_ROOT, file)))
      .filter((file) => !file.includes(".test.") && !OWN_FRAME_DIALOGS.has(file));
    expect(direct, direct.join("\n")).toEqual([]);
  });

  it("R42: icons come from Lucide (react-icons/lu); other sets only for brand logos", () => {
    const offSet = walkFiles(RENDERER_ROOT)
      .flatMap((file) =>
        [...readFileSync(file, "utf8").matchAll(/from "react-icons\/(\w+)"/g)]
          .map((match) => match[1] ?? "")
          .filter((set) => set !== "lu" && !BRAND_ICON_SETS.has(set))
          .map((set) => `${toPosix(relative(RENDERER_ROOT, file))}: react-icons/${set}`),
      )
      .filter((entry) => !entry.startsWith("architecture."));
    expect(offSet, offSet.join("\n")).toEqual([]);
  });

  it("R43: icons are 12, 14 or 16 px, or 24 px and up for an empty state", () => {
    const offSize = walkFiles(RENDERER_ROOT)
      .flatMap((file) =>
        [...readFileSync(file, "utf8").matchAll(/<(?:Lu|Si|Fa)\w+\b[^<>]*\ssize=\{(\d+)\}/g)]
          .map((match) => Number(match[1]))
          .filter((size) => !ICON_SIZES.has(size) && size < LARGE_ICON_MIN_SIZE)
          .map((size) => `${toPosix(relative(RENDERER_ROOT, file))}: ${size}px`),
      )
      .filter((entry) => !entry.startsWith("architecture."));
    expect(offSize, offSize.join("\n")).toEqual([]);
  });

  it("R44: a contained button names its color; other buttons are neutral unless they say otherwise", () => {
    const unnamed = walkFiles(RENDERER_ROOT)
      .flatMap((file) =>
        [...readFileSync(file, "utf8").matchAll(/<Button\b((?:[^>]|=>)*?)>/g)]
          .map((match) => match[1] ?? "")
          .filter((props) => /variant=\{?"contained"/.test(props) && !/\scolor=/.test(props))
          .map(() => toPosix(relative(RENDERER_ROOT, file))),
      )
      .filter((file) => !file.startsWith("architecture."));
    expect(unnamed, unnamed.join("\n")).toEqual([]);
  });

  it("R39: short messages use showToast; only lasting notices in app/ render a Snackbar", () => {
    const direct = walkFiles(RENDERER_ROOT)
      .filter((file) => /<Snackbar\b/.test(readFileSync(file, "utf8")))
      .map((file) => toPosix(relative(RENDERER_ROOT, file)))
      .filter((file) => !LASTING_NOTICES.has(file));
    expect(direct, direct.join("\n")).toEqual([]);
  });
});

// Package archtest enforces the CLI's package dependency contract documented in
// internal/README.md: lower layers never import higher ones, adapters never
// reach into application orchestration, and node services neither import each
// other nor construct adapters.
package archtest

import (
	"fmt"
	"go/parser"
	"go/token"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"testing"
)

const modulePath = "yishan/apps/cli"

// knownViolations records the contract violations that existed when the
// contract was first enforced. Each entry is "<source package> -> <imported
// package>". The list may only shrink: TestForbiddenImports fails when a
// listed edge disappears, so remove the entry in the commit that fixes it.
var knownViolations = map[string]string{
	// adapter/sqlite builds workspace rows from application.Registration;
	// the row types belong in the workspace domain.
	"adapter/sqlite -> workspace/application": "workspace row builders",

	// CLI commands that open the account database or call services directly
	// instead of the daemon RPC.
	"cmd -> adapter/sqlite": "memory and task commands open yishan.db",
	"cmd -> agent/setup":    "yishan setup installs agent assets in-process",
	"cmd -> localtask":      "memory commands read task contexts",
	"cmd -> memory":         "memory commands bypass the daemon",
	"cmd -> node/system":    "persona command reuses the summarizer runner",
	"cmd -> terminal":       "terminal command reuses terminal types",
	"cmd -> workspace":      "workspace commands reuse domain types",

	// The daemon host opens the database and wires a few services that app
	// should own.
	"daemon -> adapter/sqlite": "daemon opens and migrates yishan.db",
	"daemon -> agent/setup":    "daemon ensures agent assets at start",
	"daemon -> memory":         "daemon builds the summarizer config",
	"daemon -> node/hook":      "daemon serves the agent hook ingress",

	// Node services importing each other instead of receiving interfaces.
	"node/agent -> node/context":      "agent reads the desktop context store",
	"node/system -> node/context":     "system serves context.* from the store",
	"node/terminal -> node/workspace": "terminal resolves workspaces",
	"node/workspace -> node/hook":     "workspace feeds the hook usage tracker",

	// Node services constructing SQLite stores or cloud clients themselves
	// instead of having them injected by app.
	"node/overview -> adapter/sqlite":         "builds its own stores",
	"node/project -> adapter/sqlite":          "builds its own stores",
	"node/scheduledjob -> adapter/sqlite":     "builds its own stores",
	"node/system -> adapter/cloud":            "calls the cloud client",
	"node/system -> adapter/cloud/session":    "reads auth state",
	"node/system -> adapter/sqlite":           "builds its own stores",
	"node/terminal -> adapter/cloud/session":  "reads auth state",
	"node/workspace -> adapter/cloud/session": "reads auth state",
	"node/workspace -> adapter/sqlite":        "builds its own stores",

	// Token usage collection reaching into adapters instead of ports.
	"tokenusage -> adapter/cloud/session":            "facade reads auth state",
	"tokenusage/collection -> adapter/cloud":         "uploads usage directly",
	"tokenusage/collection -> adapter/cloud/session": "reads auth state",
	"tokenusage/collection -> adapter/sqlite":        "type-asserts the SQLite store",
	"tokenusage/repository -> adapter/sqlite":        "repository wraps the SQLite store",
}

// Layer target sets shared by several rules.
var (
	aboveDomain    = []string{"cmd", "daemon", "app", "node", "rpc", "adapter"}
	aboveTransport = []string{"cmd", "daemon", "app", "node"}
)

// forbiddenEdges maps a source package (prefix match on the import path
// relative to the module root, without "internal/") to target packages it
// must never import. The contract is documented in internal/README.md.
var forbiddenEdges = []struct {
	sourcePrefix string
	targets      []string
	reason       string
}{
	// Platform and shared vocabulary.
	{
		sourcePrefix: "platform",
		targets: []string{
			"cmd",
			"daemon",
			"app",
			"node",
			"rpc",
			"adapter",
			"agent",
			"workspace",
			"tokenusage",
			"memory",
			"localtask",
			"scheduledjob",
			"files",
			"git",
			"terminal",
			"events",
		},
		reason: "platform packages are the bottom layer and import only other platform packages",
	},
	{
		sourcePrefix: "events",
		targets:      aboveDomain,
		reason:       "the event hub is infrastructure shared by rpc, node and app",
	},

	// Capability owners: standalone local capabilities.
	{sourcePrefix: "files", targets: aboveDomain, reason: "file services are a standalone capability"},
	{sourcePrefix: "git", targets: aboveDomain, reason: "git services are a standalone capability"},
	{
		sourcePrefix: "terminal",
		targets:      aboveDomain,
		reason:       "terminal services are a standalone capability and return domain errors, not RPC errors",
	},
	{
		sourcePrefix: "git/exec",
		targets:      []string{"git"},
		reason:       "the low-level git exec adapter must not import the git service package",
	},

	// Domain owners.
	{
		sourcePrefix: "workspace",
		targets:      aboveDomain,
		reason: "the workspace domain depends only on interfaces and capabilities, " +
			"never on transport, adapters or composition",
	},
	{
		sourcePrefix: "agent",
		targets:      aboveDomain,
		reason:       "the agent domain does not depend on transport, adapters or composition",
	},
	{
		sourcePrefix: "memory",
		targets:      aboveDomain,
		reason:       "the memory domain does not depend on transport, adapters or composition",
	},
	{
		sourcePrefix: "localtask",
		targets:      aboveDomain,
		reason:       "the local task domain does not depend on transport, adapters or composition",
	},
	{
		sourcePrefix: "scheduledjob",
		targets:      aboveDomain,
		reason:       "the scheduled job domain does not depend on transport, adapters or composition",
	},
	{
		sourcePrefix: "tokenusage",
		targets:      aboveDomain,
		reason:       "token usage collection does not depend on transport, adapters or composition",
	},
	{
		sourcePrefix: "agent/kind",
		targets:      []string{"agent"},
		reason:       "the agent-kind constants package must not import agent domain logic",
	},
	{
		sourcePrefix: "tokenusage/record",
		targets: []string{
			"tokenusage/collection",
			"tokenusage/scanner",
			"tokenusage/ingestion",
			"tokenusage/attribution",
			"tokenusage/pricing",
			"tokenusage/repository",
		},
		reason: "the normalized usage record is the leaf vocabulary; nothing may depend on it in reverse",
	},
	{
		sourcePrefix: "tokenusage/pricing",
		targets: []string{
			"tokenusage/collection",
			"tokenusage/scanner",
			"tokenusage/ingestion",
			"tokenusage/attribution",
			"tokenusage/repository",
		},
		reason: "pricing is a leaf owner; it must not reach into scanners or the collector",
	},
	{
		sourcePrefix: "tokenusage/attribution",
		targets: []string{
			"tokenusage/collection",
			"tokenusage/scanner",
			"tokenusage/ingestion",
			"tokenusage/pricing",
			"tokenusage/repository",
		},
		reason: "attribution is a leaf owner; it must not reach into scanners or the collector",
	},
	{
		sourcePrefix: "tokenusage/scanner",
		targets:      []string{"tokenusage/collection", "tokenusage/ingestion", "tokenusage/repository"},
		reason:       "provider scanners must not depend on collection, ingestion, or persistence",
	},
	{
		sourcePrefix: "tokenusage/ingestion",
		targets:      []string{"tokenusage/collection", "tokenusage/repository", "tokenusage/attribution"},
		reason:       "source discovery depends on the scanner contract, not on the collector or persistence",
	},
	{
		sourcePrefix: "tokenusage/repository",
		targets: []string{
			"tokenusage/collection",
			"tokenusage/scanner",
			"tokenusage/ingestion",
			"tokenusage/attribution",
			"tokenusage/pricing",
		},
		reason: "the repository is persistence-only; it converts records, it does not scan or orchestrate",
	},

	// Edge adapters translate between the outside world and domain vocabulary.
	{
		sourcePrefix: "adapter",
		targets:      append([]string{"workspace/application"}, aboveTransport...),
		reason:       "adapters use domain vocabulary, never application orchestration, services or composition",
	},
	{
		sourcePrefix: "adapter/cloud",
		targets:      []string{"rpc", "adapter/sqlite", "adapter/relay"},
		reason:       "the cloud client is a standalone edge adapter",
	},
	{
		sourcePrefix: "adapter/sqlite",
		targets:      []string{"rpc", "adapter/cloud", "adapter/relay"},
		reason:       "the SQLite layer is a standalone edge adapter",
	},

	// Transport.
	{
		sourcePrefix: "rpc",
		targets:      append([]string{"adapter"}, aboveTransport...),
		reason: "the transport defines service interfaces and maps domain errors; " +
			"it never depends on services, adapters or composition",
	},

	// Application services. Sibling node/* imports are checked separately.
	{
		sourcePrefix: "node",
		targets:      []string{"cmd", "daemon", "app", "adapter"},
		reason: "node services receive stores and clients from the composition root " +
			"instead of importing adapters, daemon or app",
	},

	// Composition, host and CLI.
	{
		sourcePrefix: "app",
		targets:      []string{"cmd", "daemon"},
		reason:       "the composition root is used by the daemon host, never the reverse",
	},
	{
		sourcePrefix: "daemon",
		targets: []string{
			"cmd",
			"node",
			"rpc",
			"agent",
			"workspace",
			"tokenusage",
			"memory",
			"localtask",
			"scheduledjob",
			"files",
			"git",
			"terminal",
			"adapter/sqlite",
		},
		reason: "the daemon host runs the process and serves app; everything else comes from app",
	},
	{
		sourcePrefix: "cmd",
		targets: []string{
			"app",
			"node",
			"adapter/sqlite",
			"agent",
			"workspace",
			"tokenusage",
			"memory",
			"localtask",
			"scheduledjob",
			"files",
			"git",
			"terminal",
		},
		reason: "CLI commands talk to the daemon over RPC instead of reaching into its packages",
	},
}

// TestForbiddenImports scans every production package under internal/ and
// cmd/ and fails on any import edge the contract forbids that is not recorded
// in knownViolations, and on any recorded violation that no longer occurs, so
// the debt list can only shrink.
func TestForbiddenImports(t *testing.T) {
	root := findModuleRoot(t)
	found := map[string]string{}
	for _, dir := range []string{"internal", "cmd"} {
		walkProductionFiles(t, filepath.Join(root, dir), func(path string) {
			sourceRel, ok := packagePathRel(root, path)
			if !ok {
				return
			}
			sourcePkg := filepath.ToSlash(filepath.Dir(sourceRel))
			for _, importPath := range packageImports(path, t) {
				target, ok := strings.CutPrefix(importPath, modulePath+"/internal/")
				if !ok {
					continue
				}
				if reason, violated := forbiddenReason(sourcePkg, target); violated {
					key := sourcePkg + " -> " + target
					if _, seen := found[key]; !seen {
						found[key] = fmt.Sprintf("%s (%s): %s", key, path, reason)
					}
				}
			}
		})
	}

	var unexpected, resolved []string
	for key, detail := range found {
		if _, known := knownViolations[key]; !known {
			unexpected = append(unexpected, detail)
		}
	}
	for key := range knownViolations {
		if _, still := found[key]; !still {
			resolved = append(resolved, key)
		}
	}
	sort.Strings(unexpected)
	sort.Strings(resolved)
	if len(unexpected) > 0 {
		t.Errorf(
			"dependency contract violated (fix the import; do not add it to knownViolations):\n%s",
			strings.Join(unexpected, "\n"),
		)
	}
	if len(resolved) > 0 {
		t.Errorf(
			"known violations no longer occur; remove them from knownViolations:\n%s",
			strings.Join(resolved, "\n"),
		)
	}
}

// forbiddenReason reports whether sourcePkg importing target breaks a rule.
func forbiddenReason(sourcePkg string, target string) (string, bool) {
	if siblingNodeImport(sourcePkg, target) {
		return "node services do not import each other; " +
			"the composition root wires collaborators through interfaces", true
	}
	for _, edge := range forbiddenEdges {
		if !hasPathPrefix(sourcePkg, edge.sourcePrefix) || hasPathPrefix(target, edge.sourcePrefix) {
			continue
		}
		for _, forbidden := range edge.targets {
			if matchesForbiddenTarget(forbidden, target) {
				return edge.reason, true
			}
		}
	}
	return "", false
}

// siblingNodeImport reports an import from one node/<service> package into a
// different node/<service> package. node/id is shared vocabulary.
func siblingNodeImport(sourcePkg string, target string) bool {
	sourceService, ok := nodeService(sourcePkg)
	if !ok {
		return false
	}
	targetService, ok := nodeService(target)
	return ok && targetService != sourceService && targetService != "id"
}

func nodeService(pkg string) (string, bool) {
	rest, ok := strings.CutPrefix(pkg, "node/")
	if !ok {
		return "", false
	}
	service, _, _ := strings.Cut(rest, "/")
	return service, true
}

// hasPathPrefix reports whether pkg is prefix or lives under it.
func hasPathPrefix(pkg string, prefix string) bool {
	return pkg == prefix || strings.HasPrefix(pkg, prefix+"/")
}

func walkProductionFiles(t *testing.T, dir string, visit func(path string)) {
	t.Helper()
	err := filepath.WalkDir(dir, func(path string, entry os.DirEntry, err error) error {
		if err != nil {
			return err
		}
		if entry.IsDir() || !strings.HasSuffix(path, ".go") || strings.HasSuffix(path, "_test.go") {
			return nil
		}
		visit(path)
		return nil
	})
	if err != nil {
		t.Fatalf("walk %s: %v", dir, err)
	}
}

// findModuleRoot locates the apps/cli module root (the go.mod parent).
func findModuleRoot(t *testing.T) string {
	t.Helper()
	dir, err := os.Getwd()
	if err != nil {
		t.Fatalf("getwd: %v", err)
	}
	for {
		if _, err := os.Stat(filepath.Join(dir, "go.mod")); err == nil {
			return dir
		}
		parent := filepath.Dir(dir)
		if parent == dir {
			t.Fatal("could not find go.mod")
		}
		dir = parent
	}
}

// packagePathRel derives the file path relative to the module root, with a
// leading "internal/" removed so internal packages match their import names.
func packagePathRel(root string, path string) (string, bool) {
	rel, err := filepath.Rel(root, path)
	if err != nil {
		return "", false
	}
	rel = filepath.ToSlash(rel)
	if trimmed, ok := strings.CutPrefix(rel, "internal/"); ok {
		return trimmed, true
	}
	return rel, strings.HasPrefix(rel, "cmd/")
}

// packageImports parses a go file and returns its import paths.
func packageImports(path string, t *testing.T) []string {
	t.Helper()
	fset := token.NewFileSet()
	file, err := parser.ParseFile(fset, path, nil, parser.ImportsOnly)
	if err != nil {
		t.Fatalf("parse %s: %v", path, err)
	}
	var imports []string
	for _, spec := range file.Imports {
		imports = append(imports, strings.Trim(spec.Path.Value, `"`))
	}
	return imports
}

// matchesForbiddenTarget reports whether target (an internal import path)
// falls under the forbidden package prefix. Shared vocabulary packages that
// moved under a domain owner (agent/kind carries the agent-kind constants
// that the old top-level agentkind package provided) stay importable by any
// package — they are constants, not domain logic.
func matchesForbiddenTarget(forbidden string, target string) bool {
	if target == forbidden {
		return true
	}
	if !strings.HasPrefix(target, forbidden+"/") {
		return false
	}
	// The agent-kind constants package is shared vocabulary, not agent
	// domain logic: allow it for packages that read agent-kind constants.
	if forbidden == "agent" && hasPathPrefix(target, "agent/kind") {
		return false
	}
	// node/id carries the daemon's node identity, shared like agent/kind.
	if forbidden == "node" && hasPathPrefix(target, "node/id") {
		return false
	}
	return true
}

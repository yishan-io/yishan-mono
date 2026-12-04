package lsp

import (
	"runtime"
	"time"
)

// serverSpec is one language server as declared in the catalog or the user's
// lsp.json, before its command is bound to a runnable server.
type serverSpec struct {
	name       string
	command    []string
	extensions []string
	env        map[string]string
	// initialization is sent as the server's initialization options.
	initialization  map[string]any
	skipDirectories []string
	// diagnosticsSettle is the quiet period after the latest push publication
	// before a result counts as settled.
	diagnosticsSettle time.Duration
	// pushGrace is how long to wait for a first publication from a push-only
	// server that stays silent for a clean document.
	pushGrace time.Duration
	// pullGrace is how long to wait for a newer push publication after an
	// empty pull result.
	pullGrace time.Duration
	// isDefault marks a catalog server the user did not configure; its missing
	// command is skipped quietly instead of reported as an error.
	isDefault bool
}

// commonSkipDirectories are left out of recursive file discovery for every server.
var commonSkipDirectories = []string{
	".git", ".hg", ".mypy_cache", ".next", ".nuxt", ".output", ".ruff_cache", ".svelte-kit", ".tox", ".venv",
	"__pycache__", "coverage", "dist", "node_modules", "out", "target", "vendor", "venv",
}

var biomeExtensions = []string{
	".astro", ".css", ".cts", ".cjs", ".graphql", ".gql", ".html", ".js", ".json", ".jsonc", ".jsx", ".mjs", ".mts",
	".svelte", ".ts", ".tsx", ".vue",
}

func elixirCommand() string {
	if runtime.GOOS == "windows" {
		return "language_server.bat"
	}
	return "language_server.sh"
}

// defaultServers is the built-in catalog, in pi-lsp's order. Servers are
// matched to files by extension and started only when a matching file is
// requested; their commands must already be on PATH, because nothing here
// downloads a server.
func defaultServers() []serverSpec {
	servers := append(webAndScriptServers(), systemServers()...)
	servers = append(servers, platformServers()...)
	servers = append(servers, toolingServers()...)
	for i := range servers {
		servers[i].isDefault = true
	}
	return servers
}

func webAndScriptServers() []serverSpec {
	return []serverSpec{
		{name: "biome", command: []string{"biome", "lsp-proxy"}, extensions: biomeExtensions},
		{name: "ty", command: []string{"ty", "server"}, extensions: []string{".py", ".pyi"}},
		{name: "ruff", command: []string{"ruff", "server"}, extensions: []string{".py", ".pyi"}},
		{
			name: "rust-analyzer", command: []string{"rust-analyzer"}, extensions: []string{".rs"},
			// An early empty pull result can precede real analysis; wait for the
			// follow-up publication.
			pullGrace: 5 * time.Second,
		},
		{name: "gopls", command: []string{"gopls"}, extensions: []string{".go"}},
		{
			name: "rubocop", command: []string{"rubocop", "--lsp"},
			extensions: []string{".rb", ".rake", ".gemspec", ".ru"},
		},
		{
			name: "elixir-ls", command: []string{elixirCommand()}, extensions: []string{".ex", ".exs"},
			skipDirectories: []string{"_build", "deps"},
		},
		{
			name: "zls", command: []string{"zls"}, extensions: []string{".zig", ".zon"},
			skipDirectories: []string{".zig-cache", "zig-out"},
		},
	}
}

func systemServers() []serverSpec {
	return []serverSpec{
		{
			name: "csharp", command: []string{"roslyn-language-server", "--stdio", "--autoLoadProjects"},
			extensions: []string{".cs", ".csx"}, skipDirectories: []string{"bin", "obj"},
		},
		{
			name: "fsharp", command: []string{"fsautocomplete"},
			extensions:      []string{".fs", ".fsi", ".fsx", ".fsscript"},
			skipDirectories: []string{"bin", "obj"},
			initialization:  map[string]any{"AutomaticWorkspaceInit": true},
		},
		{
			name: "sourcekit-lsp", command: []string{"sourcekit-lsp"}, extensions: []string{".swift", ".mm"},
			skipDirectories: []string{".build", "DerivedData"},
		},
		{
			name: "clangd", command: []string{"clangd", "--background-index", "--clang-tidy"},
			extensions: []string{
				".c", ".cpp", ".cc", ".cxx", ".c++", ".h", ".hpp", ".hh", ".hxx", ".h++",
			},
			skipDirectories: []string{"build"},
		},
		{
			name: "jdtls", command: []string{"jdtls"}, extensions: []string{".java"},
			skipDirectories: []string{".gradle", "build"},
		},
		{
			name: "kotlin-lsp", command: []string{"kotlin-lsp", "--stdio"}, extensions: []string{".kt", ".kts"},
			skipDirectories: []string{".gradle", "build"},
		},
	}
}

func platformServers() []serverSpec {
	return []serverSpec{
		{
			name: "yaml-language-server", command: []string{"yaml-language-server", "--stdio"},
			extensions: []string{".yaml", ".yml"},
		},
		{
			name: "lua-language-server", command: []string{"lua-language-server"}, extensions: []string{".lua"},
			// LuaLS stays silent for a clean document; treat silence as clean.
			pushGrace: 3 * time.Second,
		},
		{
			name:       "intelephense",
			command:    []string{"intelephense", "--stdio"},
			extensions: []string{".php"},
			initialization: map[string]any{
				"intelephense": map[string]any{"telemetry": map[string]any{"enabled": false}},
			},
			// Publishes empty on open, then real diagnostics shortly after.
			diagnosticsSettle: 4 * time.Second,
		},
		{name: "prisma", command: []string{"prisma-language-server", "--stdio"}, extensions: []string{".prisma"}},
		{
			name: "dart", command: []string{"dart", "language-server"}, extensions: []string{".dart"},
			skipDirectories: []string{".dart_tool", "build"},
			// The analysis server can remain silent for a clean document.
			pushGrace: 2 * time.Second,
		},
		{
			name: "ocaml-lsp", command: []string{"ocamllsp"}, extensions: []string{".ml", ".mli"},
			skipDirectories: []string{"_build", "_opam"},
		},
	}
}

func toolingServers() []serverSpec {
	return []serverSpec{
		{
			name: "bash-language-server", command: []string{"bash-language-server", "start"},
			extensions: []string{".sh", ".bash"},
		},
		{
			name: "terraform-ls", command: []string{"terraform-ls", "serve"}, extensions: []string{".tf", ".tfvars"},
			skipDirectories: []string{".terraform"}, pushGrace: 2 * time.Second,
			initialization: map[string]any{"experimentalFeatures": map[string]any{"prefillRequiredFields": true}},
		},
		{name: "texlab", command: []string{"texlab"}, extensions: []string{".tex", ".bib"}},
		{
			name: "gleam", command: []string{"gleam", "lsp"}, extensions: []string{".gleam"},
			skipDirectories: []string{"build"}, pushGrace: 2 * time.Second,
		},
		{
			name: "clojure-lsp", command: []string{"clojure-lsp", "listen"},
			extensions:      []string{".clj", ".cljs", ".cljc", ".edn"},
			skipDirectories: []string{".cpcache"},
		},
		{name: "nixd", command: []string{"nixd"}, extensions: []string{".nix"}},
		{
			name: "tinymist", command: []string{"tinymist"}, extensions: []string{".typ", ".typc"},
			pushGrace: 2 * time.Second,
		},
		{
			name: "haskell-language-server", command: []string{"haskell-language-server-wrapper", "--lsp"},
			extensions:      []string{".hs", ".lhs"},
			skipDirectories: []string{".stack-work", "dist-newstyle"},
			pushGrace:       3 * time.Second,
		},
	}
}

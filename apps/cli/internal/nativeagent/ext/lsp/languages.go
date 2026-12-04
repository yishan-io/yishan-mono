package lsp

// languageIDs maps file extensions to LSP language ids; an unknown extension
// falls back to itself without the leading dot.
var languageIDs = map[string]string{
	".bash": "shellscript", ".bib": "bibtex", ".c": "c", ".c++": "cpp", ".cc": "cpp", ".cjs": "javascript",
	".clj": "clojure", ".cljc": "clojure", ".cljs": "clojure", ".cpp": "cpp", ".cs": "csharp",
	".csx": "csharp", ".cts": "typescript", ".cxx": "cpp", ".dart": "dart", ".edn": "clojure",
	".ex": "elixir", ".exs": "elixir", ".fs": "fsharp", ".fsi": "fsharp", ".fsscript": "fsharp",
	".fsx": "fsharp", ".gemspec": "ruby", ".go": "go", ".gql": "graphql", ".h": "c", ".h++": "cpp",
	".hh": "cpp", ".hpp": "cpp", ".hs": "haskell", ".hxx": "cpp", ".jl": "julia", ".js": "javascript",
	".jsx": "javascriptreact", ".jsonc": "jsonc", ".ksh": "shellscript", ".kt": "kotlin", ".kts": "kotlin",
	".lhs": "lhaskell", ".m": "objective-c", ".mjs": "javascript", ".ml": "ocaml", ".mli": "ocaml.interface",
	".mm": "objective-cpp", ".mts": "typescript", ".nix": "nix", ".php": "php", ".py": "python",
	".pyi": "python", ".rake": "ruby", ".rb": "ruby", ".rs": "rust", ".ru": "ruby", ".sh": "shellscript",
	".swift": "swift", ".tex": "latex", ".tf": "terraform", ".tfvars": "terraform-vars",
	".ts": "typescript", ".tsx": "typescriptreact", ".typ": "typst", ".typc": "typst-code",
	".yaml": "yaml", ".yml": "yaml", ".zig": "zig", ".zon": "zig", ".zsh": "shellscript",
}

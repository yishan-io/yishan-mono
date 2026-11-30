// Command tsgen generates the TypeScript contract of the daemon RPC methods
// from the Go method table, so the desktop and the daemon cannot drift apart.
//
// Regenerate (from apps/cli):
//
//	go generate ./tools/tsgen
//
// The drift test in this package fails when the committed file is stale, so
// `go test ./...` is the "regenerated without diff" check.
package main

import (
	"fmt"
	"os"
	"path/filepath"

	"yishan/apps/cli/internal/daemon"
)

//go:generate go run . -out ../../../desktop/src/shared/contracts/generated/daemon.ts

func main() {
	if err := run(os.Args[1:]); err != nil {
		fmt.Fprintln(os.Stderr, "tsgen:", err)
		os.Exit(1)
	}
}

func run(args []string) error {
	if len(args) != 2 || args[0] != "-out" {
		return fmt.Errorf("usage: tsgen -out <file>")
	}
	content, err := Generate(daemon.MethodTable())
	if err != nil {
		return err
	}
	if err := os.MkdirAll(filepath.Dir(args[1]), 0o755); err != nil {
		return fmt.Errorf("create output directory: %w", err)
	}
	if err := os.WriteFile(args[1], []byte(content), 0o644); err != nil {
		return fmt.Errorf("write %s: %w", args[1], err)
	}
	return nil
}

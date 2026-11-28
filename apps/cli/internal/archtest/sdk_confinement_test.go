package archtest

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

const (
	pigModule = "github.com/MichaelKinsy/PiG"
	// pigOwner is the only tree allowed to import the PiG SDK. Everything else
	// talks to the Yishan agent through its own types, so a PiG upgrade with Go
	// API changes touches one tree.
	pigOwner = "internal/nativeagent/"
)

// TestPiGSDKIsConfinedToTheYishanAgent fails when production code outside
// internal/nativeagent imports the PiG SDK.
func TestPiGSDKIsConfinedToTheYishanAgent(t *testing.T) {
	root := findModuleRoot(t)
	var violations []string
	err := filepath.WalkDir(root, func(path string, entry os.DirEntry, err error) error {
		if err != nil {
			return err
		}
		if entry.IsDir() || !strings.HasSuffix(path, ".go") || strings.HasSuffix(path, "_test.go") {
			return nil
		}
		rel, err := filepath.Rel(root, path)
		if err != nil {
			return err
		}
		rel = filepath.ToSlash(rel)
		if strings.HasPrefix(rel, pigOwner) {
			return nil
		}
		for _, importPath := range packageImports(path, t) {
			if importPath == pigModule || strings.HasPrefix(importPath, pigModule+"/") {
				violations = append(violations, rel+" imports "+importPath)
			}
		}
		return nil
	})
	if err != nil {
		t.Fatalf("walk module: %v", err)
	}
	if len(violations) > 0 {
		t.Fatalf("the PiG SDK may only be imported under %s:\n%s", pigOwner, strings.Join(violations, "\n"))
	}
}

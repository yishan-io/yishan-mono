package home

import (
	"encoding/json"
	"os"
	"path/filepath"
)

// PackageVersion reads the installed npm package version.
func PackageVersion(pkgDir string) string {
	content, err := os.ReadFile(filepath.Join(pkgDir, "package.json"))
	if err != nil {
		return ""
	}
	var metadata struct {
		Version string `json:"version"`
	}
	if err := json.Unmarshal(content, &metadata); err != nil {
		return ""
	}
	return metadata.Version
}

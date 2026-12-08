package upgrade

import (
	"encoding/json"
	"errors"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
	"time"

	"yishan/apps/cli/internal/platform/config"
)

// CurrentLayout is the layout of the Yishan home this build reads. 0 is any
// home without a marker: Yishan 0.27 and older, or nothing at all yet.
// 1 is the 0.28 layout: data/, cloud/, run/, logs/ and cache/. 2 is the 0.30
// layout: project memory entries in data/memory/projects/<projectId>/
// instead of the memory/ directory of each context root. It is the To of the
// last layout step.
const CurrentLayout = 2

// markerFileName is the version marker in the data directory.
const markerFileName = "home.json"

// Marker records the layout of a Yishan home and how it got there.
type Marker struct {
	Layout       int       `json:"layout"`
	UpgradedFrom string    `json:"upgradedFrom,omitempty"`
	UpgradedAt   time.Time `json:"upgradedAt"`
	// Backup is the backup directory of the upgrade, relative to the home.
	Backup string `json:"backup,omitempty"`
	// Problems are what the upgrade could not convert, such as a MEMORY.md;
	// yishan upgrade --retry tries them again.
	Problems []string `json:"problems,omitempty"`
}

func markerPath(home string) string {
	return filepath.Join(home, config.DataDirName, markerFileName)
}

// ReadMarker returns the marker of home, and false when it has none.
func ReadMarker(home string) (Marker, bool, error) {
	raw, err := os.ReadFile(markerPath(home))
	if errors.Is(err, fs.ErrNotExist) {
		return Marker{}, false, nil
	}
	if err != nil {
		return Marker{}, false, fmt.Errorf("read the home marker: %w", err)
	}
	var marker Marker
	if err := json.Unmarshal(raw, &marker); err != nil {
		return Marker{}, false, fmt.Errorf("parse %s: %w", markerPath(home), err)
	}
	return marker, true, nil
}

func writeMarker(home string, marker Marker) error {
	path := markerPath(home)
	if err := os.MkdirAll(filepath.Dir(path), 0o700); err != nil {
		return fmt.Errorf("create the data dir: %w", err)
	}
	raw, err := json.MarshalIndent(marker, "", "  ")
	if err != nil {
		return fmt.Errorf("encode the home marker: %w", err)
	}
	tempPath := path + ".tmp"
	if err := os.WriteFile(tempPath, append(raw, '\n'), 0o600); err != nil {
		return fmt.Errorf("write the home marker: %w", err)
	}
	if err := os.Rename(tempPath, path); err != nil {
		_ = os.Remove(tempPath) // best effort; the rename error is the one to report
		return fmt.Errorf("write the home marker: %w", err)
	}
	return nil
}

func removeMarker(home string) error {
	if err := os.Remove(markerPath(home)); err != nil && !errors.Is(err, fs.ErrNotExist) {
		return fmt.Errorf("remove the home marker: %w", err)
	}
	return nil
}

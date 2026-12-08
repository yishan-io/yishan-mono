package subscriptionusage

import (
	"encoding/json"
	"errors"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
)

// StateFileName keeps the snapshots across daemon restarts, in the cache
// directory: losing it only costs one poll.
const StateFileName = "subscription-usage.json"

type stateFile struct {
	Snapshots []Snapshot `json:"snapshots"`
}

// loadState reads the saved snapshots; a missing file is none.
func loadState(path string) (map[Family]Snapshot, error) {
	snapshots := make(map[Family]Snapshot)
	data, err := os.ReadFile(path)
	if errors.Is(err, fs.ErrNotExist) {
		return snapshots, nil
	}
	if err != nil {
		return snapshots, fmt.Errorf("read %s: %w", path, err)
	}
	var state stateFile
	if err := json.Unmarshal(data, &state); err != nil {
		return snapshots, fmt.Errorf("decode %s: %w", path, err)
	}
	for _, snapshot := range state.Snapshots {
		if snapshot.Windows == nil { // the wire's windows is a list, never null
			snapshot.Windows = []Window{}
		}
		snapshots[snapshot.Family] = snapshot
	}
	return snapshots, nil
}

// saveState writes the snapshots through a temporary file, so a crash leaves
// the old file whole.
func saveState(path string, snapshots []Snapshot) error {
	data, err := json.MarshalIndent(stateFile{Snapshots: snapshots}, "", "  ")
	if err != nil {
		return fmt.Errorf("encode subscription usage: %w", err)
	}
	if err := os.MkdirAll(filepath.Dir(path), 0o700); err != nil {
		return fmt.Errorf("create %s: %w", filepath.Dir(path), err)
	}
	temporary := path + ".tmp"
	if err := os.WriteFile(temporary, data, 0o600); err != nil {
		return fmt.Errorf("write %s: %w", temporary, err)
	}
	if err := os.Rename(temporary, path); err != nil {
		return fmt.Errorf("replace %s: %w", path, err)
	}
	return nil
}

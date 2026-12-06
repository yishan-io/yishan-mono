package mcpclient

import (
	"encoding/json"
	"errors"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
	"slices"
	"sync"
)

const approvalsFileName = "mcp-approvals.json"

// Approvals remembers which project servers the user allowed to run. A
// project's .mcp.json comes with the code, so the agent starts none of its
// servers until the user approves it; an approval holds for the server's
// fingerprint, so a changed command needs approving again. User servers need
// no approval.
type Approvals struct {
	path string
	mu   sync.Mutex
}

// NewApprovals keeps approvals in the agent home.
func NewApprovals(agentDir string) *Approvals {
	return &Approvals{path: filepath.Join(agentDir, approvalsFileName)}
}

type approval struct {
	File        string `json:"file"`
	Server      string `json:"server"`
	Fingerprint string `json:"fingerprint"`
}

type approvalsDocument struct {
	Version   int        `json:"version"`
	Approvals []approval `json:"approvals"`
}

const approvalsVersion = 1

// Approved reports whether the agent may start server.
func (a *Approvals) Approved(server Server) (bool, error) {
	if server.Scope != ScopeProject {
		return true, nil
	}
	a.mu.Lock()
	defer a.mu.Unlock()
	entries, err := a.load()
	if err != nil {
		return false, err
	}
	want := approval{File: server.File, Server: server.Name, Fingerprint: server.Fingerprint}
	return slices.Contains(entries, want), nil
}

// Approve allows server to run as it is configured now.
func (a *Approvals) Approve(server Server) error {
	if server.Scope != ScopeProject {
		return nil
	}
	if server.Err != nil {
		return fmt.Errorf("approve MCP server %q: %w", server.Name, server.Err)
	}
	return a.update(server.File, server.Name, &approval{
		File: server.File, Server: server.Name, Fingerprint: server.Fingerprint,
	})
}

// Revoke withdraws the approval of the server name in file.
func (a *Approvals) Revoke(file, name string) error { return a.update(file, name, nil) }

// update replaces the approval of name in file with next, or drops it when
// next is nil.
func (a *Approvals) update(file, name string, next *approval) error {
	a.mu.Lock()
	defer a.mu.Unlock()
	entries, err := a.load()
	if err != nil {
		return err
	}
	entries = slices.DeleteFunc(entries, func(e approval) bool { return e.File == file && e.Server == name })
	if next != nil {
		entries = append(entries, *next)
	}
	encoded, err := json.MarshalIndent(approvalsDocument{Version: approvalsVersion, Approvals: entries}, "", "  ")
	if err != nil {
		return fmt.Errorf("encode MCP approvals: %w", err)
	}
	return writeFileAtomic(a.path, encoded)
}

func (a *Approvals) load() ([]approval, error) {
	data, err := os.ReadFile(a.path)
	if errors.Is(err, fs.ErrNotExist) {
		return nil, nil
	}
	if err != nil {
		return nil, &FileError{Path: a.path, Err: err}
	}
	var doc approvalsDocument
	if err := json.Unmarshal(data, &doc); err != nil {
		return nil, &FileError{Path: a.path, Err: err}
	}
	return doc.Approvals, nil
}

// writeFileAtomic replaces path with data, private to the user.
func writeFileAtomic(path string, data []byte) error {
	if err := os.MkdirAll(filepath.Dir(path), 0o700); err != nil {
		return fmt.Errorf("create %s: %w", filepath.Dir(path), err)
	}
	temp, err := os.CreateTemp(filepath.Dir(path), filepath.Base(path)+".*.tmp")
	if err != nil {
		return fmt.Errorf("write %s: %w", path, err)
	}
	// Gone after a successful rename; otherwise a best-effort cleanup.
	defer func() { _ = os.Remove(temp.Name()) }()
	if _, err := temp.Write(append(data, '\n')); err != nil {
		_ = temp.Close() // the write error is the one to report
		return fmt.Errorf("write %s: %w", path, err)
	}
	if err := temp.Close(); err != nil {
		return fmt.Errorf("write %s: %w", path, err)
	}
	if err := os.Rename(temp.Name(), path); err != nil {
		return fmt.Errorf("write %s: %w", path, err)
	}
	return nil
}

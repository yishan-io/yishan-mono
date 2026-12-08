package cmd

import (
	"context"
	"os"
	"path/filepath"
	"strings"

	"yishan/apps/cli/internal/daemonclient"
)

// daemonWorkspace is the part of a workspace in the daemon's "list" result
// that places the session.
type daemonWorkspace struct {
	ID        string `json:"id"`
	Path      string `json:"path"`
	ProjectID string `json:"projectId,omitempty"`
}

// taskProjectID is the project whose tasks the session works on: the
// YISHAN_PROJECT_ID of a Yishan terminal, otherwise the project of the
// workspace that holds the working directory, otherwise none (global tasks).
func taskProjectID(workspaces []daemonWorkspace, cwd string) string {
	if projectID := strings.TrimSpace(os.Getenv(projectIDEnvKey)); projectID != "" {
		return projectID
	}
	best := daemonWorkspace{}
	for _, ws := range workspaces {
		if ws.Path != "" && ws.ProjectID != "" && isWithin(cwd, ws.Path) && len(ws.Path) > len(best.Path) {
			best = ws
		}
	}
	return best.ProjectID
}

func isWithin(path, dir string) bool {
	rel, err := filepath.Rel(filepath.Clean(dir), filepath.Clean(path))
	return err == nil && rel != ".." && !strings.HasPrefix(rel, ".."+string(filepath.Separator))
}

// currentTaskProjectID resolves taskProjectID against the daemon's
// workspaces. A failure leaves the global scope.
func currentTaskProjectID(client *daemonclient.PersistentClient) string {
	var workspaces []daemonWorkspace
	if os.Getenv(projectIDEnvKey) == "" {
		_ = client.CallContext(context.Background(), "list", nil, &workspaces)
	}
	cwd, _ := os.Getwd()
	return taskProjectID(workspaces, cwd)
}

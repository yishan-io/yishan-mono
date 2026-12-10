package mcptools

import (
	"context"
	"os"
	"path/filepath"
	"strings"
	"yishan/apps/cli/internal/rpc"
)

const (
	// ProjectIDEnvKey names the project of a Yishan terminal.
	ProjectIDEnvKey = "YISHAN_PROJECT_ID"
	// WorkspaceIDEnvKey names the workspace of a Yishan terminal.
	WorkspaceIDEnvKey = "YISHAN_WORKSPACE_ID"
)

// sessionWorkspace is the part of a workspace in the daemon's "list" result
// that places the session.
type sessionWorkspace struct {
	ID        string `json:"id"`
	Path      string `json:"path"`
	ProjectID string `json:"projectId,omitempty"`
}

// contextCaller makes one daemon call with a context.
type contextCaller interface {
	CallContext(ctx context.Context, method string, params any, out any) error
}

// Session is where an MCP session works: the project of its tasks, memory
// and scheduled jobs, and the workspace of its browser tabs and pull
// requests. Either may be empty.
type Session struct {
	ProjectID   string
	WorkspaceID string
}

// ResolveSession places the session: the env of a Yishan terminal wins,
// otherwise the innermost daemon workspace that holds the working directory.
// A failed workspace lookup leaves the global scope and no workspace.
func ResolveSession(ctx context.Context, caller contextCaller) Session {
	var workspaces []sessionWorkspace
	if os.Getenv(ProjectIDEnvKey) == "" || os.Getenv(WorkspaceIDEnvKey) == "" {
		_ = caller.CallContext(ctx, rpc.MethodList, nil, &workspaces)
	}
	cwd, _ := os.Getwd()
	return Session{
		ProjectID:   sessionProjectID(workspaces, cwd),
		WorkspaceID: sessionWorkspaceID(workspaces, cwd),
	}
}

// sessionProjectID is the YISHAN_PROJECT_ID of a Yishan terminal, otherwise
// the project of the workspace that holds cwd, otherwise none (global tasks).
func sessionProjectID(workspaces []sessionWorkspace, cwd string) string {
	if projectID := strings.TrimSpace(os.Getenv(ProjectIDEnvKey)); projectID != "" {
		return projectID
	}
	best := sessionWorkspace{}
	for _, ws := range workspaces {
		if ws.Path != "" && ws.ProjectID != "" && isWithin(cwd, ws.Path) && len(ws.Path) > len(best.Path) {
			best = ws
		}
	}
	return best.ProjectID
}

// sessionWorkspaceID is the YISHAN_WORKSPACE_ID of a Yishan terminal,
// otherwise the innermost workspace that holds cwd, otherwise none.
func sessionWorkspaceID(workspaces []sessionWorkspace, cwd string) string {
	if workspaceID := strings.TrimSpace(os.Getenv(WorkspaceIDEnvKey)); workspaceID != "" {
		return workspaceID
	}
	best := sessionWorkspace{}
	for _, ws := range workspaces {
		if ws.Path != "" && isWithin(cwd, ws.Path) && len(ws.Path) > len(best.Path) {
			best = ws
		}
	}
	return best.ID
}

func isWithin(path, dir string) bool {
	rel, err := filepath.Rel(filepath.Clean(dir), filepath.Clean(path))
	return err == nil && rel != ".." && !strings.HasPrefix(rel, ".."+string(filepath.Separator))
}

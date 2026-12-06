package cmd

import "testing"

func TestBrowserWorkspaceIDPrefersTheEnvThenTheWorkspaceOfTheCWD(t *testing.T) {
	workspaces := []daemonWorkspace{
		{ID: "primary", Path: "/repo"},
		{ID: "worktree", Path: "/repo/.worktrees/fix"},
		{ID: "folder", Path: "/notes"},
	}
	t.Setenv(workspaceIDEnvKey, "")
	for cwd, want := range map[string]string{
		"/repo/.worktrees/fix/src": "worktree",
		"/repo/src":                "primary",
		"/notes":                   "folder",
		"/elsewhere":               "",
	} {
		if got := browserWorkspaceID(workspaces, cwd); got != want {
			t.Errorf("browserWorkspaceID(%s) = %q, want %q", cwd, got, want)
		}
	}
	t.Setenv(workspaceIDEnvKey, " from-env ")
	if got := browserWorkspaceID(workspaces, "/repo/src"); got != "from-env" {
		t.Fatalf("with the env = %q, want from-env", got)
	}
}

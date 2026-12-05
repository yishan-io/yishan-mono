package cmd

import "testing"

func TestTaskProjectIDPrefersTheEnvThenTheWorkspaceOfTheCWD(t *testing.T) {
	workspaces := []daemonWorkspace{
		{Path: "/repo", ProjectID: "primary"},
		{Path: "/repo/.worktrees/fix", ProjectID: "worktree"},
		{Path: "/other", ProjectID: "other"},
	}
	t.Setenv(projectIDEnvKey, "")
	for cwd, want := range map[string]string{
		"/repo/.worktrees/fix/src": "worktree",
		"/repo/src":                "primary",
		"/repository":              "",
		"/elsewhere":               "",
	} {
		if got := taskProjectID(workspaces, cwd); got != want {
			t.Errorf("taskProjectID(%s) = %q, want %q", cwd, got, want)
		}
	}
	t.Setenv(projectIDEnvKey, "from-env")
	if got := taskProjectID(workspaces, "/repo"); got != "from-env" {
		t.Errorf("taskProjectID with env = %q", got)
	}
}

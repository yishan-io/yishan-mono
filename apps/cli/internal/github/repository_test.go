package github

import (
	"context"
	"errors"
	"os"
	"path/filepath"
	"testing"
)

func TestIsHost_RecognizesGitHubHosts(t *testing.T) {
	for _, test := range []struct {
		host string
		want bool
	}{
		{"github.com", true},
		{"GitHub.com", true},
		{"github.example.com", true},
		{"gitlab.com", false},
		{"", false},
	} {
		if got := IsHost(test.host); got != test.want {
			t.Errorf("IsHost(%q) = %v, want %v", test.host, got, test.want)
		}
	}
}

func TestClient_PullRequestLookupReportsUnsupportedRepository(t *testing.T) {
	for _, output := range []string{
		"none of the git remotes configured for this repository point to a known GitHub host",
		"no git remotes found",
	} {
		t.Run(output, func(t *testing.T) {
			installFakeGH(t, "#!/bin/sh\necho '"+output+"' >&2\nexit 1\n")
			_, err := NewClient().BranchPullRequestWithDetails(context.Background(), t.TempDir(), "feature", "")
			if !errors.Is(err, ErrUnsupportedRepository) {
				t.Fatalf("error = %v, want ErrUnsupportedRepository", err)
			}
		})
	}
}

func TestClient_PullRequestLookupKeepsOtherGHFailures(t *testing.T) {
	installFakeGH(t, "#!/bin/sh\necho 'HTTP 502: bad gateway' >&2\nexit 1\n")
	_, err := NewClient().BranchPullRequestWithDetails(context.Background(), t.TempDir(), "feature", "")
	if err == nil || errors.Is(err, ErrUnsupportedRepository) {
		t.Fatalf("error = %v, want a non-repository gh failure", err)
	}
}

// installFakeGH puts a gh script first on PATH for one test.
func installFakeGH(t *testing.T, script string) {
	t.Helper()
	binDir := t.TempDir()
	if err := os.WriteFile(filepath.Join(binDir, "gh"), []byte(script), 0o755); err != nil {
		t.Fatalf("write fake gh: %v", err)
	}
	t.Setenv("PATH", binDir+string(os.PathListSeparator)+os.Getenv("PATH"))
}

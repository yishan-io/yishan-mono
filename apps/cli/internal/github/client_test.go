package github

import (
	"context"
	"strings"
	"testing"
	"time"
)

func TestClient_SilentGHFailureKeepsTheProcessError(t *testing.T) {
	installFakeGH(t, "#!/bin/sh\nexit 3\n")
	_, err := NewClient().RepositoryNameWithOwner(context.Background(), t.TempDir())
	if err == nil || !strings.Contains(err.Error(), "gh repo view failed: exit status 3") {
		t.Fatalf("error = %v, want the command and its exit status", err)
	}
}

func TestClient_GHPastTheDeadlineIsANetworkFailure(t *testing.T) {
	installFakeGH(t, "#!/bin/sh\nexec sleep 5\n")
	client := NewClient()
	client.resolveGH() // resolve gh before the short deadline starts
	for name, run := range map[string]func(context.Context) error{
		"command": func(ctx context.Context) error {
			_, err := client.RepositoryNameWithOwner(ctx, t.TempDir())
			return err
		},
		"run": func(ctx context.Context) error {
			_, err := client.runGraphQL(ctx, t.TempDir(), "{ viewer { login } }", nil)
			return err
		},
	} {
		t.Run(name, func(t *testing.T) {
			ctx, cancel := context.WithTimeout(context.Background(), 100*time.Millisecond)
			defer cancel()
			failure := ClassifyFailure(run(ctx))
			if failure == nil || failure.Kind != FailureNetwork || !strings.Contains(failure.Message, "proxy") {
				t.Fatalf("failure = %+v, want a network failure that names the proxy", failure)
			}
		})
	}
}

func TestGHCommandName_KeepsCommandAndSubcommand(t *testing.T) {
	for _, test := range []struct {
		args []string
		want string
	}{
		{[]string{"repo", "view", "--json", "nameWithOwner"}, "gh repo view"},
		{[]string{"api", "graphql", "-f", "query=x"}, "gh api graphql"},
		{[]string{"api", "-i", "repos/a/b"}, "gh api"},
		{nil, "gh"},
	} {
		if got := ghCommandName(test.args); got != test.want {
			t.Errorf("ghCommandName(%q) = %q, want %q", test.args, got, test.want)
		}
	}
}

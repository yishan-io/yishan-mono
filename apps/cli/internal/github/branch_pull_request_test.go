package github

import (
	"context"
	"os"
	"path/filepath"
	"testing"
)

// forkAndOwnPullRequests lists a newer fork pull request that reuses the
// branch name ahead of the repository's own pull request, as `gh pr list
// --head main` does for busy open-source repositories.
const forkAndOwnPullRequests = `[` +
	`{"number":200,"title":"Fork PR","url":"https://github.com/acme/repo/pull/200","state":"OPEN",` +
	`"headRefName":"main","baseRefName":"main","headRefOid":"f00",` +
	`"headRepository":{"name":"repo"},"headRepositoryOwner":{"login":"someone"},"isCrossRepository":true},` +
	`{"number":100,"title":"Own PR","url":"https://github.com/acme/repo/pull/100","state":"OPEN",` +
	`"headRefName":"main","baseRefName":"release","headRefOid":"abc",` +
	`"headRepository":{"name":"repo"},"headRepositoryOwner":{"login":"Acme"},"isCrossRepository":false}]`

func installFakeGHPullRequestList(t *testing.T, listJSON string) {
	t.Helper()
	ghBinDir := t.TempDir()
	script := "#!/bin/sh\n" +
		"if [ \"$1\" = \"pr\" ] && [ \"$2\" = \"list\" ]; then\n" +
		"  printf '%s' '" + listJSON + "'\n" +
		"  exit 0\n" +
		"fi\n" +
		"exit 1\n"
	if err := os.WriteFile(filepath.Join(ghBinDir, "gh"), []byte(script), 0o755); err != nil {
		t.Fatalf("write fake gh: %v", err)
	}
	t.Setenv("PATH", ghBinDir+string(os.PathListSeparator)+os.Getenv("PATH"))
}

func TestClient_BranchPullRequestWithDetails_IgnoresForkPullRequests(t *testing.T) {
	installFakeGHPullRequestList(t, forkAndOwnPullRequests)

	for _, test := range []struct {
		name           string
		headRepository string
		wantFound      bool
		wantNumber     int
	}{
		{name: "matching head repository, any case", headRepository: "acme/repo", wantFound: true, wantNumber: 100},
		{name: "unknown head repository: same-repo PRs", headRepository: "", wantFound: true, wantNumber: 100},
		{name: "fork owner only", headRepository: "someone/repo", wantFound: true, wantNumber: 200},
		{name: "no PR from this repository", headRepository: "other/repo", wantFound: false},
	} {
		t.Run(test.name, func(t *testing.T) {
			root := t.TempDir()
			initGitRepo(t, root)
			client := NewClient()
			status, err := client.BranchPullRequestWithDetails(context.Background(), root, "main", test.headRepository)
			if err != nil {
				t.Fatal(err)
			}
			if status.Found != test.wantFound || status.Number != test.wantNumber {
				t.Fatalf("got found=%v number=%d, want found=%v number=%d",
					status.Found, status.Number, test.wantFound, test.wantNumber)
			}
		})
	}
}

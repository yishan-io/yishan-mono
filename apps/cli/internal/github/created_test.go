package github

import (
	"slices"
	"testing"
)

func TestCreatedPullRequestURLs(t *testing.T) {
	for _, test := range []struct {
		name, command, output string
		want                  []string
	}{
		{"created", `gh pr create --title "Fix" --body x`,
			"Creating pull request for fix into main in acme/app\n\nhttps://github.com/acme/app/pull/42\n",
			[]string{"https://github.com/acme/app/pull/42"}},
		{"already exists", "git push -u origin fix && gh pr create --fill",
			"a pull request for branch \"fix\" into branch \"main\" already exists:\n" +
				"https://github.com/acme/app/pull/41",
			[]string{"https://github.com/acme/app/pull/41"}},
		{"enterprise host, repeated", "gh pr create --fill",
			"https://git.corp.example/team/svc/pull/7\nhttps://git.corp.example/team/svc/pull/7",
			[]string{"https://git.corp.example/team/svc/pull/7"}},
		{"other command", "gh pr view 42", "https://github.com/acme/app/pull/42", nil},
		{"push suggestion only", "git push -u origin fix",
			"remote: Create a pull request for 'fix' on GitHub by visiting:\n" +
				"remote:      https://github.com/acme/app/pull/new/fix", nil},
	} {
		got := CreatedPullRequestURLs(test.command, test.output)
		if !slices.Equal(got, test.want) && (len(got) != 0 || len(test.want) != 0) {
			t.Errorf("%s: got %q, want %q", test.name, got, test.want)
		}
	}
}

package github

import "testing"

func TestNameWithOwnerFromURL(t *testing.T) {
	for _, test := range []struct{ url, want string }{
		{"https://github.com/yishan-io/yishan-mono/pull/658", "yishan-io/yishan-mono"},
		{"https://github.example.com/acme/repo/pull/1", "acme/repo"},
		{"https://github.com/acme/repo/issues/1", ""},
		{"https://github.com/acme/repo", ""},
		{"not a url", ""},
		{"", ""},
	} {
		if got := NameWithOwnerFromURL(test.url); got != test.want {
			t.Errorf("NameWithOwnerFromURL(%q) = %q, want %q", test.url, got, test.want)
		}
	}
}

func TestParsePullRequestURL(t *testing.T) {
	for _, test := range []struct {
		url    string
		repo   string
		number int
		ok     bool
	}{
		{"https://github.com/acme/app/pull/42", "acme/app", 42, true},
		{" https://github.com/acme/app/pull/42/files ", "acme/app", 42, true},
		{"https://github.example.com/acme/app/pull/7#issuecomment-1", "acme/app", 7, true},
		{"https://github.com/acme/app/pull/new/feature", "", 0, false},
		{"https://github.com/acme/app/issues/42", "", 0, false},
		{"42", "", 0, false},
	} {
		repo, number, ok := ParsePullRequestURL(test.url)
		if repo != test.repo || number != test.number || ok != test.ok {
			t.Errorf("ParsePullRequestURL(%q) = %q, %d, %v", test.url, repo, number, ok)
		}
	}
}

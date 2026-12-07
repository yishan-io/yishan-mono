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

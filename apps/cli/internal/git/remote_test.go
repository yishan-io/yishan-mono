package git

import "testing"

func TestRemoteHost_ParsesURLAndSCPForms(t *testing.T) {
	for _, test := range []struct{ remoteURL, want string }{
		{"https://github.com/acme/repo.git", "github.com"},
		{"ssh://git@github.example.com:22/acme/repo.git", "github.example.com"},
		{"git@github.com:acme/repo.git", "github.com"},
		{"git@gitlab.com:acme/repo.git", "gitlab.com"},
		{"/local/path/repo.git", ""},
		{"git@no-colon", ""},
		{"", ""},
	} {
		if got := RemoteHost(test.remoteURL); got != test.want {
			t.Errorf("RemoteHost(%q) = %q, want %q", test.remoteURL, got, test.want)
		}
	}
}

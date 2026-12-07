package git

import (
	"context"
	"testing"
)

func TestRemoteRepository_ParsesOwnerAndName(t *testing.T) {
	for _, test := range []struct{ remoteURL, want string }{
		{"https://github.com/acme/repo.git", "acme/repo"},
		{"https://github.com/acme/repo", "acme/repo"},
		{"ssh://git@github.com:22/acme/repo.git", "acme/repo"},
		{"git@github.com:acme/repo.git", "acme/repo"},
		{"git@github.com:acme/repo/", "acme/repo"},
		{"https://github.com/acme", ""},
		{"/local/path/repo.git", ""},
		{"", ""},
	} {
		if got := RemoteRepository(test.remoteURL); got != test.want {
			t.Errorf("RemoteRepository(%q) = %q, want %q", test.remoteURL, got, test.want)
		}
	}
}

func TestClient_BranchPushTarget_NoRemote(t *testing.T) {
	root := t.TempDir()
	initGitRepo(t, root)

	target, err := NewClient().BranchPushTarget(context.Background(), root, "main")
	if err != nil {
		t.Fatal(err)
	}
	if target != (PushTarget{}) {
		t.Fatalf("expected empty target, got %+v", target)
	}
}

func TestClient_BranchPushTarget_OriginWithDefaultBranch(t *testing.T) {
	root := t.TempDir()
	initGitRepo(t, root)
	runGit(t, root, "remote", "add", "origin", "https://github.com/acme/repo.git")
	runGit(t, root, "symbolic-ref", "refs/remotes/origin/HEAD", "refs/remotes/origin/main")

	target, err := NewClient().BranchPushTarget(context.Background(), root, "feature")
	if err != nil {
		t.Fatal(err)
	}
	want := PushTarget{RemoteURL: "https://github.com/acme/repo.git", DefaultBranch: "main"}
	if target != want {
		t.Fatalf("got %+v, want %+v", target, want)
	}
}

func TestClient_BranchPushTarget_ForkWorkflowPushesToPushRemote(t *testing.T) {
	root := t.TempDir()
	initGitRepo(t, root)
	runGit(t, root, "remote", "add", "origin", "https://github.com/upstream/repo.git")
	runGit(t, root, "remote", "add", "fork", "git@github.com:me/repo.git")
	runGit(t, root, "symbolic-ref", "refs/remotes/origin/HEAD", "refs/remotes/origin/trunk")
	runGit(t, root, "config", "branch.feature.remote", "origin")
	runGit(t, root, "config", "remote.pushDefault", "fork")

	target, err := NewClient().BranchPushTarget(context.Background(), root, "feature")
	if err != nil {
		t.Fatal(err)
	}
	want := PushTarget{RemoteURL: "git@github.com:me/repo.git", DefaultBranch: "trunk"}
	if target != want {
		t.Fatalf("got %+v, want %+v", target, want)
	}

	runGit(t, root, "config", "branch.feature.pushRemote", "origin")
	target, err = NewClient().BranchPushTarget(context.Background(), root, "feature")
	if err != nil {
		t.Fatal(err)
	}
	if target.RemoteURL != "https://github.com/upstream/repo.git" {
		t.Fatalf("branch pushRemote should win over remote.pushDefault, got %+v", target)
	}
}

package github_test

import (
	"context"
	"errors"
	"reflect"
	"strings"
	"testing"

	"yishan/apps/cli/internal/automation/sources/github"
	gh "yishan/apps/cli/internal/github"
)

func TestInstall_AddsOneWebhookAndListsIt(t *testing.T) {
	h := newHarness(t)
	for range 2 {
		if repo := h.install(t); repo.State != github.StateActive || repo.Error != "" {
			t.Fatalf("installed = %+v, want active", repo)
		}
	}
	if h.github.created != 1 {
		t.Fatalf("created %d webhooks, want 1", h.github.created)
	}
	hook := h.hook(t)
	if sent := h.github.hooks[hook.GitHubID]; sent.URL != hook.URL || sent.Secret != testSecret ||
		!strings.HasSuffix(hook.URL, hook.ID) {
		t.Fatalf("sent %+v for %+v", sent, hook)
	}
	repos, err := h.service.List(context.Background())
	want := []github.Repo{
		{Repo: testRepo, ProjectIDs: []string{"project-1"}, State: github.StateActive},
		{Repo: "acme/other", ProjectIDs: []string{"project-2"}, State: github.StateOff},
	}
	if err != nil || !reflect.DeepEqual(repos, want) {
		t.Fatalf("list = %+v, %v; want %+v", repos, err, want)
	}
	if senders, err := h.store.Senders(
		context.Background(),
	); err != nil ||
		!reflect.DeepEqual(senders, []string{"Octo"}) {
		t.Fatalf("senders = %v, %v; want the gh user", senders, err)
	}
}

func TestInstall_WithoutAdminRightsKeepsNoUsableWebhook(t *testing.T) {
	for _, kind := range []gh.FailureKind{gh.FailureForbidden, gh.FailureNotFound} {
		h := newHarness(t)
		h.github.createErr = &gh.Failure{Kind: kind, Message: "refused"}
		if repo := h.install(t); repo.State != github.StateNoAdmin || !strings.Contains(repo.Error, "refused") {
			t.Fatalf("%s: installed = %+v, want no_admin", kind, repo)
		}
		if hook := h.hook(t); hook.Secret != "" || hook.URL != "" {
			t.Fatalf("%s: kept %+v", kind, hook)
		}
		h.github.createErr = nil // the user became an admin
		if repo := h.install(t); repo.State != github.StateActive {
			t.Fatalf("%s: second try = %+v, want active", kind, repo)
		}
	}
}

func TestInstall_AFailureLeavesNothing(t *testing.T) {
	for name, fail := range map[string]func(h *harness){
		"relay":  func(h *harness) { h.issueErr = errors.New("signed out") },
		"GitHub": func(h *harness) { h.github.createErr = noNetwork() },
		"GitHub after it was added": func(h *harness) {
			h.github.createErr, h.github.createsAnyway = noNetwork(), true
		},
		"storing the webhook's id": func(h *harness) {
			if _, err := h.database.Exec(`CREATE TRIGGER refuse BEFORE UPDATE ON github_hooks
				WHEN NEW.gh_hook_id IS NOT NULL BEGIN SELECT RAISE(ABORT, 'disk full'); END`); err != nil {
				panic(err)
			}
		},
	} {
		h := newHarness(t)
		fail(h)
		if _, err := h.service.Install(context.Background(), github.RepoParams{Repo: testRepo}); err == nil {
			t.Errorf("%s: no error", name)
		}
		if _, err := h.store.ByRepo(context.Background(), testRepo); !errors.Is(err, github.ErrHookNotFound) {
			t.Errorf("%s: stored webhook, %v", name, err)
		}
		if len(h.github.hooks) != 0 {
			t.Errorf("%s: GitHub kept %+v", name, h.github.hooks)
		}
	}
}

func TestInstall_ReplacesAWebhookItCouldNotRemove(t *testing.T) {
	h := newHarness(t)
	h.github.createErr, h.github.createsAnyway, h.github.err = noNetwork(), true, noNetwork()
	if _, err := h.service.Install(context.Background(), github.RepoParams{Repo: testRepo}); err == nil {
		t.Fatal("expected the network failure")
	}
	if hook := h.hook(t); hook.State != github.StateFailing || hook.LastError == "" {
		t.Fatalf("webhook = %+v, want failing", hook)
	}
	h.github.createErr, h.github.err = nil, nil
	if repo := h.install(t); repo.State != github.StateActive || len(h.github.hooks) != 1 {
		t.Fatalf("second try = %+v, GitHub has %d webhooks; want one", repo, len(h.github.hooks))
	}
}

func TestInstall_RefusesARepositoryOfNoProject(t *testing.T) {
	h := newHarness(t)
	if _, err := h.service.Install(context.Background(), github.RepoParams{Repo: "acme/none"}); err == nil {
		t.Fatal("expected an error")
	}
	if h.github.created != 0 {
		t.Fatal("a webhook was created")
	}
}

func TestRemove(t *testing.T) {
	for name, tc := range map[string]struct {
		prepare func(h *harness)
		isKept  bool
	}{
		"deletes it on GitHub and here": {prepare: func(*harness) {}},
		"gone on GitHub":                {prepare: func(h *harness) { clear(h.github.hooks) }},
		"GitHub cannot be reached":      {prepare: func(h *harness) { h.github.err = noNetwork() }, isKept: true},
		"its project is gone":           {prepare: func(h *harness) { h.projects = nil }},
		"its id on GitHub was not saved": {prepare: func(h *harness) {
			_, _ = h.database.Exec(`UPDATE github_hooks SET gh_hook_id = NULL`)
		}},
	} {
		h := newHarness(t)
		h.install(t)
		tc.prepare(h)
		_, err := h.service.Remove(context.Background(), github.RepoParams{Repo: testRepo})
		_, storeErr := h.store.ByRepo(context.Background(), testRepo)
		if (err != nil) != tc.isKept || (storeErr == nil) != tc.isKept || (len(h.github.hooks) > 0) != tc.isKept {
			t.Errorf("%s: err %v, stored %v, on GitHub %d; want kept = %v", name, err, storeErr == nil,
				len(h.github.hooks), tc.isKept)
		}
	}
}

func TestSetSenders(t *testing.T) {
	h := newHarness(t)
	got, err := h.service.SetSenders(context.Background(), github.Senders{Logins: []string{" @ann ", "ANN", "ci[bot]"}})
	if want := []string{"ann", "ci[bot]"}; err != nil || !reflect.DeepEqual(got.Logins, want) {
		t.Fatalf("set = %v, %v; want %v", got.Logins, err, want)
	}
	for _, logins := range [][]string{nil, {""}, {"a b"}} {
		if _, err := h.service.SetSenders(context.Background(), github.Senders{Logins: logins}); err == nil {
			t.Errorf("logins %q were accepted", logins)
		}
	}
	h.install(t) // keeps the stored list
	if kept, err := h.service.GetSenders(context.Background()); err != nil || len(kept.Logins) != 2 {
		t.Fatalf("senders = %v, %v; want the stored ones", kept, err)
	}
}

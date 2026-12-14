package store

import (
	"testing"
	"time"

	"yishan/apps/cli/internal/sandbox"
)

func domain(name, session, project string, blocked bool, at time.Time) sandbox.Domain {
	return sandbox.Domain{OwnerKind: sandbox.OwnerChat, SessionID: session, ProjectID: project, WorkspaceID: "w",
		Domain: name, Blocked: blocked, Count: 2, LastAt: at.UTC().Truncate(time.Millisecond)}
}

func TestDomains(t *testing.T) {
	store, now := NewDomains(newTestStore(t).database), time.Now()
	list := func(params sandbox.ListDomainsParams) []sandbox.Domain {
		t.Helper()
		domains, err := store.List(t.Context(), params)
		if err != nil {
			t.Fatal(err)
		}
		return domains
	}
	add := func(domains ...sandbox.Domain) {
		t.Helper()
		if err := store.Add(t.Context(), domains); err != nil {
			t.Fatal(err)
		}
	}
	add(domain("a", "s", "p", true, now.Add(-time.Hour)), domain("old", "s", "p", true, now.Add(-maxAge-time.Hour)))
	add(domain("a", "s", "p", false, now.Add(-time.Minute)), domain("b", "other", "q", true, now.Add(-2*time.Minute)))
	if err := store.Dismiss(t.Context(), "s", "a"); err != nil {
		t.Fatal(err)
	}
	add(domain("a", "s", "p", true, now)) // refused again after the user answered
	want := domain("a", "s", "p", true, now)
	want.Count, want.Dismissed = 4, true
	if all := list(sandbox.ListDomainsParams{}); len(all) != 3 || all[0] != want || all[1].Dismissed {
		t.Errorf("got %+v, want %+v first and the old one gone", all, want)
	}
	if got := list(sandbox.ListDomainsParams{SessionID: "other"}); len(got) != 1 || got[0].Domain != "b" {
		t.Errorf("of a session: %+v", got)
	}
	if err := store.Clear(t.Context(), "p"); err != nil {
		t.Fatal(err)
	}
	if got := list(sandbox.ListDomainsParams{ProjectID: "p"}); len(got) != 0 {
		t.Errorf("after the project was cleared: %+v", got)
	}
	if got := list(sandbox.ListDomainsParams{}); len(got) != 1 {
		t.Errorf("another project was cleared: %+v", got)
	}
}

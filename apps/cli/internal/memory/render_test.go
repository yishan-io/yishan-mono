package memory

import (
	"context"
	"fmt"
	"strings"
	"testing"
	"unicode/utf8"

	"yishan/apps/cli/internal/memory/entry"
)

func render(t *testing.T, f *serviceFixture, req RenderRequest) string {
	t.Helper()
	text, err := f.svc.Render(context.Background(), req)
	if err != nil {
		t.Fatal(err)
	}
	return text
}

func TestRender_ShowsPreferencesInFullAndListsTheRest(t *testing.T) {
	f := newServiceFixture(t)
	ctx := context.Background()
	prefs := saveRequest(userTarget, "Reply in Chinese")
	prefs.Body = "Answer the user in Chinese. Why: their first language."
	_, _ = f.svc.Save(ctx, prefs)
	_, _ = f.svc.Save(ctx, saveRequest(projectTarget, "Review rule"))
	pinned := saveRequest(projectTarget, "Squash merge on main")
	pinned.Pinned = true
	_, _ = f.svc.Save(ctx, pinned)
	_, _ = f.svc.Save(ctx, saveRequest(projectTarget, "Bun for scripts"))

	text := render(t, f, RenderRequest{ProjectID: "p1"})
	for _, want := range []string{
		"<memory>", "### Reply in Chinese (user: reply-in-chinese)", "Answer the user in Chinese. Why: their first",
		"### Squash merge on main (project, pinned: squash-merge-on-main)",
		"- Review rule — Review rule body. (project: review-rule)", "- Bun for scripts", "</memory>",
	} {
		if !strings.Contains(text, want) {
			t.Errorf("render lacks %q:\n%s", want, text)
		}
	}
	if strings.Index(text, "Squash merge") > strings.Index(text, "Reply in Chinese") {
		t.Errorf("render puts pinned entries second:\n%s", text)
	}

	remote := render(t, f, RenderRequest{ProjectID: "p1", RemoteHost: true})
	if strings.Contains(remote, "Reply in Chinese") || !strings.Contains(remote, "Review rule") {
		t.Errorf("remote host render:\n%s", remote)
	}
}

func TestRender_CountsWhatDoesNotFit(t *testing.T) {
	f := newServiceFixture(t)
	ctx := context.Background()
	for _, title := range []string{"First rule", "Second rule", "Third rule"} {
		_, _ = f.svc.Save(ctx, saveRequest(projectTarget, title))
	}
	text := render(t, f, RenderRequest{ProjectID: "p1", RemoteHost: true, Budget: 260})
	if !strings.Contains(text, "- First rule") || strings.Contains(text, "Second rule") ||
		!strings.Contains(text, "2 more entries did not fit") {
		t.Fatalf("budgeted render:\n%s", text)
	}
}

func TestRender_PrintsABodyThatRepeatsTheTitleOnce(t *testing.T) {
	f := newServiceFixture(t)
	req := saveRequest(userTarget, "Reply in Chinese")
	req.Body = " Reply in Chinese\n"
	_, _ = f.svc.Save(context.Background(), req)
	text := render(t, f, RenderRequest{})
	if strings.Count(text, "Reply in Chinese") != 1 ||
		!strings.Contains(text, "### Reply in Chinese (user: reply-in-chinese)") {
		t.Fatalf("render:\n%s", text)
	}
}

// testEntries makes count entries whose full text is much longer than their
// catalog line.
func testEntries(scope Scope, count int, pinned bool) []scopedEntry {
	entries := make([]scopedEntry, 0, count)
	for i := range count {
		entries = append(entries, scopedEntry{scope: scope, entry: entry.Entry{
			Slug: fmt.Sprintf("%s-%d", scope, i), Title: fmt.Sprintf("Rule %d", i), Pinned: pinned,
			Body: "Short gist. " + strings.Repeat("x", 200),
		}})
	}
	return entries
}

// The entries of both sides share the budget: each keeps its part when both
// need it and takes what the other leaves free.
func TestSelectionRender_SharesTheBudget(t *testing.T) {
	const budget = 4000
	const all = -1
	tests := []struct {
		name                  string
		pinned, user, project int
		// Entries shown in full and as lines; all means every one.
		userFull, userLines, projectLines int
		minProject                        int
		omits                             bool
	}{
		{name: "few on both sides", user: 3, project: 3, userFull: 3, projectLines: 3},
		{name: "many personal, many project", user: 30, project: 200, userFull: all, userLines: all,
			minProject: 40, omits: true},
		{name: "many personal, no project", user: 30, userFull: all, userLines: all},
		{name: "many personal, few project", user: 30, project: 3, userFull: all, userLines: all, projectLines: 3},
		{name: "no personal, many project", project: 200, minProject: 80, omits: true},
		{name: "few personal, many project", user: 1, project: 200, userFull: 1, minProject: 75, omits: true},
		{name: "pinned come first", pinned: 4, user: 30, project: 200, userFull: all, userLines: all,
			minProject: 25, omits: true},
		{name: "more personal than lines fit", user: 300, project: 200, userLines: all, minProject: 40, omits: true},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			sel := selection{
				pinned: testEntries(ScopeProject, tt.pinned, true), user: testEntries(ScopeUser, tt.user, false),
				project: testEntries(ScopeProject, tt.project, false),
			}
			text := sel.render(budget)
			if size := utf8.RuneCountInString(text); size > budget {
				t.Errorf("the block has %d characters, budget %d", size, budget)
			}
			pinned := strings.Count(text, "(project, pinned: ")
			userFull := strings.Count(text, "\n### ") - pinned
			userLines := strings.Count(text, "(user: ") - userFull
			project := strings.Count(text, "(project: ")
			if pinned != tt.pinned {
				t.Errorf("%d of %d pinned entries in full", pinned, tt.pinned)
			}
			for _, c := range []struct {
				what      string
				got, want int
			}{{"personal in full", userFull, tt.userFull}, {"personal lines", userLines, tt.userLines}} {
				if c.want == all && c.got == 0 || c.want != all && c.got != c.want {
					t.Errorf("%s: %d, want %d", c.what, c.got, c.want)
				}
			}
			if project < max(tt.minProject, tt.projectLines) {
				t.Errorf("%d project lines, want at least %d", project, max(tt.minProject, tt.projectLines))
			}
			omitted := sel.size() - pinned - userFull - userLines - project
			if (omitted > 0) != tt.omits ||
				tt.omits && !strings.Contains(text, fmt.Sprintf("%d more entries did not fit", omitted)) {
				t.Errorf("%d entries missing, omits %v:\n%s", omitted, tt.omits, text[len(text)-120:])
			}
		})
	}
}

// A pinned entry that does not fit in full is listed.
func TestSelectionRender_ListsPinnedEntriesOverTheBudget(t *testing.T) {
	text := selection{pinned: testEntries(ScopeProject, 10, true)}.render(1500)
	full := strings.Count(text, "\n### ")
	if full == 0 || full == 10 || strings.Count(text, "\n- ") != 10-full {
		t.Fatalf("render:\n%s", text)
	}
}

func TestRender_EmptyWithoutMemory(t *testing.T) {
	f := newServiceFixture(t)
	if text := render(t, f, RenderRequest{ProjectID: "p1"}); text != "" {
		t.Fatalf("render = %q, want empty", text)
	}
}

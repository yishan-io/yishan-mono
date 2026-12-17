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
			text, use := sel.render(budget)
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
			if use.Pinned.Full != pinned || use.User.Full != userFull || use.User.Listed != userLines ||
				use.Project.Listed != project {
				t.Errorf("use = %+v", use)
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
	text, use := selection{pinned: testEntries(ScopeProject, 10, true)}.render(1500)
	full := strings.Count(text, "\n### ")
	if full == 0 || full == 10 || strings.Count(text, "\n- ") != 10-full {
		t.Fatalf("render:\n%s", text)
	}
	if use.Pinned.Full != full || use.Pinned.Listed != 10-full {
		t.Fatalf("use = %+v", use.Pinned)
	}
}

func TestRender_EmptyWithoutMemory(t *testing.T) {
	f := newServiceFixture(t)
	if text := render(t, f, RenderRequest{ProjectID: "p1"}); text != "" {
		t.Fatalf("render = %q, want empty", text)
	}
}

// usageLog keeps what the service records.
type usageLog struct {
	renders []RenderUse
	tools   []ToolUse
}

func (u *usageLog) RecordRender(_ context.Context, use RenderUse) error {
	u.renders = append(u.renders, use)
	return nil
}

func (u *usageLog) RecordToolUse(_ context.Context, use ToolUse) error {
	u.tools = append(u.tools, use)
	return nil
}

func TestRender_RecordsWhatTheSessionStartedWith(t *testing.T) {
	f := newServiceFixture(t)
	log := &usageLog{}
	f.svc.usage = log
	ctx := context.Background()
	_, _ = f.svc.Save(ctx, saveRequest(userTarget, "Reply in Chinese"))
	for _, title := range []string{"First rule", "Second rule", "Third rule"} {
		_, _ = f.svc.Save(ctx, saveRequest(projectTarget, title))
	}
	caller := Caller{Agent: AgentClaude, SessionID: "s1"}

	text := render(t, f, RenderRequest{ProjectID: "p1", Budget: 400, Caller: caller})
	_ = render(t, f, RenderRequest{ProjectID: "p1"}) // no session: not recorded
	if len(log.renders) != 1 {
		t.Fatalf("renders = %+v", log.renders)
	}
	use := log.renders[0]
	if use.Caller != caller || use.ProjectID != "p1" || use.Budget != 400 || !use.At.Equal(f.today) {
		t.Fatalf("use = %+v", use)
	}
	content := strings.TrimSuffix(strings.TrimPrefix(text, "<memory>\n"), "\n</memory>\n")
	if use.Chars != utf8.RuneCountInString(content) || use.Tokens != EstimateTokens(content) {
		t.Fatalf("chars %d tokens %d for %d chars", use.Chars, use.Tokens, utf8.RuneCountInString(content))
	}
	if use.User.Full != 1 || use.User.Tokens == 0 || use.Project.Listed+use.Project.Omitted != 3 ||
		use.Project.Omitted == 0 || use.Pinned != (SectionUse{}) {
		t.Fatalf("sections = %+v", use)
	}
}

func TestRender_RecordsAnEmptyStart(t *testing.T) {
	f := newServiceFixture(t)
	log := &usageLog{}
	f.svc.usage = log
	req := RenderRequest{ProjectID: "p1", Caller: Caller{Agent: AgentYishan, SessionID: "s"}}
	if text := render(t, f, req); text != "" {
		t.Fatalf("text = %q", text)
	}
	if len(log.renders) != 1 || log.renders[0].Tokens != 0 {
		t.Fatalf("renders = %+v", log.renders)
	}
}

func TestEstimateTokens(t *testing.T) {
	for text, want := range map[string]int{"": 0, "abcd": 1, "abcde": 2, "中文": 2, "ab中": 2} {
		if got := EstimateTokens(text); got != want {
			t.Errorf("EstimateTokens(%q) = %d, want %d", text, got, want)
		}
	}
}

func TestRecordToolUse_NeedsAnAgent(t *testing.T) {
	f := newServiceFixture(t)
	log := &usageLog{}
	f.svc.usage = log
	ctx := context.Background()
	_ = f.svc.RecordToolUse(ctx, ToolUse{Tool: ToolSearch})
	_ = f.svc.RecordToolUse(ctx, ToolUse{Caller: Caller{Agent: AgentClaude}, Tool: ToolRead, ResultCount: 1})
	if len(log.tools) != 1 || log.tools[0].Tool != ToolRead || !log.tools[0].At.Equal(f.today) {
		t.Fatalf("tools = %+v", log.tools)
	}
}

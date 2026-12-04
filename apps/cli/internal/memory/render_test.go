package memory

import (
	"context"
	"strings"
	"testing"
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
	_, _ = f.svc.Save(ctx, saveRequest(orgTarget, "Review rule"))
	_, _ = f.svc.Save(ctx, saveRequest(Target{Scope: ScopeOrg, OrgID: "o2"}, "Other org rule"))
	pinned := saveRequest(projectTarget, "Squash merge on main")
	pinned.Pinned = true
	_, _ = f.svc.Save(ctx, pinned)
	_, _ = f.svc.Save(ctx, saveRequest(projectTarget, "Bun for scripts"))

	text := render(t, f, RenderRequest{ProjectID: "p1"})
	for _, want := range []string{
		"<memory>", "### Reply in Chinese (user: reply-in-chinese)", "Answer the user in Chinese. Why: their first",
		"### Squash merge on main (project, pinned: squash-merge-on-main)",
		"- Review rule — Review rule body. (org: review-rule)", "- Bun for scripts", "</memory>",
	} {
		if !strings.Contains(text, want) {
			t.Errorf("render lacks %q:\n%s", want, text)
		}
	}
	if strings.Contains(text, "Other org rule") || strings.Index(text, "Squash merge") > strings.Index(text,
		"Reply in Chinese") {
		t.Errorf("render shows another org or puts pinned entries second:\n%s", text)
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
	text := render(t, f, RenderRequest{ProjectID: "p1", RemoteHost: true, Budget: 60})
	if !strings.Contains(text, "- First rule") || strings.Contains(text, "Second rule") ||
		!strings.Contains(text, "2 more entries did not fit") {
		t.Fatalf("budgeted render:\n%s", text)
	}
}

func TestRender_EmptyWithoutMemory(t *testing.T) {
	f := newServiceFixture(t)
	if text := render(t, f, RenderRequest{ProjectID: "p1"}); text != "" {
		t.Fatalf("render = %q, want empty", text)
	}
}

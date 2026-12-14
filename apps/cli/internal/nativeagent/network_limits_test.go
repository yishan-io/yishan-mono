package nativeagent

import (
	"context"
	"io"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"sync"
	"testing"

	"yishan/apps/cli/internal/git"
	"yishan/apps/cli/internal/nativeagent/delegation"
	"yishan/apps/cli/internal/nativeagent/role"
	"yishan/apps/cli/internal/nativeagent/session"
	"yishan/apps/cli/internal/sandbox"
)

func (l *limitSettings) set(value string) {
	l.mu.Lock()
	defer l.mu.Unlock()
	l.value = value
}

// listedDomains keeps the domains the sessions asked for.
type listedDomains struct {
	mu      sync.Mutex
	domains []sandbox.Domain
}

func (l *listedDomains) Add(_ context.Context, domains []sandbox.Domain) error {
	l.mu.Lock()
	defer l.mu.Unlock()
	l.domains = append(l.domains, domains...)
	return nil
}

func (l *listedDomains) List(context.Context, sandbox.ListDomainsParams) ([]sandbox.Domain, error) {
	l.mu.Lock()
	defer l.mu.Unlock()
	return append([]sandbox.Domain{}, l.domains...), nil
}

func (l *listedDomains) Clear(context.Context, string) error           { return nil }
func (l *listedDomains) Dismiss(context.Context, string, string) error { return nil }

// newNetworkLimited is an agent with an internet of its own: a user's proxy
// that answers for every domain.
func newNetworkLimited(t *testing.T, stored string) limited {
	t.Helper()
	internet := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		_, _ = io.WriteString(w, "page of "+r.URL.Host)
	}))
	t.Cleanup(internet.Close)
	t.Setenv("HTTP_PROXY", internet.URL)
	t.Setenv("http_proxy", internet.URL)
	t.Setenv("NO_PROXY", "")
	t.Setenv("no_proxy", "")
	l := limited{fixture: newFixture(t), settings: &limitSettings{}}
	l.settings.set(stored)
	l.shells = filepath.Join(l.root, "shells")
	service := sandbox.NewService(sandbox.Deps{
		Preferences: l.settings, DomainStore: &listedDomains{}, HooksDir: git.NewClient().HooksDir,
		Folders: []string{}, ShellDir: l.shells,
	})
	if status, _ := service.Status(t.Context()); !status.Supported {
		t.Skip("needs macOS")
	}
	t.Cleanup(service.Close)
	l.agent.opts.Sandbox = service
	return l
}

func TestNetworkLimits_ARefusedDomainCanBeAllowedMeanwhile(t *testing.T) {
	l := newNetworkLimited(t, `{"network":{"mode":"enforce"}}`)
	fetch := callTool("web_fetch", map[string]any{"url": "http://other.test/x"})
	s := l.start(t, "s1", bash("curl -s http://docs.test"), bash("echo nothing new"),
		bash("curl -s -m 2 --noproxy '*' http://192.0.2.1 || echo Operation not permitted"), fetch, reply("ok"),
		bash("curl -s http://docs.test"), reply("ok"), bash("echo \"[$HTTPS_PROXY]\""), reply("ok"))
	promptAndWait(t, s, "go")
	got := results(t, s)
	if !strings.Contains(got[0], "just asked for: docs.test.") || strings.Contains(got[0], "page of") {
		t.Errorf("a refused domain: %q", got[0])
	}
	if strings.Contains(got[1], "Yishan") {
		t.Errorf("the next command: %q, want no hint again", got[1])
	}
	if !strings.Contains(got[2], "only through the proxy") || strings.Contains(got[2], "write limits") {
		t.Errorf("a connection past the proxy: %q", got[2])
	}
	if !strings.Contains(got[3], "Yishan blocked other.test") {
		t.Errorf("web_fetch: %q", got[3])
	}
	l.settings.set(`{"network":{"mode":"enforce","domains":["docs.test"]}}`)
	promptAndWait(t, s, "again")
	if got := results(t, s)[4]; got != "page of docs.test" {
		t.Errorf("after the user allowed it: %q", got)
	}
	l.settings.set(`{}`)
	promptAndWait(t, s, "off")
	if got := results(t, s)[5]; strings.Contains(got, "127.0.0.1") {
		t.Errorf("without limits the command still has the proxy: %q", got)
	}
	listing, err := l.agent.opts.Sandbox.ListDomains(t.Context(), sandbox.ListDomainsParams{})
	mustNoErr(t, err)
	var blocked []string
	for _, domain := range listing.Domains {
		if domain.SessionID != "s1" || domain.OwnerKind != sandbox.OwnerChat {
			t.Errorf("listed %+v", domain)
		}
		if domain.Blocked {
			blocked = append(blocked, domain.Domain)
		}
	}
	if len(blocked) != 2 || len(listing.Domains) != 3 {
		t.Errorf("listed %+v, want two refused domains and one reached", listing.Domains)
	}
}

func TestNetworkLimits_RecordBlocksNothing(t *testing.T) {
	l := newNetworkLimited(t, `{"network":{"mode":"record"}}`)
	s := l.start(t, "s1", bash("curl -s http://docs.test; touch '"+l.root+"/outside'"), reply("ok"))
	promptAndWait(t, s, "go")
	if got := results(t, s)[0]; !strings.HasPrefix(got, "page of docs.test") || strings.Contains(got, "Yishan") {
		t.Errorf("result = %q", got)
	}
	listing, err := l.agent.opts.Sandbox.ListDomains(t.Context(), sandbox.ListDomainsParams{})
	if mustNoErr(t, err); len(listing.Domains) != 1 || listing.Domains[0].Blocked || !exists(l.root+"/outside") {
		t.Errorf("listed %+v", listing.Domains)
	}
}

func TestNetworkLimits_WhenTheProxyCannotStart(t *testing.T) {
	for mode, wantRun := range map[string]bool{"record": true, "enforce": false} {
		t.Run(mode, func(t *testing.T) {
			l := newNetworkLimited(t, `{"network":{"mode":"`+mode+`"}}`)
			l.agent.opts.Sandbox.Close()
			s := l.start(t, "s1", bash("touch ran"), reply("ok"))
			promptAndWait(t, s, "go")
			want := map[bool]string{true: "not recorded", false: "the command did not run"}[wantRun]
			if got := results(t, s)[0]; exists(filepath.Join(l.root, "ws", "s1", "ran")) != wantRun ||
				!strings.Contains(got, want) {
				t.Errorf("result = %q, want the command run = %v and %q", got, wantRun, want)
			}
		})
	}
}

func TestNetworkLimits_ASubagentsDomainsShowInItsParentsChat(t *testing.T) {
	l := newNetworkLimited(t, `{"network":{"mode":"enforce"}}`)
	worker := role.Role{Name: "worker", Prompt: "Work.", Tools: []string{"bash"}, Access: role.AccessWrite}
	runner := delegation.NewRunner(delegation.Deps{
		Sessions: delegation.AgentOpener{Agent: l.agent}, Roles: oneRole{worker},
	})
	t.Cleanup(runner.Shutdown)
	model := l.fauxModel(t, callTool("Agent", map[string]any{"agent": "worker", "prompt": "fetch"}),
		bash("curl -s http://docs.test"), reply("child ok"), reply("ok"))
	parent, err := l.agent.Open(t.Context(), session.OpenOptions{
		SessionID: "parent", CWD: l.workspace(t, "parent"), Model: model, SelfExtensions: runner.Extensions,
	})
	mustNoErr(t, err)
	promptAndWait(t, parent, "go")
	listing, err := l.agent.opts.Sandbox.ListDomains(t.Context(), sandbox.ListDomainsParams{})
	if mustNoErr(t, err); len(listing.Domains) != 1 || listing.Domains[0].SessionID != "parent" {
		t.Errorf("listed %+v, want the domain in the parent's chat", listing.Domains)
	}
}

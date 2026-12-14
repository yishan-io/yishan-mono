package sandbox

import (
	"context"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"os/exec"
	"path/filepath"
	"slices"
	"strings"
	"sync"
	"testing"

	"yishan/apps/cli/internal/git"
)

// domainMemory keeps the domains handed to Add.
type domainMemory struct {
	mu      sync.Mutex
	domains []Domain
}

func (m *domainMemory) Add(_ context.Context, domains []Domain) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	m.domains = append(m.domains, domains...)
	return nil
}

func (m *domainMemory) List(context.Context, ListDomainsParams) ([]Domain, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	return slices.Clone(m.domains), nil
}

func (m *domainMemory) Clear(context.Context, string) error           { return nil }
func (m *domainMemory) Dismiss(context.Context, string, string) error { return nil }

// listed are the recorded domains, a refused one with a "!".
func listed(t *testing.T, service *Service) []string {
	t.Helper()
	result, err := service.ListDomains(t.Context(), ListDomainsParams{})
	if err != nil {
		t.Fatal(err)
	}
	var names []string
	for _, domain := range result.Domains {
		name := domain.Domain
		if domain.Blocked {
			name = "!" + name
		}
		names = append(names, name)
	}
	slices.Sort(names)
	return names
}

// newNetworkService has an internet of its own: a user's proxy that answers
// for every domain.
func newNetworkService(t *testing.T, stored string) *Service {
	t.Helper()
	internet := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		_, _ = io.WriteString(w, "page of "+r.URL.Host+"\n")
	}))
	t.Cleanup(internet.Close)
	for _, key := range []string{"HTTPS_PROXY", "https_proxy", "HTTP_PROXY", "http_proxy"} {
		t.Setenv(key, internet.URL)
	}
	t.Setenv("NO_PROXY", "")
	t.Setenv("no_proxy", "")
	service := NewService(Deps{
		Preferences: preferenceStub{value: stored}, DomainStore: &domainMemory{}, HooksDir: git.NewClient().HooksDir,
		Folders: []string{}, ShellDir: filepath.Join(t.TempDir(), "shells"), SSHCommand: git.NewClient().SSHCommand,
		ConnectCommand: []string{"/opt/100% it's/yishan", "connect"},
	})
	t.Cleanup(service.Close)
	return service
}

// Writes and the network have their own modes, and each works with every one
// of the other.
func TestPrepare_WritesAndNetworkAreIndependent(t *testing.T) {
	needsSandbox(t)
	if _, err := exec.LookPath("/usr/bin/curl"); err != nil {
		t.Skip("needs curl")
	}
	modes := []Mode{ModeOff, ModeRecord, ModeEnforce}
	// 192.0.2.1 is reserved and never answers: curl gives up on it with 28,
	// and with 7 at once when the connection is refused.
	const script = `echo a > ../main/outside 2>/dev/null && echo wrote
curl -s http://good.test; curl -s http://bad.test; curl -s http://own.test
curl -s -m 1 --noproxy '*' http://192.0.2.1; [ $? = 7 ] && echo no direct connection`
	for _, write := range modes {
		for _, network := range modes {
			t.Run(string(write)+" "+string(network), func(t *testing.T) {
				c := newCheckout(t)
				service := newNetworkService(t, `{"write":{"mode":"`+string(write)+`"},
					"network":{"mode":"`+string(network)+`","domains":["good.test"]}}`)
				out, _ := shell(t, service, c.worktree, script)
				for text, want := range map[string]bool{
					"wrote": write != ModeEnforce, "page of good.test": true, "page of own.test": true,
					"page of bad.test": network != ModeEnforce, "no direct connection": network == ModeEnforce,
				} {
					if strings.Contains(out, text) != want {
						t.Errorf("want %q in the output: %v; output:\n%s", text, want, out)
					}
				}
				want := map[Mode][]string{
					ModeRecord:  {"bad.test", "good.test"},
					ModeEnforce: {"!bad.test", "good.test"},
				}
				if got := listed(t, service); !slices.Equal(got, want[network]) {
					t.Errorf("listed %v, want %v", got, want[network])
				}
			})
		}
	}
}

func TestPrepare_RecordingDomainsNeedsNoSandbox(t *testing.T) {
	service := newNetworkService(t, `{"network":{"mode":"record"}}`)
	launch := testLaunch(true)
	launch.WorkspacePath = t.TempDir()
	command, err := service.Prepare(t.Context(), launch)
	if err != nil || command.Binary != "/bin/agent" || !slices.Equal(command.Args, launch.Args) ||
		command.Env == nil || command.Notice != "" {
		t.Fatalf("got %+v, %v, want the plain command with the proxy", command, err)
	}
	command.Release()
}

func TestPrepare_WhenTheProxyCannotStart(t *testing.T) {
	for _, mode := range []Mode{ModeRecord, ModeEnforce} {
		service := newNetworkService(t, `{"network":{"mode":"`+string(mode)+`"}}`)
		service.proxy.Close()
		command, err := service.Prepare(t.Context(), testLaunch(false))
		if mode == ModeEnforce && (err == nil || command.Binary != "") {
			t.Errorf("enforce: got %+v, %v, want nothing to start", command, err)
		}
		if mode == ModeRecord && (err != nil || command.Binary != "/bin/agent" || command.Notice == "") {
			t.Errorf("record: got %+v, %v, want the plain command and a notice", command, err)
		}
	}
}

// Recording the writes may fail; the network stays limited.
func TestPrepare_NetworkLimitsDoNotDependOnTheRecordOfWrites(t *testing.T) {
	needsSandbox(t)
	c := newCheckout(t)
	service := newNetworkService(t, `{"write":{"mode":"record"},"network":{"mode":"enforce"}}`)
	service.deps.HooksDir = func(context.Context, string) (string, error) { return "", os.ErrInvalid }
	launch := testLaunch(false)
	launch.WorkspacePath = c.worktree
	command, err := service.Prepare(t.Context(), launch)
	if err != nil || command.Binary != sandboxExec || command.Notice == "" ||
		command.Args[len(command.Args)-1] != "--blocks={false true}" {
		t.Fatalf("got %+v, %v, want the network limited and a notice", command, err)
	}
	command.Release()
}

func TestCheckDomain_ReadsTheSettingsEachTime(t *testing.T) {
	service := newNetworkService(t, `{"network":{"mode":"enforce"}}`)
	session := service.OpenSession(Owner{Kind: OwnerChat, SessionID: "s", ProjectID: "p"}, t.TempDir())
	for _, step := range []struct {
		stored, host string
		want         bool
	}{
		{`{"network":{"mode":"enforce"}}`, "a.test", false},
		{`{"network":{"mode":"enforce"}}`, "localhost", true},
		{`{"network":{"mode":"enforce"}}`, "not a domain", false},
		{`{"network":{"mode":"enforce"},"projects":{"p":{"network":{"domains":["a.test"]}}}}`, "A.test.", true},
		{`{"network":{"mode":"record"}}`, "b.test", true},
		{`{"network":{"mode":"off"}}`, "c.test", true},
	} {
		service.deps.Preferences = preferenceStub{value: step.stored}
		if allowed, err := session.CheckDomain(t.Context(), step.host); err != nil || allowed != step.want {
			t.Errorf("%s with %s: %v, %v, want %v", step.host, step.stored, allowed, err, step.want)
		}
	}
	if got := listed(t, service); !slices.Equal(got, []string{"!a.test", "a.test", "b.test"}) {
		t.Errorf("listed %v", got)
	}
	service.deps.Preferences = preferenceStub{err: os.ErrInvalid}
	if allowed, err := session.CheckDomain(t.Context(), "a.test"); err == nil || allowed {
		t.Error("a domain is allowed with settings that cannot be read")
	}
}

func TestDomains_TellAboutRefusedOnes(t *testing.T) {
	service := newNetworkService(t, `{"network":{"mode":"enforce"}}`)
	events := make(chan DomainsBlocked, 2)
	service.domains.onBlocked = func(event DomainsBlocked) { events <- event }
	for range 3 {
		_, _ = service.checkDomain(t.Context(), Owner{SessionID: "s"}, nil, "a.test")
	}
	if event := <-events; event.SessionID != "s" {
		t.Errorf("got %+v", event)
	}
	if domains, _ := service.deps.DomainStore.List(t.Context(), ListDomainsParams{}); len(domains) != 1 ||
		domains[0].Count != 3 || len(events) != 0 {
		t.Errorf("saved %+v and %d more events, want one domain asked 3 times", domains, len(events))
	}
}

package host

import (
	"context"
	"fmt"
	"path/filepath"
	"sync"
	"time"

	"github.com/MichaelKinsy/PiG/ai"
	"github.com/MichaelKinsy/PiG/coding"
	"github.com/MichaelKinsy/PiG/coding/extension"

	"yishan/apps/cli/internal/nativeagent/history"
	"yishan/apps/cli/internal/nativeagent/resource"
)

// DefaultStopGrace is how long Stop waits for a run to settle after
// cancelling it before closing the session forcibly.
const DefaultStopGrace = 3 * time.Second

// Options configures a Host. Every path is explicit: the host never falls
// back to PiG's own directories (~/.pig, $PIG_HOME) or to an auth.json file.
type Options struct {
	// AgentDir holds the agent's settings and model catalog files.
	AgentDir string
	// SessionsRoot is the root of the session transcripts; each cwd gets its
	// own subdirectory (see SessionDirFor).
	SessionsRoot string
	// Credentials is the provider credential store. Nil selects an empty
	// in-memory store.
	Credentials ai.CredentialStore
	// AllowModelNetwork lets RefreshModels fetch catalogs over the network.
	AllowModelNetwork bool
	// Extensions are native extensions bound to every session.
	Extensions []extension.InlineExtension
	// StopGrace overrides DefaultStopGrace.
	StopGrace time.Duration
	// DeviceID identifies this installation to sign-ins that ask for one
	// (OpenAI's agent host id). Empty sends none.
	DeviceID string
	// UserHome is where the user's ~/.agents/skills lives; empty uses the
	// process's home directory.
	UserHome string
}

// Host owns the process-wide agent state: one model runtime shared by every
// session, and the set of open sessions it closes on shutdown.
type Host struct {
	opts      Options
	models    *coding.ModelRuntime
	resources resource.Finder
	history   history.Store

	mu       sync.Mutex
	closed   bool
	sessions map[string]*Session
}

// New creates the shared model runtime.
func New(ctx context.Context, opts Options) (*Host, error) {
	if opts.AgentDir == "" {
		return nil, &InvalidOptionsError{Field: "AgentDir", Reason: "is required"}
	}
	if opts.SessionsRoot == "" {
		return nil, &InvalidOptionsError{Field: "SessionsRoot", Reason: "is required"}
	}
	if opts.Credentials == nil {
		opts.Credentials = ai.NewInMemoryCredentialStore()
	}
	if opts.StopGrace <= 0 {
		opts.StopGrace = DefaultStopGrace
	}
	models, err := createModelRuntime(ctx, opts)
	if err != nil {
		return nil, err
	}
	resources := resource.Finder{AgentDir: opts.AgentDir, UserHome: opts.UserHome}
	return &Host{opts: opts, models: models, resources: resources, history: history.Store{Root: opts.SessionsRoot}, sessions: map[string]*Session{}}, nil
}

// createModelRuntime restores the cached model catalogs without touching the
// network, so creating a host never waits on a provider; RefreshModels fetches
// fresh catalogs later when the host allows network access.
func createModelRuntime(ctx context.Context, opts Options) (*coding.ModelRuntime, error) {
	restoreCache := true
	modelsPath := new(filepath.Join(opts.AgentDir, "models.json"))
	models, err := coding.CreateModelRuntime(ctx, coding.CreateModelRuntimeOptions{
		Credentials:     opts.Credentials,
		ModelsPath:      &modelsPath,
		ModelsStorePath: filepath.Join(opts.AgentDir, "models-store.json"),
		RefreshOnCreate: &restoreCache,
	})
	if err != nil {
		return nil, fmt.Errorf("create model runtime: %w", err)
	}
	return models, nil
}

func buildModel(ref ModelRef, services *coding.AgentSessionServices) (*ai.Model, error) {
	model, err := coding.BuildModel(ref.Provider+"/"+ref.ID, services)
	if err != nil {
		return nil, fmt.Errorf("build model %s/%s: %w", ref.Provider, ref.ID, err)
	}
	return model, nil
}

// Close stops every open session, then releases the model runtime.
func (h *Host) Close() {
	h.mu.Lock()
	if h.closed {
		h.mu.Unlock()
		return
	}
	h.closed = true
	open := make([]*Session, 0, len(h.sessions))
	for _, session := range h.sessions {
		if session != nil { // nil is a reservation whose Open is still building
			open = append(open, session)
		}
	}
	h.mu.Unlock()

	var wg sync.WaitGroup
	for _, session := range open {
		wg.Go(func() { session.Stop() })
	}
	wg.Wait()
	h.models.Close()
}

// SessionDirFor returns the directory holding cwd's session transcripts.
func (h *Host) SessionDirFor(cwd string) string { return h.history.DirFor(cwd) }

// ListSessions lists cwd's stored sessions, most recent first.
func (h *Host) ListSessions(cwd string) ([]history.SessionSummary, error) { return h.history.List(cwd) }

// reserve claims id before the session is built, so concurrent opens of the
// same id fail fast instead of both building services.
func (h *Host) reserve(id string) error {
	h.mu.Lock()
	defer h.mu.Unlock()
	if h.closed {
		return ErrHostClosed
	}
	if _, exists := h.sessions[id]; exists {
		return ErrSessionExists
	}
	h.sessions[id] = nil
	return nil
}

// commit installs a built session in its reservation. It fails when the host
// closed meanwhile; the caller then stops the session itself.
func (h *Host) commit(session *Session) error {
	h.mu.Lock()
	defer h.mu.Unlock()
	if h.closed {
		delete(h.sessions, session.id)
		return ErrHostClosed
	}
	h.sessions[session.id] = session
	return nil
}

// release drops id's reservation or registration; a newer session that took
// over the id is left alone.
func (h *Host) release(id string, session *Session) {
	h.mu.Lock()
	defer h.mu.Unlock()
	if current, exists := h.sessions[id]; exists && current == session {
		delete(h.sessions, id)
	}
}

func (h *Host) isClosed() bool {
	h.mu.Lock()
	defer h.mu.Unlock()
	return h.closed
}

// Skills lists the skills a session in cwd loads.
func (h *Host) Skills(ctx context.Context, cwd string) ([]resource.SkillInfo, error) {
	return h.resources.ListSkills(ctx, cwd)
}

package points

import (
	"context"
	"encoding/json"
	"strings"
	"sync"
	"testing"
	"time"

	"yishan/apps/cli/internal/preferences"
)

type memoryStore struct {
	mu     sync.Mutex
	points []Point
	chats  map[string]Chat
}

func newMemoryStore() *memoryStore { return &memoryStore{chats: map[string]Chat{}} }

func (m *memoryStore) List(_ context.Context, sessionID string) ([]Point, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	var out []Point
	for _, p := range m.points {
		if p.SessionID == sessionID {
			out = append(out, p)
		}
	}
	return out, nil
}

func (m *memoryStore) Get(_ context.Context, id string) (Point, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	for _, p := range m.points {
		if p.ID == id {
			return p, nil
		}
	}
	return Point{}, ErrNotFound
}

func (m *memoryStore) SetDismissed(_ context.Context, id string, at int64) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	for i := range m.points {
		if m.points[i].ID == id {
			m.points[i].DismissedAt = at
			return nil
		}
	}
	return ErrNotFound
}

func (m *memoryStore) Apply(_ context.Context, chat Chat, change Change) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	for _, saved := range change.Saved {
		saved.SessionID = chat.SessionID
		replaced := false
		for i := range m.points {
			if m.points[i].ID == saved.ID {
				m.points[i], replaced = saved, true
			}
		}
		if !replaced {
			m.points = append(m.points, saved)
		}
	}
	m.chats[chat.SessionID] = chat
	return nil
}

func (m *memoryStore) Chat(_ context.Context, sessionID string) (Chat, bool, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	chat, ok := m.chats[sessionID]
	return chat, ok, nil
}

func (m *memoryStore) SaveChat(_ context.Context, chat Chat) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	m.chats[chat.SessionID] = chat
	return nil
}

func (m *memoryStore) DeleteWorkspace(context.Context, string) error { return nil }

type fakeTranscripts struct{ turns []Turn }

func (f *fakeTranscripts) Turns(context.Context, Chat) ([]Turn, error) { return f.turns, nil }
func (f *fakeTranscripts) ClaudePath(context.Context, string, string) (string, error) {
	return "/t.jsonl", nil
}

// scriptedModel answers each request with the next answer and keeps the prompts.
type scriptedModel struct {
	answers []string
	prompts []string
}

func (m *scriptedModel) Complete(_ context.Context, _, _, prompt string) (string, error) {
	m.prompts = append(m.prompts, prompt)
	if len(m.answers) == 0 {
		return `{"operations":[]}`, nil
	}
	answer := m.answers[0]
	m.answers = m.answers[1:]
	return answer, nil
}

type fakeFacts map[string]*Fact

func (f fakeFacts) Lookup(_ context.Context, _, ref string) *Fact { return f[ref] }

type fakePreferences struct{ value json.RawMessage }

func (f *fakePreferences) Get(context.Context, string, string) (preferences.Preference, error) {
	return preferences.Preference{Found: f.value != nil, Value: f.value}, nil
}

func (f *fakePreferences) Set(
	_ context.Context, _, _ string, v json.RawMessage, _ bool,
) (preferences.Preference, error) {
	f.value = v
	return preferences.Preference{Found: true, Value: v}, nil
}

func newTestService(model *scriptedModel, tr *fakeTranscripts) (*Service, *memoryStore) {
	store := newMemoryStore()
	store.chats["s"] = Chat{SessionID: "s", WorkspaceID: "w", Agent: AgentYs}
	service := NewService(Deps{
		Store: store, Transcripts: tr, Completer: model, Preferences: &fakePreferences{},
		Facts: fakeFacts{"YISHA-1": {Kind: FactTask, Label: "YISHA-1", Status: "done", Finished: true}},
		Now:   func() time.Time { return time.UnixMilli(1000) },
	})
	return service, store
}

func chatTurns() []Turn {
	return []Turn{
		{ID: "e1", Role: RoleUser, Text: "Let us plan the release and the docs."},
		{ID: "e2", Role: RoleAssistant, Text: "Shall I open a workspace for YISHA-1?"},
		{ID: "e3", Role: RoleUser, Text: "yes please"},
	}
}

func TestUpdate_readsOnlyNewMessagesWithTheListSoFar(t *testing.T) {
	tr := &fakeTranscripts{turns: chatTurns()}
	model := &scriptedModel{answers: []string{
		`{"operations":[{"op":"create","title":"Release plan","state":"open","message":"m1",` +
			`"quote":"plan the release"},{"op":"create","title":"Workspace for YISHA-1","state":"waiting",` +
			`"ref":"YISHA-1","message":"m2","quote":"open a workspace"}]}`,
		`{"operations":[{"op":"update","id":"p1","state":"settled","message":"m1","quote":"docs are done"}]}`,
	}}
	service, store := newTestService(model, tr)
	ctx := context.Background()
	if err := service.update(ctx, store.chats["s"]); err != nil {
		t.Fatal(err)
	}
	tr.turns = append(tr.turns, Turn{ID: "e4", Role: RoleUser, Text: "The docs are done."})
	if err := service.update(ctx, store.chats["s"]); err != nil {
		t.Fatal(err)
	}
	second := model.prompts[1]
	if strings.Contains(second, "plan the release") || !strings.Contains(second, `"id":"p1"`) {
		t.Fatalf("second request should hold the list and only the new message:\n%s", second)
	}
	result, err := service.List(ctx, ListParams{SessionID: "s"})
	if err != nil {
		t.Fatal(err)
	}
	if len(result.Points) != 2 || result.Points[0].State != StateSettled || result.Points[0].MessageID != "e4" {
		t.Fatalf("points = %+v", result.Points)
	}
	// the model said waiting; the task is done, so the list says settled
	if got := result.Points[1]; got.State != StateSettled || got.Fact == nil || got.Fact.Label != "YISHA-1" {
		t.Fatalf("point naming a done task = %+v, want settled with its fact", got)
	}
	if store.chats["s"].Mark != "e4" || result.ReadAt != 1000 {
		t.Fatalf("chat = %+v, read at %d", store.chats["s"], result.ReadAt)
	}
}

func TestUpdate_aDismissedPointStaysDismissed(t *testing.T) {
	tr := &fakeTranscripts{turns: chatTurns()}
	model := &scriptedModel{answers: []string{
		`{"operations":[{"op":"create","title":"Release plan","message":"m1","quote":"plan the release"}]}`,
		`{"operations":[{"op":"update","id":"p1","state":"waiting","message":"m1","quote":"release is next"}]}`,
	}}
	service, store := newTestService(model, tr)
	ctx := context.Background()
	if err := service.update(ctx, store.chats["s"]); err != nil {
		t.Fatal(err)
	}
	id := store.points[0].ID
	if _, err := service.Dismiss(ctx, RefParams{PointID: id}); err != nil {
		t.Fatal(err)
	}
	tr.turns = append(tr.turns, Turn{ID: "e4", Role: RoleAssistant, Text: "The release is next."})
	if err := service.update(ctx, store.chats["s"]); err != nil {
		t.Fatal(err)
	}
	if got := store.points[0]; got.DismissedAt == 0 || got.State != StateOpen {
		t.Fatalf("point = %+v, want still dismissed and unchanged", got)
	}
	if _, err := service.Restore(ctx, RefParams{PointID: id}); err != nil || store.points[0].DismissedAt != 0 {
		t.Fatalf("restore: %v, point = %+v", err, store.points[0])
	}
}

func TestUpdate_skipsWhenOffOrAboutOneThing(t *testing.T) {
	ctx := context.Background()
	model := &scriptedModel{}
	service, store := newTestService(model, &fakeTranscripts{turns: chatTurns()[:2]})
	if err := service.update(ctx, store.chats["s"]); err != nil || len(model.prompts) != 0 {
		t.Fatalf("a chat with one user message was read: %v", err)
	}
	service.deps.Transcripts = &fakeTranscripts{turns: chatTurns()}
	off := false
	if _, err := service.UpdateConfig(ctx, UpdateConfigParams{Enabled: &off}); err != nil {
		t.Fatal(err)
	}
	if err := service.update(ctx, store.chats["s"]); err != nil || len(model.prompts) != 0 {
		t.Fatalf("a chat was read while points are off: %v", err)
	}
}

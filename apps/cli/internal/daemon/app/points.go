package app

import (
	"context"
	"strconv"

	"yishan/apps/cli/internal/agent/claudestream"
	"yishan/apps/cli/internal/agent/points"
	"yishan/apps/cli/internal/agent/runstate"
	"yishan/apps/cli/internal/agent/transcript"
	"yishan/apps/cli/internal/localtask"
	localtaskstore "yishan/apps/cli/internal/localtask/store"
	"yishan/apps/cli/internal/nativeagent"
	nativeagentsvc "yishan/apps/cli/internal/nativeagent/service"
	workspacesvc "yishan/apps/cli/internal/workspace/service"
	workspacestore "yishan/apps/cli/internal/workspace/store"
)

// newPoints keeps the points of agent chats and updates them with the Yishan
// agent's models once a chat has been quiet. Without the agent the lists are
// kept but not updated.
func newPoints(st stores, in infra, svc *services, agent *nativeagent.Agent, lc *lifecycle) *points.Service {
	deps := points.Deps{
		Store: st.Points, Events: in.Events, Preferences: st.Preferences,
		Transcripts: chatTranscripts{agent: agent, workspaces: svc.Workspaces},
		Facts:       pointFacts{tasks: st.Tasks, pullRequests: st.PullRequests, workspaces: svc.Workspaces},
	}
	if agent != nil { // a nil agent must not become a non-nil interface
		deps.Completer = agent
	}
	if native := svc.NativeAgent; native != nil {
		deps.Busy = native.ChatAnswering
	}
	service := points.NewService(deps)
	lc.OnStart("conversation points", func() error { service.Start(); return nil })
	lc.OnStop(service.Shutdown)
	return service
}

// pointsAfterRun waits for a ys chat to be quiet once its run finished. A
// subagent's or an automation's session has no list.
func (s *services) pointsAfterRun(change nativeagentsvc.RunChange) {
	if s.Points == nil || change.State != runstate.Finished || change.ParentSessionID != "" || change.Scheduled {
		return
	}
	s.Points.Quiet(context.Background(), points.Chat{
		SessionID: change.SessionID, WorkspaceID: change.WorkspaceID, Agent: points.AgentYs,
	})
}

// pointsAfterClaudeTurn waits for a Claude chat to be quiet once a turn ended.
func (s *services) pointsAfterClaudeTurn(launch nativeagentsvc.ClaudeLaunch, session *claudestream.Session) {
	if s.Points == nil {
		return
	}
	path, err := transcript.ClaudeSessionPath(launch.CWD, session.ID())
	if err != nil {
		return
	}
	s.Points.Quiet(context.Background(), points.Chat{
		SessionID: session.ID(), WorkspaceID: launch.WorkspaceID, Agent: points.AgentClaude, TranscriptPath: path,
	})
}

// chatTranscripts reads ys sessions from the agent and Claude chats from
// their files.
type chatTranscripts struct {
	agent      *nativeagent.Agent
	workspaces *workspacesvc.Service
}

func (c chatTranscripts) Turns(_ context.Context, chat points.Chat) ([]points.Turn, error) {
	if chat.Agent == points.AgentClaude {
		return points.ClaudeTurns(chat.TranscriptPath)
	}
	if c.agent == nil {
		return nil, nil
	}
	stored, _, err := c.agent.TranscriptSince(chat.SessionID, "")
	turns := make([]points.Turn, 0, len(stored))
	for _, turn := range stored {
		turns = append(turns, points.Turn{ID: turn.EntryID, Role: turn.Role, Text: turn.Text})
	}
	return turns, err
}

// ClaudePath is where Claude keeps a chat started in the workspace's folder.
func (c chatTranscripts) ClaudePath(_ context.Context, workspaceID, sessionID string) (string, error) {
	ws, err := c.workspaces.GetWorkspace(workspaceID)
	if err != nil {
		return "", err
	}
	return transcript.ClaudeSessionPath(ws.Path, sessionID)
}

// pointFacts reads the tasks and pull requests points name from the local
// database.
type pointFacts struct {
	tasks        *localtaskstore.Tasks
	pullRequests *workspacestore.PullRequests
	workspaces   *workspacesvc.Service
}

func (f pointFacts) Lookup(ctx context.Context, workspaceID, ref string) *points.Fact {
	parsed, ok := points.ParseRef(ref)
	if !ok {
		return nil
	}
	if parsed.Kind == points.FactTask {
		return f.task(ctx, parsed.Task)
	}
	return f.pullRequest(ctx, workspaceID, parsed.Number)
}

func (f pointFacts) task(ctx context.Context, ref string) *points.Fact {
	task, found, err := f.tasks.FindByRef(ctx, ref)
	if err != nil || !found {
		return nil
	}
	label := ref
	if task.TaskKey != nil {
		label = *task.TaskKey
	}
	finished := task.Status == localtask.StatusDone
	return &points.Fact{Kind: points.FactTask, Label: label, Status: string(task.Status), Finished: finished}
}

func (f pointFacts) pullRequest(ctx context.Context, workspaceID string, number int) *points.Fact {
	ws, err := f.workspaces.GetWorkspace(workspaceID)
	if err != nil || ws.ProjectID == "" {
		return nil
	}
	state, found, err := f.pullRequests.StateInProject(ctx, ws.ProjectID, number)
	if err != nil || !found {
		return nil
	}
	return &points.Fact{
		Kind: points.FactPullRequest, Label: "#" + strconv.Itoa(number), Status: state, Finished: state == "merged",
	}
}

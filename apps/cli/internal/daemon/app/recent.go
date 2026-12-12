package app

import (
	"context"

	"github.com/rs/zerolog/log"

	"yishan/apps/cli/internal/agent/kind"
	"yishan/apps/cli/internal/agent/recent"
	"yishan/apps/cli/internal/agent/transcript"
	"yishan/apps/cli/internal/nativeagent"
)

// newRecentSessions merges the past sessions of the Yishan agent, when it is
// on, and of Claude Code.
func newRecentSessions(agent *nativeagent.Agent, terminals processTerminals) *recent.Service {
	sources := []recent.Source{{AgentKind: kind.Claude, List: claudeSessionLister(terminals)}}
	if agent != nil {
		sources = append(sources, recent.Source{AgentKind: kind.Yishan, List: yishanSessionLister(agent)})
	}
	return recent.NewService(sources...)
}

func yishanSessionLister(agent *nativeagent.Agent) func(string) ([]recent.RecentSession, error) {
	return func(cwd string) ([]recent.RecentSession, error) {
		summaries, err := agent.ListSessions(cwd)
		if err != nil {
			return nil, err
		}
		sessions := make([]recent.RecentSession, 0, len(summaries))
		for _, summary := range summaries {
			sessions = append(sessions, recent.RecentSession{
				SessionID: summary.SessionID, Timestamp: summary.Timestamp.UnixMilli(), Name: summary.Name,
				PreviewText: summary.PreviewText, Model: summary.Model, CWD: summary.CWD,
			})
		}
		return sessions, nil
	}
}

// processTerminals finds the terminal sessions processes run in; the terminal
// manager is one.
type processTerminals interface {
	SessionsOfProcesses(ctx context.Context, pids []int) (map[int]string, error)
}

func claudeSessionLister(terminals processTerminals) func(string) ([]recent.RecentSession, error) {
	return func(cwd string) ([]recent.RecentSession, error) {
		summaries, err := transcript.ListClaudeSessions(cwd)
		if err != nil {
			return nil, err
		}
		sessions := make([]recent.RecentSession, 0, len(summaries))
		for _, summary := range summaries {
			sessions = append(sessions, recent.RecentSession{
				SessionID: summary.SessionID, Timestamp: summary.Timestamp, Name: summary.Name,
				PreviewText: summary.PreviewText, CWD: summary.CWD,
			})
		}
		markRunning(sessions, terminals)
		return sessions, nil
	}
}

// markRunning marks the sessions a Claude Code process has open, and the
// terminal it runs in. The list is worth showing without the marks, so a
// failure is only logged; when the processes cannot be listed, a session
// Claude Code says is open counts as running.
func markRunning(sessions []recent.RecentSession, terminals processTerminals) {
	pidBySession, err := transcript.RunningClaudeSessions()
	if err != nil {
		log.Warn().Err(err).Msg("failed to read the running claude sessions")
		return
	}
	var pids []int
	for _, session := range sessions {
		if pid, ok := pidBySession[session.SessionID]; ok {
			pids = append(pids, pid)
		}
	}
	if len(pids) == 0 {
		return
	}
	terminalByPID, err := terminals.SessionsOfProcesses(context.Background(), pids)
	if err != nil {
		log.Warn().Err(err).Msg("failed to list the processes of running claude sessions")
	}
	for index := range sessions {
		pid, ok := pidBySession[sessions[index].SessionID]
		if !ok {
			continue
		}
		terminalID, isAlive := terminalByPID[pid]
		sessions[index].Running = isAlive || err != nil
		sessions[index].TerminalID = terminalID
	}
}

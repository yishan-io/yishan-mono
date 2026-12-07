package app

import (
	"yishan/apps/cli/internal/agent/kind"
	"yishan/apps/cli/internal/agent/recent"
	"yishan/apps/cli/internal/agent/transcript"
	"yishan/apps/cli/internal/nativeagent"
)

// newRecentSessions merges the past sessions of the Yishan agent, when it is
// on, and of Claude Code.
func newRecentSessions(agent *nativeagent.Agent) *recent.Service {
	sources := []recent.Source{{AgentKind: kind.Claude, List: listClaudeSessions}}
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

func listClaudeSessions(cwd string) ([]recent.RecentSession, error) {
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
	return sessions, nil
}

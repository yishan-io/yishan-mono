package sandbox

import (
	"context"
	"slices"
	"strings"
	"time"

	"github.com/rs/zerolog/log"
)

const (
	// lateEventsDelay waits for the reports the system log delivers after
	// a process ended.
	lateEventsDelay = time.Second
	// blockedListTimeout bounds the listing of a finished run's blocked
	// writes.
	blockedListTimeout = 5 * time.Second
)

// blockedWritesHeader starts the list of the folders a run was refused.
const blockedWritesHeader = "Yishan's write limits blocked writes to these folders. If the job needs them, " +
	"allow them in Yishan under Settings > Write Limits:"

// limitsChanged reports whether the project's limits now differ from started.
// A setting that cannot be read counts as unchanged: the next start fails on
// it anyway.
func (s *Service) limitsChanged(ctx context.Context, projectID, started string) bool {
	policy, err := loadPolicy(ctx, s.deps.Preferences, projectID)
	if err != nil {
		log.Warn().Err(err).Msg("sandbox: read the limits to compare")
		return false
	}
	return policy.startKey() != started
}

// BlockedWrites says which folders a finished run, or the chat it belongs
// to, was refused, with the programs; empty when none. A run nobody watches
// shows it in its result.
func (s *Service) BlockedWrites(ctx context.Context, sessionID string) string {
	if s == nil || s.deps.Store == nil {
		return ""
	}
	ctx, cancel := context.WithTimeout(context.WithoutCancel(ctx), blockedListTimeout)
	defer cancel()
	timer := time.NewTimer(lateEventsDelay)
	defer timer.Stop()
	select {
	case <-timer.C:
	case <-ctx.Done():
	}
	s.recorder.flush(ctx)
	writes, err := s.deps.Store.List(ctx, ListWritesParams{SessionID: sessionID})
	if err != nil {
		log.Warn().Err(err).Str("sessionId", sessionID).Msg("sandbox: list a run's blocked writes")
		return ""
	}
	return summarizeBlocked(writes)
}

// summarizeBlocked lists each blocked folder once, with the programs that
// tried to write there.
func summarizeBlocked(writes []Write) string {
	programs := map[string][]string{}
	var folders []string
	for _, write := range writes {
		if !write.Blocked {
			continue
		}
		if _, seen := programs[write.Folder]; !seen {
			folders = append(folders, write.Folder)
		}
		if !slices.Contains(programs[write.Folder], write.Program) {
			programs[write.Folder] = append(programs[write.Folder], write.Program)
		}
	}
	if len(folders) == 0 {
		return ""
	}
	slices.Sort(folders)
	lines := []string{blockedWritesHeader}
	for _, folder := range folders {
		lines = append(lines, "- "+folder+" ("+strings.Join(programs[folder], ", ")+")")
	}
	return strings.Join(lines, "\n")
}

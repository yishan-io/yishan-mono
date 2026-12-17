package extract

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"path/filepath"

	"github.com/rs/zerolog/log"

	"yishan/apps/cli/internal/memory"
)

// run reads what job's source added since its mark, extracts from it chunk
// by chunk and moves the mark past each chunk it finished.
func (r *Runner) run(ctx context.Context, job Job) error {
	if job.Source == SourceCurate {
		return r.curate(ctx)
	}
	job = r.resolve(ctx, job)
	mark, err := r.deps.Marks.Get(ctx, job.Source, job.Key)
	if err != nil {
		return err
	}
	turns, last, err := r.read(job, mark)
	if err != nil {
		return err
	}
	for _, c := range chunks(turns) {
		if c.worthReading() {
			if err := r.extract(ctx, job, c.text); err != nil {
				return err
			}
		}
		if err := r.setMark(ctx, job, c.lastID); err != nil {
			return err
		}
	}
	if last == mark {
		return nil
	}
	return r.setMark(ctx, job, last)
}

// resolve fills a ys job's project from its workspace.
func (r *Runner) resolve(ctx context.Context, job Job) Job {
	if job.WorkspaceID == "" || job.ProjectID != "" || r.deps.Workspaces == nil {
		return job
	}
	projectID, err := r.deps.Workspaces(ctx, job.WorkspaceID)
	if err != nil {
		log.Debug().Err(err).Str("workspace", job.WorkspaceID).Msg("memory extraction: workspace not resolved")
		return job
	}
	job.ProjectID = projectID
	return job
}

// read returns the turns of job's source after mark and the source's new
// mark.
func (r *Runner) read(job Job, mark string) ([]Turn, string, error) {
	switch job.Source {
	case SourceYs:
		if r.deps.Ys == nil {
			return nil, mark, nil
		}
		return r.deps.Ys(job.Key, mark)
	case SourceClaude:
		return readClaudeTranscript(job.TranscriptPath, mark)
	case SourceTask:
		sum := digest(job.Text)
		if sum == mark {
			return nil, mark, nil
		}
		text := "Task: " + job.Title + "\n\n" + job.Text
		return []Turn{{ID: sum, Role: roleOutcome, Text: text}}, sum, nil
	default:
		return nil, mark, fmt.Errorf("unknown source %q", job.Source)
	}
}

// extract asks the model what text holds worth remembering and applies its
// answer.
func (r *Runner) extract(ctx context.Context, job Job, text string) error {
	sc, catalog := loadScopes(ctx, r.deps.Memory, job)
	if len(sc.targets) == 0 {
		return nil
	}
	what := map[string]string{SourceTask: "task_outcome", sourceArchive: "archived_notes"}[job.Source]
	if what == "" {
		what = "conversation"
	}
	answer, err := r.deps.Completer.Complete(ctx, r.deps.Memory.Config().Model, systemPrompt,
		request(sc, catalog, what, text))
	if err != nil {
		return fmt.Errorf("ask the model: %w", err)
	}
	ops, err := parseOperations(answer)
	if err != nil {
		return err
	}
	applied := apply(ctx, r.deps.Memory, sc, ops, memory.ActorExtraction, sourceLabel(job))
	r.recordSaves(ctx, job, sc, applied)
	log.Info().Str("source", job.Source).Str("key", job.Key).Int("operations", len(ops)).Int("applied", applied).
		Msg("memory extraction")
	return nil
}

// recordSaves logs a pass's saves beside the agents' own: a conversation's
// under its session, other sources under none.
func (r *Runner) recordSaves(ctx context.Context, job Job, sc scopes, applied int) {
	caller := memory.Caller{Agent: memory.AgentExtraction}
	if job.Source == SourceYs || job.Source == SourceClaude {
		caller.SessionID = job.Key
	}
	_ = r.deps.Memory.RecordToolUse(ctx, memory.ToolUse{
		Caller: caller, ProjectID: sc.targets[memory.ScopeProject].ProjectID, Tool: memory.ToolSave,
		ResultCount: applied,
	}) // recording never fails the extraction
}

// digest identifies a text in a mark: a task outcome is read again only when
// it changes, and a scope is tidied again when the curation prompt changes.
func digest(text string) string {
	sum := sha256.Sum256([]byte(text))
	return hex.EncodeToString(sum[:])
}

func (r *Runner) setMark(ctx context.Context, job Job, mark string) error {
	if mark == "" {
		return nil
	}
	return r.deps.Marks.Set(ctx, job.Source, job.Key, mark, r.deps.Now())
}

// sourceLabel is the source an extracted entry records.
func sourceLabel(job Job) string {
	switch job.Source {
	case SourceTask:
		return "extraction: task " + job.Key + " outcome"
	case sourceArchive:
		return "curation: archive " + filepath.Base(job.Key)
	case SourceClaude:
		return "extraction: Claude session " + job.Key
	default:
		return "extraction: ys session " + job.Key
	}
}

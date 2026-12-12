package extract

import (
	"context"
	_ "embed"
	"fmt"
	"os"
	"strconv"
	"strings"
	"time"

	"github.com/rs/zerolog/log"

	"yishan/apps/cli/internal/memory"
	"yishan/apps/cli/internal/memory/entry"
)

// curatePrompt tells the model how to tidy one scope.
//
//go:embed curate.md
var curatePrompt string

const (
	// SourceCurate is the curation; it has no key.
	SourceCurate = "curate"
	// sourceArchive is an archived MEMORY.md part being distilled; the key is
	// its path.
	sourceArchive = "archive"

	// DefaultCurationInterval is how often the curation runs; the first run
	// waits curationStartDelay after the daemon starts.
	DefaultCurationInterval = 24 * time.Hour
	curationStartDelay      = 10 * time.Minute
	// HistoryRetention is how long memory changes stay undoable.
	HistoryRetention = 90 * 24 * time.Hour
	// Per run, the curation distills at most maxArchivesPerRun archive files
	// and reads at most maxOutcomesPerRun task outcomes; the rest wait.
	maxArchivesPerRun = 2
	maxOutcomesPerRun = 5
	// maxCurateEntryRunes bounds an entry the curation may rewrite; a longer
	// one is shown by title only and can only be superseded.
	maxCurateEntryRunes = 3000
	// archiveTurnRunes is the size the text of an archive is cut into.
	archiveTurnRunes = maxTurnRunes - 100
)

// Curation is what the curation reads besides entries; *memory.Service is
// one.
type Curation interface {
	CurationScopes(ctx context.Context) []memory.CurationScope
	LatestChange(ctx context.Context, dir string) (int64, error)
	PruneHistory(ctx context.Context, before time.Time) (int64, error)
	PendingArchives(contextRoot string) []string
	MarkArchiveDistilled(path string) error
	TaskOutcomes(ctx context.Context) []memory.TaskOutcome
}

// curate prunes old history, tidies each scope that changed since it was
// last tidied, distills archive files and reads the outcomes of tasks
// finished before extraction saw them.
func (r *Runner) curate(ctx context.Context) error {
	cur := r.deps.Curation
	if cur == nil {
		return nil
	}
	if pruned, err := cur.PruneHistory(ctx, r.deps.Now().Add(-HistoryRetention)); err != nil {
		log.Warn().Err(err).Msg("memory curation: history not pruned")
	} else if pruned > 0 {
		log.Info().Int64("changes", pruned).Msg("memory curation: old history pruned")
	}
	archives := 0
	for _, scope := range cur.CurationScopes(ctx) {
		if err := r.tidy(ctx, scope); err != nil {
			return err
		}
		if scope.ContextRoot != "" && archives < maxArchivesPerRun {
			n, err := r.distillArchives(ctx, scope, maxArchivesPerRun-archives)
			archives += n
			if err != nil {
				return err
			}
		}
	}
	return r.backfillOutcomes(ctx)
}

// tidy asks the model to merge duplicates, retire overtaken entries and
// shorten long titles in one scope, when it or the prompt changed since the
// last time.
func (r *Runner) tidy(ctx context.Context, scope memory.CurationScope) error {
	latest, err := r.deps.Curation.LatestChange(ctx, scope.Dir)
	if err != nil {
		return err
	}
	mark := curationMark(curatePrompt, latest)
	seen, err := r.deps.Marks.Get(ctx, SourceCurate, scope.Dir)
	if err != nil || tidied(seen, mark, latest) {
		return err
	}
	entries, err := r.deps.Memory.List(ctx, scope.Target, false)
	if err != nil {
		return fmt.Errorf("list %s memory: %w", scope.Target.Scope, err)
	}
	sc, listing := curationListing(scope.Target, entries)
	if len(sc.slugs[scope.Target.Scope]) > 1 {
		answer, err := r.deps.Completer.Complete(ctx, r.deps.Memory.Config().Model, curatePrompt, listing)
		if err != nil {
			return fmt.Errorf("ask the model: %w", err)
		}
		ops, err := parseOperations(answer)
		if err != nil {
			return err
		}
		applied := apply(ctx, r.deps.Memory, sc, ops, memory.ActorCuration, "curation")
		log.Info().Str("dir", scope.Dir).Int("operations", len(ops)).Int("applied", applied).Msg("memory curation")
		if len(ops) >= sc.limit { // the model may have stopped at the limit: look again next run
			return nil
		}
	}
	return r.deps.Marks.Set(ctx, SourceCurate, scope.Dir, mark, r.deps.Now())
}

// curationMark names the prompt a scope was tidied with and the latest change
// it had then, so a changed prompt is applied once to every scope.
func curationMark(prompt string, latest int64) string {
	return digest(prompt) + ":" + strconv.FormatInt(latest, 10)
}

// tidied reports whether a scope with the mark seen needs no tidying. A scope
// without changes (latest is 0, as when its history was pruned) needs it only
// for a new prompt.
func tidied(seen, mark string, latest int64) bool {
	if latest != 0 {
		return seen == mark
	}
	return strings.HasPrefix(seen, strings.TrimSuffix(mark, "0"))
}

// curationListing shows a scope's entries in full, and returns what the
// curation may do with them: update an entry shown in full, supersede any
// entry by another. Pinned entries are the user's choice and left out.
func curationListing(target memory.Target, entries []entry.Entry) (scopes, string) {
	scope := target.Scope
	sc := scopes{
		targets: map[memory.Scope]memory.Target{scope: target},
		slugs:   map[memory.Scope]map[string]bool{scope: {}},
		fixed:   map[memory.Scope]map[string]bool{scope: {}},
		actions: map[string]bool{actionUpdate: true, actionSupersede: true}, limit: maxCurateOperations,
	}
	var b strings.Builder
	fmt.Fprintf(&b, "Scope: %s\n\n<entries>\n", scope)
	size := 0
	for _, e := range entries {
		if e.Pinned {
			continue
		}
		sc.slugs[scope][e.Slug] = true
		body := strings.TrimSpace(e.Body)
		text := fmt.Sprintf("## slug=%s type=%s updated=%s\n%s\n", e.Slug, e.Type, e.Updated, e.Title)
		if len([]rune(body)) > maxCurateEntryRunes || size > maxChunkRunes {
			sc.fixed[scope][e.Slug] = true
			text += "(body not shown: this entry can only be superseded)\n\n"
		} else {
			text += body + "\n\n"
		}
		size += len([]rune(text))
		b.WriteString(text)
	}
	b.WriteString("</entries>\n")
	return sc, b.String()
}

// distillArchives extracts entries from at most limit archive files of a
// project and marks each one distilled. It returns how many it distilled.
func (r *Runner) distillArchives(ctx context.Context, scope memory.CurationScope, limit int) (int, error) {
	done := 0
	for _, path := range r.deps.Curation.PendingArchives(scope.ContextRoot) {
		if done >= limit {
			break
		}
		data, err := os.ReadFile(path)
		if err != nil {
			return done, fmt.Errorf("read archive %s: %w", path, err)
		}
		job := Job{Source: sourceArchive, Key: path, ProjectID: scope.Target.ProjectID}
		for _, c := range chunks(archiveTurns(string(data))) {
			if !c.worthReading() {
				continue
			}
			if err := r.extract(ctx, job, c.text); err != nil {
				return done, err
			}
		}
		if err := r.deps.Curation.MarkArchiveDistilled(path); err != nil {
			return done, err
		}
		done++
	}
	return done, nil
}

// archiveTurns cuts an archive's text at line ends into pieces a chunk can
// hold whole.
func archiveTurns(text string) []Turn {
	var turns []Turn
	var current strings.Builder
	flush := func() {
		if strings.TrimSpace(current.String()) != "" {
			turns = append(turns, Turn{ID: strconv.Itoa(len(turns)), Role: roleNotes, Text: current.String()})
		}
		current.Reset()
	}
	for _, line := range strings.SplitAfter(text, "\n") {
		if current.Len() > 0 && len([]rune(current.String()))+len([]rune(line)) > archiveTurnRunes {
			flush()
		}
		current.WriteString(line)
	}
	flush()
	return turns
}

// backfillOutcomes reads the outcomes of tasks that were not read yet, or
// changed since; the outcome's mark makes this a no-op for the others.
func (r *Runner) backfillOutcomes(ctx context.Context) error {
	read := 0
	for _, outcome := range r.deps.Curation.TaskOutcomes(ctx) {
		if read >= maxOutcomesPerRun || outcome.ProjectID == "" {
			continue
		}
		job := Job{Source: SourceTask, Key: outcome.TaskID, ProjectID: outcome.ProjectID, Title: outcome.Title,
			Text: outcome.Text}
		mark, err := r.deps.Marks.Get(ctx, SourceTask, outcome.TaskID)
		if err != nil || mark == digest(job.Text) {
			continue
		}
		if err := r.run(ctx, job); err != nil {
			return err
		}
		read++
	}
	return nil
}

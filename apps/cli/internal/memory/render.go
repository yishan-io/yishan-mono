package memory

import (
	"context"
	"fmt"
	"sort"
	"strings"
	"unicode/utf8"

	"github.com/rs/zerolog/log"

	"yishan/apps/cli/internal/memory/entry"
)

// DefaultRenderBudget bounds a rendered memory block, in characters (about
// 2000 tokens of English).
const DefaultRenderBudget = 8000

// RenderRequest selects the memory a session starts with: the user scope
// (left out for a remote host), the session's org and its project. Budget
// bounds the block in characters; zero means DefaultRenderBudget.
type RenderRequest struct {
	ProjectID  string
	OrgID      string
	RemoteHost bool
	Budget     int
}

// scopedEntry is an entry with the scope it was read from.
type scopedEntry struct {
	scope Scope
	entry entry.Entry
}

// Render returns the <memory> block injected at the start of a session, or
// "" when there is no memory: RenderContent wrapped in its tag.
func (s *Service) Render(ctx context.Context, req RenderRequest) (string, error) {
	content, err := s.RenderContent(ctx, req)
	if content == "" || err != nil {
		return "", err
	}
	return "<memory>\n" + content + "\n</memory>\n", nil
}

// RenderContent returns the memory a session starts with, without the tag
// around it, or "" when there is no memory. Pinned entries and user
// preferences come in full, then a catalog line per org and project entry,
// newest first, until the budget runs out; what does not fit is counted at
// the end.
func (s *Service) RenderContent(ctx context.Context, req RenderRequest) (string, error) {
	if req.Budget <= 0 {
		req.Budget = DefaultRenderBudget
	}
	full, catalog := s.renderSelection(ctx, req)
	if len(full) == 0 && len(catalog) == 0 {
		return "", nil
	}
	var r renderer
	r.budget = req.Budget
	r.writeFull(full)
	r.writeCatalog(catalog)
	return r.finish(), nil
}

// renderSelection reads the active entries of every scope the session sees
// and splits them into those shown in full and those listed.
func (s *Service) renderSelection(ctx context.Context, req RenderRequest) (full, catalog []scopedEntry) {
	var targets []Target
	if req.ProjectID != "" {
		if req.OrgID == "" && s.projects != nil {
			if info, err := s.projects.ResolveProject(ctx, req.ProjectID); err == nil {
				req.OrgID = info.OrgID
			}
		}
		targets = append(targets, Target{Scope: ScopeProject, ProjectID: req.ProjectID})
	}
	if req.OrgID != "" {
		targets = append(targets, Target{Scope: ScopeOrg, OrgID: req.OrgID})
	}
	if !req.RemoteHost {
		targets = append(targets, Target{Scope: ScopeUser})
	}
	for _, t := range targets {
		for _, e := range s.renderEntries(ctx, t) {
			if e.Pinned || t.Scope == ScopeUser {
				full = append(full, scopedEntry{scope: t.Scope, entry: e})
			} else {
				catalog = append(catalog, scopedEntry{scope: t.Scope, entry: e})
			}
		}
	}
	sortForRender(full)
	sortForRender(catalog)
	return full, catalog
}

// renderEntries lists the active entries of t; a scope that is unavailable
// for this session (no home, no context directory) contributes none.
func (s *Service) renderEntries(ctx context.Context, t Target) []entry.Entry {
	entries, err := s.List(ctx, t, false)
	if err != nil {
		log.Debug().Err(err).Str("scope", string(t.Scope)).Msg("memory render skips a scope")
		return nil
	}
	return entries
}

// sortForRender puts pinned entries first, then the newest.
func sortForRender(entries []scopedEntry) {
	sort.SliceStable(entries, func(i, j int) bool {
		a, b := entries[i].entry, entries[j].entry
		if a.Pinned != b.Pinned {
			return a.Pinned
		}
		return a.Updated > b.Updated
	})
}

// renderer writes the memory block within a character budget.
type renderer struct {
	b       strings.Builder
	budget  int
	omitted int
}

func (r *renderer) fits(text string) bool {
	return utf8.RuneCountInString(r.b.String())+utf8.RuneCountInString(text) <= r.budget
}

func (r *renderer) writeFull(entries []scopedEntry) {
	for _, se := range entries {
		label := string(se.scope)
		if se.entry.Pinned {
			label += ", pinned"
		}
		text := fmt.Sprintf("### %s (%s: %s)\n\n%s\n\n", se.entry.Title, label, se.entry.Slug, se.entry.Body)
		if !r.fits(text) {
			r.omitted++
			continue
		}
		r.b.WriteString(text)
	}
}

func (r *renderer) writeCatalog(entries []scopedEntry) {
	for i, se := range entries {
		line := "- " + se.entry.Title
		if gist := se.entry.Gist(); gist != "" {
			line += " — " + gist
		}
		line += fmt.Sprintf(" (%s: %s)\n", se.scope, se.entry.Slug)
		if !r.fits(line) {
			r.omitted += len(entries) - i
			return
		}
		r.b.WriteString(line)
	}
}

func (r *renderer) finish() string {
	var out strings.Builder
	out.WriteString("Durable memory saved by Yishan. Each item names its scope and slug; " +
		"read an item in full or search for more with the memory tools.\n\n")
	out.WriteString(strings.TrimRight(r.b.String(), "\n"))
	if r.omitted > 0 {
		fmt.Fprintf(&out, "\n\n%d more entries did not fit; search memory to find them.", r.omitted)
	}
	return out.String()
}

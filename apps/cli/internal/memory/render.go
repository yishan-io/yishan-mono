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

// userShare divides the budget between the user's preferences and the
// project's entries when both need it: the preferences get 1/userShare.
const userShare = 2

// renderIntro opens a rendered memory block.
const renderIntro = "Durable memory saved by Yishan. Each item names its scope and slug; " +
	"read an item in full or search for more with the memory tools.\n\n"

// RenderRequest selects the memory a session starts with: the user scope
// (left out for a remote host) and the session's project. Budget
// bounds the block without its tag, in characters; zero means DefaultRenderBudget.
// Caller names the session, whose start is then recorded in the usage log.
type RenderRequest struct {
	ProjectID  string
	RemoteHost bool
	Budget     int
	Caller     Caller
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
// around it, or "" when there is no memory. Pinned entries come in full and
// first. The project's entries then come as catalog lines, newest first, and
// the user's preferences in full as far as their share of the budget goes and
// by title beyond it. What does not fit at all is counted at the end.
func (s *Service) RenderContent(ctx context.Context, req RenderRequest) (string, error) {
	if req.Budget <= 0 {
		req.Budget = DefaultRenderBudget
	}
	sel := s.renderSelection(ctx, req)
	if sel.size() == 0 {
		s.recordRender(ctx, RenderUse{Caller: req.Caller, ProjectID: req.ProjectID, Budget: req.Budget})
		return "", nil
	}
	text, use := sel.render(req.Budget)
	use.Caller, use.ProjectID, use.Budget = req.Caller, req.ProjectID, req.Budget
	s.recordRender(ctx, use)
	return text, nil
}

// renderSelection reads the active entries of every scope the session sees
// and groups them by how they are shown.
func (s *Service) renderSelection(ctx context.Context, req RenderRequest) selection {
	var targets []Target
	if req.ProjectID != "" {
		targets = append(targets, Target{Scope: ScopeProject, ProjectID: req.ProjectID})
	}
	if !req.RemoteHost {
		targets = append(targets, Target{Scope: ScopeUser})
	}
	var sel selection
	for _, t := range targets {
		for _, e := range s.renderEntries(ctx, t) {
			se := scopedEntry{scope: t.Scope, entry: e}
			switch {
			case e.Pinned:
				sel.pinned = append(sel.pinned, se)
			case t.Scope == ScopeUser:
				sel.user = append(sel.user, se)
			default:
				sel.project = append(sel.project, se)
			}
		}
	}
	for _, group := range [][]scopedEntry{sel.pinned, sel.user, sel.project} {
		newestFirst(group)
	}
	return sel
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

// newestFirst sorts entries by the day they were last updated.
func newestFirst(entries []scopedEntry) {
	sort.SliceStable(entries, func(i, j int) bool {
		return entries[i].entry.Updated > entries[j].entry.Updated
	})
}

// selection is the memory a session sees, grouped by how it is shown.
type selection struct {
	pinned, user, project []scopedEntry
}

func (sel selection) size() int {
	return len(sel.pinned) + len(sel.user) + len(sel.project)
}

// render writes the selection within budget. The user's preferences may take
// 1/userShare of what the pinned entries leave, and more when the project's
// entries do not need the rest; the project's entries take all that is left.
// It also measures what each section holds.
func (sel selection) render(budget int) (string, RenderUse) {
	room := budget - utf8.RuneCountInString(renderIntro) - utf8.RuneCountInString(omittedNote(sel.size()))
	pinned := fullSection(sel.pinned, room)
	room -= pinned.size
	user := fullSection(sel.user, max(room/userShare, room-totalSize(sel.project, scopedEntry.line)))
	room -= user.size
	project := catalogSection(sel.project, room)

	text := renderIntro + strings.TrimRight(pinned.text()+user.text()+project.text(), "\n")
	if omitted := pinned.omitted + user.omitted + project.omitted; omitted > 0 {
		text += omittedNote(omitted)
	}
	return text, RenderUse{
		Chars: utf8.RuneCountInString(text), Tokens: EstimateTokens(text),
		Pinned: pinned.use(), User: user.use(), Project: project.use(),
	}
}

func omittedNote(count int) string {
	return fmt.Sprintf("\n\n%d more entries did not fit; search memory to find them.", count)
}

// section is the rendered part of one group of entries.
type section struct {
	full, lines strings.Builder
	// size is the length of the text in characters.
	size int
	// fullCount and lineCount count the entries written in full and as a
	// line; omitted counts those that did not even fit as a line.
	fullCount, lineCount, omitted int
}

func (s *section) text() string { return s.full.String() + s.lines.String() }

func (s *section) write(b *strings.Builder, text string) {
	b.WriteString(text)
	s.size += utf8.RuneCountInString(text)
	if b == &s.full {
		s.fullCount++
	} else {
		s.lineCount++
	}
}

func (s *section) use() SectionUse {
	return SectionUse{Tokens: EstimateTokens(s.text()), Full: s.fullCount, Listed: s.lineCount, Omitted: s.omitted}
}

// fullSection shows entries in full as long as room is left to list all the
// others; an entry that does not fit in full is listed by its title alone,
// which leaves more room for the bodies of the newest entries.
func fullSection(entries []scopedEntry, room int) *section {
	sec := &section{}
	waiting := totalSize(entries, scopedEntry.titleLine)
	for _, se := range entries {
		full, line := se.full(), se.titleLine()
		lineSize := utf8.RuneCountInString(line)
		waiting -= lineSize
		switch {
		case sec.size+utf8.RuneCountInString(full)+waiting <= room:
			sec.write(&sec.full, full)
		case sec.size+lineSize <= room:
			sec.write(&sec.lines, line)
		default:
			sec.omitted++
		}
	}
	return sec
}

// catalogSection lists entries until the room runs out.
func catalogSection(entries []scopedEntry, room int) *section {
	sec := &section{}
	for i, se := range entries {
		line := se.line()
		if sec.size+utf8.RuneCountInString(line) > room {
			sec.omitted = len(entries) - i
			break
		}
		sec.write(&sec.lines, line)
	}
	return sec
}

// totalSize is the length of entries written with show, in characters.
func totalSize(entries []scopedEntry, show func(scopedEntry) string) int {
	size := 0
	for _, se := range entries {
		size += utf8.RuneCountInString(show(se))
	}
	return size
}

// full is the entry with its whole body; a body that only repeats the title
// is left out.
func (se scopedEntry) full() string {
	label := string(se.scope)
	if se.entry.Pinned {
		label += ", pinned"
	}
	text := fmt.Sprintf("### %s (%s: %s)\n\n", se.entry.Title, label, se.entry.Slug)
	if body := strings.TrimSpace(se.entry.Body); body != "" && body != strings.TrimSpace(se.entry.Title) {
		text += body + "\n\n"
	}
	return text
}

// line is the entry's catalog line: its title and the gist of its body.
func (se scopedEntry) line() string {
	if gist := se.entry.Gist(); gist != "" {
		return fmt.Sprintf("- %s — %s (%s: %s)\n", se.entry.Title, gist, se.scope, se.entry.Slug)
	}
	return se.titleLine()
}

// titleLine is the entry's catalog line without the gist.
func (se scopedEntry) titleLine() string {
	return fmt.Sprintf("- %s (%s: %s)\n", se.entry.Title, se.scope, se.entry.Slug)
}

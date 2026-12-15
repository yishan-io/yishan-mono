package memory

import (
	"fmt"
	"strings"

	"yishan/apps/cli/internal/memory"
	"yishan/apps/cli/internal/memory/entry"
	"yishan/apps/cli/internal/memory/index"
)

// searchText lists results for the model, one per line with its snippet:
// entries by scope and slug, and documents by path, both for memory_read.
func searchText(results []index.SearchResult) string {
	if len(results) == 0 {
		return "No memory matches. Try other keywords."
	}
	var b strings.Builder
	for _, r := range results {
		switch r.Source {
		case index.SourceEntry:
			fmt.Fprintf(&b, "- entry %s: %s — %s", r.Scope, r.Slug, r.Title)
			if r.Status != "" && r.Status != string(entry.StatusActive) {
				fmt.Fprintf(&b, " (%s)", r.Status)
			}
		case index.SourceFolder:
			fmt.Fprintf(&b, "- document %s (linked folder %s)", r.Path, r.Folder)
		case index.SourceTaskContext:
			fmt.Fprintf(&b, "- task %s %q, %s: %s", r.TaskID, r.TaskTitle, r.DocumentType, r.Path)
		default:
			fmt.Fprintf(&b, "- document %s", r.Path)
		}
		if snippet := strings.Join(strings.Fields(r.Snippet), " "); snippet != "" {
			b.WriteString("\n  " + snippet)
		}
		b.WriteString("\n")
	}
	return strings.TrimRight(b.String(), "\n")
}

// entryText shows an entry with its metadata, then its body.
func entryText(e entry.Entry) string {
	var b strings.Builder
	fmt.Fprintf(&b, "# %s\n\n%s, %s, updated %s", e.Title, e.Slug, e.Type, e.Updated)
	if e.Status != entry.StatusActive {
		fmt.Fprintf(&b, ", %s", e.Status)
		if e.SupersededBy != "" {
			fmt.Fprintf(&b, " by %s", e.SupersededBy)
		}
	}
	if e.Pinned {
		b.WriteString(", pinned")
	}
	b.WriteString("\n\n" + e.Body)
	return b.String()
}

// documentText shows a document with where it came from, then its body.
func documentText(doc memory.DocumentView) string {
	if doc.Folder != "" {
		return fmt.Sprintf("%s (linked folder %s)\n\n%s", doc.Path, doc.Folder, doc.Body)
	}
	return doc.Path + "\n\n" + doc.Body
}

// entryDetails is what the desktop's card shows of an entry.
func entryDetails(sc memory.Scope, e entry.Entry) map[string]any {
	return map[string]any{
		"scope": sc, "slug": e.Slug, "type": e.Type, "title": e.Title, "status": e.Status,
		"updated": e.Updated, "body": e.Body,
	}
}

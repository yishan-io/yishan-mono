package lsp

import (
	"sort"
	"unicode/utf16"
)

// LSP positions count UTF-16 code units, so text edits work on UTF-16 units.
func toUnits(text string) []uint16 { return utf16.Encode([]rune(text)) }

func fromUnits(units []uint16) string { return string(utf16.Decode(units)) }

// offsetToPosition converts a UTF-16 offset to a zero-based position,
// clamping the offset into the text.
func offsetToPosition(text string, offset int) position {
	units := toUnits(text)
	bounded := max(0, min(offset, len(units)))
	line, lineStart := 0, 0
	for i := 0; i < bounded; i++ {
		if units[i] == '\n' {
			line++
			lineStart = i + 1
		}
	}
	return position{Line: line, Character: bounded - lineStart}
}

// positionToOffset converts a position to an offset, clamped to the end of its
// line or of the document.
func positionToOffset(units []uint16, pos position) int {
	line, lineStart := 0, 0
	for i := 0; i < len(units) && line < pos.Line; i++ {
		if units[i] == '\n' {
			line++
			lineStart = i + 1
		}
	}
	if line < pos.Line {
		return len(units)
	}
	lineEnd := lineStart
	for lineEnd < len(units) && units[lineEnd] != '\n' {
		lineEnd++
	}
	return min(lineStart+pos.Character, lineEnd)
}

type positionedEdit struct {
	edit       textEdit
	index      int
	start, end int
}

func positionEdits(units []uint16, edits []textEdit) []positionedEdit {
	positioned := make([]positionedEdit, len(edits))
	for i, edit := range edits {
		positioned[i] = positionedEdit{
			edit: edit, index: i,
			start: positionToOffset(units, edit.Range.Start), end: positionToOffset(units, edit.Range.End),
		}
	}
	return positioned
}

// applyEdits applies edits to text, last position first so that earlier
// offsets stay valid.
func applyEdits(text string, edits []textEdit) string {
	units := toUnits(text)
	positioned := positionEdits(units, edits)
	sort.SliceStable(positioned, func(i, j int) bool {
		left, right := positioned[i], positioned[j]
		if left.start != right.start {
			return left.start > right.start
		}
		if left.end != right.end {
			return left.end > right.end
		}
		return left.index > right.index
	})
	for _, p := range positioned {
		replaced := append([]uint16{}, units[:p.start]...)
		replaced = append(replaced, toUnits(p.edit.NewText)...)
		units = append(replaced, units[max(p.end, p.start):]...)
	}
	return fromUnits(units)
}

// hasConflictingEdits reports whether two edits overlap so that they cannot be
// applied deterministically. An insertion strictly inside a replaced range
// conflicts; two insertions never do.
func hasConflictingEdits(text string, edits []textEdit) bool {
	positioned := positionEdits(toUnits(text), edits)
	for i := range positioned {
		for j := i + 1; j < len(positioned); j++ {
			if rangesConflict(positioned[i], positioned[j]) {
				return true
			}
		}
	}
	return false
}

func rangesConflict(left, right positionedEdit) bool {
	leftInsert, rightInsert := left.start == left.end, right.start == right.end
	switch {
	case leftInsert && rightInsert:
		return false
	case leftInsert:
		return right.start < left.start && left.start < right.end
	case rightInsert:
		return left.start < right.start && right.start < left.end
	}
	return max(left.start, right.start) < min(left.end, right.end)
}

// collectEditsForURI gathers the edits for one document from a workspace
// edit, in either the documentChanges or the changes representation.
func collectEditsForURI(edit *workspaceEdit, uri string) []textEdit {
	if edit == nil {
		return nil
	}
	if edit.DocumentChanges != nil {
		var edits []textEdit
		for _, change := range edit.DocumentChanges {
			if change.TextDocument != nil && change.TextDocument.URI == uri {
				edits = append(edits, change.Edits...)
			}
		}
		return edits
	}
	return edit.Changes[uri]
}

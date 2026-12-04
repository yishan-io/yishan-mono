package entry

import (
	"errors"
	"strings"
	"testing"
)

func TestValidate_AcceptsValidEntries(t *testing.T) {
	superseded := validEntry("old-rule")
	superseded.Status = StatusSuperseded
	superseded.SupersededBy = "new-rule"
	for _, e := range []Entry{validEntry("squash-merge"), superseded} {
		if err := e.Validate(); err != nil {
			t.Fatalf("Validate(%s) = %v", e.Slug, err)
		}
	}
}

func TestValidate_RejectsBrokenFields(t *testing.T) {
	cases := map[string]func(e *Entry){
		"type":               func(e *Entry) { e.Type = "fact" },
		"empty title":        func(e *Entry) { e.Title = "  " },
		"multi-line title":   func(e *Entry) { e.Title = "one\ntwo" },
		"long title":         func(e *Entry) { e.Title = strings.Repeat("a", maxTitleRunes+1) },
		"created":            func(e *Entry) { e.Created = "12/01/2026" },
		"updated":            func(e *Entry) { e.Updated = "" },
		"updated first":      func(e *Entry) { e.Updated = "2026-11-30" },
		"status":             func(e *Entry) { e.Status = "archived" },
		"active replaced":    func(e *Entry) { e.SupersededBy = "other" },
		"superseded no slug": func(e *Entry) { e.Status = StatusSuperseded },
		"supersedes itself":  func(e *Entry) { e.Status, e.SupersededBy = StatusSuperseded, e.Slug },
		"multi-line source":  func(e *Entry) { e.Source = "a\nb" },
		"empty body":         func(e *Entry) { e.Body = "\n " },
		"slug":               func(e *Entry) { e.Slug = "Bad Slug" },
	}
	for name, breakIt := range cases {
		t.Run(name, func(t *testing.T) {
			e := validEntry("squash-merge")
			breakIt(&e)
			if err := e.Validate(); !errors.Is(err, ErrInvalid) {
				t.Fatalf("Validate = %v, want ErrInvalid", err)
			}
		})
	}
}

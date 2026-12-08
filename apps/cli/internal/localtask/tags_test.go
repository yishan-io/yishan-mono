package localtask

import (
	"errors"
	"slices"
	"strings"
	"testing"
)

func TestNormalizeTags(t *testing.T) {
	tests := []struct {
		name    string
		input   []string
		want    []string
		invalid bool
	}{
		{"deduplicates by key and keeps first display", []string{"\u00a0Straße\u00a0", "alpha", "STRASSE", "ALPHA"},
			[]string{"Straße", "alpha"}, false},
		{"normalizes display to NFC", []string{"cafe\u0301"}, []string{"café"}, false},
		{"rejects whitespace-only tags", []string{"\t\n\u00a0"}, nil, true},
	}
	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			tags, err := NormalizeTags(test.input)
			if test.invalid {
				if !errors.Is(err, ErrInvalidTask) {
					t.Fatalf("error = %v, want %v", err, ErrInvalidTask)
				}
				return
			}
			if err != nil || !slices.Equal(tags, test.want) {
				t.Fatalf("NormalizeTags = %#v, %v; want %#v", tags, err, test.want)
			}
		})
	}
}

func TestNormalizeTagKey_UsesUnicodeCaseFoldAndNFC(t *testing.T) {
	tests := []struct {
		name    string
		left    string
		right   string
		isEqual bool
	}{
		{name: "sharp s", left: "Straße", right: "STRASSE", isEqual: true},
		{name: "sigma", left: "Σ", right: "ς", isEqual: true},
		{name: "dotted i remains distinct", left: "İ", right: "i", isEqual: false},
		{name: "canonical equivalents", left: "cafe\u0301", right: "café", isEqual: true},
	}
	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			left, err := NormalizeTagKey(test.left)
			if err != nil {
				t.Fatalf("normalize left tag: %v", err)
			}
			right, err := NormalizeTagKey(test.right)
			if err != nil {
				t.Fatalf("normalize right tag: %v", err)
			}
			if (left == right) != test.isEqual {
				t.Fatalf("keys %q and %q equality = %t, want %t", left, right, left == right, test.isEqual)
			}
		})
	}
}

func TestNormalizeTags_EnforcesCodePointAndTagLimits(t *testing.T) {
	validAstral := strings.Repeat("😀", MaxTagCodePoints)
	if _, err := NormalizeTags([]string{validAstral}); err != nil {
		t.Fatalf("normalize %d astral code points: %v", MaxTagCodePoints, err)
	}
	if _, err := NormalizeTags([]string{strings.Repeat("😀", MaxTagCodePoints+1)}); !errors.Is(err, ErrInvalidTask) {
		t.Fatalf("normalize overlong astral tag error = %v, want %v", err, ErrInvalidTask)
	}

	tags := make([]string, MaxTagsPerTask+1)
	for index := range tags {
		tags[index] = string(rune('a' + index))
	}
	if _, err := NormalizeTags(tags); !errors.Is(err, ErrInvalidTask) {
		t.Fatalf("normalize too many tags error = %v, want %v", err, ErrInvalidTask)
	}
}

func TestValidateTaskAndUpdate_ValidateTags(t *testing.T) {
	task := Task{
		ID:       "task-1",
		Title:    "Task",
		Status:   StatusProgressing,
		Priority: PriorityMedium,
		Tags:     []string{"ok", ""},
	}
	if err := ValidateTask(task); !errors.Is(err, ErrInvalidTask) {
		t.Fatalf("validate task error = %v, want %v", err, ErrInvalidTask)
	}

	tags := []string{strings.Repeat("a", MaxTagCodePoints+1)}
	if err := ValidateTaskUpdate(TaskUpdate{Tags: &tags}); !errors.Is(err, ErrInvalidTask) {
		t.Fatalf("validate update error = %v, want %v", err, ErrInvalidTask)
	}
}

func TestValidateTagColor_AcceptsCanonicalHexAndClear(t *testing.T) {
	hex := "#3B82F6"
	if err := ValidateTagColor(&hex); err != nil {
		t.Fatalf("validate hex color: %v", err)
	}
	if err := ValidateTagColor(nil); err != nil {
		t.Fatalf("validate clear color: %v", err)
	}
	for _, invalid := range []string{"blue", "#3b82f6", "#3B82F", "3B82F6", "#3B82F60", ""} {
		v := invalid
		if !errors.Is(ValidateTagColor(&v), ErrInvalidTagColor) {
			t.Fatalf("validate %q = %v, want %v", invalid, ValidateTagColor(&v), ErrInvalidTagColor)
		}
	}
}

func TestValidateTagKey_AcceptsNormalizeTagKeyOutput(t *testing.T) {
	tests := []struct {
		name string
		tag  string
	}{
		{name: "Cherokee fold", tag: "Ꭰ"},
		{name: "32 sharp s fold expansion", tag: strings.Repeat("ß", MaxTagCodePoints)},
	}
	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			key, err := NormalizeTagKey(test.tag)
			if err != nil {
				t.Fatalf("normalize display tag: %v", err)
			}
			if key == "" {
				t.Fatal("normalized key is empty")
			}
		})
	}
}

func TestValidateTaskAndUpdate_RejectMixedAndInvalidTagReferences(t *testing.T) {
	refs := []TagRef{{ID: "tag-1"}}
	legacy := []string{}
	if err := ValidateTask(
		Task{
			ID:       "task-1",
			Title:    "Task",
			Status:   StatusProgressing,
			Priority: PriorityMedium,
			Tags:     legacy,
			TagRefs:  refs,
		},
	); !errors.Is(
		err,
		ErrInvalidTag,
	) {
		t.Fatalf("mixed create references error = %v, want invalid tag", err)
	}
	if err := ValidateTaskUpdate(TaskUpdate{Tags: &legacy, TagRefs: &refs}); !errors.Is(err, ErrInvalidTag) {
		t.Fatalf("mixed update references error = %v, want invalid tag", err)
	}
	tooMany := make([]TagRef, MaxTagsPerTask+1)
	for index := range tooMany {
		tooMany[index] = TagRef{ID: string(rune('a' + index))}
	}
	if err := ValidateTaskUpdate(TaskUpdate{TagRefs: &tooMany}); !errors.Is(err, ErrInvalidTag) {
		t.Fatalf("too many references error = %v, want invalid tag", err)
	}
}

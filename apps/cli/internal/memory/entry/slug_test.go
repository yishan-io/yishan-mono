package entry

import (
	"errors"
	"strings"
	"testing"
	"unicode/utf8"
)

func TestSlugify(t *testing.T) {
	cases := map[string]string{
		"Squash merge on main":           "squash-merge-on-main",
		"  Use %w, not %s!  ":            "use-w-not-s",
		"memory 以文件为准":                   "memory-以文件为准",
		"--- ...":                        fallbackSlug,
		"INDEX":                          "index",
		strings.Repeat("abc ", 30):       strings.TrimRight(strings.Repeat("abc-", 16), "-"),
		"Go 1.26 needs golangci v2.15.0": "go-1-26-needs-golangci-v2-15-0",
	}
	for title, want := range cases {
		if got := Slugify(title); got != want {
			t.Errorf("Slugify(%q) = %q, want %q", title, got, want)
		}
		if got := Slugify(title); utf8.RuneCountInString(got) > maxSlugRunes {
			t.Errorf("Slugify(%q) is %d runes long", title, utf8.RuneCountInString(got))
		}
	}
}

func TestUniqueSlug_AddsLowestFreeSuffix(t *testing.T) {
	taken := map[string]bool{"rule": true, "rule-2": true}
	if got := UniqueSlug("rule", func(s string) bool { return taken[s] }); got != "rule-3" {
		t.Fatalf("UniqueSlug = %q, want rule-3", got)
	}
	if got := UniqueSlug("free", func(s string) bool { return taken[s] }); got != "free" {
		t.Fatalf("UniqueSlug = %q, want free", got)
	}
}

func TestUniqueSlug_KeepsSuffixWithinLimit(t *testing.T) {
	long := strings.Repeat("a", maxSlugRunes)
	got := UniqueSlug(long, func(s string) bool { return s == long })
	if utf8.RuneCountInString(got) != maxSlugRunes || !strings.HasSuffix(got, "-2") {
		t.Fatalf("UniqueSlug = %q", got)
	}
}

func TestValidateSlug(t *testing.T) {
	for _, slug := range []string{"squash-merge", "以文件为准", "go-1-26"} {
		if err := ValidateSlug(slug); err != nil {
			t.Errorf("ValidateSlug(%q) = %v", slug, err)
		}
	}
	bad := []string{"", "Upper", "a--b", "-a", "a-", "a/b", "../a", ".hidden", "a b", "index",
		strings.Repeat("a", maxSlugRunes+1)}
	for _, slug := range bad {
		if err := ValidateSlug(slug); !errors.Is(err, ErrInvalid) {
			t.Errorf("ValidateSlug(%q) = %v, want ErrInvalid", slug, err)
		}
	}
}

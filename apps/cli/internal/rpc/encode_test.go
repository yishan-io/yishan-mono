package rpc

import (
	"encoding/json"
	"testing"
	"time"
)

type encodeInner struct {
	Kind string `json:"kind"`
}

type encodeUpper string

func (e encodeUpper) MarshalJSON() ([]byte, error) { return json.Marshal("UP:" + string(e)) }

type encodeShape struct {
	encodeInner
	Count   int               `json:"count,omitempty"`
	Enabled bool              `json:"enabled,omitempty"`
	Name    string            `json:"name,omitempty"`
	Note    *string           `json:"note,omitempty"`
	Items   []string          `json:"items,omitempty"`
	Pointer *int              `json:"pointer"`
	Wait    time.Duration     `json:"wait"`
	At      time.Time         `json:"at"`
	Blob    []byte            `json:"blob"`
	Raw     json.RawMessage   `json:"raw"`
	Labels  map[string]string `json:"labels"`
	Text    string            `json:"text"`
	Upper   encodeUpper       `json:"upper"`
	Skipped string            `json:"-"`
	Unnamed string
}

func encodeString(t *testing.T, value any) string {
	t.Helper()
	encoded, err := EncodeResult(value)
	if err != nil {
		t.Fatalf("EncodeResult: %v", err)
	}
	return string(encoded.(json.RawMessage))
}

func TestEncodeResult_NilListsAndMapsAreEmpty(t *testing.T) {
	type result struct {
		Items  []string          `json:"items"`
		Nested []tableRes        `json:"nested"`
		Labels map[string]string `json:"labels"`
	}
	if got, want := encodeString(t, result{}), `{"items":[],"nested":[],"labels":{}}`; got != want {
		t.Fatalf("got %s, want %s", got, want)
	}
	if got := encodeString(t, []string(nil)); got != `[]` {
		t.Fatalf("top-level nil slice = %s, want []", got)
	}
	if got := encodeString(t, map[string][]int{"a": nil}); got != `{"a":[]}` {
		t.Fatalf("nil slice inside a map = %s", got)
	}
}

func TestEncodeResult_NilResultStaysNil(t *testing.T) {
	if got, err := EncodeResult(nil); got != nil || err != nil {
		t.Fatalf("EncodeResult(nil) = %v, %v", got, err)
	}
}

// TestEncodeResult_ShapeMatchesV1 pins the v1 behaviors the desktop relies on:
// omitempty drops zero numbers and booleans, durations are nanoseconds,
// embedded structs flatten, map keys are sorted, bytes are base64, HTML is
// escaped, and MarshalJSON methods run. Invalid UTF-8 becomes U+FFFD (v1 spells
// it as an escape; the decoded string is the same).
func TestEncodeResult_ShapeMatchesV1(t *testing.T) {
	value := encodeShape{
		encodeInner: encodeInner{Kind: "k"},
		Wait:        time.Second,
		At:          time.Date(2026, 1, 2, 3, 4, 5, 6, time.UTC),
		Blob:        []byte("hi"),
		Raw:         json.RawMessage(`{"a": 1}`),
		Labels:      map[string]string{"b": "2", "a": "1"},
		Text:        "<a&b>\xff",
		Upper:       "x",
		Skipped:     "s",
		Unnamed:     "u",
	}
	want := `{"kind":"k","pointer":null,"wait":1000000000,"at":"2026-01-02T03:04:05.000000006Z",` +
		`"blob":"aGk=","raw":{"a":1},"labels":{"a":"1","b":"2"},` +
		`"text":"\u003ca\u0026b\u003e�","upper":"UP:x","Unnamed":"u"}`
	if got := encodeString(t, value); got != want {
		t.Fatalf("got  %s\nwant %s", got, want)
	}
}

// TestEncodeResult_IdenticalToV1WithoutNils guards the migration: for values
// with no nil slice or map, v2 encoding must match encoding/json byte for byte.
func TestEncodeResult_IdenticalToV1WithoutNils(t *testing.T) {
	note := "n"
	one := 1
	value := []encodeShape{{
		encodeInner: encodeInner{Kind: "k"}, Count: 3, Enabled: true, Name: "x", Note: &note, Items: []string{"a"},
		Pointer: &one, Wait: time.Minute, At: time.Unix(1, 0).UTC(), Blob: []byte{1, 2}, Raw: json.RawMessage(`null`),
		Labels: map[string]string{"z": "1", "a": "2"}, Text: "é ", Upper: "y",
	}}
	v1, err := json.Marshal(value)
	if err != nil {
		t.Fatal(err)
	}
	if got := encodeString(t, value); got != string(v1) {
		t.Fatalf("v2 = %s\nv1 = %s", got, v1)
	}
}

func TestEncodeResult_AckResultsKeepTheirWireShape(t *testing.T) {
	cases := map[string]any{
		`{"ok":true}`:       OKResult{OK: true},
		`{"output":"done"}`: GitOutputResult{Output: "done"},
		`{"tracked":true}`:  GitTrackResult{Tracked: true},
		`{"unstaged":true}`: GitUnstageResult{Unstaged: true},
		`{"reverted":true}`: GitRevertResult{Reverted: true},
		`{"renamed":true}`:  GitRenameBranchResult{Renamed: true},
		`{"removed":true}`:  GitRemovedResult{Removed: true},
		`{"created":true}`:  GitWorktreeCreateResult{Created: true},
	}
	for want, value := range cases {
		if got := encodeString(t, value); got != want {
			t.Errorf("%T = %s, want %s", value, got, want)
		}
	}
}

package ocu

import "testing"

func TestParsePermissions(t *testing.T) {
	report := "Permissions: accessibility=granted, screenRecording=denied\nLocked Use: stage=not-installed\n"
	got := parsePermissions(report)
	want := Permissions{Accessibility: "granted", ScreenRecording: "denied"}
	if got != want {
		t.Fatalf("parsePermissions = %+v, want %+v", got, want)
	}
	if got := parsePermissions("Open Computer Use: ok\n"); got != (Permissions{}) {
		t.Fatalf("parsePermissions without the line = %+v, want zero", got)
	}
}

package claude

import (
	"os"
	"path/filepath"
	"testing"
	"time"

	"yishan/apps/cli/internal/subscriptionusage"
)

const statusLineInputWithLimits = `{"session_id":"s1","cwd":"/work",
"rate_limits":{"five_hour":{"used_percentage":42,"resets_at":1796687483},
"seven_day":{"utilization":18.5,"resets_at":"2026-12-15T02:00:00Z"}}}`

func TestParseStatusLine(t *testing.T) {
	tests := []struct {
		name  string
		input string
		want  []subscriptionusage.Window
	}{
		{
			name:  "both windows",
			input: statusLineInputWithLimits,
			want: []subscriptionusage.Window{
				{
					Kind:            subscriptionusage.WindowSession,
					UsedPercent:     42,
					DurationMinutes: subscriptionusage.SessionWindowMinutes,
					ResetsAt:        subscriptionusage.FormatTime(time.Unix(1796687483, 0)),
				},
				{
					Kind:            subscriptionusage.WindowWeekly,
					UsedPercent:     18.5,
					DurationMinutes: subscriptionusage.WeeklyWindowMinutes,
					ResetsAt:        "2026-12-15T02:00:00Z",
				},
			},
		},
		{name: "no rate limits", input: `{"session_id":"s1"}`},
		{name: "window without usage", input: `{"rate_limits":{"five_hour":{"resets_at":1}}}`},
		{name: "not json", input: `five hours`},
	}
	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			windows, ok := parseStatusLine([]byte(test.input))
			if ok != (len(test.want) > 0) || len(windows) != len(test.want) {
				t.Fatalf("parseStatusLine = %+v, %v; want %+v", windows, ok, test.want)
			}
			for i := range test.want {
				if windows[i] != test.want[i] {
					t.Errorf("window %d = %+v, want %+v", i, windows[i], test.want[i])
				}
			}
		})
	}
}

func TestFeed_ReadsOnlyChanges(t *testing.T) {
	path := filepath.Join(t.TempDir(), StatusLineFileName)
	feed := NewFeed(path)

	if _, ok, err := feed.Next(); ok || err != nil {
		t.Fatalf("missing file: ok=%v err=%v, want no reading", ok, err)
	}
	if err := os.WriteFile(path, []byte(statusLineInputWithLimits), 0o600); err != nil {
		t.Fatal(err)
	}
	reading, ok, err := feed.Next()
	if err != nil || !ok {
		t.Fatalf("first read: ok=%v err=%v", ok, err)
	}
	if reading.Family != subscriptionusage.FamilyAnthropic ||
		reading.Source != subscriptionusage.SourceClaudeStatusLine ||
		len(reading.Windows) != 2 {
		t.Errorf("reading = %+v", reading)
	}
	if _, ok, _ := feed.Next(); ok {
		t.Error("an unchanged file was read again")
	}
}

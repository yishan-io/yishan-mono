package claudestream

import (
	"bufio"
	"encoding/json"
	"fmt"
	"os"
	"strings"
	"testing"
)

// The test binary doubles as a fake `claude`: with fakeFixtureEnv set it
// replays that fixture's received lines, segment by segment, as the session
// writes the matching input.
const (
	fakeFixtureEnv = "CLAUDESTREAM_FAKE_FIXTURE"
	fakeArgsEnv    = "CLAUDESTREAM_FAKE_ARGS"
	fakeCrashEnv   = "CLAUDESTREAM_FAKE_CRASH"
)

func TestMain(m *testing.M) {
	if fixture := os.Getenv(fakeFixtureEnv); fixture != "" {
		os.Exit(runFakeClaude(fixture))
	}
	os.Exit(m.Run())
}

// segment is what the CLI answered to one input line.
type segment struct {
	send string            // marker of the input
	recv []json.RawMessage // the lines it answered with
}

func fakeSegments(path string) ([]segment, error) {
	data, err := os.ReadFile(path)
	if err != nil {
		return nil, err
	}
	var out []segment
	for _, raw := range strings.Split(strings.TrimSpace(string(data)), "\n") {
		var l fixtureLine
		var msg fixtureMsg
		if json.Unmarshal([]byte(raw), &l) != nil || json.Unmarshal(l.Msg, &msg) != nil {
			return nil, fmt.Errorf("bad fixture line %q", raw)
		}
		if l.Dir == "send" {
			out = append(out, segment{send: msg.marker("send")})
			continue
		}
		if len(out) > 0 {
			out[len(out)-1].recv = append(out[len(out)-1].recv, l.Msg)
		}
	}
	return out, nil
}

func runFakeClaude(fixture string) int {
	if path := os.Getenv(fakeArgsEnv); path != "" {
		_ = os.WriteFile(path, []byte(strings.Join(os.Args[1:], " ")), 0o600)
	}
	segments, err := fakeSegments(fixture)
	if err != nil {
		fmt.Fprintln(os.Stderr, err)
		return 2
	}
	in := bufio.NewScanner(os.Stdin)
	in.Buffer(make([]byte, 0, 1<<20), 1<<24)
	next := 0
	for in.Scan() {
		var msg fixtureMsg
		var input struct {
			RequestID string `json:"request_id"`
		}
		_ = json.Unmarshal(in.Bytes(), &msg)
		_ = json.Unmarshal(in.Bytes(), &input)
		marker := msg.marker("send")
		if marker == "send user" && os.Getenv(fakeCrashEnv) != "" {
			fmt.Println(`{"type":"system","subtype":"init","model":"claude-haiku-5-5"}`)
			fmt.Fprintln(os.Stderr, "fake claude: boom")
			return 3
		}
		for next < len(segments) && segments[next].send != marker {
			next++ // skip inputs the session does not send, such as permission answers
		}
		if next == len(segments) {
			continue
		}
		replay(segments[next].recv, input.RequestID)
		next++
	}
	return 0
}

// replay writes the lines, giving the first control response the request's id.
func replay(lines []json.RawMessage, requestID string) {
	out := bufio.NewWriter(os.Stdout)
	defer out.Flush()
	answered := false
	for _, raw := range lines {
		var msg fixtureMsg
		_ = json.Unmarshal(raw, &msg)
		if msg.Type == "control_response" && !answered && requestID != "" {
			answered = true
			raw = withRequestID(raw, requestID)
		}
		if msg.Type == "control_request" {
			continue // the CLI's own asks need an answer this fake does not wait for
		}
		_, _ = out.Write(append(raw, '\n'))
	}
}

func withRequestID(raw json.RawMessage, id string) json.RawMessage {
	var envelope map[string]any
	if json.Unmarshal(raw, &envelope) != nil {
		return raw
	}
	if response, ok := envelope["response"].(map[string]any); ok {
		response["request_id"] = id
	}
	out, _ := json.Marshal(envelope)
	return out
}

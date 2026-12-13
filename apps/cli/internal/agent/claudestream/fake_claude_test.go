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
	// fakeAnswersEnv names a file that gets every control_response and
	// control_cancel_request the session writes, one per line.
	fakeAnswersEnv = "CLAUDESTREAM_FAKE_ANSWERS"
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
		if marker == "send control_response" || marker == "send control_cancel_request" {
			recordAnswer(in.Bytes())
		}
		if marker == "send user" && os.Getenv(fakeCrashEnv) != "" {
			fmt.Println(`{"type":"system","subtype":"init","model":"claude-haiku-5-5"}`)
			fmt.Fprintln(os.Stderr, "fake claude: boom")
			return 3
		}
		found := next
		for found < len(segments) && segments[found].send != marker {
			found++ // skip inputs the session does not send, such as permission answers
		}
		if found == len(segments) {
			if msg.Type == "control_request" {
				// A request the fixture did not record, such as get_settings: answer it empty.
				fmt.Printf(`{"type":"control_response","response":{"subtype":"success","request_id":%q}}`+"\n",
					input.RequestID)
			}
			continue
		}
		replay(segments[found].recv, input.RequestID)
		next = found + 1
	}
	return 0
}

func recordAnswer(raw []byte) {
	path := os.Getenv(fakeAnswersEnv)
	if path == "" {
		return
	}
	file, err := os.OpenFile(path, os.O_APPEND|os.O_CREATE|os.O_WRONLY, 0o600)
	if err != nil {
		return
	}
	defer file.Close()
	_, _ = file.Write(append(append([]byte(nil), raw...), '\n'))
}

// replay writes the lines, giving the first control response the request's
// id. The CLI's own control requests (can_use_tool) go out as recorded; the
// segment of the session's answer replays what followed.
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

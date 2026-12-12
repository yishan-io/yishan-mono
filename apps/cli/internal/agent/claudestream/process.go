package claudestream

import (
	"bufio"
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os/exec"
	"strconv"
	"sync"
	"sync/atomic"
	"time"

	"yishan/apps/cli/internal/platform/shellenv"
)

const (
	// maxLineBytes bounds one stdout line; a longer one is dropped.
	maxLineBytes = 64 << 20
	// stderrTailBytes is how much of stderr a crash reports.
	stderrTailBytes = 4 << 10
	// lineQueue is how many stdout lines wait for the session.
	lineQueue = 1024
)

// errProcessExited reports a control request whose process ended first.
var errProcessExited = errors.New("claude process exited")

// controlError is a control request the CLI refused.
type controlError struct {
	code    string // the CLI's error code; empty for most refusals
	message string
}

func (e *controlError) Error() string { return "claude control request failed: " + e.message }

// spawn is one `claude` stream-json process.
type spawn struct {
	Binary string
	Args   []string
	Env    []string
	CWD    string
}

// processHandlers receive what the process writes. They run on the reader
// goroutine, one line at a time.
type processHandlers struct {
	// line gets every line except control responses, which answer request.
	line func(raw []byte)
	// exited is told once, after the last line, with the stderr tail.
	exited func(err error, stderr string)
}

// process drives one `claude` process: lines to its stdin, lines from its
// stdout, control requests matched to their responses by id.
type process struct {
	cmd     *exec.Cmd
	stdin   io.WriteCloser
	stdout  io.Reader
	writeMu sync.Mutex
	stderr  *tailBuffer

	nextID  atomic.Uint64
	mu      sync.Mutex
	pending map[string]chan controlReply
	exited  bool

	done chan struct{} // closed once the process exited and stdout drained
}

func startProcess(spec spawn) (*process, error) {
	cmd := exec.Command(spec.Binary, spec.Args...) //nolint:gosec // the resolved claude binary
	cmd.Dir, cmd.Env = spec.CWD, spec.Env
	shellenv.DetachFromTerminal(cmd)
	stdin, err := cmd.StdinPipe()
	if err != nil {
		return nil, fmt.Errorf("claude stdin: %w", err)
	}
	stdout, err := cmd.StdoutPipe()
	if err != nil {
		return nil, fmt.Errorf("claude stdout: %w", err)
	}
	p := &process{cmd: cmd, stdin: stdin, stderr: &tailBuffer{limit: stderrTailBytes},
		pending: map[string]chan controlReply{}, done: make(chan struct{})}
	cmd.Stderr = p.stderr
	if err := cmd.Start(); err != nil {
		return nil, fmt.Errorf("start claude: %w", err)
	}
	p.stdout = stdout
	return p, nil
}

// serve starts delivering the process's output to handlers.
func (p *process) serve(handlers processHandlers) {
	go p.read(p.stdout, handlers)
}

// read delivers stdout lines until the process closes it, then waits for it.
// Lines go through a queue, so a slow handler never holds up a control
// response the handshake waits for.
func (p *process) read(stdout io.Reader, handlers processHandlers) {
	lines := make(chan []byte, lineQueue)
	pumped := make(chan struct{})
	go func() {
		defer close(pumped)
		for raw := range lines {
			handlers.line(raw)
		}
	}()
	reader := bufio.NewReaderSize(stdout, 256<<10)
	for {
		raw, err := readLine(reader)
		if len(raw) > 0 && !p.answer(raw) {
			lines <- raw
		}
		if err != nil {
			break
		}
	}
	close(lines)
	waitErr := p.cmd.Wait()
	p.mu.Lock()
	p.exited = true
	for id, ch := range p.pending {
		close(ch)
		delete(p.pending, id)
	}
	p.mu.Unlock()
	<-pumped
	close(p.done)
	handlers.exited(waitErr, p.stderr.String())
}

// readLine reads one line, dropping one longer than maxLineBytes.
func readLine(reader *bufio.Reader) ([]byte, error) {
	var buf []byte
	for {
		chunk, err := reader.ReadSlice('\n')
		if len(buf)+len(chunk) <= maxLineBytes {
			buf = append(buf, chunk...)
		} else {
			buf = buf[:0:0] // too long: keep reading to its end, return nothing
		}
		if errors.Is(err, bufio.ErrBufferFull) {
			continue
		}
		return buf, err
	}
}

// answer delivers a control response to its request; other lines report false.
func (p *process) answer(raw []byte) bool {
	if !bytes.Contains(raw, []byte(`"control_response"`)) {
		return false
	}
	var l line
	if json.Unmarshal(raw, &l) != nil || l.Type != "control_response" || l.Response == nil {
		return false
	}
	p.mu.Lock()
	ch, ok := p.pending[l.Response.RequestID]
	delete(p.pending, l.Response.RequestID)
	p.mu.Unlock()
	if ok {
		ch <- *l.Response
	}
	return true
}

// send writes one JSON line to stdin.
func (p *process) send(value any) error {
	body, err := json.Marshal(value)
	if err != nil {
		return fmt.Errorf("encode claude input: %w", err)
	}
	p.writeMu.Lock()
	defer p.writeMu.Unlock()
	if _, err := p.stdin.Write(append(body, '\n')); err != nil {
		return fmt.Errorf("write claude input: %w", err)
	}
	return nil
}

// request sends a control request and waits for its response.
func (p *process) request(ctx context.Context, body any) (json.RawMessage, error) {
	return p.requestThen(ctx, body, func(string) {})
}

// requestCancellable is a request that the CLI stops working on when ctx ends.
func (p *process) requestCancellable(ctx context.Context, body any) (json.RawMessage, error) {
	return p.requestThen(ctx, body, func(id string) {
		_ = p.send(map[string]any{"type": "control_cancel_request", "request_id": id}) // a gone process needs none
	})
}

// requestThen sends a control request and waits for its response; when ctx
// ends first, it calls abandoned with the request's id.
func (p *process) requestThen(
	ctx context.Context, body any, abandoned func(id string),
) (json.RawMessage, error) {
	id := "req_" + strconv.FormatUint(p.nextID.Add(1), 10)
	ch := make(chan controlReply, 1)
	p.mu.Lock()
	if p.exited {
		p.mu.Unlock()
		return nil, errProcessExited
	}
	p.pending[id] = ch
	p.mu.Unlock()
	err := p.send(map[string]any{"type": "control_request", "request_id": id, "request": body})
	if err != nil {
		p.forget(id)
		return nil, err
	}
	select {
	case reply, ok := <-ch:
		if !ok {
			return nil, errProcessExited
		}
		if reply.Subtype == "error" {
			return nil, &controlError{code: reply.ErrorCode, message: reply.Error}
		}
		return reply.Response, nil
	case <-ctx.Done():
		p.forget(id)
		abandoned(id)
		return nil, fmt.Errorf("claude control request: %w", ctx.Err())
	}
}

func (p *process) forget(id string) {
	p.mu.Lock()
	delete(p.pending, id)
	p.mu.Unlock()
}

// respond answers a control request from the CLI.
func (p *process) respond(requestID string, response any) error {
	return p.send(map[string]any{"type": "control_response", "response": map[string]any{
		"subtype": "success", "request_id": requestID, "response": response,
	}})
}

// refuse answers a control request from the CLI with an error.
func (p *process) refuse(requestID, message string) error {
	return p.send(map[string]any{"type": "control_response", "response": map[string]any{
		"subtype": "error", "request_id": requestID, "error": message,
	}})
}

// close ends the process: stdin closes, which ends it cleanly; after grace it
// is killed. It reports whether it had to kill.
func (p *process) close(grace time.Duration) bool {
	p.writeMu.Lock()
	_ = p.stdin.Close()
	p.writeMu.Unlock()
	timer := time.NewTimer(grace)
	defer timer.Stop()
	select {
	case <-p.done:
		return false
	case <-timer.C:
	}
	_ = p.cmd.Process.Kill()
	<-p.done
	return true
}

// tailBuffer keeps the last limit bytes written to it.
type tailBuffer struct {
	mu    sync.Mutex
	limit int
	buf   []byte
}

func (b *tailBuffer) Write(data []byte) (int, error) {
	b.mu.Lock()
	defer b.mu.Unlock()
	b.buf = append(b.buf, data...)
	if over := len(b.buf) - b.limit; over > 0 {
		b.buf = append([]byte(nil), b.buf[over:]...)
	}
	return len(data), nil
}

func (b *tailBuffer) String() string {
	b.mu.Lock()
	defer b.mu.Unlock()
	return string(b.buf)
}

package lsp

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
	"strings"
	"sync"
	"time"
)

// maxStderr bounds the server stderr kept for error messages.
const maxStderr = 64 * 1024

// rpcMessage is any JSON-RPC message a server sends.
type rpcMessage struct {
	ID     json.RawMessage `json:"id,omitempty"`
	Method string          `json:"method,omitempty"`
	Params json.RawMessage `json:"params,omitempty"`
	Result json.RawMessage `json:"result,omitempty"`
	Error  *struct {
		Code    int    `json:"code"`
		Message string `json:"message"`
	} `json:"error,omitempty"`
}

type rpcResult struct {
	result json.RawMessage
	err    error
}

// transport runs one language server process and speaks Content-Length framed
// JSON-RPC with it over stdio. Protocol meaning lives in the client.
type transport struct {
	name    string
	cwd     string
	timeout time.Duration

	// onMessage receives the messages that do not answer one of our requests.
	onMessage func(rpcMessage)
	// onClosed runs when the transport is closed or fails.
	onClosed func()

	cmd     *exec.Cmd
	stdin   io.WriteCloser
	stderr  *stderrBuffer
	writeMu sync.Mutex
	done    chan struct{}

	mu      sync.Mutex
	running bool
	nextID  int64
	pending map[int64]chan rpcResult
}

func newTransport(name, cwd string, timeout time.Duration) *transport {
	return &transport{name: name, cwd: cwd, timeout: timeout, pending: map[int64]chan rpcResult{}, nextID: 1}
}

// stderrBuffer keeps the start of a server's stderr.
type stderrBuffer struct {
	mu  sync.Mutex
	buf bytes.Buffer
}

func (b *stderrBuffer) Write(p []byte) (int, error) {
	b.mu.Lock()
	defer b.mu.Unlock()
	if room := maxStderr - b.buf.Len(); room > 0 {
		b.buf.Write(p[:min(room, len(p))])
	}
	return len(p), nil
}

func (b *stderrBuffer) String() string {
	b.mu.Lock()
	defer b.mu.Unlock()
	return b.buf.String()
}

func (t *transport) stderrSuffix() string {
	if t.stderr == nil {
		return ""
	}
	if text := strings.TrimSpace(t.stderr.String()); text != "" {
		return "\nServer stderr:\n" + text
	}
	return ""
}

func (t *transport) isRunning() bool {
	t.mu.Lock()
	defer t.mu.Unlock()
	return t.running
}

// start resolves the server command and starts the process.
func (t *transport) start(server resolvedServer) error {
	executable := resolveExecutable(server.command, t.cwd, effectivePath(server.env))
	if executable == "" {
		return fmt.Errorf("%s LSP command not found: %s. %s", t.name, server.command, server.missingCommandHint())
	}
	command, args := spawnCommand(executable, server.args)
	cmd := exec.Command(command, args...)
	cmd.Dir, cmd.Env = t.cwd, mergeEnv(server.env)
	cmd.WaitDelay = time.Second
	t.stderr = &stderrBuffer{}
	cmd.Stderr = t.stderr
	isolateProcess(cmd)
	stdin, err := cmd.StdinPipe()
	if err != nil {
		return fmt.Errorf("%s LSP process failed to start: %w", t.name, err)
	}
	stdout, err := cmd.StdoutPipe()
	if err != nil {
		return fmt.Errorf("%s LSP process failed to start: %w", t.name, err)
	}
	if err := cmd.Start(); err != nil {
		return fmt.Errorf("%s LSP process failed to start: %w", t.name, err)
	}
	t.cmd, t.stdin, t.done = cmd, stdin, make(chan struct{})
	t.mu.Lock()
	t.running = true
	t.mu.Unlock()
	go t.readLoop(stdout)
	return nil
}

// readLoop reads framed messages until stdout closes, then reaps the process.
// It is the only goroutine of a transport and ends with the process.
func (t *transport) readLoop(stdout io.Reader) {
	defer close(t.done)
	if err := t.consume(bufio.NewReader(stdout)); !errors.Is(err, io.EOF) {
		t.fail(fmt.Sprintf("%s LSP server sent invalid JSON-RPC data: %s.%s", t.name, err, t.stderrSuffix()))
	}
	_ = t.cmd.Wait()
	t.mu.Lock()
	wasRunning := t.running
	t.running = false
	t.mu.Unlock()
	if wasRunning {
		reason := t.cmd.ProcessState.String()
		t.rejectPending(func(id int64) string {
			return fmt.Sprintf("%s LSP server exited before response %d (%s).%s", t.name, id, reason, t.stderrSuffix())
		})
	}
}

// consume parses messages from the server until the stream ends or breaks.
func (t *transport) consume(reader *bufio.Reader) error {
	for {
		length, err := readHeaders(reader)
		if err != nil {
			return err
		}
		body := make([]byte, length)
		if _, err := io.ReadFull(reader, body); err != nil {
			return err
		}
		var message rpcMessage
		if err := json.Unmarshal(body, &message); err != nil {
			return err
		}
		t.handle(message)
	}
}

// readHeaders reads one header block and returns the body length.
func readHeaders(reader *bufio.Reader) (int, error) {
	length := -1
	var header strings.Builder
	for {
		line, err := reader.ReadString('\n')
		if err != nil {
			return 0, err
		}
		header.WriteString(line)
		trimmed := strings.TrimRight(line, "\r\n")
		if trimmed == "" {
			break
		}
		if name, value, ok := strings.Cut(
			trimmed,
			":",
		); ok &&
			strings.EqualFold(strings.TrimSpace(name), "Content-Length") {
			if length, err = strconv.Atoi(strings.TrimSpace(value)); err != nil {
				length = -1
			}
		}
	}
	if length < 0 {
		return 0, modelError("Invalid LSP response header: %s", strings.TrimSpace(header.String()))
	}
	return length, nil
}

// handle routes a message: responses resolve their request, the rest goes on.
func (t *transport) handle(message rpcMessage) {
	if len(message.ID) == 0 || message.Method != "" {
		if t.onMessage != nil {
			t.onMessage(message)
		}
		return
	}
	id, err := strconv.ParseInt(string(message.ID), 10, 64)
	if err != nil {
		return
	}
	t.mu.Lock()
	ch, ok := t.pending[id]
	delete(t.pending, id)
	t.mu.Unlock()
	if !ok {
		return
	}
	if message.Error != nil {
		ch <- rpcResult{err: fmt.Errorf("%s LSP error: %s", t.name, message.Error.Message)}
		return
	}
	ch <- rpcResult{result: message.Result}
}

// request sends a request and waits for its response, the timeout or ctx.
func (t *transport) request(ctx context.Context, method string, params any) (json.RawMessage, error) {
	ch := make(chan rpcResult, 1)
	t.mu.Lock()
	id := t.nextID
	t.nextID++
	t.pending[id] = ch
	t.mu.Unlock()
	if err := t.send(map[string]any{"jsonrpc": "2.0", "id": id, "method": method, "params": params}); err != nil {
		t.removePending(id)
		return nil, err
	}
	timer := time.NewTimer(t.timeout)
	defer timer.Stop()
	select {
	case result := <-ch:
		return result.result, result.err
	case <-timer.C:
		t.removePending(id)
		return nil, fmt.Errorf("%s LSP request timed out: %s.%s", t.name, method, t.stderrSuffix())
	case <-ctx.Done():
		t.removePending(id)
		return nil, modelError("%s LSP request aborted.", t.name)
	}
}

func (t *transport) removePending(id int64) {
	t.mu.Lock()
	delete(t.pending, id)
	t.mu.Unlock()
}

// notify sends a notification; nil params are left out.
func (t *transport) notify(method string, params any) error {
	message := map[string]any{"jsonrpc": "2.0", "method": method}
	if params != nil {
		message["params"] = params
	}
	return t.send(message)
}

// respond answers a server-to-client request.
func (t *transport) respond(id json.RawMessage, result any) {
	_ = t.send(map[string]any{"jsonrpc": "2.0", "id": id, "result": result})
}

// respondError answers a server-to-client request with an error.
func (t *transport) respondError(id json.RawMessage, code int, message string) {
	_ = t.send(map[string]any{"jsonrpc": "2.0", "id": id, "error": map[string]any{"code": code, "message": message}})
}

func (t *transport) send(message map[string]any) error {
	if !t.isRunning() {
		return modelError("%s LSP server is not running.", t.name)
	}
	body, err := json.Marshal(message)
	if err != nil {
		return fmt.Errorf("encode LSP message: %w", err)
	}
	t.writeMu.Lock()
	_, err = fmt.Fprintf(t.stdin, "Content-Length: %d\r\n\r\n%s", len(body), body)
	t.writeMu.Unlock()
	if err != nil {
		text := fmt.Sprintf("%s LSP stdin write failed: %s.%s", t.name, err, t.stderrSuffix())
		t.fail(text)
		return errors.New(text)
	}
	return nil
}

func (t *transport) rejectPending(message func(id int64) string) {
	t.mu.Lock()
	pending := t.pending
	t.pending = map[int64]chan rpcResult{}
	t.mu.Unlock()
	for id, ch := range pending {
		ch <- rpcResult{err: errors.New(message(id))}
	}
}

// fail rejects pending requests with a fatal message and stops the server.
func (t *transport) fail(message string) {
	t.rejectPending(func(int64) string { return message })
	t.stop()
	if t.onClosed != nil {
		t.onClosed()
	}
}

// stop marks the transport as not running and kills the server's process tree.
func (t *transport) stop() {
	t.mu.Lock()
	wasRunning := t.running
	t.running = false
	t.mu.Unlock()
	if wasRunning {
		killProcessTree(t.cmd)
	}
}

// close rejects pending requests, kills the server and its helpers, waits for
// the process to be reaped and tells the protocol layer. Safe to call twice.
func (t *transport) close() {
	t.rejectPending(func(int64) string { return t.name + " LSP request cancelled." })
	t.stop()
	if t.done != nil {
		select {
		case <-t.done:
		case <-time.After(3 * time.Second):
		}
	}
	if t.onClosed != nil {
		t.onClosed()
	}
}

package lsp

import (
	"context"
	"fmt"
	"os"
	"path/filepath"
	"sync"
	"time"
)

// defaultFileLimit caps the files opened per server in one diagnostics call.
const defaultFileLimit = 50

// runDetails is the structured outcome of one server's diagnostics run.
type runDetails struct {
	Root    string            `json:"root"`
	Command commandDetails    `json:"command"`
	Files   []diagnosticEntry `json:"files"`
	Summary summary           `json:"summary"`
}

func commandOf(server resolvedServer) commandDetails {
	args := server.args
	if args == nil {
		args = []string{}
	}
	return commandDetails{Command: server.command, Args: args}
}

func abortedError(server resolvedServer) error {
	return modelError("%s LSP request aborted.", server.name)
}

// startServer starts a server for one tool call and finishes the handshake.
// The caller must call the returned stop function, which shuts the server down.
func startServer(
	ctx context.Context, server resolvedServer, root string, timeout time.Duration,
) (*client, func(), error) {
	c := newClient(server, root, timeout)
	cancel := context.AfterFunc(ctx, c.close)
	stop := func() {
		cancel()
		c.shutdown(ctx)
	}
	if ctx.Err() != nil {
		return nil, stop, abortedError(server)
	}
	if err := c.start(); err != nil {
		return nil, stop, err
	}
	if err := c.initialize(ctx, root); err != nil {
		return nil, stop, err
	}
	return c, stop, nil
}

// runDiagnostics collects one server's diagnostics for the files. The server
// lives only for this call.
func runDiagnostics(
	ctx context.Context, server resolvedServer, root string, files []string, timeout time.Duration,
) (string, runDetails, error) {
	if len(files) == 0 {
		details := runDetails{Root: root, Command: commandOf(server), Files: []diagnosticEntry{}}
		return server.name + " LSP found no supported files to check.", details, nil
	}
	c, stop, err := startServer(ctx, server, root, timeout)
	defer stop()
	if err != nil {
		return "", runDetails{}, err
	}
	entries, err := openAndCollect(ctx, c, server, root, files)
	if err != nil {
		return "", runDetails{}, err
	}
	details := runDetails{
		Root: root, Command: commandOf(server), Files: entries, Summary: summarize(entries),
	}
	return formatDiagnostics(server, entries), details, nil
}

// openAndCollect opens every file first (a push server may answer all of them
// in one batch), then waits for each file's diagnostics concurrently.
func openAndCollect(
	ctx context.Context, c *client, server resolvedServer, root string, files []string,
) ([]diagnosticEntry, error) {
	entries := make([]diagnosticEntry, 0, len(files))
	defer func() {
		for _, entry := range entries {
			c.didClose(entry.URI)
		}
	}()
	for _, file := range files {
		if ctx.Err() != nil {
			return nil, abortedError(server)
		}
		text, err := os.ReadFile(file)
		if err != nil {
			return nil, fmt.Errorf("read %s: %w", file, err)
		}
		uri := fileURI(file)
		if err := c.didOpen(uri, string(text), server.languageID(file)); err != nil {
			return nil, err
		}
		entries = append(entries, diagnosticEntry{Path: relativeTo(root, file), URI: uri})
	}
	return entries, collectConcurrently(ctx, c, entries)
}

// collectConcurrently fills each entry's diagnostics. Every goroutine ends
// when its diagnostics arrive, time out, fail, or ctx is cancelled.
func collectConcurrently(ctx context.Context, c *client, entries []diagnosticEntry) error {
	ctx, cancel := context.WithCancel(ctx)
	defer cancel()
	var wg sync.WaitGroup
	var once sync.Once
	var firstErr error
	for i := range entries {
		wg.Add(1)
		go func() {
			defer wg.Done()
			diagnostics, err := c.diagnostics(ctx, entries[i].URI)
			if err != nil {
				once.Do(func() { firstErr = err; cancel() })
				return
			}
			if diagnostics == nil {
				diagnostics = []diagnostic{}
			}
			entries[i].Diagnostics = diagnostics
		}()
	}
	wg.Wait()
	return firstErr
}

// relativeTo gives a path relative to root, or the path itself when that is empty.
func relativeTo(root, file string) string {
	if relative, err := filepath.Rel(root, file); err == nil && relative != "" {
		return relative
	}
	return file
}

func summarize(entries []diagnosticEntry) summary {
	total := 0
	for _, entry := range entries {
		total += len(entry.Diagnostics)
	}
	return summary{Files: len(entries), Diagnostics: total}
}

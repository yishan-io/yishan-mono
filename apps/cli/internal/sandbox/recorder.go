package sandbox

import (
	"bufio"
	"context"
	"io"
	"os/exec"
	"path/filepath"
	"sync"
	"time"

	"github.com/rs/zerolog/log"
)

const (
	// flushInterval is how often read events are saved.
	flushInterval = 2 * time.Second
	// lingerAfterExit keeps a finished process's tag, for events the system
	// log delivers late.
	lingerAfterExit = 5 * time.Second
	// readerStartTimeout bounds the wait for the log reader before a start.
	readerStartTimeout = 2 * time.Second
	// readerRestartDelay separates restarts of a log reader that ended.
	readerRestartDelay = 5 * time.Second
	// maxPendingWrites bounds the groups kept between two flushes.
	maxPendingWrites = 1000
	// maxLogLine is more than one ndjson entry with the longest path.
	maxLogLine = 1 << 20
)

// tracked is one sandboxed process.
type tracked struct {
	owner       Owner
	fileName    string // of the executable, as the kernel reports it
	programName string
}

// writeKey groups writes between two flushes, as the store does.
type writeKey struct {
	sessionID, folder, program string
	blocked                    bool
}

// recorder reads the sandbox events from the system log while sandboxed
// processes run. The kernel drops events when many programs report at once,
// so the record is not complete; blocking does not depend on it.
type recorder struct {
	store     Store
	onBlocked func(WritesBlocked)

	mu      sync.Mutex
	closed  bool
	tags    map[string]tracked
	pending map[writeKey]Write
	// reader is the running log reader; nil while no tag is tracked.
	reader *logReader

	flushMu sync.Mutex // one flush at a time, so List sees every earlier one
}

// logReader is one run of the reader goroutine.
type logReader struct {
	cancel context.CancelFunc
	ready  chan struct{} // closed when the log sends events, or cannot
	done   chan struct{}
}

func newRecorder(store Store, onBlocked func(WritesBlocked)) *recorder {
	return &recorder{store: store, onBlocked: onBlocked, tags: map[string]tracked{}, pending: map[writeKey]Write{}}
}

// track records the writes reported with tag as the launch's, until the
// returned release. It waits shortly for the log reader, so early writes are
// seen.
func (r *recorder) track(ctx context.Context, tag string, launch Launch) (release func()) {
	source := tracked{owner: launch.Owner, fileName: filepath.Base(launch.Binary), programName: launch.ProgramName}
	if real, err := filepath.EvalSymlinks(launch.Binary); err == nil {
		source.fileName = filepath.Base(real)
	}
	if source.programName == "" {
		source.programName = source.fileName
	}
	r.mu.Lock()
	if r.store == nil || r.closed {
		r.mu.Unlock()
		return func() {}
	}
	r.tags[tag] = source
	if r.reader == nil {
		r.reader = r.startReader()
	}
	reader := r.reader
	r.mu.Unlock()
	timer := time.NewTimer(readerStartTimeout)
	defer timer.Stop()
	select {
	case <-reader.ready:
	case <-timer.C:
	case <-ctx.Done():
	}
	var once sync.Once
	return func() { once.Do(func() { time.AfterFunc(lingerAfterExit, func() { r.untrack(tag) }) }) }
}

// untrack forgets a tag, and stops the reader with the last one.
func (r *recorder) untrack(tag string) {
	r.mu.Lock()
	defer r.mu.Unlock()
	delete(r.tags, tag)
	if len(r.tags) == 0 && r.reader != nil {
		r.reader.cancel()
		r.reader = nil
	}
}

// close stops the reader and saves what it read.
func (r *recorder) close() {
	r.mu.Lock()
	r.closed = true
	reader := r.reader
	r.reader = nil
	r.mu.Unlock()
	if reader != nil {
		reader.cancel()
		<-reader.done
	}
	r.flush(context.Background())
}

func (r *recorder) startReader() *logReader {
	ctx, cancel := context.WithCancel(context.Background())
	reader := &logReader{cancel: cancel, ready: make(chan struct{}), done: make(chan struct{})}
	go r.run(ctx, reader)
	return reader
}

// run reads the log until ctx ends, restarting a reader that ended early.
func (r *recorder) run(ctx context.Context, reader *logReader) {
	defer close(reader.done)
	var flushing sync.WaitGroup
	flushing.Go(func() { r.flushEvery(ctx) })
	defer flushing.Wait()
	var once sync.Once
	ready := func() { once.Do(func() { close(reader.ready) }) }
	for {
		err := readLog(ctx, ready, r.handle)
		ready()
		if ctx.Err() != nil {
			return
		}
		log.Warn().Err(err).Msg("sandbox: the system log reader ended")
		select {
		case <-ctx.Done():
			return
		case <-time.After(readerRestartDelay):
		}
	}
}

// readLog follows the system log's sandbox events. The log prints a header
// line once it listens.
func readLog(ctx context.Context, ready func(), handle func(line []byte)) error {
	cmd := exec.CommandContext(ctx, "/usr/bin/log", "stream", "--style", "ndjson", "--predicate",
		`sender == "Sandbox" AND eventMessage CONTAINS "`+tagPrefix+`"`)
	stdout, err := cmd.StdoutPipe()
	if err != nil {
		return err
	}
	if err := cmd.Start(); err != nil {
		return err
	}
	lines := bufio.NewScanner(stdout)
	lines.Buffer(nil, maxLogLine)
	for lines.Scan() {
		ready()
		handle(lines.Bytes())
	}
	if lines.Err() != nil { // keep the pipe empty, or Wait never returns
		_, _ = io.Copy(io.Discard, stdout)
	}
	return cmd.Wait()
}

// handle notes one log line; lines of another daemon's sandboxes are ignored.
func (r *recorder) handle(line []byte) {
	found, ok := parseLogLine(line)
	if !ok {
		return
	}
	r.mu.Lock()
	defer r.mu.Unlock()
	source, ok := r.tags[found.tag]
	if !ok {
		return
	}
	write := found.toWrite(source)
	key := writeKey{write.SessionID, write.Folder, write.Program, write.Blocked}
	earlier, isKnown := r.pending[key]
	if !isKnown && len(r.pending) >= maxPendingWrites {
		return
	}
	write.Count += earlier.Count
	write.LastAt = time.Now().UTC()
	r.pending[key] = write
}

func (r *recorder) flushEvery(ctx context.Context) {
	ticker := time.NewTicker(flushInterval)
	defer ticker.Stop()
	for {
		select {
		case <-ctx.Done():
			// Detached: the last events are saved although the reader stops.
			r.flush(context.WithoutCancel(ctx))
			return
		case <-ticker.C:
			r.flush(ctx)
		}
	}
}

// flush saves the pending writes.
func (r *recorder) flush(ctx context.Context) {
	r.flushMu.Lock()
	defer r.flushMu.Unlock()
	r.mu.Lock()
	writes := make([]Write, 0, len(r.pending))
	for _, write := range r.pending {
		writes = append(writes, write)
	}
	clear(r.pending)
	r.mu.Unlock()
	if len(writes) == 0 {
		return
	}
	r.save(ctx, writes)
}

// save stores writes, then tells about the sessions with blocked ones.
func (r *recorder) save(ctx context.Context, writes []Write) {
	if err := r.store.Add(ctx, writes); err != nil {
		log.Warn().Err(err).Int("writes", len(writes)).Msg("sandbox: save recorded writes")
		return
	}
	if r.onBlocked == nil {
		return
	}
	told := map[string]bool{}
	for _, write := range writes {
		if write.Blocked && !told[write.SessionID] {
			told[write.SessionID] = true
			r.onBlocked(WritesBlocked{SessionID: write.SessionID})
		}
	}
}

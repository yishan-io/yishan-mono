package app

import (
	"os"
	"path/filepath"
	"testing"
	"time"
)

func TestNewMemory_OpensDatabaseUnderMemoryDir(t *testing.T) {
	root := t.TempDir()
	lc := &lifecycle{}
	mem := newMemory(Config{DataDir: root}, newStores(openTestDB(t)), &services{}, lc)
	if mem == nil {
		t.Fatal("memory service not built")
	}
	defer lc.Stop()

	if _, err := os.Stat(filepath.Join(root, "memory.db")); !os.IsNotExist(err) {
		t.Fatal("expected no memory.db at the data dir root")
	}
	if _, err := os.Stat(filepath.Join(root, "memory", "memory.db")); err != nil {
		t.Fatalf("expected memory/memory.db to exist: %v", err)
	}
}

// A start step that fails before memory starts must not leave Stop waiting
// on memory goroutines that never ran.
func TestMemoryStopsAfterAFailedStart(t *testing.T) {
	lc := &lifecycle{}
	lc.OnStart("broken", func() error { return os.ErrNotExist })
	st := newStores(openTestDB(t))
	svc := &services{}
	svc.Memory = newMemory(Config{DataDir: t.TempDir()}, st, svc, lc)
	reconcileMemoryOnStart(st, svc, lc)
	indexFileChanges(newInfra(Config{}, lc), state{}, svc.Memory, lc)
	if err := lc.Start(); err == nil {
		t.Fatal("expected the broken start step to fail")
	}

	stopped := make(chan struct{})
	go func() { lc.Stop(); close(stopped) }()
	select {
	case <-stopped:
	case <-time.After(5 * time.Second):
		t.Fatal("Stop is still waiting on memory steps that never started")
	}
}

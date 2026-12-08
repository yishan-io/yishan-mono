package daemonctl

import (
	"errors"
	"net"
	"net/http"
	"net/http/httptest"
	"os"
	"strconv"
	"strings"
	"testing"
	"time"

	daemonruntime "yishan/apps/cli/internal/daemon/runtime"
)

// healthyState serves /healthz with 200 and returns a state that points at
// it, recorded for this (live) test process.
func healthyState(t *testing.T) daemonruntime.State {
	t.Helper()
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusOK)
	}))
	t.Cleanup(server.Close)
	host, portString, err := net.SplitHostPort(strings.TrimPrefix(server.URL, "http://"))
	if err != nil {
		t.Fatal(err)
	}
	port, err := strconv.Atoi(portString)
	if err != nil {
		t.Fatal(err)
	}
	return daemonruntime.State{PID: os.Getpid(), Host: host, Port: port}
}

func runningChild() *daemonChild {
	return &daemonChild{pid: os.Getpid(), exited: make(chan struct{})}
}

func exitedChild() *daemonChild {
	exited := make(chan struct{})
	close(exited)
	return &daemonChild{pid: 999999, exited: exited}
}

// A first boot that is slower than the old 5s budget is still adopted.
func TestWaitForChildReadyAdoptsSlowChild(t *testing.T) {
	statePath := useTestHome(t)
	want := healthyState(t)
	go func() {
		time.Sleep(600 * time.Millisecond)
		_ = daemonruntime.SaveState(statePath, want) // the test fails below if this is lost
	}()

	got, err := waitForChildReady(statePath, runningChild(), 5*time.Second)
	if err != nil {
		t.Fatalf("waitForChildReady: %v", err)
	}
	if got.PID != want.PID || got.Port != want.Port {
		t.Fatalf("state = %+v, want %+v", got, want)
	}
}

func TestWaitForChildReadyReportsExitedChildPromptly(t *testing.T) {
	statePath := useTestHome(t)
	began := time.Now()
	_, err := waitForChildReady(statePath, exitedChild(), DefaultReadyTimeout)
	if !errors.Is(err, errChildExited) {
		t.Fatalf("err = %v, want errChildExited", err)
	}
	if elapsed := time.Since(began); elapsed > time.Second {
		t.Fatalf("took %s to notice the exited child", elapsed)
	}
}

// A child that exits because another daemon won the lock adopts that daemon.
func TestWaitForChildReadyAdoptsWinnerAfterChildExit(t *testing.T) {
	statePath := useTestHome(t)
	want := healthyState(t)
	if err := daemonruntime.SaveState(statePath, want); err != nil {
		t.Fatal(err)
	}
	got, err := waitForChildReady(statePath, exitedChild(), time.Second)
	if err != nil || got.Port != want.Port {
		t.Fatalf("waitForChildReady = %+v, %v; want port %d", got, err, want.Port)
	}
}

func TestWaitForChildReadyTimesOutWhileChildRuns(t *testing.T) {
	statePath := useTestHome(t)
	_, err := waitForChildReady(statePath, runningChild(), 400*time.Millisecond)
	if !errors.Is(err, errReadyTimeout) {
		t.Fatalf("err = %v, want errReadyTimeout", err)
	}
}

func TestSpawnUntilReady(t *testing.T) {
	tests := []struct {
		name       string
		spawnErr   error
		holdLock   bool
		wantErr    error
		wantCalls  int
		wantAdopts bool
	}{
		{name: "ready child is returned", wantCalls: 1},
		{
			name:      "slow child is left running, not replaced or respawned",
			spawnErr:  errReadyTimeout,
			wantErr:   errReadyTimeout,
			wantCalls: 1,
		},
		{
			name:      "exited child with no lock holder fails",
			spawnErr:  errChildExited,
			wantErr:   errChildExited,
			wantCalls: 1,
		},
		{
			name:       "exited child adopts the healthy lock holder",
			spawnErr:   errChildExited,
			holdLock:   true,
			wantCalls:  1,
			wantAdopts: true,
		},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			statePath := useTestHome(t)
			lockPath := daemonruntime.LockFilePathForState(statePath)
			holder := healthyState(t)
			if tt.holdLock {
				lock, err := daemonruntime.AcquireLock(lockPath)
				if err != nil {
					t.Fatal(err)
				}
				t.Cleanup(lock.Release)
				if err := daemonruntime.SaveState(statePath, holder); err != nil {
					t.Fatal(err)
				}
			}
			spawned := daemonruntime.State{PID: 42, Host: "127.0.0.1", Port: 1}
			calls := 0
			spawn := func() (daemonruntime.State, error) {
				calls++
				if tt.spawnErr != nil {
					return daemonruntime.State{}, tt.spawnErr
				}
				return spawned, nil
			}

			got, err := spawnUntilReady(spawn, lockPath, statePath)
			if !errors.Is(err, tt.wantErr) || (tt.wantErr == nil && err != nil) {
				t.Fatalf("err = %v, want %v", err, tt.wantErr)
			}
			if calls != tt.wantCalls {
				t.Fatalf("spawn calls = %d, want %d", calls, tt.wantCalls)
			}
			if tt.wantAdopts && got.Port != holder.Port {
				t.Fatalf("state = %+v, want adopted holder %+v", got, holder)
			}
			if tt.wantErr == nil && !tt.wantAdopts && got != spawned {
				t.Fatalf("state = %+v, want spawned %+v", got, spawned)
			}
		})
	}
}

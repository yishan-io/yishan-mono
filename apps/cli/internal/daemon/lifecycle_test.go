package daemon

import (
	"errors"
	"reflect"
	"testing"
)

func TestLifecycle_StartsInOrderAndStopsInReverseOnce(t *testing.T) {
	var calls []string
	record := func(name string) func() { return func() { calls = append(calls, name) } }
	lc := &lifecycle{}
	lc.OnStart("first", func() error { record("start first")(); return nil })
	lc.OnStop(record("stop first"))
	lc.OnStart("second", func() error { record("start second")(); return nil })
	lc.OnStop(record("stop second"))
	if err := lc.Start(); err != nil {
		t.Fatalf("Start: %v", err)
	}
	lc.Stop()
	lc.Stop()
	want := []string{"start first", "start second", "stop second", "stop first"}
	if !reflect.DeepEqual(calls, want) {
		t.Fatalf("lifecycle calls = %v, want %v", calls, want)
	}
}

func TestLifecycle_StartStopsAtFirstFailure(t *testing.T) {
	failure := errors.New("boom")
	lc := &lifecycle{}
	lc.OnStart("broken", func() error { return failure })
	lc.OnStart("never", func() error { t.Fatal("start ran after a failed step"); return nil })
	if err := lc.Start(); !errors.Is(err, failure) {
		t.Fatalf("Start error = %v, want %v", err, failure)
	}
}

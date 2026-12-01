package daemon

import (
	"fmt"
	"sync"
)

// lifecycle collects start and stop steps while the app is built. Each
// component registers its own steps next to its constructor, so start runs in
// build order and stop runs in reverse: a component stops before the
// components it depends on.
type lifecycle struct {
	starts   []startStep
	stops    []func()
	stopOnce sync.Once
}

type startStep struct {
	name  string
	start func() error
}

// OnStart registers a start step. A failed step stops Start.
func (l *lifecycle) OnStart(name string, start func() error) {
	l.starts = append(l.starts, startStep{name: name, start: start})
}

// OnStop registers a stop step.
func (l *lifecycle) OnStop(stop func()) {
	l.stops = append(l.stops, stop)
}

// Start runs the start steps in registration order.
func (l *lifecycle) Start() error {
	for _, step := range l.starts {
		if err := step.start(); err != nil {
			return fmt.Errorf("start %s: %w", step.name, err)
		}
	}
	return nil
}

// Stop runs the stop steps in reverse registration order. Only the first call
// runs them; daemon shutdown paths may call it more than once.
func (l *lifecycle) Stop() {
	l.stopOnce.Do(func() {
		for index := len(l.stops) - 1; index >= 0; index-- {
			l.stops[index]()
		}
	})
}

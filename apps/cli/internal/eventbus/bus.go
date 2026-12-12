// Package eventbus is the daemon's in-memory publish/subscribe bus for live
// changes, read by the connected clients and by daemon components. Nothing is
// stored, and a subscriber whose buffer is full misses events. Package
// eventhub is the stored one, which runs automations.
package eventbus

import (
	"sync"
	"sync/atomic"

	"github.com/rs/zerolog/log"
)

type Event struct {
	Topic   string
	Payload any
}

type Bus struct {
	mu          sync.Mutex
	nextID      atomic.Uint64
	subscribers map[uint64]chan Event
}

func New() *Bus {
	return &Bus{subscribers: make(map[uint64]chan Event)}
}

func (b *Bus) Subscribe() (uint64, <-chan Event) {
	id := b.nextID.Add(1)
	events := make(chan Event, 128)

	b.mu.Lock()
	b.subscribers[id] = events
	b.mu.Unlock()

	return id, events
}

func (b *Bus) Unsubscribe(id uint64) {
	b.mu.Lock()
	events, ok := b.subscribers[id]
	if ok {
		delete(b.subscribers, id)
	}
	b.mu.Unlock()

	if ok {
		close(events)
	}
}

func (b *Bus) Publish(event Event) {
	b.mu.Lock()
	defer b.mu.Unlock()

	for id, subscriber := range b.subscribers {
		select {
		case subscriber <- event:
		default:
			log.Warn().
				Uint64("subscriberId", id).
				Str("topic", event.Topic).
				Msg("frontend event subscriber backlog full; dropping event")
		}
	}
}

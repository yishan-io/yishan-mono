package relay

import (
	"context"
	"fmt"
	"sync"
)

// SettingStore keeps the remote access setting. The daemon backs it with its
// preferences.
type SettingStore interface {
	SaveRemoteAccess(ctx context.Context, enabled bool) error
}

// SetRemoteAccessParams turns remote access on or off.
type SetRemoteAccessParams struct {
	Enabled bool `json:"enabled"`
}

// SetRemoteAccess saves the setting and applies it at once: turning it on
// connects without a restart, turning it off closes the relay session.
func (c *Client) SetRemoteAccess(ctx context.Context, enabled bool) error {
	if c.settings != nil {
		if err := c.settings.SaveRemoteAccess(ctx, enabled); err != nil {
			return fmt.Errorf("save remote access setting: %w", err)
		}
	}
	c.status.setRemoteAccess(enabled || c.staticToken != "")
	c.access.set(enabled)
	return nil
}

// accessSwitch is the live remote access setting, with a channel closed at
// each change (the same pattern as TokenSource.AuthChanged).
type accessSwitch struct {
	mu   sync.Mutex
	on   bool
	next chan struct{}
}

func newAccessSwitch(on bool) *accessSwitch {
	return &accessSwitch{on: on, next: make(chan struct{})}
}

func (a *accessSwitch) enabled() bool {
	a.mu.Lock()
	defer a.mu.Unlock()
	return a.on
}

// changed is closed at the next change of the setting.
func (a *accessSwitch) changed() <-chan struct{} {
	a.mu.Lock()
	defer a.mu.Unlock()
	return a.next
}

func (a *accessSwitch) set(on bool) {
	a.mu.Lock()
	defer a.mu.Unlock()
	if a.on == on {
		return
	}
	a.on = on
	close(a.next)
	a.next = make(chan struct{})
}

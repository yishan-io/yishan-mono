//go:build !darwin

package pushnotify

import (
	"context"
	"time"
)

// SystemIdle is unknown here: without it the phone is notified as if the
// user were away.
func SystemIdle(context.Context) (time.Duration, bool) {
	return 0, false
}

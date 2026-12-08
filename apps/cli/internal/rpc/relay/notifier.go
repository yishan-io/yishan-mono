package relay

import "context"

// connectionNotifier serializes successful-connection callbacks and retains at
// most one pending notification while a callback is in progress.
type connectionNotifier struct {
	callback      func(context.Context)
	notifications chan struct{}
	done          chan struct{}
}

func newConnectionNotifier(ctx context.Context, callback func(context.Context)) *connectionNotifier {
	notifier := &connectionNotifier{
		callback:      callback,
		notifications: make(chan struct{}, 1),
		done:          make(chan struct{}),
	}
	if callback == nil {
		close(notifier.done)
		return notifier
	}
	go notifier.run(ctx)
	return notifier
}

func (n *connectionNotifier) notify() {
	if n.callback == nil {
		return
	}
	select {
	case n.notifications <- struct{}{}:
	default:
	}
}

func (n *connectionNotifier) run(ctx context.Context) {
	defer close(n.done)
	for {
		select {
		case <-ctx.Done():
			return
		case <-n.notifications:
			n.callback(ctx)
		}
	}
}

func (n *connectionNotifier) wait() {
	<-n.done
}

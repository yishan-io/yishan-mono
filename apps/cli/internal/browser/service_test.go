package browser

import (
	"context"
	"encoding/json"
	"errors"
	"testing"
	"time"

	"yishan/apps/cli/internal/apperror"
	"yishan/apps/cli/internal/nativeagent/canceltest"
)

func startCall(service *Service, call Call) <-chan callResult {
	done := make(chan callResult, 1)
	go func() {
		result, err := service.Call(context.Background(), call)
		done <- callResult{result, err}
	}()
	return done
}

func TestCall_FailsAtOnceWithoutHost(t *testing.T) {
	_, err := NewService().Call(context.Background(), Call{WorkspaceID: "ws", Op: OpList})
	if !errors.Is(err, ErrNoHost) {
		t.Fatalf("err = %v, want ErrNoHost", err)
	}
}

func TestCall_ReturnsTheHostsResult(t *testing.T) {
	service := NewService()
	host := newFakeHost()
	service.attachHost(host)

	done := startCall(service, Call{WorkspaceID: "ws", TabID: "tab", Op: OpConsole, Args: map[string]any{"limit": 5}})
	request := host.next(t)
	if request.WorkspaceID != "ws" || request.TabID != "tab" || request.Op != OpConsole {
		t.Fatalf("request = %+v", request)
	}
	if string(request.Args) != `{"limit":5}` {
		t.Fatalf("args = %s", request.Args)
	}
	answer := RespondParams{RequestID: request.RequestID, Result: json.RawMessage(`{"entries":[]}`)}
	if err := service.respond(host, answer); err != nil {
		t.Fatalf("respond: %v", err)
	}
	got := <-done
	if got.err != nil || string(got.result) != `{"entries":[]}` {
		t.Fatalf("result = %s, %v", got.result, got.err)
	}
}

func TestCall_ReturnsTheHostsError(t *testing.T) {
	service := NewService()
	host := newFakeHost()
	service.attachHost(host)

	done := startCall(service, Call{WorkspaceID: "ws", Op: OpSnapshot})
	request := host.next(t)
	if err := service.respond(host, RespondParams{RequestID: request.RequestID, Error: "no browser tab"}); err != nil {
		t.Fatalf("respond: %v", err)
	}
	got := <-done
	var appErr *apperror.Error
	if !errors.As(got.err, &appErr) || appErr.Message != "no browser tab" {
		t.Fatalf("err = %v, want the host's message", got.err)
	}
}

func TestCall_AnEmptyResultIsNull(t *testing.T) {
	service := NewService()
	host := newFakeHost()
	service.attachHost(host)

	done := startCall(service, Call{WorkspaceID: "ws", Op: OpReload})
	request := host.next(t)
	if err := service.respond(host, RespondParams{RequestID: request.RequestID}); err != nil {
		t.Fatalf("respond: %v", err)
	}
	if got := <-done; got.err != nil || string(got.result) != "null" {
		t.Fatalf("result = %s, %v", got.result, got.err)
	}
}

func TestCall_FailsWhenTheHostDisconnects(t *testing.T) {
	service := NewService()
	host := newFakeHost()
	service.attachHost(host)

	done := startCall(service, Call{WorkspaceID: "ws", Op: OpOpen})
	host.next(t)
	host.close()
	if got := <-done; !errors.Is(got.err, ErrHostGone) {
		t.Fatalf("err = %v, want ErrHostGone", got.err)
	}
	if _, err := service.Call(context.Background(), Call{Op: OpList}); !errors.Is(err, ErrNoHost) {
		t.Fatalf("after close err = %v, want ErrNoHost", err)
	}
}

func TestCall_FailsWhenTheHostCannotBeSent(t *testing.T) {
	service := NewService()
	host := newFakeHost()
	host.notifyErr = errors.New("connection is closed")
	service.attachHost(host)

	_, err := service.Call(context.Background(), Call{WorkspaceID: "ws", Op: OpList})
	if !errors.Is(err, ErrHostGone) {
		t.Fatalf("err = %v, want ErrHostGone", err)
	}
	if len(service.pending) != 0 {
		t.Fatalf("pending = %d, want none", len(service.pending))
	}
}

func TestCall_TimesOut(t *testing.T) {
	service := NewService()
	service.timeout = 10 * time.Millisecond
	service.attachHost(newFakeHost())

	_, err := service.Call(context.Background(), Call{WorkspaceID: "ws", Op: OpScreenshot})
	if !errors.Is(err, ErrTimeout) {
		t.Fatalf("err = %v, want ErrTimeout", err)
	}
	if len(service.pending) != 0 {
		t.Fatalf("pending = %d, want none", len(service.pending))
	}
}

func TestCall_StopsWhenItsContextEnds(t *testing.T) {
	service := NewService()
	host := newFakeHost()
	service.attachHost(host)
	started := make(chan struct{})
	go func() {
		<-host.requests
		close(started)
	}()

	canceltest.Check(t, started, func(ctx context.Context) error {
		_, err := service.Call(ctx, Call{WorkspaceID: "ws", Op: OpOpen})
		return err
	})
}

func TestRespond_RejectsUnknownAndForeignAnswers(t *testing.T) {
	service := NewService()
	host := newFakeHost()
	service.attachHost(host)
	done := startCall(service, Call{WorkspaceID: "ws", Op: OpList})
	request := host.next(t)

	if err := service.respond(host, RespondParams{}); err == nil {
		t.Fatal("an answer without requestId was accepted")
	}
	if err := service.respond(host, RespondParams{RequestID: "unknown"}); !errors.Is(err, errNotPending) {
		t.Fatalf("unknown request err = %v", err)
	}
	foreign := service.respond(newFakeHost(), RespondParams{RequestID: request.RequestID})
	if !errors.Is(foreign, errNotPending) {
		t.Fatalf("foreign host err = %v", foreign)
	}
	if err := service.respond(host, RespondParams{RequestID: request.RequestID}); err != nil {
		t.Fatalf("respond: %v", err)
	}
	<-done
	if err := service.respond(host, RespondParams{RequestID: request.RequestID}); !errors.Is(err, errNotPending) {
		t.Fatalf("second answer err = %v", err)
	}
}

func TestAttachHost_ANewHostTakesNewRequestsAndTheOldKeepsItsOwn(t *testing.T) {
	service := NewService()
	first := newFakeHost()
	second := newFakeHost()
	service.attachHost(first)
	done := startCall(service, Call{WorkspaceID: "ws", Op: OpList})
	first.next(t)

	service.attachHost(second)
	service.attachHost(second)
	if len(second.hooks) != 1 {
		t.Fatalf("close hooks = %d, want 1", len(second.hooks))
	}
	first.close()
	if got := <-done; !errors.Is(got.err, ErrHostGone) {
		t.Fatalf("old request err = %v, want ErrHostGone", got.err)
	}
	if service.host != second {
		t.Fatal("closing the old host detached the new one")
	}
	next := startCall(service, Call{WorkspaceID: "ws", Op: OpList})
	request := second.next(t)
	if err := service.respond(second, RespondParams{RequestID: request.RequestID}); err != nil {
		t.Fatalf("respond: %v", err)
	}
	if got := <-next; got.err != nil {
		t.Fatalf("new request err = %v", got.err)
	}
}

func TestCallRPC_RunsTheRequestWithEmptyArgsAsAnObject(t *testing.T) {
	service := NewService()
	host := newFakeHost()
	service.attachHost(host)
	done := make(chan callResult, 1)
	go func() {
		result, err := service.call(context.Background(), CallParams{WorkspaceID: "ws", Op: OpList})
		done <- callResult{result, err}
	}()
	request := host.next(t)
	if string(request.Args) != "{}" {
		t.Fatalf("args = %s, want {}", request.Args)
	}
	answer := RespondParams{RequestID: request.RequestID, Result: json.RawMessage(`[]`)}
	if err := service.respond(host, answer); err != nil {
		t.Fatalf("respond: %v", err)
	}
	if got := <-done; got.err != nil || string(got.result) != "[]" {
		t.Fatalf("result = %s, %v", got.result, got.err)
	}
	if _, err := service.call(context.Background(), CallParams{Op: OpList}); err == nil {
		t.Fatal("a call without workspaceId was accepted")
	}
}

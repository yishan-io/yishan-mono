package rpc

import (
	"context"
	"encoding/json"
	"errors"
	"testing"
)

// recordingAgentSessionService records the last call; unimplemented methods
// come from the embedded nil interface and are never called by these tests.
type recordingAgentSessionService struct {
	AgentSessionService
	called string
	prompt AgentSessionPromptParams
}

func (s *recordingAgentSessionService) Prompt(_ context.Context, req AgentSessionPromptParams) (AgentSessionPromptResult, error) {
	s.called, s.prompt = "prompt", req
	return AgentSessionPromptResult{Disposition: "started"}, nil
}

func (s *recordingAgentSessionService) Capabilities(context.Context) (AgentSessionCapabilities, error) {
	s.called = "capabilities"
	return AgentSessionCapabilities{Protocol: AgentSessionProtocol, MinProtocol: AgentSessionMinProtocol}, nil
}

func TestAgentSessionHandlerDecodesAndDispatches(t *testing.T) {
	service := &recordingAgentSessionService{}
	handler := &AgentSessionHandler{Services: service}
	result, err := handler.Call(t.Context(), nil, MethodAgentSessionPrompt, json.RawMessage(`{"sessionId":"s","text":"hi","delivery":"steer"}`))
	if err != nil || service.called != "prompt" || service.prompt.Text != "hi" || service.prompt.Delivery != "steer" {
		t.Fatalf("result=%v err=%v service=%+v", result, err, service)
	}
	if _, err := handler.Call(t.Context(), nil, MethodAgentSessionCapabilities, nil); err != nil || service.called != "capabilities" {
		t.Fatalf("capabilities without params: %v", err)
	}
}

func TestAgentSessionHandlerReportsBadParamsWithAReason(t *testing.T) {
	handler := &AgentSessionHandler{Services: &recordingAgentSessionService{}}
	for _, params := range []json.RawMessage{nil, json.RawMessage(`{"sessionId":`)} {
		_, err := handler.Call(t.Context(), nil, MethodAgentSessionPrompt, params)
		var rpcErr *Error
		if !errors.As(err, &rpcErr) || rpcErr.Code != CodeInvalidParams || rpcErr.Data != (AgentSessionErrorData{Reason: ReasonInvalidParams}) {
			t.Fatalf("params %s: err = %#v", params, err)
		}
	}
}

func TestAgentSessionHandlerRejectsUnknownMethods(t *testing.T) {
	handler := &AgentSessionHandler{Services: &recordingAgentSessionService{}}
	_, err := handler.Call(t.Context(), nil, "agentSession.teleport", nil)
	var rpcErr *Error
	if !errors.As(err, &rpcErr) || rpcErr.Code != CodeMethodNotFound {
		t.Fatalf("err = %v", err)
	}
}

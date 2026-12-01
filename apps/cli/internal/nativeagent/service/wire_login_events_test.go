package service

import (
	"encoding/json"
	"testing"
)

func TestLoginEventsEncodeWithTheirTypeFirst(t *testing.T) {
	cases := map[string]LoginEvent{
		`{"type":"auth_url","url":"https://auth.example.test","instructions":"sign in"}`: LoginAuthURLEvent{
			URL:          "https://auth.example.test",
			Instructions: "sign in",
		},
		`{"type":"device_code","userCode":"AB-12","verificationUri":"https://x.test/device","expiresInSeconds":900}`: LoginDeviceCodeEvent{
			UserCode:         "AB-12",
			VerificationURI:  "https://x.test/device",
			ExpiresInSeconds: 900,
		},
		`{"type":"prompt","promptId":"p1","kind":"select","message":"How?","options":[{"id":"browser","label":"Browser"}]}`: LoginPromptEvent{
			PromptID: "p1",
			Kind:     "select",
			Message:  "How?",
			Options:  []LoginOption{{ID: "browser", Label: "Browser"}},
		},
		`{"type":"prompt_end","promptId":"p1"}`:                LoginPromptEndEvent{PromptID: "p1"},
		`{"type":"done"}`:                                      LoginDoneEvent{},
		`{"type":"failed","reason":"cancelled","message":"x"}`: LoginFailedEvent{Reason: "cancelled", Message: "x"},
	}
	for want, event := range cases {
		raw, err := json.Marshal(LoginEventEnvelope{LoginID: "l1", Provider: "openai-codex", Event: event})
		if err != nil {
			t.Fatal(err)
		}
		if got, expected := string(
			raw,
		), `{"loginId":"l1","provider":"openai-codex","event":`+want+`}`; got != expected {
			t.Errorf("got  %s\nwant %s", got, expected)
		}
	}
}

package app

import "testing"

func TestCredentialKeyAccountForKeepsTheDefaultName(t *testing.T) {
	if got := credentialKeyAccountFor(true, "/Users/u/.yishan/agent"); got != "credential-key" {
		t.Fatalf("default home account = %q", got)
	}
	got := credentialKeyAccountFor(false, "/Users/u/.yishan-dev/agent")
	if want := "credential-key /Users/u/.yishan-dev/agent"; got != want {
		t.Fatalf("other home account = %q, want %q", got, want)
	}
}

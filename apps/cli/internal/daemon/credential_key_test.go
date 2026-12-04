package daemon

import "testing"

func TestCredentialKeyInKeyring(t *testing.T) {
	cases := []struct {
		value, goos string
		want        bool
	}{
		{"", "darwin", true},
		{"", "windows", true},
		{"", "linux", false},
		{"", "freebsd", false},
		{"keyring", "linux", true},
		{"file", "darwin", false},
		{"file", "windows", false},
	}
	for _, c := range cases {
		got, err := credentialKeyInKeyring(c.value, c.goos)
		if err != nil || got != c.want {
			t.Errorf("%q on %s = %v, %v; want %v", c.value, c.goos, got, err, c.want)
		}
	}
	if _, err := credentialKeyInKeyring("Keychain", "darwin"); err == nil {
		t.Error("an unknown value was accepted")
	}
}

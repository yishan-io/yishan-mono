package sandbox

import "testing"

func TestDomainAllowed(t *testing.T) {
	cases := []struct {
		rule, domain string
		want         bool
	}{
		{"example.com", "example.com", true},
		{"Example.COM.", "eXample.com.", true},
		{"example.com", "api.example.com", false},
		{"example.com", "notexample.com", false},
		{"example.com", "example.com.evil.org", false},
		{"*.example.com", "api.example.com", true},
		{"*.example.com", "a.b.Example.com.", true},
		{"*.example.com", "example.com", false},
		{"*.example.com", "notexample.com", false},
		{"münchen.de", "xn--mnchen-3ya.de", true},
		{"192.168.0.2", "192.168.0.2", true},
		{"192.168.0.2", "::ffff:192.168.0.2", true},
		{"*.0.2", "192.168.0.2", false},
		{"2001:DB8::1", "[2001:db8:0::1]", true},
		{"devbox", "devbox", true},
	}
	for _, tc := range cases {
		rule, err := normalizeRule(tc.rule)
		if err != nil {
			t.Fatal(err)
		}
		domain, err := normalizeDomain(tc.domain)
		if err != nil {
			t.Fatal(err)
		}
		if got := domainAllowed([]string{"other.org", rule}, domain); got != tc.want {
			t.Errorf("rule %s, domain %s: got %v, want %v", tc.rule, tc.domain, got, tc.want)
		}
	}
}

func TestNormalizeRule_RefusesWhatIsNotADomain(t *testing.T) {
	for _, rule := range []string{
		"", "*", "*.", "https://example.com", "example.com/path", "example.com:443", "a b", "a..b", "*.*.com", `a"b`,
	} {
		if got, err := normalizeRule(rule); err == nil {
			t.Errorf("%q became %q, want an error", rule, got)
		}
	}
}

func TestIsThisComputer(t *testing.T) {
	for domain, want := range map[string]bool{
		"localhost": true, "app.localhost": true, "127.0.0.1": true, "127.8.0.1": true, "::1": true, "0.0.0.0": true,
		"localhost.example.com": false, "192.168.0.2": false, "example.com": false,
	} {
		if got := isThisComputer(domain); got != want {
			t.Errorf("isThisComputer(%s) = %v, want %v", domain, got, want)
		}
	}
}

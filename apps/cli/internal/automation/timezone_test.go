package automation

import "testing"

func TestLocalTimezoneIsAnIANAName(t *testing.T) {
	t.Setenv("TZ", "Europe/Berlin")
	if zone := LocalTimezone(); zone != "Europe/Berlin" {
		t.Fatalf("zone = %s", zone)
	}
	t.Setenv("TZ", "Not/AZone")
	if zone := LocalTimezone(); !validZone(zone) {
		t.Fatalf("zone = %s", zone)
	}
}
